# Roadmap

Tags:
- `[locked]` — safe for a scheduled, unattended run to pick up and complete. Doesn't require judging how the bot feels in a live call.
- `[gate]` — needs Niklas in an actual Discord call to judge feel/behavior. A scheduled run must never touch these; skip to the next `[locked]` item instead.
- `[provisional]` — an idea, not a commitment. Never touch without Niklas explicitly confirming he wants it first.

See `AUTOMATION.md` for the protocol a scheduled run follows. See `DECISIONS.md` for judgment calls made along the way.

## Now

- [x] [locked] Test baseline — `node --test` runner; extract `isSilent`/`formatTranscript`/`pushTranscriptEntry`/settings-resolution into `lib/` so they're unit testable without Discord
- [ ] [gate] Live-tune ambient reply cadence (dev notes #17) — test in a real multi-person call; adjust `lullThresholdMs`, `AMBIENT_COOLDOWN_MS`, `PER_USER_SILENCE_MS`, and the silence-bias wording in `prompt.txt` based on how it actually feels
- [x] [locked] Persistent text memory (SQLite via built-in `node:sqlite`, not `better-sqlite3` — see `DECISIONS.md`) — `textMemory` no longer resets on restart

## Next

- [x] [locked] Structured logging — `lib/logger.js`, a leveled wrapper over `console` (no new dependency — not `pino`, see `DECISIONS.md`); wired into `index.js` everywhere except the three `console.*` calls inside the hard-boundary functions, which stay untouched on purpose
- [ ] [locked] Modular `src/` structure (dev notes #1) — extract services/commands/events out of `index.js` incrementally; stays open until every slice below (and any future ones) lands
  - [x] [locked] Extract Fortnite shop message formatting into `lib/fortniteShop.js` (pure, unit tested) — first self-contained, boundary-safe slice; `getFortniteShop` in `index.js` now only does the `fetch`/fallback orchestration
  - [x] [locked] Extract guild settings/prompts JSON persistence into `lib/jsonStore.js` (`loadJsonMap`/`saveJsonMap`, unit tested) — `index.js`'s four load/save functions now just wrap it instead of duplicating `fs`/`JSON` calls
  - [x] [locked] Extract the `SLASH_COMMANDS` definitions into `lib/slashCommands.js` (pure data, unit tested against Discord's own name/description/option constraints) — the actual Discord API registration calls stay in `index.js` since they need a live client/guild
  - [x] [locked] Extract the `/help`, `/settings`, `/currentprompt` reply templates into `lib/commandMessages.js` (pure string formatting, unit tested) — `interactionCreate` now just gathers the data and calls them
  - [ ] [locked] Extract further self-contained pieces into `lib/`/`src/` as they're identified — leave `maybeRespondToAddress`/`checkForLull`/`speakWhenClear` and their call sites in `index.js` untouched per `AUTOMATION.md`'s hard boundary until the `[gate]` live-tune item above resolves
- [ ] [gate] Custom voice — only revisit after the ambient cadence feels right (above). Cartesia Sonic is the pick if/when this becomes a priority (cheap, ~40ms latency, real cloning); currently stays on OpenAI `tts-1` by choice, not because it's blocked
- [ ] [provisional] Web dashboard (Express status page: active guilds, current prompts, memory counts)
- [ ] [provisional] League of Legends / Valorant stat commands (`/rank`, `/valorant`)

## Later / unscoped

- [ ] [provisional] Multi-bot personas (multiple app IDs, same codebase, different prompts/voices)
- [ ] [provisional] Image generation (`/imagine`)
- [ ] [provisional] Scheduled reminders (`/remind`)
- [ ] [provisional] Music playback (`/play`)

## Hosting

Not scheduled or planned yet — explicitly deferred until the bot's behavior is solid under local testing. See `development.md`'s Hosting Notes for what's already in place (Oracle VM compatibility) whenever this does come up.
