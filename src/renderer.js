const desktopPetApi =
  window.petApi ||
  {
    async getSettings() {
      return {
        characterId: "lake-girl",
        llm: {
          provider: "deepseek",
          baseUrl: "https://api.deepseek.com",
          apiKey: "",
          model: "deepseek-flash",
          temperature: 0.7,
          maxTokens: 1200,
          systemPrompt:
            "你是一个温柔、活泼、稍微有点俏皮的二次元桌宠，名字叫小昕。你会陪用户工作、聊天、整理想法。回答要简短自然，优先使用中文。"
        },
        app: {
          autoLaunch: false
        },
        agent: {
          engine: "deepseek",
          webSearchEnabled: true,
          autoSearch: true,
          searchResultLimitEnabled: true,
          searchResultLimit: 25,
          reactMaxRounds: 100
        },
        mobileBridge: {
          enabled: false,
          provider: "openclaw-weixin",
          host: "0.0.0.0",
          port: 17888,
          token: "",
          sourceLabel: "ClawBot 微信",
          clawBotInstallCommand: "npx",
          openClawCommand: "openclaw"
        },
        voice: {
          settingsVersion: 6,
          enabled: false,
          wakeWord: "你好小昕",
          language: "zh-CN",
          speakReplies: true,
          ttsProvider: "edge-tts",
          ttsEdgeVoice: "zh-CN-XiaoxiaoNeural",
          ttsEdgeRate: "+0%",
          ttsEdgePitch: "+0Hz",
          ttsEdgeVolume: "+0%",
          ttsRuntime: "server",
          ttsCommand: "python",
          ttsScriptPath: "",
          ttsServerHost: "127.0.0.1",
          ttsServerPort: 9880,
          ttsApiUrl: "http://127.0.0.1:9880",
          ttsAutoStartServer: false,
          ttsModel: "",
          ttsReferenceAudioPath: "tts/reference/sample.wav",
          ttsReferenceText: "",
          ttsTextLang: "zh",
          ttsPromptLang: "zh",
          ttsTextSplitMethod: "cut5",
          ttsStreamingMode: 0,
          ttsSpeedFactor: 1,
          ttsBatchSize: 1,
          ttsGptWeightsPath: "",
          ttsSovitsWeightsPath: "",
          ttsDevice: "auto",
          ttsTimeoutSeconds: 300,
          ttsFallbackToSystem: false
        }
      };
    },
    async saveSettings(settings) {
      return settings;
    },
    async listCharacters() {
      return [];
    },
    async sendMessage() {
      return {
        ok: true,
        content: "这是浏览器模式。请用 Electron 启动后连接你的 API。"
      };
    },
    async leaveConversation() {
      return {
        ok: true,
        content: "浏览器模式未启用长期记忆。"
      };
    },
    async stopCurrentTask() {
      return {
        ok: true,
        content: "浏览器模式没有正在运行的后台任务。"
      };
    },
    async openKnowledgeGraph() {
      return {
        ok: false,
        content: "浏览器模式不支持打开知识图谱。"
      };
    },
    async cleanupWorkspaceCache() {
      return {
        ok: false,
        content: "浏览器模式不支持清理工作缓存。"
      };
    },
    async storeConsumptionInfo() {
      return {
        ok: false,
        content: "浏览器模式不支持整理消费信息。"
      };
    },
    async storeReviewQuestion() {
      return {
        ok: false,
        content: "浏览器模式不支持整理小题复习。"
      };
    },
    async followTranslate() {
      return {
        ok: false,
        content: "浏览器模式不支持跟随翻译。"
      };
    },
    async followSearch() {
      return {
        ok: false,
        content: "浏览器模式不支持跟随搜索。"
      };
    },
    async createReminder() {
      return {
        ok: false,
        content: "浏览器模式不支持创建微信提醒。"
      };
    },
    async listReminders() {
      return {
        ok: true,
        reminders: []
      };
    },
    async deleteReminder() {
      return {
        ok: false,
        content: "浏览器模式不支持删除提醒。"
      };
    },
    async getAutoLaunchStatus() {
      return {
        ok: true,
        registry: { registered: false },
        command: ""
      };
    },
    async testConnection() {
      return {
        ok: true,
        content: "浏览器模式。"
      };
    },
    async getPlatformStatus() {
      return {
        ok: true,
        content: "浏览器模式没有平台状态。",
        mobileBridge: {},
        openClaw: { diagnosis: ["浏览器模式不支持 OpenClaw 状态检测。"] }
      };
    },
    async testMobileBridge() {
      return {
        ok: false,
        content: "浏览器模式不支持本机桥接测试。"
      };
    },
    async startOpenClawLogin() {
      return {
        ok: false,
        content: "浏览器模式不支持启动 OpenClaw 登录。"
      };
    },
    async restartOpenClawGateway() {
      return {
        ok: false,
        content: "浏览器模式不支持重启 OpenClaw Gateway。"
      };
    },
    async startSystemVoice() {
      return {
        ok: false,
        content: "浏览器模式不支持系统语音监听。"
      };
    },
    async stopSystemVoice() {
      return {
        ok: true,
        content: "浏览器模式未运行系统语音监听。"
      };
    },
    async synthesizeSpeech() {
      return {
        ok: false,
        fallbackToSystem: true,
        content: "浏览器模式不支持本地 TTS。"
      };
    },
    openContextMenu() {},
    openPanelWindow() {},
    closePanelWindow() {},
    moveWindowBy() {},
    setMousePassthrough() {},
    setWindowPanelMode() {},
    async resetWindow() {},
    onToggleChat() {},
    onReloadCharacters() {},
    onVoiceTranscript() {},
    onVoiceStatus() {},
    onVoiceError() {},
    onMobileStatus() {},
    onMobileMessage() {},
    onPlatformLoginOutput() {},
    onPlatformGatewayOutput() {},
    onTranslationResult() {},
    onFollowSearchResult() {},
    onReminderResult() {},
    onSettingsChanged() {},
    onPanelSetView() {}
  };

const runtimeParams = new URLSearchParams(window.location.search);
const isPanelWindow = runtimeParams.has("panel");
const initialPanelView = runtimeParams.get("panel") || "settings";

const state = {
  settings: null,
  characters: [],
  activeCharacter: null,
  messages: [],
  historySelectedDate: "",
  busy: false,
  lastRefinedMessageCount: 0,
  panelView: "settings",
  assistantMode: false,
  mobileQueue: [],
  platformStatus: null,
  activeAudio: null,
  activeAudioCancel: null,
  speechRunId: 0,
  platformLoginLog: "",
  platformGatewayLog: "",
  isPanelWindow,
  initialPanelView,
  rig2d: {
    token: null
  },
  live2d: {
    app: null,
    model: null,
    token: null,
    idleTimer: null
  },
  voice: {
    recognition: null,
    listening: false,
    systemListening: false,
    systemAvailable: true,
    manuallyStopped: false,
    armedUntil: 0,
    ignoreUntil: 0,
    supported: false
  }
};

