const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { loadJsonMap, saveJsonMap } = require("../lib/jsonStore");

function tmpFile(name) {
  const dir = mkdtempSync(path.join(tmpdir(), "jsonstore-test-"));
  return { dir, filePath: path.join(dir, name) };
}

test("loadJsonMap returns null when the file doesn't exist", () => {
  const { dir, filePath } = tmpFile("missing.json");
  assert.equal(loadJsonMap(filePath), null);
  rmSync(dir, { recursive: true, force: true });
});

test("saveJsonMap then loadJsonMap round-trips a map's entries", () => {
  const { dir, filePath } = tmpFile("store.json");
  const map = new Map([["guild-1", { lullThresholdMs: 15000 }], ["guild-2", { lullThresholdMs: 9000 }]]);
  saveJsonMap(filePath, map);
  assert.deepEqual(loadJsonMap(filePath), map);
  rmSync(dir, { recursive: true, force: true });
});

test("loadJsonMap returns an empty (but non-null) map for a file saved empty", () => {
  const { dir, filePath } = tmpFile("empty.json");
  saveJsonMap(filePath, new Map());
  const loaded = loadJsonMap(filePath);
  assert.notEqual(loaded, null);
  assert.equal(loaded.size, 0);
  rmSync(dir, { recursive: true, force: true });
});
