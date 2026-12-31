const { AgentMemoryStore } = require("./memoryStore");
const { routeMode } = require("./modeRouter");
const { buildSystemPrompt, toLlmMessages } = require("./promptBuilder");
const { runReActLoop } = require("./reactLoop");
const { SkillRegistry } = require("./skillRegistry");
const { requestOpenAICompatibleCompletion } = require("../llm/openaiCompatible");

function getLastUserMessage(messages) {
  return [...(Array.isArray(messages) ? messages : [])].reverse().find((message) => {
    return message && message.role === "user" && typeof message.content === "string";
  });
}

function normalizeUsedTools(tools) {
  return [...new Set((Array.isArray(tools) ? tools : []).filter(Boolean))];
}

class AgentRuntime {
  constructor({ userDataPath }) {
    this.userDataPath = userDataPath;
    this.memoryStore = new AgentMemoryStore({ userDataPath });
    this.memoryReady = null;
  }

  async ensureReady() {
    if (!this.memoryReady) {
      this.memoryReady = this.memoryStore.open();
    }

    await this.memoryReady;
  }

  async send({ settings, character, messages, options }) {
    await this.ensureReady();

    const mode = routeMode({ settings, options });
    const lastUser = getLastUserMessage(messages);

    if (lastUser) {
      this.memoryStore.addConversation({
        role: "user",
        content: lastUser.content,
        mode: mode.id
      });
    }

    const skillRegistry = new SkillRegistry({
      settings,
      character,
      memoryStore: this.memoryStore,
      userDataPath: this.userDataPath,
      signal: options && options.signal
    });
    const memoryContext = this.memoryStore.buildMemoryContext();
    const systemPrompt = buildSystemPrompt({
      settings,
      character,
      mode,
      memoryContext,
      skillRegistry
    });
    const llmMessages = toLlmMessages({
      systemPrompt,
      messages
    });
    const response = await runReActLoop({
      settings,
      character,
      messages: llmMessages,
      systemPrompt,
      skillRegistry,
      mode,
      signal: options && options.signal
    });

    if (response && response.content) {
      this.memoryStore.addConversation({
        role: "assistant",
        content: response.content,
        mode: mode.id
      });

      if (lastUser && lastUser.content) {
        this.memoryStore.addConversationKnowledge({
          userText: lastUser.content,
          assistantText: response.content,
          source: mode.id === "agent" ? "agent-chat" : "desktop-chat",
          sender: "用户"
        });
      }
    }

    return {
      ...response,
      mode: mode.id,
      usedTools: normalizeUsedTools(response && response.usedTools)
    };
  }

  async leaveConversation({ settings, messages, signal }) {
    await this.ensureReady();

    const compact = (Array.isArray(messages) ? messages : [])
      .filter((message) => message && (message.role === "user" || message.role === "assistant"))
      .slice(-20)
      .map((message) => `${message.role}: ${String(message.content || "").slice(0, 1200)}`)
      .join("\n\n");

    if (!compact.trim()) {
      return {
        ok: true,
        content: "没有需要总结的对话。"
      };
    }

    const llm = (settings && settings.llm) || {};

    const response = await requestOpenAICompatibleCompletion({
      llm,
      signal,
      timeoutMs: 90000,
      messages: [
        {
          role: "system",
          content: [
            "你是桌面助理的长期记忆整理器。",
            "请从对话中提炼可长期保存的信息，不要保存一次性闲聊。",
            "只输出 JSON，不要 Markdown。",
            "JSON 格式：",
            "{\"summary\":\"...\",\"memories\":[{\"kind\":\"preference|fact|project|manual\",\"text\":\"...\",\"importance\":1-5}],\"edges\":[{\"subject\":\"...\",\"predicate\":\"...\",\"object\":\"...\",\"confidence\":0-1}]}"
          ].join("\n")
        },
        {
          role: "user",
          content: compact
        }
      ]
    });

    if (!response.ok) {
      return response;
    }

    const refined = parseRefinementJson(response.content);

    if (refined.summary) {
      this.memoryStore.addMemory({
        kind: "conversation-summary",
        text: refined.summary,
        importance: 2,
        source: "leave-conversation"
      });
    }

    for (const memory of refined.memories) {
      this.memoryStore.addMemory({
        kind: memory.kind || "fact",
        text: memory.text,
        importance: memory.importance || 3,
        source: "leave-conversation"
      });
    }

    for (const edge of refined.edges) {
      this.memoryStore.addKnowledgeEdge({
        subject: edge.subject,
        predicate: edge.predicate,
        object: edge.object,
        confidence: edge.confidence || 0.7,
        source: "leave-conversation"
      });
    }

    return {
      ok: true,
      content: `已整理长期记忆：${refined.memories.length} 条，知识图谱边：${refined.edges.length} 条。`
    };
  }
}

function parseRefinementJson(content) {
  const raw = String(content || "").trim();
  const jsonText = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();

  try {
    const parsed = JSON.parse(jsonText);
    return {
      summary: String(parsed.summary || "").trim(),
      memories: Array.isArray(parsed.memories)
        ? parsed.memories.filter((item) => item && item.text)
        : [],
      edges: Array.isArray(parsed.edges)
        ? parsed.edges.filter((item) => item && item.subject && item.predicate && item.object)
        : []
    };
  } catch {
    return {
      summary: raw.slice(0, 2000),
      memories: [],
      edges: []
    };
  }
}

module.exports = {
  AgentRuntime
};
