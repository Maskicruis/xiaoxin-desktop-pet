const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { app } = require("electron");
const { deepSeekSettings } = require("./llm/deepseek");

const defaultSystemPrompt =
  "你是一个温柔、活泼、稍微有点俏皮的二次元桌宠，名字叫小昕。你会陪用户工作、聊天、整理想法。回答要简短自然，优先使用中文。";

const legacySystemPrompts = new Set([
  "你是一个温柔、活泼、稍微有点俏皮的二次元桌宠，也是用户的桌面小助理。你会陪用户工作、聊天、整理想法、查找资料并给出可执行建议。回答要自然、简洁、优先使用中文。",
  "你是一个温柔、活泼、稍微有点俏皮的二次元桌宠。你会陪用户工作、聊天、整理想法。回答要简短自然，优先使用中文。"
]);

function looksCorruptText(value) {
  const text = String(value || "").trim();

  if (!text) {
    return true;
  }

  const questionMarks = (text.match(/\?/g) || []).length;
  const mojibakeMarkers = [
    "浣犳槸",
    "寰俊",
    "闀挎湡",
    "鐭ヨ瘑",
    "妗岄潰",
    "璇�",
    "鏄",
    "涓�",
    "鎴�",
    "绋�",
    "瑙�",
    "�"
  ];
  const markerHits = mojibakeMarkers.filter((marker) => marker && text.includes(marker)).length;
  return (
    text.includes("\uFFFD") ||
    markerHits >= 1 ||
    (questionMarks >= 2 && questionMarks / Math.max(text.length, 1) > 0.45)
  );
}

