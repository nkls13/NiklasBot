// Pure string formatting for the /help, /settings, /currentprompt, and
// /joincall replies — split out so the templates are unit testable without
// Discord.

function formatHelpMessage() {
  return `**Nikbot Commands**\n` +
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
}

function formatSettingsMessage({ lullThresholdMs, voiceLineCount, voiceSessionActive, textMemCount }) {
  return `**Nikbot Settings**\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `**Voice (this server):**\n` +
    `• Patience before unprompted comment: ${lullThresholdMs / 1000}s\n` +
    `• Always responds immediately when addressed by name\n\n` +
    `**Memory:**\n` +
    `• Voice: ${voiceLineCount} lines (clears on exit)\n` +
    `• Text: ${textMemCount} messages, persisted (last 20 exchanges)\n\n` +
    `**Voice Session:** ${voiceSessionActive ? 'Active' : 'Inactive'}\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
}

function formatCurrentPromptMessage(currentPrompt) {
  return `**Current Voice Personality**\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `\`\`\`\n${currentPrompt}\n\`\`\`\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `*Use \`/setprompt\` to change it*`;
}

function formatPatienceSetMessage(seconds) {
  return `✅ Patience set to ${seconds}s of dead air before an unprompted comment, for this server`;
}

function formatPromptUpdatedMessage() {
  return `✅ Voice personality updated for this server`;
}

function formatJoinMessage(lullThresholdMs) {
  return `**Nikbot joined the voice call!**\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `**Listening continuously — jump in anytime**\n` +
    `Replies right away when addressed by name; otherwise only chimes in after ~${lullThresholdMs / 1000}s of dead air\n` +
    `**Session memory enabled**\n` +
    `Type \`stop\` or \`/leavecall\` to end the session\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
}

module.exports = {
  formatHelpMessage,
  formatSettingsMessage,
  formatCurrentPromptMessage,
  formatJoinMessage,
  formatPatienceSetMessage,
  formatPromptUpdatedMessage,
};
