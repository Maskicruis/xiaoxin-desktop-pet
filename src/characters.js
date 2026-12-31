const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const projectRoot = path.join(__dirname, "..");
const bundledCharactersRoot = path.join(projectRoot, "assets", "characters");

function getMimeType(fileName) {
  const ext = path.extname(fileName).toLowerCase();

  if (ext === ".jpg" || ext === ".jpeg") {
    return "image/jpeg";
  }

  if (ext === ".webp") {
    return "image/webp";
  }

  if (ext === ".ico") {
    return "image/x-icon";
  }

  return "image/png";
}

function fileToDataUrl(filePath) {
  const buffer = fs.readFileSync(filePath);
  return `data:${getMimeType(filePath)};base64,${buffer.toString("base64")}`;
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    return fallback;
  }
}

function hasCharacterIndex(root) {
  return fs.existsSync(path.join(root, "index.json"));
}

function getExternalCharactersRoot() {
  const candidates = [];

  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    candidates.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, "characters"));
  }

  if (process.resourcesPath && !process.defaultApp) {
    candidates.push(path.join(path.dirname(process.execPath), "characters"));
  }

  return candidates.find(hasCharacterIndex) || null;
}

function getCharactersRoot() {
  return getExternalCharactersRoot() || bundledCharactersRoot;
}

function normalizeSpriteUrls(manifest, characterDir) {
  const sprites = {};
  const sourceSprites = manifest.sprites || {};

  for (const [key, fileName] of Object.entries(sourceSprites)) {
    const spritePath = path.join(characterDir, fileName);

    sprites[key] = {
      file: fileName,
      path: spritePath,
      url: fileToDataUrl(spritePath)
    };
  }

  return sprites;
}

function normalizeCharacterAssetUrl(characterDir, fileName) {
  const raw = String(fileName || "").trim();

  if (!raw) {
    return "";
  }

  if (/^(?:https?|file|data):/i.test(raw)) {
    return raw;
  }

  return pathToFileURL(path.join(characterDir, raw)).href;
}

function normalizeLive2dConfig(manifest, characterDir) {
  const source = manifest.live2d || {};

  if (!source || !source.model) {
    return null;
  }

  return {
    ...source,
    version: String(source.version || "cubism4").toLowerCase(),
    model: source.model,
    runtime: source.runtime || "",
    modelUrl: normalizeCharacterAssetUrl(characterDir, source.model),
    runtimeUrl: normalizeCharacterAssetUrl(characterDir, source.runtime),
    x: Number.isFinite(Number(source.x)) ? Number(source.x) : 0.5,
    y: Number.isFinite(Number(source.y)) ? Number(source.y) : 0.98,
    scale: Number.isFinite(Number(source.scale)) ? Number(source.scale) : 0,
    anchorX: Number.isFinite(Number(source.anchorX)) ? Number(source.anchorX) : 0.5,
    anchorY: Number.isFinite(Number(source.anchorY)) ? Number(source.anchorY) : 1
  };
}

function normalizeRig2dConfig(manifest, characterDir) {
  const source = manifest.rig2d || {};

  if (!source || !source.image) {
    return null;
  }

  return {
    ...source,
    image: source.image,
    imageUrl: normalizeCharacterAssetUrl(characterDir, source.image),
    parts: Array.isArray(source.parts)
      ? source.parts.map((part, index) => ({
          id: String(part.id || `part-${index}`),
          label: String(part.label || part.id || `part-${index}`),
          clipPath: String(part.clipPath || "inset(0)"),
          origin: String(part.origin || "50% 50%"),
          animation: String(part.animation || ""),
          z: Number.isFinite(Number(part.z)) ? Number(part.z) : index,
          opacity: Number.isFinite(Number(part.opacity)) ? Number(part.opacity) : 1
        }))
      : [],
    stageAspect: Number.isFinite(Number(source.stageAspect)) ? Number(source.stageAspect) : 0.6667
  };
}

function listCharacterIds() {
  const charactersRoot = getCharactersRoot();
  const index = readJson(path.join(charactersRoot, "index.json"), { characters: [] });

  if (Array.isArray(index.characters) && index.characters.length > 0) {
    return index.characters;
  }

  return fs
    .readdirSync(charactersRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function getCharacter(characterId) {
  const charactersRoot = getCharactersRoot();
  const characterDir = path.join(charactersRoot, characterId);
  const manifestPath = path.join(characterDir, "manifest.json");
  const manifest = readJson(manifestPath, null);

  if (!manifest) {
    return null;
  }

  const iconPath = path.join(characterDir, manifest.icon || "pet.png");

  return {
    ...manifest,
    assetBaseUrl: pathToFileURL(characterDir + path.sep).href,
    iconPath,
    iconUrl: fileToDataUrl(iconPath),
    source: charactersRoot === bundledCharactersRoot ? "bundled" : "external",
    sprites: normalizeSpriteUrls(manifest, characterDir),
    live2d: normalizeLive2dConfig(manifest, characterDir),
    rig2d: normalizeRig2dConfig(manifest, characterDir)
  };
}

function listCharacters() {
  return listCharacterIds()
    .map(getCharacter)
    .filter(Boolean);
}

function getDefaultCharacterId() {
  const charactersRoot = getCharactersRoot();
  const index = readJson(path.join(charactersRoot, "index.json"), {});
  return index.defaultCharacterId || "lake-girl";
}

module.exports = {
  getCharacter,
  getDefaultCharacterId,
  listCharacters
};
