const fs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const http = require("node:http");
const os = require("node:os");
const { spawn, spawnSync } = require("node:child_process");
const { fileURLToPath, pathToFileURL } = require("node:url");
const QRCode = require("qrcode");
const { app, BrowserWindow, Menu, Tray, clipboard, globalShortcut, ipcMain, nativeImage, screen, session, shell } = require("electron");
const { getCharacter, getDefaultCharacterId, listCharacters } = require("./characters");
const { defaultSystemPrompt, loadSettings, saveSettings } = require("./settings");
const { AgentMemoryStore } = require("./agent/memoryStore");
const { createReminder, deleteReminder, getDueReminders, listReminders, updateReminder } = require("./agent/scheduleStore");
const { formatSearchContext, searchAndReadWeb } = require("./agent/webSearch");
const { leaveConversation, sendAssistantChat } = require("./agent");
const { sendChat } = require("./llm");
const { shouldHandleConsumptionTrigger, storeConsumptionInfo } = require("./skills/consumptionTracker");
const { shouldHandleReviewTrigger, storeReviewQuestion } = require("./skills/reviewTracker");
const { deepSeekSettings } = require("./llm/deepseek");
const { enabled: weixinEnabled, writeGatewayConfig, createWeixinService } = require("./weixin");
const { registerUpdates } = require("./updates");

const singleInstanceLock = app.requestSingleInstanceLock();

if (!singleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (!mainWindow.isVisible()) {
        mainWindow.show();
      }

      mainWindow.focus();
    }
  });
}

let mainWindow = null;
let panelWindow = null;
let tray = null;
let saveBoundsTimer = null;
let voiceProcess = null;
let voiceBuffer = "";
let voiceProcessLanguage = "";
let activeTaskController = null;
const activeTaskProcesses = new Set();
let ttsServerProcess = null;
let ttsServerStartPromise = null;
let ttsServerOutput = "";
let gptSovitsApiProcess = null;
let gptSovitsApiStartPromise = null;
let gptSovitsApiOutput = "";
let gptSovitsWeightsKey = "";
let mobileBridgeServer = null;
let mobileBridgeConfigKey = "";
let openClawLoginProcess = null;
let openClawGatewayProcess = null;
let openClawGatewayStartedAt = "";
let openClawGatewayOutput = "";
let mobileBridgeMemoryQueue = Promise.resolve();
let openClawWeixinSyncTimer = null;
let openClawStartupSyncTimer = null;
let openClawWeixinSyncQueue = Promise.resolve();
let reminderTimer = null;
let reminderQueue = Promise.resolve();
let reminderServiceRunning = false;
const openClawSyncMaxFullReadBytes = 1024 * 1024;
const openClawSyncTailReadBytes = 256 * 1024;
const openClawSyncMaxLinesPerFile = 160;
const openClawStartupSyncDelayMs = 12000;
const openClawBackgroundSyncIntervalMs = 10000;
let openClawWeixinSyncStatus = {
  running: false,
  lastSyncAt: "",
  lastImportedAt: "",
  importedCount: 0,
  lastError: "",
  lastEvent: "尚未同步 OpenClaw 微信会话"
};
const gptSovitsApiModeByUrl = new Map();
const mobileBridgeRuntimeStatus = {
  enabled: false,
  listening: false,
  host: "",
  port: 0,
  endpoint: "",
  provider: "openclaw-weixin",
  lastEvent: "尚未启动",
  lastError: "",
  lastRequestAt: "",
  lastAcceptedAt: "",
  lastRejectedAt: "",
  lastPath: "",
  requestCount: 0,
  acceptedCount: 0,
  rejectedCount: 0
};
const compactWindowSize = {
  width: 380,
  height: 540
};

function debugLog(message, detail) {
  if (!process.env.PET_DEBUG_LOG) {
    return;
  }

  const line = `[${new Date().toISOString()}] ${message}${
    detail === undefined ? "" : ` ${typeof detail === "string" ? detail : JSON.stringify(detail)}`
  }\n`;
  fs.appendFileSync(process.env.PET_DEBUG_LOG, line, "utf8");
}

function errorToMessage(error) {
  if (!error) {
    return "未知错误";
  }
  if (typeof error === "string") {
    return error;
  }
  if (error instanceof Error) {
    return error.message || String(error);
  }
  if (typeof error === "object") {
    const candidates = [error.message, error.error, error.reason, error.content, error.description, error.name];
    const text = candidates.find((value) => typeof value === "string" && value.trim());
    if (text && !/^ErrorError$/i.test(text.trim())) {
      return text;
    }
    if (error.name || error.Pa || error.stack) {
      const code = error.code || error.errno || error.Pa || "";
      return `知识图库初始化失败${code ? `（错误码：${code}）` : ""}。通常是 SQLite/WASM 资源未正确加载，已尝试使用便携版资源路径修复。`;
    }
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }
  return String(error);
}

function quoteWindowsCommandPart(value) {
  const text = String(value || "");
  return `"${text.replace(/"/g, '\\"')}"`;
}

function psSingleQuote(value) {
  return `'${String(value || "").replace(/'/g, "''")}'`;
}

function isPathInsideTemp(candidate) {
  const raw = String(candidate || "");

  if (!raw) {
    return false;
  }

  const tempRoot = path.resolve(os.tmpdir()).toLowerCase();
  const resolved = path.resolve(raw).toLowerCase();
  return resolved === tempRoot || resolved.startsWith(`${tempRoot}${path.sep.toLowerCase()}`);
}

function getStableLaunchExecutable() {
  const portableFile = process.env.PORTABLE_EXECUTABLE_FILE;
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR || (portableFile ? path.dirname(portableFile) : "");

  const resourceExe = process.resourcesPath
    ? path.join(path.dirname(process.resourcesPath), "AnimeDesktopPet.exe")
    : "";
  const packagedRoot = portableDir ? path.dirname(portableDir) : "";
  const candidates = [
    portableDir ? path.join(portableDir, "win-unpacked", "AnimeDesktopPet.exe") : "",
    packagedRoot ? path.join(packagedRoot, "win-unpacked", "AnimeDesktopPet.exe") : "",
    resourceExe,
    process.execPath,
    portableFile,
    process.env.PORTABLE_EXECUTABLE_DIR
      ? path.join(process.env.PORTABLE_EXECUTABLE_DIR, "AnimeDesktopPet.exe")
      : ""
  ].filter(Boolean);
  const stable = candidates.find((candidate) => fs.existsSync(candidate) && !isPathInsideTemp(candidate));

  return stable || candidates.find((candidate) => fs.existsSync(candidate)) || process.execPath;
}

function getAutoLaunchCommandLine() {
  const launchExe = getStableLaunchExecutable();
  const parts = [quoteWindowsCommandPart(launchExe)];

  if (process.defaultApp && process.argv.length >= 2) {
    parts.push(quoteWindowsCommandPart(process.argv[1]));
  }

  return parts.join(" ");
}

function syncStartupShortcutAutoLaunch(enabled) {
  if (process.platform !== "win32") {
    return { ok: true, skipped: true };
  }

  const startupDir = path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "Startup");
  const shortcutPath = path.join(startupDir, "AnimeDesktopPet.lnk");

  if (!enabled) {
    try {
      fs.rmSync(shortcutPath, { force: true });
      return { ok: true, path: shortcutPath };
    } catch (error) {
      return { ok: false, path: shortcutPath, error: error.message || String(error) };
    }
  }

  const launchExe = getStableLaunchExecutable();
  fs.mkdirSync(startupDir, { recursive: true });
  const script = [
    "$shell = New-Object -ComObject WScript.Shell",
    `$shortcut = $shell.CreateShortcut(${psSingleQuote(shortcutPath)})`,
    `$shortcut.TargetPath = ${psSingleQuote(launchExe)}`,
    `$shortcut.WorkingDirectory = ${psSingleQuote(path.dirname(launchExe))}`,
    "$shortcut.WindowStyle = 7",
    "$shortcut.Save()"
  ].join("; ");
  const result = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], {
    encoding: "utf8",
    windowsHide: true
  });

  return {
    ok: result.status === 0 && fs.existsSync(shortcutPath),
    path: shortcutPath,
    stdout: result.stdout || "",
    stderr: result.stderr || "",
    status: result.status
  };
}

function syncWindowsRunAutoLaunch(enabled) {
  if (process.platform !== "win32") {
    return { ok: true, skipped: true };
  }

  const key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
  const valueName = "AnimeDesktopPet";
  const args = enabled
    ? ["add", key, "/v", valueName, "/t", "REG_SZ", "/d", getAutoLaunchCommandLine(), "/f"]
    : ["delete", key, "/v", valueName, "/f"];
  const result = spawnSync("reg.exe", args, {
    encoding: "utf8",
    windowsHide: true
  });

  if (!enabled && result.status !== 0 && /unable to find|找不到|系统找不到/i.test(`${result.stdout}\n${result.stderr}`)) {
    return { ok: true, skipped: false };
  }

  return {
    ok: result.status === 0,
    stdout: result.stdout || "",
    stderr: result.stderr || "",
    status: result.status
  };
}

function getWindowsRunAutoLaunchStatus() {
  if (process.platform !== "win32") {
    return { registered: false, command: "" };
  }

  const result = spawnSync(
    "reg.exe",
    ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", "AnimeDesktopPet"],
    {
      encoding: "utf8",
      windowsHide: true
    }
  );
  const output = `${result.stdout || ""}\n${result.stderr || ""}`;
  const match = output.match(/AnimeDesktopPet\s+REG_SZ\s+(.+)/i);

  return {
    registered: result.status === 0 && Boolean(match),
    command: match ? match[1].trim() : "",
    output
  };
}

function getStartupShortcutAutoLaunchStatus() {
  if (process.platform !== "win32") {
    return { registered: false, path: "" };
  }

  const shortcutPath = path.join(
    app.getPath("appData"),
    "Microsoft",
    "Windows",
    "Start Menu",
    "Programs",
    "Startup",
    "AnimeDesktopPet.lnk"
  );

  return {
    registered: fs.existsSync(shortcutPath),
    path: shortcutPath
  };
}

function applyAutoLaunchSetting(settings) {
  const enabled = Boolean(settings && settings.app && settings.app.autoLaunch);

  if (process.platform !== "win32" && process.platform !== "darwin") {
    return;
  }

  try {
    const launchExe = getStableLaunchExecutable();
    const loginItem = {
      openAtLogin: enabled,
      path: launchExe
    };

    if (process.defaultApp && process.argv.length >= 2 && launchExe === process.execPath) {
      loginItem.args = [process.argv[1]];
    }

    app.setLoginItemSettings(loginItem);
  } catch (error) {
    debugLog("auto-launch-error", error.message || String(error));
  }

  const registryResult = syncWindowsRunAutoLaunch(enabled);
  if (!registryResult.ok) {
    debugLog("auto-launch-registry-error", registryResult.stderr || registryResult.stdout || registryResult.status);
  }

  const shortcutResult = syncStartupShortcutAutoLaunch(enabled);
  if (!shortcutResult.ok) {
    debugLog("auto-launch-startup-shortcut-error", shortcutResult.stderr || shortcutResult.error || shortcutResult.status);
  }
}

function saveAutoLaunchFromMenu(enabled) {
  const current = loadSettings();
  const saved = saveSettings({
    ...current,
    app: {
      ...(current.app || {}),
      autoLaunch: Boolean(enabled)
    }
  });
  applyAutoLaunchSetting(saved);
  return saved;
}

function clampBounds(bounds) {
  const display = screen.getDisplayMatching(bounds).workArea;
  return {
    ...bounds,
    x: Math.min(Math.max(bounds.x ?? display.x, display.x), display.x + display.width - bounds.width),
    y: Math.min(Math.max(bounds.y ?? display.y, display.y), display.y + display.height - bounds.height)
  };
}

function persistWindowBounds() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  clearTimeout(saveBoundsTimer);
  saveBoundsTimer = setTimeout(() => {
    const bounds = mainWindow.getBounds();
    saveSettings({
      windowBounds: clampBounds({
        width: compactWindowSize.width,
        height: compactWindowSize.height,
        x: bounds.x + bounds.width - compactWindowSize.width,
        y: bounds.y + bounds.height - compactWindowSize.height
      })
    });
  }, 250);
}

function buildContextMenu() {
  const settings = loadSettings();

  return Menu.buildFromTemplate([
    {
      label: "聚焦聊天输入",
      click: () => mainWindow && mainWindow.webContents.send("pet:toggle-chat")
    },
    {
      label: "刷新并切换角色",
      click: () => mainWindow && mainWindow.webContents.send("pet:reload-characters", { cycle: true })
    },
    {
      label: "跟随翻译选中文本",
      accelerator: "Ctrl+Shift+T",
      click: () => {
        followTranslateSelection().catch((error) => {
          broadcastToRenderer("skills:translation-result", {
            ok: false,
            content: `跟随翻译失败：${error.message || error}`
          });
        });
      }
    },
    {
      label: "跟随搜索选中文本",
      accelerator: "Ctrl+Shift+G",
      click: () => {
        followSearchSelection().catch((error) => {
          broadcastToRenderer("skills:follow-search-result", {
            ok: false,
            content: `跟随搜索失败：${error.message || error}`
          });
        });
      }
    },
    {
      label: "回到屏幕右下角",
      click: () => resetWindowPosition()
    },
    {
      label: "开机自动启动",
      type: "checkbox",
      checked: Boolean(settings.app && settings.app.autoLaunch),
      click: (menuItem) => {
        saveAutoLaunchFromMenu(menuItem.checked);
        if (tray) {
          tray.setContextMenu(buildContextMenu());
        }
      }
    },
    { type: "separator" },
    {
      label: "退出",
      role: "quit"
    }
  ]);
}

function createTray() {
  const settings = loadSettings();
  const character = getCharacter(settings.characterId) || getCharacter(getDefaultCharacterId());
  const icon = character
    ? nativeImage.createFromDataURL(character.iconUrl).resize({ width: 32, height: 32 })
    : nativeImage.createFromPath(path.join(__dirname, "..", "assets", "characters", "lake-girl", "pet.png")).resize({
        width: 32,
        height: 32
      });
  tray = new Tray(icon);
  tray.setToolTip("Anime Desktop Pet");
  tray.setContextMenu(buildContextMenu());
  tray.on("click", () => {
    if (!mainWindow) {
      return;
    }
    mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
  });
}

function getInitialBounds() {
  const settings = loadSettings();
  const fallback = compactWindowSize;

  if (settings.windowBounds) {
    return clampBounds({
      ...fallback,
      ...settings.windowBounds
    });
  }

  const display = screen.getPrimaryDisplay().workArea;
  return {
    ...fallback,
    x: display.x + display.width - fallback.width - 32,
    y: display.y + display.height - fallback.height - 20
  };
}

function resetWindowPosition() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  const display = screen.getPrimaryDisplay().workArea;
  mainWindow.setBounds({
    width: compactWindowSize.width,
    height: compactWindowSize.height,
    x: display.x + display.width - compactWindowSize.width - 32,
    y: display.y + display.height - compactWindowSize.height - 20
  });
  persistWindowBounds();
}

function setWindowPanelMode(expanded) {
  // Settings and skill panels now live in their own BrowserWindow. Keep this
  // legacy IPC as a no-op so older renderer code cannot expand the pet window.
}

function getPanelBounds() {
  const width = 370;
  const height = 600;
  const base = mainWindow && !mainWindow.isDestroyed()
    ? mainWindow.getBounds()
    : getInitialBounds();
  const display = screen.getDisplayMatching(base).workArea;
  const preferredX = base.x - width - 16;
  const preferredY = Math.max(display.y + 24, base.y);

  return {
    width,
    height: Math.min(height, display.height - 48),
    x: Math.min(Math.max(preferredX, display.x + 16), display.x + display.width - width - 16),
    y: Math.min(Math.max(preferredY, display.y + 16), display.y + display.height - Math.min(height, display.height - 48) - 16)
  };
}

function openPanelWindow(view = "settings") {
  const panelView = String(view || "settings");

  if (panelWindow && !panelWindow.isDestroyed()) {
    panelWindow.show();
    panelWindow.focus();
    panelWindow.webContents.send("panel:set-view", panelView);
    return;
  }

  panelWindow = new BrowserWindow({
    ...getPanelBounds(),
    frame: false,
    transparent: true,
    hasShadow: true,
    resizable: true,
    minWidth: 340,
    minHeight: 480,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  panelWindow.setAlwaysOnTop(true, "floating");
  panelWindow.loadFile(path.join(__dirname, "index.html"), {
    query: {
      panel: panelView
    }
  });
  panelWindow.on("closed", () => {
    panelWindow = null;
  });
}

function closePanelWindow() {
  if (panelWindow && !panelWindow.isDestroyed()) {
    panelWindow.close();
  }
}

function broadcastToRenderer(channel, payload) {
  for (const browserWindow of BrowserWindow.getAllWindows()) {
    if (!browserWindow.isDestroyed()) {
      browserWindow.webContents.send(channel, payload);
    }
  }
}

function createMainWindow() {
  const bounds = getInitialBounds();

  mainWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.setAlwaysOnTop(true, "screen-saver");
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.webContents.on("console-message", (event, level, message, line, sourceId) => {
    debugLog("renderer-console", { level, message, line, sourceId });
  });
  mainWindow.webContents.on("render-process-gone", (event, details) => {
    debugLog("render-process-gone", details);
  });
  mainWindow.webContents.on("did-finish-load", () => {
    debugLog("did-finish-load");
    setTimeout(() => {
      mainWindow.webContents
        .executeJavaScript(
          `(() => {
            const img = document.getElementById("petSprite");
            const stage = document.getElementById("petButton");
            return {
              hasImage: Boolean(img),
              srcPrefix: img ? img.src.slice(0, 40) : "",
              srcLength: img ? img.src.length : 0,
              complete: img ? img.complete : false,
              naturalWidth: img ? img.naturalWidth : 0,
              naturalHeight: img ? img.naturalHeight : 0,
              stageClass: stage ? stage.className : ""
            };
          })()`
        )
        .then((result) => debugLog("pet-image-state", result))
        .catch((error) => debugLog("pet-image-state-error", error.message));
    }, 1800);
  });
  mainWindow.loadFile(path.join(__dirname, "index.html"));
  mainWindow.on("moved", persistWindowBounds);
  mainWindow.on("resized", persistWindowBounds);
  mainWindow.on("close", persistWindowBounds);
}

function configureMediaPermissions() {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === "media" || permission === "microphone");
  });

  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    return permission === "media" || permission === "microphone";
  });
}

function sendVoiceEvent(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function sendMobileMessage(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("mobile:message", payload);
  }
}

function sendMobileStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("mobile:status", payload);
  }
}

function sendPlatformLoginEvent(payload) {
  for (const target of [mainWindow, panelWindow]) {
    if (target && !target.isDestroyed()) {
      target.webContents.send("platform:login-output", payload || {});
    }
  }
}

function sendPlatformGatewayEvent(payload) {
  for (const target of [mainWindow, panelWindow]) {
    if (target && !target.isDestroyed()) {
      target.webContents.send("platform:gateway-output", payload || {});
    }
  }
}

function readJsonBody(request, limitBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let body = "";

    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;

      if (Buffer.byteLength(body, "utf8") > limitBytes) {
        reject(new Error("请求体太大。"));
        request.destroy();
      }
    });
    request.on("end", () => {
      if (!body.trim()) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch {
        const contentType = String(request.headers["content-type"] || "").toLowerCase();

        if (contentType.includes("application/x-www-form-urlencoded") || body.includes("=")) {
          resolve(Object.fromEntries(new URLSearchParams(body)));
          return;
        }

        reject(new Error("请求体不是有效 JSON。"));
      }
    });
    request.on("error", reject);
  });
}

function sendJsonResponse(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "content-type,x-pet-token,x-pet-bridge-token",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
  });
  response.end(JSON.stringify(payload));
}

function pickFirstString(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }

    if (Array.isArray(value)) {
      const nested = pickFirstString(...value);

      if (nested) {
        return nested;
      }
    }
  }

  return "";
}

function atPath(source, pathExpression) {
  return pathExpression.split(".").reduce((value, key) => {
    if (value === undefined || value === null) {
      return undefined;
    }

    if (/^\d+$/.test(key)) {
      return Array.isArray(value) ? value[Number(key)] : undefined;
    }

    return value[key];
  }, source);
}

function extractBridgeText(body) {
  const paths = [
    "text",
    "message",
    "content",
    "body",
    "payload.text",
    "payload.message",
    "payload.content",
    "data.text",
    "data.message",
    "data.content",
    "event.text",
    "event.message.text",
    "event.message.content",
    "events.0.text",
    "events.0.message.text",
    "events.0.message.content"
  ];

  return pickFirstString(...paths.map((item) => atPath(body, item)));
}

function extractBridgeSender(body) {
  const paths = [
    "from",
    "sender",
    "user",
    "userId",
    "conversationId",
    "payload.from",
    "payload.sender",
    "payload.user",
    "data.from",
    "data.sender",
    "data.user",
    "event.from",
    "event.sender",
    "event.message.from",
    "events.0.from",
    "events.0.sender",
    "events.0.message.from"
  ];

  return pickFirstString(...paths.map((item) => atPath(body, item)));
}

function getMobileBridgeEndpoint(host, port) {
  const displayHost = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  return `http://${displayHost}:${port}/openclaw/weixin/message`;
}

function getMobileBridgeKeyFromBridge(bridge = {}) {
  const host = bridge.provider === "openclaw-weixin" ? "127.0.0.1" : String(bridge.host || "0.0.0.0").trim();
  const port = Math.min(Math.max(Number(bridge.port || 17888), 1024), 65535);
  const token = String(bridge.token || "").trim();
  const provider = String(bridge.provider || "openclaw-weixin").trim() || "openclaw-weixin";
  const label = String(bridge.sourceLabel || "ClawBot 微信").trim() || "ClawBot 微信";
  return `${provider}:${host}:${port}:${token}:${label}`;
}

function updateMobileBridgeRuntimeStatus(partial = {}) {
  Object.assign(mobileBridgeRuntimeStatus, partial);
  sendMobileStatus(getMobileBridgeRuntimeStatus());
}

function getMobileBridgeRuntimeStatus() {
  return {
    ...mobileBridgeRuntimeStatus,
    running: Boolean(mobileBridgeServer),
    configKey: mobileBridgeConfigKey
  };
}

function stopMobileBridge() {
  if (!mobileBridgeServer) {
    updateMobileBridgeRuntimeStatus({
      enabled: false,
      listening: false,
      lastEvent: "本地微信桥接未开启"
    });
    return;
  }

  const server = mobileBridgeServer;
  mobileBridgeServer = null;
  mobileBridgeConfigKey = "";
  server.close();
  updateMobileBridgeRuntimeStatus({
    enabled: false,
    listening: false,
    lastEvent: "本地微信桥接已关闭"
  });
}

function compactKnowledgeText(value, maxLength = 400) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

async function persistMobileBridgeMessage(payload) {
  const source = compactKnowledgeText(payload && payload.source, 120) || "ClawBot 微信";
  const sender = compactKnowledgeText(payload && payload.from, 120) || "手机微信";
  const text = compactKnowledgeText(payload && payload.text, 1200);

  if (!text) {
    return {
      ok: false,
      content: "微信消息为空，未写入记忆。"
    };
  }

  let memoryStore = null;

  try {
    memoryStore = await new AgentMemoryStore({ userDataPath: app.getPath("userData") }).open();
    const line = `[${source}] ${sender}: ${text}`;

    memoryStore.addConversation({
      role: "user",
      content: line,
      mode: "wechat"
    });
    memoryStore.addMemory({
      kind: "wechat-message",
      text: line,
      importance: 3,
      source: "wechat-bridge"
    });
    memoryStore.addMessageKnowledge({
      sender,
      text,
      source: "wechat-bridge",
      importance: 3,
      relation: "发送微信消息"
    });
    memoryStore.addKnowledgeEdge({
      subject: sender,
      predicate: "来自平台",
      object: source,
      confidence: 0.95,
      source: "wechat-bridge"
    });
    memoryStore.addKnowledgeEdge({
      subject: sender,
      predicate: "发送消息",
      object: compactKnowledgeText(text, 360),
      confidence: 0.85,
      source: "wechat-bridge"
    });
    memoryStore.addKnowledgeEdge({
      subject: "小昕",
      predicate: "收到微信消息来自",
      object: sender,
      confidence: 0.85,
      source: "wechat-bridge"
    });

    return {
      ok: true,
      content: "微信消息已写入长期记忆和知识图谱。"
    };
  } finally {
    if (memoryStore) {
      memoryStore.close();
    }
  }
}

function queueMobileBridgeMemorySync(payload) {
  const run = mobileBridgeMemoryQueue
    .catch(() => {})
    .then(async () => {
      const memoryResult = await persistMobileBridgeMessage(payload);
      const skillContents = [];
      let consumptionResult = null;
      let reviewResult = null;

      if (shouldHandleConsumptionTrigger(payload && payload.text)) {
        consumptionResult = await runConsumptionInfoSkill({
          messageText: payload.text,
          source: "wechat-bridge"
        });
        skillContents.push(consumptionResult.content);
      }

      if (shouldHandleReviewTrigger(payload && payload.text)) {
        reviewResult = await runReviewQuestionSkill({
          messageText: payload.text,
          source: "wechat-bridge",
          open: false
        });
        skillContents.push(reviewResult.content);
      }

      if (consumptionResult || reviewResult) {
        return {
          ...memoryResult,
          ok: Boolean(memoryResult.ok && (!consumptionResult || consumptionResult.ok) && (!reviewResult || reviewResult.ok)),
          content: skillContents.filter(Boolean).join("\n") || memoryResult.content,
          consumption: consumptionResult,
          review: reviewResult
        };
      }

      return memoryResult;
    })
    .catch((error) => {
      debugLog("mobile-bridge-memory-error", error.message || String(error));
      return {
        ok: false,
        content: `微信记忆同步失败：${error.message || error}`
      };
    });

  mobileBridgeMemoryQueue = run.catch(() => {});
  return run;
}

function getOpenClawSessionIndexPath() {
  return path.join(getOpenClawHomeDir(), ".openclaw", "agents", "main", "sessions", "sessions.json");
}

function getOpenClawWeixinSyncStatePath() {
  return path.join(app.getPath("userData"), "openclaw-weixin-sync-state.json");
}

function readJsonFileSafe(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJsonFileSafe(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), "utf8");
}

function readFileUtf8Range(filePath, start, end) {
  const safeStart = Math.max(0, Number(start) || 0);
  const safeEnd = Math.max(safeStart, Number(end) || safeStart);
  const length = safeEnd - safeStart;

  if (length <= 0) {
    return "";
  }

  const fd = fs.openSync(filePath, "r");
  try {
    const buffer = Buffer.alloc(length);
    const bytesRead = fs.readSync(fd, buffer, 0, length, safeStart);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } finally {
    fs.closeSync(fd);
  }
}

function splitNonEmptyLines(text) {
  return String(text || "").split(/\r?\n/).filter(Boolean);
}

