require("dotenv").config();
const { Client, GatewayIntentBits } = require("discord.js");
const {
  joinVoiceChannel,
  getVoiceConnection,
  VoiceConnectionStatus,
  entersState,
  EndBehaviorType,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus
} = require("@discordjs/voice");
const fs = require("fs");
const { exec } = require("child_process");
const path = require("path");
const prism = require("prism-media");

// Opus decoder that drops a corrupt packet instead of erroring. A single bad
// packet from Discord ("Decode error: Invalid packet") used to emit an
// unhandled 'error' and crash the whole bot.
class TolerantOpusDecoder extends prism.opus.Decoder {
  _decode(buffer) {
    try {
      return super._decode(buffer);
    } catch {
      return Buffer.alloc(0);
    }
  }
}
const ffmpeg = require("fluent-ffmpeg");
const ffmpegPath = require("ffmpeg-static");
process.env.FFMPEG_PATH = ffmpegPath; // prism-media / @discordjs/voice use this env var to find ffmpeg

const OpenAI = require("openai");
const { resolveSettings } = require("./lib/settings");
const { SILENT_TOKEN, isSilent, formatTranscript, pushTranscriptEntry, newLinesSince, trimToLastSentence, batchDecision } = require("./lib/voiceReply");
const { pcmStats, isTooShortForSpeech, isTooQuietForSpeech, isLikelyHallucination, isLikelyGarble } = require("./lib/transcriptFilter");
const { DEFAULT_VOICE, parseReplySegments, applyVoiceDirective } = require("./lib/voiceStyle");

// OpenAI handles everything: replies (CHAT_MODEL), transcription and TTS.
// Groq's free tier was dropped — its per-minute limits broke busy calls
// (see DECISIONS.md, 2026-12-04).
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const CHAT_MODEL = "gpt-5.4-mini";
// Fast, non-reasoning replies: voice needs low latency more than deep thought.
const CHAT_OPTIONS = { model: CHAT_MODEL, reasoning_effort: "none" };
// Hard ceiling on spoken replies (~2 short sentences, ~6s of speech). In a
// live call, replies of 9–14s turned into lectures. Text chat is uncapped.
// A little headroom for the optional [voice: … | style: …] tag.
const VOICE_MAX_TOKENS = 80;

// gpt-4o-mini-tts takes free-text speaking instructions, so Nikbot can change
// its own voice and delivery mid-call (lib/voiceStyle.js).
const TTS_MODEL = "gpt-4o-mini-tts";
const BASE_SPEAKING_STYLE = "Speak casually and naturally, like a friend chatting in a Discord voice call. Relaxed, quick, not like an announcer.";

ffmpeg.setFfmpegPath(ffmpegPath);

// Ensure audio directory exists for Oracle VM compatibility
if (!fs.existsSync('audio')) {
  fs.mkdirSync('audio', { recursive: true });
  console.log('📁 Created audio directory');
}

function safeFileOperation(operation, errorMessage) {
  try {
    return operation();
  } catch (error) {
    console.error(errorMessage, error);
    return null;
  }
}

function safeDeleteFile(filePath, description) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      console.log(`🗑️ Cleaned up ${description}: ${filePath}`);
    }
  } catch (error) {
    console.error(`❌ Failed to delete ${description}:`, error);
  }
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.MessageContent
  ],
});

let SYSTEM_PROMPT = fs.readFileSync("prompt.txt", "utf-8").trim();
let CHANGING_PROMPT = fs.readFileSync("changingPrompt.txt", "utf-8").trim();
let TEXT_SYSTEM_PROMPT = fs.readFileSync("textPrompt.txt", "utf-8").trim();

// --- Per-guild prompts ---
const guildChangingPrompts = new Map();

function loadGuildPrompts() {
  try {
    if (fs.existsSync("guildPrompts.json")) {
      const saved = JSON.parse(fs.readFileSync("guildPrompts.json", "utf-8"));
      for (const [guildId, prompt] of Object.entries(saved)) {
        guildChangingPrompts.set(guildId, prompt);
      }
      console.log(`📝 Loaded ${Object.keys(saved).length} guild-specific prompts`);
    }
  } catch (error) {
    console.error("❌ Failed to load guild prompts:", error.message);
  }
}

function saveGuildPrompts() {
  try {
    fs.writeFileSync("guildPrompts.json", JSON.stringify(Object.fromEntries(guildChangingPrompts), null, 2));
  } catch (error) {
    console.error("❌ Failed to save guild prompts:", error.message);
  }
}

// --- Per-guild settings ---
// lullThresholdMs: how long the whole channel must be quiet before Nikbot
// considers chiming in unprompted. Being directly addressed bypasses this.
// Default-filling logic lives in lib/settings.js so it's unit testable.
const guildSettings = new Map();

function getGuildSettings(guildId) {
  return resolveSettings(guildSettings.get(guildId));
}

function setGuildSetting(guildId, key, value) {
  const current = getGuildSettings(guildId);
  guildSettings.set(guildId, { ...current, [key]: value });
  saveGuildSettings();
}

function loadGuildSettings() {
  try {
    if (fs.existsSync("guildSettings.json")) {
      const saved = JSON.parse(fs.readFileSync("guildSettings.json", "utf-8"));
      for (const [guildId, s] of Object.entries(saved)) {
        guildSettings.set(guildId, s); // getGuildSettings() fills in defaults on read
      }
      console.log(`⚙️ Loaded settings for ${Object.keys(saved).length} guilds`);
    }
  } catch (error) {
    console.error("❌ Failed to load guild settings:", error.message);
  }
}

function saveGuildSettings() {
  try {
    fs.writeFileSync("guildSettings.json", JSON.stringify(Object.fromEntries(guildSettings), null, 2));
  } catch (error) {
    console.error("❌ Failed to save guild settings:", error.message);
  }
}