const defaultSettings = {
  characterId: "lake-girl",
  windowBounds: null,
  llm: {
    ...deepSeekSettings(),
    systemPrompt: defaultSystemPrompt
  },
  app: {
    autoLaunch: false,
    assistantMode: false,
    checkUpdates: true,
    lively: true,
  },
  agent: {
    settingsVersion: 5,
    webSearchEnabled: true,
    engine: "deepseek",
    autoSearch: true,
    searchResultLimitEnabled: true,
    searchResultLimit: 25,
    reactMaxRounds: 100
  },
  mobileBridge: {
    enabled: false,
    weixinOnline: true,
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
    ttsServerScriptPath: "",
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

function normalizeLlmSettings(llm) {
  const nextLlm = deepSeekSettings(llm);
  const systemPrompt = String(nextLlm.systemPrompt || "").trim();

  if (!systemPrompt || looksCorruptText(systemPrompt) || legacySystemPrompts.has(systemPrompt)) {
    nextLlm.systemPrompt = defaultSystemPrompt;
  }

  return nextLlm;
}

function normalizeVoiceSettings(voice, sourceVoice) {
  const nextVoice = { ...voice };
  const sourceVersion = Number(sourceVoice && sourceVoice.settingsVersion ? sourceVoice.settingsVersion : 0);

  if (sourceVersion < 5 || nextVoice.ttsProvider === "qwen3-local") {
    nextVoice.ttsProvider = "gpt-sovits";
    nextVoice.ttsRuntime = "server";
    nextVoice.ttsAutoStartServer = false;
    nextVoice.ttsServerPort = 9880;
    nextVoice.ttsApiUrl = nextVoice.ttsApiUrl || "http://127.0.0.1:9880";
    nextVoice.ttsTimeoutSeconds = Math.max(Number(nextVoice.ttsTimeoutSeconds || 0), 300);
    nextVoice.enabled = false;
  }

  if (sourceVersion < 6) {
    nextVoice.ttsProvider = "edge-tts";
    nextVoice.ttsEdgeVoice = nextVoice.ttsEdgeVoice || "zh-CN-XiaoxiaoNeural";
    nextVoice.ttsEdgeRate = nextVoice.ttsEdgeRate || "+0%";
    nextVoice.ttsEdgePitch = nextVoice.ttsEdgePitch || "+0Hz";
    nextVoice.ttsEdgeVolume = nextVoice.ttsEdgeVolume || "+0%";
  }

  nextVoice.ttsApiUrl = nextVoice.ttsApiUrl || `http://${nextVoice.ttsServerHost || "127.0.0.1"}:${nextVoice.ttsServerPort || 9880}`;
  nextVoice.ttsTextLang = nextVoice.ttsTextLang || (nextVoice.language === "en-US" ? "en" : "zh");
  nextVoice.ttsPromptLang = nextVoice.ttsPromptLang || "zh";
  nextVoice.ttsEdgeVoice = nextVoice.ttsEdgeVoice || "zh-CN-XiaoxiaoNeural";
  nextVoice.ttsEdgeRate = nextVoice.ttsEdgeRate || "+0%";
  nextVoice.ttsEdgePitch = nextVoice.ttsEdgePitch || "+0Hz";
  nextVoice.ttsEdgeVolume = nextVoice.ttsEdgeVolume || "+0%";
  nextVoice.ttsTextSplitMethod = nextVoice.ttsTextSplitMethod || "cut5";
  nextVoice.ttsStreamingMode = Number.isFinite(Number(nextVoice.ttsStreamingMode))
    ? Number(nextVoice.ttsStreamingMode)
    : 0;
  nextVoice.ttsSpeedFactor = Number(nextVoice.ttsSpeedFactor || 1);
  nextVoice.ttsBatchSize = Math.min(Math.max(Number(nextVoice.ttsBatchSize || 1), 1), 8);
  nextVoice.ttsGptWeightsPath = nextVoice.ttsGptWeightsPath || "";
  nextVoice.ttsSovitsWeightsPath = nextVoice.ttsSovitsWeightsPath || "";
  nextVoice.ttsServerHost = nextVoice.ttsServerHost || "127.0.0.1";
  nextVoice.ttsServerPort = Math.min(Math.max(Number(nextVoice.ttsServerPort || 9880), 1024), 65535);
  nextVoice.ttsRuntime = "server";
  nextVoice.settingsVersion = 6;
  return nextVoice;
}

function normalizeMobileBridgeSettings(mobileBridge) {
  const nextBridge = {
    ...defaultSettings.mobileBridge,
    ...(mobileBridge || {})
  };

  nextBridge.enabled = Boolean(nextBridge.enabled);
  nextBridge.weixinOnline = nextBridge.weixinOnline !== false;
  nextBridge.provider = ["openclaw-weixin", "http-bridge"].includes(nextBridge.provider)
    ? nextBridge.provider
    : "openclaw-weixin";
  nextBridge.host = String(nextBridge.host || "0.0.0.0").trim() || "0.0.0.0";
  nextBridge.port = Math.min(Math.max(Number(nextBridge.port || 17888), 1024), 65535);
  nextBridge.sourceLabel = looksCorruptText(nextBridge.sourceLabel) || /\?{2,}/.test(String(nextBridge.sourceLabel || ""))
    ? "ClawBot 微信"
    : String(nextBridge.sourceLabel || "ClawBot 微信").trim() || "ClawBot 微信";
  nextBridge.clawBotInstallCommand = String(nextBridge.clawBotInstallCommand || "npx").trim() || "npx";
  nextBridge.openClawCommand = String(nextBridge.openClawCommand || "openclaw").trim() || "openclaw";

  if (!String(nextBridge.token || "").trim()) {
    nextBridge.token = crypto.randomBytes(16).toString("hex");
  }

  return nextBridge;
}

function normalizeAppSettings(appSettings) {
  return {
    ...defaultSettings.app,
    ...(appSettings || {}),
    autoLaunch: Boolean(appSettings && appSettings.autoLaunch),
    assistantMode: Boolean(appSettings && appSettings.assistantMode)
  };
}

function normalizeAgentSettings(agent, sourceAgent) {
  const sourceVersion = Number(sourceAgent && sourceAgent.settingsVersion ? sourceAgent.settingsVersion : 0);
  const nextAgent = {
    ...defaultSettings.agent,
    ...(agent || {})
  };

  if (sourceVersion < 3) {
    nextAgent.searchResultLimitEnabled = defaultSettings.agent.searchResultLimitEnabled;
    nextAgent.reactMaxRounds = defaultSettings.agent.reactMaxRounds;
  }

  for (const key of Object.keys(nextAgent)) {
    if (!(key in defaultSettings.agent)) delete nextAgent[key];
  }
  nextAgent.engine = "deepseek";
  nextAgent.settingsVersion = 5;
  nextAgent.webSearchEnabled = nextAgent.webSearchEnabled !== false;
  nextAgent.autoSearch = nextAgent.autoSearch !== false;
  nextAgent.searchResultLimitEnabled = nextAgent.searchResultLimitEnabled !== false;

  const searchLimit = Number(nextAgent.searchResultLimit);
  nextAgent.searchResultLimit = Number.isFinite(searchLimit) && searchLimit > 0
    ? Math.round(searchLimit)
    : defaultSettings.agent.searchResultLimit;

  const reactRounds = Number(nextAgent.reactMaxRounds);
  nextAgent.reactMaxRounds = Number.isFinite(reactRounds) && reactRounds > 0
    ? Math.min(Math.round(reactRounds), 100)
    : defaultSettings.agent.reactMaxRounds;

  return nextAgent;
}

function getSettingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

function ensureSettingsDir() {
  fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
}

function mergeSettings(base, next) {
  const merged = {
    ...base,
    ...next,
    llm: {
      ...base.llm,
      ...(next && next.llm ? next.llm : {})
    },
    agent: normalizeAgentSettings(
      {
        ...base.agent,
        ...(next && next.agent ? next.agent : {})
      },
      next && next.agent ? next.agent : null
    ),
    app: normalizeAppSettings(next && next.app ? next.app : base.app),
    mobileBridge: normalizeMobileBridgeSettings(next && next.mobileBridge ? next.mobileBridge : base.mobileBridge),
    voice: normalizeVoiceSettings(
      {
        ...base.voice,
        ...(next && next.voice ? next.voice : {})
      },
      next && next.voice ? next.voice : null
    )
  };

  merged.llm = normalizeLlmSettings(merged.llm);

  if (merged.characterId === "live2d-shizuku") {
    merged.characterId = "casual-outfit-rig2d";
  }

  return merged;
}

function extractObjectBlock(raw, key) {
  const keyIndex = String(raw || "").indexOf(`"${key}"`);

  if (keyIndex < 0) {
    return "";
  }

  const start = raw.indexOf("{", keyIndex);

  if (start < 0) {
    return "";
  }

  let depth = 0;

  for (let index = start; index < raw.length; index += 1) {
    const character = raw[index];

    if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;

      if (depth === 0) {
        return raw.slice(start, index + 1);
      }
    }
  }

  return raw.slice(start);
}

function recoverStringField(source, key) {
  const match = String(source || "").match(new RegExp(`"${key}"\\s*:\\s*"([^"]*)"`, "m"));
  return match ? match[1] : "";
}

function recoverNumberField(source, key) {
  const match = String(source || "").match(new RegExp(`"${key}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`, "m"));
  return match ? Number(match[1]) : undefined;
}

function recoverBooleanField(source, key) {
  const match = String(source || "").match(new RegExp(`"${key}"\\s*:\\s*(true|false)`, "m"));
  return match ? match[1] === "true" : undefined;
}

function recoverSettingsFromCorruptJson(raw) {
  const llmBlock = extractObjectBlock(raw, "llm");
  const agentBlock = extractObjectBlock(raw, "agent");
  const bridgeBlock = extractObjectBlock(raw, "mobileBridge");
  const voiceBlock = extractObjectBlock(raw, "voice");
  const appBlock = extractObjectBlock(raw, "app");
  const recovered = {};
  const characterId = recoverStringField(raw, "characterId");

  if (characterId) {
    recovered.characterId = characterId;
  }

  if (llmBlock) {
    recovered.llm = {
      provider: recoverStringField(llmBlock, "provider") || defaultSettings.llm.provider,
      providerName: recoverStringField(llmBlock, "providerName") || defaultSettings.llm.providerName,
      baseUrl: recoverStringField(llmBlock, "baseUrl") || defaultSettings.llm.baseUrl,
      apiKey: recoverStringField(llmBlock, "apiKey"),
      model: recoverStringField(llmBlock, "model"),
      temperature: recoverNumberField(llmBlock, "temperature") ?? defaultSettings.llm.temperature,
      maxTokens: recoverNumberField(llmBlock, "maxTokens") ?? defaultSettings.llm.maxTokens,
      systemPrompt: defaultSystemPrompt
    };
  }

  if (agentBlock) {
    recovered.agent = {
      settingsVersion: recoverNumberField(agentBlock, "settingsVersion") ?? 0,
      engine: recoverStringField(agentBlock, "engine") || defaultSettings.agent.engine,
      webSearchEnabled: recoverBooleanField(agentBlock, "webSearchEnabled") ?? defaultSettings.agent.webSearchEnabled,
      autoSearch: recoverBooleanField(agentBlock, "autoSearch") ?? defaultSettings.agent.autoSearch,
      searchResultLimitEnabled:
        recoverBooleanField(agentBlock, "searchResultLimitEnabled") ?? defaultSettings.agent.searchResultLimitEnabled,
      searchResultLimit: recoverNumberField(agentBlock, "searchResultLimit") ?? defaultSettings.agent.searchResultLimit,
      reactMaxRounds: recoverNumberField(agentBlock, "reactMaxRounds") ?? defaultSettings.agent.reactMaxRounds,
    };
  }

  if (appBlock) {
    recovered.app = {
      autoLaunch: recoverBooleanField(appBlock, "autoLaunch") ?? defaultSettings.app.autoLaunch,
      checkUpdates: recoverBooleanField(appBlock, "checkUpdates") ?? true,
      lively: recoverBooleanField(appBlock, "lively") ?? true,
      assistantMode: recoverBooleanField(appBlock, "assistantMode") ?? defaultSettings.app.assistantMode
    };
  }

  if (bridgeBlock) {
    recovered.mobileBridge = {
      enabled: recoverBooleanField(bridgeBlock, "enabled") ?? defaultSettings.mobileBridge.enabled,
      provider: recoverStringField(bridgeBlock, "provider") || defaultSettings.mobileBridge.provider,
      weixinOnline: recoverBooleanField(bridgeBlock, "weixinOnline") ?? true,
      host: recoverStringField(bridgeBlock, "host") || defaultSettings.mobileBridge.host,
      port: recoverNumberField(bridgeBlock, "port") ?? defaultSettings.mobileBridge.port,
      token: recoverStringField(bridgeBlock, "token"),
      sourceLabel: recoverStringField(bridgeBlock, "sourceLabel") || defaultSettings.mobileBridge.sourceLabel,
      clawBotInstallCommand:
        recoverStringField(bridgeBlock, "clawBotInstallCommand") || defaultSettings.mobileBridge.clawBotInstallCommand,
      openClawCommand: recoverStringField(bridgeBlock, "openClawCommand") || defaultSettings.mobileBridge.openClawCommand
    };
  }

  if (voiceBlock) {
    recovered.voice = {
      enabled: recoverBooleanField(voiceBlock, "enabled") ?? defaultSettings.voice.enabled,
      wakeWord: recoverStringField(voiceBlock, "wakeWord") || defaultSettings.voice.wakeWord,
      language: recoverStringField(voiceBlock, "language") || defaultSettings.voice.language,
      speakReplies: recoverBooleanField(voiceBlock, "speakReplies") ?? defaultSettings.voice.speakReplies,
      ttsProvider: recoverStringField(voiceBlock, "ttsProvider") || defaultSettings.voice.ttsProvider,
      ttsEdgeVoice: recoverStringField(voiceBlock, "ttsEdgeVoice") || defaultSettings.voice.ttsEdgeVoice,
      ttsApiUrl: recoverStringField(voiceBlock, "ttsApiUrl") || defaultSettings.voice.ttsApiUrl,
      ttsReferenceAudioPath:
        recoverStringField(voiceBlock, "ttsReferenceAudioPath") || defaultSettings.voice.ttsReferenceAudioPath,
      ttsTimeoutSeconds: recoverNumberField(voiceBlock, "ttsTimeoutSeconds") ?? defaultSettings.voice.ttsTimeoutSeconds
    };
  }

  return recovered;
}

function loadSettings() {
  const file = getSettingsPath();

  try {
    const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    try {
      return mergeSettings(defaultSettings, JSON.parse(raw));
    } catch (parseError) {
      const recovered = mergeSettings(defaultSettings, recoverSettingsFromCorruptJson(raw));
      ensureSettingsDir();
      fs.writeFileSync(file, JSON.stringify(recovered, null, 2), "utf8");
      return recovered;
    }
  } catch (error) {
    return {
      ...defaultSettings,
      llm: { ...defaultSettings.llm },
      app: { ...defaultSettings.app },
      agent: { ...defaultSettings.agent },
      mobileBridge: normalizeMobileBridgeSettings(defaultSettings.mobileBridge),
      voice: { ...defaultSettings.voice }
    };
  }
}

function saveSettings(nextSettings) {
  const merged = mergeSettings(loadSettings(), nextSettings || {});
  ensureSettingsDir();
  fs.writeFileSync(getSettingsPath(), JSON.stringify(merged, null, 2), "utf8");
  return merged;
}

module.exports = {
  defaultSettings,
  defaultSystemPrompt,
  loadSettings,
  saveSettings
};

