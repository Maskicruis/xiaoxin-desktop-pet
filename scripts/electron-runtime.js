const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");

// Windows: ensure electron-builder's local distribution exists even on a fresh npm ci.
async function ensureRuntime() {
  const dir = path.dirname(require.resolve("electron/package.json"));
  const dist = path.join(dir, "dist");
  const version = require("electron/package.json").version;
  const exe = path.join(dist, "electron.exe");
  const stamp = path.join(dist, "version");
  if (fs.existsSync(exe) && fs.existsSync(path.join(dist, "resources", "default_app.asar")) &&
      fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8").trim().replace(/^v/, "") === version) return;
  const { downloadArtifact } = require("@electron/get");
  const checksums = require(path.join(dir, "checksums.json"));
  const file = await downloadArtifact({ version, artifactName: "electron", platform: "win32", arch: "x64", checksums });
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  if (hash.digest("hex") !== checksums[path.basename(file)]) throw new Error("Electron checksum mismatch");
  fs.mkdirSync(dist, { recursive: true });
  execFileSync("tar.exe", ["-xf", file, "-C", dist], { windowsHide: true });
  fs.writeFileSync(path.join(dir, "path.txt"), "electron.exe");
}
if (process.platform === "win32") ensureRuntime().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
