function routeMode({ options }) {
  const assistant = Boolean(options?.assistantMode);
  return {
    id: assistant ? "agent" : "chat",
    label: assistant ? "DeepSeek 智能体" : "DeepSeek 模型",
    allowTools: assistant,
    allowReAct: assistant,
    allowMemoryWrite: true
  };
}

module.exports = { routeMode };