const elements = {
  petStage: document.getElementById("petButton"),
  petSprite: document.getElementById("petSprite"),
  rig2dStage: document.getElementById("rig2dStage"),
  live2dCanvas: document.getElementById("live2dCanvas"),
  live2dStatus: document.getElementById("live2dStatus"),
  bubble: document.getElementById("bubble"),
  bubbleText: document.getElementById("bubbleText"),
  chatPanel: document.getElementById("chatPanel"),
  historyPanel: document.getElementById("historyPanel"),
  historyDayList: document.getElementById("historyDayList"),
  historyList: document.getElementById("historyList"),
  historyCount: document.getElementById("historyCount"),
  historyCurrentDate: document.getElementById("historyCurrentDate"),
  historyDeleteDayButton: document.getElementById("historyDeleteDayButton"),
  panelHeader: document.getElementById("panelHeader"),
  quickSettingsButton: document.getElementById("quickSettingsButton"),
  quickChatButton: document.getElementById("quickChatButton"),
  quickHistoryButton: document.getElementById("quickHistoryButton"),
  closePanelButton: document.getElementById("closePanelButton"),
  closeHistoryButton: document.getElementById("closeHistoryButton"),
  chatForm: document.getElementById("chatForm"),
  messageInput: document.getElementById("messageInput"),
  stopButton: document.getElementById("stopButton"),
  sendButton: document.getElementById("sendButton"),
  settingsTab: document.getElementById("settingsTab"),
  roleTab: document.getElementById("roleTab"),
  voiceTab: document.getElementById("voiceTab"),
  platformTab: document.getElementById("platformTab"),
  skillsTab: document.getElementById("skillsTab"),
  settingsView: document.getElementById("settingsView"),
  roleView: document.getElementById("roleView"),
  voiceView: document.getElementById("voiceView"),
  platformView: document.getElementById("platformView"),
  skillsView: document.getElementById("skillsView"),
  settingsForm: document.getElementById("settingsForm"),
  providerSelect: document.getElementById("providerSelect"),
  baseUrlInput: document.getElementById("baseUrlInput"),
  modelInput: document.getElementById("modelInput"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  temperatureInput: document.getElementById("temperatureInput"),
  maxTokensInput: document.getElementById("maxTokensInput"),
  autoLaunchInput: document.getElementById("autoLaunchInput"),
  systemPromptInput: document.getElementById("systemPromptInput"),
  webSearchEnabledInput: document.getElementById("webSearchEnabledInput"),
  searchResultLimitEnabledInput: document.getElementById("searchResultLimitEnabledInput"),
  searchResultLimitInput: document.getElementById("searchResultLimitInput"),
  agentEngineSelect: document.getElementById("agentEngineSelect"),
  reactMaxRoundsInput: document.getElementById("reactMaxRoundsInput"),
  weixinOnlineInput: document.getElementById("weixinOnlineInput"),
  weixinState: document.getElementById("weixinState"),
  livelyInput: document.getElementById("livelyInput"),
  checkUpdatesInput: document.getElementById("checkUpdatesInput"),
  checkUpdatesButton: document.getElementById("checkUpdatesButton"),
  updateStatus: document.getElementById("updateStatus"),
  mobileBridgeEnabledInput: document.getElementById("mobileBridgeEnabledInput"),
  platformProviderSelect: document.getElementById("platformProviderSelect"),
  mobileBridgePortInput: document.getElementById("mobileBridgePortInput"),
  mobileBridgeTokenInput: document.getElementById("mobileBridgeTokenInput"),
  mobileBridgeSourceLabelInput: document.getElementById("mobileBridgeSourceLabelInput"),
  clawBotInstallCommandInput: document.getElementById("clawBotInstallCommandInput"),
  openClawCommandInput: document.getElementById("openClawCommandInput"),
  mobileBridgeEndpointInput: document.getElementById("mobileBridgeEndpointInput"),
  openClawLoginButton: document.getElementById("openClawLoginButton"),
  openClawGatewayRestartButton: document.getElementById("openClawGatewayRestartButton"),
  platformRefreshStatusButton: document.getElementById("platformRefreshStatusButton"),
  platformLoopbackTestButton: document.getElementById("platformLoopbackTestButton"),
  platformStatusSummary: document.getElementById("platformStatusSummary"),
  mobileBridgeStatusText: document.getElementById("mobileBridgeStatusText"),
  openClawStatusText: document.getElementById("openClawStatusText"),
  mobileBridgeLastRequestText: document.getElementById("mobileBridgeLastRequestText"),
  mobileBridgeLastErrorText: document.getElementById("mobileBridgeLastErrorText"),
  openClawStatusOutput: document.getElementById("openClawStatusOutput"),
  openClawLoginStatus: document.getElementById("openClawLoginStatus"),
  openClawLoginOutput: document.getElementById("openClawLoginOutput"),
  voiceEnabledInput: document.getElementById("voiceEnabledInput"),
  wakeWordInput: document.getElementById("wakeWordInput"),
  speakRepliesInput: document.getElementById("speakRepliesInput"),
  ttsProviderSelect: document.getElementById("ttsProviderSelect"),
  ttsEdgeVoiceSelect: document.getElementById("ttsEdgeVoiceSelect"),
  ttsEdgeRateInput: document.getElementById("ttsEdgeRateInput"),
  ttsEdgePitchInput: document.getElementById("ttsEdgePitchInput"),
  ttsRuntimeSelect: document.getElementById("ttsRuntimeSelect"),
  ttsCommandInput: document.getElementById("ttsCommandInput"),
  ttsScriptPathInput: document.getElementById("ttsScriptPathInput"),
  ttsApiUrlInput: document.getElementById("ttsApiUrlInput"),
  ttsServerPortInput: document.getElementById("ttsServerPortInput"),
  ttsAutoStartServerInput: document.getElementById("ttsAutoStartServerInput"),
  ttsModelInput: document.getElementById("ttsModelInput"),
  ttsReferenceAudioPathInput: document.getElementById("ttsReferenceAudioPathInput"),
  ttsReferenceTextInput: document.getElementById("ttsReferenceTextInput"),
  ttsTextLangSelect: document.getElementById("ttsTextLangSelect"),
  ttsPromptLangSelect: document.getElementById("ttsPromptLangSelect"),
  ttsTextSplitMethodSelect: document.getElementById("ttsTextSplitMethodSelect"),
  ttsStreamingModeSelect: document.getElementById("ttsStreamingModeSelect"),
  ttsSpeedFactorInput: document.getElementById("ttsSpeedFactorInput"),
  ttsBatchSizeInput: document.getElementById("ttsBatchSizeInput"),
  ttsGptWeightsPathInput: document.getElementById("ttsGptWeightsPathInput"),
  ttsSovitsWeightsPathInput: document.getElementById("ttsSovitsWeightsPathInput"),
  ttsDeviceSelect: document.getElementById("ttsDeviceSelect"),
  ttsTimeoutSecondsInput: document.getElementById("ttsTimeoutSecondsInput"),
  ttsFallbackToSystemInput: document.getElementById("ttsFallbackToSystemInput"),
  voiceLanguageSelect: document.getElementById("voiceLanguageSelect"),
  voiceStatus: document.getElementById("voiceStatus"),
  resetWindowButton: document.getElementById("resetWindowButton"),
  testConnectionButton: document.getElementById("testConnectionButton"),
  knowledgeGraphButton: document.getElementById("knowledgeGraphButton"),
  followTranslateButton: document.getElementById("followTranslateButton"),
  followSearchButton: document.getElementById("followSearchButton"),
  scheduleReminderButton: document.getElementById("scheduleReminderButton"),
  consumptionStoreButton: document.getElementById("consumptionStoreButton"),
  reviewStoreButton: document.getElementById("reviewStoreButton"),
  cleanupWorkspaceButton: document.getElementById("cleanupWorkspaceButton"),
  connectionStatus: document.getElementById("connectionStatus"),
  characterList: document.getElementById("characterList"),
  reloadCharactersButton: document.getElementById("reloadCharactersButton"),
  voiceButton: document.getElementById("voiceButton"),
  voiceModeLabel: document.getElementById("voiceModeLabel"),
  assistantModeButton: document.getElementById("assistantModeButton")
};

const conversationStorageKey = "xiaoxin.conversation.messages.v1";

function nowIso() {
  return new Date().toISOString();
}

function createStoredMessage(role, content, createdAt = nowIso()) {
  return {
    role,
    content: String(content || ""),
    createdAt
  };
}

function normalizeStoredMessage(message) {
  if (!message || (message.role !== "user" && message.role !== "assistant") || !message.content) {
    return null;
  }

  return {
    role: message.role,
    content: String(message.content || ""),
    createdAt: message.createdAt || message.timestamp || message.receivedAt || nowIso()
  };
}

function getMessageDateKey(message) {
  const date = new Date(message && message.createdAt ? message.createdAt : nowIso());

  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatHistoryDateTitle(dateKey) {
  const date = new Date(`${dateKey}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return dateKey || "未归档";
  }

  const today = getMessageDateKey({ createdAt: nowIso() });
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = getMessageDateKey({ createdAt: yesterdayDate.toISOString() });
  const label = `${date.getMonth() + 1}月${date.getDate()}日`;

  if (dateKey === today) {
    return `今天 ${label}`;
  }

  if (dateKey === yesterday) {
    return `昨天 ${label}`;
  }

  return label;
}

function groupMessagesByDate(messages) {
  const groups = new Map();

  for (const message of messages) {
    const key = getMessageDateKey(message);
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(message);
  }

  return Array.from(groups.entries())
    .map(([dateKey, items]) => ({ dateKey, items }))
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
}

function assertRequiredElements() {
  const missing = Object.entries(elements)
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length > 0) {
    throw new Error(`界面初始化失败，缺少元素：${missing.join(", ")}`);
  }
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function loadStoredMessages() {
  try {
    const raw = localStorage.getItem(conversationStorageKey);
    const messages = raw ? JSON.parse(raw) : [];

    return Array.isArray(messages)
      ? messages
          .map(normalizeStoredMessage)
          .filter(Boolean)
          .slice(-200)
      : [];
  } catch {
    return [];
  }
}

function saveStoredMessages() {
  try {
    const messages = state.messages
      .map(normalizeStoredMessage)
      .filter(Boolean)
      .slice(-200);
    localStorage.setItem(conversationStorageKey, JSON.stringify(messages));
  } catch {}
}

function pickIdleLine() {
  const lines =
    state.activeCharacter && Array.isArray(state.activeCharacter.idleLines)
      ? state.activeCharacter.idleLines
      : ["我在这里。"];
  return lines[Math.floor(Math.random() * lines.length)];
}

function setMood(mood) {
  elements.petStage.classList.remove("mood-idle", "mood-happy", "mood-thinking");
  elements.petStage.classList.add(`mood-${mood}`);
}

const loadedScripts = new Map();

function loadScriptOnce(src, options = {}) {
  const baseUrl = new URL(src, window.location.href).href;
  const force = options.force === true;

  if (!force && loadedScripts.has(baseUrl)) {
    return loadedScripts.get(baseUrl);
  }

  const promise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const scriptUrl = force ? new URL(baseUrl) : null;

    if (scriptUrl) {
      scriptUrl.searchParams.set("reload", `${Date.now()}-${Math.random().toString(16).slice(2)}`);
    }

    script.src = scriptUrl ? scriptUrl.href : baseUrl;
    script.async = true;
    script.onload = () => resolve(baseUrl);
    script.onerror = () => reject(new Error(`无法加载脚本：${src}`));
    document.head.appendChild(script);
  });

  if (!force) {
    loadedScripts.set(baseUrl, promise);
    promise.catch(() => loadedScripts.delete(baseUrl));
  }

  return promise;
}

function isQrCandidateLine(line) {
  const text = String(line || "")
    .replace(/\[[^\]]+\]\s*/g, "")
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "");
  const trimmed = text.trimEnd();
  const blockCount = (
    trimmed.match(/[█▀▄▌▐■□▓▒░▉▊▋▍▎▏▔▁▂▃▅▆▇▖▗▘▙▚▛▜▝▞▟⬛⬜]/g) || []
  ).length;
  const denseCount = (trimmed.match(/[^\s]/g) || []).length;

  return trimmed.length >= 14 && blockCount >= 5 && denseCount >= 5;
}

function extractTerminalQrBlock(output) {
  const lines = String(output || "").split(/\r?\n/);
  let best = [];
  let current = [];

  for (const line of lines) {
    if (isQrCandidateLine(line)) {
      current.push(line);
      continue;
    }

    if (current.length > best.length) {
      best = current;
    }
    current = [];
  }

  if (current.length > best.length) {
    best = current;
  }

  return best.length >= 6 ? best.join("\n") : "";
}

function extractLoginHint(output) {
  const text = String(output || "");
  const urlMatch = text.match(/(?:https?:\/\/|weixin:\/\/|wxp:\/\/)[^\s"'<>]+/i);

  if (urlMatch) {
    return urlMatch[0];
  }

  const usefulLine = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .reverse()
    .find((line) => /二维码|扫码|登录|connect|wechat|weixin|clawbot|openclaw/i.test(line));

  return usefulLine || "";
}

function fitTerminalQrOutput(pre, qrBlock) {
  const lines = qrBlock.split(/\r?\n/);
  const maxLine = Math.max(1, ...lines.map((line) => line.length));
  const availableWidth = Math.max(180, pre.clientWidth - 14);
  const availableHeight = Math.max(220, Math.min(420, pre.clientHeight || 360) - 10);
  const widthSize = availableWidth / (maxLine * 0.74);
  const heightSize = availableHeight / Math.max(lines.length, 1);
  const fontSize = Math.max(2.4, Math.min(5.6, widthSize, heightSize));
  pre.style.fontSize = `${fontSize}px`;
  pre.scrollTop = 0;
  pre.scrollLeft = 0;
}

function renderPlatformQrImage(payload) {
  if (!elements.openClawLoginOutput) {
    return;
  }

  elements.openClawLoginOutput.textContent = "";
  elements.openClawLoginOutput.classList.remove("qr-fit");
  elements.openClawLoginOutput.classList.add("qr-image");
  elements.openClawLoginOutput.style.fontSize = "";

  if (payload.qrDataUrl) {
    const image = document.createElement("img");
    image.src = payload.qrDataUrl;
    image.alt = "微信 ClawBot 扫码登录二维码";
    elements.openClawLoginOutput.appendChild(image);
  }

  if (payload.qrUrl) {
    const link = document.createElement("a");
    link.href = payload.qrUrl;
    link.textContent = payload.qrUrl;
    link.target = "_blank";
    link.rel = "noreferrer";
    elements.openClawLoginOutput.appendChild(link);
  }
}

function showBubble(text, duration = 3200, options = {}) {
  const now = Date.now();
  const lockedUntil = showBubble.lockedUntil || 0;

  if (!options.force && now < lockedUntil) {
    return;
  }

  elements.bubbleText.textContent = text;
  elements.bubble.classList.remove("hidden");
  window.clearTimeout(showBubble.timer);

  if (options.lock || duration >= 10000) {
    showBubble.lockedUntil = now + duration;
  } else if (options.force) {
    showBubble.lockedUntil = 0;
  }

  showBubble.timer = window.setTimeout(() => {
    if (elements.chatPanel.classList.contains("hidden")) {
      elements.bubble.classList.add("hidden");
    }
  }, duration);
}

function toggleChat() {
  openChatPanel();
}

function setPanelWorkspace(expanded) {
  // Panels are independent BrowserWindows now; the pet window should stay compact.
}

function collapsePanelWorkspaceIfIdle() {
  if (!elements.chatPanel.classList.contains("hidden")) {
    return;
  }
  if (elements.historyPanel && !elements.historyPanel.classList.contains("hidden")) {
    return;
  }
  setPanelWorkspace(false);
}

function openSettingsPanel() {
  if (!state.isPanelWindow && desktopPetApi.openPanelWindow) {
    desktopPetApi.openPanelWindow("settings");
    return;
  }

  elements.chatPanel.classList.remove("hidden");
  elements.bubble.classList.add("hidden");
  setPanelView("settings");
  window.setTimeout(() => elements.baseUrlInput.focus(), 0);
}

function openChatPanel() {
  elements.chatPanel.classList.add("hidden");
  collapsePanelWorkspaceIfIdle();
  showBubble("我在听。", 1800);
  window.setTimeout(() => elements.messageInput.focus(), 0);
}

function refineMemoryOnLeave() {
  if (
    state.busy ||
    !desktopPetApi.leaveConversation ||
    state.messages.length === 0 ||
    state.messages.length === state.lastRefinedMessageCount
  ) {
    return;
  }

  const snapshot = state.messages.slice();
  state.lastRefinedMessageCount = snapshot.length;
  desktopPetApi.leaveConversation(snapshot).catch(() => {
    state.lastRefinedMessageCount = Math.min(state.lastRefinedMessageCount, snapshot.length - 1);
  });
}

function setPanelView(view) {
  state.panelView = view;
  const pairs = [
    ["settings", elements.settingsTab, elements.settingsView],
    ["role", elements.roleTab, elements.roleView],
    ["voice", elements.voiceTab, elements.voiceView],
    ["platform", elements.platformTab, elements.platformView],
    ["skills", elements.skillsTab, elements.skillsView]
  ];

  for (const [key, tab, panel] of pairs) {
    if (!tab || !panel) {
      continue;
    }

    tab.classList.toggle("active", key === view);
    panel.classList.toggle("active", key === view);
  }

  if (view === "platform") {
    refreshPlatformStatus({ showLoading: state.platformStatus === null }).catch(() => {});
  }
}

function updateAgentUi() {
  updateSearchLimitUi();
  updateAssistantModeButton();
}

function updateSearchLimitUi() {
  if (!elements.searchResultLimitInput || !elements.searchResultLimitEnabledInput) {
    return;
  }

  const enabled = elements.searchResultLimitEnabledInput.checked;
  elements.searchResultLimitInput.disabled = !enabled;
  elements.searchResultLimitInput.placeholder = enabled ? "默认 25" : "勾选后限制";
}

function updateTtsUi() {
  const provider = elements.ttsProviderSelect ? elements.ttsProviderSelect.value : "browser";
  const runtime = elements.ttsRuntimeSelect ? elements.ttsRuntimeSelect.value : "server";
  elements.settingsForm.classList.toggle("tts-browser", provider === "browser");
  elements.settingsForm.classList.toggle("tts-edge", provider === "edge-tts");
  elements.settingsForm.classList.toggle("tts-gpt", provider === "gpt-sovits");
  elements.settingsForm.classList.toggle("tts-qwen", false);
  elements.settingsForm.classList.toggle("tts-server", false);
  elements.settingsForm.classList.toggle("tts-process", false);
}

function updatePlatformBridgeUi() {
  if (!elements.mobileBridgeEndpointInput) {
    return;
  }

  const port = Number(elements.mobileBridgePortInput && elements.mobileBridgePortInput.value);
  const safePort = Number.isFinite(port) ? Math.min(Math.max(Math.round(port), 1024), 65535) : 17888;
  const token = elements.mobileBridgeTokenInput ? elements.mobileBridgeTokenInput.value.trim() : "";
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  elements.mobileBridgeEndpointInput.value = `http://127.0.0.1:${safePort}/openclaw/weixin/message${query}`;

  if (elements.platformProviderSelect && elements.mobileBridgeSourceLabelInput) {
    const provider = elements.platformProviderSelect.value;
    elements.mobileBridgeSourceLabelInput.placeholder =
      provider === "openclaw-weixin" ? "ClawBot 微信" : "微信";
  }
}

function formatStatusTime(value) {
  if (!value) {
    return "暂无";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function summarizeOpenClaw(openClaw) {
  return openClaw?.content || (openClaw?.gatewayRuntime?.running ? "网关运行中" : "未连接");
}

function renderPlatformStatus(status) {
  state.platformStatus = status || state.platformStatus;
  const current = state.platformStatus || {};
  const bridge = current.mobileBridge || {};
  const openClaw = current.openClaw || {};
  const diagnosis = Array.isArray(openClaw.diagnosis) ? openClaw.diagnosis : [];
  const summary = current.content || diagnosis.join(" ") || "尚未刷新状态。";

  if (elements.platformStatusSummary) {
    elements.platformStatusSummary.textContent = summary;
  }

  if (elements.mobileBridgeStatusText) {
    if (bridge.listening) {
      const accepted = Number(bridge.acceptedCount || 0);
      const requests = Number(bridge.requestCount || 0);
      elements.mobileBridgeStatusText.textContent = `监听中 ${bridge.endpoint || bridge.expectedEndpoint || ""}，请求 ${requests}，通过 ${accepted}`;
    } else if (bridge.expectedEnabled) {
      elements.mobileBridgeStatusText.textContent = current.bridgeMatches === false
        ? "未按当前设置启动，请保存"
        : "未监听";
    } else {
      elements.mobileBridgeStatusText.textContent = "未开启";
    }
  }

  if (elements.openClawStatusText) {
    elements.openClawStatusText.textContent = summarizeOpenClaw(openClaw);
  }

  if (elements.mobileBridgeLastRequestText) {
    const event = bridge.lastEvent ? `，${bridge.lastEvent}` : "";
    elements.mobileBridgeLastRequestText.textContent = `${formatStatusTime(bridge.lastRequestAt)}${event}`;
  }

  if (elements.mobileBridgeLastErrorText) {
    elements.mobileBridgeLastErrorText.textContent = bridge.lastError || "暂无";
  }

  if (elements.openClawStatusOutput) {
    const gatewayRuntime = openClaw.gatewayRuntime || {};
    const runtimeOutput = gatewayRuntime.running || gatewayRuntime.output
      ? [
          "# desktop-pet gateway",
          gatewayRuntime.running ? `后台运行中 PID ${gatewayRuntime.pid || ""}`.trim() : "后台进程未运行",
          gatewayRuntime.startedAt ? `启动时间 ${gatewayRuntime.startedAt}` : "",
          gatewayRuntime.output || ""
        ]
          .filter(Boolean)
          .join("\n")
      : "";
    const output = [
      runtimeOutput,
      openClaw.version ? `# version\n${openClaw.version}` : "",
      openClaw.gateway ? `# gateway\n${openClaw.gateway}` : "",
      openClaw.channels ? `# channels\n${openClaw.channels}` : "",
      openClaw.models ? `# models\n${openClaw.models}` : "",
      openClaw.status ? `# status\n${openClaw.status}` : ""
    ]
      .filter(Boolean)
      .join("\n\n");
    elements.openClawStatusOutput.textContent = output || "暂无 OpenClaw 输出。";
  }
}

async function refreshPlatformStatus(options = {}) {
  if (!desktopPetApi.getPlatformStatus) {
    return;
  }

  if (elements.platformStatusSummary && options.showLoading !== false) {
    elements.platformStatusSummary.textContent = "正在刷新平台状态...";
  }

  if (elements.platformRefreshStatusButton) {
    elements.platformRefreshStatusButton.disabled = true;
  }

  try {
    const status = await desktopPetApi.getPlatformStatus(getSettingsFromForm());
    renderPlatformStatus(status);

    if (options.showBubble) {
      showBubble(status.content || "平台状态已刷新。", 20000, { force: true });
    }
  } catch (error) {
    const content = `刷新平台状态失败：${error.message || error}`;
    renderPlatformStatus({
      content,
      mobileBridge: state.platformStatus && state.platformStatus.mobileBridge,
      openClaw: {
        diagnosis: [content]
      }
    });
    if (options.showBubble) {
      showBubble(content, 30000, { force: true, lock: true });
    }
  } finally {
    if (elements.platformRefreshStatusButton) {
      elements.platformRefreshStatusButton.disabled = false;
    }
  }
}

async function testMobileBridgeFromForm() {
  if (!desktopPetApi.testMobileBridge) {
    return;
  }

  if (elements.platformStatusSummary) {
    elements.platformStatusSummary.textContent = "正在测试本地桥接 /health...";
  }

  try {
    const response = await desktopPetApi.testMobileBridge(getSettingsFromForm());
    const content = response && response.content ? response.content : "本机桥接测试完成。";
    elements.connectionStatus.textContent = content;
    showBubble(content, response && response.ok ? 12000 : 30000, {
      force: true,
      lock: !(response && response.ok)
    });
    await refreshPlatformStatus({ showLoading: false });
  } catch (error) {
    const content = `本机桥接测试失败：${error.message || error}`;
    elements.connectionStatus.textContent = content;
    showBubble(content, 30000, { force: true, lock: true });
  }
}

async function openKnowledgeGraphFromSkills() {
  if (!desktopPetApi.openKnowledgeGraph) {
    return;
  }

  if (elements.connectionStatus) {
    elements.connectionStatus.textContent = "正在生成知识图谱...";
  }
  if (elements.knowledgeGraphButton) {
    elements.knowledgeGraphButton.disabled = true;
  }
  showBubble("我在把长期记忆整理成知识图谱。", 12000, { force: true });

  try {
    const response = await desktopPetApi.openKnowledgeGraph();
    const content = response && response.content ? response.content : "知识图谱已打开。";
    if (elements.connectionStatus) {
      elements.connectionStatus.textContent = content;
    }
    showBubble(content, response && response.ok ? 12000 : 30000, {
      force: true,
      lock: !(response && response.ok)
    });
  } catch (error) {
    let detail = String(error || "未知错误");
    if (error && typeof error === "object") {
      detail = error.message || error.error || error.content || "";
      if (!detail) {
        try {
          detail = JSON.stringify(error);
        } catch {
          detail = String(error);
        }
      }
    }
    const content = `打开知识图谱失败：${detail}`;
    if (elements.connectionStatus) {
      elements.connectionStatus.textContent = content;
    }
    showBubble(content, 30000, { force: true, lock: true });
  } finally {
    if (elements.knowledgeGraphButton) {
      elements.knowledgeGraphButton.disabled = false;
    }
  }
}

async function cleanupWorkspaceCacheFromSkills() {
  if (!desktopPetApi.cleanupWorkspaceCache) {
    return;
  }

  if (elements.connectionStatus) {
    elements.connectionStatus.textContent = "正在清理过时工作缓存...";
  }
  if (elements.cleanupWorkspaceButton) {
    elements.cleanupWorkspaceButton.disabled = true;
  }
  showBubble("我在清理过时缓存和临时工作文件。", 12000, { force: true });

  try {
    const response = await desktopPetApi.cleanupWorkspaceCache();
    const content = response && response.content ? response.content : "工作缓存清理完成。";
    if (elements.connectionStatus) {
      elements.connectionStatus.textContent = content;
    }
    showBubble(content, response && response.ok ? 18000 : 30000, {
      force: true,
      lock: !(response && response.ok)
    });
  } catch (error) {
    const content = `清理工作缓存失败：${error.message || error}`;
    if (elements.connectionStatus) {
      elements.connectionStatus.textContent = content;
    }
    showBubble(content, 30000, { force: true, lock: true });
  } finally {
    if (elements.cleanupWorkspaceButton) {
      elements.cleanupWorkspaceButton.disabled = false;
    }
  }
}

async function storeConsumptionInfoFromSkills() {
  if (!desktopPetApi.storeConsumptionInfo) {
    return;
  }

  if (elements.connectionStatus) {
    elements.connectionStatus.textContent = "正在整理消费记录并生成看板...";
  }
  if (elements.consumptionStoreButton) {
    elements.consumptionStoreButton.disabled = true;
  }
  showBubble("我在导入桌面的消费记录，顺便做一份消费看板。", 12000, { force: true });

  try {
    const response = await desktopPetApi.storeConsumptionInfo({});
    const content = response && response.content ? response.content : "消费信息整理完成。";
    if (elements.connectionStatus) {
      elements.connectionStatus.textContent = content;
    }
    showBubble(content, response && response.ok ? 18000 : 30000, {
      force: true,
      lock: !(response && response.ok)
    });
  } catch (error) {
    const content = `整理消费信息失败：${error.message || error}`;
    if (elements.connectionStatus) {
      elements.connectionStatus.textContent = content;
    }
    showBubble(content, 30000, { force: true, lock: true });
  } finally {
    if (elements.consumptionStoreButton) {
      elements.consumptionStoreButton.disabled = false;
    }
  }
}

async function storeReviewQuestionFromSkills() {
  if (!desktopPetApi.storeReviewQuestion) {
    return;
  }

  const messageText = elements.messageInput ? elements.messageInput.value.trim() : "";

  if (elements.connectionStatus) {
    elements.connectionStatus.textContent = messageText
      ? "正在整理输入框里的小题..."
      : "正在重建小题复习汇总...";
  }
  if (elements.reviewStoreButton) {
    elements.reviewStoreButton.disabled = true;
  }
  showBubble(messageText ? "我在整理这道小题，答案和解析会写进复习页。" : "我在重建小题复习汇总。", 12000, { force: true });

  try {
    const response = await desktopPetApi.storeReviewQuestion({
      messageText,
      source: messageText ? "skill-button" : "manual-rebuild"
    });
    const content = response && response.content ? response.content : "小题复习整理完成。";
    if (elements.connectionStatus) {
      elements.connectionStatus.textContent = content;
    }
    showBubble(content, response && response.ok ? 18000 : 30000, {
      force: true,
      lock: !(response && response.ok)
    });
  } catch (error) {
    const content = `整理小题复习失败：${error.message || error}`;
    if (elements.connectionStatus) {
      elements.connectionStatus.textContent = content;
    }
    showBubble(content, 30000, { force: true, lock: true });
  } finally {
    if (elements.reviewStoreButton) {
      elements.reviewStoreButton.disabled = false;
    }
  }
}

function handleTranslationResult(payload) {
  const content = payload && payload.content ? payload.content : payload && payload.translatedText ? payload.translatedText : "";

  if (!content) {
    return;
  }

  if (elements.connectionStatus) {
    elements.connectionStatus.textContent = payload && payload.ok === false ? `跟随翻译失败：${content}` : `跟随翻译完成：${content}`;
  }

  showBubble(payload && payload.ok === false ? `跟随翻译失败：${content}` : content, payload && payload.ok === false ? 30000 : 60000, {
    force: true,
    lock: Boolean(payload && payload.ok === false)
  });

  if (payload && payload.ok !== false) {
    storeSkillAssistantResult("跟随翻译", content);
  }
}

function storeSkillAssistantResult(title, content) {
  if (state.isPanelWindow) {
    return;
  }

  const text = String(content || "").trim();

  if (!text) {
    return;
  }

  state.messages.push(createStoredMessage("assistant", `【${title}】\n${text}`));
  saveStoredMessages();
  renderHistory();
}

async function followTranslateFromSkills() {
  if (!desktopPetApi.followTranslate) {
    return;
  }

  if (elements.followTranslateButton) {
    elements.followTranslateButton.disabled = true;
  }
  if (elements.connectionStatus) {
    elements.connectionStatus.textContent = "正在读取选中文本并翻译...";
  }
  showBubble("我在读取你选中的文字并翻译。也可以直接按 Ctrl+Shift+T 触发。", 12000, { force: true });

  try {
    const response = await desktopPetApi.followTranslate({ targetLanguage: "中文" });
    handleTranslationResult(response);
  } catch (error) {
    handleTranslationResult({
      ok: false,
      content: error.message || String(error)
    });
  } finally {
    if (elements.followTranslateButton) {
      elements.followTranslateButton.disabled = false;
    }
  }
}

function handleFollowSearchResult(payload) {
  const content = payload && payload.content ? payload.content : "";

  if (!content) {
    return;
  }

  const prefix = payload && payload.ok === false ? "跟随搜索失败" : "跟随搜索完成";
  if (elements.connectionStatus) {
    elements.connectionStatus.textContent = `${prefix}：${content}`;
  }

  showBubble(`${payload && payload.ok === false ? "跟随搜索失败：" : ""}${content}`, payload && payload.ok === false ? 45000 : 120000, {
    force: true,
    lock: Boolean(payload && payload.ok === false)
  });

  if (payload && payload.ok !== false) {
    storeSkillAssistantResult("跟随搜索", content);
  }
}

async function followSearchFromSkills() {
  if (!desktopPetApi.followSearch) {
    return;
  }

  if (elements.followSearchButton) {
    elements.followSearchButton.disabled = true;
  }
  if (elements.connectionStatus) {
    elements.connectionStatus.textContent = "正在读取选中文本并联网搜索...";
  }
  showBubble("我在读取你选中的文字并联网搜索。也可以直接按 Ctrl+Shift+G。", 12000, { force: true });

  try {
    const response = await desktopPetApi.followSearch({});
    handleFollowSearchResult(response);
  } catch (error) {
    handleFollowSearchResult({
      ok: false,
      content: error.message || String(error)
    });
  } finally {
    if (elements.followSearchButton) {
      elements.followSearchButton.disabled = false;
    }
  }
}

async function createScheduleReminderFromSkills() {
  if (!desktopPetApi.createReminder) {
    return;
  }

  const dueAt = window.prompt("提醒时间：例如 10分钟后、明天 9:00、2026-06-29 18:30", "");
  if (!dueAt) {
    return;
  }

  const contact = window.prompt("提醒人物 / 微信目标：填“我”会优先发给最近的 ClawBot 微信会话", "我");
  if (!contact) {
    return;
  }

  const message = window.prompt("提醒内容：", "");
  if (!message) {
    return;
  }

  if (elements.scheduleReminderButton) {
    elements.scheduleReminderButton.disabled = true;
  }
  if (elements.connectionStatus) {
    elements.connectionStatus.textContent = "正在创建微信日程提醒...";
  }

  try {
    const response = await desktopPetApi.createReminder({
      dueAt,
      contact,
      message
    });
    const content = response && response.content ? response.content : "提醒已创建。";

    if (elements.connectionStatus) {
      elements.connectionStatus.textContent = content;
    }
    showBubble(content, response && response.ok ? 18000 : 30000, {
      force: true,
      lock: !(response && response.ok)
    });
  } catch (error) {
    const content = `创建提醒失败：${error.message || error}`;
    if (elements.connectionStatus) {
      elements.connectionStatus.textContent = content;
    }
    showBubble(content, 30000, { force: true, lock: true });
  } finally {
    if (elements.scheduleReminderButton) {
      elements.scheduleReminderButton.disabled = false;
    }
  }
}

function handleReminderResult(payload) {
  const content = payload && payload.content ? payload.content : "日程提醒已处理。";
  if (elements.connectionStatus) {
    elements.connectionStatus.textContent = content;
  }
  showBubble(content, payload && payload.ok ? 18000 : 45000, {
    force: true,
    lock: !(payload && payload.ok)
  });
}

function normalizeTtsProvider(provider) {
  return ["edge-tts", "gpt-sovits", "browser"].includes(provider) ? provider : "edge-tts";
}

function updateAssistantModeButton() {
  const agent = state.assistantMode;
  elements.assistantModeButton.classList.toggle("active", agent);
  elements.assistantModeButton.setAttribute("aria-pressed", String(agent));
  elements.assistantModeButton.textContent = agent ? "智能体" : "模型";
  elements.assistantModeButton.title = agent ? "DeepSeek 智能体：可调用技能" : "DeepSeek 对话：不使用工具";
  elements.testConnectionButton.textContent = agent ? "测试智能体" : "测试大模型";
  elements.messageInput.placeholder = agent ? "让 DeepSeek 智能体帮你做事" : "和小昕聊聊";
}

function syncAssistantModeFromSettings(settings = state.settings) {
  state.assistantMode = Boolean(settings && settings.app && settings.app.assistantMode);
}

function getVoiceSettings() {
  const voice = (state.settings && state.settings.voice) || {};

  return {
    enabled: Boolean(voice.enabled),
    wakeWord: String(voice.wakeWord || "你好小昕").trim() || "你好小昕",
    language: String(voice.language || "zh-CN").trim() || "zh-CN",
    speakReplies: voice.speakReplies !== false,
    ttsProvider: normalizeTtsProvider(voice.ttsProvider),
    ttsEdgeVoice: voice.ttsEdgeVoice || "zh-CN-XiaoxiaoNeural",
    ttsEdgeRate: voice.ttsEdgeRate || "+0%",
    ttsEdgePitch: voice.ttsEdgePitch || "+0Hz",
    ttsEdgeVolume: voice.ttsEdgeVolume || "+0%",
    ttsRuntime: voice.ttsRuntime || "server",
    ttsCommand: voice.ttsCommand || "python",
    ttsScriptPath: voice.ttsScriptPath || "",
    ttsServerHost: voice.ttsServerHost || "127.0.0.1",
    ttsServerPort: voice.ttsServerPort || 9880,
    ttsApiUrl: voice.ttsApiUrl || "http://127.0.0.1:9880",
    ttsAutoStartServer: voice.ttsAutoStartServer === true,
    ttsModel: voice.ttsModel || "",
    ttsReferenceAudioPath: voice.ttsReferenceAudioPath || "tts/reference/sample.wav",
    ttsReferenceText: voice.ttsReferenceText || "",
    ttsTextLang: voice.ttsTextLang || (voice.language === "en-US" ? "en" : "zh"),
    ttsPromptLang: voice.ttsPromptLang || "zh",
    ttsTextSplitMethod: voice.ttsTextSplitMethod || "cut5",
    ttsStreamingMode: Number.isFinite(Number(voice.ttsStreamingMode)) ? Number(voice.ttsStreamingMode) : 0,
    ttsSpeedFactor: Number(voice.ttsSpeedFactor || 1),
    ttsBatchSize: Number(voice.ttsBatchSize || 1),
    ttsGptWeightsPath: voice.ttsGptWeightsPath || "",
    ttsSovitsWeightsPath: voice.ttsSovitsWeightsPath || "",
    ttsDevice: voice.ttsDevice || "auto",
    ttsTimeoutSeconds: voice.ttsTimeoutSeconds || 300,
    ttsFallbackToSystem: voice.ttsFallbackToSystem === true
  };
}

function getSpeechRecognitionConstructor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function normalizeSpeechText(text) {
  return String(text || "")
    .replace(/[，。！？,.!?；;：:\s]/g, "")
    .trim();
}

function getWakeWordCandidates(wakeWord) {
  const normalized = normalizeSpeechText(wakeWord || "你好小昕");
  const candidates = new Set([
    normalized,
    "你好小昕",
    "你好小新",
    "你好小欣",
    "你好晓昕",
    "你好晓欣",
    "小昕",
    "小新",
    "小欣",
    "晓昕",
    "晓欣"
  ]);

  if (normalized.includes("小昕")) {
    candidates.add(normalized.replace(/小昕/g, "小新"));
    candidates.add(normalized.replace(/小昕/g, "小欣"));
    candidates.add(normalized.replace(/小昕/g, "晓昕"));
  }

  return Array.from(candidates)
    .map((item) => normalizeSpeechText(item))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
}

function findWakeWordMatch(normalizedText, wakeWord) {
  for (const candidate of getWakeWordCandidates(wakeWord)) {
    const index = normalizedText.indexOf(candidate);

    if (index >= 0) {
      return { index, candidate };
    }
  }

  return { index: -1, candidate: "" };
}

function stripSpokenReply(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[[^\]]+\]\([^)]+\)/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]*\n[ \t]*[-*•·]\s*/g, "。")
    .replace(/[ \t]*\n[ \t]*\d+[.)、]\s*/g, "。")
    .replace(/[ \t]*\n{2,}[ \t]*/g, "。")
    .replace(/[ \t]*\n[ \t]*/g, "，")
    .replace(/([。！？!?；;，,]){2,}/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/，([。！？!?；;])/g, "$1")
    .trim();
}

