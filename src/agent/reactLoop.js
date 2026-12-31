const { requestOpenAICompatibleCompletion } = require("../llm/openaiCompatible");

function parseToolArguments(raw) {
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw);
  } catch {
    return {
      input: String(raw)
    };
  }
}

function toolResultToText(result) {
  if (typeof result === "string") {
    return result;
  }

  try {
    return JSON.stringify(result || {}, null, 2).slice(0, 12000);
  } catch {
    return String(result || "");
  }
}

async function runReActLoop({ settings, messages, skillRegistry, mode, signal }) {
  const llm = settings.llm;
  if (!mode.allowReAct) {
    const result = await requestOpenAICompatibleCompletion({ llm, messages, signal });
    return result.ok ? { ok: true, content: result.content || "接口返回了空内容。", usedTools: [] } : result;
  }

  const tools = skillRegistry.getTools({ mode });
  const transcript = [...messages];
  const usedTools = [];
  const configuredRounds = Number(settings.agent && settings.agent.reactMaxRounds);
  const maxRounds = Number.isFinite(configuredRounds) && configuredRounds > 0
    ? Math.min(Math.round(configuredRounds), 100)
    : 100;

  for (let round = 0; round < maxRounds; round += 1) {
    const response = await requestOpenAICompatibleCompletion({
      llm,
      messages: transcript,
      tools,
      signal,
      timeoutMs: 120000
    });

    if (!response.ok) {
      return response;
    }

    const assistantMessage = response.message || {
      role: "assistant",
      content: response.content || "",
      tool_calls: []
    };
    const toolCalls = Array.isArray(assistantMessage.tool_calls) ? assistantMessage.tool_calls : [];

    if (toolCalls.length === 0) {
      return {
        ok: true,
        content: assistantMessage.content || response.content || "我已经处理完了，但模型没有返回文字内容。",
        usedTools
      };
    }

    transcript.push(assistantMessage);

    for (const toolCall of toolCalls) {
      const name = toolCall && toolCall.function && toolCall.function.name;
      const args = parseToolArguments(toolCall && toolCall.function && toolCall.function.arguments);
      if (signal?.aborted) return { ok: false, content: "已停止当前操作。", usedTools };
      const result = tools.some(tool => tool.function.name === name)
        ? await skillRegistry.execute(name, args)
        : { ok: false, content: "工具不可用" };

      usedTools.push(name);
      transcript.push({
        role: "tool",
        tool_call_id: toolCall.id,
        name,
        content: toolResultToText(result)
      });

      if (signal && signal.aborted) {
        return {
          ok: false,
          content: "已停止当前生成/操作。",
          usedTools
        };
      }
    }
  }

  return {
    ok: false,
    content: "工具循环达到上限，我先停一下。你可以把任务拆小一点，或者让我继续。",
    usedTools
  };
}

module.exports = {
  runReActLoop
};
