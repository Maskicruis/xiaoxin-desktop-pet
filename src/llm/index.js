const { sendOpenAICompatibleChat } = require("./openaiCompatible");

function sendChat({ llm, character, messages, systemAddon, options }) {
  return sendOpenAICompatibleChat({ llm, character, messages, systemAddon, signal: options?.signal });
}

module.exports = { sendChat };