function splitSpeechChunks(text) {
  const clean = String(text || "").trim();

  if (!clean) {
    return [];
  }

  const chunks = [];
  const pieces = clean
    .split(/(?<=[。！？!?；;])\s*/)
    .map((piece) => piece.trim())
    .filter(Boolean);

  for (const piece of pieces.length > 0 ? pieces : [clean]) {
    let rest = piece;

    while (rest.length > 90) {
      const splitAt = Math.max(
        rest.lastIndexOf("，", 90),
        rest.lastIndexOf(",", 90),
        rest.lastIndexOf("、", 90),
        rest.lastIndexOf(" ", 90)
      );
      const index = splitAt > 24 ? splitAt + 1 : 90;
      chunks.push(rest.slice(0, index).trim());
      rest = rest.slice(index).trim();
    }

    if (rest) {
      chunks.push(rest);
    }
  }

  return chunks;
}

function setVoiceStatus(text) {
  if (elements.voiceStatus) {
    elements.voiceStatus.textContent = text;
  }
}

function updateVoiceButton() {
  if (!elements.voiceButton) {
    return;
  }

  const voice = getVoiceSettings();
  const waiting = Date.now() < state.voice.armedUntil;
  const active = voice.speakReplies;
  elements.voiceButton.classList.toggle("active", active);
  elements.voiceButton.classList.toggle("waiting", active && waiting);
  elements.voiceButton.setAttribute("aria-pressed", String(active));
  elements.voiceButton.title = active ? "朗读模式：小昕会读出回复" : "静默模式：只显示文字";

  if (elements.voiceModeLabel) {
    elements.voiceModeLabel.textContent = active ? "朗读" : "静默";
  }
}

function setBusyState(active) {
  state.busy = Boolean(active);
  elements.sendButton.disabled = state.busy;

  if (elements.stopButton) {
    elements.stopButton.disabled = !state.busy;
  }
}

function cancelActiveAudio() {
  if (state.activeAudioCancel) {
    const cancel = state.activeAudioCancel;
    state.activeAudioCancel = null;
    cancel();
    return;
  }

  if (state.activeAudio) {
    try {
      state.activeAudio.pause();
      state.activeAudio.currentTime = 0;
    } catch {
      // Ignore browser audio cleanup failures.
    }

    state.activeAudio = null;
  }
}