function readOpenClawSessionDelta(sessionFile, previous = {}, options = {}) {
  const stat = fs.statSync(sessionFile);
  const fileSize = stat.size;
  const previousOffset = Number(previous.byteOffset);
  const hasOffset = Number.isFinite(previousOffset) && previousOffset >= 0 && previousOffset <= fileSize;

  if (hasOffset) {
    const unreadBytes = fileSize - previousOffset;
    if (unreadBytes <= 0) {
      return {
        lines: [],
        byteOffset: fileSize,
        lineCount: Number(previous.lineCount) || 0,
        lastTimestamp: previous.lastTimestamp || "",
        baselined: false
      };
    }

    const readStart = unreadBytes > openClawSyncTailReadBytes
      ? Math.max(previousOffset, fileSize - openClawSyncTailReadBytes)
      : previousOffset;
    let text = readFileUtf8Range(sessionFile, readStart, fileSize);
    if (readStart > previousOffset) {
      text = text.replace(/^[^\r\n]*(?:\r?\n|$)/, "");
    }

    const lines = splitNonEmptyLines(text).slice(-openClawSyncMaxLinesPerFile);
    return {
      lines,
      byteOffset: fileSize,
      lineCount: (Number(previous.lineCount) || 0) + lines.length,
      lastTimestamp: previous.lastTimestamp || "",
      baselined: false
    };
  }

  const previousLineCount = Number(previous.lineCount);
  const hasPreviousLineCount = Number.isFinite(previousLineCount);

  if (fileSize > openClawSyncMaxFullReadBytes && (options.reason === "startup" || hasPreviousLineCount)) {
    return {
      lines: [],
      byteOffset: fileSize,
      lineCount: hasPreviousLineCount ? previousLineCount : 0,
      lastTimestamp: previous.lastTimestamp || "",
      baselined: true
    };
  }

  const readStart = fileSize > openClawSyncMaxFullReadBytes
    ? Math.max(0, fileSize - openClawSyncTailReadBytes)
    : 0;
  let text = readFileUtf8Range(sessionFile, readStart, fileSize);
  if (readStart > 0) {
    text = text.replace(/^[^\r\n]*(?:\r?\n|$)/, "");
  }

  const allLines = splitNonEmptyLines(text);
  const startIndex = hasPreviousLineCount
    ? Math.min(Math.max(previousLineCount || 0, 0), allLines.length)
    : Math.max(0, allLines.length - 80);
  return {
    lines: allLines.slice(startIndex).slice(-openClawSyncMaxLinesPerFile),
    byteOffset: fileSize,
    lineCount: readStart > 0 ? allLines.length : allLines.length,
    lastTimestamp: previous.lastTimestamp || "",
    baselined: false
  };
}

function getOpenClawTextContent(content) {
  if (typeof content === "string") {
    return compactKnowledgeText(content, 1800);
  }

  if (Array.isArray(content)) {
    return compactKnowledgeText(
      content
        .map((item) => {
          if (typeof item === "string") {
            return item;
          }

          if (item && item.type === "text" && typeof item.text === "string") {
            return item.text;
          }

          return "";
        })
        .filter(Boolean)
        .join("\n\n"),
      1800
    );
  }

  if (content && typeof content === "object" && typeof content.text === "string") {
    return compactKnowledgeText(content.text, 1800);
  }

  return "";
}

function isOpenClawInternalSyncText(text) {
  const clean = String(text || "").trim();

  return (
    clean.startsWith("[Subagent Context]") ||
    clean.startsWith("[Subagent Task]") ||
    clean.includes("You are running as a subagent") ||
    clean.startsWith("<system-reminder>")
  );
}

function listOpenClawWeixinSessions() {
  const indexPath = getOpenClawSessionIndexPath();
  const index = readJsonFileSafe(indexPath, {});

  return Object.entries(index || {})
    .map(([sessionKey, session]) => {
      if (String(sessionKey || "").includes(":subagent:")) {
        return null;
      }

      const origin = session && session.origin ? session.origin : {};
      const channel = String(session.lastChannel || session.channel || origin.provider || "");

      if (!channel.includes("openclaw-weixin") && origin.provider !== "openclaw-weixin") {
        return null;
      }

      return {
        sessionKey,
        sessionId: session.sessionId || sessionKey,
        sessionFile: session.sessionFile,
        accountId: session.lastAccountId || session.deliveryContext && session.deliveryContext.accountId || origin.accountId || "",
        target: session.lastTo || session.deliveryContext && session.deliveryContext.to || session.route && session.route.target && session.route.target.to || origin.to || origin.from || "",
        label: origin.label || origin.from || session.lastTo || "微信用户"
      };
    })
    .filter((session) => session && session.sessionFile && fs.existsSync(session.sessionFile));
}

function getOpenClawWeixinSyncStatus() {
  return {
    ...openClawWeixinSyncStatus,
    running: Boolean(openClawWeixinSyncTimer)
  };
}

async function syncOpenClawWeixinSessions(settings, options = {}) {
  const bridge = settings && settings.mobileBridge ? settings.mobileBridge : {};

  if (!weixinEnabled(settings)) {
    openClawWeixinSyncStatus = {
      ...openClawWeixinSyncStatus,
      running: false,
      lastEvent: "OpenClaw 微信同步未启用"
    };
    return {
      ok: true,
      imported: 0,
      content: "OpenClaw 微信同步未启用。"
    };
  }

  const source = compactKnowledgeText(bridge.sourceLabel, 120) || "ClawBot 微信";
  const sessions = listOpenClawWeixinSessions();
  const statePath = getOpenClawWeixinSyncStatePath();
  const state = readJsonFileSafe(statePath, { files: {} });
  state.files = state.files && typeof state.files === "object" ? state.files : {};

  if (sessions.length === 0) {
    openClawWeixinSyncStatus = {
      ...openClawWeixinSyncStatus,
      running: Boolean(openClawWeixinSyncTimer),
      lastSyncAt: new Date().toISOString(),
      lastEvent: "暂未发现 OpenClaw 微信会话文件"
    };
    return {
      ok: true,
      imported: 0,
      content: "暂未发现 OpenClaw 微信会话文件。"
    };
  }

  let memoryStore = null;
  const consumptionTriggers = [];
  const reviewTriggers = [];

  try {
    memoryStore = await new AgentMemoryStore({ userDataPath: app.getPath("userData") }).open();
    let imported = 0;

    for (const session of sessions) {
    const previous = state.files[session.sessionFile] || {};
    const hadPreviousState = Number.isFinite(Number(previous.lineCount)) || Number.isFinite(Number(previous.byteOffset));
    const delta = readOpenClawSessionDelta(session.sessionFile, previous, options);
    const lines = delta.lines;
    let lastTimestamp = delta.lastTimestamp || "";

    if (delta.baselined) {
      debugLog("openclaw-weixin-session-baseline", {
        sessionFile: session.sessionFile,
        byteOffset: delta.byteOffset,
        reason: options.reason || ""
      });
    }

    for (let index = 0; index < lines.length; index += 1) {
      let record;

      try {
        record = JSON.parse(lines[index]);
      } catch {
        continue;
      }

      const message = record && record.message ? record.message : {};
      const role = message.role === "assistant" ? "assistant" : message.role === "user" ? "user" : "";

      if (!role) {
        continue;
      }

      const text = getOpenClawTextContent(message.content);

      if (!text || isOpenClawInternalSyncText(text)) {
        continue;
      }

      const receivedAt = record.timestamp || message.timestamp || new Date().toISOString();

      if (role === "user") {
        const sender = compactKnowledgeText(session.label, 140) || "微信用户";
        const line = `[${source}] ${sender}: ${text}`;

        memoryStore.addConversation({
          role: "user",
          content: line,
          mode: "wechat"
        });
        memoryStore.addKnowledgeEdge({
          subject: sender,
          predicate: "来自平台",
          object: source,
          confidence: 0.95,
          source: "openclaw-weixin-session"
        });
        memoryStore.addMessageKnowledge({
          sender,
          text,
          source: "openclaw-weixin-session",
          importance: 3,
          relation: "微信提到"
        });

        if (options.emitToRenderer && hadPreviousState) {
          sendMobileMessage({
            source,
            from: sender,
            text,
            receivedAt,
            syncOnly: true,
            role: "user"
          });
        }

        if (shouldHandleConsumptionTrigger(text)) {
          consumptionTriggers.push({
            text,
            sender,
            receivedAt
          });
        }

        if (shouldHandleReviewTrigger(text)) {
          reviewTriggers.push({
            text,
            sender,
            receivedAt
          });
        }
      } else {
        memoryStore.addConversation({
          role: "assistant",
          content: text,
          mode: "wechat"
        });
        memoryStore.addMessageKnowledge({
          sender: "小昕",
          text,
          source: "openclaw-weixin-session",
          importance: 2,
          relation: "微信回复"
        });

        if (options.emitToRenderer && hadPreviousState) {
          sendMobileMessage({
            source,
            from: "小昕",
            text,
            receivedAt,
            syncOnly: true,
            role: "assistant"
          });
        }

      }

      imported += 1;
      lastTimestamp = receivedAt;
    }

    state.files[session.sessionFile] = {
      lineCount: delta.lineCount,
      byteOffset: delta.byteOffset,
      lastTimestamp,
      sessionKey: session.sessionKey,
      sessionId: session.sessionId
    };
  }

    state.updatedAt = new Date().toISOString();
    writeJsonFileSafe(statePath, state);

    if (memoryStore) {
      memoryStore.close();
      memoryStore = null;
    }

    const consumptionResults = [];
    for (const trigger of consumptionTriggers) {
      const result = await runConsumptionInfoSkill({
        messageText: trigger.text,
        source: "openclaw-weixin-session",
        open: false
      });
      consumptionResults.push(result);
    }

    const reviewResults = [];
    for (const trigger of reviewTriggers) {
      const result = await runReviewQuestionSkill({
        messageText: trigger.text,
        source: "openclaw-weixin-session",
        open: false
      });
      reviewResults.push(result);
    }

    const skillEvents = [];
    if (consumptionResults.length > 0) {
      skillEvents.push(`执行 ${consumptionResults.length} 次消费信息储存`);
    }
    if (reviewResults.length > 0) {
      skillEvents.push(`更新 ${reviewResults.length} 次小题复习`);
    }

    openClawWeixinSyncStatus = {
      ...openClawWeixinSyncStatus,
      running: Boolean(openClawWeixinSyncTimer),
      lastSyncAt: state.updatedAt,
      lastImportedAt: imported > 0 ? state.updatedAt : openClawWeixinSyncStatus.lastImportedAt,
      importedCount: openClawWeixinSyncStatus.importedCount + imported,
      lastError: "",
      lastEvent:
        skillEvents.length > 0
          ? `已从 OpenClaw 会话同步 ${imported} 条微信记录，并${skillEvents.join("，")}`
          : imported > 0
          ? `已从 OpenClaw 会话同步 ${imported} 条微信记录`
          : "OpenClaw 微信会话已检查，暂无新增消息"
    };

    if (imported > 0) {
      updateMobileBridgeRuntimeStatus({
        lastAcceptedAt: state.updatedAt,
        acceptedCount: mobileBridgeRuntimeStatus.acceptedCount + imported,
        lastError: "",
        lastEvent: openClawWeixinSyncStatus.lastEvent
      });
    }

    return {
      ok: true,
      imported,
      consumption: consumptionResults,
      review: reviewResults,
      content: openClawWeixinSyncStatus.lastEvent
    };
  } finally {
    if (memoryStore) {
      memoryStore.close();
    }
  }
}

function queueOpenClawWeixinSessionSync(settings, options = {}) {
  const run = openClawWeixinSyncQueue
    .catch(() => {})
    .then(() => syncOpenClawWeixinSessions(settings || loadSettings(), options))
    .catch((error) => {
      openClawWeixinSyncStatus = {
        ...openClawWeixinSyncStatus,
        running: Boolean(openClawWeixinSyncTimer),
        lastSyncAt: new Date().toISOString(),
        lastError: error.message || String(error),
        lastEvent: `OpenClaw 微信同步失败：${error.message || error}`
      };
      sendMobileStatus(getMobileBridgeRuntimeStatus());
      return {
        ok: false,
        imported: 0,
        content: openClawWeixinSyncStatus.lastEvent
      };
    });

  openClawWeixinSyncQueue = run.catch(() => {});
  return run;
}

function startOpenClawWeixinSessionSync(settings) {
  const bridge = settings && settings.mobileBridge ? settings.mobileBridge : {};

  if (!weixinEnabled(settings)) {
    stopOpenClawWeixinSessionSync();
    return;
  }

  if (!openClawWeixinSyncTimer) {
    openClawWeixinSyncTimer = setInterval(() => {
      queueOpenClawWeixinSessionSync(loadSettings(), {
        emitToRenderer: true,
        reason: "timer"
      });
    }, openClawBackgroundSyncIntervalMs);
  }

  openClawWeixinSyncStatus = {
    ...openClawWeixinSyncStatus,
    running: true,
    lastEvent: "OpenClaw 微信会话后台同步已开启"
  };
  if (openClawStartupSyncTimer) {
    clearTimeout(openClawStartupSyncTimer);
  }
  openClawStartupSyncTimer = setTimeout(() => {
    openClawStartupSyncTimer = null;
    queueOpenClawWeixinSessionSync(loadSettings(), {
      emitToRenderer: false,
      reason: "startup"
    });
  }, openClawStartupSyncDelayMs);
}

function stopOpenClawWeixinSessionSync() {
  if (openClawStartupSyncTimer) {
    clearTimeout(openClawStartupSyncTimer);
    openClawStartupSyncTimer = null;
  }

  if (openClawWeixinSyncTimer) {
    clearInterval(openClawWeixinSyncTimer);
    openClawWeixinSyncTimer = null;
  }

  openClawWeixinSyncStatus = {
    ...openClawWeixinSyncStatus,
    running: false,
    lastEvent: "OpenClaw 微信会话后台同步已关闭"
  };
}

function syncMobileBridge(settings) {
  const bridge = settings && settings.mobileBridge ? settings.mobileBridge : {};

  if (!bridge.enabled || (bridge.provider === "openclaw-weixin" && !weixinEnabled(settings))) {
    stopMobileBridge();
    stopOpenClawWeixinSessionSync();
    return;
  }

  const host = bridge.provider === "openclaw-weixin" ? "127.0.0.1" : String(bridge.host || "0.0.0.0").trim();
  const port = Math.min(Math.max(Number(bridge.port || 17888), 1024), 65535);
  const token = String(bridge.token || "").trim();
  const provider = String(bridge.provider || "openclaw-weixin").trim() || "openclaw-weixin";
  const label = String(bridge.sourceLabel || "ClawBot 微信").trim() || "ClawBot 微信";
  const nextKey = getMobileBridgeKeyFromBridge({ ...bridge, host, port, provider, sourceLabel: label, token });
  const endpoints = ["/wechat/message", "/message", "/openclaw/weixin/message", "/clawbot/message"];

  if (mobileBridgeServer && mobileBridgeConfigKey === nextKey) {
    sendMobileStatus(getMobileBridgeRuntimeStatus());
    startOpenClawWeixinSessionSync(settings);
    return;
  }

  stopMobileBridge();
  updateMobileBridgeRuntimeStatus({
    enabled: true,
    listening: false,
    host,
    port,
    provider,
    endpoint: getMobileBridgeEndpoint(host, port),
    lastError: "",
    lastEvent: "正在启动本地微信桥接..."
  });

  mobileBridgeServer = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url || "/", `http://${request.headers.host || `${host}:${port}`}`);
      const now = new Date().toISOString();
      updateMobileBridgeRuntimeStatus({
        lastRequestAt: now,
        lastPath: `${request.method || "GET"} ${url.pathname}`,
        requestCount: mobileBridgeRuntimeStatus.requestCount + 1,
        lastEvent: `收到请求：${request.method || "GET"} ${url.pathname}`
      });

      if (request.method === "OPTIONS") {
        sendJsonResponse(response, 204, {});
        return;
      }

      if (request.method === "GET" && url.pathname === "/health") {
        sendJsonResponse(response, 200, {
          ok: true,
          service: "anime-desktop-pet-mobile-bridge",
          provider,
          endpoints
        });
        return;
      }

      if (request.method !== "POST" || !endpoints.includes(url.pathname)) {
        updateMobileBridgeRuntimeStatus({
          lastRejectedAt: now,
          rejectedCount: mobileBridgeRuntimeStatus.rejectedCount + 1,
          lastError: `路径或方法不匹配：${request.method || "GET"} ${url.pathname}`,
          lastEvent: "收到请求，但路径或方法不匹配"
        });
        sendJsonResponse(response, 404, {
          ok: false,
          content: "Not found"
        });
        return;
      }

      const body = await readJsonBody(request);
      const requestToken =
        request.headers["x-pet-token"] ||
        request.headers["x-pet-bridge-token"] ||
        url.searchParams.get("token") ||
        body.token ||
        "";

      if (token && requestToken !== token) {
        updateMobileBridgeRuntimeStatus({
          lastRejectedAt: now,
          rejectedCount: mobileBridgeRuntimeStatus.rejectedCount + 1,
          lastError: "Token 不正确",
          lastEvent: "收到请求，但桥接令牌不正确"
        });
        sendJsonResponse(response, 401, {
          ok: false,
          content: "Token 不正确。"
        });
        return;
      }

      const text = extractBridgeText(body);

      if (!text) {
        updateMobileBridgeRuntimeStatus({
          lastRejectedAt: now,
          rejectedCount: mobileBridgeRuntimeStatus.rejectedCount + 1,
          lastError: "缺少 text/message/content 或 OpenClaw 消息字段",
          lastEvent: "收到请求，但没有解析到文本"
        });
        sendJsonResponse(response, 400, {
          ok: false,
          content: "缺少 text/message/content 或 OpenClaw 消息字段。"
        });
        return;
      }

      const payload = {
        source: String(body.source || label),
        from: extractBridgeSender(body) || "手机微信",
        text,
        receivedAt: new Date().toISOString()
      };
      const memorySync = await queueMobileBridgeMemorySync(payload);

      updateMobileBridgeRuntimeStatus({
        lastAcceptedAt: payload.receivedAt,
        acceptedCount: mobileBridgeRuntimeStatus.acceptedCount + 1,
        lastError: memorySync.ok ? "" : memorySync.content,
        lastEvent: memorySync.consumption || memorySync.review
          ? `已接收 ${payload.from} 的消息，并执行本地技能`
          : memorySync.ok
            ? `已接收并记忆 ${payload.from} 的消息`
            : `已接收 ${payload.from} 的消息，但记忆同步失败`
      });
      sendMobileMessage(payload);
      sendJsonResponse(response, 200, {
        ok: true,
        content: memorySync.consumption || memorySync.review
          ? memorySync.content
          : memorySync.ok
            ? "消息已投递给桌宠，并已写入长期记忆。"
            : "消息已投递给桌宠，但记忆同步失败。",
        memory: memorySync,
        payload
      });
    } catch (error) {
      updateMobileBridgeRuntimeStatus({
        lastRejectedAt: new Date().toISOString(),
        rejectedCount: mobileBridgeRuntimeStatus.rejectedCount + 1,
        lastError: error.message || String(error),
        lastEvent: "处理桥接请求失败"
      });
      sendJsonResponse(response, 500, {
        ok: false,
        content: error.message || String(error)
      });
    }
  });

  mobileBridgeServer.on("error", (error) => {
    debugLog("mobile-bridge-error", error.message || String(error));
    updateMobileBridgeRuntimeStatus({
      enabled: true,
      listening: false,
      lastError: error.message || String(error),
      lastEvent: "微信桥接启动失败"
    });
    sendVoiceEvent("voice:status", `微信桥接启动失败：${error.message || error}`);
  });
  mobileBridgeServer.listen(port, host, () => {
    mobileBridgeConfigKey = nextKey;
    debugLog("mobile-bridge-ready", { host, port });
    updateMobileBridgeRuntimeStatus({
      enabled: true,
      listening: true,
      host,
      port,
      provider,
      endpoint: getMobileBridgeEndpoint(host, port),
      lastError: "",
      lastEvent: "本地微信桥接已启动"
    });
    startOpenClawWeixinSessionSync(settings);
    sendVoiceEvent("voice:status", `微信桥接已启动：http://${host}:${port}/openclaw/weixin/message`);
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function copySelectedTextToClipboard() {
  if (process.platform !== "win32") {
    return clipboard.readText("clipboard").trim();
  }

  const before = clipboard.readText("clipboard");
  const script = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "[System.Windows.Forms.SendKeys]::SendWait('^c')"
  ].join("; ");

  await runHiddenCommand("powershell.exe", ["-NoProfile", "-STA", "-Command", script], {
    timeoutMs: 2500
  });
  await sleep(260);

  const after = clipboard.readText("clipboard");
  return String(after || before || "").trim();
}

async function followTranslateSelection(options = {}) {
  const targetLanguage = String(options.targetLanguage || "中文").trim() || "中文";
  const sourceText = String(options.text || "").trim() || (await copySelectedTextToClipboard());

  if (!sourceText) {
    return {
      ok: false,
      content: "没有读取到选中文本。请先用鼠标左键选中文本，然后按 Ctrl+Shift+T，或再点一次“跟随翻译”。"
    };
  }

  const settings = loadSettings();
  const character = getCharacter(settings.characterId) || getCharacter(getDefaultCharacterId());
  const controller = new AbortController();

  try {
    const response = await sendChat({
      llm: settings.llm,
      character,
      systemAddon: [
        "你是桌宠小昕的跟随翻译技能。",
        "请只做翻译，不要解释，不要添加无关寒暄。",
        "保留原文中的列表、代码片段、专有名词和数字。"
      ].join("\n"),
      messages: [
        {
          role: "user",
          content: `请把下面文本翻译成${targetLanguage}：\n\n${sourceText.slice(0, 8000)}`
        }
      ],
      options: {
        signal: controller.signal
      }
    });
    const payload = {
      ok: response && response.ok !== false,
      sourceText,
      translatedText: response && response.content ? response.content : "",
      content: response && response.content ? response.content : response && response.error ? response.error : "翻译没有返回内容。"
    };

    if (options.broadcast !== false) {
      broadcastToRenderer("skills:translation-result", payload);
    }
    return payload;
  } catch (error) {
    const payload = {
      ok: false,
      sourceText,
      translatedText: "",
      content: error.message || String(error)
    };
    if (options.broadcast !== false) {
      broadcastToRenderer("skills:translation-result", payload);
    }
    return payload;
  }
}

function getFollowSearchLimit(settings) {
  const agent = settings && settings.agent ? settings.agent : {};

  if (agent.searchResultLimitEnabled) {
    const limit = Number(agent.searchResultLimit);
    return Number.isFinite(limit) && limit > 0 ? Math.round(limit) : 25;
  }

  return undefined;
}

async function followSearchSelection(options = {}) {
  const sourceText = String(options.text || "").trim() || (await copySelectedTextToClipboard());

  if (!sourceText) {
    return {
      ok: false,
      content: "没有读取到选中文本。请先用鼠标左键选中文本，然后按 Ctrl+Shift+G，或点击“跟随搜索”。"
    };
  }

  const settings = loadSettings();
  const character = getCharacter(settings.characterId) || getCharacter(getDefaultCharacterId());
  const controller = new AbortController();
  const query = String(options.query || sourceText)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);

  try {
    const searchPayload = await searchAndReadWeb(query, getFollowSearchLimit(settings), {
      signal: controller.signal
    });

    if (!searchPayload.ok) {
      const payload = {
        ok: false,
        sourceText,
        query,
        content: searchPayload.content || "搜索失败，没有拿到可用结果。"
      };
      if (options.broadcast !== false) {
        broadcastToRenderer("skills:follow-search-result", payload);
      }
      return payload;
    }

    const searchContext = formatSearchContext(searchPayload);
    const response = await sendChat({
      llm: settings.llm,
      character,
      systemAddon: [
        "你是桌宠小昕的跟随搜索技能，服务于用户工作时阅读文件、撰写报告、理解陌生概念。",
        "请结合联网搜索结果解释选中文本，优先中文，结论清晰，避免长篇寒暄。",
        "输出结构：1. 核心解释；2. 报告/材料中可直接使用的要点；3. 需要注意的歧义；4. 来源链接。",
        "如果搜索结果不足，请明确说明不确定性。"
      ].join("\n"),
      messages: [
        {
          role: "user",
          content: [
            "我在工作材料里选中了下面内容，请帮我快速搜索并解释：",
            "",
            sourceText.slice(0, 6000),
            "",
            "联网搜索资料：",
            searchContext
          ].join("\n")
        }
      ],
      options: {
        signal: controller.signal
      }
    });
    const payload = {
      ok: response && response.ok !== false,
      sourceText,
      query,
      results: searchPayload.results,
      content: response && response.content ? response.content : response && response.error ? response.error : "搜索解释没有返回内容。"
    };

    if (options.broadcast !== false) {
      broadcastToRenderer("skills:follow-search-result", payload);
    }
    return payload;
  } catch (error) {
    const payload = {
      ok: false,
      sourceText,
      query,
      content: error.message || String(error)
    };
    if (options.broadcast !== false) {
      broadcastToRenderer("skills:follow-search-result", payload);
    }
    return payload;
  }
}

function getDefaultWeixinSession() {
  const sessions = listOpenClawWeixinSessions();
  return sessions[0] || null;
}

function normalizeReminderContact(contact) {
  const text = String(contact || "").trim();
  return text || "我";
}

function isSelfReminderContact(contact) {
  return /^(我|自己|本人|me|self)$/i.test(normalizeReminderContact(contact));
}

async function sendWeixinReminder(settings, reminder) {
  const contact = normalizeReminderContact(reminder.contact);
  const message = `【小昕提醒】${reminder.message}`;
  if (!weixinEnabled(settings)) return { ok: false, content: "微信已关闭，暂不发送提醒。" };
  if (!getOpenClawGatewayRuntimeStatus().running) {
    const gateway = await weixinService.start();
    if (!gateway.ok) {
      return gateway;
    }
    await sleep(2500);
  }

  const sessionInfo = getDefaultWeixinSession();
  const attempts = [];

  if (isSelfReminderContact(contact) && sessionInfo && sessionInfo.target) {
    attempts.push({
      name: "message-send-default-session",
      args: [
        "message",
        "send",
        "--channel",
        "openclaw-weixin",
        "--target",
        sessionInfo.target,
        "--message",
        message,
        "--json"
      ].concat(sessionInfo.accountId ? ["--account", sessionInfo.accountId] : [])
    });
  } else {
    attempts.push({
      name: "message-send-explicit-target",
      args: [
        "message",
        "send",
        "--channel",
        "openclaw-weixin",
        "--target",
        contact,
        "--message",
        message,
        "--json"
      ]
    });
  }

  if (sessionInfo && (isSelfReminderContact(contact) || contact === sessionInfo.label || contact === sessionInfo.target)) {
    attempts.push({
      name: "agent-deliver-session",
      args: [
        "agent",
        "--session-key",
        sessionInfo.sessionKey,
        "--message",
        `请把下面提醒原样发送给用户，不要添加解释：${message}`,
        "--deliver",
        "--timeout",
        "180",
        "--json"
      ]
    });
  }

  attempts.push({
    name: "agent-deliver-target",
    args: [
      "agent",
      "--to",
      contact,
      "--message",
      `请把下面提醒原样发送给用户，不要添加解释：${message}`,
      "--deliver",
      "--timeout",
      "180",
      "--json"
    ]
  });

  const failures = [];

  for (const attempt of attempts) {
    const result = await runOpenClawCli(settings, attempt.args, { timeoutMs: 240000 });

    if (result.ok) {
      return {
        ok: true,
        content: `微信提醒已发送给 ${contact}。`,
        method: attempt.name,
        output: maskOpenClawOutput(result.output || "")
      };
    }

    failures.push(`${attempt.name}: ${maskOpenClawOutput(result.output || result.error || "失败")}`);
  }

  return {
    ok: false,
    content: `微信提醒发送失败。请确认 ClawBot/OpenClaw Gateway 正在运行，且联系人目标可用。\n${failures.join("\n\n").slice(-6000)}`
  };
}