loadGuildPrompts();
loadGuildSettings();

// Periodic cleanup of orphaned audio files (Oracle VM safety)
setInterval(() => {
  try {
    if (fs.existsSync('audio')) {
      const files = fs.readdirSync('audio');
      const now = Date.now();
      const maxAge = 5 * 60 * 1000;
      files.forEach(file => {
        const filePath = path.join('audio', file);
        const stats = fs.statSync(filePath);
        if (now - stats.mtime.getTime() > maxAge) {
          safeDeleteFile(filePath, "orphaned audio file");
        }
      });
    }
  } catch (error) {
    console.error("❌ Cleanup error:", error);
  }
}, 10 * 60 * 1000);

// --- Voice session state ---
// One entry per guild currently in a call. Replaces the old fixed-interval
// recording loop: listening is continuous and event-driven instead.
const voiceSessions = new Map();
const textMemory = new Map();
const textCooldowns = new Map(); // userId -> last used timestamp

const TEXT_COOLDOWN_MS = 5000;
const PER_USER_SILENCE_MS = 1300;   // pause length that ends one person's utterance
const LULL_CHECK_INTERVAL_MS = 2000; // how often to check for dead air
const AMBIENT_COOLDOWN_MS = 25000;  // minimum gap between two unprompted comments
const TRANSCRIPT_MAX_LINES = 40;    // rolling transcript kept per session (human lines + Nikbot's own)

function createVoiceSession(connection) {
  return {
    connection,
    transcript: [],            // { speaker, text, ts }
    speakingUsers: new Set(),  // userIds currently talking right now
    activeRecordings: new Set(), // userIds mid-utterance capture
    lastActivityAt: Date.now(),
    lastAmbientAt: 0,
    lastConsideredTs: 0,       // newest human line the model has already seen
    processing: false,
    pendingReply: false,       // a line arrived while busy — run again after
    transcribing: 0,           // clips finished recording but not yet transcribed
    lastLineAt: 0,             // when the newest human line landed
    firstPendingAt: 0,         // when the oldest not-yet-answered line landed
    batchTimer: null,          // waits for a burst of talk to settle
    voiceSettings: { voice: DEFAULT_VOICE, style: "" }, // Nikbot can change these itself
    ttsPlayer: null,
    lullWatcher: null,
  };
}

function teardownVoiceSession(guildId) {
  const session = voiceSessions.get(guildId);
  if (session?.lullWatcher) clearInterval(session.lullWatcher);
  if (session?.batchTimer) clearTimeout(session.batchTimer);
  voiceSessions.delete(guildId);
}

// messageCreate is only used to handle the "stop" keyword
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  const guildId = message.guild?.id;

  if (/stop/i.test(message.content) && voiceSessions.has(guildId)) {
    teardownVoiceSession(guildId);

    const connection = getVoiceConnection(guildId);
    if (connection) connection.destroy();

    message.channel.send("Stopped listening and left the voice channel. Voice memory cleared.");
  }
});

// Starts continuous listening for a guild's call: every user's speech is
// captured as its own utterance (no fixed window), transcribed as soon as
// they pause, and fed into one of two reply triggers — direct address
// (immediate) or dead-air ambient commentary (patient). Nikbot is allowed to
// talk over people and isn't cut off when they speak (DECISIONS.md, 2026-12-01).
function startListening(connection, guildId) {
  try { CHANGING_PROMPT = fs.readFileSync("changingPrompt.txt", "utf-8").trim(); } catch {}

  const session = createVoiceSession(connection);
  voiceSessions.set(guildId, session);

  const receiver = connection.receiver;

  receiver.speaking.on("start", (userId) => {
    session.speakingUsers.add(userId);
    session.lastActivityAt = Date.now();

    // No barge-in: Nikbot is allowed to interrupt and keeps talking even if
    // someone else starts speaking (see DECISIONS.md, 2026-12-01).

    if (session.activeRecordings.has(userId)) return; // already capturing this person
    beginUserRecording(guildId, userId).catch(e => console.error("beginUserRecording error:", e));
  });

  receiver.speaking.on("end", (userId) => {
    session.speakingUsers.delete(userId);
  });

  session.lullWatcher = setInterval(() => {
    checkForLull(guildId).catch(e => console.error("checkForLull error:", e));
  }, LULL_CHECK_INTERVAL_MS);

  console.log(`✅ Listening continuously in guild ${guildId}`);
}

async function beginUserRecording(guildId, userId) {
  const session = voiceSessions.get(guildId);
  if (!session) return;
  session.activeRecordings.add(userId);

  let username = userId;
  let displayName = userId;
  try {
    const user = await client.users.fetch(userId);
    username = user.username;
    displayName = user.globalName || user.username;
    const member = await client.guilds.cache.get(guildId)?.members.fetch(userId);
    if (member?.displayName) displayName = member.displayName;
  } catch (e) {
    console.error(`Could not fetch username for ${userId}:`, e.message);
  }
  // The transcript uses the server display name (what friends actually call
  // each other); usernames only for file names and logs.
  session.displayNames = session.displayNames || new Map();
  session.displayNames.set(username, displayName);

  const pcmPath = `audio/${username}-${Date.now()}.pcm`;
  const fileStream = fs.createWriteStream(pcmPath);
  const opusDecoder = new TolerantOpusDecoder({ rate: 48000, channels: 2, frameSize: 960 });

  const userStream = session.connection.receiver.subscribe(userId, {
    end: { behavior: EndBehaviorType.AfterSilence, duration: PER_USER_SILENCE_MS },
  });

  userStream.pipe(opusDecoder).pipe(fileStream);

  // Any other stream error ends just this clip (keeping what was captured)
  // instead of crashing the bot or leaving the user stuck as "recording".
  const onStreamError = (where) => (err) => {
    console.error(`⚠️ Audio ${where} error for ${username}: ${err.message}`);
    userStream.unpipe(opusDecoder);
    opusDecoder.unpipe(fileStream);
    if (!fileStream.writableEnded) fileStream.end();
  };
  userStream.on("error", onStreamError("receive"));
  opusDecoder.on("error", onStreamError("decode"));
  fileStream.on("error", (err) => {
    console.error(`⚠️ Audio file error for ${username}: ${err.message}`);
    session.activeRecordings.delete(userId);
  });

  fileStream.on("finish", () => {
    session.activeRecordings.delete(userId);
    session.transcribing++;
    finalizeUtterance(guildId, username, pcmPath)
      .catch(e => console.error("finalizeUtterance error:", e))
      .finally(() => { session.transcribing = Math.max(0, session.transcribing - 1); });
  });
}

