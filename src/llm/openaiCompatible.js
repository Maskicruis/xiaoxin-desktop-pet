const { deepSeekSettings } = require("./deepseek");

function normalizeEndpoint(baseUrl) {
  const trimmed = String(baseUrl || "").trim().replace(/\/+$/, "");

  if (!trimmed) {
    return "";
  }

  if (trimmed.endsWith("/chat/completions")) {
    return trimmed;
  }

  return `${trimmed}/chat/completions`;
}

function compactMessages(messages) {
  return (Array.isArray(messages) ? messages : [])
    .filter((message) => message && typeof message.content === "string")
    .filter((message) => message.role === "user" || message.role === "assistant")
    .slice(-18)
    .map((message) => ({
      role: message.role,
      content: message.content.slice(0, 4000)
    }));
}

function normalizeChatMessages(messages) {
  return (Array.isArray(messages) ? messages : [])
    .filter((message) => message && typeof message.role === "string")
    .map((message) => {
      const next = { ...message };

      if (typeof next.content === "string") {
        next.content = next.content.slice(0, 12000);
      }

      return next;
    });
}

function buildSystemPrompt({ llm, character, systemAddon }) {
  const base = String(
    (llm && llm.systemPrompt) ||
      (character && character.persona) ||
      "你是一个简短、友好的桌面助手。"
  ).trim();
  const addon = String(systemAddon || "").trim();

  return addon ? `${base}\n\n${addon}` : base;
}

function createAbortController(signal, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromParent = () => controller.abort();

  if (signal && signal.aborted) {
    controller.abort();
  } else if (signal) {
    signal.addEventListener("abort", abortFromParent, { once: true });
  }

  return {
    signal: controller.signal,
    cleanup() {
      clearTimeout(timeout);
      if (signal) {
        signal.removeEventListener("abort", abortFromParent);
      }
    }
  };
}

function extractAssistantMessage(payload) {
  const choice = payload && payload.choices && payload.choices[0];
  const message = choice && choice.message;

  if (!message) {
    return {
      role: "assistant",
      content: "",
      tool_calls: []
    };
  }

  return {
    role: "assistant",
    content: typeof message.content === "string" ? message.content : "",
    ...(typeof message.reasoning_content === "string" ? { reasoning_content: message.reasoning_content } : {}),
    tool_calls: Array.isArray(message.tool_calls) ? message.tool_calls : []
  };
}

async function requestOpenAICompatibleCompletion({ llm, messages, tools, toolChoice, signal, timeoutMs = 90000 }) {
  llm = deepSeekSettings(llm);
  if (!llm.apiKey) return { ok: false, content: "请在 AI 模型设置中填写 DeepSeek API Key。" };
  const endpoint = normalizeEndpoint(llm && llm.baseUrl);
  const model = String(llm && llm.model ? llm.model : "").trim();
  const apiKey = String(llm && llm.apiKey ? llm.apiKey : "").trim();

  if (!endpoint || !model) {
    return {
      ok: false,
      content: "还没有配置 API 地址或模型名。打开设置填好之后，我就可以接入你指定的大模型啦。"
    };
  }

  const abort = createAbortController(signal, timeoutMs);

  try {
    const headers = {
      "Content-Type": "application/json"
    };

    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const body = {
      model,
      thinking: { type: "disabled" },
      temperature: Number(llm.temperature ?? 0.7),
      messages: normalizeChatMessages(messages)
    };

    const maxTokens = Number(llm.maxTokens);
    if (Number.isFinite(maxTokens) && maxTokens > 0) {
      body.max_tokens = Math.round(maxTokens);
    }

    if (Array.isArray(tools) && tools.length > 0) {
      body.tools = tools;
      body.tool_choice = toolChoice || "auto";
    }

    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      signal: abort.signal,
      body: JSON.stringify(body)
    });

    const rawText = await response.text();
    let payload;

    try {
      payload = JSON.parse(rawText);
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const detail =
        payload && payload.error && payload.error.message
          ? payload.error.message
          : rawText.slice(0, 240);

      return {
        ok: false,
        endpoint,
        status: response.status,
        content: `接口返回 ${response.status}：${detail || "请检查 API 配置。"}`
      };
    }

    const message = extractAssistantMessage(payload);

    return {
      ok: true,
      endpoint,
      message,
      content: message.content || "",
      toolCalls: message.tool_calls
    };
  } catch (error) {
    return {
      ok: false,
      endpoint,
      content:
        error && error.name === "AbortError"
          ? signal && signal.aborted
            ? "已停止当前生成/操作。"
            : "这次请求超时了，可能是网络或模型响应太慢。"
          : `连接失败：${error.message || error}`
    };
  } finally {
    abort.cleanup();
  }
}

async function sendOpenAICompatibleChat({ llm, character, messages, systemAddon, signal }) {
  const systemPrompt = buildSystemPrompt({ llm, character, systemAddon });
  const response = await requestOpenAICompatibleCompletion({
    llm,
    messages: [
      {
        role: "system",
        content: systemPrompt
      },
      ...compactMessages(messages)
    ],
    signal,
    timeoutMs: 90000
  });

  if (!response.ok) {
    return response;
  }

  return {
    ok: true,
    endpoint: response.endpoint,
    content: response.content || "接口返回了空内容。"
  };
}

module.exports = {
  buildSystemPrompt,
  compactMessages,
  normalizeEndpoint,
  requestOpenAICompatibleCompletion,
  sendOpenAICompatibleChat
};
