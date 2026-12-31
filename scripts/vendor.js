const fs = require("node:fs");
const path = require("node:path");

const dest = path.join(__dirname, "..", "src", "vendor", "live2d");
fs.mkdirSync(dest, { recursive: true });
const files = {
  "pixi.js/dist/browser/pixi.min.js": "pixi.min.js",
  "pixi.js/LICENSE": "PIXI-LICENSE.txt",
  "pixi-live2d-display/LICENSE": "PIXI-LIVE2D-LICENSE.txt",
  "pixi-live2d-display/dist/cubism2.min.js": "pixi-live2d-cubism2.min.js",
  "pixi-live2d-display/dist/cubism4.min.js": "pixi-live2d-cubism4.min.js"
};
for (const [source, name] of Object.entries(files)) {
  fs.copyFileSync(path.join(__dirname, "..", "node_modules", source), path.join(dest, name));
}