async function finalizeUtterance(guildId, username, pcmPath) {
  const wavPath = pcmPath.replace(".pcm", ".wav");

  // Skip clips too short or too quiet to be real speech (breaths, clicks,
  // hiss) — Whisper invents phrases like "Thank you." for these, and every
  // skipped clip is one less paid transcription call.
  let durationMs = 0;
  let rms = 0;
  try {
    const stats = pcmStats(fs.readFileSync(pcmPath));
    durationMs = stats.durationMs;
    rms = stats.rms;
    console.log(`🎙️ Clip from ${username}: ${stats.durationMs}ms, loudness ${stats.rms}`);
  } catch {}
  if (isTooShortForSpeech(durationMs) || isTooQuietForSpeech(rms)) {
    const why = isTooShortForSpeech(durationMs) ? "too short" : "too quiet";
    console.log(`⏭️ Skipped ${username}: ${why} to be speech`);
    safeDeleteFile(pcmPath, "non-speech PCM file");
    return;
  }

  const converted = await new Promise((resolve) => {
    exec(`"${ffmpegPath}" -y -f s16le -ar 48000 -ac 2 -i "${pcmPath}" -ar 16000 -ac 1 "${wavPath}"`, (err) => {
      resolve(!err && fs.existsSync(wavPath));
    });
  });

  if (!converted) {
    console.error(`FFmpeg failed for ${username}`);
    safeDeleteFile(wavPath, "failed WAV file");
    safeDeleteFile(pcmPath, "failed PCM file");
    return;
  }

  let text = "";
  try {
    text = await transcribeAudio(wavPath);
  } catch (e) {
    console.error(`Transcription failed for ${username}:`, e.message);
  } finally {
    safeDeleteFile(wavPath, "processed WAV file");
    safeDeleteFile(pcmPath, "processed PCM file");
  }

  text = text.trim();
  if (!text) return;
  if (isLikelyHallucination(text)) {
    console.log(`⏭️ Ignored filler-only message from ${username}: "${text}"`);
    return;
  }
  if (isLikelyGarble(text)) {
    console.log(`⏭️ Ignored garbled mis-hearing from ${username}: "${text}"`);
    return;
  }
  console.log(`Transcribed ${username}: "${text}"`);

  const session = voiceSessions.get(guildId);
  if (!session) return; // session ended while we were transcribing

  const speaker = session.displayNames?.get(username) || username;
  const now = Date.now();
  pushTranscriptEntry(session.transcript, { speaker, text, ts: now }, TRANSCRIPT_MAX_LINES);
  session.lastActivityAt = now;
  session.lastLineAt = now;
  if (!session.firstPendingAt) session.firstPendingAt = now;

  scheduleBatchedReply(guildId);
}

// Instead of replying to each line individually, wait until the burst of
// talk settles (nobody mid-sentence, no clip still being transcribed, a short
// quiet gap) and send everything said in it as ONE prompt for ONE reply.
// Re-checks itself every 300ms, so it never needs another event to fire.
function scheduleBatchedReply(guildId) {
  const session = voiceSessions.get(guildId);
  if (!session) return;
  if (session.batchTimer) clearTimeout(session.batchTimer);

  session.batchTimer = setTimeout(() => {
    session.batchTimer = null;
    if (voiceSessions.get(guildId) !== session) return;

    const busy = session.activeRecordings.size > 0 || session.transcribing > 0;
    const decision = batchDecision({
      now: Date.now(),
      lastLineAt: session.lastLineAt,
      firstPendingAt: session.firstPendingAt,
      busy,
    });

    if (decision === "wait") {
      scheduleBatchedReply(guildId);
      return;
    }
    maybeRespondToAddress(guildId).catch(e => console.error("maybeRespondToAddress error:", e));
  }, 300);
}

// Records what Nikbot said back into the same rolling transcript everything
// else lives in, so its own prior remarks are part of the context for the
// next call — no separate chat-history store to keep in sync.
function recordOwnReply(session, text) {
  pushTranscriptEntry(session.transcript, { speaker: "Nikbot", text, ts: Date.now() }, TRANSCRIPT_MAX_LINES);
}