async function processDueReminders() {
  if (reminderServiceRunning) {
    return;
  }

  reminderServiceRunning = true;

  try {
    const userDataPath = app.getPath("userData");
    if (!weixinEnabled(loadSettings())) return;
    const dueReminders = getDueReminders(userDataPath);

    for (const reminder of dueReminders) {
      updateReminder(userDataPath, reminder.id, {
        status: "sending",
        attempts: Number(reminder.attempts || 0) + 1,
        lastError: ""
      });

      const result = await sendWeixinReminder(loadSettings(), reminder);

      updateReminder(userDataPath, reminder.id, result.ok
        ? {
            status: "sent",
            sentAt: new Date().toISOString(),
            lastResult: result.content || result.output || ""
          }
        : {
            status: "failed",
            lastError: result.content || "发送失败",
            lastResult: result.output || ""
          });

      broadcastToRenderer("skills:reminder-result", {
        ok: result.ok,
        reminder,
        content: result.content
      });
    }
  } catch (error) {
    debugLog("reminder-service-error", error.message || String(error));
  } finally {
    reminderServiceRunning = false;
  }
}

function startReminderService() {
  if (reminderTimer) {
    return;
  }

  reminderTimer = setInterval(() => {
    reminderQueue = reminderQueue.then(processDueReminders).catch((error) => {
      debugLog("reminder-queue-error", error.message || String(error));
    });
  }, 30000);
  reminderQueue = reminderQueue.then(processDueReminders).catch(() => {});
}

function stopReminderService() {
  if (reminderTimer) {
    clearInterval(reminderTimer);
    reminderTimer = null;
  }
}

function registerFollowTranslateShortcut() {
  try {
    globalShortcut.unregister("CommandOrControl+Shift+T");
    globalShortcut.register("CommandOrControl+Shift+T", () => {
      followTranslateSelection().catch((error) => {
        broadcastToRenderer("skills:translation-result", {
          ok: false,
          content: `跟随翻译失败：${error.message || error}`
        });
      });
    });
    globalShortcut.unregister("CommandOrControl+Shift+G");
    globalShortcut.register("CommandOrControl+Shift+G", () => {
      followSearchSelection().catch((error) => {
        broadcastToRenderer("skills:follow-search-result", {
          ok: false,
          content: `跟随搜索失败：${error.message || error}`
        });
      });
    });
  } catch (error) {
    debugLog("follow-translate-shortcut-error", error.message || String(error));
  }
}

function createTaskSignal() {
  if (activeTaskController) {
    activeTaskController.abort();
  }

  activeTaskController = new AbortController();
  return activeTaskController.signal;
}

function clearTaskSignal(signal) {
  if (activeTaskController && activeTaskController.signal === signal) {
    activeTaskController = null;
  }
}

function trackTaskProcess(child) {
  if (!child) {
    return child;
  }

  activeTaskProcesses.add(child);

  const untrack = () => {
    activeTaskProcesses.delete(child);
  };

  child.once("exit", untrack);
  child.once("error", untrack);
  return child;
}

function stopActiveTasks() {
  if (activeTaskController) {
    activeTaskController.abort();
    activeTaskController = null;
  }

  for (const child of [...activeTaskProcesses]) {
    try {
      if (child && !child.killed) {
        child.kill();
      }
    } catch {}
  }

  activeTaskProcesses.clear();
  return { ok: true, aborted: true, content: "已停止当前生成/操作。" };
}

function stopProcessTree(child) {
  if (!child || child.killed) {
    return;
  }

  try {
    if (process.platform === "win32" && child.pid) {
      spawn("taskkill.exe", ["/pid", String(child.pid), "/t", "/f"], {
        stdio: "ignore",
        windowsHide: true
      }).unref();
      return;
    }

    child.kill();
  } catch {}
}

function quoteCmdArgument(value) {
  const raw = String(value || "").trim();

  if (!raw) {
    return "\"\"";
  }

  return `"${raw.replace(/"/g, "\"\"")}"`;
}

function stripWrappingCommandQuotes(value) {
  const raw = String(value || "").trim();
  const match = raw.match(/^["'](.+)["']$/);
  return match ? match[1].trim() : raw;
}

function buildWindowsHiddenSpawnPlan(command, args = []) {
  const rawCommand = stripWrappingCommandQuotes(command);

  if (
    process.platform !== "win32" ||
    /\.(?:exe|com)$/i.test(rawCommand)
  ) {
    return {
      command: rawCommand,
      args
    };
  }

  return {
    command: "cmd.exe",
    args: ["/d", "/c", "call", rawCommand, ...args.map((arg) => String(arg))]
  };
}

function escapeBatchText(value) {
  return String(value || "")
    .replace(/\r?\n/g, " ")
    .replace(/[%^&<>|]/g, (match) => `^${match}`);
}

function getOpenClawCommand(settings) {
  const bridge = settings && settings.mobileBridge ? settings.mobileBridge : {};
  return stripWrappingCommandQuotes(bridge.openClawCommand || "openclaw") || "openclaw";
}

function getClawBotInstallCommand(settings) {
  const bridge = settings && settings.mobileBridge ? settings.mobileBridge : {};
  return stripWrappingCommandQuotes(bridge.clawBotInstallCommand || "npx") || "npx";
}

function quoteBatchExecutable(command) {
  const raw = String(command || "").trim();

  if (!raw) {
    return "\"\"";
  }

  return /[\s\\/]/.test(raw) ? quoteCmdArgument(raw) : raw;
}

function buildBatchCommandLine(command, args) {
  return `call ${quoteBatchExecutable(command)} ${(args || []).join(" ")}`.trim();
}

function escapeBatchSetValue(value) {
  return String(value || "")
    .replace(/\r?\n/g, " ")
    .replace(/%/g, "%%");
}

function getOpenClawToolHome() {
  const portableToolHome = path.join(getPortableBaseDir(), "portable-data", "openclaw-tools");

  if (fs.existsSync(portableToolHome)) {
    return portableToolHome;
  }

  return path.join(app.getPath("userData"), "openclaw-tools");
}

function getPortableNodeHome() {
  return path.join(getPortableBaseDir(), "runtime", "nodejs");
}

function getOpenClawHomeDir() {
  const portable = path.join(getPortableBaseDir(), "portable-data", "openclaw-home");
  return fs.existsSync(portable) ? portable : path.join(app.getPath("userData"), "openclaw-home");
}

function getOpenClawStateDir() {
  return path.join(getOpenClawHomeDir(), ".openclaw");
}

let openClawWeixinMigrationChecked = false;

function copyFileIfMissing(source, target) {
  if (!fs.existsSync(source) || fs.existsSync(target)) {
    return false;
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  return true;
}

function copyDirectoryFilesIfMissing(sourceDir, targetDir) {
  if (!fs.existsSync(sourceDir)) {
    return 0;
  }

  let copied = 0;
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });

  for (const entry of entries) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);

    if (entry.isDirectory()) {
      copied += copyDirectoryFilesIfMissing(sourcePath, targetPath);
    } else if (entry.isFile() && copyFileIfMissing(sourcePath, targetPath)) {
      copied += 1;
    }
  }

  return copied;
}

function migrateLegacyOpenClawWeixinState() {
  if (openClawWeixinMigrationChecked) {
    return { copied: 0, skipped: true };
  }

  openClawWeixinMigrationChecked = true;

  const legacyStateDir = path.join(app.getPath("home"), ".openclaw");
  const portableStateDir = getOpenClawStateDir();

  if (path.resolve(legacyStateDir).toLowerCase() === path.resolve(portableStateDir).toLowerCase()) {
    return { copied: 0, skipped: true };
  }

  try {
    let copied = 0;
    copied += copyDirectoryFilesIfMissing(
      path.join(legacyStateDir, "openclaw-weixin"),
      path.join(portableStateDir, "openclaw-weixin")
    );

    const legacyCredentialsDir = path.join(legacyStateDir, "credentials");
    if (fs.existsSync(legacyCredentialsDir)) {
      const targetCredentialsDir = path.join(portableStateDir, "credentials");
      const credentialFiles = fs.readdirSync(legacyCredentialsDir, { withFileTypes: true });

      for (const entry of credentialFiles) {
        if (!entry.isFile() || !/^openclaw-weixin.*(?:allowFrom|pairing).*\.json$/i.test(entry.name)) {
          continue;
        }

        if (
          copyFileIfMissing(
            path.join(legacyCredentialsDir, entry.name),
            path.join(targetCredentialsDir, entry.name)
          )
        ) {
          copied += 1;
        }
      }
    }

    return { copied, skipped: false };
  } catch (error) {
    return { copied: 0, skipped: false, error: error.message || String(error) };
  }
}

function getOpenClawEnv() {
  const toolHome = getOpenClawToolHome();
  const binPath = path.join(toolHome, "node_modules", ".bin");
  const portableNodeHome = getPortableNodeHome();
  const separator = process.platform === "win32" ? ";" : ":";
  const openClawHome = getOpenClawHomeDir();
  const openClawStateDir = getOpenClawStateDir();
  const pathEntries = [
    binPath,
    toolHome,
    fs.existsSync(portableNodeHome) ? portableNodeHome : "",
    process.env.PATH || ""
  ].filter(Boolean);

  try {
    fs.mkdirSync(openClawHome, { recursive: true });
    fs.mkdirSync(openClawStateDir, { recursive: true });
  } catch {}
  migrateLegacyOpenClawWeixinState();

  return {
    ...process.env,
    OPENCLAW_HOME: openClawHome,
    OPENCLAW_STATE_DIR: openClawStateDir,
    PATH: pathEntries.join(separator),
    Path: pathEntries.join(separator)
  };
}

function getOpenClawExecutable(command = "openclaw") {
  const trimmed = stripWrappingCommandQuotes(command || "openclaw") || "openclaw";

  if (trimmed.toLowerCase() !== "openclaw") {
    return trimmed;
  }

  if (process.platform === "win32") {
    const bundled = path.join(getOpenClawToolHome(), "node_modules", ".bin", "openclaw.cmd");

    if (fs.existsSync(bundled)) {
      return bundled;
    }
  }

  return trimmed;
}

function getNpmCommand() {
  const portableNpm = path.join(getPortableNodeHome(), process.platform === "win32" ? "npm.cmd" : "npm");

  if (fs.existsSync(portableNpm)) {
    return portableNpm;
  }

  return process.platform === "win32" ? "npm.cmd" : "npm";
}

function runHiddenCommand(command, args, options = {}) {
  const timeoutMs = Number(options.timeoutMs || 30000);
  const stdinText = options.stdin === undefined ? null : String(options.stdin);
  const spawnPlan = buildWindowsHiddenSpawnPlan(command, args || []);

  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let child = null;

    const finish = (result) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timer);
      resolve({
        ...result,
        stdout: stdout.slice(-12000),
        stderr: stderr.slice(-8000),
        output: (`${stdout}${stderr ? `\n${stderr}` : ""}`.trim() || result.error || "").slice(-16000)
      });
    };

    const timer = setTimeout(() => {
      stopProcessTree(child);
      finish({
        ok: false,
        timedOut: true,
        exitCode: null,
        error: `命令超时：${[command, ...(args || [])].join(" ")}`
      });
    }, timeoutMs);

    try {
      child = spawn(spawnPlan.command, spawnPlan.args, {
        env: options.env || process.env,
        windowsHide: true
      });
    } catch (error) {
      finish({
        ok: false,
        exitCode: null,
        error: error.message || String(error)
      });
      return;
    }

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      finish({
        ok: false,
        exitCode: null,
        error: error.message || String(error)
      });
    });
    child.on("close", (exitCode) => {
      finish({
        ok: exitCode === 0,
        exitCode,
        error: exitCode === 0 ? "" : `命令退出码 ${exitCode}`
      });
    });

    try {
      if (child.stdin) {
        child.stdin.end(stdinText === null ? "" : `${stdinText.replace(/\r?\n$/, "")}\n`);
      }
    } catch {}
  });
}

function runOpenClawCli(settings, args, options = {}) {
  const command = getOpenClawExecutable(getOpenClawCommand(settings));
  const timeoutMs = Number(options.timeoutMs || 20000);
  const stdinText = options.stdin === undefined ? null : String(options.stdin);
  const spawnPlan = buildWindowsHiddenSpawnPlan(command, args);

  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let child = null;

    const finish = (result) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timer);
      resolve({
        ...result,
        stdout: stdout.slice(-12000),
        stderr: stderr.slice(-8000),
        output: (`${stdout}${stderr ? `\n${stderr}` : ""}`.trim() || result.error || "").slice(-16000)
      });
    };

    const timer = setTimeout(() => {
      stopProcessTree(child);
      finish({
        ok: false,
        timedOut: true,
        exitCode: null,
        error: `OpenClaw 命令超时：${args.join(" ")}`
      });
    }, timeoutMs);

    try {
      child = spawn(spawnPlan.command, spawnPlan.args, {
        env: getOpenClawEnv(),
        windowsHide: true
      });
    } catch (error) {
      finish({
        ok: false,
        exitCode: null,
        error: error.message || String(error)
      });
      return;
    }

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      finish({
        ok: false,
        exitCode: null,
        error: error.message || String(error)
      });
    });
    child.on("close", (exitCode) => {
      finish({
        ok: exitCode === 0,
        exitCode,
        error: exitCode === 0 ? "" : `OpenClaw 命令退出码 ${exitCode}`
      });
    });

    try {
      if (child.stdin) {
        child.stdin.end(stdinText === null ? "" : `${stdinText.replace(/\r?\n$/, "")}\n`);
      }
    } catch {}
  });
}

function quotePowerShellLiteral(value) {
  return `'${String(value || "").replace(/'/g, "''")}'`;
}

function getOpenClawGatewayPort() {
  return 18789;
}

function getOpenClawWeixinAccountIds() {
  const accountIndexPath = path.join(getOpenClawStateDir(), "openclaw-weixin", "accounts.json");

  try {
    if (!fs.existsSync(accountIndexPath)) {
      return [];
    }

    const parsed = JSON.parse(fs.readFileSync(accountIndexPath, "utf8"));
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .map((id) => String(id || "").trim())
      .filter(Boolean)
      .filter((id, index, list) => list.indexOf(id) === index);
  } catch {
    return [];
  }
}

function repairOpenClawLocalGatewayConfig() {
  try {
    writeGatewayConfig(getOpenClawStateDir(), getOpenClawWeixinAccountIds(), getOpenClawGatewayPort());
    return { repaired: true };
  } catch (error) {
    return { repaired: false, error: error.message };
  }
}

async function syncOpenClawLocalGatewayConfig(settings) {
  const repaired = repairOpenClawLocalGatewayConfig();

  return {
    ok: !repaired.error,
    output: repaired.error || `已写入本地 OpenClaw 网关配置：127.0.0.1:${getOpenClawGatewayPort()}`,
    content: repaired.error || `已写入本地 OpenClaw 网关配置：127.0.0.1:${getOpenClawGatewayPort()}`
  };
}

function normalizeOpenClawBaseUrl(baseUrl) {
  return String(baseUrl || "")
    .trim()
    .replace(/\/chat\/completions$/i, "")
    .replace(/\/+$/, "");
}

function sanitizeOpenClawModelName(model) {
  return String(model || "")
    .trim()
    .replace(/^[^/]+\//, "")
    .replace(/[^\w.\-:]/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function getOpenClawDesktopPetModel(settings) {
  const llm = settings && settings.llm ? settings.llm : {};
  const model = sanitizeOpenClawModelName(llm.model) || "desktop-pet-model";

  return {
    providerId: "desktop-pet",
    model,
    modelId: `desktop-pet/${model}`
  };
}

const OPENCLAW_PERSONA_START = "<!-- anime-desktop-pet:persona:start -->";
const OPENCLAW_PERSONA_END = "<!-- anime-desktop-pet:persona:end -->";

function getOpenClawWorkspaceDir() {
  return path.join(getOpenClawHomeDir(), ".openclaw", "workspace");
}

function buildOpenClawPersonaContent(settings) {
  const llm = settings && settings.llm ? settings.llm : {};
  const bridge = settings && settings.mobileBridge ? settings.mobileBridge : {};
  const persona = String(llm.systemPrompt || defaultSystemPrompt).trim() || defaultSystemPrompt;
  const sourceLabel = String(bridge.sourceLabel || "ClawBot 微信").trim() || "ClawBot 微信";
  return [
    "# 小昕桌宠人格同步",
    "",
    "这段内容由 Anime Desktop Pet 自动维护，用于让桌宠窗口、OpenClaw、ClawBot/微信入口共用同一套角色提示词。",
    "无论用户来自桌宠窗口、本地桥接还是微信 ClawBot，都请按同一个“小昕”人格回应。",
    "",
    "当前角色提示词：",
    persona,
    "",
    "通道说明：",
    `- 桌宠窗口：直接使用桌宠内置 AgentRuntime。`,
    `- ${sourceLabel}：通过 OpenClaw / ClawBot 进入，同样使用上面的角色提示词。`,
    "- 回答要简短自然，优先中文；需要行动时先理解用户目标，再调用合适工具。",
    "",
    "本地消费信息储存技能：",
    "- 当用户说“消费信息储存”，或发来“瑞幸咖啡 9.9”“午餐 16.8”“买了/支付/花费/记一笔”等带金额的消费记录时，不要自己直接改 Excel、HTML 或 XTML 文件。",
    "- 微信消息由桌宠同步后在本地自动处理，无需重复执行脚本或 HTTP 请求。未收到结果时不要声称已成功写入。"
  ].join("\n");
}

function upsertManagedBlock(existing, blockContent) {
  const text = String(existing || "");
  const block = `${OPENCLAW_PERSONA_START}\n${blockContent}\n${OPENCLAW_PERSONA_END}`;
  const start = text.indexOf(OPENCLAW_PERSONA_START);
  const end = text.indexOf(OPENCLAW_PERSONA_END);

  if (start >= 0 && end > start) {
    return `${text.slice(0, start).replace(/\s+$/u, "")}\n\n${block}${text
      .slice(end + OPENCLAW_PERSONA_END.length)
      .replace(/^\s+/u, "\n")}`.trim() + "\n";
  }

  return `${text.trim() ? `${text.trim()}\n\n` : ""}${block}\n`;
}

function syncOpenClawPersona(settings) {
  const workspaceDir = getOpenClawWorkspaceDir();
  const targetPath = path.join(workspaceDir, "IDENTITY.md");

  try {
    fs.mkdirSync(workspaceDir, { recursive: true });
    const existing = fs.existsSync(targetPath) ? fs.readFileSync(targetPath, "utf8") : "";
    const next = upsertManagedBlock(existing, buildOpenClawPersonaContent(settings));

    if (next !== existing) {
      fs.writeFileSync(targetPath, next, "utf8");
      return { ok: true, changed: true, path: targetPath };
    }

    return { ok: true, changed: false, path: targetPath };
  } catch (error) {
    return {
      ok: false,
      changed: false,
      path: targetPath,
      error: error.message || String(error)
    };
  }
}

function repairOpenClawSessionModels(modelInfo) {
  const sessionsPath = getOpenClawSessionIndexPath();

  if (!fs.existsSync(sessionsPath)) {
    return { ok: true, changed: 0 };
  }

  try {
    const raw = fs.readFileSync(sessionsPath, "utf8");
    const sessions = JSON.parse(raw);
    let changed = 0;

    for (const [key, session] of Object.entries(sessions || {})) {
      if (!session || typeof session !== "object") {
        continue;
      }

      const isMobileSession =
        key === "agent:main:main" ||
        session.lastChannel === "openclaw-weixin" ||
        session.origin?.provider === "openclaw-weixin";

      if (!isMobileSession) {
        continue;
      }

      if (session.modelProvider === modelInfo.providerId && session.model === modelInfo.model &&
          !session.providerOverride && !session.modelOverride) continue;
      session.modelProvider = modelInfo.providerId;
      session.model = modelInfo.model;
      delete session.providerOverride;
      delete session.modelOverride;
      session.systemSent = false;

      if (session.systemPromptReport) {
        delete session.systemPromptReport;
      }

      if (session.contextBudgetStatus && typeof session.contextBudgetStatus === "object") {
        session.contextBudgetStatus.provider = modelInfo.providerId;
        session.contextBudgetStatus.model = modelInfo.model;
      }

      changed += 1;
    }

    if (changed > 0) {
      fs.writeFileSync(sessionsPath, JSON.stringify(sessions, null, 2), "utf8");
    }

    return { ok: true, changed };
  } catch (error) {
    return {
      ok: false,
      changed: 0,
      error: error.message || String(error)
    };
  }
}

async function syncOpenClawModelConfig(settings) {
  const llm = deepSeekSettings(settings.llm);
  settings = { ...settings, llm };
  const baseUrl = normalizeOpenClawBaseUrl(llm.baseUrl);
  const apiKey = String(llm.apiKey || "").trim();
  const maxTokens = Math.max(1024, Math.min(Number(llm.maxTokens || 4096), 32000));
  const contextWindow = /deepseek-v4/i.test(String(llm.model || "")) ? 1000000 : 128000;
  const modelInfo = getOpenClawDesktopPetModel(settings);

  if (!baseUrl || !modelInfo.model || !apiKey) {
    return {
      ok: false,
      modelId: modelInfo.modelId,
      content: "桌宠 AI 模型里的 API 地址、模型名或 API Key 为空，OpenClaw 无法回复微信消息。"
    };
  }

  const persona = syncOpenClawPersona(settings);
  writeGatewayConfig(getOpenClawStateDir(), getOpenClawWeixinAccountIds(), getOpenClawGatewayPort(), {
    id: modelInfo.modelId,
    provider: {
      baseUrl, apiKey, auth: "api-key", api: "openai-completions",
      contextWindow, maxTokens, timeoutSeconds: 180,
      models: [{ id: llm.model, name: llm.model, input: ["text"], contextWindow, maxTokens }]
    }
  });
  const sessions = repairOpenClawSessionModels(modelInfo);
  if (!sessions.ok || !persona.ok) return { ok: false, content: "微信角色或会话同步失败，请检查配置目录。" };
  return { ok: true, content: "已同步 " + modelInfo.modelId };
}

function maskOpenClawOutput(value) {
  return String(value || "")
    .replace(/sk-[A-Za-z0-9_-]{10,}/g, "sk-***")
    .replace(/(token[\s"':=]+)[\w-]{12,}/gi, "$1***")
    .replace(/sk-[A-Za-z0-9_-]{4,}\.\.\.[A-Za-z0-9_-]{4,}/g, "sk-***")
    .replace(/(effective=)[^\s|]+/g, "$1***")
    .replace(/(env=)[^\s|]+/g, "$1***")
    .replace(/(apiKey['"]?\s*[:=]\s*['"]?)[^'"\s,}]+/gi, "$1***");
}

async function getOpenClawStatus(settings) {
  const gatewayRuntime = getOpenClawGatewayRuntimeStatus();
  const content = weixinService.status();
  return {
    ok: gatewayRuntime.running, gatewayRuntime, content,
    models: "Default: " + getOpenClawDesktopPetModel(settings).modelId,
    channels: "微信绑定数：" + getOpenClawWeixinAccountIds().length
  };
}

function testMobileBridgeHealth(settings) {
  const bridge = settings && settings.mobileBridge ? settings.mobileBridge : {};
  const port = Math.min(Math.max(Number(bridge.port || 17888), 1024), 65535);

  return new Promise((resolve) => {
    const request = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/health",
        method: "GET",
        timeout: 5000
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          resolve({
            ok: response.statusCode >= 200 && response.statusCode < 300,
            statusCode: response.statusCode,
            content:
              response.statusCode >= 200 && response.statusCode < 300
                ? `本地桥接健康检查成功：127.0.0.1:${port}/health`
                : `本地桥接健康检查失败：HTTP ${response.statusCode}`,
            body: body.slice(-2000)
          });
        });
      }
    );

    request.on("timeout", () => {
      request.destroy(new Error("本地桥接健康检查超时。"));
    });
    request.on("error", (error) => {
      resolve({
        ok: false,
        content: `本地桥接不可达：${error.message || error}。请确认“消息接收”已开启并保存设置。`
      });
    });
    request.end();
  });
}

async function getPlatformStatus(settings) {
  const bridge = settings && settings.mobileBridge ? settings.mobileBridge : {};
  const expectedKey = getMobileBridgeKeyFromBridge(bridge);
  const bridgeStatus = getMobileBridgeRuntimeStatus();
  const bridgeMatches = Boolean(mobileBridgeServer && mobileBridgeConfigKey === expectedKey);
  const openClaw = await getOpenClawStatus(settings);
  const openClawWeixinSync = getOpenClawWeixinSyncStatus();

  return {
    ok: true,
    bridgeMatches,
    mobileBridge: {
      ...bridgeStatus,
      expectedEnabled: bridge.enabled === true,
      expectedEndpoint: getMobileBridgeEndpoint(
        String(bridge.host || "0.0.0.0").trim() || "0.0.0.0",
        Math.min(Math.max(Number(bridge.port || 17888), 1024), 65535)
      )
    },
    openClawWeixinSync,
    openClaw,
    content: [
      bridge.enabled && !bridgeMatches ? "本地桥接设置尚未按当前表单生效，请先保存设置。" : "",
      bridgeStatus.listening ? "本地桥接正在监听。" : "本地桥接未监听。",
      openClawWeixinSync.lastEvent,
      openClaw.content
    ]
      .filter(Boolean)
      .join(" ")
  };
}

function stripAnsiOutput(value) {
  return String(value || "")
    .replace(/\x1B\][^\x07]*(?:\x07|\x1B\\)/g, "")
    .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1B[@-Z\\-_]/g, "")
    .replace(/\r(?!\n)/g, "\n");
}

function getOpenClawGatewayRuntimeStatus() {
  return {
    running: !!(openClawGatewayProcess && !openClawGatewayProcess.killed),
    pid: openClawGatewayProcess && !openClawGatewayProcess.killed ? openClawGatewayProcess.pid : null,
    startedAt: openClawGatewayStartedAt,
    output: maskOpenClawOutput(openClawGatewayOutput).slice(-12000)
  };
}

