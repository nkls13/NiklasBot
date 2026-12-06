const { test } = require("node:test");
const assert = require("node:assert");
const {
  pcmStats,
  isTooShortForSpeech,
  isTooQuietForSpeech,
  isLikelyHallucination,
} = require("../lib/transcriptFilter");

test("pcmStats measures duration of 48kHz stereo 16-bit PCM", () => {
  const oneSecond = Buffer.alloc(48000 * 2 * 2);
  assert.strictEqual(pcmStats(oneSecond).durationMs, 1000);
  assert.strictEqual(pcmStats(oneSecond).rms, 0);
});

test("pcmStats measures loudness", () => {
  const buf = Buffer.alloc(8);
  for (let i = 0; i < 4; i++) buf.writeInt16LE(i % 2 ? -1000 : 1000, i * 2);
  assert.strictEqual(pcmStats(buf).rms, 1000);
});

test("pcmStats handles an empty buffer", () => {
  assert.deepStrictEqual(pcmStats(Buffer.alloc(0)), { durationMs: 0, rms: 0 });
});

test("very short clips are treated as non-speech", () => {
  assert.strictEqual(isTooShortForSpeech(200), true);
  assert.strictEqual(isTooShortForSpeech(1200), false);
});

test("near-silent clips are treated as non-speech", () => {
  assert.strictEqual(isTooQuietForSpeech(40), true);
  assert.strictEqual(isTooQuietForSpeech(165), false);
});

test("a message that is only a stock phrase is dropped", () => {
  assert.strictEqual(isLikelyHallucination("Thank you."), true);
  assert.strictEqual(isLikelyHallucination("THANK YOU!"), true);
  assert.strictEqual(isLikelyHallucination(" you "), true);
  assert.strictEqual(isLikelyHallucination("Thanks for watching!"), true);
});

test("real sentences containing those words are kept", () => {
  assert.strictEqual(isLikelyHallucination("Thank you Nikbot, that was funny"), false);
  assert.strictEqual(isLikelyHallucination("Hej, nej, nej."), false);
});

test("garbled fragments and short random-script lines are flagged", () => {
  const { isLikelyGarble } = require("../lib/transcriptFilter");
  for (const t of ["Ni", "de", "Da.", "Dě.", "이", "완아.", "어?", "마스.", "Лат.", "拜拜", "何の?", "..."]) {
    assert.strictEqual(isLikelyGarble(t), true, t);
  }
});

test("real short lines and Swedish are kept", () => {
  const { isLikelyGarble } = require("../lib/transcriptFilter");
  for (const t of ["No.", "Yo!", "Oh no, bro.", "Damn.", "Hej, nej, nej.", "What?", "Uh-oh."]) {
    assert.strictEqual(isLikelyGarble(t), false, t);
  }
});