// Single model call shared by both reply triggers — situationNote tells the
// model which mode it's in (addressed vs. ambient) and that SILENT is a
// valid, expected answer. The rolling transcript (human speech + Nikbot's
// own past replies) is the only context — no separate memory store.
async function callVoiceModel(guildId, situationNote) {
  const session = voiceSessions.get(guildId);
  const guildChangingPrompt = guildChangingPrompts.get(guildId) || CHANGING_PROMPT;
  const systemPrompt = guildChangingPrompt
    ? `${SYSTEM_PROMPT}\n\nExtra style instructions for this server:\n${guildChangingPrompt}`
    : SYSTEM_PROMPT;

  const people = getCallMembers(session);
  const peopleNote = people.length
    ? `People in the call right now (${people.length}): ${people.join(", ")}`
    : "";
  const { voice, style } = session.voiceSettings;
  const voiceNote = `Your current voice: ${voice}${style ? `, style: "${style}"` : " (normal style)"}`;
  const sounds = listSoundEffects();
  const soundsNote = sounds.size
    ? `Sound effects you can play: ${[...sounds.keys()].join(", ")}`
    : "Sound effects you can play: none right now";

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: `${peopleNote}\n${voiceNote}\n${soundsNote}\n\nRecent conversation:\n${formatTranscript(session.transcript)}\n\n${situationNote}` }
  ];

  const response = await openai.chat.completions.create({
    ...CHAT_OPTIONS,
    messages,
    max_completion_tokens: VOICE_MAX_TOKENS,
  });

  const choice = response.choices[0];
  let reply = (choice.message.content || "").trim().replace(/^Nikbot:\s*/i, '');

  if (choice.finish_reason === "length") {
    console.log("✂️ Voice reply hit the length cap, trimming to last full sentence");
    reply = trimToLastSentence(reply);
  }

  // Tags can appear anywhere ("bet. [sfx: airhorn] [voice: onyx] boom."), so
  // the reply becomes an ordered list of steps: speak / play sound / change
  // voice. Tags are never spoken. Unknown sound names are dropped here.
  const segments = parseReplySegments(reply).filter(seg => {
    if (seg.type !== "sfx") return true;
    seg.path = sounds.get(seg.name);
    if (!seg.path) console.log(`🔕 Asked for unknown sound effect "${seg.name}", skipping it`);
    return Boolean(seg.path);
  });
  return { segments };
}

// Shared by both reply triggers: runs the reply's steps in order (speak,
// play a sound, change voice) and records it in the transcript. Returns
// false if there was nothing to say or play.
async function deliverReply(guildId, session, result, label) {
  const segments = result.segments.filter(seg => !(seg.type === "text" && isSilent(seg.text)));
  if (!segments.some(seg => seg.type === "text" || seg.type === "sfx")) {
    // Nothing audible — but still honor a bare voice change.
    for (const seg of segments) applyVoiceSegment(session, seg);
    return false;
  }

  const summary = segments.map(seg =>
    seg.type === "text" ? seg.text
      : seg.type === "sfx" ? `*plays ${seg.name} sound*`
      : `*switches voice*`
  ).join(" ");
  console.log(`AI response (${label}): "${summary}"`);
  recordOwnReply(session, summary);

  for (const seg of segments) {
    if (voiceSessions.get(guildId) !== session) break; // left the call mid-reply
    if (seg.type === "voice") applyVoiceSegment(session, seg);
    else if (seg.type === "sfx") await speakWhenClear(guildId, "", seg.path);
    else await speakWhenClear(guildId, seg.text);
  }
  return true;
}

function applyVoiceSegment(session, seg) {
  if (seg.type !== "voice") return;
  session.voiceSettings = applyVoiceDirective(session.voiceSettings, seg.directive);
  const { voice, style } = session.voiceSettings;
  console.log(`🎭 Voice changed: ${voice}${style ? ` — "${style}"` : " (normal style)"}`);
}

// Display names (and usernames) of the humans in Nikbot's voice channel.
function getCallMembers(session) {
  try {
    const channel = client.channels.cache.get(session.connection.joinConfig.channelId);
    if (!channel?.members) return [];
    return [...channel.members.values()]
      .filter(m => !m.user.bot)
      .map(m => m.displayName);
  } catch {
    return [];
  }
}

// Runs after the current reply finishes if anything was said meanwhile, so
// lines spoken while Nikbot was thinking/talking are never just dropped.
function finishProcessing(guildId, session) {
  session.processing = false;
  if (session.pendingReply && voiceSessions.get(guildId) === session) {
    session.pendingReply = false;
    scheduleBatchedReply(guildId);
  }
}

// Runs once per settled burst of talk (see scheduleBatchedReply). Shows the
// model exactly which lines are new since it last looked — possibly several
// people at once — so it gives one reply covering all of them.
async function maybeRespondToAddress(guildId) {
  const session = voiceSessions.get(guildId);
  if (!session) return;
  if (session.processing) {
    session.pendingReply = true;
    return;
  }

  const newLines = newLinesSince(session.transcript, session.lastConsideredTs);
  if (newLines.length === 0) return;
  session.lastConsideredTs = newLines[newLines.length - 1].ts;
  session.firstPendingAt = 0;
  if (newLines.length > 1) console.log(`🧺 Batched ${newLines.length} lines into one prompt`);

  session.processing = true;
  try {
    const reply = await callVoiceModel(
      guildId,
      `NEW since you last spoke or decided to stay quiet (${newLines.length} line${newLines.length > 1 ? "s" : ""}, ` +
      `possibly several people talking at once):\n${formatTranscript(newLines)}\n\n` +
      `Give ONE reply that covers this whole moment — not one per line. Everything earlier has ` +
      `already been handled, so don't answer it again. If anyone here is talking to you or asking ` +
      `you something, answer them (several people in one reply if needed). Otherwise, jump in only ` +
      `if a friend in the call naturally would; small reactions like "uh-oh", "damn" or "mhm" ` +
      `usually don't need a reply. If there's nothing worth saying, reply with exactly ` +
      `"${SILENT_TOKEN}" and nothing else.`
    );
    if (await deliverReply(guildId, session, reply, "addressed")) {
      session.lastAmbientAt = Date.now();
    }
  } finally {
    finishProcessing(guildId, session);
  }
}