function appendOpenClawGatewayOutput(source, chunk) {
  const content = maskOpenClawOutput(stripAnsiOutput(chunk.toString("utf8")));

  if (!content) {
    return;
  }

  weixinService.output(content);
  openClawGatewayOutput = `${openClawGatewayOutput}${openClawGatewayOutput ? "\n" : ""}${content}`.slice(-20000);
  sendPlatformGatewayEvent({
    type: "chunk",
    source,
    status: "running",
    content,
    runtime: getOpenClawGatewayRuntimeStatus()
  });
}

function stopOpenClawGatewayProcess() {
  const child = openClawGatewayProcess;
  openClawGatewayProcess = null;
  openClawGatewayStartedAt = "";

  if (child && !child.killed) {
    stopProcessTree(child);
  }
}

async function ensureOpenClawCliForGateway(settings) {
  const requestedCommand = getOpenClawCommand(settings);

  if (requestedCommand.toLowerCase() !== "openclaw") {
    const version = await runOpenClawCli(settings, ["--version"], { timeoutMs: 10000 });

    return version.ok
      ? {
          ok: true,
          content: `自定义 OpenClaw 命令可用：${maskOpenClawOutput(version.output).split(/\r?\n/)[0] || requestedCommand}`
        }
      : {
          ok: false,
          content: `自定义 OpenClaw 命令不可用：${maskOpenClawOutput(version.output || version.error)}`
        };
  }

  const bundled = path.join(getOpenClawToolHome(), "node_modules", ".bin", process.platform === "win32" ? "openclaw.cmd" : "openclaw");

  if (!fs.existsSync(bundled)) {
    sendPlatformGatewayEvent({
      type: "chunk",
      status: "running",
      content: "未找到桌宠内置 OpenClaw CLI，正在后台安装 openclaw@2026.6.8..."
    });

    const install = await runHiddenCommand(getNpmCommand(), ["install", "--prefix", getOpenClawToolHome(), "openclaw@2026.6.8"], {
      env: getOpenClawEnv(),
      timeoutMs: 180000
    });

    if (!install.ok) {
      return {
        ok: false,
        content: `后台安装 OpenClaw 失败：${maskOpenClawOutput(install.output || install.error)}`
      };
    }
  }

  const version = await runOpenClawCli(settings, ["--version"], { timeoutMs: 10000 });

  if (!version.ok) {
    return {
      ok: false,
      content: `OpenClaw CLI 检查失败：${maskOpenClawOutput(version.output || version.error)}`
    };
  }

  const weixin = await ensureOpenClawWeixinPlugin(settings);
  const mode = weixin.ok ? await syncOpenClawLocalGatewayConfig(settings) : { ok: false, output: weixin.content };

  return {
    ok: version.ok && weixin.ok && mode.ok,
    content: [
      mode.ok
        ? `OpenClaw CLI 已准备好：${maskOpenClawOutput(version.output).split(/\r?\n/)[0] || "openclaw"}；本地网关已固定为 127.0.0.1:${getOpenClawGatewayPort()}`
        : `OpenClaw CLI 可用，但本地网关配置修复失败：${maskOpenClawOutput(mode.output || mode.error)}`,
      weixin.content
    ]
      .filter(Boolean)
      .join("\n")
  };
}

async function ensureOpenClawWeixinPlugin(settings) {
  const existingPackageDir = findOpenClawWeixinPackageDir();

  if (existingPackageDir) {
    repairOpenClawLocalGatewayConfig();

    return {
      ok: true,
      content: "OpenClaw 微信插件已存在，已同步本地配置。"
    };
  }

  const channelList = await runOpenClawCli(settings, ["channels", "list", "--all"], { timeoutMs: 30000 });

  if (channelList.ok && /openclaw-weixin/i.test(channelList.output || "")) {
    return {
      ok: true,
      content: "OpenClaw 微信插件已可用。"
    };
  }

  sendPlatformLoginEvent({
    type: "chunk",
    source: "system",
    status: "running",
    content: "未检测到 openclaw-weixin 插件，正在用随包 npm 安装/修复微信插件..."
  });

  let install = {
    ok: false,
    output: ""
  };

  install = await runOpenClawCli(
    settings,
    ["plugins", "install", "@tencent-weixin/openclaw-weixin@2.4.6"],
    { timeoutMs: 240000 }
  );

  const installOutput = install.output || install.error || "";
  const alreadyExists = /plugin already exists|already exists|Use `openclaw plugins update/i.test(installOutput);

  if (!install.ok && !alreadyExists) {
    return {
      ok: false,
      content: `OpenClaw 微信插件安装失败：${maskOpenClawOutput(install.output || install.error)}`
    };
  }

  repairOpenClawLocalGatewayConfig();
  await runOpenClawCli(settings, ["plugins", "enable", "openclaw-weixin"], { timeoutMs: 20000 });
  const verify = await runOpenClawCli(settings, ["channels", "list", "--all"], { timeoutMs: 30000 });

  return verify.ok && /openclaw-weixin/i.test(verify.output || "")
    ? {
        ok: true,
        content: alreadyExists
          ? "OpenClaw 微信插件已存在，已继续启用并同步配置。"
          : "OpenClaw 微信插件安装/启用完成。"
      }
    : {
        ok: false,
        content: `OpenClaw 微信插件安装后仍未出现在 channel 列表：${maskOpenClawOutput(verify.output || verify.error)}`
      };
}

function getPortableNodeCommand() {
  const portableNode = path.join(getPortableNodeHome(), process.platform === "win32" ? "node.exe" : "node");

  if (fs.existsSync(portableNode)) {
    return portableNode;
  }

  const openClawNode = path.join(
    getOpenClawToolHome(),
    "node_modules",
    ".bin",
    process.platform === "win32" ? "node.exe" : "node"
  );

  if (fs.existsSync(openClawNode)) {
    return openClawNode;
  }

  return process.platform === "win32" ? "node.exe" : "node";
}

function findOpenClawWeixinPackageDir() {
  const roots = [
    path.join(getOpenClawHomeDir(), ".openclaw", "npm", "projects"),
    path.join(app.getPath("home"), ".openclaw", "npm", "projects")
  ];

  for (const root of roots) {
    try {
      if (!fs.existsSync(root)) {
        continue;
      }

      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !entry.name.includes("tencent-weixin-openclaw-weixin")) {
          continue;
        }

        const candidate = path.join(root, entry.name, "node_modules", "@tencent-weixin", "openclaw-weixin");

        if (fs.existsSync(path.join(candidate, "dist", "src", "auth", "login-qr.js"))) {
          return candidate;
        }
      }
    } catch {}
  }

  return "";
}

function writeDirectOpenClawWeixinLoginScript(packageDir) {
  const dir = path.join(app.getPath("userData"), "platform-scripts");
  fs.mkdirSync(dir, { recursive: true });
  const scriptPath = path.join(dir, "openclaw-weixin-direct-login.mjs");
  const loginQrUrl = pathToFileURL(path.join(packageDir, "dist", "src", "auth", "login-qr.js")).href;
  const accountsUrl = pathToFileURL(path.join(packageDir, "dist", "src", "auth", "accounts.js")).href;
  const inboundUrl = pathToFileURL(path.join(packageDir, "dist", "src", "messaging", "inbound.js")).href;
  const script = `
import { startWeixinLoginWithQr, displayQRCode, waitForWeixinLogin, DEFAULT_ILINK_BOT_TYPE } from ${JSON.stringify(loginQrUrl)};
import { saveWeixinAccount, registerWeixinAccountId, clearStaleAccountsForUserId, triggerWeixinChannelReload } from ${JSON.stringify(accountsUrl)};
import { clearContextTokensForAccount } from ${JSON.stringify(inboundUrl)};

const timeoutMs = 480000;
const accountId = process.env.PET_WEIXIN_ACCOUNT_ID || "default";
function normalizeAccountId(value) {
  return String(value || "")
    .trim()
    .replace(/@/g, "-")
    .replace(/\\./g, "-")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

console.log("正在获取微信 ClawBot 二维码...");
const startResult = await startWeixinLoginWithQr({
  accountId,
  botType: DEFAULT_ILINK_BOT_TYPE,
  verbose: true,
  force: true
});

if (!startResult.qrcodeUrl) {
  console.error(startResult.message || "未能获取二维码。请检查网络/代理后重试。");
  process.exit(2);
}

console.log("\\n用手机微信扫描以下二维码，以继续连接：\\n");
await displayQRCode(startResult.qrcodeUrl);
console.log("\\n二维码链接：" + startResult.qrcodeUrl);
console.log("\\n正在等待手机确认...\\n");

const waitResult = await waitForWeixinLogin({
  sessionKey: startResult.sessionKey,
  timeoutMs,
  botType: DEFAULT_ILINK_BOT_TYPE,
  verbose: true
});

if (waitResult.connected && waitResult.botToken && waitResult.accountId) {
  const normalizedId = normalizeAccountId(waitResult.accountId);
  saveWeixinAccount(normalizedId, {
    token: waitResult.botToken,
    baseUrl: waitResult.baseUrl,
    userId: waitResult.userId
  });
  registerWeixinAccountId(normalizedId);
  if (waitResult.userId) {
    clearStaleAccountsForUserId(normalizedId, waitResult.userId, clearContextTokensForAccount);
  }
  await triggerWeixinChannelReload();
  console.log("\\n已将此 OpenClaw 连接到微信。账号：" + normalizedId);
  process.exit(0);
}

if (waitResult.alreadyConnected) {
  console.log("\\n此 OpenClaw 已连接过微信，无需重复连接。");
  process.exit(0);
}

console.error(waitResult.message || "微信扫码登录未完成。");
process.exit(1);
`;

  fs.writeFileSync(scriptPath, script, "utf8");
  return scriptPath;
}

function writeOpenClawInlineBatch({ fileName, title, command, args, commandLines }) {
  const dir = path.join(app.getPath("userData"), "platform-scripts");
  fs.mkdirSync(dir, { recursive: true });
  const scriptPath = path.join(dir, fileName);
  const lines = Array.isArray(commandLines) && commandLines.length > 0
    ? commandLines
    : [buildBatchCommandLine(command, args)];
  const script = [
    "@echo off",
    "chcp 65001>nul",
    `title ${escapeBatchText(title)}`,
    "echo 小昕正在准备微信 ClawBot 扫码登录...",
    "echo 二维码或登录提示会显示在桌宠设置页，不再弹出独立 CMD。",
    "echo.",
    ...lines,
    "echo.",
    "echo 命令已结束。若手机端已扫码并启用插件，请回到桌宠点击后台启动/重启网关。"
  ].join("\r\n");

  fs.writeFileSync(scriptPath, script, "utf8");
  return scriptPath;
}

function extractOpenClawWeixinQrUrl(output) {
  const text = String(output || "");
  const matches = text.match(/https:\/\/liteapp\.weixin\.qq\.com\/q\/[^\s"'<>]+/gi) ||
    text.match(/https?:\/\/[^\s"'<>]*(?:qrcode|weixin|wechat|clawbot)[^\s"'<>]*/gi) ||
    [];
  const url = matches.length > 0 ? matches[matches.length - 1] : "";

  return url.replace(/[),.;，。；、]+$/g, "");
}

async function buildQrDataUrl(text) {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
    color: {
      dark: "#211b18",
      light: "#ffffff"
    }
  });
}

function emitOpenClawWeixinQrFromOutput(output, state) {
  const qrUrl = extractOpenClawWeixinQrUrl(output);

  if (!qrUrl || state.lastQrUrl === qrUrl) {
    return;
  }

  state.lastQrUrl = qrUrl;
  buildQrDataUrl(qrUrl)
    .then((qrDataUrl) => {
      sendPlatformLoginEvent({
        type: "qr",
        source: "system",
        status: "running",
        content: "二维码已生成，请用手机微信扫码。",
        qrUrl,
        qrDataUrl
      });
    })
    .catch(() => {
      sendPlatformLoginEvent({
        type: "qr",
        source: "system",
        status: "running",
        content: "二维码链接已生成；本机二维码图片生成失败，请复制链接或稍后重试。",
        qrUrl
      });
    });
}

async function startOpenClawLogin(settings) {
  if (process.platform !== "win32") {
    return {
      ok: false,
      content: "当前扫码登录启动器只支持 Windows。请手动运行 OpenClaw 登录命令。"
    };
  }

  try {
    if (openClawLoginProcess && !openClawLoginProcess.killed) {
      openClawLoginProcess.kill();
    }

    sendPlatformLoginEvent({
      type: "reset",
      status: "starting",
      content: "正在准备 OpenClaw 微信扫码登录，二维码会显示在这里。"
    });

    sendPlatformLoginEvent({
      type: "chunk",
      source: "system",
      status: "running",
      content: "正在检查 OpenClaw CLI..."
    });

    const ensureResult = await ensureOpenClawCliForGateway(settings);

    if (!ensureResult.ok) {
      sendPlatformLoginEvent({
        type: "error",
        status: "error",
        content: ensureResult.content
      });

      return ensureResult;
    }

    const weixinPackageDir = findOpenClawWeixinPackageDir();
    const directLoginScript = weixinPackageDir ? writeDirectOpenClawWeixinLoginScript(weixinPackageDir) : "";
    const loginCommand = directLoginScript ? getPortableNodeCommand() : getOpenClawExecutable(getOpenClawCommand(settings));
    const loginArgs = directLoginScript
      ? [directLoginScript]
      : [
          "channels",
          "login",
          "--channel",
          "openclaw-weixin"
        ];

    sendPlatformLoginEvent({
      type: "chunk",
      source: "system",
      status: "running",
      content: directLoginScript
        ? "正在用桌宠专用扫码流程获取二维码，请稍等..."
        : "正在直接启动微信扫码登录，请等待二维码..."
    });

    const spawnPlan = buildWindowsHiddenSpawnPlan(loginCommand, loginArgs);
    const child = spawn(spawnPlan.command, spawnPlan.args, {
      env: getOpenClawEnv(),
      windowsHide: true
    });
    openClawLoginProcess = child;
    let outputSeen = false;
    let loginOutput = "";
    const qrState = {
      lastQrUrl: ""
    };
    const noOutputTimer = setTimeout(() => {
      if (!outputSeen && openClawLoginProcess === child) {
        sendPlatformLoginEvent({
          type: "chunk",
          source: "system",
          status: "running",
          content:
            "扫码登录命令已启动，但暂时还没有输出。若一直空白，请检查网络/代理，或稍后再点一次“安装/扫码连接”。"
        });
      }
    }, 10000);

    const sendChunk = (source, chunk) => {
      const content = maskOpenClawOutput(stripAnsiOutput(chunk.toString("utf8")));

      if (!content) {
        return;
      }

      outputSeen = true;
      loginOutput = `${loginOutput}${content}`.slice(-12000);
      emitOpenClawWeixinQrFromOutput(loginOutput, qrState);
      sendPlatformLoginEvent({
        type: "chunk",
        source,
        status: "running",
        content
      });
    };

    child.stdout.on("data", (chunk) => sendChunk("stdout", chunk));
    child.stderr.on("data", (chunk) => sendChunk("stderr", chunk));
    child.on("error", (error) => {
      clearTimeout(noOutputTimer);
      sendPlatformLoginEvent({
        type: "error",
        status: "error",
        content: `扫码登录进程启动失败：${error.message || error}`
      });
    });
    child.on("close", (exitCode) => {
      clearTimeout(noOutputTimer);
      if (openClawLoginProcess === child) {
        openClawLoginProcess = null;
      }

      sendPlatformLoginEvent({
        type: "close",
        status: exitCode === 0 ? "done" : "error",
        content:
          exitCode === 0
            ? "扫码登录流程已结束，正在自动同步模型配置并后台重启网关。"
            : `扫码登录流程退出，退出码：${exitCode}。请查看上面的输出。`
      });

      if (exitCode !== 0 && /Unsupported channel|unknown channel|not found|未找到|没有.*channel/i.test(loginOutput)) {
        sendPlatformLoginEvent({
          type: "chunk",
          source: "system",
          status: "error",
          content:
            "没有检测到 OpenClaw 微信插件。请确认网络可访问 npm/GitHub 后再点一次“安装/扫码连接”，或手动运行：openclaw plugins install @tencent-weixin/openclaw-weixin@2.4.6"
        });
      }

      if (exitCode === 0) {
        weixinService.start(true)
          .then((result) => {
            sendPlatformLoginEvent({
              type: "chunk",
              source: "system",
              status: result && result.ok ? "done" : "error",
              content: result && result.content ? result.content : "OpenClaw Gateway 自动重启流程已结束。"
            });
          })
          .catch((error) => {
            sendPlatformLoginEvent({
              type: "error",
              status: "error",
              content: `扫码后自动重启网关失败：${errorToMessage(error)}`
            });
          });
      }
    });
  } catch (error) {
    return {
      ok: false,
      content: `启动设置页扫码登录失败：${error.message || error}`
    };
  }

  return {
    ok: true,
    content: "已在设置页启动 ClawBot 微信扫码流程。二维码或登录提示会显示在平台页的“微信扫码登录”区域。"
  };
}

const weixinService = createWeixinService({
  load: loadSettings,
  hasLogin: () => getOpenClawWeixinAccountIds().length > 0,
  launch: launchOpenClawGateway,
  stop: stopOpenClawGatewayProcess,
  running: () => getOpenClawGatewayRuntimeStatus().running,
  notify: message => broadcastToRenderer("weixin:state", message),
  check: async () => {
    const response = await fetch("http://127.0.0.1:" + getOpenClawGatewayPort() + "/healthz", {
      signal: AbortSignal.timeout(4000), redirect: "error"
    });
    return response.ok && (await response.json()).ok === true;
  }
});

async function launchOpenClawGateway(settings, current) {
  if (openClawGatewayProcess) {
    stopOpenClawGatewayProcess();
    await sleep(1000);
  }
  if (!current()) return { ok: false, content: "连接已取消" };
  if (!findOpenClawWeixinPackageDir()) return { ok: false, content: "未找到微信插件，请点安装/扫码连接" };
  const inUse = await new Promise(resolve => {
    const probe = require("node:net").createServer();
    probe.once("error", () => resolve(true));
    probe.listen(getOpenClawGatewayPort(), "127.0.0.1", () => probe.close(() => resolve(false)));
  });
  if (inUse) return { ok: false, content: "端口 18789 已被占用，未关闭其他程序" };
  if (!current()) return { ok: false, content: "连接已取消" };
  const syncResult = await syncOpenClawModelConfig(settings);
  if (!syncResult.ok || !current()) return syncResult;
  const args = ["gateway", "run", "--bind", "loopback", "--port", String(getOpenClawGatewayPort()), "--auth", "token"];
  const entry = path.join(getOpenClawToolHome(), "node_modules", "openclaw", "openclaw.mjs");
  const spawnPlan = getOpenClawCommand(settings) === "openclaw" && fs.existsSync(entry)
    ? { command: getPortableNodeCommand(), args: [entry, ...args] }
    : buildWindowsHiddenSpawnPlan(getOpenClawExecutable(getOpenClawCommand(settings)), args);

  try {
    openClawGatewayOutput = "";
    openClawGatewayStartedAt = new Date().toISOString();
    openClawGatewayProcess = spawn(spawnPlan.command, spawnPlan.args, {
      env: getOpenClawEnv(),
      windowsHide: true
    });
  } catch (error) {
    const content = `后台启动 OpenClaw Gateway 失败：${error.message || error}`;
    openClawGatewayProcess = null;
    openClawGatewayStartedAt = "";
    sendPlatformGatewayEvent({
      type: "error",
      status: "error",
      content
    });

    return {
      ok: false,
      content
    };
  }

  const child = openClawGatewayProcess;
  sendPlatformGatewayEvent({
    type: "start",
    status: "running",
    content: syncResult.ok
      ? "OpenClaw Gateway 已在后台启动，不会再弹出 CMD 窗口。"
      : `OpenClaw Gateway 已在后台启动，但模型同步未完成：${syncResult.content}`,
    runtime: getOpenClawGatewayRuntimeStatus()
  });

  child.stdout.on("data", chunk => { if (child === openClawGatewayProcess) appendOpenClawGatewayOutput("stdout", chunk); });
  child.stderr.on("data", chunk => { if (child === openClawGatewayProcess) appendOpenClawGatewayOutput("stderr", chunk); });
  child.on("error", (error) => {
    const content = `OpenClaw Gateway 后台进程错误：${error.message || error}`;
    sendPlatformGatewayEvent({
      type: "error",
      status: "error",
      content,
      runtime: getOpenClawGatewayRuntimeStatus()
    });
  });
  child.on("close", (exitCode) => {
    if (openClawGatewayProcess !== child) return;
    openClawGatewayProcess = null;
    weixinService.exited();

    sendPlatformGatewayEvent({
      type: "close",
      status: exitCode === 0 ? "done" : "error",
      content: `OpenClaw Gateway 后台进程已退出，退出码：${exitCode}。`,
      runtime: getOpenClawGatewayRuntimeStatus()
    });
  });

  return {
    ok: true,
    content: syncResult.ok
      ? "已同步模型配置，并在后台启动 OpenClaw Gateway。现在可以直接用微信给 ClawBot 发消息测试。"
      : `已在后台启动 OpenClaw Gateway，但模型同步未完成：${syncResult.content}`
  };
}

function buildWindowsVoiceScript(language) {
  const languageLiteral = JSON.stringify(language || "zh-CN");

  return `
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding -ArgumentList $false
$ErrorActionPreference = "Stop"
$lang = ${languageLiteral}

function Write-PetLine([string]$kind, [string]$message) {
  [Console]::Out.WriteLine("__PET_" + $kind + "__:" + $message)
  [Console]::Out.Flush()
}

try {
  Add-Type -AssemblyName System.Speech
  try {
    $culture = [System.Globalization.CultureInfo]::GetCultureInfo($lang)
    $recognizer = New-Object System.Speech.Recognition.SpeechRecognitionEngine($culture)
  } catch {
    $recognizer = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  }

  $recognizer.SetInputToDefaultAudioDevice()
  $grammar = New-Object System.Speech.Recognition.DictationGrammar
  $recognizer.LoadGrammar($grammar)

  try {
    $wakeChoices = New-Object System.Speech.Recognition.Choices
    @("你好小昕", "你好小新", "你好小欣", "你好晓昕", "小昕", "小新", "小欣", "晓昕") | ForEach-Object {
      [void]$wakeChoices.Add($_)
    }
    $wakeBuilder = New-Object System.Speech.Recognition.GrammarBuilder
    $wakeBuilder.Culture = $recognizer.RecognizerInfo.Culture
    $wakeBuilder.Append($wakeChoices)
    $wakeBuilder.AppendDictation()
    $wakeGrammar = New-Object System.Speech.Recognition.Grammar($wakeBuilder)
    $wakeGrammar.Name = "pet-wake"
    $recognizer.LoadGrammar($wakeGrammar)
  } catch {
    Write-PetLine "STATUS" ("wake-grammar-fallback:" + $_.Exception.Message)
  }

  $speechHandler = [System.EventHandler[System.Speech.Recognition.SpeechRecognizedEventArgs]]{
    param($sender, $eventArgs)
    if ($eventArgs.Result -and $eventArgs.Result.Confidence -ge 0.05) {
      [Console]::Out.WriteLine("__PET_VOICE__:" + $eventArgs.Result.Text)
      [Console]::Out.Flush()
    }
  }
  $recognizer.add_SpeechRecognized($speechHandler)

  $recognizer.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
  Write-PetLine "STATUS" "system-listening"

  while ($true) {
    Start-Sleep -Milliseconds 250
  }
} catch {
  Write-PetLine "ERROR" $_.Exception.Message
  Start-Sleep -Seconds 1
  exit 1
} finally {
  if ($recognizer) {
    try { $recognizer.RecognizeAsyncCancel() } catch {}
    try { $recognizer.Dispose() } catch {}
  }
}
`.trim();
}

function handleVoiceOutputLine(line) {
  const text = String(line || "").trim();

  if (!text) {
    return;
  }

  if (text.startsWith("__PET_VOICE__:")) {
    sendVoiceEvent("voice:transcript", text.slice("__PET_VOICE__:".length).trim());
    return;
  }

  if (text.startsWith("__PET_STATUS__:")) {
    sendVoiceEvent("voice:status", text.slice("__PET_STATUS__:".length).trim());
    return;
  }

  if (text.startsWith("__PET_ERROR__:")) {
    sendVoiceEvent("voice:error", text.slice("__PET_ERROR__:".length).trim());
  }
}

function appendVoiceOutput(chunk) {
  voiceBuffer += chunk;
  const lines = voiceBuffer.split(/\r?\n/);
  voiceBuffer = lines.pop() || "";

  for (const line of lines) {
    handleVoiceOutputLine(line);
  }
}

function stopWindowsVoiceListener() {
  if (!voiceProcess) {
    return { ok: true, content: "Windows 语音监听未运行。" };
  }

  const child = voiceProcess;
  voiceProcess = null;
  voiceBuffer = "";
  voiceProcessLanguage = "";
  child.removeAllListeners();

  try {
    child.kill();
  } catch (error) {
    return { ok: false, content: `关闭 Windows 语音监听失败：${error.message || error}` };
  }

  sendVoiceEvent("voice:status", "system-stopped");
  return { ok: true, content: "Windows 语音监听已停止。" };
}

function startWindowsVoiceListener(options = {}) {
  if (process.platform !== "win32") {
    return { ok: false, content: "当前备用语音识别只支持 Windows。" };
  }

  const language = String(options.language || "zh-CN");

  if (voiceProcess && voiceProcessLanguage === language) {
    return { ok: true, content: "Windows 语音监听已在运行。" };
  }

  if (voiceProcess) {
    stopWindowsVoiceListener();
  }

  const script = buildWindowsVoiceScript(language);
  const encoded = Buffer.from(script, "utf16le").toString("base64");

  try {
    voiceProcess = spawn(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
      {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true
      }
    );
    voiceProcessLanguage = language;
  } catch (error) {
    voiceProcess = null;
    voiceProcessLanguage = "";
    return { ok: false, content: `启动 Windows 语音监听失败：${error.message || error}` };
  }

  voiceProcess.stdout.setEncoding("utf8");
  voiceProcess.stderr.setEncoding("utf8");
  voiceProcess.stdout.on("data", appendVoiceOutput);
  voiceProcess.stderr.on("data", (chunk) => {
    const text = String(chunk || "").trim();
    if (text) {
      sendVoiceEvent("voice:status", text);
    }
  });
  voiceProcess.on("error", (error) => {
    sendVoiceEvent("voice:error", error.message || String(error));
  });
  voiceProcess.on("exit", () => {
    voiceProcess = null;
    voiceBuffer = "";
    voiceProcessLanguage = "";
    sendVoiceEvent("voice:status", "system-stopped");
  });

  return { ok: true, content: "Windows 语音监听已启动。" };
}

function getPortableBaseDir() {
  return (
    process.env.PORTABLE_EXECUTABLE_DIR ||
    (app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, ".."))
  );
}

function resolveRuntimePath(candidate, fallbackRelativePath) {
  const raw = String(candidate || fallbackRelativePath || "").trim();

  if (!raw) {
    return "";
  }

  if (path.isAbsolute(raw)) {
    return raw;
  }

  const candidates = [
    path.join(getPortableBaseDir(), raw),
    path.join(__dirname, "..", raw),
    path.join(process.cwd(), raw)
  ];

  if (app.isPackaged && process.resourcesPath) {
    candidates.unshift(path.join(process.resourcesPath, "app.asar.unpacked", raw));
  }

  return candidates.find((item) => fs.existsSync(item)) || candidates[0];
}

function resolveTtsCommand(command) {
  const raw = String(command || "python").trim() || "python";

  if (raw !== "python") {
    return path.isAbsolute(raw) || raw.includes("\\") || raw.includes("/")
      ? resolveRuntimePath(raw, raw)
      : raw;
  }

  const candidates = [
    path.join(getPortableBaseDir(), "runtime", "tts-python", "python.exe"),
    path.join(getPortableBaseDir(), "runtime", "python", "python.exe"),
    path.join(__dirname, "..", "runtime", "tts-python", "python.exe"),
    path.join(__dirname, "..", "runtime", "python", "python.exe"),
    process.env.PET_TTS_PYTHON,
    raw
  ].filter(Boolean);

  return candidates.find((item) => item === "python" || fs.existsSync(item)) || raw;
}

function getTtsRuntimeDir() {
  return path.join(getPortableBaseDir(), "runtime");
}

function getTtsRuntimeEnv() {
  const runtimeDir = getTtsRuntimeDir();
  fs.mkdirSync(path.join(runtimeDir, "model-cache", "huggingface", "hub"), { recursive: true });
  fs.mkdirSync(path.join(runtimeDir, "model-cache", "modelscope"), { recursive: true });
  return {
    PYTHONIOENCODING: "utf-8",
    HF_HOME: path.join(runtimeDir, "hf-home"),
    HUGGINGFACE_HUB_CACHE: path.join(runtimeDir, "model-cache", "huggingface", "hub"),
    MODELSCOPE_CACHE: path.join(runtimeDir, "model-cache", "modelscope")
  };
}

function resolveTtsModel(voice) {
  const raw = String((voice && voice.ttsModel) || "").trim();

  if (!raw) {
    return "";
  }

  if (path.isAbsolute(raw) || raw.includes("\\") || raw.includes("/")) {
    const resolved = resolveRuntimePath(raw, raw);
    return fs.existsSync(resolved) ? resolved : raw;
  }

  const localName = raw.split("/").pop();
  const localModelDir = path.join(getPortableBaseDir(), "runtime", "models", localName);

  if (fs.existsSync(localModelDir)) {
    return localModelDir;
  }

  return raw;
}

function createTtsTempPaths(extension = "wav") {
  const dir = path.join(app.getPath("userData"), "tts-cache");
  fs.mkdirSync(dir, { recursive: true });

  const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const safeExtension = String(extension || "wav").replace(/^\./, "").replace(/[^\w-]/g, "") || "wav";
  return {
    requestPath: path.join(dir, `${stamp}.json`),
    outputPath: path.join(dir, `${stamp}.${safeExtension}`)
  };
}

function getTtsServerUrl(voice) {
  const host = String((voice && voice.ttsServerHost) || "127.0.0.1").trim() || "127.0.0.1";
  const port = Math.min(Math.max(Number((voice && voice.ttsServerPort) || 9880), 1024), 65535);
  return `http://${host}:${port}`;
}

async function fetchJsonWithTimeout(url, options = {}) {
  const timeoutMs = Math.max(1, Number(options.timeoutMs || 1000));
  const parentSignal = options.signal;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromParent = () => controller.abort();

  if (parentSignal && parentSignal.aborted) {
    controller.abort();
  } else if (parentSignal) {
    parentSignal.addEventListener("abort", abortFromParent, { once: true });
  }

  try {
    const response = await fetch(url, {
      method: options.method || "GET",
      headers: options.headers,
      body: options.body,
      signal: controller.signal
    });
    const raw = await response.text();
    let payload = null;

    try {
      payload = raw ? JSON.parse(raw) : null;
    } catch (error) {
      payload = null;
    }

    if (!response.ok) {
      const message =
        payload && (payload.error || payload.content)
          ? payload.error || payload.content
          : raw.slice(0, 600) || `HTTP ${response.status}`;
      throw new Error(message);
    }

    return payload || {};
  } finally {
    clearTimeout(timeout);
    if (parentSignal) {
      parentSignal.removeEventListener("abort", abortFromParent);
    }
  }
}

async function fetchBufferWithTimeout(url, options = {}) {
  const timeoutMs = Math.max(1, Number(options.timeoutMs || 1000));
  const parentSignal = options.signal;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromParent = () => controller.abort();

  if (parentSignal && parentSignal.aborted) {
    controller.abort();
  } else if (parentSignal) {
    parentSignal.addEventListener("abort", abortFromParent, { once: true });
  }

  try {
    const response = await fetch(url, {
      method: options.method || "GET",
      headers: options.headers,
      body: options.body,
      signal: controller.signal
    });

    if (!response.ok) {
      const raw = await response.text();
      let payload = null;

      try {
        payload = raw ? JSON.parse(raw) : null;
      } catch (error) {
        payload = null;
      }

      const message =
        payload && (payload.message || payload.Exception || payload.error || payload.content)
          ? [payload.message, payload.Exception || payload.error || payload.content].filter(Boolean).join("：")
          : raw.slice(0, 600) || `HTTP ${response.status}`;
      const error = new Error(message);
      error.status = response.status;
      error.responseText = raw;
      throw error;
    }

    return Buffer.from(await response.arrayBuffer());
  } finally {
    clearTimeout(timeout);
    if (parentSignal) {
      parentSignal.removeEventListener("abort", abortFromParent);
    }
  }
}

function getGptSovitsApiUrl(voice) {
  const raw = String((voice && voice.ttsApiUrl) || "").trim();
  const fallback = getTtsServerUrl({ ...voice, ttsServerPort: (voice && voice.ttsServerPort) || 9880 });
  const value = raw || fallback;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `http://${value}`;
  return withProtocol.replace(/\/+$/, "");
}

function getGptSovitsEndpoint(voice) {
  try {
    const url = new URL(getGptSovitsApiUrl(voice));
    return {
      host: url.hostname || "127.0.0.1",
      port: Number(url.port || (url.protocol === "https:" ? 443 : 80))
    };
  } catch (error) {
    return {
      host: "127.0.0.1",
      port: Math.min(Math.max(Number((voice && voice.ttsServerPort) || 9880), 1024), 65535)
    };
  }
}

async function checkGptSovitsApi(voice, timeoutMs = 1000) {
  try {
    const timeout = Math.max(1, Number(timeoutMs || 1000));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(`${getGptSovitsApiUrl(voice)}/docs`, {
        method: "GET",
        signal: controller.signal
      });
      return response.ok;
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    return false;
  }
}

function stopGptSovitsApiServer() {
  gptSovitsApiStartPromise = null;

  if (!gptSovitsApiProcess) {
    return;
  }

  const child = gptSovitsApiProcess;
  gptSovitsApiProcess = null;

  try {
    if (!child.killed) {
      child.kill();
    }
  } catch {}
}

async function waitForGptSovitsApi(voice, timeoutMs = 180000) {
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    if (await checkGptSovitsApi(voice, 1200)) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 1500));
  }

  return false;
}

