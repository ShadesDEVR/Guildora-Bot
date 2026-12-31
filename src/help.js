export const HELP = [
  { name: "help", use: "/help", about: "Lists every command. Type a command name to see just that one." },
  { name: "connect", use: "/connect", about: "Gives you a code. On Organizations, press Create bot server and paste it." },
  { name: "disconnect", use: "/disconnect", about: "How to unlink this server from an organization." },
  { name: "ping", use: "/ping", about: "Checks that the bot is online." },
  { name: "play", use: "/play song: name or link", about: "Plays a song in the voice channel you are in." },
  { name: "skip", use: "/skip", about: "Skips the current song." },
  { name: "stop", use: "/stop", about: "Stops music and leaves the voice channel." },
  { name: "pause", use: "/pause", about: "Pauses the music." },
  { name: "resume", use: "/resume", about: "Resumes the music." },
  { name: "queue", use: "/queue", about: "Shows the song queue." },
  { name: "np", use: "/np", about: "Shows the song that is playing." },
  { name: "rank", use: "/rank", about: "Shows your level. You earn xp by using commands." },
  { name: "cmd", use: "/cmd run name: rules", about: "Runs a custom command. Managers can /cmd add." },
  { name: "roles", use: "/roles role: @Member label: Member", about: "Posts buttons that give or take roles." },
  { name: "testwelcome", use: "/testwelcome", about: "Posts the welcome message from the dashboard." },
  { name: "invite", use: "/invite", about: "Shows the link to add Guildora to a server." },
  { name: "modules", use: "/modules", about: "Shows which modules are on. Change them on the bot dashboard." },
  { name: "announce", use: "/announce text: message", about: "Posts an announcement in this channel or one you pick." },
  { name: "system", use: "/system status: Offline name: Harbor", about: "Posts that a system is offline or back online." },
  { name: "user", use: "/user user: @name", about: "Shows an account's id, join date, and roles." },
  { name: "server", use: "/server", about: "Shows this server's id, owner, boosts, and counts." },
  { name: "avatar", use: "/avatar user: @name", about: "Shows someone's avatar." },
  { name: "members", use: "/members", about: "Shows how many people are in the server." },
  { name: "poll", use: "/poll question: ... option1: Yes option2: No", about: "Posts a poll with buttons." },
  { name: "remind", use: "/remind minutes: 10 text: Check roster", about: "Pings you in this channel after the minutes you set." },
  { name: "calc", use: "/calc expression: (12+4)*2", about: "Does simple math." },
  { name: "choose", use: "/choose options: alpha, beta", about: "Picks one of the options you type." },
  { name: "coin", use: "/coin", about: "Flips a coin." },
  { name: "dice", use: "/dice sides: 20", about: "Rolls a die." },
  { name: "8ball", use: "/8ball question: Will it pass?", about: "Answers yes, no, or maybe." },
  { name: "role", use: "/role add user: @name role: @Member", about: "Adds or removes a role." },
  { name: "nick", use: "/nick user: @name name: New name", about: "Changes a nickname. Leave the name empty to clear it." },
  { name: "ban", use: "/ban user: @name", about: "Bans a member. delete_days removes their recent messages." },
  { name: "unban", use: "/unban user_id: 123", about: "Removes a ban." },
  { name: "softban", use: "/softban user: @name", about: "Bans and unbans to delete recent messages." },
  { name: "kick", use: "/kick user: @name", about: "Kicks a member." },
  { name: "timeout", use: "/timeout user: @name minutes: 10", about: "Stops a member from chatting." },
  { name: "warn", use: "/warn user: @name reason: ...", about: "Warns a member and stores it." },
  { name: "warnings", use: "/warnings user: @name", about: "Shows stored warnings." },
  { name: "clearwarns", use: "/clearwarns user: @name", about: "Clears stored warnings." },
  { name: "purge", use: "/purge count: 10", about: "Deletes the last 2 to 100 messages." },
  { name: "lock", use: "/lock", about: "Stops everyone from sending messages here." },
  { name: "unlock", use: "/unlock", about: "Lets everyone send messages here again." },
  { name: "slowmode", use: "/slowmode seconds: 5", about: "Sets slowmode. 0 turns it off." },
  { name: "log", use: "/log channel: #mod-log", about: "Sets the channel for moderation logs." },
  { name: "embed", use: "/embed title: Hello text: ...", about: "Pro. Posts your own embed." },
  { name: "ticket", use: "/ticket", about: "Pro. Opens a private ticket channel." },
  { name: "giveaway", use: "/giveaway prize: Nitro minutes: 10", about: "Pro. Starts a button giveaway and picks a winner." },
  { name: "steal", use: "/steal emoji: <:name:id>", about: "Pro. Adds a custom emoji to this server." },
  { name: "banner", use: "/banner", about: "Pro. Shows the server banner." }
];

export function helpEmbed(name) {
  const key = String(name || "").toLowerCase().replace(/^\//, "");
  const one = HELP.find((row) => row.name === key);
  if (key && !one) {
    return {
      title: "No command named /" + key,
      description: "Run /help with nothing after it to see the full list. Sessions are not a command. Host one on the Guildora dashboard and it posts here when this server is linked.",
      color: 0xfbbf24
    };
  }
  if (one) {
    return {
      title: "/" + one.name,
      description: one.about + "\n\n**Use:** `" + one.use + "`\n\nSessions start on the Guildora dashboard after this server is linked. They are not a Discord command.",
      color: 0xfbbf24,
      footer: { text: "Guildora" }
    };
  }
  return {
    title: "Guildora commands",
    description: HELP.map((row) => "**/" + row.name + "** — " + row.about).join("\n").slice(0, 3900) + "\n\nSessions start from the dashboard once this server is linked with /connect.",
    color: 0xfbbf24,
    footer: { text: "Use /help command:ban for one command" }
  };
}
