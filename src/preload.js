const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("petApi", {
  checkUpdates: () => ipcRenderer.invoke("updates:check"),
  weixinStatus: () => ipcRenderer.invoke("weixin:state"),
  onWeixinStatus: (callback) => ipcRenderer.on("weixin:state", (_, value) => callback(value)),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (settings) => ipcRenderer.invoke("settings:save", settings),
  listCharacters: () => ipcRenderer.invoke("characters:list"),
  sendMessage: (messages, options) => ipcRenderer.invoke("chat:send", { messages, options }),
  leaveConversation: (messages) => ipcRenderer.invoke("conversation:leave", { messages }),
  stopCurrentTask: () => ipcRenderer.invoke("task:stop"),
  openKnowledgeGraph: () => ipcRenderer.invoke("skills:knowledge-graph-open"),
  cleanupWorkspaceCache: () => ipcRenderer.invoke("skills:cleanup-workspace-cache"),
  storeConsumptionInfo: (payload) => ipcRenderer.invoke("skills:consumption-store", payload || {}),
  storeReviewQuestion: (payload) => ipcRenderer.invoke("skills:review-store", payload || {}),
  followTranslate: (payload) => ipcRenderer.invoke("skills:follow-translate", payload || {}),
  followSearch: (payload) => ipcRenderer.invoke("skills:follow-search", payload || {}),
  createReminder: (payload) => ipcRenderer.invoke("skills:reminder-create", payload || {}),
  listReminders: () => ipcRenderer.invoke("skills:reminders-list"),
  deleteReminder: (id) => ipcRenderer.invoke("skills:reminder-delete", id),
  getAutoLaunchStatus: () => ipcRenderer.invoke("app:auto-launch-status"),
  testConnection: (settings, options) => ipcRenderer.invoke("network:test", { settings, options }),
  getPlatformStatus: (settings) => ipcRenderer.invoke("platform:status", { settings }),
  testMobileBridge: (settings) => ipcRenderer.invoke("platform:mobile-bridge-test", { settings }),
  startOpenClawLogin: (settings) => ipcRenderer.invoke("platform:openclaw-login", { settings }),
  restartOpenClawGateway: (settings) => ipcRenderer.invoke("platform:openclaw-gateway-restart", { settings }),
  startSystemVoice: (options) => ipcRenderer.invoke("voice:start-system", options),
  stopSystemVoice: () => ipcRenderer.invoke("voice:stop-system"),
  synthesizeSpeech: (payload) => ipcRenderer.invoke("tts:speak", payload),
  playTtsAudio: (payload) => ipcRenderer.invoke("tts:play-audio", payload || {}),
  openContextMenu: () => ipcRenderer.send("window:context-menu"),
  openPanelWindow: (view) => ipcRenderer.send("window:open-panel", view || "settings"),
  closePanelWindow: () => ipcRenderer.send("window:close-panel"),
  moveWindowBy: (delta) => ipcRenderer.send("window:move-by", delta),
  setMousePassthrough: (ignore) => ipcRenderer.send("window:set-mouse-passthrough", Boolean(ignore)),
  setWindowPanelMode: (expanded) => ipcRenderer.send("window:set-panel-mode", Boolean(expanded)),
  resetWindow: () => ipcRenderer.invoke("window:reset"),
  onSettingsChanged: (callback) => ipcRenderer.on("settings:changed", (event, settings) => callback(settings)),
  onPanelSetView: (callback) => ipcRenderer.on("panel:set-view", (event, view) => callback(view)),
  onToggleChat: (callback) => ipcRenderer.on("pet:toggle-chat", callback),
  onReloadCharacters: (callback) =>
    ipcRenderer.on("pet:reload-characters", (event, options) => callback(options || {})),
  onVoiceTranscript: (callback) => ipcRenderer.on("voice:transcript", (event, text) => callback(text)),
  onVoiceStatus: (callback) => ipcRenderer.on("voice:status", (event, text) => callback(text)),
  onVoiceError: (callback) => ipcRenderer.on("voice:error", (event, text) => callback(text)),
  onMobileStatus: (callback) => ipcRenderer.on("mobile:status", (event, payload) => callback(payload || {})),
  onMobileMessage: (callback) => ipcRenderer.on("mobile:message", (event, payload) => callback(payload || {})),
  onPlatformLoginOutput: (callback) =>
    ipcRenderer.on("platform:login-output", (event, payload) => callback(payload || {})),
  onPlatformGatewayOutput: (callback) =>
    ipcRenderer.on("platform:gateway-output", (event, payload) => callback(payload || {})),
  onTranslationResult: (callback) =>
    ipcRenderer.on("skills:translation-result", (event, payload) => callback(payload || {})),
  onFollowSearchResult: (callback) =>
    ipcRenderer.on("skills:follow-search-result", (event, payload) => callback(payload || {})),
  onReminderResult: (callback) =>
    ipcRenderer.on("skills:reminder-result", (event, payload) => callback(payload || {}))
});
