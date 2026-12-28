const test = require("node:test");
const assert = require("node:assert/strict");
const { getCooldownRemainingMs } = require("../lib/rateLimit");

test("getCooldownRemainingMs is 0 for a never-used sentinel (lastUsedAt 0) once real time has passed it", () => {
  assert.equal(getCooldownRemainingMs(0, 10_000, 5000), 0);
});

test("getCooldownRemainingMs returns the full cooldown right after use", () => {
  assert.equal(getCooldownRemainingMs(10_000, 10_000, 5000), 5000);
});

test("getCooldownRemainingMs returns the partial remainder mid-cooldown", () => {
  assert.equal(getCooldownRemainingMs(10_000, 12_000, 5000), 3000);
});

test("getCooldownRemainingMs returns 0 exactly at the boundary", () => {
  assert.equal(getCooldownRemainingMs(10_000, 15_000, 5000), 0);
});

test("getCooldownRemainingMs clamps to 0 once the cooldown has fully elapsed", () => {
  assert.equal(getCooldownRemainingMs(10_000, 20_000, 5000), 0);
});
