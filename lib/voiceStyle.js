// Lets Nikbot change how its own voice sounds. The model starts a reply with
// a tag like "[voice: onyx | style: deep movie-trailer narrator]"; this pulls
// the tag off (it's never spoken) and returns the new voice settings.
// Pure logic, no network — unit tested.

// Voices supported by gpt-4o-mini-tts (all verified on 2026-12-05).
const VOICES = [
  "alloy", "ash", "ballad", "coral", "echo", "fable", "nova",
  "onyx", "sage", "shimmer", "verse", "marin", "cedar",
];
const DEFAULT_VOICE = "alloy";
const MAX_STYLE_LENGTH = 300;

// One leading tag such as "[voice: onyx | style: pirate]" or "[sfx: airhorn]".
const TAG = /^\s*\[\s*(?:voice|style|sfx|sound)\s*:[^\]]*\]\s*/i;

// Returns { text, voice?, style?, reset?, sfx? }. Reads every tag at the start
// of the reply (any order). voice/style are only set when valid;
// "default"/"normal"/"reset" restores the default voice. sfx is the raw sound
// name — the caller checks it against the sounds it actually has.
function parseVoiceDirective(reply) {
  const result = { text: reply };
  let rest = reply;
  let match;

  while ((match = rest.match(TAG))) {
    rest = rest.slice(match[0].length);
    const inner = match[0].trim().slice(1, -1);

    for (const part of inner.split("|")) {
      const m = part.match(/^\s*(voice|style|sfx|sound)\s*:\s*(.*?)\s*$/i);
      if (!m) continue;
      const key = m[1].toLowerCase();
      const value = m[2];
      if (key === "sfx" || key === "sound") {
        if (value) result.sfx = value.toLowerCase().replace(/\s+/g, "_");
      } else if (/^(default|normal|reset)$/i.test(value)) {
        result.reset = true;
      } else if (key === "voice" && VOICES.includes(value.toLowerCase())) {
        result.voice = value.toLowerCase();
      } else if (key === "style" && value) {
        result.style = value.slice(0, MAX_STYLE_LENGTH);
      }
    }
  }

  result.text = rest.trim();
  return result;
}

// Applies a parsed directive to the current { voice, style } and returns the
// new settings.
function applyVoiceDirective(current, directive) {
  if (directive.reset) return { voice: DEFAULT_VOICE, style: "" };
  return {
    voice: directive.voice || current.voice,
    style: directive.style !== undefined ? directive.style : current.style,
  };
}

module.exports = { VOICES, DEFAULT_VOICE, parseVoiceDirective, applyVoiceDirective };