async function ensureGptSovitsApi(voice, signal) {
  if (await checkGptSovitsApi(voice, 1000)) {
    return { ok: true, started: false };
  }

  if (voice.ttsAutoStartServer !== true) {
    return { ok: true, started: false };
  }

  if (gptSovitsApiStartPromise) {
    return gptSovitsApiStartPromise;
  }

  gptSovitsApiStartPromise = (async () => {
    const scriptPath = resolveRuntimePath(voice.ttsServerScriptPath, "scripts/start-gpt-sovits-api.ps1");

    if (!fs.existsSync(scriptPath)) {
      return {
        ok: false,
        content: `未找到 GPT-SoVITS 启动脚本：${scriptPath}`
      };
    }

    const endpoint = getGptSovitsEndpoint(voice);
    const args = [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      scriptPath,
      "-HostName",
      endpoint.host,
      "-Port",
      String(endpoint.port),
      "-Device",
      voice.ttsDevice || "auto"
    ];
    gptSovitsApiOutput = "";

    try {
      stopGptSovitsApiServer();
      gptSovitsApiProcess = spawn("powershell.exe", args, {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          PYTHONUTF8: "1",
          PYTHONIOENCODING: "utf-8"
        }
      });
    } catch (error) {
      gptSovitsApiProcess = null;
      return {
        ok: false,
        content: `启动 GPT-SoVITS API 失败：${error.message || error}`
      };
    }

    gptSovitsApiProcess.stdout.setEncoding("utf8");
    gptSovitsApiProcess.stderr.setEncoding("utf8");
    gptSovitsApiProcess.stdout.on("data", (chunk) => {
      gptSovitsApiOutput = `${gptSovitsApiOutput}${chunk}`.slice(-5000);
      debugLog("gpt-sovits-stdout", String(chunk).trim());
    });
    gptSovitsApiProcess.stderr.on("data", (chunk) => {
      gptSovitsApiOutput = `${gptSovitsApiOutput}${chunk}`.slice(-5000);
      debugLog("gpt-sovits-stderr", String(chunk).trim());
    });
    gptSovitsApiProcess.on("exit", () => {
      gptSovitsApiProcess = null;
      gptSovitsApiStartPromise = null;
    });
    gptSovitsApiProcess.on("error", (error) => {
      gptSovitsApiOutput = `${gptSovitsApiOutput}\n${error.message || error}`.slice(-5000);
    });

    const ready = await waitForGptSovitsApi(voice, Math.max(60, Number(voice.ttsTimeoutSeconds || 300)) * 1000);

    if (!ready) {
      const detail = gptSovitsApiOutput.trim();
      stopGptSovitsApiServer();
      return {
        ok: false,
        content: `GPT-SoVITS API 启动超时。${detail ? `\n${detail}` : ""}`
      };
    }

    return { ok: true, started: true };
  })();

  if (signal) {
    const abortHandler = () => stopGptSovitsApiServer();
    signal.addEventListener("abort", abortHandler, { once: true });
    try {
      return await gptSovitsApiStartPromise;
    } finally {
      signal.removeEventListener("abort", abortHandler);
    }
  }

  return gptSovitsApiStartPromise;
}

function mapGptSovitsLanguage(value, fallback = "zh") {
  const raw = String(value || "").trim().toLowerCase();

  if (["zh", "en", "ja", "ko", "yue"].includes(raw)) {
    return raw;
  }

  if (raw.startsWith("en")) {
    return "en";
  }

  if (raw.startsWith("ja") || raw.startsWith("jp")) {
    return "ja";
  }

  if (raw.startsWith("ko")) {
    return "ko";
  }

  return fallback;
}

function formatGptSovitsError(error, voice) {
  const message = error && error.message ? String(error.message) : String(error || "");
  const code = error && error.cause && error.cause.code ? String(error.cause.code) : "";
  const apiUrl = getGptSovitsApiUrl(voice);

  if (
    message === "fetch failed" ||
    code === "ECONNREFUSED" ||
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    message.includes("Failed to fetch")
  ) {
    return `无法连接 GPT-SoVITS API：${apiUrl}。请先启动 GPT-SoVITS 的 api_v2.py，并确认端口是 9880。`;
  }

  if (error && error.name === "AbortError") {
    return "GPT-SoVITS 调用超时或已被停止。";
  }

  return `GPT-SoVITS 调用失败：${message}`;
}

async function checkTtsServer(voice, timeoutMs = 1000) {
  try {
    const payload = await fetchJsonWithTimeout(`${getTtsServerUrl(voice)}/health`, { timeoutMs });
    return Boolean(payload && payload.ok && payload.service === "anime-desktop-pet-qwen3-tts");
  } catch (error) {
    return false;
  }
}

function stopLocalTtsServer() {
  ttsServerStartPromise = null;

  if (!ttsServerProcess) {
    return;
  }

  const child = ttsServerProcess;
  ttsServerProcess = null;

  try {
    if (!child.killed) {
      child.kill();
    }
  } catch {}
}

async function waitForTtsServer(voice, timeoutMs = 15000) {
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    if (await checkTtsServer(voice, 900)) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return false;
}

async function ensureTtsServer(voice) {
  if (await checkTtsServer(voice, 800)) {
    return { ok: true, url: getTtsServerUrl(voice), started: false };
  }

  if (voice.ttsAutoStartServer === false) {
    return {
      ok: false,
      content: `本地 TTS 服务未运行：${getTtsServerUrl(voice)}`
    };
  }

  if (ttsServerStartPromise) {
    return ttsServerStartPromise;
  }

  ttsServerStartPromise = (async () => {
    const scriptPath = resolveRuntimePath(voice.ttsServerScriptPath, "tts/qwen3_tts_server.py");

    if (!fs.existsSync(scriptPath)) {
      return {
        ok: false,
        content: `未找到 Qwen3-TTS 服务脚本：${scriptPath}`
      };
    }

    const command = resolveTtsCommand(voice.ttsCommand);
    const host = String(voice.ttsServerHost || "127.0.0.1").trim() || "127.0.0.1";
    const port = Math.min(Math.max(Number(voice.ttsServerPort || 9880), 1024), 65535);
    ttsServerOutput = "";

    try {
      stopLocalTtsServer();
      ttsServerProcess = spawn(command, [scriptPath, "--host", host, "--port", String(port)], {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          ...getTtsRuntimeEnv()
        }
      });
    } catch (error) {
      ttsServerProcess = null;
      return {
        ok: false,
        content: `启动本地 TTS 服务失败：${error.message || error}`
      };
    }

    ttsServerProcess.stdout.setEncoding("utf8");
    ttsServerProcess.stderr.setEncoding("utf8");
    ttsServerProcess.stdout.on("data", (chunk) => {
      ttsServerOutput = `${ttsServerOutput}${chunk}`.slice(-5000);
      debugLog("tts-server-stdout", String(chunk).trim());
    });
    ttsServerProcess.stderr.on("data", (chunk) => {
      ttsServerOutput = `${ttsServerOutput}${chunk}`.slice(-5000);
      debugLog("tts-server-stderr", String(chunk).trim());
    });
    ttsServerProcess.on("exit", () => {
      ttsServerProcess = null;
      ttsServerStartPromise = null;
    });
    ttsServerProcess.on("error", (error) => {
      ttsServerOutput = `${ttsServerOutput}\n${error.message || error}`.slice(-5000);
    });

    const ready = await waitForTtsServer({ ...voice, ttsServerHost: host, ttsServerPort: port }, 15000);

    if (!ready) {
      const detail = ttsServerOutput.trim();
      stopLocalTtsServer();
      return {
        ok: false,
        content: `本地 TTS 服务启动超时。${detail ? `\n${detail}` : ""}`
      };
    }

    return { ok: true, url: getTtsServerUrl({ ...voice, ttsServerHost: host, ttsServerPort: port }), started: true };
  })();

  const result = await ttsServerStartPromise;
  if (!result.ok) {
    ttsServerStartPromise = null;
  }
  return result;
}

async function prewarmTtsService(reason = "startup") {
  const settings = loadSettings();
  const voice = settings.voice || {};

  if (
    voice.speakReplies === false ||
    voice.ttsProvider !== "gpt-sovits"
  ) {
    return { ok: false, content: "TTS 预热未启用。" };
  }

  const referenceAudioPath = resolveReferenceAudioPath(voice);

  if (!fs.existsSync(referenceAudioPath)) {
    return {
      ok: false,
      content: `TTS 预热失败，未找到参考音频：${referenceAudioPath}`
    };
  }

  sendVoiceEvent("voice:status", "正在预热 GPT-SoVITS...");

  try {
    const server = await ensureGptSovitsApi(voice);
    if (!server.ok) {
      throw new Error(server.content || "GPT-SoVITS API 不可用。");
    }

    await maybeApplyGptSovitsWeights(voice);
    const audio = await fetchGptSovitsAudio({
      voice,
      text: "预热",
      referenceAudioPath
    });

    const cacheDir = path.join(app.getPath("userData"), "tts-cache");
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, "prewarm.wav"), audio);
    sendVoiceEvent("voice:status", "GPT-SoVITS 已预热。");
    debugLog("tts-prewarm", { reason, provider: "gpt-sovits", bytes: audio.length });
    return { ok: true, provider: "gpt-sovits", bytes: audio.length };
  } catch (error) {
    const content = `GPT-SoVITS 预热失败：${error.message || error}`;
    sendVoiceEvent("voice:status", content);
    debugLog("tts-prewarm-error", { reason, error: error.message || String(error) });
    return { ok: false, content };
  }
}

function runProcess(command, args, options = {}) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const signal = options.signal;
    const timeoutMs = Math.max(10, Number(options.timeoutSeconds || 180)) * 1000;

    if (signal && signal.aborted) {
      resolve({
        ok: false,
        aborted: true,
        stdout,
        stderr,
        error: new Error("已停止当前生成/操作。")
      });
      return;
    }

    let child;
    try {
      child = trackTaskProcess(spawn(command, args, {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          ...(options.env || {}),
          PYTHONIOENCODING: "utf-8"
        }
      }));
    } catch (error) {
      resolve({ ok: false, stdout, stderr, error });
      return;
    }

    const cleanupSignal = () => {
      if (signal) {
        signal.removeEventListener("abort", abortHandler);
      }
    };
    const abortHandler = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      cleanupSignal();
      try {
        child.kill();
      } catch {}
      resolve({
        ok: false,
        aborted: true,
        stdout,
        stderr,
        error: new Error("已停止当前生成/操作。")
      });
    };

    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      cleanupSignal();
      try {
        child.kill();
      } catch {}
      resolve({
        ok: false,
        stdout,
        stderr,
        error: new Error(`TTS 命令超时：${Math.round(timeoutMs / 1000)} 秒`)
      });
    }, timeoutMs);

    if (signal) {
      signal.addEventListener("abort", abortHandler, { once: true });
    }

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      cleanupSignal();
      resolve({ ok: false, stdout, stderr, error });
    });
    child.on("exit", (code) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      cleanupSignal();
      resolve({ ok: code === 0, code, stdout, stderr });
    });
  });
}

function summarizeProcessFailure(result) {
  const detail = String((result && (result.stderr || result.stdout)) || "").trim();
  const error = result && result.error ? result.error.message || String(result.error) : "";
  return detail || error || "TTS 命令执行失败。";
}

function resolveAudioPlaybackPath(payload = {}) {
  const raw = String(payload.outputPath || payload.filePath || payload.audioUrl || "").trim();

  if (!raw) {
    return "";
  }

  if (raw.startsWith("file:")) {
    try {
      return fileURLToPath(raw);
    } catch {
      return "";
    }
  }

  return path.isAbsolute(raw) ? raw : "";
}

