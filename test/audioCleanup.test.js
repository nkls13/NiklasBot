const { test } = require("node:test");
const assert = require("node:assert/strict");
const { selectExpiredFiles } = require("../lib/audioCleanup");

const MAX_AGE = 5 * 60 * 1000;

test("selectExpiredFiles returns names strictly older than maxAgeMs", () => {
  const now = 1_000_000;
  const entries = [{ name: "old.pcm", mtimeMs: now - MAX_AGE - 1 }];
  assert.deepEqual(selectExpiredFiles(entries, MAX_AGE, now), ["old.pcm"]);
});

test("selectExpiredFiles keeps files younger than maxAgeMs", () => {
  const now = 1_000_000;
  const entries = [{ name: "fresh.pcm", mtimeMs: now - 1000 }];
  assert.deepEqual(selectExpiredFiles(entries, MAX_AGE, now), []);
});

test("selectExpiredFiles treats a file exactly at maxAgeMs as not yet expired", () => {
  const now = 1_000_000;
  const entries = [{ name: "boundary.pcm", mtimeMs: now - MAX_AGE }];
  assert.deepEqual(selectExpiredFiles(entries, MAX_AGE, now), []);
});

test("selectExpiredFiles filters a mixed list, preserving order", () => {
  const now = 1_000_000;
  const entries = [
    { name: "old1.pcm", mtimeMs: now - MAX_AGE - 5000 },
    { name: "fresh.pcm", mtimeMs: now - 1000 },
    { name: "old2.wav", mtimeMs: now - MAX_AGE - 1 },
  ];
  assert.deepEqual(selectExpiredFiles(entries, MAX_AGE, now), ["old1.pcm", "old2.wav"]);
});

test("selectExpiredFiles returns an empty array for an empty list", () => {
  assert.deepEqual(selectExpiredFiles([], MAX_AGE, Date.now()), []);
});
