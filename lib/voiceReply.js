// Pure helpers for the ambient voice-reply loop — no Discord/fs/network
// dependency, so they're unit testable on their own.

const SILENT_TOKEN = "SILENT";

// The model is told to reply with exactly this token when it has nothing to
// add. Tolerate trailing punctuation/quotes it sometimes appends anyway.
function isSilent(reply) {
  return reply.trim().replace(/^[."'`]+|[.!"'`]+$/g, "").toUpperCase() === SILENT_TOKEN;
}

function formatTranscript(transcript, maxEntries = 16) {
  return transcript.slice(-maxEntries).map(l => `${l.speaker}: ${l.text}`).join("\n");
}

// Appends in place and trims from the front once over maxLines — shared by
// both human utterances and Nikbot's own recorded replies.
function pushTranscriptEntry(transcript, entry, maxLines) {
  transcript.push(entry);
  if (transcript.length > maxLines) {
    transcript.splice(0, transcript.length - maxLines);
  }
}

// Human lines that arrived after `sinceTs` — what Nikbot hasn't reacted to
// yet. Its own lines are excluded so it never "responds" to itself.
function newLinesSince(transcript, sinceTs, botName = "Nikbot") {
  return transcript.filter(l => l.ts > sinceTs && l.speaker !== botName);
}

// When a voice reply hits the length cap it stops mid-sentence; speaking that
// sounds broken. Cut back to the last complete sentence if there is one.
function trimToLastSentence(text) {
  const match = text.match(/^[\s\S]*[.!?](?=\s|$)/);
  return match ? match[0].trim() : text.trim();
}

// Batching: when several people talk at once, wait for the burst to settle and
// send everything as ONE prompt for ONE reply, instead of replying to each
// line individually. "Settled" = nobody is mid-sentence, no clip is still
// being transcribed, and nothing new arrived for quietMs. maxWaitMs stops
// constant chatter from delaying a reply forever.
const BATCH_QUIET_MS = 1200;
const BATCH_MAX_WAIT_MS = 6000;

function batchDecision({ now, lastLineAt, firstPendingAt, busy, quietMs = BATCH_QUIET_MS, maxWaitMs = BATCH_MAX_WAIT_MS }) {
  if (firstPendingAt && now - firstPendingAt >= maxWaitMs) return "send";
  if (busy) return "wait";
  return now - lastLineAt >= quietMs ? "send" : "wait";
}

module.exports = {
  SILENT_TOKEN, isSilent, formatTranscript, pushTranscriptEntry, newLinesSince, trimToLastSentence,
  BATCH_QUIET_MS, BATCH_MAX_WAIT_MS, batchDecision,
};
