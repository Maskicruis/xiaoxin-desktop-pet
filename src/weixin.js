const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function enabled(settings) {
  return settings.mobileBridge?.provider === "openclaw-weixin" && settings.mobileBridge.weixinOnline !== false;
}

function writeGatewayConfig(dir, ids, port, model) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "openclaw.json");
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "{}";
  const config = JSON.parse(before.replace(/^\uFEFF/, ""));
  config.plugins ??= {};
  config.plugins.entries ??= {};
  config.plugins.entries["openclaw-weixin"] = { ...config.plugins.entries["openclaw-weixin"], enabled: true };
  config.channels ??= {};
  const channel = config.channels["openclaw-weixin"] ??= {};
  channel.enabled = true;
  if (ids.length) {
    channel.accounts = Object.fromEntries(ids.map(id => [id, { ...channel.accounts?.[id], enabled: true }]));
  }

  const gateway = config.gateway ??= {};
  gateway.mode = "local";
  gateway.bind = "loopback";
  gateway.port = port;
  gateway.auth = { mode: "token", token: gateway.auth?.token || crypto.randomBytes(32).toString("hex") };
  gateway.controlUi = { ...gateway.controlUi, allowInsecureAuth: false };
  if (model) {
    config.models ??= {};
    config.models.providers ??= {};
    config.models.providers["desktop-pet"] = model.provider;
    config.agents ??= {};
    const defaults = config.agents.defaults ??= {};
    defaults.model = { primary: model.id };
    defaults.models = { [model.id]: {} };
  }
  const content = JSON.stringify(config, null, 2) + "\n";
  if (content !== before) {
    const tmp = file + "." + process.pid + ".tmp";
    fs.writeFileSync(tmp, content, { mode: 0o600 });
    fs.renameSync(tmp, file);
  }
}

// Reconcile on preference changes, startup and process exit. Only stop our own child.
function createWeixinService({ load, hasLogin, launch, stop, running, notify, check }) {
  let epoch = 0;
  let timer;
  let failures = 0;
  let misses = 0;
  let key = "";
  let status = "微信连接待检查";
  let queue = Promise.resolve();
  const say = message => {
    if (status !== message) {
      status = message;
      notify(message);
    }
    return { ok: false, content: status };
  };
  function later(delay, action) {
    clearTimeout(timer);
    timer = setTimeout(action, delay);
    timer.unref?.();
  }
  function retry(message) {
    const seconds = Math.min(300, 10 * 2 ** Math.min(failures++, 5));
    later(seconds * 1000, () => start());
    return say(message + "，" + seconds + " 秒后重试");
  }
  async function heartbeat(id) {
    if (id !== epoch) return;
    const healthy = running() && await check().catch(() => false);
    if (id !== epoch) return;
    if (healthy) {
      failures = misses = 0;
    } else if (++misses >= 3) {
      stop();
      retry("微信网关无响应");
      return;
    }
    later(30000, () => heartbeat(id));
  }
  function start(force = false) {
    const id = ++epoch;
    clearTimeout(timer);
    queue = queue.catch(() => {}).then(async () => {
      const current = () => id === epoch;
      if (!current()) return { ok: false, content: status };
      const settings = load();
      if (!enabled(settings)) return disable();
      if (!hasLogin()) return say("未绑定微信，请先扫码登录");
      if (!settings.llm.apiKey) return say("请先设置 DeepSeek API Key");
      if (running() && !force) {
        later(30000, () => heartbeat(id));
        return { ok: true, content: status };
      }
      say("正在连接微信…");
      try {
        const result = await launch(settings, current);
        if (!current()) return { ok: false, content: status };
        if (!result.ok) return retry(result.content);
        misses = 0;
        say("网关已启动，等待微信通道就绪");
        later(45000, () => heartbeat(id));
        return result;
      } catch (error) {
        if (current()) return retry("网关启动失败：" + error.message);
        return { ok: false, content: status };
      }
    });
    return queue;
  }
  function disable() {
    ++epoch;
    clearTimeout(timer);
    failures = misses = 0;
    stop();
    return say("微信自动上线已关闭");
  }
  function configure(settings) {
    const next = JSON.stringify([enabled(settings), settings.llm.model, settings.llm.apiKey,
      settings.llm.maxTokens, settings.mobileBridge.openClawCommand]);
    if (key === next) return;
    key = next;
    disable();
    if (enabled(settings)) {
      say("正在检查微信授权");
      later(1400, () => start());
    }
  }
  return {
    configure, start, disable,
    status: () => status,
    exited() {
      ++epoch;
      retry("微信网关已退出");
    },
    output(line) {
      if (/weixin monitor started|weixin config cached/i.test(line)) say("微信通道已启动，正在监听");
      if (/weixin.*(?:session expired|token expired|login expired|登录过期|重新扫码)/i.test(line)) {
        say("微信授权已过期，请重新扫码");
      }
    }
  };
}

module.exports = { enabled, writeGatewayConfig, createWeixinService };