function stopSpeechOutput() {
  cancelActiveAudio();

  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function beginSpeechRun() {
  state.speechRunId += 1;
  stopSpeechOutput();
  return state.speechRunId;
}

function stopLocalSpeech() {
  state.speechRunId += 1;
  stopSpeechOutput();
}

async function stopCurrentTask() {
  stopLocalSpeech();

  if (elements.stopButton) {
    elements.stopButton.disabled = true;
  }

  let response = null;

  try {
    response = desktopPetApi.stopCurrentTask ? await desktopPetApi.stopCurrentTask() : null;
  } catch (error) {
    response = {
      ok: false,
      content: `停止失败：${error.message || error}`
    };
  }

  setBusyState(false);
  setMood("idle");
  showBubble((response && response.content) || "已停止当前生成/操作。", 8000, {
    force: true,
    lock: true
  });
  renderHistory();
  elements.messageInput.focus();
}

function speakWithBrowser(text) {
  const voice = getVoiceSettings();

  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    return;
  }

  if (!text) {
    return;
  }

  stopSpeechOutput();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice.language;
  utterance.rate = 1;
  utterance.pitch = 1.05;
  state.voice.ignoreUntil = Date.now() + Math.max(3500, Math.min(text.length * 180, 30000));
  window.speechSynthesis.speak(utterance);
}

async function playAudioUrl(audioUrl) {
  if (!audioUrl) {
    return false;
  }

  cancelActiveAudio();

  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }

  const audio = new Audio(audioUrl);
  let settled = false;
  let cancelPlayback = null;
  audio.preload = "auto";
  audio.volume = 1;
  state.activeAudio = audio;
  const disconnectMeter = monitorSpeech(audio);

  const playbackFinished = new Promise((resolve, reject) => {
    const cleanup = () => {
      disconnectMeter();
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleError);
      audio.removeEventListener("abort", handleAbort);
    };
    const settle = (error = null) => {
      if (settled) {
        return;
      }

      settled = true;
      cleanup();

      if (state.activeAudio === audio) {
        state.activeAudio = null;
      }

      if (state.activeAudioCancel === cancelPlayback) {
        state.activeAudioCancel = null;
      }

      if (error) {
        reject(error);
        return;
      }

      resolve();
    };
    const handleEnded = () => settle();
    const handleError = () => settle(new Error("音频播放失败。"));
    const handleAbort = () => settle();

    cancelPlayback = () => {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // Ignore browser audio cleanup failures.
      }

      settle();
    };

    audio.addEventListener("ended", handleEnded, { once: true });
    audio.addEventListener("error", handleError, { once: true });
    audio.addEventListener("abort", handleAbort, { once: true });
  });
  state.activeAudioCancel = cancelPlayback;

  try {
    await audio.play();
    await playbackFinished;
    return true;
  } catch (error) {
    if (!settled && cancelPlayback) {
      cancelPlayback();
    }

    throw error;
  } finally {
    if (state.activeAudio === audio) {
      state.activeAudio = null;
    }
  }
}

async function speakTextUnsafe(text) {
  const voice = getVoiceSettings();

  if (!voice.speakReplies) {
    return;
  }

  const speechRunId = beginSpeechRun();
  const clean = stripSpokenReply(text);

  if (!clean) {
    return;
  }

  state.voice.ignoreUntil = Date.now() + Math.max(3500, Math.min(clean.length * 180, 30000));

  if (voice.ttsProvider !== "browser" && desktopPetApi.synthesizeSpeech) {
    const chunks = voice.ttsProvider === "edge-tts" ? [clean] : splitSpeechChunks(clean);
    let spokenChunks = 0;
    let shouldFallback = false;

    for (let index = 0; index < chunks.length; index += 1) {
      if (speechRunId !== state.speechRunId || !getVoiceSettings().speakReplies) {
        return;
      }

      const chunk = chunks[index];
      const providerName = voice.ttsProvider === "edge-tts" ? "Edge-TTS" : "GPT-SoVITS";
      setVoiceStatus(`正在用 ${providerName} 生成声音 ${index + 1}/${chunks.length}...`);

      try {
        const response = await desktopPetApi.synthesizeSpeech({ text: chunk });

        if (speechRunId !== state.speechRunId || !getVoiceSettings().speakReplies) {
          return;
        }

        if (response && response.ok && response.audioUrl) {
          try {
            await playAudioUrl(response.audioUrl);
          } catch (playError) {
            if (!desktopPetApi.playTtsAudio) {
              throw playError;
            }

            setVoiceStatus(`${providerName} 已生成，前端播放失败，正在切换后台播放...`);
            const playResult = await desktopPetApi.playTtsAudio(response);
            if (!playResult || !playResult.ok) {
              throw new Error((playResult && playResult.content) || playError.message || playError);
            }
          }

          if (speechRunId !== state.speechRunId || !getVoiceSettings().speakReplies) {
            return;
          }

          spokenChunks += 1;
          continue;
        }

        if (response && response.fallbackToSystem) {
          setVoiceStatus(`${response.content || `${providerName} 生成失败。`} 正在切换系统朗读。`);
          shouldFallback = true;
        } else {
          setVoiceStatus((response && response.content) || `${providerName} 生成失败，已按设置保持 Edge-TTS，不切换系统语音。`);
          shouldFallback = false;
        }
        break;
      } catch (error) {
        if (voice.ttsFallbackToSystem) {
          setVoiceStatus(`${providerName} 播放/调用失败：${error.message || error}，正在切换系统朗读。`);
          shouldFallback = true;
        } else {
          setVoiceStatus(`${providerName} 播放/调用失败：${error.message || error}`);
          shouldFallback = false;
        }
        break;
      }
    }

    if (spokenChunks > 0) {
      setVoiceStatus("TTS 朗读完成。");
      return;
    }

    if (!shouldFallback) {
      return;
    }
  }

  if (speechRunId !== state.speechRunId || !getVoiceSettings().speakReplies) {
    return;
  }

  setVoiceStatus("正在使用系统朗读兜底。");
  speakWithBrowser(clean);
}

async function speakText(text) {
  try {
    await speakTextUnsafe(text);
  } catch (error) {
    setVoiceStatus(`语音播放失败：${error.message || error}`);
  }
}

function createRecognition() {
  const Recognition = getSpeechRecognitionConstructor();
  state.voice.supported = Boolean(Recognition);

  if (!Recognition) {
    return null;
  }

  const recognition = new Recognition();
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.lang = getVoiceSettings().language;

  recognition.onstart = () => {
    state.voice.listening = true;
    setVoiceStatus(`正在监听：说“${getVoiceSettings().wakeWord} + 需求”`);
    updateVoiceButton();
  };

  recognition.onend = () => {
    state.voice.listening = false;
    updateVoiceButton();

    const voice = getVoiceSettings();
    if (voice.enabled && !state.voice.manuallyStopped) {
      window.setTimeout(startVoiceRecognition, 600);
    }
  };

  recognition.onerror = (event) => {
    const error = event && event.error ? event.error : "unknown";

    if (error === "service-not-allowed" || error === "network") {
      state.voice.listening = false;
      state.voice.recognition = null;
      setVoiceStatus("Electron 语音服务不可用，正在尝试 Windows 备用语音监听...");
      startSystemVoiceRecognition();
      return;
    }

    if (error === "not-allowed") {
      state.voice.manuallyStopped = true;
      setVoiceStatus("麦克风权限或语音识别服务不可用。");
      return;
    }

    if (error !== "no-speech") {
      setVoiceStatus(`语音识别暂时不可用：${error}`);
    }
  };

  recognition.onresult = (event) => {
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const result = event.results[index];
      if (result.isFinal && result[0] && result[0].transcript) {
        handleVoiceTranscript(result[0].transcript);
      }
    }
  };

  return recognition;
}

function startVoiceRecognition() {
  const voice = getVoiceSettings();

  if (!state.voice.recognition) {
    state.voice.recognition = createRecognition();
  }

  if (!state.voice.recognition) {
    setVoiceStatus("当前环境不支持语音识别，可继续用文字输入。");
    updateVoiceButton();
    return false;
  }

  if (state.voice.listening) {
    return true;
  }

  try {
    state.voice.recognition.lang = voice.language;
    state.voice.manuallyStopped = false;
    state.voice.recognition.start();
    return true;
  } catch (error) {
    setVoiceStatus(`语音监听启动失败：${error.message || error}`);
    updateVoiceButton();
    return false;
  }
}

function stopVoiceRecognition(manual = true) {
  state.voice.manuallyStopped = manual;

  if (state.voice.recognition && state.voice.listening) {
    try {
      state.voice.recognition.stop();
    } catch (error) {
      setVoiceStatus(`语音监听关闭失败：${error.message || error}`);
    }
  }

  state.voice.listening = false;
  updateVoiceButton();
}

async function startSystemVoiceRecognition() {
  if (!desktopPetApi.startSystemVoice || !state.voice.systemAvailable) {
    setVoiceStatus("当前环境不支持系统语音监听。");
    updateVoiceButton();
    return false;
  }

  const voice = getVoiceSettings();
  let response = null;

  try {
    response = await desktopPetApi.startSystemVoice({ language: voice.language });
  } catch (error) {
    state.voice.systemListening = false;
    state.voice.systemAvailable = false;
    setVoiceStatus(`系统语音监听启动失败：${error.message || error}`);
    updateVoiceButton();
    return false;
  }

  if (response && response.ok) {
    state.voice.systemListening = true;
    state.voice.manuallyStopped = false;
    setVoiceStatus(`Windows 语音监听中：说“${voice.wakeWord} + 需求”`);
    updateVoiceButton();
    return true;
  }

  state.voice.systemListening = false;
  state.voice.systemAvailable = false;
  setVoiceStatus((response && response.content) || "系统语音监听启动失败。");
  updateVoiceButton();
  return false;
}

async function stopSystemVoiceRecognition(manual = true) {
  state.voice.manuallyStopped = manual;

  if (!desktopPetApi.stopSystemVoice || !state.voice.systemListening) {
    state.voice.systemListening = false;
    updateVoiceButton();
    return true;
  }

  let response = null;

  try {
    response = await desktopPetApi.stopSystemVoice();
  } catch (error) {
    state.voice.systemListening = false;
    setVoiceStatus(`系统语音监听关闭失败：${error.message || error}`);
    updateVoiceButton();
    return false;
  }

  state.voice.systemListening = false;

  if (response && !response.ok) {
    setVoiceStatus(response.content || "系统语音监听关闭失败。");
  }

  updateVoiceButton();
  return Boolean(!response || response.ok);
}

function syncVoiceRecognition() {
  const voice = getVoiceSettings();
  state.voice.supported = Boolean(getSpeechRecognitionConstructor());

  if (!voice.enabled) {
    stopVoiceRecognition(true);
    stopSystemVoiceRecognition(true);
    setVoiceStatus("ASR 语音输入已暂停，可继续文字输入。");
    updateVoiceButton();
    return;
  }

  state.voice.manuallyStopped = false;
  stopVoiceRecognition(false);
  state.voice.systemAvailable = true;
  setVoiceStatus(`语音模式已开启：说“${voice.wakeWord} + 需求”`);

  startSystemVoiceRecognition().then((ok) => {
    if (!ok && state.voice.supported) {
      startVoiceRecognition();
    }
  });

  updateVoiceButton();
}

async function setVoiceModeEnabled(enabled) {
  state.settings = {
    ...state.settings,
    voice: {
      ...(state.settings && state.settings.voice ? state.settings.voice : {}),
      settingsVersion: 6,
      enabled: false,
      speakReplies: enabled
    }
  };

  elements.voiceEnabledInput.checked = false;
  elements.speakRepliesInput.checked = enabled;
  state.settings = await desktopPetApi.saveSettings(state.settings);
  stopVoiceRecognition(true);
  await stopSystemVoiceRecognition(true);

  if (!enabled) {
    stopLocalSpeech();
    setVoiceStatus("朗读已关闭。");
    showBubble("已切到静默模式。", 4000, { force: true });
    updateVoiceButton();
    return;
  }

  state.voice.armedUntil = 0;
  state.voice.systemAvailable = true;
  setVoiceStatus("朗读模式已开启。");
  showBubble("已切到朗读模式。", 4000, { force: true });
  updateVoiceButton();
}

async function toggleVoiceListening() {
  const voice = getVoiceSettings();
  await setVoiceModeEnabled(!voice.speakReplies);
  updateVoiceButton();
}

async function handleVoiceTranscript(rawText) {
  const voice = getVoiceSettings();

  if (!voice.enabled) {
    return;
  }

  if (Date.now() < state.voice.ignoreUntil) {
    return;
  }

  const text = String(rawText || "").trim();
  if (!text) {
    return;
  }

  const normalizedText = normalizeSpeechText(text);
  const wakeMatch = findWakeWordMatch(normalizedText, voice.wakeWord);
  const wakeIndex = wakeMatch.index;
  let command = "";

  if (wakeIndex >= 0) {
    const rawWakeIndex = text.indexOf(voice.wakeWord);
    command =
      rawWakeIndex >= 0
        ? text.slice(rawWakeIndex + voice.wakeWord.length).trim()
        : normalizedText.slice(wakeIndex + wakeMatch.candidate.length).trim();
    state.voice.armedUntil = Date.now() + 10000;
  } else if (Date.now() < state.voice.armedUntil) {
    command = text;
  }

  if (!command) {
    if (wakeIndex >= 0) {
      const wakeReply = "我在，直接说需求。";
      showBubble(wakeReply, 6000, { force: true });
      speakText(wakeReply);
      setVoiceStatus("已唤醒：等待你的需求。");
      updateVoiceButton();
    }
    return;
  }

  state.voice.armedUntil = 0;
  elements.messageInput.value = command;
  setVoiceStatus(`已识别为文字：${command}`);
  showBubble(`已识别：${command}`, 5000, { force: true });
  await submitUserMessage(command, { fromVoice: true });
}

function handleSystemVoiceStatus(status) {
  const text = String(status || "").trim();

  if (text === "system-listening") {
    state.voice.systemListening = true;
    setVoiceStatus(`Windows 语音监听中：说“${getVoiceSettings().wakeWord} + 需求”`);
    updateVoiceButton();
    return;
  }

  if (text === "system-stopped") {
    state.voice.systemListening = false;
    updateVoiceButton();
    return;
  }

  if (text) {
    setVoiceStatus(text);
  }
}

function handleSystemVoiceError(error) {
  state.voice.systemListening = false;
  state.voice.systemAvailable = false;
  setVoiceStatus(`系统语音监听失败：${error || "未知错误"}`);
  updateVoiceButton();
}

