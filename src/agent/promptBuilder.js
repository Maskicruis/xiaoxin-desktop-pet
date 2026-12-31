function buildPersonaPrompt({ settings, character }) {
  const llm = (settings && settings.llm) || {};
  const persona = String(
    llm.systemPrompt ||
      (character && character.persona) ||
      "你是一个温柔、活泼、稍微有点俏皮的二次元桌宠，名字叫小昕。回答要简短自然，优先使用中文。"
  ).trim();

  return [
    persona,
    "",
    "你同时也是用户的桌面助理。请根据当前模式决定行动边界：",
    "- 模型模式：只对话，不调用工具。",
    "- 智能体模式：可使用列出的技能搜索、整理信息和记录记忆，不可直接执行终端命令。"
  ].join("\n");
}

function buildManualPrompt({ mode, skillRegistry }) {
  const skills = mode.allowTools ? skillRegistry.listForPrompt() : [];
  return [
    "操作手册：",
    `- 当前模式：${mode.label}`,
    "- 如果需要工具，请优先选择最小、最可靠的技能。",
    "- 工具失败时，向用户说明失败原因并给出下一步。",
    "- 不要编造工具结果；工具返回什么就基于什么回答。",
    "- 对隐私、账号、文件、消息发送等高影响行为要谨慎。",
    "",
    "可用技能：",
    skills.length > 0 ? skills.map((skill) => `- ${skill.name}: ${skill.description}`).join("\n") : "- 暂无"
  ].join("\n");
}

function buildSystemPrompt({ settings, character, mode, memoryContext, skillRegistry }) {
  return [
    buildPersonaPrompt({ settings, character }),
    "",
    memoryContext || "长期记忆：暂无。",
    "",
    buildManualPrompt({ mode, skillRegistry }),
    "",
    "回答风格：简短、自然、优先中文。能直接完成的就完成，需要用户授权或信息不足时再询问。"
  ].join("\n");
}

function toLlmMessages({ systemPrompt, messages }) {
  return [
    {
      role: "system",
      content: systemPrompt
    },
    ...(Array.isArray(messages) ? messages : [])
      .filter((message) => message && (message.role === "user" || message.role === "assistant"))
      .slice(-16)
      .map((message) => ({
        role: message.role,
        content: String(message.content || "").slice(0, 6000)
      }))
  ];
}

module.exports = {
  buildSystemPrompt,
  toLlmMessages
};
