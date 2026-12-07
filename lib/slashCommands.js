// Slash command definitions — pure data, single source of truth shared by
// registerSlashCommands() and the guildCreate handler in index.js. The
// Discord.js API calls that actually register these stay in index.js since
// they need a live client/guild; this is just the command list itself.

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

module.exports = { SLASH_COMMANDS };
