const test = require("node:test");
const assert = require("node:assert/strict");
const { writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { safeDeleteFile } = require("../lib/fileCleanup");

function tmpDir() {
  return mkdtempSync(path.join(tmpdir(), "filecleanup-test-"));
}

function fakeLogger() {
  const info = [];
  const error = [];
  return { info: (...a) => info.push(a), error: (...a) => error.push(a), calls: { info, error } };
}

test("safeDeleteFile deletes an existing file and logs success", () => {
  const dir = tmpDir();
  const filePath = path.join(dir, "scratch.pcm");
  writeFileSync(filePath, "data");
  const logger = fakeLogger();

  const result = safeDeleteFile(filePath, "test file", logger);

  assert.equal(result, true);
  assert.equal(existsSync(filePath), false);
  assert.equal(logger.calls.info.length, 1);
  assert.equal(logger.calls.error.length, 0);
  rmSync(dir, { recursive: true, force: true });
});

test("safeDeleteFile is a no-op (no error) when the file doesn't exist", () => {
  const dir = tmpDir();
  const filePath = path.join(dir, "missing.pcm");
  const logger = fakeLogger();

  const result = safeDeleteFile(filePath, "test file", logger);

  assert.equal(result, false);
  assert.equal(logger.calls.info.length, 0);
  assert.equal(logger.calls.error.length, 0);
  rmSync(dir, { recursive: true, force: true });
});

test("safeDeleteFile logs an error and returns false if deletion throws", () => {
  const dir = tmpDir();
  // unlinkSync always rejects a directory (EISDIR/EPERM) regardless of
  // permissions or user, so this reliably exercises the catch branch.
  const notAFile = path.join(dir, "actually-a-dir.pcm");
  mkdirSync(notAFile);
  const logger = fakeLogger();

  const result = safeDeleteFile(notAFile, "test file", logger);

  assert.equal(result, false);
  assert.equal(logger.calls.error.length, 1);
  assert.equal(logger.calls.info.length, 0);

  rmSync(dir, { recursive: true, force: true });
});