// Patient path: polled on a timer, only acts once the whole channel has been
// quiet for lullThresholdMs and an ambient cooldown has passed. Heavily
// biased toward staying silent — see prompt.txt.
async function checkForLull(guildId) {
  const session = voiceSessions.get(guildId);
  if (!session || session.processing) return;
  if (session.speakingUsers.size > 0) return;
  if (session.transcript.length === 0) return;

  const { lullThresholdMs } = getGuildSettings(guildId);
  if (Date.now() - session.lastActivityAt < lullThresholdMs) return;
  if (Date.now() - session.lastAmbientAt < AMBIENT_COOLDOWN_MS) return;

  session.processing = true;
  try {
    const reply = await callVoiceModel(
      guildId,
      `There's been a lull — nobody has spoken in a while. Only say something if you genuinely ` +
      `have something worth adding; staying quiet is the default and usually correct. If you have ` +
      `nothing worth adding, reply with exactly "${SILENT_TOKEN}" and nothing else.`
    );
    session.lastAmbientAt = Date.now();
    await deliverReply(guildId, session, reply, "ambient");
  } finally {
    finishProcessing(guildId, session);
  }
}

// Speaks a reply right away. (Previously held it until the channel was quiet.)
async function speakWhenClear(guildId, text, sfxPath = null) {
  const session = voiceSessions.get(guildId);
  if (!session) return;

  // Speaks immediately, even over someone mid-sentence — Nikbot is allowed
  // to interrupt (see DECISIONS.md, 2026-12-01). A sound effect, if any,
  // plays first, then the line.
  if (sfxPath) {
    try {
      console.log(`🔔 Playing sound effect: ${path.basename(sfxPath)}`);
      await playAudioFile(session.connection, sfxPath, session);
    } catch (e) {
      console.error("❌ Sound effect error:", e.message);
    }
  }
  if (!text) return;
  try {
    await speak(session.connection, text, session);
  } catch (e) {
    console.error("❌ TTS error:", e.message);
  }
}

// Sound-effect library: every audio file in sounds/ is an effect, named after
// its file (sounds/sad_trombone.mp3 → "sad_trombone"). Read fresh each time,
// so dropping in a new file works without a restart.
const SOUNDS_DIR = path.join(__dirname, "sounds");
const SOUND_EXTENSIONS = new Set([".mp3", ".wav", ".ogg", ".m4a", ".webm"]);

function listSoundEffects() {
  try {
    return new Map(
      fs.readdirSync(SOUNDS_DIR)
        .filter(f => SOUND_EXTENSIONS.has(path.extname(f).toLowerCase()))
        .map(f => [path.basename(f, path.extname(f)).toLowerCase().replace(/\s+/g, "_"), path.join(SOUNDS_DIR, f)])
    );
  } catch {
    return new Map();
  }
}

// OpenAI (paid) rather than Groq's free tier: Groq caps transcription at 20
// requests/minute, which a busy call blows through in seconds and drops most
// of what's said (see DECISIONS.md, 2026-12-04).
async function transcribeAudio(audioPath) {
  const fileStream = fs.createReadStream(audioPath);
  const transcription = await openai.audio.transcriptions.create({
    file: fileStream,
    model: "gpt-4o-mini-transcribe",
  });
  return transcription.text;
}

// session is optional — when passed, its ttsPlayer is tracked so the
// channel-wide barge-in listener in startListening() can stop playback
// the instant someone starts talking.
async function speak(connection, text, session = null) {
  const ttsPath = `audio/tts-${Date.now()}.mp3`;
  console.log(`Speaking: ${text}`);

  const { voice, style } = session?.voiceSettings || { voice: DEFAULT_VOICE, style: "" };
  const mp3Response = await openai.audio.speech.create({
    model: TTS_MODEL,
    voice,
    input: text,
    instructions: style ? `${style}. Keep it understandable and natural.` : BASE_SPEAKING_STYLE,
  });

  const buffer = Buffer.from(await mp3Response.arrayBuffer());
  fs.writeFileSync(ttsPath, buffer);

  try {
    await playAudioFile(connection, ttsPath, session);
  } finally {
    safeDeleteFile(ttsPath, "TTS audio file");
  }
}

// Plays one audio file into the call and resolves when it finishes. Used for
// both spoken replies and sound effects.
function playAudioFile(connection, filePath, session = null) {
  return new Promise((resolve, reject) => {
    const player = createAudioPlayer();
    const resource = createAudioResource(filePath);
    connection.subscribe(player);
    if (session) session.ttsPlayer = player;
    player.play(resource);

    const clearSession = () => { if (session && session.ttsPlayer === player) session.ttsPlayer = null; };

    const playStart = Date.now();
    player.on(AudioPlayerStatus.Playing, () => console.log("🔊 Playback started"));

    player.on(AudioPlayerStatus.Idle, () => {
      console.log(`🔇 Playback ended after ${Date.now() - playStart}ms`);
      clearSession();
      resolve();
    });

    player.on("error", (err) => {
      clearSession();
      console.error("Playback Error:", err);
      reject(err);
    });
  });
}

async function askOpenAIText(promptText, guildId) {
  try {
    const memory = textMemory.get(guildId) || [];

    const messages = [
      { role: "system", content: TEXT_SYSTEM_PROMPT },
      ...memory.slice(-10),
      { role: "user", content: promptText }
    ];

    const response = await openai.chat.completions.create({ ...CHAT_OPTIONS, messages });

    let botResponse = response.choices[0].message.content.trim().replace(/^Nikbot:\s*/i, '');

    memory.push({ role: "user", content: promptText });
    memory.push({ role: "assistant", content: botResponse });
    if (memory.length > 40) memory.splice(0, memory.length - 40);
    textMemory.set(guildId, memory);

    return botResponse;
  } catch (error) {
    console.error("OpenAI text error:", error.response?.data || error.message);
    return "Failed to contact OpenAI.";
  }
}

