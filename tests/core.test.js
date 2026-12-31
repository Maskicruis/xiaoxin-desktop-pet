const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { selectUpdate, download } = require("../src/updates");
const { enabled, writeGatewayConfig, createWeixinService } = require("../src/weixin");
const { deepSeekSettings } = require("../src/llm/deepseek");
const { routeMode } = require("../src/agent/modeRouter");
const { runReActLoop } = require("../src/agent/reactLoop");

const llm = { baseUrl: "https://api.deepseek.com", apiKey: "test", model: "deepseek-v4-pro" };
const settings = { llm, mobileBridge: { provider: "openclaw-weixin" } };
const asset = {
  name: "AnimeDesktopPet-0.3.0-portable.exe",
  browser_download_url: "https://github.com/Maskicruis/xiaoxin-desktop-pet/releases/download/v0.3.0/AnimeDesktopPet-0.3.0-portable.exe",
  size: 4,
  digest: "sha256:" + crypto.createHash("sha256").update("test").digest("hex")
};
const release = { tag_name: "v0.3.0", assets: [asset], published_at: new Date().toISOString() };

test("stable versions, rollout cohorts and emergency pause", () => {
  assert.ok(selectUpdate(release, "0.2.0", 9));
  assert.equal(selectUpdate(release, "0.2.0", 10), null);
  assert.ok(selectUpdate(release, "0.2.0", 99, true));
  assert.ok(selectUpdate(release, "0.2.0", 99, false, Date.now() + 73 * 3600000));
  assert.equal(selectUpdate(release, "0.12.0", 0, true), null);
  assert.equal(selectUpdate({ ...release, prerelease: true }, "0.2.0", 0, true), null);
  assert.equal(selectUpdate({ ...release, body: "<!-- rollout:0 -->" }, "0.2.0", 0, true), null);
  assert.throws(() => selectUpdate({ ...release, assets: [{ ...asset, browser_download_url: "https://example.org" }] }, "0.2.0", 0));
});

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xiaoxin-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("never keep a corrupt download", async t => {
  const file = path.join(temp(t), "release.exe");
  const update = selectUpdate(release, "0.2.0", 0);
  t.mock.method(global, "fetch", async () => new Response("test"));
  await assert.rejects(download({ ...update, digest: "bad" }, file));
  assert.equal(fs.existsSync(file), false);
  await download(update, file);
  assert.equal(fs.readFileSync(file, "utf8"), "test");
});

test("model migration cannot leak credentials to a different host", () => {
  assert.equal(deepSeekSettings(llm).apiKey, "test");
  assert.equal(deepSeekSettings({ ...llm, baseUrl: "https://api.deepseek.com.example.org" }).apiKey, "");
  assert.equal(deepSeekSettings({ ...llm, model: "foreign-model" }).model, "deepseek-flash");
  assert.equal(routeMode({ options: {} }).allowTools, false);
});

test("DeepSeek tool loop calls a skill and continues on the same API", async t => {
  let n = 0;
  t.mock.method(global, "fetch", async (url, options) => {
    assert.equal(url, "https://api.deepseek.com/chat/completions");
    const body = JSON.parse(options.body);
    assert.equal(body.model, llm.model);
    if (n++) {
      assert.equal(body.messages.at(-1).tool_call_id, "1");
      assert.equal(body.messages.at(-2).reasoning_content, "mock");
    }
    const message = n === 1 ? { reasoning_content: "mock", tool_calls: [{ id: "1", function: { name: "lookup", arguments: "{}" } }] } : { content: "done" };
    return Response.json({ choices: [{ message }] });
  });
  const result = await runReActLoop({ settings, messages: [], mode: routeMode({ options: { assistantMode: true } }),
    skillRegistry: { getTools: () => [{ function: { name: "lookup" } }], execute: async () => "ok" } });
  assert.deepEqual(result.usedTools, ["lookup"]);
  assert.equal(result.content, "done");
});

test("gateway config preserves existing fields, auth token and invalid input", t => {
  const dir = temp(t);
  const file = path.join(dir, "openclaw.json");
  fs.writeFileSync(file, '{"other":"keep"}');
  writeGatewayConfig(dir, ["fixture"], 18789);
  const first = JSON.parse(fs.readFileSync(file));
  writeGatewayConfig(dir, ["fixture"], 18789, { id: "desktop-pet/deepseek-flash", provider: {} });
  const next = JSON.parse(fs.readFileSync(file));
  assert.equal(next.gateway.auth.mode, "token");
  assert.equal(first.gateway.auth.token, next.gateway.auth.token);
  assert.equal(next.other, "keep");
  assert.equal(next.agents.defaults.model.primary, "desktop-pet/deepseek-flash");
  fs.writeFileSync(file, "bad");
  assert.throws(() => writeGatewayConfig(dir, [], 18789));
  assert.equal(fs.readFileSync(file, "utf8"), "bad");
});

test("automatic start, reconnect, disable and no restart on unrelated saves", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let starts = 0, running = false, loggedIn = false;
  const service = createWeixinService({
    load: () => settings, hasLogin: () => loggedIn, running: () => running, stop: () => running = false,
    notify: () => {}, check: async () => true,
    launch: async () => { ++starts; running = true; return { ok: true }; }
  });
  const tick = async ms => { t.mock.timers.tick(ms); await new Promise(resolve => setImmediate(resolve)); };
  service.configure(settings);
  await tick(1500);
  assert.equal(starts, 0);
  loggedIn = true;
  await service.start();
  service.configure(settings);
  await tick(3000);
  assert.equal(starts, 1);
  running = false;
  service.exited();
  await tick(10001);
  assert.equal(starts, 2);
  const off = { ...settings, mobileBridge: { ...settings.mobileBridge, weixinOnline: false } };
  assert.equal(enabled(off), false);
  service.configure(off);
  await tick(600000);
  assert.equal(running, false);
  assert.equal(starts, 2);
});
