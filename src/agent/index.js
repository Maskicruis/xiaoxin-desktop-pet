const { AgentRuntime } = require("./runtime");

const runtimes = new Map();

function getRuntime(userDataPath) {
  const key = String(userDataPath || "default");

  if (!runtimes.has(key)) {
    runtimes.set(key, new AgentRuntime({ userDataPath: key }));
  }

  return runtimes.get(key);
}

async function sendAssistantChat({ settings, character, messages, options, userDataPath }) {
  const runtime = getRuntime(userDataPath);
  return runtime.send({
    settings,
    character,
    messages,
    options: options || {}
  });
}

async function leaveConversation({ settings, character, messages, signal, userDataPath }) {
  const runtime = getRuntime(userDataPath);
  return runtime.leaveConversation({
    settings,
    character,
    messages,
    signal
  });
}

module.exports = {
  getRuntime,
  leaveConversation,
  sendAssistantChat
};
