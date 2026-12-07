// Generic JSON-file persistence for the small guild-keyed maps index.js keeps
// in memory (guild settings, guild prompts). index.js owns the Map and when
// to load/save it; this just knows how to turn one into/from a JSON file.

const fs = require("fs");

// Returns null when the file doesn't exist (so callers can tell "never saved"
// apart from "saved as an empty object"), otherwise a Map of its entries.
function loadJsonMap(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const saved = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  return new Map(Object.entries(saved));
}

function saveJsonMap(filePath, map) {
  fs.writeFileSync(filePath, JSON.stringify(Object.fromEntries(map), null, 2));
}

module.exports = { loadJsonMap, saveJsonMap };
