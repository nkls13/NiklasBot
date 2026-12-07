// Pure string formatting for the /help, /settings, and /currentprompt
// replies — split out so the templates are unit testable without Discord.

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

module.exports = { formatHelpMessage, formatSettingsMessage, formatCurrentPromptMessage };
