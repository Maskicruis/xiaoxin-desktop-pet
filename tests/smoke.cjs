const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const tmp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "xiaoxin-ui-"));
app.setPath("userData", tmp);
const { loadSettings, saveSettings } = require("../src/settings");
const { listCharacters } = require("../src/characters");

app.whenReady().then(async () => {
  const characters = listCharacters();
  const chosen = characters.find(c => c.live2d) || characters[0];
  const legacy = { characterId: chosen.id, app: { assistantMode: true },
    llm: { baseUrl: "https://api.deepseek.com", model: "deepseek-v4-flash", apiKey: "example" },
    agent: { engine: "legacy", settingsVersion: 4, searchResultLimit: 13 } };
  fs.writeFileSync(path.join(tmp, "settings.json"), JSON.stringify(legacy));
  const migrated = loadSettings();
  assert.equal(migrated.agent.engine, "deepseek");
  assert.equal(migrated.agent.searchResultLimit, 13);
  assert.equal(migrated.llm.apiKey, "example");
  ipcMain.handle("settings:get", () => loadSettings());
  ipcMain.handle("settings:save", (_, s) => saveSettings(s));
  ipcMain.handle("characters:list", () => characters);
  ipcMain.handle("platform:status", () => ({}));
  ipcMain.handle("weixin:state", () => "mock");
  ipcMain.handle("updates:check", () => "checked");
  const win = new BrowserWindow({ show: false, transparent: true, width: 380, height: 540,
    webPreferences: { preload: path.resolve(__dirname, "../src/preload.js"), backgroundThrottling: false } });
  const run = code => win.webContents.executeJavaScript(code);
  win.webContents.on("console-message", e => { if (e.level === "error") console.log(e.message.slice(0,180)); });
  await win.loadFile(path.resolve(__dirname, "../src/index.html"));
  await new Promise(r => setTimeout(r, chosen.live2d ? 5200 : 1300));
  assert.equal(await run("state.activeCharacter?.id"), chosen.id);
  assert.equal(await run("getSettingsFromForm().llm.model"), "deepseek-v4-flash");
  assert.equal(await run("getSettingsFromForm().agent.engine"), "deepseek");
  assert.equal(await run("state.assistantMode"), true);
  if (chosen.live2d) {
    assert.equal(await run("Boolean(state.live2d.model)"), true);
    assert.equal(await run("state.live2d.app.renderer.extract.pixels(state.live2d.model).some(n=>n>0)"), true);
  } else {
    assert.ok(await run("elements.petSprite.naturalWidth") > 0);
  }
  await run("elements.weixinOnlineInput.click(); elements.checkUpdatesButton.click()");
  await new Promise(r => setTimeout(r, 300));
  assert.equal(loadSettings().mobileBridge.weixinOnline, false);
  assert.equal(await run("elements.updateStatus.textContent"), "checked");
  console.log("Window, character, settings migration, WeChat and updates passed:", chosen.id);
  win.destroy();
  app.quit();
}).catch(error => {
  console.error(error);
  app.exit(1);
});
