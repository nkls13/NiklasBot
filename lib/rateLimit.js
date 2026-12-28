// Pure cooldown-remaining calculation for rate-limited commands (e.g.
// /message-nikbot) — split out so the math is unit testable without a clock
// or a real Map of timestamps.

function getCooldownRemainingMs(lastUsedAt, now, cooldownMs) {
  return Math.max(0, cooldownMs - (now - lastUsedAt));
}

module.exports = { getCooldownRemainingMs };