async function playAudioFileWithWindowsMedia(payload = {}) {
  if (process.platform !== "win32") {
    return { ok: false, content: "当前系统不支持 Windows 后台音频播放。" };
  }

  const filePath = resolveAudioPlaybackPath(payload);
  if (!filePath || !fs.existsSync(filePath)) {
    return { ok: false, content: "没有找到可播放的 TTS 音频文件。" };
  }

  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore
$file = $env:XIAOXIN_TTS_AUDIO
$player = New-Object System.Windows.Media.MediaPlayer
$player.Open([Uri]::new($file))
$player.Volume = 1
$player.Play()
$deadline = [DateTime]::UtcNow.AddSeconds(10)
while (-not $player.NaturalDuration.HasTimeSpan -and [DateTime]::UtcNow -lt $deadline) {
  Start-Sleep -Milliseconds 80
}
if ($player.NaturalDuration.HasTimeSpan) {
  $duration = [Math]::Min([Math]::Max([int]$player.NaturalDuration.TimeSpan.TotalMilliseconds + 350, 500), 180000)
  Start-Sleep -Milliseconds $duration
} else {
  Start-Sleep -Milliseconds 2500
}
$player.Stop()
$player.Close()
`;
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  const result = await runProcess("powershell.exe", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], {
    timeoutSeconds: Math.max(15, Number(payload.timeoutSeconds || 240)),
    env: {
      XIAOXIN_TTS_AUDIO: filePath
    }
  });

  return {
    ok: result.ok,
    content: result.ok ? "TTS 音频已通过 Windows 后台播放。" : `Windows 后台播放失败：${summarizeProcessFailure(result)}`,
    filePath
  };
}

function buildTtsRequest({ voice, text, outputPath, referenceAudioPath }) {
  return {
    text,
    outputPath,
    model: resolveTtsModel(voice),
    referenceAudioPath,
    referenceText: voice.ttsReferenceText || "",
    language: voice.language || "zh-CN",
    device: voice.ttsDevice || "auto"
  };
}

function resolveOptionalRuntimePath(candidate) {
  const raw = String(candidate || "").trim();

  if (!raw) {
    return "";
  }

  return resolveRuntimePath(raw, raw);
}

function buildGptSovitsRequest({ voice, text, referenceAudioPath }) {
  const textLang = mapGptSovitsLanguage(voice.ttsTextLang || voice.language, "zh");
  const promptLang = mapGptSovitsLanguage(voice.ttsPromptLang || textLang, textLang);
  const streamingMode = Number.isFinite(Number(voice.ttsStreamingMode)) ? Number(voice.ttsStreamingMode) : 0;
  const speedFactor = Number.isFinite(Number(voice.ttsSpeedFactor)) ? Number(voice.ttsSpeedFactor) : 1;
  const batchSize = Number.isFinite(Number(voice.ttsBatchSize)) ? Number(voice.ttsBatchSize) : 1;

  return {
    text,
    text_lang: textLang,
    ref_audio_path: referenceAudioPath,
    prompt_text: getGptSovitsPromptText(voice),
    prompt_lang: promptLang,
    text_split_method: voice.ttsTextSplitMethod || "cut5",
    batch_size: Math.min(Math.max(Math.round(batchSize), 1), 8),
    batch_threshold: 0.75,
    split_bucket: true,
    speed_factor: Math.min(Math.max(speedFactor, 0.5), 2),
    fragment_interval: 0.3,
    seed: -1,
    media_type: "wav",
    streaming_mode: Math.min(Math.max(Math.round(streamingMode), 0), 3),
    parallel_infer: true,
    repetition_penalty: 1.35,
    sample_steps: 32,
    super_sampling: false,
    overlap_length: 2,
    min_chunk_length: 16
  };
}

function getGptSovitsPromptText(voice) {
  return String((voice && voice.ttsReferenceText) || "").trim();
}

function buildGptSovitsLegacyRequest({ voice, text, referenceAudioPath }) {
  const textLang = mapGptSovitsLanguage(voice.ttsTextLang || voice.language, "zh");
  const promptLang = mapGptSovitsLanguage(voice.ttsPromptLang || textLang, textLang);

  return {
    text,
    text_language: textLang,
    refer_wav_path: referenceAudioPath,
    prompt_text: getGptSovitsPromptText(voice),
    prompt_language: promptLang
  };
}

async function fetchGptSovitsAudio({ voice, text, referenceAudioPath, signal }) {
  const apiUrl = getGptSovitsApiUrl(voice);
  const timeoutMs = Math.max(30, Number(voice.ttsTimeoutSeconds || 300)) * 1000;
  const preferredMode = gptSovitsApiModeByUrl.get(apiUrl);
  const modes = preferredMode ? [preferredMode] : ["v2", "legacy"];
  let lastError = null;

  for (const mode of modes) {
    const isLegacy = mode === "legacy";
    const request = isLegacy
      ? buildGptSovitsLegacyRequest({ voice, text, referenceAudioPath })
      : buildGptSovitsRequest({ voice, text, referenceAudioPath });
    const url = isLegacy ? `${apiUrl}/` : `${apiUrl}/tts`;

    try {
      const audio = await fetchBufferWithTimeout(url, {
        method: "POST",
        timeoutMs,
        signal,
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(request)
      });
      gptSovitsApiModeByUrl.set(apiUrl, mode);
      return audio;
    } catch (error) {
      lastError = error;

      if (preferredMode || (signal && signal.aborted)) {
        throw error;
      }

      if (![404, 405, 422].includes(Number(error.status || 0))) {
        throw error;
      }
    }
  }

  throw lastError || new Error("GPT-SoVITS API 没有返回音频。");
}

function resolveReferenceAudioPath(voice) {
  return resolveRuntimePath(
    voice.ttsReferenceAudioPath,
    "tts/reference/sample.wav"
  );
}

async function maybeApplyGptSovitsWeights(voice, signal) {
  const apiUrl = getGptSovitsApiUrl(voice);
  const gptWeightsPath = resolveOptionalRuntimePath(voice.ttsGptWeightsPath);
  const sovitsWeightsPath = resolveOptionalRuntimePath(voice.ttsSovitsWeightsPath);
  const nextKey = `${apiUrl}|${gptWeightsPath}|${sovitsWeightsPath}`;

  if (gptWeightsPath && !fs.existsSync(gptWeightsPath)) {
    throw new Error(`未找到 GPT 权重：${gptWeightsPath}`);
  }

  if (sovitsWeightsPath && !fs.existsSync(sovitsWeightsPath)) {
    throw new Error(`未找到 SoVITS 权重：${sovitsWeightsPath}`);
  }

  if (nextKey === gptSovitsWeightsKey) {
    return;
  }

  const timeoutMs = Math.max(30, Number(voice.ttsTimeoutSeconds || 300)) * 1000;

  if (gptWeightsPath) {
    await fetchJsonWithTimeout(`${apiUrl}/set_gpt_weights?${new URLSearchParams({ weights_path: gptWeightsPath })}`, {
      timeoutMs,
      signal
    });
  }

  if (sovitsWeightsPath) {
    await fetchJsonWithTimeout(
      `${apiUrl}/set_sovits_weights?${new URLSearchParams({ weights_path: sovitsWeightsPath })}`,
      {
        timeoutMs,
        signal
      }
    );
  }

  gptSovitsWeightsKey = nextKey;
}

async function synthesizeViaEdgeTts({ voice, text, signal }) {
  const tempPaths = createTtsTempPaths("mp3");
  const textPath = tempPaths.outputPath.replace(/\.mp3$/i, ".txt");
  const timeoutMs = Math.max(30, Number(voice.ttsTimeoutSeconds || 120)) * 1000;
  const selectedVoice = String(voice.ttsEdgeVoice || "zh-CN-XiaoxiaoNeural").trim() || "zh-CN-XiaoxiaoNeural";
  const commands = getEdgeTtsCommands(voice);
  const failures = [];

  fs.writeFileSync(textPath, text, "utf8");

  try {
    for (const command of commands) {
      const result = await runProcess(
        command,
        [
          "-m",
          "edge_tts",
          "--voice",
          selectedVoice,
          "--file",
          textPath,
          "--write-media",
          tempPaths.outputPath,
          "--rate",
          String(voice.ttsEdgeRate || "+0%"),
          "--pitch",
          String(voice.ttsEdgePitch || "+0Hz"),
          "--volume",
          String(voice.ttsEdgeVolume || "+0%")
        ],
        {
          signal,
          timeoutSeconds: Math.ceil(timeoutMs / 1000),
          env: {
            PYTHONUTF8: "1"
          }
        }
      );

      if (result.ok && fs.existsSync(tempPaths.outputPath) && fs.statSync(tempPaths.outputPath).size > 64) {
        return {
          ok: true,
          audioUrl: pathToFileURL(tempPaths.outputPath).toString(),
          outputPath: tempPaths.outputPath,
          content: `Edge-TTS 生成成功：${selectedVoice}`
        };
      }

      failures.push(`${command}: ${summarizeProcessFailure(result)}`);

      if (result.aborted || (signal && signal.aborted)) {
        return {
          ok: false,
          fallbackToSystem: voice.ttsFallbackToSystem === true,
          content: "已停止 Edge-TTS 生成。"
        };
      }
    }

    return {
      ok: false,
      fallbackToSystem: voice.ttsFallbackToSystem === true,
      content: [
        "Edge-TTS 调用失败。请确认 Python 版 edge-tts 可用：python -m pip install -U edge-tts",
        "也可以通过环境变量 PET_EDGE_TTS_PYTHON 指定 Python 路径。",
        failures.join("\n")
      ].filter(Boolean).join("\n")
    };
  } finally {
    try {
      fs.unlinkSync(textPath);
    } catch {}
  }
}

function getEdgeTtsCommands(voice) {
  const raw = String((voice && voice.ttsEdgeCommand) || "").trim();
  const candidates = [
    raw,
    process.env.PET_EDGE_TTS_PYTHON,
    path.join(getPortableBaseDir(), "runtime", "edge-tts-python", "python.exe"),
    path.join(__dirname, "..", "runtime", "edge-tts-python", "python.exe"),
    path.join(getPortableBaseDir(), "runtime", "tts-python", "python.exe"),
    path.join(__dirname, "..", "runtime", "tts-python", "python.exe"),
    "python",
    "py"
  ].filter(Boolean);
  const seen = new Set();

  return candidates.filter((candidate) => {
    const normalized = candidate.toLowerCase();

    if (seen.has(normalized)) {
      return false;
    }

    seen.add(normalized);

    if (candidate === "python" || candidate === "py") {
      return true;
    }

    return fs.existsSync(candidate);
  });
}

async function synthesizeViaGptSovits({ voice, text, signal }) {
  const referenceAudioPath = resolveReferenceAudioPath(voice);

  if (!fs.existsSync(referenceAudioPath)) {
    return {
      ok: false,
      fallbackToSystem: voice.ttsFallbackToSystem === true,
      content: `未找到声音克隆参考音频：${referenceAudioPath}`
    };
  }

  const tempPaths = createTtsTempPaths();

  try {
    const server = await ensureGptSovitsApi(voice, signal);
    if (!server.ok) {
      return {
        ok: false,
        fallbackToSystem: voice.ttsFallbackToSystem === true,
        content: server.content || "GPT-SoVITS API 不可用。"
      };
    }

    await maybeApplyGptSovitsWeights(voice, signal);
    const audio = await fetchGptSovitsAudio({
      voice,
      text,
      referenceAudioPath,
      signal,
    });

    if (!audio || audio.length < 44) {
      return {
        ok: false,
        fallbackToSystem: voice.ttsFallbackToSystem === true,
        content: "GPT-SoVITS 没有返回有效音频。"
      };
    }

    fs.writeFileSync(tempPaths.outputPath, audio);

    return {
      ok: true,
      audioUrl: pathToFileURL(tempPaths.outputPath).toString(),
      outputPath: tempPaths.outputPath,
      content: "GPT-SoVITS 生成成功。"
    };
  } catch (error) {
    return {
      ok: false,
      fallbackToSystem: voice.ttsFallbackToSystem === true,
      content:
        signal && signal.aborted
          ? "已停止 GPT-SoVITS 生成。"
          : formatGptSovitsError(error, voice)
    };
  }
}

async function synthesizeViaServer({ voice, text, signal }) {
  const referenceAudioPath = resolveReferenceAudioPath(voice);

  if (!fs.existsSync(referenceAudioPath)) {
    return {
      ok: false,
      fallbackToSystem: voice.ttsFallbackToSystem === true,
      content: `未找到声音克隆参考音频：${referenceAudioPath}`
    };
  }

  const server = await ensureTtsServer(voice);
  if (!server.ok) {
    return {
      ok: false,
      fallbackToSystem: voice.ttsFallbackToSystem === true,
      content: server.content || "本地 TTS 服务不可用。"
    };
  }

  const tempPaths = createTtsTempPaths();
  const request = buildTtsRequest({
    voice,
    text,
    outputPath: tempPaths.outputPath,
    referenceAudioPath
  });
  const abortHandler = () => {
    stopLocalTtsServer();
  };

  if (signal) {
    signal.addEventListener("abort", abortHandler, { once: true });
  }

  try {
    const result = await fetchJsonWithTimeout(`${server.url}/tts`, {
      method: "POST",
      timeoutMs: Math.max(30, Number(voice.ttsTimeoutSeconds || 600)) * 1000,
      signal,
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(request)
    });

    if (!result.ok || !fs.existsSync(tempPaths.outputPath)) {
      return {
        ok: false,
        fallbackToSystem: voice.ttsFallbackToSystem === true,
        content: (result && (result.error || result.content)) || "本地 TTS 服务没有生成音频。"
      };
    }

    return {
      ok: true,
      audioUrl: pathToFileURL(tempPaths.outputPath).toString(),
      outputPath: tempPaths.outputPath,
      content: "本地 TTS 服务生成成功。"
    };
  } catch (error) {
    return {
      ok: false,
      fallbackToSystem: voice.ttsFallbackToSystem === true,
      content:
        signal && signal.aborted
          ? "已停止本地 TTS 生成。"
          : `本地 TTS 服务调用失败：${error.message || error}`
    };
  } finally {
    if (signal) {
      signal.removeEventListener("abort", abortHandler);
    }
  }
}

async function synthesizeViaProcess({ voice, text, signal }) {
  const scriptPath = resolveRuntimePath(voice.ttsScriptPath, "tts/qwen3_tts_clone.py");
  const referenceAudioPath = resolveReferenceAudioPath(voice);

  if (!fs.existsSync(scriptPath)) {
    return {
      ok: false,
      fallbackToSystem: voice.ttsFallbackToSystem === true,
      content: `未找到 Qwen3-TTS 脚本：${scriptPath}`
    };
  }

  if (!fs.existsSync(referenceAudioPath)) {
    return {
      ok: false,
      fallbackToSystem: voice.ttsFallbackToSystem === true,
      content: `未找到声音克隆参考音频：${referenceAudioPath}`
    };
  }

  const tempPaths = createTtsTempPaths();
  const request = buildTtsRequest({
    voice,
    text,
    outputPath: tempPaths.outputPath,
    referenceAudioPath
  });

  fs.writeFileSync(tempPaths.requestPath, JSON.stringify(request, null, 2), "utf8");

  const command = resolveTtsCommand(voice.ttsCommand);
  const result = await runProcess(command, [scriptPath, "--request", tempPaths.requestPath], {
    signal,
    env: getTtsRuntimeEnv(),
    timeoutSeconds: voice.ttsTimeoutSeconds || 600
  });

  try {
    fs.unlinkSync(tempPaths.requestPath);
  } catch {}

  if (!result.ok || !fs.existsSync(tempPaths.outputPath)) {
    return {
      ok: false,
      fallbackToSystem: voice.ttsFallbackToSystem === true,
      content: summarizeProcessFailure(result)
    };
  }

  return {
    ok: true,
    audioUrl: pathToFileURL(tempPaths.outputPath).toString(),
    outputPath: tempPaths.outputPath,
    content: "TTS 生成成功。"
  };
}

async function synthesizeSpeech(payload = {}) {
  const settings = loadSettings();
  const voice = settings.voice || {};
  const provider = voice.ttsProvider || "edge-tts";
  const text = String(payload.text || "").trim();

  if (!text) {
    return { ok: false, fallbackToSystem: true, content: "TTS 文本为空。" };
  }

  if (!voice.speakReplies) {
    return { ok: false, fallbackToSystem: false, content: "语音回复未开启。" };
  }

  if (provider === "browser") {
    return { ok: false, fallbackToSystem: true, content: "当前使用系统语音朗读。" };
  }

  if (provider === "edge-tts") {
    return synthesizeViaEdgeTts({ voice, text, signal: payload.signal });
  }

  if (provider === "gpt-sovits") {
    return synthesizeViaGptSovits({ voice, text, signal: payload.signal });
  }

  if ((voice.ttsRuntime || "server") === "process") {
    return synthesizeViaProcess({ voice, text, signal: payload.signal });
  }

  return synthesizeViaServer({ voice, text, signal: payload.signal });
}

function htmlEscape(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function serializeForInlineScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function getEdgeExecutablePath() {
  const candidates = [
    process.env.MSEDGE_PATH,
    path.join(process.env.LOCALAPPDATA || "", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env.ProgramFiles || "", "Microsoft", "Edge", "Application", "msedge.exe")
  ].filter(Boolean);

  return candidates.find((candidate) => fs.existsSync(candidate)) || "";
}

async function openLocalHtmlInEdge(filePath) {
  const url = pathToFileURL(filePath).href;
  const edgePath = getEdgeExecutablePath();

  if (edgePath) {
    const child = spawn(edgePath, [url], {
      detached: true,
      stdio: "ignore",
      windowsHide: true
    });
    child.unref();
    return {
      usedEdge: true,
      url
    };
  }

  await shell.openExternal(url);
  return {
    usedEdge: false,
    url
  };
}

async function rememberConsumptionSkillResult(result, source = "消费信息储存") {
  if (!result || !result.ok) {
    return;
  }

  let memoryStore = null;
  try {
    memoryStore = await new AgentMemoryStore({ userDataPath: app.getPath("userData") }).open();
    const content = `消费信息已整理：${result.recordsCount} 笔，累计 ${Number(result.total || 0).toFixed(2)} 元。看板路径：${result.htmlPath}`;
    memoryStore.addConversation({
      role: "assistant",
      content,
      mode: "skill"
    });
    memoryStore.addMemory({
      kind: "consumption-dashboard",
      text: content,
      importance: 4,
      source
    });
    memoryStore.addKnowledgeEdge({
      subject: "消费信息看板",
      predicate: "累计消费",
      object: `${Number(result.total || 0).toFixed(2)} 元`,
      confidence: 0.95,
      source
    });
    memoryStore.addKnowledgeEdge({
      subject: "消费信息看板",
      predicate: "记录笔数",
      object: String(result.recordsCount || 0),
      confidence: 0.95,
      source
    });
  } catch (error) {
    debugLog("consumption-skill-memory-error", error.message || String(error));
  } finally {
    if (memoryStore) {
      memoryStore.close();
    }
  }
}

async function runConsumptionInfoSkill(options = {}) {
  const result = await storeConsumptionInfo({
    ...(options || {}),
    userDataPath: app.getPath("userData")
  });

  if (result.ok && result.htmlPath && options.open !== false) {
    try {
      const openResult = await openLocalHtmlInEdge(result.htmlPath);
      result.url = openResult.url;
      result.usedEdge = openResult.usedEdge;
      result.content = `${result.content} 已用 ${openResult.usedEdge ? "Edge" : "默认浏览器"} 打开：${result.htmlPath}`;
    } catch (error) {
      result.content = `${result.content} 但自动打开看板失败：${error.message || error}`;
    }
  }

  await rememberConsumptionSkillResult(result, options.source || "消费信息储存");
  return result;
}

async function rememberReviewSkillResult(result, source = "小题复习") {
  if (!result || !result.ok) {
    return;
  }

  let memoryStore = null;
  try {
    memoryStore = await new AgentMemoryStore({ userDataPath: app.getPath("userData") }).open();
    const content = `小题复习已更新：共 ${result.recordsCount || 0} 道题，本次导入 ${result.importedCount || 0} 道。文件路径：${result.htmlPath}`;
    memoryStore.addConversation({
      role: "assistant",
      content,
      mode: "skill"
    });
    memoryStore.addMemory({
      kind: "review-dashboard",
      text: content,
      importance: 4,
      source
    });
    memoryStore.addKnowledgeEdge({
      subject: "小题复习汇总",
      predicate: "题目总数",
      object: String(result.recordsCount || 0),
      confidence: 0.95,
      source
    });
    memoryStore.addKnowledgeEdge({
      subject: "小题复习汇总",
      predicate: "HTML路径",
      object: result.htmlPath || "",
      confidence: 0.9,
      source
    });
  } catch (error) {
    debugLog("review-skill-memory-error", error.message || String(error));
  } finally {
    if (memoryStore) {
      memoryStore.close();
    }
  }
}

async function runReviewQuestionSkill(options = {}) {
  const result = await storeReviewQuestion({
    ...(options || {}),
    userDataPath: app.getPath("userData")
  });

  if (result.ok && result.htmlPath && options.open !== false) {
    try {
      const openResult = await openLocalHtmlInEdge(result.htmlPath);
      result.url = openResult.url;
      result.usedEdge = openResult.usedEdge;
      result.content = `${result.content} 已用 ${openResult.usedEdge ? "Edge" : "默认浏览器"} 打开：${result.htmlPath}`;
    } catch (error) {
      result.content = `${result.content} 但自动打开小题复习失败：${error.message || error}`;
    }
  }

  await rememberReviewSkillResult(result, options.source || "小题复习");
  return result;
}

function buildKnowledgeGraphHtml({ edges, memories }) {
  const generatedAt = new Date().toLocaleString("zh-CN", { hour12: false });
  const payload = serializeForInlineScript({ edges, memories });

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>小昕知识图谱</title>
  <style>
    :root {
      color-scheme: light;
      --ink: #2b2520;
      --muted: #70665d;
      --line: rgba(48, 38, 30, 0.14);
      --accent: #0b7d7b;
      --accent-soft: rgba(16, 150, 145, 0.13);
      --paper: rgba(255, 252, 245, 0.92);
      --panel: rgba(255, 255, 255, 0.76);
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      color: var(--ink);
      background:
        radial-gradient(circle at 14% 16%, rgba(255, 210, 226, 0.35), transparent 28%),
        radial-gradient(circle at 84% 12%, rgba(126, 210, 206, 0.24), transparent 30%),
        #f7f2ea;
      font-family: "Microsoft YaHei UI", "Microsoft YaHei", "Segoe UI", sans-serif;
    }

    main {
      width: min(1180px, calc(100vw - 32px));
      margin: 0 auto;
      padding: 28px 0 40px;
    }

    header {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      align-items: end;
      margin-bottom: 18px;
    }

    h1 {
      margin: 0 0 8px;
      font-size: 28px;
      letter-spacing: 0;
    }

    p {
      margin: 0;
      color: var(--muted);
      line-height: 1.6;
    }

    .badge {
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 7px 12px;
      background: var(--paper);
      color: var(--accent);
      font-weight: 700;
      white-space: nowrap;
    }

    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1.45fr) minmax(320px, 0.75fr);
      gap: 16px;
    }

    .panel {
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--paper);
      box-shadow: 0 18px 42px rgba(56, 41, 28, 0.1);
      overflow: hidden;
    }

    .panel-title {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 14px 16px;
      border-bottom: 1px solid var(--line);
      font-weight: 800;
    }

    #graph {
      display: block;
      width: 100%;
      height: min(62vh, 680px);
      min-height: 420px;
      background: rgba(255, 255, 255, 0.45);
    }

    .empty {
      padding: 28px;
      color: var(--muted);
      line-height: 1.7;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }

    th,
    td {
      padding: 10px 12px;
      border-bottom: 1px solid var(--line);
      text-align: left;
      vertical-align: top;
    }

    th {
      color: var(--accent);
      background: var(--accent-soft);
    }

    .memory-list {
      display: grid;
      gap: 8px;
      padding: 12px;
      max-height: 320px;
      overflow: auto;
    }

    .memory {
      padding: 10px 11px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--panel);
    }

    .memory strong {
      display: block;
      margin-bottom: 4px;
      color: var(--accent);
      font-size: 12px;
    }

    .table-wrap {
      max-height: 360px;
      overflow: auto;
    }

    @media (max-width: 860px) {
      .layout {
        grid-template-columns: 1fr;
      }

      header {
        align-items: start;
        flex-direction: column;
      }
    }
  </style>
</head>
<body>
  <main>
    <header>
      <div>
        <h1>小昕知识图谱</h1>
        <p>来自桌宠长期记忆、对话总结和三元组抽取。生成时间：${htmlEscape(generatedAt)}</p>
      </div>
      <div class="badge">${edges.length} 条三元组</div>
    </header>

    <section class="layout">
      <div class="panel">
        <div class="panel-title">
          <span>关系图</span>
          <span id="graphSummary"></span>
        </div>
        <svg id="graph" viewBox="0 0 1000 650" role="img" aria-label="知识图谱关系图"></svg>
        <div id="emptyState" class="empty" hidden>暂时还没有三元组。继续和小昕对话，或让她“整理一下我们刚聊到的知识图谱”，这里就会出现关系图。</div>
      </div>

      <aside class="panel">
        <div class="panel-title">
          <span>长期记忆</span>
          <span>${memories.length} 条</span>
        </div>
        <div id="memoryList" class="memory-list"></div>
      </aside>
    </section>

    <section class="panel" style="margin-top: 16px;">
      <div class="panel-title">
        <span>三元组明细</span>
        <span>subject - predicate - object</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>主体</th>
              <th>关系</th>
              <th>客体</th>
              <th>置信度</th>
              <th>来源</th>
            </tr>
          </thead>
          <tbody id="edgeRows"></tbody>
        </table>
      </div>
    </section>
  </main>

  <script>
    const data = ${payload};
    const svg = document.getElementById("graph");
    const edgeRows = document.getElementById("edgeRows");
    const memoryList = document.getElementById("memoryList");
    const emptyState = document.getElementById("emptyState");
    const graphSummary = document.getElementById("graphSummary");
    const ns = "http://www.w3.org/2000/svg";

    function text(value) {
      return value == null ? "" : String(value);
    }

    function add(tag, attrs = {}, parent = svg) {
      const element = document.createElementNS(ns, tag);
      for (const [key, value] of Object.entries(attrs)) {
        element.setAttribute(key, value);
      }
      parent.appendChild(element);
      return element;
    }

    function buildNodes(edges) {
      const map = new Map();
      for (const edge of edges) {
        const subject = text(edge.subject).trim();
        const object = text(edge.object).trim();
        if (!subject || !object) {
          continue;
        }
        if (!map.has(subject)) {
          map.set(subject, { id: subject, degree: 0 });
        }
        if (!map.has(object)) {
          map.set(object, { id: object, degree: 0 });
        }
        map.get(subject).degree += 1;
        map.get(object).degree += 1;
      }
      return [...map.values()];
    }

    function renderGraph() {
      const edges = Array.isArray(data.edges) ? data.edges : [];
      const nodes = buildNodes(edges);
      svg.textContent = "";
      graphSummary.textContent = nodes.length ? nodes.length + " 个节点" : "暂无节点";
      emptyState.hidden = edges.length > 0;
      svg.style.display = edges.length > 0 ? "block" : "none";

      if (!edges.length || !nodes.length) {
        return;
      }

      const cx = 500;
      const cy = 325;
      const radius = Math.min(260, Math.max(150, 90 + nodes.length * 18));
      nodes.forEach((node, index) => {
        const angle = -Math.PI / 2 + (Math.PI * 2 * index) / nodes.length;
        node.x = cx + Math.cos(angle) * radius;
        node.y = cy + Math.sin(angle) * radius;
      });

      const nodeMap = new Map(nodes.map((node) => [node.id, node]));
      add("defs").innerHTML = '<marker id="arrow" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L0,6 L9,3 z" fill="#87908e"></path></marker>';

      for (const edge of edges) {
        const from = nodeMap.get(text(edge.subject).trim());
        const to = nodeMap.get(text(edge.object).trim());
        if (!from || !to) {
          continue;
        }
        add("line", {
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
          stroke: "#87908e",
          "stroke-width": "1.8",
          "marker-end": "url(#arrow)",
          opacity: "0.72"
        });
        const label = add("text", {
          x: (from.x + to.x) / 2,
          y: (from.y + to.y) / 2 - 8,
          fill: "#5f6664",
          "font-size": "13",
          "text-anchor": "middle"
        });
        label.textContent = text(edge.predicate);
      }

      for (const node of nodes) {
        const group = add("g", { transform: "translate(" + node.x + " " + node.y + ")" });
        const size = Math.min(40, 22 + node.degree * 3);
        add("circle", {
          r: size,
          fill: "#fefaf3",
          stroke: "#0b7d7b",
          "stroke-width": "2"
        }, group);
        const label = add("text", {
          y: 5,
          fill: "#2b2520",
          "font-size": "14",
          "font-weight": "700",
          "text-anchor": "middle"
        }, group);
        label.textContent = node.id.length > 12 ? node.id.slice(0, 11) + "..." : node.id;
        const title = add("title", {}, group);
        title.textContent = node.id;
      }
    }

    function renderRows() {
      const edges = Array.isArray(data.edges) ? data.edges : [];
      edgeRows.textContent = "";
      for (const edge of edges) {
        const tr = document.createElement("tr");
        for (const value of [edge.subject, edge.predicate, edge.object, edge.confidence, edge.source]) {
          const td = document.createElement("td");
          td.textContent = text(value);
          tr.appendChild(td);
        }
        edgeRows.appendChild(tr);
      }
      if (!edges.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 5;
        td.textContent = "暂无三元组。";
        tr.appendChild(td);
        edgeRows.appendChild(tr);
      }
    }

    function renderMemories() {
      const memories = Array.isArray(data.memories) ? data.memories : [];
      memoryList.textContent = "";
      for (const memory of memories) {
        const item = document.createElement("article");
        item.className = "memory";
        const title = document.createElement("strong");
        title.textContent = text(memory.kind || "fact") + " / 重要性 " + text(memory.importance || 3);
        const body = document.createElement("p");
        body.textContent = text(memory.text);
        item.append(title, body);
        memoryList.appendChild(item);
      }
      if (!memories.length) {
        const item = document.createElement("article");
        item.className = "memory";
        item.textContent = "暂无长期记忆。";
        memoryList.appendChild(item);
      }
    }

    renderGraph();
    renderRows();
    renderMemories();
  </script>
</body>
</html>`;
}

function normalizeGraphEntityName(value) {
  return compactKnowledgeText(value, 180)
    .replace(/^[\[【(（]\s*/, "")
    .replace(/\s*[\]】)）]+$/, "")
    .replace(/^ClawBot\s+微信$/, "ClawBot微信")
    .trim();
}

function isWechatIdentity(value) {
  const text = String(value || "").trim();
  return /@im\.wechat$/i.test(text) || /^wxid_/i.test(text) || /^o9cq/i.test(text);
}

function isFileEntity(value) {
  return /\.(docx?|xlsx?|pptx?|pdf|html?|md|png|jpe?g|webp|gif|mp4|zip|exe|txt)$/i.test(String(value || "").trim());
}

function normalizeGraphSubject(value) {
  const clean = normalizeGraphEntityName(value);
  return isWechatIdentity(clean) ? "用户" : clean;
}

const KNOWLEDGE_GRAPH_EDGE_LIMIT = 120;
const KNOWLEDGE_GRAPH_NODE_LIMIT = 90;
const KNOWLEDGE_GRAPH_MEMORY_LIMIT = 48;
const KNOWLEDGE_GRAPH_CONVERSATION_LIMIT = 40;
const GENERIC_GRAPH_ACTORS = new Set(["用户", "小昕", "微信用户", "手机微信"]);

function isGenericGraphActor(value) {
  return GENERIC_GRAPH_ACTORS.has(normalizeGraphEntityName(value));
}

function summarizeGraphQuestion(value) {
  const clean = normalizeGraphEntityName(value)
    .replace(/^(改进建议|修改建议|问题|需求)\s*[:：]?\s*/u, "")
    .replace(/^[（(]?\d+[）)、.．]\s*/u, "")
    .trim();

  if (!clean) {
    return "";
  }

  const sentence = clean
    .split(/[。！？!?；;\n]/)
    .map((item) => normalizeGraphEntityName(item))
    .find((item) => item.length >= 2) || clean;

  return sentence.length > 48 ? `${sentence.slice(0, 46)}…` : sentence;
}

