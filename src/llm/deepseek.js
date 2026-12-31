const baseUrl = "https://api.deepseek.com";
const models = ["deepseek-flash", "deepseek-v4-pro", "deepseek-v4-flash"];

function deepSeekSettings(input = {}) {
  // Never forward a credential saved for a different host to DeepSeek.
  const trusted = /^https:\/\/api\.deepseek\.com(?:\/v1)?(?:\/chat\/completions)?\/?$/i.test(String(input.baseUrl || "").trim());
  return {
    provider: "deepseek", providerName: "DeepSeek", baseUrl,
    model: models.includes(input.model) ? input.model : models[0],
    apiKey: trusted ? String(input.apiKey || "").trim() : "",
    systemPrompt: input.systemPrompt,
    temperature: input.temperature ?? 0.7,
    maxTokens: input.maxTokens ?? 1200
  };
}

module.exports = { deepSeekSettings };
