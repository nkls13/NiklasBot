const test = require("node:test");
const assert = require("node:assert/strict");
const {
  formatHelpMessage,
  formatSettingsMessage,
  formatCurrentPromptMessage,
  formatJoinMessage,
  formatPatienceSetMessage,
  formatPromptUpdatedMessage,
} = require("../lib/commandMessages");

test("formatHelpMessage lists every command", () => {
  const message = formatHelpMessage();
  for (const command of ["/joincall", "/leavecall", "/message-nikbot", "/fortnite", "/setpatience", "/setprompt", "/currentprompt", "/settings"]) {
    assert.ok(message.includes(command), `missing ${command}`);
  }
});

test("formatSettingsMessage reports an active voice session", () => {
  const message = formatSettingsMessage({
    lullThresholdMs: 15000,
    voiceLineCount: 7,
    voiceSessionActive: true,
    textMemCount: 4,
  });
  assert.ok(message.includes("Patience before unprompted comment: 15s"));
  assert.ok(message.includes("Voice: 7 lines"));
  assert.ok(message.includes("Text: 4 messages"));
  assert.ok(message.includes("Voice Session:** Active"));
});

test("formatSettingsMessage reports an inactive voice session", () => {
  const message = formatSettingsMessage({
    lullThresholdMs: 9000,
    voiceLineCount: 0,
    voiceSessionActive: false,
    textMemCount: 0,
  });
  assert.ok(message.includes("Voice Session:** Inactive"));
});

test("formatCurrentPromptMessage embeds the given prompt text", () => {
  const message = formatCurrentPromptMessage("Be extra sarcastic today.");
  assert.ok(message.includes("Be extra sarcastic today."));
  assert.ok(message.includes("/setprompt"));
});

test("formatJoinMessage converts lullThresholdMs to seconds", () => {
  const message = formatJoinMessage(9000);
  assert.ok(message.includes("~9s of dead air"));
  assert.ok(message.includes("/leavecall"));
});

test("formatJoinMessage handles a non-round seconds value", () => {
  const message = formatJoinMessage(12500);
  assert.ok(message.includes("~12.5s of dead air"));
});

test("formatPatienceSetMessage reports the configured seconds", () => {
  const message = formatPatienceSetMessage(15);
  assert.ok(message.includes("15s of dead air"));
});

test("formatPromptUpdatedMessage confirms the update", () => {
  const message = formatPromptUpdatedMessage();
  assert.ok(message.includes("Voice personality updated"));
});
