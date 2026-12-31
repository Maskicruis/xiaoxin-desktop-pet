const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const requiredFiles = [
  "package.json", "src/main.js", "src/renderer.js", "src/preload.js", "src/index.html",
  "src/styles.css", "assets/characters/index.json",
  ...fs.readdirSync(path.join(root, "src"), { recursive: true })
    .filter(name => name.endsWith(".js") && !name.startsWith("vendor"))
    .map(name => path.join("src", name))
];

let failed = false;

for (const file of requiredFiles) {
  const fullPath = path.join(root, file);

  if (!fs.existsSync(fullPath)) {
    console.error(`Missing ${file}`);
    failed = true;
  }
}

for (const file of requiredFiles.filter((item) => item.endsWith(".json"))) {
  JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
}

for (const file of requiredFiles.filter((item) => item.endsWith(".js"))) {
  const result = spawnSync(process.execPath, ["--check", path.join(root, file)], {
    encoding: "utf8"
  });

  if (result.status !== 0) {
    failed = true;
    console.error(result.stderr || result.stdout);
  }
}

const { listCharacters } = require("../src/characters");
const characters = listCharacters();

if (characters.length === 0) {
  failed = true;
  console.error("No characters were loaded.");
}

for (const character of characters) {
  if (!String(character.iconUrl || "").startsWith("data:image/")) {
    failed = true;
    console.error(`Character ${character.id} iconUrl is not a data image URL.`);
  }

  if (!character.sprites || !character.sprites.idle || !String(character.sprites.idle.url || "").startsWith("data:image/")) {
    failed = true;
    console.error(`Character ${character.id} idle sprite is not a data image URL.`);
  }

  if (character.live2d) {
    if (!character.live2d.modelUrl || !String(character.live2d.modelUrl).startsWith("file:///")) {
      failed = true;
      console.error(`Character ${character.id} live2d modelUrl is not a file URL.`);
    }

    if (character.live2d.runtime && (!character.live2d.runtimeUrl || !String(character.live2d.runtimeUrl).startsWith("file:///"))) {
      failed = true;
      console.error(`Character ${character.id} live2d runtimeUrl is not a file URL.`);
    }
  }

  if (character.rig2d) {
    if (!/^(?:data:image\/|file:\/\/\/)/.test(String(character.rig2d.imageUrl || ""))) {
      failed = true;
      console.error(`Character ${character.id} rig2d imageUrl is not a usable local image URL.`);
    }

    if (!Array.isArray(character.rig2d.parts) || character.rig2d.parts.length === 0) {
      failed = true;
      console.error(`Character ${character.id} rig2d parts are empty.`);
    }
  }
}

if (failed) {
  process.exit(1);
}

console.log("Validation passed.");
