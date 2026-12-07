const test = require("node:test");
const assert = require("node:assert/strict");
const { SLASH_COMMANDS } = require("../lib/slashCommands");

// Discord's own constraints on command/option names and descriptions —
// catching a violation here beats finding out via a rejected API call.
const NAME_RE = /^[a-z0-9_-]{1,32}$/;

test("every command name is unique", () => {
  const names = SLASH_COMMANDS.map((c) => c.name);
  assert.equal(new Set(names).size, names.length);
});

test("every command/option name is lowercase, 1-32 chars, no spaces", () => {
  for (const command of SLASH_COMMANDS) {
    assert.match(command.name, NAME_RE, `bad command name: ${command.name}`);
    for (const option of command.options || []) {
      assert.match(option.name, NAME_RE, `bad option name: ${command.name}.${option.name}`);
    }
  }
});

test("every command and option has a non-empty description under 100 chars", () => {
  for (const command of SLASH_COMMANDS) {
    assert.ok(command.description && command.description.length <= 100, command.name);
    for (const option of command.options || []) {
      assert.ok(option.description && option.description.length <= 100, `${command.name}.${option.name}`);
    }
  }
});

test("integer options with a min/max have min_value <= max_value", () => {
  for (const command of SLASH_COMMANDS) {
    for (const option of command.options || []) {
      if (option.min_value !== undefined && option.max_value !== undefined) {
        assert.ok(option.min_value <= option.max_value, `${command.name}.${option.name}`);
      }
    }
  }
});

test("setpatience accepts the 3-60 second range index.js documents", () => {
  const setpatience = SLASH_COMMANDS.find((c) => c.name === "setpatience");
  const seconds = setpatience.options.find((o) => o.name === "seconds");
  assert.equal(seconds.min_value, 3);
  assert.equal(seconds.max_value, 60);
});
