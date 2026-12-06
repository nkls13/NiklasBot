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

const ANY_TAG = /\[\s*(?:voice|style|sfx|sound)\s*:[^\]]*\]/gi;

// Splits a reply into an ordered list of things to do, so tags work anywhere
// in the reply, not just at the start:
//   "bet. [sfx: airhorn] [voice: onyx] boom."
//   → [{type:"text","bet."}, {type:"sfx",name:"airhorn"}, {type:"voice",directive}, {type:"text","boom."}]
// Tags are never part of a text segment, so they're never spoken. A tag cut
// off by the length cap ("[sfx: air") is dropped.
function parseReplySegments(reply) {
  const cleaned = reply.replace(/\[[^\]]*$/, "");
  const segments = [];
  const pushText = (t) => {
    const text = t.replace(/\s+/g, " ").trim();
    if (text) segments.push({ type: "text", text });
  };

  let last = 0;
  for (const match of cleaned.matchAll(ANY_TAG)) {
    pushText(cleaned.slice(last, match.index));
    last = match.index + match[0].length;

    const d = parseVoiceDirective(match[0]);
    if (d.voice || d.style !== undefined || d.reset) {
      segments.push({ type: "voice", directive: { voice: d.voice, style: d.style, reset: d.reset } });
    }
    if (d.sfx) segments.push({ type: "sfx", name: d.sfx });
  }
  pushText(cleaned.slice(last));
  return segments;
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

module.exports = { VOICES, DEFAULT_VOICE, parseVoiceDirective, parseReplySegments, applyVoiceDirective };
