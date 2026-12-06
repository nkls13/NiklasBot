const test = require("node:test");
const assert = require("node:assert/strict");
const { isSilent, formatTranscript, pushTranscriptEntry } = require("../lib/voiceReply");

test("isSilent matches the bare token", () => {
  assert.equal(isSilent("SILENT"), true);
  assert.equal(isSilent("silent"), true);
  assert.equal(isSilent("  Silent  "), true);
});

test("isSilent tolerates trailing punctuation/quotes the model sometimes adds", () => {
  assert.equal(isSilent("Silent."), true);
  assert.equal(isSilent("SILENT!"), true);
  assert.equal(isSilent('"Silent"'), true);
});

test("isSilent rejects an actual reply", () => {
  assert.equal(isSilent("Hey, what's up?"), false);
  assert.equal(isSilent("Silently, he walked away."), false); // contains SILENT but isn't just the token
});

test("formatTranscript joins speaker:text lines in order", () => {
  const transcript = [
    { speaker: "Alice", text: "hey nikbot" },
    { speaker: "Nikbot", text: "what's up" },
  ];
  assert.equal(formatTranscript(transcript), "Alice: hey nikbot\nNikbot: what's up");
});

test("formatTranscript only keeps the most recent maxEntries", () => {
  const transcript = Array.from({ length: 20 }, (_, i) => ({ speaker: "U", text: `line${i}` }));
  const result = formatTranscript(transcript, 3);
  assert.equal(result, "U: line17\nU: line18\nU: line19");
});

test("pushTranscriptEntry appends and trims from the front once over maxLines", () => {
  const transcript = [{ speaker: "A", text: "1" }, { speaker: "A", text: "2" }];
  pushTranscriptEntry(transcript, { speaker: "A", text: "3" }, 2);
  assert.deepEqual(transcript, [{ speaker: "A", text: "2" }, { speaker: "A", text: "3" }]);
});

test("pushTranscriptEntry does not trim while under the limit", () => {
  const transcript = [{ speaker: "A", text: "1" }];
  pushTranscriptEntry(transcript, { speaker: "A", text: "2" }, 5);
  assert.equal(transcript.length, 2);
});

test("newLinesSince returns only human lines after the given time", () => {
  const { newLinesSince } = require("../lib/voiceReply");
  const transcript = [
    { speaker: "fish", text: "hey nikbot", ts: 1 },
    { speaker: "Nikbot", text: "hey fish", ts: 2 },
    { speaker: "kyky", text: "chipotle story", ts: 3 },
    { speaker: "tori", text: "that is strange", ts: 4 },
  ];
  assert.deepEqual(newLinesSince(transcript, 2).map(l => l.speaker), ["kyky", "tori"]);
  assert.deepEqual(newLinesSince(transcript, 4), []);
  assert.equal(newLinesSince(transcript, 0).some(l => l.speaker === "Nikbot"), false);
});

test("trimToLastSentence drops a cut-off trailing fragment", () => {
  const { trimToLastSentence } = require("../lib/voiceReply");
  assert.equal(trimToLastSentence("Nah that's wild. And another thing about the"), "Nah that's wild.");
  assert.equal(trimToLastSentence("One. Two! Three? Four and"), "One. Two! Three?");
});

test("trimToLastSentence keeps text that has no sentence end at all", () => {
  const { trimToLastSentence } = require("../lib/voiceReply");
  assert.equal(trimToLastSentence("bro you said that last week"), "bro you said that last week");
});

test("batchDecision waits while someone is still talking or being transcribed", () => {
  const { batchDecision } = require("../lib/voiceReply");
  assert.equal(batchDecision({ now: 5000, lastLineAt: 1000, firstPendingAt: 1000, busy: true, maxWaitMs: 99999 }), "wait");
});

test("batchDecision waits for a short quiet gap after the last line", () => {
  const { batchDecision } = require("../lib/voiceReply");
  assert.equal(batchDecision({ now: 1500, lastLineAt: 1000, firstPendingAt: 1000, busy: false }), "wait");
  assert.equal(batchDecision({ now: 2300, lastLineAt: 1000, firstPendingAt: 1000, busy: false }), "send");
});

test("batchDecision sends anyway once the max wait is reached, even mid-chatter", () => {
  const { batchDecision } = require("../lib/voiceReply");
  assert.equal(batchDecision({ now: 7100, lastLineAt: 7000, firstPendingAt: 1000, busy: true }), "send");
});