function getGraphQuestionSubjects(text) {
  const clean = String(text || "");
  const subjects = [];
  const add = (value) => {
    const subject = normalizeGraphEntityName(value);
    if (subject && subject.length >= 2 && subject.length <= 32 && !subjects.includes(subject)) {
      subjects.push(subject);
    }
  };

  for (const file of extractGraphFiles(clean).slice(0, 2)) {
    add(file);
  }

  const topicRules = [
    { pattern: /知识图谱|三元组|图谱|关系图/u, label: "知识图谱" },
    { pattern: /微信|ClawBot|OpenClaw|二维码|扫码/u, label: "微信连接" },
    { pattern: /语音|朗读|TTS|声音|Edge-TTS|GPT-SoVITS/u, label: "语音朗读" },
    { pattern: /Live2D|角色|模型|皮肤|桌宠形象/u, label: "Live2D角色" },
    { pattern: /智能体|Claude|Claude Code|大模型|DeepSeek|API/u, label: "智能体大模型" },
    { pattern: /跟随翻译|跟随搜索|选中文本|搜索/u, label: "跟随翻译搜索" },
    { pattern: /日历|日程|提醒/u, label: "日程提醒" },
    { pattern: /缓存|工作目录|临时文件|清理/u, label: "工作缓存清理" },
    { pattern: /开机启动|自启动/u, label: "开机启动" },
    { pattern: /申论|古诗词|习语|金句|素材/u, label: "申论素材" },
    { pattern: /打包|迁移|部署|新电脑|GitHub|开源/u, label: "迁移部署" }
  ];

  for (const rule of topicRules) {
    if (rule.pattern.test(clean)) {
      add(rule.label);
    }
  }

  const quoted = clean.match(/[《“"`']([^《》“”"`']{2,24})[》”"`']/u);
  if (quoted && quoted[1]) {
    add(quoted[1]);
  }

  if (subjects.length === 0) {
    add(summarizeGraphQuestion(clean));
  }

  return subjects.slice(0, 4);
}

function graphPrimarySubjectFromText(text, fallback) {
  return getGraphQuestionSubjects(text)[0] || (isGenericGraphActor(fallback) ? "" : fallback);
}

function extractGraphFiles(text) {
  const raw = String(text || "");
  const matches = raw.match(/[\u4e00-\u9fa5A-Za-z0-9_（）()·\- ]+\.(?:docx?|xlsx?|pptx?|pdf|html?|md|png|jpe?g|webp|gif|mp4|zip|exe|txt)/gi) || [];
  return [
    ...new Set(
      matches.map((item) =>
        normalizeGraphEntityName(item)
          .replace(/^[`"'“”]+|[`"'“”，。；;、\s]+$/g, "")
          .replace(/^.*文件(?=[A-Za-z0-9_])/u, "")
          .replace(/^.*?`([^`]+\.(?:docx?|xlsx?|pptx?|pdf|html?|md|png|jpe?g|webp|gif|mp4|zip|exe|txt))`.*$/iu, "$1")
      )
    )
  ].filter((item) => item && isFileEntity(item));
}

function splitGraphTopics(value) {
  const clean = normalizeGraphEntityName(value);

  if (!clean || clean.length > 120 || isFileEntity(clean)) {
    return [];
  }

  if (!/[\/、，,；;]/.test(clean)) {
    return [];
  }

  return clean
    .split(/[\/、，,；;]/)
    .map((item) => normalizeGraphEntityName(item))
    .filter((item) => item.length >= 2 && item.length <= 16);
}

function inferKnowledgeNodeCategory(id) {
  const text = String(id || "");

  if (text === "小昕" || text === "用户" || text.includes("智能体")) {
    return "人物/智能体";
  }

  if (isFileEntity(text) || /知识库|素材宝典/.test(text)) {
    return "文件/资源";
  }

  if (/ClawBot|OpenClaw|微信|DeepSeek|Claude|Edge|API|GPT-SoVITS|TTS/i.test(text)) {
    return "平台/工具";
  }

  if (/需求|问题|总结|同步|修复|截图|申论素材|知识图谱|引号|电脑截图|发送|给我|发给我/.test(text)) {
    return "需求/问题";
  }

  return "内容/主题";
}

function graphNodeNote(id, category) {
  if (id === "小昕") {
    return "桌宠与桌面智能体";
  }

  if (id === "用户") {
    return "桌宠服务对象";
  }

  if (category === "文件/资源") {
    return "聊天中产生或发送的文件资源";
  }

  if (category === "平台/工具") {
    return "消息、模型或工具通道";
  }

  if (category === "需求/问题") {
    return "用户提出的任务或问题";
  }

  return "从对话和记忆中抽取的主题";
}

function compactGraphObject(value) {
  const text = normalizeGraphEntityName(value);

  if (!text) {
    return "";
  }

  if (isWechatIdentity(text)) {
    return "用户";
  }

  const files = extractGraphFiles(text);
  if (files.length === 1 && text.length > files[0].length + 12) {
    return files[0];
  }

  return text;
}

function addSemanticGraphEdge(result, source, predicate, target, confidence = 0.8, origin = "") {
  const cleanSource = normalizeGraphSubject(source);
  const cleanPredicate = normalizeGraphEntityName(predicate);
  const cleanTarget = compactGraphObject(target);

  if (!cleanSource || !cleanPredicate || !cleanTarget || cleanSource === cleanTarget) {
    return;
  }

  if (cleanTarget.length > 80 && !isFileEntity(cleanTarget)) {
    return;
  }

  const key = `${cleanSource}\u0000${cleanPredicate}\u0000${cleanTarget}`;
  if (result.seen.has(key)) {
    return;
  }

  result.seen.add(key);
  result.links.push({
    source: cleanSource,
    target: cleanTarget,
    predicate: cleanPredicate,
    confidence,
    origin
  });
}

function addDemandEdgesFromText(result, source, text, confidence, origin) {
  const clean = String(text || "");
  const subjects = getGraphQuestionSubjects(clean);
  const fallbackSubject = graphPrimarySubjectFromText(clean, source);
  const targets = subjects.length ? subjects : [fallbackSubject].filter(Boolean);
  let matched = false;

  if (/申论|古诗词|习语|金句|素材/.test(clean)) {
    matched = true;
    for (const subject of targets) {
      addSemanticGraphEdge(result, subject, "提出需求", "申论素材总结", confidence, origin);
    }
  }

  if (/知识图谱|三元组|图谱|同步/.test(clean)) {
    matched = true;
    for (const subject of targets) {
      addSemanticGraphEdge(result, subject, "提出需求", "知识图谱同步", confidence, origin);
    }
  }

  if (/out of memory|内存|OOM/i.test(clean) && /知识图谱|图谱|三元组/.test(clean)) {
    matched = true;
    addSemanticGraphEdge(result, "知识图谱", "报错", "内存不足", confidence, origin);
  }

  if (/截图|电脑截图|屏幕/.test(clean)) {
    matched = true;
    for (const subject of targets) {
      addSemanticGraphEdge(result, subject, "提出需求", "电脑截图", confidence, origin);
    }
  }

  if (/引号|格式|转义/.test(clean)) {
    matched = true;
    addSemanticGraphEdge(result, "文本格式", "需要修复", "引号格式", confidence, origin);
  }

  if (/二维码|扫码/.test(clean) && /微信|ClawBot|OpenClaw/.test(clean)) {
    matched = true;
    addSemanticGraphEdge(result, "微信连接", "问题", "二维码显示", confidence, origin);
  }

  if (/语音|朗读|TTS|声音/.test(clean) && /没有声音|停|不全|中断|宕机/.test(clean)) {
    matched = true;
    addSemanticGraphEdge(result, "语音朗读", "问题", "播放不完整", confidence, origin);
  }

  if (!matched) {
    const summary = summarizeGraphQuestion(clean);
    for (const subject of targets) {
      if (summary && summary !== subject) {
        addSemanticGraphEdge(result, subject, "问题内容", summary, Math.max(confidence - 0.08, 0.5), origin);
      }
    }
  }
}

function addTopicEdgesFromText(result, source, text, confidence, origin) {
  const clean = String(text || "");
  const topicNames = ["民生", "法治", "改革", "创新", "生态", "奋斗", "从严治党", "乡村振兴", "文化自信", "外交", "粮食安全"];
  const subject = /知识库|\.md/.test(source) ? source : "申论写作素材知识库.md";

  if (!/民生|法治|改革|创新|生态|奋斗|从严治党|乡村振兴|文化自信|外交|粮食安全/.test(clean)) {
    return;
  }

  for (const topic of topicNames) {
    if (clean.includes(topic)) {
      addSemanticGraphEdge(result, subject, "覆盖主题", topic, confidence, origin);
    }
  }
}

function addFileEdgesFromText(result, source, predicate, text, confidence, origin) {
  const files = extractGraphFiles(text);
  const cleanPredicate = String(predicate || "");
  const normalizedSource = graphPrimarySubjectFromText(text, normalizeGraphSubject(source));

  for (const file of files) {
    let nextPredicate = "涉及";

    if (normalizedSource === "小昕") {
      nextPredicate = cleanPredicate.includes("同步") || String(text || "").includes("同步") ? "同步到本地" : "生成/发送";
    } else if (/发给我|发送|给我/.test(String(text || ""))) {
      nextPredicate = "请求发送";
    } else if (/生成|输出|整理/.test(String(text || ""))) {
      nextPredicate = "请求生成";
    }

    addSemanticGraphEdge(result, normalizedSource, nextPredicate, file, confidence, origin);
  }
}

function addSemanticEdgesForRawEdge(result, edge) {
  const source = normalizeGraphSubject(edge.subject);
  const predicate = normalizeGraphEntityName(edge.predicate);
  const object = compactGraphObject(edge.object);
  const confidence = Math.min(Math.max(Number(edge.confidence) || 0.75, 0), 1);
  const origin = edge.source || "memory";

  if (!source || !predicate || !object) {
    return;
  }

  addDemandEdgesFromText(result, source, object, confidence, origin);
  addFileEdgesFromText(result, source, predicate, object, confidence, origin);
  addTopicEdgesFromText(result, object, object, confidence, origin);

  if (predicate === "来自平台" || predicate === "使用平台" || predicate === "通过平台") {
    addSemanticGraphEdge(result, source, predicate, object, confidence, origin);
    return;
  }

  if (predicate === "包含" || predicate === "覆盖主题" || predicate === "解决" || predicate === "催促交付" || predicate === "同步到本地" || predicate === "微信发送" || predicate === "生成") {
    const topics = splitGraphTopics(object);
    if (topics.length && predicate === "覆盖主题") {
      for (const topic of topics) {
        addSemanticGraphEdge(result, source, predicate, topic, confidence, origin);
      }
    } else {
      addSemanticGraphEdge(result, source, predicate, object, confidence, origin);
    }
    return;
  }

  if (predicate === "微信提到" || predicate === "历史提到" || predicate === "提出") {
    if (/申论|古诗词|习语|金句|素材|知识图谱|三元组|图谱|同步|截图|电脑截图|屏幕|发给我|给我/.test(object)) {
      return;
    }
    if (object.length <= 42 && !/^好的|^我看看|^让我|^找到了/.test(object)) {
      addSemanticGraphEdge(result, graphPrimarySubjectFromText(object, source), "问题内容", object, confidence, origin);
    }
    return;
  }

  if (predicate === "微信回复" || predicate === "回答" || predicate === "历史回答") {
    if (isFileEntity(object)) {
      addSemanticGraphEdge(result, "小昕", "微信发送", object, confidence, origin);
    } else if (/同步到电脑端|保存位置|知识库/.test(object)) {
      addSemanticGraphEdge(result, "小昕", "同步到本地", "申论写作素材知识库.md", confidence, origin);
    } else if (/生成|知识图谱_聊天记录_v2|可拖动知识图谱/.test(object)) {
      addSemanticGraphEdge(result, "小昕", "生成", "知识图谱_聊天记录_v2.html", confidence, origin);
    }
    return;
  }

  if (object.length <= 60) {
    addSemanticGraphEdge(result, source, predicate, object, confidence, origin);
  }
}

function scoreKnowledgeGraphLink(link) {
  if (!link) {
    return -100;
  }

  let score = Math.min(Math.max(Number(link.confidence) || 0.6, 0), 1) * 10;
  const sourceCategory = inferKnowledgeNodeCategory(link.source);
  const targetCategory = inferKnowledgeNodeCategory(link.target);
  const predicate = String(link.predicate || "");

  if (isGenericGraphActor(link.source)) {
    score -= 5;
  }

  if (isGenericGraphActor(link.target)) {
    score -= 4;
  }

  if (sourceCategory === "需求/问题" || targetCategory === "需求/问题") {
    score += 4;
  }

  if (sourceCategory === "文件/资源" || targetCategory === "文件/资源") {
    score += 3;
  }

  if (sourceCategory === "平台/工具" || targetCategory === "平台/工具") {
    score += 2;
  }

  if (/提出需求|问题|报错|需要修复|请求|生成|同步|发送/.test(predicate)) {
    score += 3;
  }

  if (/system/.test(String(link.origin || ""))) {
    score -= 3;
  }

  return score;
}

function pruneKnowledgeGraphLinks(links, maxLinks = KNOWLEDGE_GRAPH_EDGE_LIMIT, maxNodes = KNOWLEDGE_GRAPH_NODE_LIMIT) {
  const sorted = [...(Array.isArray(links) ? links : [])]
    .filter((link) => link && link.source && link.target && link.source !== link.target)
    .sort((a, b) => scoreKnowledgeGraphLink(b) - scoreKnowledgeGraphLink(a));
  const selected = [];
  const nodes = new Set();

  for (const link of sorted) {
    if (selected.length >= maxLinks) {
      break;
    }

    const additions = [link.source, link.target].filter((id) => !nodes.has(id));
    if (nodes.size + additions.length > maxNodes) {
      continue;
    }

    selected.push(link);
    nodes.add(link.source);
    nodes.add(link.target);
  }

  return selected.length > 0 ? selected : sorted.slice(0, maxLinks);
}

function compactGraphRecordText(value, maxLength) {
  return compactKnowledgeText(value, maxLength);
}

function buildKnowledgeGraphModel({ edges, memories, conversations }) {
  const result = {
    links: [],
    seen: new Set()
  };

  for (const edge of Array.isArray(edges) ? edges : []) {
    addSemanticEdgesForRawEdge(result, edge || {});
  }

  for (const message of Array.isArray(conversations) ? conversations : []) {
    const role = message && message.role === "assistant" ? "小昕" : "用户";
    const text = compactKnowledgeText(message && message.content, 700);
    if (!text) {
      continue;
    }
    addDemandEdgesFromText(result, role, text, 0.72, "conversation");
    addFileEdgesFromText(result, role, role === "小昕" ? "回答" : "提出", text, 0.72, "conversation");
    addTopicEdgesFromText(result, "申论写作素材知识库.md", text, 0.72, "conversation");
  }

  const links = pruneKnowledgeGraphLinks(result.links);

  const degree = new Map();
  for (const link of links) {
    degree.set(link.source, (degree.get(link.source) || 0) + 1);
    degree.set(link.target, (degree.get(link.target) || 0) + 1);
  }

  const nodes = [...degree.entries()].map(([id, count]) => {
    const category = inferKnowledgeNodeCategory(id);
    return {
      id,
      label: id,
      category,
      note: graphNodeNote(id, category),
      degree: count,
      isCore: count >= 4 && !isGenericGraphActor(id)
    };
  });

  return {
    nodes,
    links,
    memories: (Array.isArray(memories) ? memories : []).slice(0, KNOWLEDGE_GRAPH_MEMORY_LIMIT).map((memory) => ({
      ...memory,
      text: compactGraphRecordText(memory && memory.text, 500)
    })),
    rawEdges: (Array.isArray(edges) ? edges : []).slice(0, KNOWLEDGE_GRAPH_EDGE_LIMIT),
    conversations: (Array.isArray(conversations) ? conversations : [])
      .slice(-KNOWLEDGE_GRAPH_CONVERSATION_LIMIT)
      .map((message) => ({
        ...message,
        content: compactGraphRecordText(message && message.content, 700)
      }))
  };
}

function buildKnowledgeGraphHtmlV2({ edges, memories, conversations }) {
  const generatedAt = new Date().toLocaleString("zh-CN", { hour12: false });
  const model = buildKnowledgeGraphModel({ edges, memories, conversations });
  const payload = serializeForInlineScript(model);

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>小昕的知识图谱 · 聊天记录</title>
  <script src="https://d3js.org/d3.v7.min.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      background: #1a1d23;
      color: #e8e8ec;
      font-family: "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif;
      overflow: hidden;
      height: 100vh;
      width: 100vw;
    }
    #graph { width: 100%; height: 100%; cursor: grab; display: block; }
    #graph:active { cursor: grabbing; }
    .title-bar {
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(26, 29, 35, 0.88);
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 12px;
      padding: 8px 22px;
      z-index: 100;
      pointer-events: none;
      backdrop-filter: blur(8px);
      color: #ddd;
      font-size: 14px;
      letter-spacing: 0;
      white-space: nowrap;
      box-shadow: 0 16px 40px rgba(0,0,0,0.22);
    }
    .title-bar b { color: #6BCB77; }
    .legend-box {
      position: fixed;
      bottom: 44px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(26, 29, 35, 0.92);
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 12px;
      padding: 14px 24px;
      z-index: 100;
      pointer-events: none;
      backdrop-filter: blur(8px);
      display: flex;
      gap: 24px;
      flex-wrap: wrap;
      justify-content: center;
      box-shadow: 0 16px 40px rgba(0,0,0,0.22);
    }
    .legend-item { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #ccc; }
    .legend-dot { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; box-shadow: 0 0 6px currentColor; }
    .tooltip {
      position: fixed;
      pointer-events: none;
      z-index: 200;
      background: rgba(30, 33, 40, 0.96);
      border: 1px solid rgba(255,255,255,0.2);
      border-radius: 8px;
      padding: 8px 14px;
      font-size: 13px;
      color: #ddd;
      opacity: 0;
      transition: opacity 0.15s;
      max-width: min(420px, calc(100vw - 40px));
      box-shadow: 0 16px 40px rgba(0,0,0,0.28);
    }
    .tooltip b { color: #fff; }
    .hint {
      position: fixed;
      bottom: 12px;
      left: 50%;
      transform: translateX(-50%);
      font-size: 12px;
      color: #777;
      z-index: 100;
      pointer-events: none;
      letter-spacing: 0;
      white-space: nowrap;
    }
    .search-panel {
      position: fixed;
      top: 74px;
      left: 16px;
      width: min(360px, calc(100vw - 32px));
      max-height: calc(100vh - 160px);
      overflow: hidden;
      background: rgba(26, 29, 35, 0.9);
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 12px;
      padding: 12px;
      z-index: 110;
      backdrop-filter: blur(8px);
      box-shadow: 0 16px 40px rgba(0,0,0,0.24);
    }
    .search-label {
      display: block;
      color: #fff;
      font-size: 13px;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .search-panel input {
      width: 100%;
      min-height: 36px;
      border: 1px solid rgba(255,255,255,0.16);
      border-radius: 8px;
      padding: 0 10px;
      background: rgba(255,255,255,0.08);
      color: #fff;
      outline: none;
      font: inherit;
    }
    .search-panel input:focus {
      border-color: rgba(107,203,119,0.8);
      box-shadow: 0 0 0 3px rgba(107,203,119,0.14);
    }
    .search-meta {
      min-height: 18px;
      margin: 8px 0;
      color: #aaa;
      font-size: 12px;
      line-height: 1.5;
    }
    .search-results {
      max-height: 260px;
      overflow: auto;
      display: grid;
      gap: 6px;
    }
    .search-result {
      width: 100%;
      border: 1px solid rgba(255,255,255,0.1);
      border-radius: 8px;
      padding: 8px 10px;
      background: rgba(255,255,255,0.04);
      color: #d7d7df;
      text-align: left;
      cursor: pointer;
      font: inherit;
      line-height: 1.45;
    }
    .search-result:hover {
      border-color: rgba(107,203,119,0.5);
      background: rgba(107,203,119,0.12);
    }
    .search-result strong {
      display: block;
      color: #6BCB77;
      font-size: 12px;
      margin-bottom: 2px;
    }
    .search-result span {
      display: block;
      color: #bbb;
      font-size: 12px;
    }
    .search-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-top: 10px;
    }
    .search-actions button {
      min-height: 34px;
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 8px;
      background: rgba(255,255,255,0.08);
      color: #e8e8ec;
      cursor: pointer;
      font: inherit;
    }
    .search-actions button:hover {
      background: rgba(107,203,119,0.16);
      border-color: rgba(107,203,119,0.45);
    }
    .side-panel {
      position: fixed;
      top: 74px;
      right: 16px;
      width: min(340px, calc(100vw - 32px));
      max-height: calc(100vh - 160px);
      overflow: auto;
      background: rgba(26, 29, 35, 0.86);
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 12px;
      padding: 14px;
      z-index: 90;
      backdrop-filter: blur(8px);
      box-shadow: 0 16px 40px rgba(0,0,0,0.24);
    }
    .side-panel h2 { font-size: 14px; margin-bottom: 10px; color: #fff; }
    .side-panel p { color: #aaa; font-size: 12px; line-height: 1.55; margin-bottom: 10px; }
    .triple-list { display: grid; gap: 8px; }
    .triple {
      border: 1px solid rgba(255,255,255,0.1);
      border-radius: 8px;
      padding: 8px 10px;
      background: rgba(255,255,255,0.04);
      color: #d7d7df;
      font-size: 12px;
      line-height: 1.5;
    }
    .triple strong { color: #6BCB77; }
    .empty {
      position: fixed;
      inset: 0;
      display: grid;
      place-items: center;
      color: #aaa;
      font-size: 15px;
      text-align: center;
      padding: 24px;
      pointer-events: none;
    }
    .empty[hidden] {
      display: none;
    }
    @media (max-width: 900px) {
      .side-panel { display: none; }
      .search-panel { top: 58px; }
      .legend-box { left: 16px; right: 16px; transform: none; }
      .title-bar { max-width: calc(100vw - 32px); overflow: hidden; text-overflow: ellipsis; }
    }
  </style>
</head>
<body>
  <svg id="graph"></svg>
  <div class="title-bar"><b>问题主题</b> · 聊天记录知识图谱 · <span id="infoCount"></span></div>
  <section class="search-panel" aria-label="搜索知识图谱">
    <label class="search-label" for="graphSearchInput">搜索知识</label>
    <input id="graphSearchInput" type="search" placeholder="搜索人物、文件、需求、关系..." autocomplete="off" />
    <div id="searchMeta" class="search-meta">输入关键词后高亮匹配节点和关系</div>
    <div id="searchResults" class="search-results"></div>
    <div class="search-actions">
      <button id="clearSearchButton" type="button">清空</button>
      <button id="fitSearchButton" type="button">定位结果</button>
    </div>
  </section>
  <div class="legend-box" id="legend"></div>
  <div class="tooltip" id="tooltip"></div>
  <div class="hint">拖拽节点 · 滚轮缩放 · 点击节点高亮邻居 · 双击空白重置</div>
  <aside class="side-panel">
    <h2>图谱摘要</h2>
    <p>生成时间：${htmlEscape(generatedAt)}。数据来自桌宠长期记忆、微信同步记录和三元组清洗。</p>
    <div class="triple-list" id="tripleList"></div>
  </aside>
  <div class="empty" id="empty" hidden>暂无可用关系。继续和小昕对话，或让她整理最近聊天记录后再打开知识图谱。</div>

  <script>
  (function() {
    var graphData = ${payload};
    var categoryColors = {
      "人物/智能体": "#6BCB77",
      "文件/资源": "#4D96FF",
      "平台/工具": "#FF922B",
      "需求/问题": "#FF6B6B",
      "内容/主题": "#C084FC"
    };
    var categoryNames = ["人物/智能体", "文件/资源", "平台/工具", "需求/问题", "内容/主题"];
    var nodes = Array.isArray(graphData.nodes) ? graphData.nodes : [];
    var links = Array.isArray(graphData.links) ? graphData.links : [];
    var empty = document.getElementById("empty");

    if (!nodes.length || !links.length) {
      empty.hidden = false;
      return;
    }

    if (!window.d3) {
      empty.hidden = false;
      empty.textContent = "D3 图谱库加载失败，请确认 Edge 可以联网访问 d3js.org。";
      return;
    }

    var infoEl = document.getElementById("infoCount");
    infoEl.textContent = nodes.length + " 个节点 · " + links.length + " 条关系";

    var legend = document.getElementById("legend");
    categoryNames.forEach(function(name) {
      var item = document.createElement("div");
      item.className = "legend-item";
      item.innerHTML = '<span class="legend-dot" style="background:' + categoryColors[name] + ';"></span>' + name;
      legend.appendChild(item);
    });

    var tripleList = document.getElementById("tripleList");
    links.slice(0, 10).forEach(function(link) {
      var item = document.createElement("div");
      item.className = "triple";
      item.innerHTML = "<strong>" + escapeHtml(link.source) + "</strong> --" + escapeHtml(link.predicate) + "--> " + escapeHtml(link.target);
      tripleList.appendChild(item);
    });

    function escapeHtml(value) {
      return String(value == null ? "" : value).replace(/[&<>"']/g, function(ch) {
        return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
      });
    }

    nodes.forEach(function(node) {
      node.color = categoryColors[node.category] || "#C084FC";
      node.r = node.isCore ? 17 : Math.min(15, 9 + Math.sqrt(node.degree || 1) * 2);
      node.fontSize = node.isCore ? 17 : 12;
    });

    var svg = d3.select("#graph");
    var width = window.innerWidth;
    var height = window.innerHeight;
    svg.attr("width", width).attr("height", height);

    var defs = svg.append("defs");
    var filter = defs.append("filter").attr("id", "glow");
    filter.append("feGaussianBlur").attr("stdDeviation", "2.5").attr("result", "coloredBlur");
    var feMerge = filter.append("feMerge");
    feMerge.append("feMergeNode").attr("in", "coloredBlur");
    feMerge.append("feMergeNode").attr("in", "SourceGraphic");
    defs.append("marker")
      .attr("id", "arrowhead")
      .attr("viewBox", "0 0 10 7")
      .attr("refX", 16)
      .attr("refY", 3.5)
      .attr("markerWidth", 7)
      .attr("markerHeight", 5)
      .attr("orient", "auto")
      .append("path")
      .attr("d", "M0,0 L10,3.5 L0,7")
      .attr("fill", "rgba(180,180,190,0.5)");

    var g = svg.append("g");
    var zoom = d3.zoom().scaleExtent([0.2, 4]).on("zoom", function(event) {
      g.attr("transform", event.transform);
    });
    svg.call(zoom);
    svg.on("dblclick.zoom", null);

    var simulation = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(links).id(function(d) { return d.id; }).distance(function(d) {
        return d.source && d.source.isCore || d.target && d.target.isCore ? 160 : 132;
      }))
      .force("charge", d3.forceManyBody().strength(-430))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force("collide", d3.forceCollide().radius(function(d) { return d.r + 13; }))
      .force("x", d3.forceX(width / 2).strength(0.03))
      .force("y", d3.forceY(height / 2).strength(0.03));

    var linkGroup = g.append("g").attr("class", "links");
    var linkLine = linkGroup.selectAll("line")
      .data(links)
      .join("line")
      .attr("stroke", "rgba(180,180,190,0.4)")
      .attr("stroke-width", 1.8)
      .attr("marker-end", "url(#arrowhead)");

    var linkLabel = linkGroup.selectAll("text")
      .data(links)
      .join("text")
      .text(function(d) { return d.predicate; })
      .attr("font-size", "10px")
      .attr("fill", "rgba(215,215,225,0.62)")
      .attr("text-anchor", "middle")
      .attr("dy", "-4")
      .style("pointer-events", "none");

    var nodeGroup = g.append("g").attr("class", "nodes");
    var nodeCircle = nodeGroup.selectAll("circle")
      .data(nodes)
      .join("circle")
      .attr("r", function(d) { return d.r; })
      .attr("fill", function(d) { return d.color; })
      .attr("stroke", function(d) { return d3.color(d.color).brighter(0.6); })
      .attr("stroke-width", function(d) { return d.isCore ? 3 : 2; })
      .style("cursor", "pointer")
      .attr("filter", "url(#glow)");

    var nodeLabel = nodeGroup.selectAll("text")
      .data(nodes)
      .join("text")
      .text(function(d) { return d.label.length > 16 ? d.label.slice(0, 15) + "…" : d.label; })
      .attr("font-size", function(d) { return d.fontSize + "px"; })
      .attr("font-weight", function(d) { return d.isCore ? "bold" : "normal"; })
      .attr("fill", "#fff")
      .attr("text-anchor", "middle")
      .attr("dy", function(d) { return d.r + 16; })
      .style("pointer-events", "none")
      .style("text-shadow", "0 1px 4px rgba(0,0,0,0.7)")
      .style("paint-order", "stroke")
      .style("stroke", "rgba(0,0,0,0.5)")
      .style("stroke-width", "2px")
      .style("stroke-linejoin", "round");

    var tooltip = d3.select("#tooltip");
    var highlightedNode = null;
    var isHighlighted = false;

    function resetHighlight() {
      highlightedNode = null;
      isHighlighted = false;
      nodeCircle.transition().duration(400)
        .attr("opacity", 1)
        .attr("r", function(d) { return d.r; })
        .attr("stroke", function(d) { return d3.color(d.color).brighter(0.6); })
        .attr("stroke-width", function(d) { return d.isCore ? 3 : 2; });
      nodeLabel.transition().duration(400).attr("opacity", 1);
      linkLine.transition().duration(400).attr("stroke", "rgba(180,180,190,0.4)").attr("stroke-width", 1.8);
      linkLabel.transition().duration(400).attr("opacity", 1);
    }

    var searchInput = document.getElementById("graphSearchInput");
    var searchMeta = document.getElementById("searchMeta");
    var searchResults = document.getElementById("searchResults");
    var clearSearchButton = document.getElementById("clearSearchButton");
    var fitSearchButton = document.getElementById("fitSearchButton");
    var lastSearchMatches = { nodes: new Set(), links: new Set() };

    function getNodeLabel(value) {
      if (value && typeof value === "object") {
        return value.label || value.id || "";
      }

      return String(value == null ? "" : value);
    }

    function normalizeSearchText(value) {
      return String(value == null ? "" : value).toLowerCase().replace(/\\s+/g, "");
    }

    function linkSearchText(link) {
      return [
        getNodeLabel(link.source),
        link.predicate,
        getNodeLabel(link.target),
        link.sourceCategory,
        link.targetCategory
      ].join(" ");
    }

    function focusNode(node) {
      if (!node) {
        return;
      }

      var scale = 1.45;
      var x = Number.isFinite(node.x) ? node.x : width / 2;
      var y = Number.isFinite(node.y) ? node.y : height / 2;
      svg.transition().duration(520).call(zoom.transform, d3.zoomIdentity.translate(width / 2 - x * scale, height / 2 - y * scale).scale(scale));
      nodeCircle.transition().duration(220)
        .attr("stroke", function(d) { return d === node ? "#fff" : d3.color(d.color).brighter(0.6); })
        .attr("stroke-width", function(d) { return d === node ? 5 : (d.isCore ? 3 : 2); });
    }

    function renderSearchResults(matchedNodes, matchedLinks) {
      searchResults.innerHTML = "";

      if (!matchedNodes.length && !matchedLinks.length) {
        searchMeta.textContent = "未找到匹配项。可以换一个关键词，或继续让小昕整理最近记录。";
        return;
      }

      searchMeta.textContent = matchedNodes.length + " 个节点 · " + matchedLinks.length + " 条关系";

      matchedNodes.slice(0, 10).forEach(function(node) {
        var button = document.createElement("button");
        button.className = "search-result";
        button.type = "button";
        button.innerHTML =
          "<strong>" + escapeHtml(node.label || node.id) + "</strong>" +
          "<span>" + escapeHtml(node.category || "节点") + (node.note ? " · " + escapeHtml(node.note) : "") + "</span>";
        button.addEventListener("click", function() {
          focusNode(node);
        });
        searchResults.appendChild(button);
      });

      matchedLinks.slice(0, 8).forEach(function(link) {
        var sourceNode = link.source && typeof link.source === "object" ? link.source : null;
        var button = document.createElement("button");
        button.className = "search-result";
        button.type = "button";
        button.innerHTML =
          "<strong>关系：" + escapeHtml(link.predicate || "关联") + "</strong>" +
          "<span>" + escapeHtml(getNodeLabel(link.source)) + " → " + escapeHtml(getNodeLabel(link.target)) + "</span>";
        button.addEventListener("click", function() {
          focusNode(sourceNode || matchedNodes[0]);
        });
        searchResults.appendChild(button);
      });
    }

    function clearSearch() {
      if (searchInput) {
        searchInput.value = "";
      }

      lastSearchMatches = { nodes: new Set(), links: new Set() };
      searchResults.innerHTML = "";
      searchMeta.textContent = "输入关键词后高亮匹配节点和关系";
      resetHighlight();
    }

    function applySearch() {
      var query = normalizeSearchText(searchInput.value);

      if (!query) {
        clearSearch();
        return;
      }

      resetHighlight();
      var matchedNodes = new Set();
      var matchedLinks = new Set();

      nodes.forEach(function(node) {
        var haystack = normalizeSearchText([
          node.id,
          node.label,
          node.category,
          node.note
        ].join(" "));

        if (haystack.indexOf(query) >= 0) {
          matchedNodes.add(node);
        }
      });

      links.forEach(function(link) {
        if (normalizeSearchText(linkSearchText(link)).indexOf(query) >= 0) {
          matchedLinks.add(link);

          if (link.source && typeof link.source === "object") {
            matchedNodes.add(link.source);
          }

          if (link.target && typeof link.target === "object") {
            matchedNodes.add(link.target);
          }
        }
      });

      lastSearchMatches = { nodes: matchedNodes, links: matchedLinks };
      nodeCircle.transition().duration(180)
        .attr("opacity", function(d) { return matchedNodes.has(d) ? 1 : 0.12; })
        .attr("r", function(d) { return matchedNodes.has(d) ? d.r * 1.24 : d.r * 0.74; });
      nodeLabel.transition().duration(180).attr("opacity", function(d) { return matchedNodes.has(d) ? 1 : 0.1; });
      linkLine.transition().duration(180)
        .attr("stroke", function(l) { return matchedLinks.has(l) ? "rgba(107,203,119,0.86)" : "rgba(180,180,190,0.08)"; })
        .attr("stroke-width", function(l) { return matchedLinks.has(l) ? 3 : 0.6; });
      linkLabel.transition().duration(180).attr("opacity", function(l) { return matchedLinks.has(l) ? 1 : 0.08; });
      renderSearchResults(Array.from(matchedNodes), Array.from(matchedLinks));
    }

    searchInput.addEventListener("input", applySearch);
    clearSearchButton.addEventListener("click", clearSearch);
    fitSearchButton.addEventListener("click", function() {
      var firstNode = Array.from(lastSearchMatches.nodes)[0];
      focusNode(firstNode);
    });

    nodeCircle
      .on("mouseover", function(event, d) {
        if (isHighlighted) return;
        d3.select(this).transition().duration(150).attr("r", d.r * 1.55).attr("stroke", "#fff").attr("stroke-width", 3);
        tooltip.style("opacity", 1).html("<b>" + escapeHtml(d.label) + "</b><br><span style='font-size:11px;color:#999'>" + escapeHtml(d.category) + (d.note ? " · " + escapeHtml(d.note) : "") + "</span>");
      })
      .on("mousemove", function(event) {
        tooltip.style("left", (event.clientX + 16) + "px").style("top", (event.clientY - 30) + "px");
      })
      .on("mouseout", function(event, d) {
        if (isHighlighted) return;
        d3.select(this).transition().duration(150).attr("r", d.r).attr("stroke", d3.color(d.color).brighter(0.6)).attr("stroke-width", d.isCore ? 3 : 2);
        tooltip.style("opacity", 0);
      });

    nodeCircle.on("click", function(event, d) {
      event.stopPropagation();
      if (highlightedNode === d) { resetHighlight(); return; }
      highlightedNode = d;
      isHighlighted = true;
      var neighborSet = new Set([d]);
      var connectedEdges = new Set();
      links.forEach(function(l) {
        if (l.source === d || l.target === d) {
          neighborSet.add(l.source);
          neighborSet.add(l.target);
          connectedEdges.add(l);
        }
      });
      nodeCircle.transition().duration(350)
        .attr("opacity", function(n) { return neighborSet.has(n) ? 1 : 0.12; })
        .attr("r", function(n) { return n === d ? n.r * 1.45 : (neighborSet.has(n) ? n.r : n.r * 0.7); });
      nodeLabel.transition().duration(350).attr("opacity", function(n) { return neighborSet.has(n) ? 1 : 0.08; });
      linkLine.transition().duration(350)
        .attr("stroke", function(l) { return connectedEdges.has(l) ? "rgba(220,220,240,0.72)" : "rgba(180,180,190,0.06)"; })
        .attr("stroke-width", function(l) { return connectedEdges.has(l) ? 3 : 0.5; });
      linkLabel.transition().duration(350).attr("opacity", function(l) { return connectedEdges.has(l) ? 1 : 0.05; });
    });

    svg.on("dblclick", function(event) {
      if (event.target === svg.node()) {
        resetHighlight();
        svg.transition().duration(500).call(zoom.transform, d3.zoomIdentity);
      }
    });

    var drag = d3.drag()
      .on("start", function(event, d) {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on("drag", function(event, d) {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on("end", function(event, d) {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      });
    nodeCircle.call(drag);

    simulation.on("tick", function() {
      linkLine
        .attr("x1", function(d) { return d.source.x; })
        .attr("y1", function(d) { return d.source.y; })
        .attr("x2", function(d) { return d.target.x; })
        .attr("y2", function(d) { return d.target.y; });
      linkLabel
        .attr("x", function(d) { return (d.source.x + d.target.x) / 2; })
        .attr("y", function(d) { return (d.source.y + d.target.y) / 2; });
      nodeCircle.attr("cx", function(d) { return d.x; }).attr("cy", function(d) { return d.y; });
      nodeLabel.attr("x", function(d) { return d.x; }).attr("y", function(d) { return d.y; });
    });

    window.addEventListener("resize", function() {
      width = window.innerWidth;
      height = window.innerHeight;
      svg.attr("width", width).attr("height", height);
      simulation.force("center", d3.forceCenter(width / 2, height / 2));
      simulation.alpha(0.3).restart();
    });

    setTimeout(function() {
      svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity.translate(width * 0.06, height * 0.05).scale(0.88));
    }, 300);
  })();
  </script>
</body>
</html>`;
}

async function openKnowledgeGraphViewer() {
  const userDataPath = app.getPath("userData");
  const outputDir = path.join(userDataPath, "knowledge-graph");
  const outputPath = path.join(outputDir, "index.html");
  let memoryStore = null;

  try {
    memoryStore = await new AgentMemoryStore({ userDataPath }).open();
    let edges = memoryStore.listKnowledgeEdges(KNOWLEDGE_GRAPH_EDGE_LIMIT);

    if (edges.length === 0) {
      memoryStore.close();
      memoryStore = null;

      const syncResult = await queueOpenClawWeixinSessionSync(loadSettings(), {
        emitToRenderer: false,
        reason: "knowledge-graph"
      }).catch((error) => ({
        ok: false,
        content: errorToMessage(error)
      }));

      if (syncResult && syncResult.ok === false) {
        debugLog("knowledge-graph-sync-skip", syncResult.content || syncResult.error || syncResult);
      }

      memoryStore = await new AgentMemoryStore({ userDataPath }).open();
      memoryStore.seedKnowledgeFromRecentConversations(40);
      edges = memoryStore.listKnowledgeEdges(KNOWLEDGE_GRAPH_EDGE_LIMIT);
    }

    const memories = memoryStore.listRecentMemories(KNOWLEDGE_GRAPH_MEMORY_LIMIT);
    const conversations = memoryStore.listRecentConversation(KNOWLEDGE_GRAPH_CONVERSATION_LIMIT);

    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(outputPath, buildKnowledgeGraphHtmlV2({ edges, memories, conversations }), "utf8");

    const result = await openLocalHtmlInEdge(outputPath);
    return {
      ok: true,
      path: outputPath,
      url: result.url,
      content: result.usedEdge
        ? `已用 Edge 打开知识图谱：${edges.length} 条三元组、${memories.length} 条记忆。`
        : `已用系统默认浏览器打开知识图谱：${edges.length} 条三元组、${memories.length} 条记忆。`
    };
  } catch (error) {
    const message = errorToMessage(error);
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(
      path.join(outputDir, "last-error.log"),
      `[${new Date().toISOString()}] ${message}\n${error && error.stack ? error.stack : ""}\n`,
      "utf8"
    );
    debugLog("knowledge-graph-open-error", { message });

    if (fs.existsSync(outputPath)) {
      try {
        const result = await openLocalHtmlInEdge(outputPath);
        return {
          ok: false,
          path: outputPath,
          url: result.url,
          content: `知识图谱重新生成失败，已打开上一次生成的图谱。原因：${message}`
        };
      } catch (fallbackError) {
        return {
          ok: false,
          content: `知识图谱重新生成失败：${message}；上一次图谱也打开失败：${errorToMessage(fallbackError)}`
        };
      }
    }

    return {
      ok: false,
      content: `知识图谱打开失败：${message}`
    };
  } finally {
    if (memoryStore) {
      memoryStore.close();
    }
  }
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) {
    return `${value} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }
  if (value < 1024 * 1024 * 1024) {
    return `${(value / 1024 / 1024).toFixed(1)} MB`;
  }
  return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function isPathInside(root, targetPath) {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(targetPath);
  const relative = path.relative(resolvedRoot, resolvedTarget);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function getPathSize(targetPath) {
  let stats;
  try {
    stats = fs.lstatSync(targetPath);
  } catch {
    return 0;
  }

  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    return stats.size || 0;
  }

  let total = 0;
  let entries = [];
  try {
    entries = fs.readdirSync(targetPath, { withFileTypes: true });
  } catch {
    return stats.size || 0;
  }

  for (const entry of entries) {
    total += getPathSize(path.join(targetPath, entry.name));
  }
  return total;
}

function isOlderThan(stats, maxAgeMs) {
  return Date.now() - Math.max(stats.mtimeMs || 0, stats.birthtimeMs || 0) > maxAgeMs;
}

function createCleanupReport() {
  return {
    deletedFiles: 0,
    deletedDirs: 0,
    bytesFreed: 0,
    roots: [],
    skipped: [],
    errors: []
  };
}

function deleteCleanupTarget(targetPath, root, report) {
  if (!isPathInside(root, targetPath)) {
    report.errors.push(`拒绝清理越界路径：${targetPath}`);
    return false;
  }

  let stats;
  try {
    stats = fs.lstatSync(targetPath);
  } catch {
    return false;
  }

  const size = getPathSize(targetPath);
  try {
    fs.rmSync(targetPath, { recursive: true, force: true });
    if (stats.isDirectory() && !stats.isSymbolicLink()) {
      report.deletedDirs += 1;
    } else {
      report.deletedFiles += 1;
    }
    report.bytesFreed += size;
    return true;
  } catch (error) {
    report.errors.push(`跳过被占用或无权限文件：${targetPath}（${error.message || error}）`);
    return false;
  }
}

function clearDirectoryContents(root, report, options = {}) {
  if (!root || !fs.existsSync(root)) {
    return;
  }

  report.roots.push(root);
  const filter = typeof options.filter === "function" ? options.filter : () => true;
  let entries = [];

  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch (error) {
    report.errors.push(`无法读取目录：${root}（${error.message || error}）`);
    return;
  }

  for (const entry of entries) {
    const targetPath = path.join(root, entry.name);
    let stats;
    try {
      stats = fs.lstatSync(targetPath);
    } catch (error) {
      report.errors.push(`无法读取：${targetPath}（${error.message || error}）`);
      continue;
    }

    if (!filter({ entry, targetPath, stats, root })) {
      report.skipped.push(targetPath);
      continue;
    }

    deleteCleanupTarget(targetPath, root, report);
  }
}

function getProjectWorkRoots() {
  const candidates = [
    path.join(process.cwd(), "work"),
    path.join(app.getAppPath(), "work"),
    path.join(path.dirname(process.execPath), "work"),
    path.resolve(path.dirname(process.execPath), "..", "source", "work")
  ];
  return [...new Set(candidates.map((item) => path.resolve(item)))].filter((item) => fs.existsSync(item));
}

function shouldCleanOpenClawWorkspaceEntry({ entry, stats }) {
  const name = entry.name;
  const lower = name.toLowerCase();
  const staleOneDay = isOlderThan(stats, 24 * 60 * 60 * 1000);
  const staleTwoDays = isOlderThan(stats, 2 * 24 * 60 * 60 * 1000);
  const protectedNames = new Set([
    ".git",
    ".openclaw",
    "identity.md",
    "agents.md",
    "user.md",
    "soul.md",
    "tools.md",
    "heartbeat.md"
  ]);

  if (protectedNames.has(lower)) {
    return false;
  }

  if (entry.isDirectory()) {
    return staleOneDay && /(cache|tmp|temp|output|outputs|_output|\.tmp)$/i.test(name);
  }

  if (!staleOneDay) {
    return false;
  }

  if (/^(gen_|tmp|temp|capture|screenshot)/i.test(name)) {
    return true;
  }

  if (/(\.tmp|\.temp|\.cache|\.log|\.err|\.out|\.pyc|\.bak-\d+|ffmpeg_err\.txt)$/i.test(name)) {
    return true;
  }

  if (staleTwoDays && /\.(wav|mp3|mp4|png|jpg|jpeg|webp)$/i.test(name) && /(test|tmp|cache|screenshot|capture|output)/i.test(name)) {
    return true;
  }

  return false;
}

function shouldCleanProjectWorkEntry({ stats }) {
  return isOlderThan(stats, 24 * 60 * 60 * 1000);
}

async function cleanupWorkspaceCache() {
  const report = createCleanupReport();
  const userDataPath = app.getPath("userData");
  const cacheRoots = [
    path.join(userDataPath, "tts-cache"),
    path.join(userDataPath, "Cache"),
    path.join(userDataPath, "Code Cache"),
    path.join(userDataPath, "GPUCache"),
    path.join(userDataPath, "DawnGraphiteCache"),
    path.join(userDataPath, "DawnWebGPUCache"),
    path.join(userDataPath, "blob_storage")
  ];

  for (const root of cacheRoots) {
    clearDirectoryContents(root, report);
  }

  for (const root of getProjectWorkRoots()) {
    clearDirectoryContents(root, report, {
      filter: shouldCleanProjectWorkEntry
    });
  }

  clearDirectoryContents(getOpenClawWorkspaceDir(), report, {
    filter: shouldCleanOpenClawWorkspaceEntry
  });

  const maxErrors = 3;
  const errorText =
    report.errors.length > 0
      ? `；${report.errors.length} 项跳过（${report.errors.slice(0, maxErrors).join("；")}${report.errors.length > maxErrors ? "；..." : ""}）`
      : "";
  const content = `工作缓存清理完成：删除 ${report.deletedFiles} 个文件、${report.deletedDirs} 个目录，释放 ${formatBytes(report.bytesFreed)}${errorText}`;

  return {
    ok: true,
    content,
    ...report,
    bytesFreedText: formatBytes(report.bytesFreed)
  };
}

function registerIpc() {
  ipcMain.handle("settings:get", () => loadSettings());

  ipcMain.handle("settings:save", (event, nextSettings) => {
    const saved = saveSettings(nextSettings);
    applyAutoLaunchSetting(saved);
    syncOpenClawPersona(saved);
    syncMobileBridge(saved);
    startOpenClawWeixinSessionSync(saved);
    weixinService.configure(saved);
    if (tray) {
      tray.setContextMenu(buildContextMenu());
    }
    setTimeout(() => {
      prewarmTtsService("settings-save").catch((error) =>
        debugLog("tts-prewarm-settings-error", error.message || String(error))
      );
    }, 500);
    broadcastToRenderer("settings:changed", saved);
    return saved;
  });

  ipcMain.handle("characters:list", () => listCharacters());
  ipcMain.handle("task:stop", () => stopActiveTasks());
  ipcMain.handle("skills:knowledge-graph-open", () => openKnowledgeGraphViewer());
  ipcMain.handle("skills:cleanup-workspace-cache", () => cleanupWorkspaceCache());
  ipcMain.handle("skills:consumption-store", (event, payload) => runConsumptionInfoSkill(payload || {}));
  ipcMain.handle("skills:review-store", (event, payload) => runReviewQuestionSkill(payload || {}));
  ipcMain.handle("skills:follow-translate", (event, payload) => followTranslateSelection({
    ...(payload || {}),
    broadcast: false
  }));
  ipcMain.handle("skills:follow-search", (event, payload) => followSearchSelection({
    ...(payload || {}),
    broadcast: false
  }));
  ipcMain.handle("skills:reminder-create", (event, payload) => {
    const result = createReminder(app.getPath("userData"), payload || {});
    if (result.ok) {
      reminderQueue = reminderQueue.then(processDueReminders).catch(() => {});
    }
    return result;
  });
  ipcMain.handle("skills:reminders-list", () => ({
    ok: true,
    reminders: listReminders(app.getPath("userData"))
  }));
  ipcMain.handle("skills:reminder-delete", (event, id) => ({
    ok: deleteReminder(app.getPath("userData"), id),
    content: "提醒已删除。"
  }));
  ipcMain.handle("app:auto-launch-status", () => ({
    ok: true,
    electron: app.getLoginItemSettings ? app.getLoginItemSettings() : null,
    registry: getWindowsRunAutoLaunchStatus(),
    startupShortcut: getStartupShortcutAutoLaunchStatus(),
    command: getAutoLaunchCommandLine()
  }));
  ipcMain.handle("platform:status", async (event, payload) => {
    const currentSettings = loadSettings();
    const candidateSettings = payload && payload.settings ? payload.settings : payload;
    const settings = {
      ...currentSettings,
      ...(candidateSettings || {}),
      mobileBridge: {
        ...currentSettings.mobileBridge,
        ...((candidateSettings && candidateSettings.mobileBridge) || {})
      }
    };

    await queueOpenClawWeixinSessionSync(settings, {
      emitToRenderer: true,
      reason: "status"
    });
    return getPlatformStatus(settings);
  });
  ipcMain.handle("platform:mobile-bridge-test", async (event, payload) => {
    const currentSettings = loadSettings();
    const candidateSettings = payload && payload.settings ? payload.settings : payload;
    const settings = {
      ...currentSettings,
      ...(candidateSettings || {}),
      mobileBridge: {
        ...currentSettings.mobileBridge,
        ...((candidateSettings && candidateSettings.mobileBridge) || {})
      }
    };

    return testMobileBridgeHealth(settings);
  });
  ipcMain.handle("platform:openclaw-login", (event, payload) => {
    const currentSettings = loadSettings();
    const candidateSettings = payload && payload.settings ? payload.settings : payload;
    const settings = {
      ...currentSettings,
      ...(candidateSettings || {}),
      mobileBridge: {
        ...currentSettings.mobileBridge,
        ...((candidateSettings && candidateSettings.mobileBridge) || {})
      }
    };

    if (!weixinEnabled(settings)) return { ok: false, content: "请先开启微信自动上线。" };
    return startOpenClawLogin(settings);
  });
  ipcMain.handle("platform:openclaw-gateway-restart", async (event, payload) => {
    return weixinService.start(true);
  });

  ipcMain.handle("window:reset", () => {
    resetWindowPosition();
    return loadSettings();
  });

  ipcMain.handle("chat:send", async (event, payload, legacyOptions) => {
    const settings = loadSettings();
    const character = getCharacter(settings.characterId) || getCharacter(getDefaultCharacterId());
    const messages = Array.isArray(payload) ? payload : payload && payload.messages;
    const options = Array.isArray(payload) ? legacyOptions : payload && payload.options;
    const signal = createTaskSignal();

    try {
      const lastUserMessage = Array.isArray(messages)
        ? [...messages].reverse().find((message) => message && message.role === "user")
        : null;
      const lastUserText = lastUserMessage ? String(lastUserMessage.content || "") : "";
      if (shouldHandleReviewTrigger(lastUserText)) {
        return await runReviewQuestionSkill({
          messageText: lastUserText,
          source: "chat"
        });
      }

      if (shouldHandleConsumptionTrigger(lastUserText)) {
        return await runConsumptionInfoSkill({
          messageText: lastUserText,
          source: "chat"
        });
      }

      return await sendAssistantChat({
        settings,
        character,
        messages,
        userDataPath: app.getPath("userData"),
        options: {
          ...(options || {}),
          signal
        }
      });
    } finally {
      clearTaskSignal(signal);
    }
  });

  ipcMain.handle("conversation:leave", async (event, payload) => {
    const settings = loadSettings();
    const character = getCharacter(settings.characterId) || getCharacter(getDefaultCharacterId());
    const messages = payload && Array.isArray(payload.messages) ? payload.messages : [];
    const signal = createTaskSignal();

    try {
      return await leaveConversation({
        settings,
        character,
        messages,
        signal,
        userDataPath: app.getPath("userData")
      });
    } finally {
      clearTaskSignal(signal);
    }
  });

  ipcMain.handle("network:test", async (event, payload) => {
    const currentSettings = loadSettings();
    const candidateSettings = payload && payload.settings ? payload.settings : payload;
    const options = payload && payload.options ? payload.options : {};
    const settings = {
      ...currentSettings,
      ...(candidateSettings || {}),
      llm: {
        ...currentSettings.llm,
        ...((candidateSettings && candidateSettings.llm) || {})
      },
      agent: {
        ...currentSettings.agent,
        ...((candidateSettings && candidateSettings.agent) || {})
      }
    };
    const character = getCharacter(settings.characterId) || getCharacter(getDefaultCharacterId());
    const signal = createTaskSignal();

    try {
      if (options.assistantMode) {

        return await sendAssistantChat({
          settings,
          character,
          userDataPath: app.getPath("userData"),
          options: {
            assistantMode: true,
            signal
          },
          messages: [
            {
              role: "user",
              content: "这是一次 DeepSeek 智能体连接测试。请只回复：智能体连接成功"
            }
          ]
        });
      }

      return await sendChat({
        llm: settings.llm,
        character,
        messages: [
          {
            role: "user",
            content: "请只回复：连接成功"
          }
        ],
        options: {
          signal
        }
      });
    } finally {
      clearTaskSignal(signal);
    }
  });

  ipcMain.handle("voice:start-system", (event, options) => startWindowsVoiceListener(options || {}));
  ipcMain.handle("voice:stop-system", () => stopWindowsVoiceListener());
  ipcMain.handle("tts:speak", async (event, payload) => {
    const signal = createTaskSignal();

    try {
      return await synthesizeSpeech({
        ...(payload || {}),
        signal
      });
    } finally {
      clearTaskSignal(signal);
    }
  });
  ipcMain.handle("tts:play-audio", async (event, payload) => playAudioFileWithWindowsMedia(payload || {}));

  ipcMain.on("window:context-menu", () => {
    if (mainWindow) {
      buildContextMenu().popup({ window: mainWindow });
    }
  });

  ipcMain.on("window:open-panel", (event, view) => {
    openPanelWindow(view);
  });

  ipcMain.on("window:close-panel", () => {
    closePanelWindow();
  });

  ipcMain.on("window:move-by", (event, delta) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }

    const dx = Number(delta && delta.dx);
    const dy = Number(delta && delta.dy);

    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
      return;
    }

    const [x, y] = mainWindow.getPosition();
    mainWindow.setPosition(Math.round(x + dx), Math.round(y + dy), false);
    persistWindowBounds();
  });

  ipcMain.on("window:set-mouse-passthrough", (event, ignore) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return;
    }

    mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });

  ipcMain.on("window:set-panel-mode", (event, expanded) => {
    setWindowPanelMode(Boolean(expanded));
  });
}

if (singleInstanceLock) {
app.whenReady().then(() => {
  const startupSettings = saveSettings(loadSettings());
  applyAutoLaunchSetting(startupSettings);
  syncOpenClawPersona(startupSettings);
  configureMediaPermissions();
  registerIpc();
  createMainWindow();
  createTray();
  syncMobileBridge(startupSettings);
  startOpenClawWeixinSessionSync(startupSettings);
  weixinService.configure(startupSettings);
  ipcMain.handle("weixin:state", () => weixinService.status());
  registerUpdates({ app, ipcMain, shell, loadSettings });
  startReminderService();
  registerFollowTranslateShortcut();
  setTimeout(() => {
    prewarmTtsService("startup").catch((error) =>
      debugLog("tts-prewarm-startup-error", error.message || String(error))
    );
  }, 2500);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});
}

app.on("before-quit", () => {
  stopActiveTasks();
  weixinService.disable();
  stopOpenClawWeixinSessionSync();
  stopGptSovitsApiServer();
  stopLocalTtsServer();
  stopMobileBridge();
  stopWindowsVoiceListener();
  stopReminderService();
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});