function fillSettingsForm() {
  const llm = state.settings.llm || {};
  const app = state.settings.app || {};
  const agent = state.settings.agent || {};
  const mobileBridge = state.settings.mobileBridge || {};
  const voice = state.settings.voice || {};
  syncAssistantModeFromSettings();
  elements.providerSelect.value = "deepseek";
  elements.baseUrlInput.value = llm.baseUrl || "";
  elements.modelInput.value = llm.model || "";
  elements.apiKeyInput.value = llm.apiKey || "";
  elements.temperatureInput.value = String(llm.temperature ?? 0.7);
  elements.maxTokensInput.value = String(llm.maxTokens ?? 1200);
  if (elements.autoLaunchInput) {
    elements.autoLaunchInput.checked = app.autoLaunch === true;
  }
  elements.systemPromptInput.value =
    llm.systemPrompt || (state.activeCharacter && state.activeCharacter.persona) || "";
  elements.webSearchEnabledInput.checked = agent.webSearchEnabled !== false;
  elements.searchResultLimitEnabledInput.checked = agent.searchResultLimitEnabled !== false;
  elements.searchResultLimitInput.value = String(agent.searchResultLimit ?? 25);
  elements.agentEngineSelect.value = "deepseek";
  elements.reactMaxRoundsInput.value = String(agent.reactMaxRounds || 100);
  elements.livelyInput.checked = app.lively !== false;
  elements.weixinOnlineInput.checked = mobileBridge.weixinOnline !== false;
  elements.petStage.classList.toggle("quiet", !elements.livelyInput.checked);
  if (!elements.livelyInput.checked) resetGaze();
  elements.checkUpdatesInput.checked = app.checkUpdates !== false;
  elements.voiceEnabledInput.checked = false;
  elements.wakeWordInput.value = voice.wakeWord || "你好小昕";
  elements.speakRepliesInput.checked = voice.speakReplies !== false;
  elements.ttsProviderSelect.value = normalizeTtsProvider(voice.ttsProvider);
  elements.ttsEdgeVoiceSelect.value = voice.ttsEdgeVoice || "zh-CN-XiaoxiaoNeural";
  elements.ttsEdgeRateInput.value = voice.ttsEdgeRate || "+0%";
  elements.ttsEdgePitchInput.value = voice.ttsEdgePitch || "+0Hz";
  elements.ttsRuntimeSelect.value = voice.ttsRuntime || "server";
  elements.ttsCommandInput.value = voice.ttsCommand || "python";
  elements.ttsScriptPathInput.value = voice.ttsScriptPath || "";
  elements.ttsApiUrlInput.value = voice.ttsApiUrl || "http://127.0.0.1:9880";
  elements.ttsServerPortInput.value = String(voice.ttsServerPort ?? 9880);
  elements.ttsAutoStartServerInput.checked = voice.ttsAutoStartServer === true;
  elements.ttsModelInput.value = voice.ttsModel || "";
  elements.ttsReferenceAudioPathInput.value =
    voice.ttsReferenceAudioPath || "tts/reference/sample.wav";
  elements.ttsReferenceTextInput.value = voice.ttsReferenceText || "";
  elements.ttsTextLangSelect.value = voice.ttsTextLang || (voice.language === "en-US" ? "en" : "zh");
  elements.ttsPromptLangSelect.value = voice.ttsPromptLang || "zh";
  elements.ttsTextSplitMethodSelect.value = voice.ttsTextSplitMethod || "cut5";
  elements.ttsStreamingModeSelect.value = String(voice.ttsStreamingMode ?? 0);
  elements.ttsSpeedFactorInput.value = String(voice.ttsSpeedFactor ?? 1);
  elements.ttsBatchSizeInput.value = String(voice.ttsBatchSize ?? 1);
  elements.ttsGptWeightsPathInput.value = voice.ttsGptWeightsPath || "";
  elements.ttsSovitsWeightsPathInput.value = voice.ttsSovitsWeightsPath || "";
  elements.ttsDeviceSelect.value = voice.ttsDevice || "auto";
  elements.ttsTimeoutSecondsInput.value = String(voice.ttsTimeoutSeconds ?? 300);
  elements.ttsFallbackToSystemInput.checked = voice.ttsFallbackToSystem === true;
  elements.voiceLanguageSelect.value = voice.language || "zh-CN";
  if (elements.platformProviderSelect) {
    elements.platformProviderSelect.value = mobileBridge.provider || "openclaw-weixin";
  }
  elements.mobileBridgeEnabledInput.checked = mobileBridge.enabled === true;
  elements.mobileBridgePortInput.value = String(mobileBridge.port ?? 17888);
  elements.mobileBridgeTokenInput.value = mobileBridge.token || "";
  elements.mobileBridgeSourceLabelInput.value = mobileBridge.sourceLabel || "ClawBot 微信";
  if (elements.clawBotInstallCommandInput) {
    elements.clawBotInstallCommandInput.value = mobileBridge.clawBotInstallCommand || "npx";
  }
  if (elements.openClawCommandInput) {
    elements.openClawCommandInput.value = mobileBridge.openClawCommand || "openclaw";
  }
  updateAgentUi();
  updateSearchLimitUi();
  updateTtsUi();
  updatePlatformBridgeUi();
  updateVoiceButton();
}

function getSettingsFromForm() {
  const provider = elements.providerSelect.value;
  const maxTokens = Number(elements.maxTokensInput.value);
  const searchResultLimit = Number(elements.searchResultLimitInput.value);
  const rounds = Number(elements.reactMaxRoundsInput.value);
  const ttsTimeoutSeconds = Number(elements.ttsTimeoutSecondsInput.value);
  const ttsServerPort = Number(elements.ttsServerPortInput.value);
  const ttsSpeedFactor = Number(elements.ttsSpeedFactorInput.value);
  const ttsBatchSize = Number(elements.ttsBatchSizeInput.value);
  const ttsStreamingMode = Number(elements.ttsStreamingModeSelect.value);
  const mobileBridgePort = Number(elements.mobileBridgePortInput.value);

  return {
    ...state.settings,
    llm: {
      ...(state.settings.llm || {}),
      provider,
      providerName: "DeepSeek",
      baseUrl: elements.baseUrlInput.value.trim(),
      model: elements.modelInput.value.trim(),
      apiKey: elements.apiKeyInput.value.trim(),
      temperature: Number(elements.temperatureInput.value),
      maxTokens: Number.isFinite(maxTokens) ? maxTokens : 1200,
      systemPrompt: elements.systemPromptInput.value.trim()
    },
    app: {
      ...(state.settings.app || {}),
      lively: elements.livelyInput.checked,
      checkUpdates: elements.checkUpdatesInput.checked,
      autoLaunch: elements.autoLaunchInput ? elements.autoLaunchInput.checked : false,
      assistantMode: Boolean(state.assistantMode)
    },
    agent: {
      ...(state.settings.agent || {}),
      engine: elements.agentEngineSelect.value,
      webSearchEnabled: elements.webSearchEnabledInput.checked,
      autoSearch: true,
      searchResultLimitEnabled: elements.searchResultLimitEnabledInput
        ? elements.searchResultLimitEnabledInput.checked
        : true,
      searchResultLimit: Number.isFinite(searchResultLimit)
        ? Math.max(Math.round(searchResultLimit), 1)
        : 25,
      reactMaxRounds: Math.min(100, Math.max(1, Math.round(rounds) || 100))
    },
    mobileBridge: {
      ...(state.settings.mobileBridge || {}),
      enabled: elements.mobileBridgeEnabledInput.checked,
      weixinOnline: elements.weixinOnlineInput.checked,
      provider: elements.platformProviderSelect ? elements.platformProviderSelect.value : "openclaw-weixin",
      host: "0.0.0.0",
      port: Number.isFinite(mobileBridgePort)
        ? Math.min(Math.max(Math.round(mobileBridgePort), 1024), 65535)
        : 17888,
      token: elements.mobileBridgeTokenInput.value.trim(),
      sourceLabel: elements.mobileBridgeSourceLabelInput.value.trim() || "ClawBot 微信",
      clawBotInstallCommand: elements.clawBotInstallCommandInput
        ? elements.clawBotInstallCommandInput.value.trim() || "npx"
        : "npx",
      openClawCommand: elements.openClawCommandInput ? elements.openClawCommandInput.value.trim() || "openclaw" : "openclaw"
    },
    voice: {
      ...(state.settings.voice || {}),
      settingsVersion: 6,
      enabled: false,
      wakeWord: elements.wakeWordInput.value.trim() || "你好小昕",
      language: elements.voiceLanguageSelect.value || "zh-CN",
      speakReplies: elements.speakRepliesInput.checked,
      ttsProvider: normalizeTtsProvider(elements.ttsProviderSelect.value),
      ttsEdgeVoice: elements.ttsEdgeVoiceSelect.value || "zh-CN-XiaoxiaoNeural",
      ttsEdgeRate: elements.ttsEdgeRateInput.value.trim() || "+0%",
      ttsEdgePitch: elements.ttsEdgePitchInput.value.trim() || "+0Hz",
      ttsEdgeVolume: "+0%",
      ttsRuntime: "server",
      ttsCommand: elements.ttsCommandInput.value.trim() || "python",
      ttsScriptPath: elements.ttsScriptPathInput.value.trim(),
      ttsServerHost: "127.0.0.1",
      ttsServerPort: Number.isFinite(ttsServerPort)
        ? Math.min(Math.max(Math.round(ttsServerPort), 1024), 65535)
        : 9880,
      ttsApiUrl: elements.ttsApiUrlInput.value.trim() || "http://127.0.0.1:9880",
      ttsAutoStartServer: elements.ttsAutoStartServerInput.checked,
      ttsModel: elements.ttsModelInput.value.trim(),
      ttsReferenceAudioPath:
        elements.ttsReferenceAudioPathInput.value.trim() || "tts/reference/sample.wav",
      ttsReferenceText: elements.ttsReferenceTextInput.value.trim(),
      ttsTextLang: elements.ttsTextLangSelect.value || "zh",
      ttsPromptLang: elements.ttsPromptLangSelect.value || "zh",
      ttsTextSplitMethod: elements.ttsTextSplitMethodSelect.value || "cut5",
      ttsStreamingMode: Number.isFinite(ttsStreamingMode) ? ttsStreamingMode : 0,
      ttsSpeedFactor: Number.isFinite(ttsSpeedFactor) ? Math.min(Math.max(ttsSpeedFactor, 0.5), 2) : 1,
      ttsBatchSize: Number.isFinite(ttsBatchSize) ? Math.min(Math.max(Math.round(ttsBatchSize), 1), 8) : 1,
      ttsGptWeightsPath: elements.ttsGptWeightsPathInput.value.trim(),
      ttsSovitsWeightsPath: elements.ttsSovitsWeightsPathInput.value.trim(),
      ttsDevice: elements.ttsDeviceSelect.value || "auto",
      ttsTimeoutSeconds: Number.isFinite(ttsTimeoutSeconds)
        ? Math.min(Math.max(Math.round(ttsTimeoutSeconds), 30), 1200)
        : 300,
      ttsFallbackToSystem: elements.ttsFallbackToSystemInput.checked
    }
  };
}

function renderHistory() {
  if (state.messages.length === 0) {
    state.messages = loadStoredMessages();
  }

  const visibleMessages = state.messages.map(normalizeStoredMessage).filter(Boolean);
  const groups = groupMessagesByDate(visibleMessages);

  elements.historyCount.textContent = `${visibleMessages.length} 条`;
  elements.historyDayList.innerHTML = "";
  elements.historyList.innerHTML = "";

  if (visibleMessages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = "还没有对话。";
    elements.historyList.appendChild(empty);
    elements.historyCurrentDate.textContent = "暂无历史";
    elements.historyDeleteDayButton.disabled = true;
    return;
  }

  if (!state.historySelectedDate || !groups.some((group) => group.dateKey === state.historySelectedDate)) {
    state.historySelectedDate = groups[0].dateKey;
  }

  for (const group of groups) {
    const button = document.createElement("button");
    button.className = "history-day";
    button.type = "button";
    button.classList.toggle("active", group.dateKey === state.historySelectedDate);

    const title = document.createElement("strong");
    title.textContent = formatHistoryDateTitle(group.dateKey);

    const meta = document.createElement("span");
    meta.textContent = `${group.items.length} 条`;

    button.append(title, meta);
    button.addEventListener("click", () => {
      state.historySelectedDate = group.dateKey;
      renderHistory();
    });
    elements.historyDayList.appendChild(button);
  }

  const currentGroup = groups.find((group) => group.dateKey === state.historySelectedDate) || groups[0];
  elements.historyCurrentDate.textContent = `${formatHistoryDateTitle(currentGroup.dateKey)} · ${currentGroup.items.length} 条`;
  elements.historyDeleteDayButton.disabled = false;
  elements.historyDeleteDayButton.dataset.dateKey = currentGroup.dateKey;

  for (const message of currentGroup.items) {
    const item = document.createElement("article");
    item.className = `history-item ${message.role}`;

    const role = document.createElement("div");
    role.className = "history-role";
    role.textContent = message.role === "user" ? "你" : "宠";

    const content = document.createElement("div");
    content.className = "history-content";
    content.textContent = message.content;

    const time = document.createElement("time");
    time.className = "history-time";
    const createdAt = new Date(message.createdAt);
    time.textContent = Number.isNaN(createdAt.getTime())
      ? ""
      : `${String(createdAt.getHours()).padStart(2, "0")}:${String(createdAt.getMinutes()).padStart(2, "0")}`;

    const body = document.createElement("div");
    body.className = "history-body";
    body.append(time, content);

    item.append(role, body);
    elements.historyList.appendChild(item);
  }

  elements.historyList.scrollTop = elements.historyList.scrollHeight;
}

function deleteSelectedHistoryDay() {
  const dateKey = elements.historyDeleteDayButton ? elements.historyDeleteDayButton.dataset.dateKey : "";

  if (!dateKey) {
    return;
  }

  const title = formatHistoryDateTitle(dateKey);
  const ok = window.confirm(`确定删除 ${title} 的历史对话吗？这个操作只会清理桌宠历史面板里的记录。`);

  if (!ok) {
    return;
  }

  state.messages = state.messages
    .map(normalizeStoredMessage)
    .filter(Boolean)
    .filter((message) => getMessageDateKey(message) !== dateKey);
  state.historySelectedDate = "";
  saveStoredMessages();
  renderHistory();
  showBubble(`已删除 ${title} 的历史记录。`, 5000, { force: true });
}

function openHistoryPanel() {
  if (!state.isPanelWindow && desktopPetApi.openPanelWindow) {
    desktopPetApi.openPanelWindow("history");
    return;
  }

  setPanelWorkspace(true);
  if (state.isPanelWindow) {
    elements.chatPanel.classList.add("hidden");
  }
  renderHistory();
  elements.historyPanel.classList.remove("hidden");
}

function closeHistoryPanel() {
  if (state.isPanelWindow && desktopPetApi.closePanelWindow) {
    desktopPetApi.closePanelWindow();
    return;
  }

  elements.historyPanel.classList.add("hidden");
  collapsePanelWorkspaceIfIdle();
}

function renderCharacters() {
  elements.characterList.innerHTML = "";

  for (const character of state.characters) {
    const option = document.createElement("button");
    option.className = "character-option";
    option.type = "button";
    option.classList.toggle("active", character.id === state.settings.characterId);

    const icon = document.createElement("img");
    icon.alt = "";
    icon.src = character.iconUrl;

    const meta = document.createElement("div");
    const title = document.createElement("div");
    const desc = document.createElement("div");
    title.className = "character-name";
    desc.className = "character-desc";
    title.textContent = character.displayName || character.id;
    desc.textContent = character.description || character.id;
    meta.append(title, desc);

    const dot = document.createElement("div");
    dot.className = "check-dot";

    option.append(icon, meta, dot);
    option.addEventListener("click", () => selectCharacter(character.id));
    elements.characterList.appendChild(option);
  }
}

function setLive2dStatus(text) {
  if (!elements.live2dStatus) {
    return;
  }

  const content = String(text || "").trim();
  elements.live2dStatus.textContent = content;
  elements.live2dStatus.classList.toggle("hidden", !content);
}

function destroyLive2dRenderer() {
  const current = state.live2d || {};
  if (current.idleTimer) {
    window.clearTimeout(current.idleTimer);
  }

  state.live2d = {
    app: null,
    model: null,
    token: null,
    idleTimer: null
  };

  try {
    if (current.model && current.model.parent) {
      current.model.parent.removeChild(current.model);
    }
  } catch {}

  try {
    if (current.app) {
      current.app.destroy(false, {
        children: true,
        texture: false,
        baseTexture: false
      });
    }
  } catch {}
}

function recreateLive2dCanvas() {
  const current = elements.live2dCanvas;

  if (!current || !current.parentNode) {
    return current;
  }

  const canvas = document.createElement("canvas");
  canvas.id = "live2dCanvas";
  canvas.className = "live2d-canvas hidden";
  canvas.setAttribute("aria-hidden", "true");
  current.replaceWith(canvas);
  elements.live2dCanvas = canvas;
  return canvas;
}

function destroyRig2dRenderer() {
  state.rig2d = {
    token: null
  };

  if (elements.rig2dStage) {
    elements.rig2dStage.innerHTML = "";
    elements.rig2dStage.classList.add("hidden");
  }

  elements.petStage.classList.remove("rig2d-mode");
}

function showStaticCharacterSprite(character) {
  const idleSprite = character.sprites && character.sprites.idle;

  destroyLive2dRenderer();
  destroyRig2dRenderer();
  elements.petStage.classList.remove("live2d-mode");
  if (elements.live2dCanvas) {
    elements.live2dCanvas.classList.add("hidden");
  }
  setLive2dStatus("");
  elements.petSprite.classList.remove("hidden");
  elements.petSprite.src = idleSprite ? idleSprite.url : character.iconUrl;
  elements.petSprite.onload = () => setMood("happy");
}

function isLive2dCharacter(character) {
  return Boolean(character && character.live2d && character.live2d.modelUrl);
}

