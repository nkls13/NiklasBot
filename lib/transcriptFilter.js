// Pure helpers for rejecting non-speech before/after transcription — no
// Discord/fs/network dependency, so they're unit testable on their own.
//
// Whisper is known to "hallucinate" stock phrases ("Thank you.", "Thanks for
// watching!", a lone "you") when fed a clip that's mostly breath, clicks or
// background noise. Discord's speaking events fire on those sounds too, so
// without a filter Nikbot keeps hearing people thank it when they didn't.

// Raw PCM from the Opus decoder: 48 kHz, 2 channels, signed 16-bit LE.
const BYTES_PER_MS = (48000 * 2 * 2) / 1000;

const MIN_SPEECH_MS = 500; // shorter clips are skipped before transcription

// RMS loudness below this is breath/hiss/mic-gate noise, not speech. From a
// live 8-person call (2026-12-04): Whisper's fake "Thank you."s came from
// clips at 4–77, the quietest real speech was ~165. Kept low so quiet
// talkers aren't cut.
const MIN_SPEECH_RMS = 100;

const HALLUCINATION_PHRASES = new Set([
  "thank you",
  "thank you very much",
  "thank you so much",
  "thanks",
  "thanks for watching",
  "thank you for watching",
  "thanks for watching and see you next time",
  "please subscribe",
  "you",
  "bye",
  "bye bye",
  "okay",
  "ok",
  "hmm",
  "uh",
  "um",
  "so",
  "tack",
  "tack för att du tittade",
  "tack för att ni tittade",
]);

// Length (ms) and RMS loudness (0–32768) of a raw PCM buffer.
function pcmStats(buffer) {
  const samples = Math.floor(buffer.length / 2);
  let sumSquares = 0;
  for (let i = 0; i < samples; i++) {
    const s = buffer.readInt16LE(i * 2);
    sumSquares += s * s;
  }
  return {
    durationMs: Math.round(buffer.length / BYTES_PER_MS),
    rms: samples ? Math.round(Math.sqrt(sumSquares / samples)) : 0,
  };
}

function isTooShortForSpeech(durationMs) {
  return durationMs < MIN_SPEECH_MS;
}

function isTooQuietForSpeech(rms) {
  return rms < MIN_SPEECH_RMS;
}

function normalize(text) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

// True when the whole transcript is just one of Whisper's stock filler
// phrases ("Thank you." on its own). Anything with more words is kept.
function isLikelyHallucination(text) {
  return HALLUCINATION_PHRASES.has(normalize(text));
}

// Short real English words that are still worth keeping (an answer like "no").
const SHORT_REAL_WORDS = new Set(["no", "yo", "oh", "hi", "ya", "ay", "go", "ow"]);

// Garbled mis-hearings: the transcriber turns mumbles and noise into 1–2
// letter fragments ("Ni", "Da.", "Dě.") or a word or two in a random
// non-Latin script ("이", "완아.", "어?", "Лат."). The bot used to react to
// these ("you're just doing spell spam now"). Latin text with accents
// (Swedish å/ä/ö, etc.) is not affected.
function isLikelyGarble(text) {
  const letters = (text.match(/\p{L}/gu) || []).join("");
  if (letters.length === 0) return true;
  if (letters.length <= 2 && !SHORT_REAL_WORDS.has(letters.toLowerCase())) return true;

  const hasLatin = /\p{Script=Latin}/u.test(text);
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return !hasLatin && words <= 3;
}

module.exports = {
  isLikelyGarble,
  MIN_SPEECH_MS,
  MIN_SPEECH_RMS,
  pcmStats,
  isTooShortForSpeech,
  isTooQuietForSpeech,
  isLikelyHallucination,
};
