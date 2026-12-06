const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseVoiceDirective, applyVoiceDirective, DEFAULT_VOICE } = require("../lib/voiceStyle");

test("a reply without a tag is unchanged", () => {
  assert.deepEqual(parseVoiceDirective("Yo what's good"), { text: "Yo what's good" });
});

test("voice and style are pulled off and never spoken", () => {
  const d = parseVoiceDirective("[voice: onyx | style: deep movie-trailer narrator] In a world... with no mop.");
  assert.equal(d.text, "In a world... with no mop.");
  assert.equal(d.voice, "onyx");
  assert.equal(d.style, "deep movie-trailer narrator");
});

test("style alone keeps the current voice", () => {
  const d = parseVoiceDirective("[style: talk like a pirate] Arr");
  assert.equal(d.voice, undefined);
  assert.deepEqual(applyVoiceDirective({ voice: "ash", style: "" }, d), { voice: "ash", style: "talk like a pirate" });
});

test("an unknown voice name is ignored but the tag is still removed", () => {
  const d = parseVoiceDirective("[voice: morgan freeman] Hello");
  assert.equal(d.text, "Hello");
  assert.equal(d.voice, undefined);
});

test("default resets voice and style", () => {
  const d = parseVoiceDirective("[voice: default] Back to normal");
  assert.deepEqual(applyVoiceDirective({ voice: "onyx", style: "pirate" }, d), { voice: DEFAULT_VOICE, style: "" });
});

test("voice names are case-insensitive", () => {
  assert.equal(parseVoiceDirective("[Voice: ONYX] hi").voice, "onyx");
});

test("a sound effect tag is pulled off and reported", () => {
  const d = parseVoiceDirective("[sfx: sad trombone] Kenobie threw the lead.");
  assert.equal(d.sfx, "sad_trombone");
  assert.equal(d.text, "Kenobie threw the lead.");
});

test("voice and sfx tags can be combined in any order", () => {
  const d = parseVoiceDirective("[sfx: airhorn] [voice: onyx | style: hype man] LET'S GO");
  assert.equal(d.sfx, "airhorn");
  assert.equal(d.voice, "onyx");
  assert.equal(d.style, "hype man");
  assert.equal(d.text, "LET'S GO");
});

test("a reply can be just a sound effect", () => {
  const d = parseVoiceDirective("[sfx: rimshot]");
  assert.equal(d.sfx, "rimshot");
  assert.equal(d.text, "");
});