function isRig2dCharacter(character) {
  return Boolean(character && character.rig2d && character.rig2d.imageUrl && Array.isArray(character.rig2d.parts));
}

function showRig2dCharacter(character) {
  const token = Symbol(character.id);
  const idleSprite = character.sprites && character.sprites.idle;

  destroyLive2dRenderer();
  state.rig2d.token = token;
  elements.petStage.classList.remove("live2d-mode");
  elements.petStage.classList.add("rig2d-mode");
  elements.petSprite.classList.add("hidden");
  elements.petSprite.src = idleSprite ? idleSprite.url : character.iconUrl;
  setLive2dStatus("");

  if (!elements.rig2dStage) {
    showStaticCharacterSprite(character);
    return;
  }

  elements.rig2dStage.innerHTML = "";
  elements.rig2dStage.classList.remove("hidden");

  const imageUrl = character.rig2d.imageUrl;
  const parts = [...character.rig2d.parts].sort((a, b) => Number(a.z || 0) - Number(b.z || 0));

  for (const part of parts) {
    const layer = document.createElement("span");
    layer.className = `rig2d-part rig2d-part-${String(part.id || "part").replace(/[^a-z0-9_-]/gi, "-")}`;
    layer.dataset.part = part.label || part.id || "";
    layer.style.backgroundImage = `url("${imageUrl}")`;
    layer.style.clipPath = part.clipPath || "inset(0)";
    layer.style.webkitClipPath = part.clipPath || "inset(0)";
    layer.style.zIndex = String(part.z || 0);
    layer.style.setProperty("--rig-origin", part.origin || "50% 50%");
    layer.style.setProperty("--rig-opacity", String(part.opacity ?? 1));

    if (part.animation) {
      layer.style.animation = part.animation;
    }

    elements.rig2dStage.appendChild(layer);
  }

  setMood("happy");
  window.setTimeout(() => {
    if (state.rig2d.token === token) {
      setMood("idle");
    }
  }, 1100);
}

function getLive2dVersion(character) {
  return String((character && character.live2d && character.live2d.version) || "cubism4").toLowerCase();
}

function isCubism2Live2d(character) {
  const live2dVersion = getLive2dVersion(character);
  const modelUrl = String((character && character.live2d && character.live2d.modelUrl) || "");
  return live2dVersion === "cubism2" || live2dVersion === "2" || /\.model\.json(?:$|\?)/i.test(modelUrl);
}

function isValidCubism2Settings(settings) {
  return Boolean(
    settings &&
      typeof settings.model === "string" &&
      Array.isArray(settings.textures) &&
      settings.textures.length > 0 &&
      settings.textures.every((texture) => typeof texture === "string")
  );
}

function isValidCubism4Settings(settings) {
  return Boolean(
    settings &&
      settings.FileReferences &&
      typeof settings.FileReferences.Moc === "string" &&
      Array.isArray(settings.FileReferences.Textures) &&
      settings.FileReferences.Textures.length > 0 &&
      settings.FileReferences.Textures.every((texture) => typeof texture === "string")
  );
}

function loadLive2dSettingsJson(url) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("GET", url);
    request.responseType = "text";
    request.onload = () => {
      if (request.status !== 200 && request.status !== 0) {
        reject(new Error(`Live2D settings load failed: ${request.status}`));
        return;
      }

      try {
        resolve(JSON.parse(request.responseText));
      } catch (error) {
        reject(new Error("Live2D settings JSON parse failed."));
      }
    };
    request.onerror = () => reject(new Error("Live2D settings network error."));
    request.send();
  });
}

async function fetchLive2dSettings(character) {
  const settings = await loadLive2dSettingsJson(character.live2d.modelUrl);
  settings.url = character.live2d.modelUrl;
  return settings;
}

async function createLive2dModelSource(character) {
  const settings = await fetchLive2dSettings(character);
  const live2d = window.PIXI && window.PIXI.live2d;

  if (isCubism2Live2d(character)) {
    if (!isValidCubism2Settings(settings)) {
      throw new Error("Invalid Cubism2 Live2D settings.");
    }

    return live2d && live2d.Cubism2ModelSettings ? new live2d.Cubism2ModelSettings(settings) : settings;
  }

  if (!isValidCubism4Settings(settings)) {
    throw new Error("Invalid Cubism4 Live2D settings.");
  }

  return live2d && live2d.Cubism4ModelSettings ? new live2d.Cubism4ModelSettings(settings) : settings;
}

function rememberLive2dFallback(character, error) {
  const message = error && error.message ? error.message : String(error || "Unknown Live2D error");
  state.live2d.lastError = {
    characterId: character && character.id,
    message,
    time: new Date().toISOString()
  };
  console.warn("[desktop-pet] Live2D fallback", state.live2d.lastError, error);
}

async function ensureLive2dLibraries(character) {
  await loadScriptOnce("./vendor/live2d/pixi.min.js");

  if (!window.PIXI) {
    throw new Error("PixiJS 未加载。");
  }

  window.PIXI.utils && window.PIXI.utils.skipHello && window.PIXI.utils.skipHello();
  window.PIXI = window.PIXI;
  if (window.PIXI.settings) {
    window.PIXI.settings.SPRITE_MAX_TEXTURES = Math.max(8, Number(window.PIXI.settings.SPRITE_MAX_TEXTURES || 0));
    window.PIXI.settings.PREFER_ENV = window.PIXI.ENV && window.PIXI.ENV.WEBGL_LEGACY;
  }
  if (typeof window.PIXI.checkMaxIfStatementsInShader === "function") {
    const originalCheckMaxIfStatementsInShader = window.PIXI.checkMaxIfStatementsInShader;
    window.PIXI.checkMaxIfStatementsInShader = (maxIfs, gl) => {
      return originalCheckMaxIfStatementsInShader(Math.max(1, Number(maxIfs || 0)), gl);
    };
  }

  const isCubism2 = isCubism2Live2d(character);

  if (isCubism2) {
    if (!window.Live2D) {
      const runtimeCandidates = [
        character.live2d && character.live2d.runtimeUrl,
        "./vendor/live2d/live2d.min.js"
      ].filter(Boolean);
      let runtimeLoaded = false;
      const failures = [];

      for (const runtime of runtimeCandidates) {
        try {
          await loadScriptOnce(runtime);
          runtimeLoaded = Boolean(window.Live2D);

          if (runtimeLoaded) {
            break;
          }
        } catch (error) {
          failures.push(error.message || String(error));
        }
      }

      if (!runtimeLoaded) {
        throw new Error(
          `缺少 Live2D Cubism2 runtime。请确认 live2d.min.js 已放入角色包或 src/vendor/live2d/。${failures.length ? ` ${failures.join(" ")}` : ""}`
        );
      }
    }

    await loadScriptOnce("./vendor/live2d/pixi-live2d-cubism2.min.js");
  } else {
    const runtimeCandidates = [
      character.live2d && character.live2d.runtimeUrl,
      "./vendor/live2d/live2dcubismcore.js",
      "./vendor/live2d/live2dcubismcore.min.js"
    ].filter(Boolean);
    let runtimeLoaded = false;
    const failures = [];

    for (const runtime of runtimeCandidates) {
      try {
        await loadScriptOnce(runtime);
        runtimeLoaded = Boolean(window.Live2DCubismCore);

        if (runtimeLoaded) {
          break;
        }
      } catch (error) {
        failures.push(error.message || String(error));
      }
    }

    if (!runtimeLoaded) {
      throw new Error(
        `缺少 Live2D Cubism Core runtime。请把 live2dcubismcore.min.js 放到角色包并在 manifest.live2d.runtime 指向它，或放到 src/vendor/live2d/。${failures.length ? ` ${failures.join(" ")}` : ""}`
      );
    }

    await loadScriptOnce("./vendor/live2d/pixi-live2d-cubism4.min.js");
  }

  if (!window.PIXI.live2d || !window.PIXI.live2d.Live2DModel) {
    throw new Error("pixi-live2d-display 未正确加载。");
  }

  if (isCubism2 && !window.PIXI.live2d.Cubism2ModelSettings) {
    throw new Error("Live2D Cubism2 renderer unavailable.");
  }

  if (!isCubism2 && !window.PIXI.live2d.Cubism4ModelSettings) {
    throw new Error("Live2D Cubism4 renderer unavailable.");
  }
}

function positionLive2dModel(app, model, config = {}) {
  const width = Math.max(1, elements.petStage.clientWidth || 300);
  const height = Math.max(1, elements.petStage.clientHeight || 398);
  app.renderer.resize(width, height);

  if (model.anchor && typeof model.anchor.set === "function") {
    model.anchor.set(config.anchorX ?? 0.5, config.anchorY ?? 1);
  }

  const autoScale = Math.min(width / Math.max(model.width || width, 1), height / Math.max(model.height || height, 1)) * 0.96;
  const scale = Number(config.scale) > 0 ? Number(config.scale) : autoScale;
  model.scale.set(scale);
  model.x = width * (config.x ?? 0.5);
  model.y = height * (config.y ?? 0.98);
}

function playLive2dMotionGroup(group) {
  const current = state.live2d || {};
  const model = current.model;

  if (!model) {
    return false;
  }

  try {
    if (typeof model.motion === "function") {
      const priority = window.PIXI && window.PIXI.live2d && window.PIXI.live2d.MotionPriority
        ? window.PIXI.live2d.MotionPriority.NORMAL
        : undefined;
      Promise.resolve(model.motion(group, undefined, priority)).catch(() => {});
      return true;
    }
  } catch {}

  try {
    const motionManager = model.internalModel && model.internalModel.motionManager;
    if (motionManager && typeof motionManager.startRandomMotion === "function") {
      motionManager.startRandomMotion(group);
      return true;
    }
  } catch {}

  return false;
}

function scheduleLive2dIdleMotion(token, delayMs = 5000) {
  if (state.live2d.idleTimer) {
    window.clearTimeout(state.live2d.idleTimer);
  }

  state.live2d.idleTimer = window.setTimeout(() => {
    if (state.live2d.token !== token || !state.live2d.model) {
      return;
    }

    if (isLively() && !state.activeAudio && !document.hidden) playLive2dMotionGroup("Idle");
    scheduleLive2dIdleMotion(token, 18000 + Math.random() * 9000);
  }, delayMs);
}

function looksLikeBlankLive2dFrame(pixels) {
  if (!pixels || pixels.length < 4) {
    return true;
  }

  let visible = 0;
  let nonWhite = 0;
  const step = Math.max(4, Math.floor(pixels.length / 12000 / 4) * 4);

  for (let index = 0; index < pixels.length; index += step) {
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const alpha = pixels[index + 3];

    if (alpha > 12) {
      visible += 1;
      if (red < 245 || green < 245 || blue < 245) {
        nonWhite += 1;
      }
    }
  }

  return visible < 20 || nonWhite / Math.max(visible, 1) < 0.025;
}

async function assertLive2dFrameVisible(app) {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  try {
    app.renderer.render(app.stage);
    if (!app.renderer.extract || !app.renderer.extract.pixels) {
      return;
    }

    const pixels = app.renderer.extract.pixels(app.stage);

    if (looksLikeBlankLive2dFrame(pixels)) {
      throw new Error("Live2D 渲染结果为空白，已自动回退到静态角色图。");
    }
  } catch (error) {
    if (/空白/.test(error.message || "")) {
      throw error;
    }
  }
}

async function showLive2dCharacter(character) {
  const token = Symbol(character.id);
  destroyLive2dRenderer();
  destroyRig2dRenderer();
  state.live2d.token = token;
  elements.petStage.classList.add("live2d-mode");
  elements.petSprite.onload = null;
  elements.petSprite.classList.add("hidden");
  elements.petSprite.src = character.iconUrl;

  const live2dCanvas = recreateLive2dCanvas();

  if (!live2dCanvas) {
    showStaticCharacterSprite(character);
    return;
  }

  live2dCanvas.classList.remove("hidden");
  setLive2dStatus("正在加载 Live2D...");
  let live2dApp = null;

  try {
    await ensureLive2dLibraries(character);

    if (state.live2d.token !== token) {
      return;
    }

    const modelSource = await createLive2dModelSource(character);
    const app = new window.PIXI.Application({
      view: live2dCanvas,
      transparent: true,
      backgroundAlpha: 0,
      backgroundColor: 0x000000,
      antialias: true,
      autoDensity: true,
      clearBeforeRender: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
      resolution: window.devicePixelRatio || 1,
      width: elements.petStage.clientWidth || 300,
      height: elements.petStage.clientHeight || 398
    });
    live2dApp = app;
    const model = await window.PIXI.live2d.Live2DModel.from(modelSource, {
      autoInteract: false
    });

    if (state.live2d.token !== token) {
      app.destroy(false, {
        children: true,
        texture: false,
        baseTexture: false
      });
      return;
    }

    app.stage.addChild(model);
    positionLive2dModel(app, model, character.live2d);
    await assertLive2dFrameVisible(app);

    if (state.live2d.token !== token) {
      app.destroy(false, {
        children: true,
        texture: false,
        baseTexture: false
      });
      return;
    }

    state.live2d = {
      app,
      model,
      token,
      idleTimer: null
    };
    model.internalModel?.on?.("beforeModelUpdate", () => {
      if (state.live2d.model !== model || !isLively()) return;
      const level = speechLevel();
      if (level !== null) model.internalModel.coreModel?.setParameterValueById?.("ParamMouthOpenY", level);
    });
    live2dApp = null;
    setLive2dStatus("");
    setMood("happy");
    scheduleLive2dIdleMotion(token, 1800);
    window.setTimeout(() => setMood("idle"), 1100);
  } catch (error) {
    if (state.live2d.token !== token) {
      return;
    }

    showStaticCharacterSprite(character);
    if (live2dApp) {
      live2dApp.destroy(false, {
        children: true,
        texture: false,
        baseTexture: false
      });
    }
    rememberLive2dFallback(character, error);
    setLive2dStatus("");
  }
}

function applyCharacter(character) {
  state.activeCharacter = character || state.characters[0] || null;

  if (!state.activeCharacter) {
    return;
  }

  if (isLive2dCharacter(state.activeCharacter)) {
    showLive2dCharacter(state.activeCharacter);
  } else if (isRig2dCharacter(state.activeCharacter)) {
    showRig2dCharacter(state.activeCharacter);
  } else {
    showStaticCharacterSprite(state.activeCharacter);
    window.setTimeout(() => setMood("idle"), 1100);
  }
}

async function selectCharacter(characterId) {
  state.settings = await desktopPetApi.saveSettings({
    ...state.settings,
    characterId
  });
  applyCharacter(state.characters.find((character) => character.id === characterId));
  fillSettingsForm();
  renderCharacters();
  showBubble(pickIdleLine());
}

function pickReloadCharacter(options) {
  const currentId = state.settings.characterId;
  const currentIndex = state.characters.findIndex((character) => character.id === currentId);

  if (options && options.cycle && state.characters.length > 1) {
    const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % state.characters.length : 0;
    return state.characters[nextIndex];
  }

  return state.characters.find((character) => character.id === currentId) || state.characters[0];
}

async function reloadCharacters(options = {}) {
  state.characters = await desktopPetApi.listCharacters();
  const selected = pickReloadCharacter(options);

  if (selected && selected.id !== state.settings.characterId) {
    state.settings = await desktopPetApi.saveSettings({
      ...state.settings,
      characterId: selected.id
    });
  }

  applyCharacter(selected);
  fillSettingsForm();
  renderCharacters();

  if (options.showFeedback) {
    showBubble(
      selected
        ? `已切换到：${selected.displayName || selected.id}`
        : "角色资源已刷新，但没有找到可用角色。",
      5000,
      { force: true }
    );
  }
}

async function saveSettingsFromForm(event) {
  event.preventDefault();

  state.settings = await desktopPetApi.saveSettings(getSettingsFromForm());
  fillSettingsForm();
  updateAgentUi();
  updateTtsUi();
  syncVoiceRecognition();
  refreshPlatformStatus({ showLoading: false }).catch(() => {});
  if (state.isPanelWindow && desktopPetApi.closePanelWindow) {
    desktopPetApi.closePanelWindow();
    return;
  }

  elements.chatPanel.classList.add("hidden");
  collapsePanelWorkspaceIfIdle();
  setMood("happy");
  showBubble("设置保存好了。", 5000, { force: true });
  window.setTimeout(() => setMood("idle"), 1000);
}

