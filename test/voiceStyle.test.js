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

test("tags in the middle of a reply become ordered steps and are never spoken", () => {
  const { parseReplySegments } = require("../lib/voiceStyle");
  const segs = parseReplySegments(
    "bet, here's one. [sfx: airhorn] [voice: onyx | style: dramatic] boom. [sfx: rimshot] okay that one was criminal. [sfx: sad_trombone]"
  );
  assert.deepEqual(segs.map(s => s.type), ["text", "sfx", "voice", "text", "sfx", "text", "sfx"]);
  assert.equal(segs[0].text, "bet, here's one.");
  assert.equal(segs[1].name, "airhorn");
  assert.equal(segs[2].directive.voice, "onyx");
  assert.equal(segs[2].directive.style, "dramatic");
  assert.equal(segs[3].text, "boom.");
  assert.equal(segs[6].name, "sad_trombone");
  assert.ok(segs.filter(s => s.type === "text").every(s => !s.text.includes("[")));
});

test("a plain reply is one text segment", () => {
  const { parseReplySegments } = require("../lib/voiceStyle");
  assert.deepEqual(parseReplySegments("Yo what's good"), [{ type: "text", text: "Yo what's good" }]);
});

test("a tag cut off by the length cap is dropped, not spoken", () => {
  const { parseReplySegments } = require("../lib/voiceStyle");
  assert.deepEqual(parseReplySegments("Nice one. [sfx: air"), [{ type: "text", text: "Nice one." }]);
});