async function getFortniteShop() {
  try {
    const apiKey = process.env.FORTNITE_API_KEY;
    const headers = { 'User-Agent': 'NiklasBot/1.0' };
    if (apiKey) headers['Authorization'] = apiKey;

    const response = await fetch('https://fortnite-api.com/v2/cosmetics/new', { headers });

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} - ${response.statusText}`);
    }

    const data = await response.json();

    if (!data || !data.data || !data.data.items) {
      throw new Error('No cosmetics data available');
    }

    let shopMessage = `**Latest Fortnite Cosmetics**\n`;
    shopMessage += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;

    const brItems = data.data.items.br || [];
    const legoItems = data.data.items.lego || [];
    const carItems = data.data.items.cars || [];

    if (brItems.length > 0) {
      shopMessage += `**🎮 Battle Royale Items:**\n`;
      brItems.slice(0, 8).forEach(item => {
        try {
          const name = item.name || 'Unknown Item';
          const type = item.type?.displayValue || 'Cosmetic';
          const rarity = item.rarity?.displayValue || 'Unknown';
          const set = item.set?.value || '';
          const description = item.description || '';

          let priceInfo = '';
          if (item.price) {
            priceInfo = ` • ${item.price} V-Bucks`;
          } else if (item.finalPrice) {
            priceInfo = ` • ${item.finalPrice} V-Bucks`;
          } else if (item.regularPrice) {
            priceInfo = ` • ${item.regularPrice} V-Bucks`;
          } else {
            const rarityPrices = {
              'Common': '500 V-Bucks',
              'Uncommon': '800 V-Bucks',
              'Rare': '1,200 V-Bucks',
              'Epic': '1,500 V-Bucks',
              'Legendary': '2,000 V-Bucks',
              'Mythic': '2,500 V-Bucks'
            };
            priceInfo = ` • ~${rarityPrices[rarity] || 'Unknown Price'}`;
          }

          shopMessage += `[${rarity.toUpperCase()}] **${name}**${priceInfo}\n`;
          shopMessage += `   ${type}${set ? ` • ${set}` : ''}\n`;
          if (description) shopMessage += `   *${description}*\n`;
          shopMessage += `\n`;
        } catch (itemError) {
          console.log('Error processing BR item:', itemError);
        }
      });
    }

    if (legoItems.length > 0) {
      shopMessage += `**LEGO Items:**\n`;
      legoItems.slice(0, 4).forEach(item => {
        try {
          const cosmeticId = item.cosmeticId || 'Unknown';
          const name = cosmeticId.replace('Character_', '').replace(/_/g, ' ');
          shopMessage += `• **${name}** • Free (LEGO Fortnite)\n`;
        } catch (itemError) {
          console.log('Error processing LEGO item:', itemError);
        }
      });
      shopMessage += `\n`;
    }

    if (carItems.length > 0) {
      shopMessage += `**Vehicle Items:**\n`;
      carItems.slice(0, 4).forEach(item => {
        try {
          const name = item.name || 'Unknown Vehicle';
          const rarity = item.rarity?.displayValue || 'Unknown';

          let priceInfo = '';
          if (item.price) {
            priceInfo = ` • ${item.price} V-Bucks`;
          } else if (item.finalPrice) {
            priceInfo = ` • ${item.finalPrice} V-Bucks`;
          } else if (item.regularPrice) {
            priceInfo = ` • ${item.regularPrice} V-Bucks`;
          } else {
            const vehiclePrices = {
              'Common': '200 V-Bucks',
              'Uncommon': '400 V-Bucks',
              'Rare': '600 V-Bucks',
              'Epic': '800 V-Bucks',
              'Legendary': '1,000 V-Bucks'
            };
            priceInfo = ` • ~${vehiclePrices[rarity] || 'Unknown Price'}`;
          }

          shopMessage += `[${rarity.toUpperCase()}] **${name}**${priceInfo}\n`;
        } catch (itemError) {
          console.log('Error processing car item:', itemError);
        }
      });
      shopMessage += `\n`;
    }

    if (data.data.build) {
      shopMessage += `**Build:** ${data.data.build.replace(/\\u002B/g, '+')}\n`;
    }
    if (data.data.lastAdditions) {
      shopMessage += `**Last Updated:** ${new Date(data.data.lastAdditions.br).toLocaleString()}\n`;
    }

    shopMessage += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    shopMessage += `Use \`/fortnite\` to check again!`;

    return shopMessage;

  } catch (error) {
    console.error("Fortnite shop fetch error:", error);

    try {
      const fallbackResponse = await fetch('https://fnbr.co/api/shop', {
        headers: { 'User-Agent': 'NiklasBot/1.0' }
      });
      if (fallbackResponse.ok) {
        const fallbackData = await fallbackResponse.json();
        if (fallbackData && fallbackData.data) {
          return `**Fortnite Cosmetics**\n` +
                 `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                 `Fallback data available — cosmetics update regularly.\n` +
                 `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
        }
      }
    } catch (fallbackError) {
      console.log("Fallback API also failed:", fallbackError);
    }

    return `**Fortnite Cosmetics**\n` +
           `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
           `**Unable to fetch cosmetics data**\n\n` +
           `**Possible reasons:**\n` +
           `• Fortnite API requires authentication\n` +
           `• API is temporarily down\n` +
           `• Network connection issues\n\n` +
           `**To fix:** Add \`FORTNITE_API_KEY=your_key\` to your .env file\n` +
           `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
  }
}

// Slash command definitions — single source of truth used by both registerSlashCommands and guildCreate
const SLASH_COMMANDS = [
  {
    name: 'message-nikbot',
    description: 'Chat with Nikbot (text responses)',
    options: [
      {
        name: 'message',
        description: 'Your message to Nikbot',
        type: 3,
        required: true
      }
    ]
  },
  {
    name: 'joincall',
    description: 'Join voice channel and start listening for conversations'
  },
  {
    name: 'leavecall',
    description: 'Leave the voice channel and stop the session'
  },
  {
    name: 'fortnite',
    description: 'Get latest Fortnite cosmetics and shop items'
  },
  {
    name: 'help',
    description: 'Show all available commands and their usage'
  },
  {
    name: 'settings',
    description: 'Show current bot settings and memory status'
  },
  {
    name: 'setpatience',
    description: 'Seconds of dead air before Nikbot might chime in unprompted (per-server)',
    options: [
      {
        name: 'seconds',
        description: 'Seconds of silence before considering an unprompted comment',
        type: 4,
        required: true,
        min_value: 3,
        max_value: 60
      }
    ]
  },
  {
    name: 'setprompt',
    description: 'Update the voice changing prompt for this server',
    options: [
      {
        name: 'prompt',
        description: 'New voice changing prompt text',
        type: 3,
        required: true
      }
    ]
  },
  {
    name: 'currentprompt',
    description: 'Show the current voice changing prompt for this server'
  }
];

const registeredGuilds = new Set();

async function registerSlashCommands() {
  try {
    for (const [guildId, guild] of client.guilds.cache) {
      if (registeredGuilds.has(guildId)) continue;
      try {
        await guild.commands.set(SLASH_COMMANDS);
        registeredGuilds.add(guildId);
        console.log(`✅ Slash commands registered for guild: ${guild.name} (${guildId})`);
      } catch (error) {
        console.error(`❌ Error registering commands for guild ${guild.name}:`, error);
      }
    }
    console.log('✅ All guild slash commands registered!');
  } catch (error) {
    console.error('❌ Error registering slash commands:', error);
  }
}

client.on('guildCreate', async (guild) => {
  console.log(`Bot joined new guild: ${guild.name}`);
  try {
    await guild.commands.set(SLASH_COMMANDS);
    registeredGuilds.add(guild.id);
    console.log(`✅ Slash commands registered for new guild: ${guild.name}`);
  } catch (error) {
    console.error(`❌ Error registering commands for new guild ${guild.name}:`, error);
  }
});

const VOICE_CONNECT_TIMEOUT_MS = 20_000;
const VOICE_REJOIN_DELAY_MS = 2_000;
const VOICE_MAX_ATTEMPTS = 2;

// Joins a voice channel and starts listening once connected. If the
// connection is still stuck after 20s — typically because Discord is holding
// a leftover connection from before a bot restart — it drops that attempt and
// rejoins once on its own, instead of sitting stuck until someone manually
// disconnects the bot.
function connectToVoice({ voiceChannel, guildId, textChannel, attempt = 1 }) {
  const connection = joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId,
    adapterCreator: voiceChannel.guild.voiceAdapterCreator,
    selfDeaf: false,
  });

  console.log(`📞 Joining voice channel "${voiceChannel.name}" in guild ${guildId}` +
    (attempt > 1 ? ` (attempt ${attempt} of ${VOICE_MAX_ATTEMPTS})` : ""));
  connection.on("stateChange", (oldState, newState) => {
    if (oldState.status !== newState.status) {
      console.log(`🔌 Voice ${guildId}: ${oldState.status} -> ${newState.status}`);
    }
  });
  connection.on("error", (err) => console.error(`❌ Voice connection error in ${guildId}:`, err.message));
  connection.on("debug", (msg) => {
    if (/error|fail|close|dave|timeout/i.test(msg)) console.log(`🐞 Voice debug ${guildId}: ${msg}`);
  });

  // Connect-failure recovery: covers both a connection that hangs (still not
  // ready after 20s) and one that fails outright before ever connecting
  // (e.g. "Cannot perform IP discovery - socket closed").
  let everReady = false;
  let handledFailure = false;
  connection.once(VoiceConnectionStatus.Ready, () => { everReady = true; });

  const retryOrGiveUp = (reason) => {
    if (handledFailure || everReady) return;
    handledFailure = true;
    try { connection.destroy(); } catch {}
    if (attempt < VOICE_MAX_ATTEMPTS) {
      console.log(`⚠️ Voice ${guildId}: ${reason}, dropping it and rejoining`);
      setTimeout(() => connectToVoice({ voiceChannel, guildId, textChannel, attempt: attempt + 1 }), VOICE_REJOIN_DELAY_MS);
    } else {
      console.log(`❌ Voice ${guildId}: ${reason} after ${VOICE_MAX_ATTEMPTS} attempts, giving up`);
      try {
        textChannel?.send(
          "I couldn't connect to that voice channel. If I'm showing in it, right-click me → **Disconnect** and try `/joincall` again. " +
          "If it keeps failing in just this channel, try another channel or set this channel's **Region Override** (Edit Channel → Overview)."
        );
      } catch {}
    }
  };

  setTimeout(() => {
    const status = connection.state.status;
    if (status === VoiceConnectionStatus.Ready || status === VoiceConnectionStatus.Destroyed) return;
    retryOrGiveUp(`stuck in "${status}" after ${VOICE_CONNECT_TIMEOUT_MS / 1000}s`);
  }, VOICE_CONNECT_TIMEOUT_MS);

  // Auto-reconnect on unexpected disconnect (once already connected).
  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    if (!everReady) {
      retryOrGiveUp("connection failed before it was ready");
      return;
    }
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ]);
      await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
      console.log(`🔄 Reconnected to voice in guild ${guildId}`);
    } catch {
      console.log(`❌ Could not reconnect in guild ${guildId}, cleaning up`);
      teardownVoiceSession(guildId);
      try { connection.destroy(); } catch {}
      try {
        textChannel?.send("Voice connection lost and could not reconnect. Use `/joincall` to start a new session.");
      } catch {}
    }
  });

  const startSession = () => startListening(connection, guildId);
  if (connection.state.status === VoiceConnectionStatus.Ready) {
    startSession();
  } else {
    connection.once(VoiceConnectionStatus.Ready, startSession);
  }
  return connection;
}

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const { commandName, options, guildId } = interaction;

  try {
    if (commandName === 'message-nikbot') {
      const now = Date.now();
      const lastUsed = textCooldowns.get(interaction.user.id) || 0;
      const remaining = TEXT_COOLDOWN_MS - (now - lastUsed);
      if (remaining > 0) {
        await interaction.reply({ content: `Please wait ${(remaining / 1000).toFixed(1)}s before sending another message.`, ephemeral: true });
        return;
      }
      textCooldowns.set(interaction.user.id, now);

      const message = options.getString('message');
      const response = await askOpenAIText(message, guildId);
      await interaction.reply(response);
    }

    else if (commandName === 'joincall') {
      const member = interaction.member;
      if (!member.voice.channel) {
        await interaction.reply('You need to be in a voice channel to use this command!');
        return;
      }

      const existingConnection = getVoiceConnection(guildId);
      if (existingConnection) {
        if (existingConnection.state.status === VoiceConnectionStatus.Ready) {
          await interaction.reply("I'm already in a voice channel in this server!");
          return;
        }
        // Stale/disconnected connection — destroy it and re-join
        teardownVoiceSession(guildId);
        try { existingConnection.destroy(); } catch {}
      }

      // Acknowledge within 3s — if it fails (stale interaction on restart), join anyway
      let interactionDeferred = false;
      try {
        await interaction.deferReply();
        interactionDeferred = true;
      } catch (e) {
        console.log('⚠️ Interaction expired before deferReply — joining anyway');
      }

      const { lullThresholdMs } = getGuildSettings(guildId);

      connectToVoice({
        voiceChannel: member.voice.channel,
        guildId,
        textChannel: interaction.channel,
      });

      if (interactionDeferred) {
        try {
          await interaction.editReply({
            content: `**Nikbot joined the voice call!**\n` +
                     `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                     `**Listening continuously — jump in anytime**\n` +
                     `Replies right away when addressed by name; otherwise only chimes in after ~${lullThresholdMs / 1000}s of dead air\n` +
                     `**Session memory enabled**\n` +
                     `Type \`stop\` or \`/leavecall\` to end the session\n` +
                     `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`
          });
        } catch (e) {
          console.log('⚠️ Could not send join confirmation');
        }
      }
    }

    else if (commandName === 'leavecall') {
      const conn = getVoiceConnection(guildId);
      if (!conn) {
        await interaction.reply("I'm not in a voice channel.");
        return;
      }
      teardownVoiceSession(guildId);
      try { conn.destroy(); } catch {}
      await interaction.reply("Left the voice channel. Session memory cleared.");
    }

    else if (commandName === 'fortnite') {
      await interaction.deferReply();
      const shopData = await getFortniteShop();
      await interaction.editReply(shopData);
    }

    else if (commandName === 'help') {
      const helpMessage = `**Nikbot Commands**\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `**Voice:**\n` +
        `• \`/joincall\` - Join voice channel and start listening\n` +
        `• \`/leavecall\` - Leave voice channel and clear session\n` +
        `• \`stop\` - Also stops voice session and clears memory\n\n` +
        `**Text:**\n` +
        `• \`/message-nikbot message:<text>\` - Chat with Nikbot\n\n` +
        `**Game:**\n` +
        `• \`/fortnite\` - Get latest Fortnite cosmetics\n\n` +
        `**Settings (per-server):**\n` +
        `• \`/setpatience seconds:<3-60>\` - Dead air before an unprompted comment\n` +
        `• \`/setprompt prompt:<text>\` - Update voice personality\n` +
        `• \`/currentprompt\` - Show current voice personality\n` +
        `• \`/settings\` - View current settings\n\n` +
        `**Memory:**\n` +
        `• Voice: Clears when bot leaves call\n` +
        `• Text: Remembers last 20 exchanges\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
      await interaction.reply(helpMessage);
    }

    else if (commandName === 'settings') {
      const voiceSession = voiceSessions.get(guildId);
      const textMem = textMemory.get(guildId) || [];
      const { lullThresholdMs } = getGuildSettings(guildId);

      const settingsMessage = `**Nikbot Settings**\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `**Voice (this server):**\n` +
        `• Patience before unprompted comment: ${lullThresholdMs / 1000}s\n` +
        `• Always responds immediately when addressed by name\n\n` +
        `**Memory:**\n` +
        `• Voice: ${voiceSession ? voiceSession.transcript.length : 0} lines (clears on exit)\n` +
        `• Text: ${textMem.length} messages (last 20 exchanges)\n\n` +
        `**Voice Session:** ${voiceSession ? 'Active' : 'Inactive'}\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
      await interaction.reply(settingsMessage);
    }

    else if (commandName === 'setpatience') {
      const seconds = options.getInteger('seconds');
      setGuildSetting(guildId, 'lullThresholdMs', seconds * 1000);
      await interaction.reply(`✅ Patience set to ${seconds}s of dead air before an unprompted comment, for this server`);
    }

    else if (commandName === 'setprompt') {
      const prompt = options.getString('prompt');
      guildChangingPrompts.set(guildId, prompt);
      saveGuildPrompts();
      await interaction.reply(`✅ Voice personality updated for this server`);
    }

    else if (commandName === 'currentprompt') {
      const currentPrompt = guildChangingPrompts.get(guildId) || CHANGING_PROMPT || "(none: Nikbot's default personality)";
      const promptMessage = `**Current Voice Personality**\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `\`\`\`\n${currentPrompt}\n\`\`\`\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `*Use \`/setprompt\` to change it*`;
      await interaction.reply(promptMessage);
    }

  } catch (error) {
    console.error('Slash command error:', error);
    try {
      if (interaction.deferred) {
        await interaction.editReply('Sorry, there was an error processing that command.');
      } else {
        await interaction.reply('Sorry, there was an error processing that command.');
      }
    } catch {}
  }
});

client.login(process.env.DISCORD_TOKEN).then(async () => {
  console.log("Bot login attempt successful.");
  await registerSlashCommands();
}).catch(err => {
  console.error("Login failed:", err);
});