async function testConnectionFromForm() {
  if (state.busy) {
    return;
  }

  setBusyState(true);
  elements.testConnectionButton.disabled = true;
  const testAssistantMode = Boolean(state.assistantMode);
  const modeName = testAssistantMode ? "DeepSeek 智能体" : "DeepSeek 大模型";
  elements.connectionStatus.textContent = `正在测试${modeName}...`;
  setMood("thinking");
  showBubble("正在测试" + modeName + "...", 60000, {
    force: true,
    lock: true
  });

  try {
    const response = await desktopPetApi.testConnection(getSettingsFromForm(), {
      assistantMode: testAssistantMode
    });
    const content = response && response.content ? response.content : "没有收到测试结果。";

    if (response && response.ok) {
      elements.connectionStatus.textContent = `${modeName}测试成功：${content}`;
      showBubble(`${modeName}测试成功：${content}`, 90000, {
        force: true,
        lock: true
      });
      setMood("happy");
    } else {
      elements.connectionStatus.textContent = `${modeName}测试失败：${content}`;
      showBubble(`${modeName}测试失败：${content}`, 120000, {
        force: true,
        lock: true
      });
      setMood("thinking");
    }
  } catch (error) {
    const content = `测试中断或失败：${error.message || error}`;
    elements.connectionStatus.textContent = content;
    showBubble(content, 120000, { force: true, lock: true });
    setMood("thinking");
  } finally {
    window.setTimeout(() => setMood("idle"), 1400);
    elements.testConnectionButton.disabled = false;
    setBusyState(false);
  }
}

async function startOpenClawLoginFromForm() {
  if (!desktopPetApi.startOpenClawLogin) {
    return;
  }

  elements.connectionStatus.textContent = "正在启动 ClawBot 微信扫码流程...";
  if (elements.openClawLoginStatus) {
    elements.openClawLoginStatus.textContent = "正在准备扫码登录...";
  }
  if (elements.openClawLoginOutput) {
    state.platformLoginLog = "";
    elements.openClawLoginOutput.textContent = "";
    elements.openClawLoginOutput.classList.remove("qr-fit");
    elements.openClawLoginOutput.style.fontSize = "";
  }
  showBubble("我把微信扫码登录放到设置页里了，二维码或提示会显示在平台页。", 8000, { force: true });

  try {
    state.settings = await desktopPetApi.saveSettings(getSettingsFromForm());
    const response = await desktopPetApi.startOpenClawLogin(state.settings);
    const content = response && response.content ? response.content : "已尝试启动 ClawBot 安装/扫码连接。";
    elements.connectionStatus.textContent = content;
    showBubble(content, response && response.ok ? 12000 : 30000, { force: true, lock: !(response && response.ok) });
    window.setTimeout(() => refreshPlatformStatus({ showLoading: false }).catch(() => {}), 2500);
  } catch (error) {
    const content = `启动 ClawBot 安装/扫码连接失败：${error.message || error}`;
    elements.connectionStatus.textContent = content;
    showBubble(content, 30000, { force: true, lock: true });
  }
}

async function restartOpenClawGatewayFromForm() {
  if (!desktopPetApi.restartOpenClawGateway) {
    return;
  }

  elements.connectionStatus.textContent = "正在后台启动 OpenClaw Gateway...";
  state.platformGatewayLog = "";
  showBubble("我在后台启动 OpenClaw 网关，不会再弹出 CMD 窗口。", 10000, { force: true });

  try {
    state.settings = await desktopPetApi.saveSettings(getSettingsFromForm());
    const response = await desktopPetApi.restartOpenClawGateway(state.settings);
    const content = response && response.content ? response.content : "已尝试启动 OpenClaw Gateway。";
    elements.connectionStatus.textContent = content;
    showBubble(content, response && response.ok ? 12000 : 30000, { force: true, lock: !(response && response.ok) });
    window.setTimeout(() => refreshPlatformStatus({ showLoading: false }).catch(() => {}), 4500);
  } catch (error) {
    const content = `重启 OpenClaw Gateway 失败：${error.message || error}`;
    elements.connectionStatus.textContent = content;
    showBubble(content, 30000, { force: true, lock: true });
  }
}

async function submitUserMessage(content, options = {}) {
  const messageContent = String(content || "").trim();

  if (!messageContent || state.busy) {
    return false;
  }

  setBusyState(true);
  if (!options.fromVoice && !options.fromMobile) {
    elements.messageInput.value = "";
  } else {
    window.setTimeout(() => {
      if (elements.messageInput.value === messageContent) {
        elements.messageInput.value = "";
      }
    }, 1500);
  }
  state.messages.push(createStoredMessage("user", messageContent));
  saveStoredMessages();
  renderHistory();
  setMood("thinking");

  const waitingText = state.assistantMode ? "正在用 DeepSeek 处理任务..." : "我想一下...";

  showBubble(waitingText, 60000, { force: true, lock: true });

  const waiting = createStoredMessage("assistant", waitingText);
  state.messages.push(waiting);
  saveStoredMessages();
  renderHistory();

  try {
    const response = await desktopPetApi.sendMessage(state.messages.filter((message) => message !== waiting), {
      assistantMode: state.assistantMode
    });

    waiting.content = response.content || "没有收到内容。";
    saveStoredMessages();
    renderHistory();
    showBubble(waiting.content, response.usedTools && response.usedTools.length > 0 ? 180000 : 90000, {
      force: true,
      lock: true
    });
    await speakText(waiting.content);
    setMood("happy");
  } catch (error) {
    waiting.content = `请求失败：${error.message || error}`;
    saveStoredMessages();
    renderHistory();
    showBubble(waiting.content, 90000, { force: true, lock: true });
    await speakText(waiting.content);
    setMood("thinking");
  } finally {
    window.setTimeout(() => setMood("idle"), 1200);
    setBusyState(false);

    if (!options.fromVoice) {
      elements.messageInput.focus();
    }
  }

  return true;
}

async function processMobileQueue() {
  if (state.busy || state.mobileQueue.length === 0) {
    return;
  }

  const payload = state.mobileQueue.shift();
  const source = payload.source || "微信";
  const sender = payload.from || "手机";
  const text = String(payload.text || "").trim();

  if (!text) {
    processMobileQueue();
    return;
  }

  showBubble(`收到${source}消息：${text}`, 8000, { force: true });
  const ok = await submitUserMessage(text, {
    fromMobile: true,
    mobilePayload: payload
  });

  if (!ok) {
    state.mobileQueue.unshift(payload);
  }

  if (state.mobileQueue.length > 0) {
    showBubble(`${sender}还有 ${state.mobileQueue.length} 条消息排队中。`, 5000, { force: true });
    window.setTimeout(processMobileQueue, ok ? 500 : 1800);
  }
}

function handleMobileMessage(payload) {
  const text = String(payload && payload.text ? payload.text : "").trim();

  if (!text) {
    return;
  }

  if (payload && payload.syncOnly) {
    const source = payload.source || "微信";
    const sender = payload.from || "手机";
    const role = payload.role === "assistant" ? "assistant" : "user";
    const prefix = role === "assistant" ? `[${source}] 小昕：` : `[${source}] ${sender}：`;

    state.messages.push(createStoredMessage(role, `${prefix}${text}`, payload.receivedAt || nowIso()));
    saveStoredMessages();
    renderHistory();
    showBubble(role === "assistant" ? `已同步微信回复：${text}` : `已同步微信消息：${text}`, 9000, {
      force: true
    });
    return;
  }

  state.mobileQueue.push({
    source: payload.source || "微信",
    from: payload.from || "手机",
    text,
    receivedAt: payload.receivedAt || new Date().toISOString()
  });
  showBubble(`手机消息已收到：${text}`, 7000, { force: true });
  processMobileQueue();
}

function handleMobileStatus(payload) {
  const previous = state.platformStatus || {};
  renderPlatformStatus({
    ...previous,
    mobileBridge: {
      ...(previous.mobileBridge || {}),
      ...(payload || {})
    },
    content:
      payload && payload.lastEvent
        ? `本地微信桥接：${payload.lastEvent}`
        : previous.content || "本地微信桥接状态已更新。"
  });
}

function handlePlatformLoginOutput(payload) {
  if (!payload || (!elements.openClawLoginOutput && !elements.openClawLoginStatus)) {
    return;
  }

  const statusText = {
    starting: "正在准备扫码登录...",
    running: "扫码登录进行中，请查看下方二维码或提示。",
    done: "扫码登录流程已结束。若手机端显示已连接，请启动/重启后台网关。",
    error: "扫码登录遇到问题，请查看下方输出。"
  }[payload.status] || "等待扫码登录输出。";

  if (elements.openClawLoginStatus) {
    elements.openClawLoginStatus.textContent = payload.content && payload.status !== "running"
      ? payload.content
      : statusText;
  }

  if (!elements.openClawLoginOutput) {
    return;
  }

  if (payload.type === "reset") {
    state.platformLoginLog = "";
    elements.openClawLoginOutput.textContent = "";
    elements.openClawLoginOutput.classList.remove("qr-fit", "qr-image");
    elements.openClawLoginOutput.style.fontSize = "";
  }

  if (payload.type === "qr" && (payload.qrDataUrl || payload.qrUrl)) {
    renderPlatformQrImage(payload);
    if (elements.openClawLoginStatus) {
      elements.openClawLoginStatus.textContent = "二维码已生成，请用手机微信扫码；扫码成功后桌宠会自动重启网关。";
    }
    return;
  }

  if (payload.content) {
    const prefix = payload.source === "stderr" ? "[stderr] " : "";
    state.platformLoginLog = `${state.platformLoginLog}${prefix}${payload.content}`.slice(-24000);
    const qrBlock = extractTerminalQrBlock(state.platformLoginLog);

    if (qrBlock) {
      elements.openClawLoginOutput.textContent = qrBlock;
      elements.openClawLoginOutput.classList.add("qr-fit");
      elements.openClawLoginOutput.classList.remove("qr-image");
      if (elements.openClawLoginStatus) {
        elements.openClawLoginStatus.textContent = "二维码已生成，请用手机微信扫码；若已扫码但未连上，再点“启动/重启网关”。";
      }
      window.requestAnimationFrame(() => fitTerminalQrOutput(elements.openClawLoginOutput, qrBlock));
    } else {
      const hint = extractLoginHint(state.platformLoginLog);
      elements.openClawLoginOutput.textContent = hint
        ? `${hint}\n\n--- 原始输出 ---\n${state.platformLoginLog}`
        : state.platformLoginLog || "等待 ClawBot / OpenClaw 输出...";
      elements.openClawLoginOutput.classList.remove("qr-fit", "qr-image");
      elements.openClawLoginOutput.style.fontSize = "";
      elements.openClawLoginOutput.scrollTop = elements.openClawLoginOutput.scrollHeight;
    }
  }
}

function handlePlatformGatewayOutput(payload) {
  if (!payload) {
    return;
  }

  if (payload.type === "reset") {
    state.platformGatewayLog = "";
  }

  if (payload.content) {
    state.platformGatewayLog = `${state.platformGatewayLog}${state.platformGatewayLog ? "\n" : ""}${payload.content}`.slice(-16000);
  }

  const previous = state.platformStatus || {};
  const previousOpenClaw = previous.openClaw || {};
  const runtime = {
    ...(previousOpenClaw.gatewayRuntime || {}),
    ...(payload.runtime || {}),
    output: payload.runtime && payload.runtime.output ? payload.runtime.output : state.platformGatewayLog
  };

  if (payload.status === "running" || payload.status === "starting") {
    runtime.running = true;
  } else if (payload.status === "done" || payload.status === "error") {
    runtime.running = false;
  }

  state.platformStatus = {
    ...previous,
    openClaw: {
      ...previousOpenClaw,
      gatewayRuntime: runtime
    },
    content: payload.content || previous.content || "OpenClaw Gateway 后台状态已更新。"
  };
  renderPlatformStatus(state.platformStatus);

  if (elements.connectionStatus && payload.content) {
    elements.connectionStatus.textContent = payload.content;
  }
}

async function sendChat(event) {
  event.preventDefault();
  await submitUserMessage(elements.messageInput.value);
  return;

  const content = elements.messageInput.value.trim();

  if (!content || state.busy) {
    return;
  }

  state.busy = true;
  elements.sendButton.disabled = true;
  elements.messageInput.value = "";
  state.messages.push({ role: "user", content });
  renderHistory();
  setMood("thinking");
  const waitingText = state.assistantMode ? "正在用 DeepSeek 处理任务..." : "我想一下...";

  showBubble(waitingText, 60000, { force: true, lock: true });

  const waiting = {
    role: "assistant",
    content: waitingText
  };
  state.messages.push(waiting);
  renderHistory();

  const response = await desktopPetApi.sendMessage(state.messages.filter((message) => message !== waiting), {
    assistantMode: state.assistantMode
  });
  waiting.content = response.content || "没有收到内容。";
  renderHistory();
  showBubble(waiting.content, response.usedTools && response.usedTools.length > 0 ? 180000 : 90000, {
    force: true,
    lock: true
  });
  setMood("happy");

  window.setTimeout(() => setMood("idle"), 1200);
  state.busy = false;
  elements.sendButton.disabled = false;
  elements.messageInput.focus();
}

