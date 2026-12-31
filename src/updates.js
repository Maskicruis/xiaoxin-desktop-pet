const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pipeline } = require("node:stream/promises");

const repo = "Maskicruis/xiaoxin-desktop-pet";
const api = "https://api.github.com/repos/" + repo + "/releases/latest";
const stable = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;

function newer(tag, version) {
  const a = stable.exec(tag);
  const b = stable.exec(version);
  if (!a || !b) return false;
  for (let i = 1; i <= 3; ++i) {
    if (+a[i] !== +b[i]) return +a[i] > +b[i];
  }
  return false;
}

function selectUpdate(release, version, cohort, manual = false, now = Date.now()) {
  if (release.draft || release.prerelease || !newer(release.tag_name, version)) return null;
  const age = now - Date.parse(release.published_at);
  const override = /<!--\s*rollout:(100|\d{1,2})\s*-->/.exec(release.body || "");
  const percent = override ? Number(override[1]) : age >= 72*3600000 ? 100 : age >= 24*3600000 ? 50 : 10;
  if (!percent || (!manual && cohort >= percent)) return null;
  const next = release.tag_name.replace(/^v/, "");
  const filename = "AnimeDesktopPet-" + next + "-portable.exe";
  const url = "https://github.com/" + repo + "/releases/download/" + release.tag_name + "/" + filename;
  const asset = release.assets?.find(item => item.name === filename && item.browser_download_url === url);
  if (!asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest) || !(asset.size > 0 && asset.size <= 500*1024*1024)) {
    throw new Error("发布包缺失或没有有效的 SHA-256 校验值");
  }
  return { next, filename, url, digest: asset.digest.slice(7), size: asset.size };
}

async function download(update, target) {
  const response = await fetch(update.url, { signal: AbortSignal.timeout(600000) });
  if (!response.ok) throw new Error("下载失败 HTTP " + response.status);
  const tmp = target + "." + crypto.randomUUID() + ".part";
  try {
    const hash = crypto.createHash("sha256");
    let bytes = 0;
    await pipeline(response.body, async function* (src) {
      for await (const piece of src) {
        bytes += piece.length;
        if (bytes > update.size) throw new Error("安装包长度不符");
        hash.update(piece);
        yield piece;
      }
    }, fs.createWriteStream(tmp, { flags: "wx" }));
    if (bytes !== update.size || hash.digest("hex") !== update.digest) throw new Error("安装包校验失败");
    await fs.promises.rename(tmp, target);
  } finally {
    await fs.promises.rm(tmp, { force: true });
  }
}

function registerUpdates({ app, ipcMain, shell, loadSettings }) {
  const { dialog } = require("electron");
  const file = path.join(app.getPath("userData"), "update-state.json");
  const version = app.getVersion();
  let state = {};
  try { state = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  if (!Number.isInteger(state.cohort)) state.cohort = crypto.randomInt(100);
  let busy = false;
  const save = () => fs.writeFileSync(file, JSON.stringify(state));
  async function check(manual) {
    if (busy) return "正在检查或下载更新";
    if (!manual && (!app.isPackaged || !loadSettings().app.checkUpdates || Date.now() - (state.time || 0) < 12*3600000)) return;
    busy = true;
    try {
      const response = await fetch(api, { signal: AbortSignal.timeout(15000), redirect: "error" });
      if (!response.ok && response.status !== 404) throw new Error("GitHub HTTP " + response.status);
      const update = response.ok && selectUpdate(await response.json(), version, state.cohort, manual);
      state.time = Date.now();
      save();
      if (!update) return "当前版本 " + version + "，暂无新版";
      if (!manual && state.notified === update.next) return;
      const result = await dialog.showMessageBox({
        type: "info", title: "小昕版本更新", message: "发现稳定版 " + update.next,
        detail: "当前 " + version + "。下载开源便携版（" + Math.ceil(update.size/1048576) +
          " MB），原程序和个人角色包保持不变。校验完成后请退出旧版，再打开新版。",
        buttons: ["下载新版", "稍后"], defaultId: 1, cancelId: 1
      });
      state.notified = update.next;
      save();
      if (result.response !== 0) return "可更新到 " + update.next;
      const folder = await fs.promises.mkdtemp(path.join(app.getPath("downloads"), "XiaoXin-"));
      const target = path.join(folder, update.filename);
      await download(update, target);
      shell.showItemInFolder(target);
      return "新版已通过 SHA-256 校验，请退出旧版再运行下载的程序。";
    } catch (error) {
      if (!manual && state.notified && state.time > Date.now() - 600000 && /下载|安装包/.test(error.message)) {
        dialog.showErrorBox("更新失败", error.message);
      }
      return "更新检查或下载失败：" + error.message;
    } finally {
      busy = false;
    }
  }
  ipcMain.handle("updates:check", () => check(true));
  setTimeout(() => check(false), 45000).unref();
  setInterval(() => check(false), 12*3600000).unref();
}

module.exports = { registerUpdates, selectUpdate, download };