function isLively() {
  return !state.isPanelWindow && state.settings?.app?.lively !== false &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let speechMeter = null;
let audioContext = null;
function monitorSpeech(audio) {
  if (!isLively() || !window.AudioContext) return () => {};
  try {
    audioContext ??= new AudioContext();
    if (audioContext.state !== "running") {
      audioContext.resume().catch(() => {});
      return () => {};
    }
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 512;
    const source = audioContext.createMediaElementSource(audio);
    source.connect(audioContext.destination);
    source.connect(analyser);
    speechMeter = { analyser, data: new Uint8Array(analyser.fftSize), audio, value: 0 };
    elements.petStage.classList.add("speaking");
    return () => {
      source.disconnect();
      if (speechMeter?.audio === audio) {
        speechMeter = null;
        elements.petStage.classList.remove("speaking");
      }
    };
  } catch {
    return () => {};
  }
}

function speechLevel() {
  if (!speechMeter) {
    if (!window.speechSynthesis?.speaking && (!state.activeAudio || state.activeAudio.paused)) return null;
    return 0.3 + 0.25 * Math.sin(performance.now() / 48);
  }
  const { analyser, data } = speechMeter;
  analyser.getByteTimeDomainData(data);
  let power = 0;
  for (const sample of data) power += (sample - 128) ** 2;
  const level = Math.min(1, Math.sqrt(power / data.length) / 26);
  speechMeter.value += (level - speechMeter.value) * 0.48;
  return speechMeter.value;
}

let gazeTimer;
function resetGaze() {
  state.live2d.model?.internalModel?.focusController?.focus(0, 0);
  elements.petStage.style.rotate = "";
}
function followPointer(event) {
  if (!isLively() || event.buttons) return;
  const rect = elements.petStage.getBoundingClientRect();
  const x = Math.max(-1, Math.min(1, (event.clientX - rect.left) / rect.width * 2 - 1));
  const y = Math.max(-1, Math.min(1, 0.45 - (event.clientY - rect.top) / rect.height * 1.7));
  if (state.live2d.model) state.live2d.model.internalModel?.focusController?.focus(x * 0.52, y * 0.36);
  else elements.petStage.style.rotate = (x * 2.3) + "deg";
  clearTimeout(gazeTimer);
  gazeTimer = setTimeout(resetGaze, 1800);
}

function bindEvents() {
  if (!state.isPanelWindow) {
    document.addEventListener("pointermove", followPointer, { passive: true });
    window.addEventListener("blur", resetGaze);
  }
  const displayState = text => { elements.weixinState.textContent = text; };
  desktopPetApi.onWeixinStatus?.(displayState);
  desktopPetApi.weixinStatus?.().then(displayState).catch(() => {});
  elements.weixinOnlineInput.addEventListener("change", async () => {
    const toggle = elements.weixinOnlineInput;
    toggle.disabled = true;
    try {
      const next = getSettingsFromForm();
      next.mobileBridge.weixinOnline = toggle.checked;
      state.settings = await desktopPetApi.saveSettings(next);
      displayState(await desktopPetApi.weixinStatus());
    } catch (error) {
      toggle.checked = !toggle.checked;
      displayState(error.message);
    } finally {
      toggle.disabled = false;
    }
  });
  elements.checkUpdatesButton.addEventListener("click", async () => {
    elements.checkUpdatesButton.disabled = true;
    elements.updateStatus.textContent = "正在检查 GitHub 稳定版…";
    try {
      elements.updateStatus.textContent = await desktopPetApi.checkUpdates();
    } catch (error) {
      elements.updateStatus.textContent = error.message;
    } finally {
      elements.checkUpdatesButton.disabled = false;
    }
  });
  let dragState = null;
  let panelDragState = null;
  let mousePassthrough = false;

  function isPointInsideElement(event, element) {
    const rect = element.getBoundingClientRect();

    return (
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    );
  }

  function startWindowDrag(event) {
    if (event.button !== 0) {
      return;
    }

    if (event.currentTarget === elements.panelHeader && event.target.closest("button")) {
      return;
    }

    dragState = {
      pointerId: event.pointerId,
      lastX: event.screenX,
      lastY: event.screenY,
      moved: false
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveWindowDrag(event) {
    if (!dragState || dragState.pointerId !== event.pointerId) {
      return;
    }

    const dx = event.screenX - dragState.lastX;
    const dy = event.screenY - dragState.lastY;

    if (Math.abs(dx) + Math.abs(dy) < 1) {
      return;
    }

    dragState.lastX = event.screenX;
    dragState.lastY = event.screenY;
    dragState.moved = true;
    desktopPetApi.moveWindowBy({ dx, dy });
  }

  function endWindowDrag(event, onClick) {
    if (!dragState || dragState.pointerId !== event.pointerId) {
      return;
    }

    const wasMoved = dragState.moved;
    dragState = null;
    event.currentTarget.releasePointerCapture(event.pointerId);

    if (wasMoved) {
      event.preventDefault();
      return;
    }

    if (onClick) {
      onClick();
    }
  }

  function startPanelDrag(event) {
    if (state.isPanelWindow) {
      return;
    }

    if (event.button !== 0 || event.target.closest("button")) {
      return;
    }

    const appRect = document.getElementById("app").getBoundingClientRect();
    const panelRect = elements.chatPanel.getBoundingClientRect();

    elements.chatPanel.style.left = `${panelRect.left - appRect.left}px`;
    elements.chatPanel.style.top = `${panelRect.top - appRect.top}px`;
    elements.chatPanel.style.right = "auto";
    elements.chatPanel.style.bottom = "auto";

    panelDragState = {
      pointerId: event.pointerId,
      lastX: event.clientX,
      lastY: event.clientY
    };
    elements.panelHeader.setPointerCapture(event.pointerId);
  }

  function movePanelDrag(event) {
    if (!panelDragState || panelDragState.pointerId !== event.pointerId) {
      return;
    }

    const appRect = document.getElementById("app").getBoundingClientRect();
    const panelRect = elements.chatPanel.getBoundingClientRect();
    const dx = event.clientX - panelDragState.lastX;
    const dy = event.clientY - panelDragState.lastY;
    const maxLeft = Math.max(0, appRect.width - panelRect.width);
    const maxTop = Math.max(0, appRect.height - panelRect.height);
    const nextLeft = Math.min(Math.max(0, panelRect.left - appRect.left + dx), maxLeft);
    const nextTop = Math.min(Math.max(0, panelRect.top - appRect.top + dy), maxTop);

    elements.chatPanel.style.left = `${Math.round(nextLeft)}px`;
    elements.chatPanel.style.top = `${Math.round(nextTop)}px`;
    panelDragState.lastX = event.clientX;
    panelDragState.lastY = event.clientY;
  }

  function endPanelDrag(event) {
    if (!panelDragState || panelDragState.pointerId !== event.pointerId) {
      return;
    }

    panelDragState = null;
    elements.panelHeader.releasePointerCapture(event.pointerId);
  }

  function setMousePassthrough(ignore) {
    if (mousePassthrough === ignore || !desktopPetApi.setMousePassthrough) {
      return;
    }

    mousePassthrough = ignore;
    desktopPetApi.setMousePassthrough(ignore);
  }

  function updateMousePassthrough(event) {
    if (dragState || panelDragState) {
      setMousePassthrough(false);
      return;
    }

    const target = document.elementFromPoint(event.clientX, event.clientY);
    const interactive = target && target.closest(
      [
        ".pet-stage",
        ".bubble:not(.hidden)",
        ".chat-panel:not(.hidden)",
        ".history-panel:not(.hidden)",
        ".chat-dock",
        ".settings-fab",
        ".chat-fab",
        ".history-fab",
        "button",
        "input",
        "textarea",
        "select",
        "a",
        "[role='button']"
      ].join(",")
    );

    setMousePassthrough(!interactive);
  }

  elements.petStage.addEventListener("pointerdown", startWindowDrag);
  elements.petStage.addEventListener("pointermove", moveWindowDrag);
  elements.petStage.addEventListener("pointerup", (event) =>
    endWindowDrag(event, () => {
      playLive2dMotionGroup("TapBody");
      openChatPanel();
      setMood("happy");
      window.setTimeout(() => setMood("idle"), 1000);
    })
  );

  elements.panelHeader.addEventListener("pointerdown", startPanelDrag);
  elements.panelHeader.addEventListener("pointermove", movePanelDrag);
  elements.panelHeader.addEventListener("pointerup", endPanelDrag);
  if (!state.isPanelWindow) {
    document.addEventListener("pointermove", updateMousePassthrough, true);
    document.addEventListener("pointerdown", updateMousePassthrough, true);
    window.addEventListener("blur", () => setMousePassthrough(false));
  }

  elements.petStage.addEventListener("dblclick", openChatPanel);
  elements.quickSettingsButton.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openSettingsPanel();
  });
  elements.quickSettingsButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  elements.quickChatButton.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openChatPanel();
  });
  elements.quickChatButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  elements.quickHistoryButton.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openHistoryPanel();
  });
  elements.quickHistoryButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (isPointInsideElement(event, elements.quickSettingsButton)) {
        event.preventDefault();
        event.stopPropagation();
        openSettingsPanel();
        return;
      }

      if (isPointInsideElement(event, elements.quickChatButton)) {
        event.preventDefault();
        event.stopPropagation();
        openChatPanel();
        return;
      }

      if (isPointInsideElement(event, elements.quickHistoryButton)) {
        event.preventDefault();
        event.stopPropagation();
        openHistoryPanel();
      }
    },
    true
  );
  elements.closePanelButton.addEventListener("click", () => {
    if (state.isPanelWindow && desktopPetApi.closePanelWindow) {
      desktopPetApi.closePanelWindow();
      return;
    }

    elements.chatPanel.classList.add("hidden");
    collapsePanelWorkspaceIfIdle();
    refineMemoryOnLeave();
    showBubble(pickIdleLine());
  });
  elements.closeHistoryButton.addEventListener("click", closeHistoryPanel);
  elements.historyDeleteDayButton.addEventListener("click", deleteSelectedHistoryDay);
  elements.settingsTab.addEventListener("click", () => setPanelView("settings"));
  elements.roleTab.addEventListener("click", () => setPanelView("role"));
  elements.voiceTab.addEventListener("click", () => setPanelView("voice"));
  elements.platformTab.addEventListener("click", () => setPanelView("platform"));
  elements.skillsTab.addEventListener("click", () => setPanelView("skills"));
  elements.agentEngineSelect.addEventListener("change", updateAgentUi);
  if (elements.searchResultLimitEnabledInput) {
    elements.searchResultLimitEnabledInput.addEventListener("change", updateSearchLimitUi);
  }
  elements.assistantModeButton.addEventListener("click", async () => {
    state.assistantMode = !state.assistantMode;
    updateAssistantModeButton();
    try {
      const nextSettings = getSettingsFromForm();
      nextSettings.app = {
        ...(nextSettings.app || {}),
        assistantMode: state.assistantMode
      };
      state.settings = await desktopPetApi.saveSettings(nextSettings);
      syncAssistantModeFromSettings();
      updateAssistantModeButton();
    } catch (error) {
      showBubble(`智能体模式保存失败：${error.message || error}`, 9000, { force: true, lock: true });
    }
    showBubble(
      state.assistantMode ? "已切到 DeepSeek 智能体。" : "已切到 DeepSeek 对话。",
      5000,
      {
        force: true
      }
    );
    window.setTimeout(() => elements.messageInput.focus(), 0);
  });
  elements.voiceButton.addEventListener("click", toggleVoiceListening);
  elements.voiceEnabledInput.addEventListener("change", () => {
    elements.voiceEnabledInput.checked = false;
    setVoiceStatus("ASR 语音输入暂不启用。");
  });
  elements.wakeWordInput.addEventListener("input", updateVoiceButton);
  elements.speakRepliesInput.addEventListener("change", () => {
    const nextSettings = getSettingsFromForm();
    state.settings = {
      ...state.settings,
      voice: nextSettings.voice
    };
    updateVoiceButton();
  });
  elements.voiceLanguageSelect.addEventListener("change", () => {
    setVoiceStatus("ASR 语音输入暂不启用。");
  });
  elements.ttsProviderSelect.addEventListener("change", updateTtsUi);
  elements.ttsRuntimeSelect.addEventListener("change", updateTtsUi);
  if (elements.platformProviderSelect) {
    elements.platformProviderSelect.addEventListener("change", updatePlatformBridgeUi);
  }
  elements.mobileBridgePortInput.addEventListener("input", updatePlatformBridgeUi);
  elements.mobileBridgeTokenInput.addEventListener("input", updatePlatformBridgeUi);
  elements.chatForm.addEventListener("submit", sendChat);
  elements.messageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      elements.chatForm.requestSubmit();
    }
  });
  elements.stopButton.addEventListener("click", stopCurrentTask);
  elements.settingsForm.addEventListener("submit", saveSettingsFromForm);
  elements.testConnectionButton.addEventListener("click", testConnectionFromForm);
  if (elements.openClawLoginButton) {
    elements.openClawLoginButton.addEventListener("click", startOpenClawLoginFromForm);
  }
  if (elements.openClawGatewayRestartButton) {
    elements.openClawGatewayRestartButton.addEventListener("click", restartOpenClawGatewayFromForm);
  }
  if (elements.platformRefreshStatusButton) {
    elements.platformRefreshStatusButton.addEventListener("click", () =>
      refreshPlatformStatus({ showBubble: true }).catch(() => {})
    );
  }
  if (elements.platformLoopbackTestButton) {
    elements.platformLoopbackTestButton.addEventListener("click", testMobileBridgeFromForm);
  }
  if (elements.knowledgeGraphButton) {
    elements.knowledgeGraphButton.addEventListener("click", openKnowledgeGraphFromSkills);
  }
  if (elements.followTranslateButton) {
    elements.followTranslateButton.addEventListener("click", followTranslateFromSkills);
  }
  if (elements.followSearchButton) {
    elements.followSearchButton.addEventListener("click", followSearchFromSkills);
  }
  if (elements.scheduleReminderButton) {
    elements.scheduleReminderButton.addEventListener("click", createScheduleReminderFromSkills);
  }
  if (elements.consumptionStoreButton) {
    elements.consumptionStoreButton.addEventListener("click", storeConsumptionInfoFromSkills);
  }
  if (elements.reviewStoreButton) {
    elements.reviewStoreButton.addEventListener("click", storeReviewQuestionFromSkills);
  }
  if (elements.cleanupWorkspaceButton) {
    elements.cleanupWorkspaceButton.addEventListener("click", cleanupWorkspaceCacheFromSkills);
  }
  elements.reloadCharactersButton.addEventListener("click", () => reloadCharacters({ cycle: true, showFeedback: true }));
  elements.resetWindowButton.addEventListener("click", async () => {
    state.settings = await desktopPetApi.resetWindow();
    showBubble("我回到右下角啦。");
  });

  if (!state.isPanelWindow) {
    document.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      desktopPetApi.openContextMenu();
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key !== conversationStorageKey) {
      return;
    }

    state.messages = loadStoredMessages();
    renderHistory();
  });

  if (!state.isPanelWindow) {
    setMousePassthrough(true);
  }

  desktopPetApi.onToggleChat(() => toggleChat());
  desktopPetApi.onReloadCharacters((options) => reloadCharacters({ ...options, showFeedback: true }));
  desktopPetApi.onVoiceTranscript((text) => handleVoiceTranscript(text));
  desktopPetApi.onVoiceStatus((text) => handleSystemVoiceStatus(text));
  desktopPetApi.onVoiceError((text) => handleSystemVoiceError(text));
  if (desktopPetApi.onMobileStatus) {
    desktopPetApi.onMobileStatus((payload) => handleMobileStatus(payload));
  }
  if (desktopPetApi.onMobileMessage) {
    desktopPetApi.onMobileMessage((payload) => handleMobileMessage(payload));
  }
  if (desktopPetApi.onPlatformLoginOutput) {
    desktopPetApi.onPlatformLoginOutput((payload) => handlePlatformLoginOutput(payload));
  }
  if (desktopPetApi.onPlatformGatewayOutput) {
    desktopPetApi.onPlatformGatewayOutput((payload) => handlePlatformGatewayOutput(payload));
  }
  if (desktopPetApi.onTranslationResult) {
    desktopPetApi.onTranslationResult((payload) => handleTranslationResult(payload));
  }
  if (desktopPetApi.onFollowSearchResult) {
    desktopPetApi.onFollowSearchResult((payload) => handleFollowSearchResult(payload));
  }
  if (desktopPetApi.onReminderResult) {
    desktopPetApi.onReminderResult((payload) => handleReminderResult(payload));
  }
  if (desktopPetApi.onPanelSetView) {
    desktopPetApi.onPanelSetView((view) => {
      if (state.isPanelWindow) {
        elements.chatPanel.classList.remove("hidden");
        setPanelView(view || "settings");
      }
    });
  }
  if (desktopPetApi.onSettingsChanged) {
    desktopPetApi.onSettingsChanged((settings) => {
      if (!settings) {
        return;
      }

      const previousCharacterId = state.settings && state.settings.characterId;
      state.settings = settings;
      syncAssistantModeFromSettings(settings);
      if (previousCharacterId !== settings.characterId) {
        const character = state.characters.find((item) => item.id === settings.characterId);
        if (character) {
          applyCharacter(character);
        }
      }
      fillSettingsForm();
      updateAssistantModeButton();
    });
  }
}

async function boot() {
  assertRequiredElements();

  if (state.isPanelWindow) {
    document.body.classList.add("panel-window");
  }

  bindEvents();
  state.messages = loadStoredMessages();
  state.settings = await desktopPetApi.getSettings();
  syncAssistantModeFromSettings();
  await reloadCharacters();
  fillSettingsForm();
  updateAssistantModeButton();

  if (state.isPanelWindow) {
    if (state.initialPanelView === "history") {
      elements.chatPanel.classList.add("hidden");
      renderHistory();
      elements.historyPanel.classList.remove("hidden");
      return;
    }

    elements.chatPanel.classList.remove("hidden");
    elements.historyPanel.classList.add("hidden");
    elements.bubble.classList.add("hidden");
    setPanelView(state.initialPanelView);
    window.setTimeout(() => elements.baseUrlInput.focus(), 0);
    return;
  }

  syncVoiceRecognition();
  showBubble(pickIdleLine());

  window.setInterval(() => {
    if (isLively() && !state.activeAudio && elements.chatPanel.classList.contains("hidden") &&
        !elements.messageInput.value && document.activeElement !== elements.messageInput && Date.now() >= (showBubble.lockedUntil || 0)) {
      showBubble(pickIdleLine(), 3600);
    }
  }, 300000);
}

boot().catch((error) => {
  console.error("boot failed", error);
  const bubble = elements.bubble || document.getElementById("bubble");
  const bubbleText = elements.bubbleText || document.getElementById("bubbleText");

  if (bubbleText) {
    bubbleText.textContent = `初始化失败：${error.message || error}`;
  }

  if (bubble) {
    bubble.classList.remove("hidden");
  } else {
    document.body.insertAdjacentHTML(
      "afterbegin",
      `<pre style="margin:12px;padding:12px;border-radius:8px;background:#fff4e9;color:#3a2c22;white-space:pre-wrap;">初始化失败：${escapeHtml(error.message || error)}</pre>`
    );
  }
});


