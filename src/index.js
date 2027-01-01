import http from "node:http";
import fs from "node:fs";
import {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  Partials,
  AutoModerationRuleEventType,
  AutoModerationRuleTriggerType,
  AutoModerationActionType
} from "discord.js";
import {
  sessionName,
  sessionEmbed,
  ensureWebhook,
  remember,
  recall,
  forget,
  listSessions
} from "./sessions.js";
import { canModerate, addWarning, warningsFor, logMod, dmModeration } from "./moderation.js";
import { HELP, helpEmbed } from "./help.js";
import { issueLink, takeLink } from "./links.js";
import { extraCommands, handleExtra, bootExtras, blockReason } from "./extra.js";
import { musicCommands, handleMusic } from "./music.js";
import { communityCommands, handleCommunity, bootCommunity, addXp } from "./community.js";

try {
  const envFile = new URL("../.env", import.meta.url);
  const text = fs.readFileSync(envFile, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const idx = trimmed.indexOf("=");
    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim();
    if (key && process.env[key] == null) process.env[key] = value;
  }
} catch (e) {}

const token = process.env.DISCORD_TOKEN || "";
const clientId = process.env.CLIENT_ID || "";
const guildId = process.env.GUILD_ID || "";

const commands = [
  new SlashCommandBuilder()
    .setName("system")
    .setDescription("Alert the server when Guildora systems change")
    .addStringOption((o) => o.setName("status").setDescription("online or offline").setRequired(true).addChoices(
      { name: "Offline", value: "offline" },
      { name: "Online", value: "online" }
    ))
    .addStringOption((o) => o.setName("name").setDescription("Which system").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Why")),
  new SlashCommandBuilder().setName("ban").setDescription("Ban a member from this Discord")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Audit log reason"))
    .addIntegerOption((o) => o.setName("delete_days").setDescription("Delete their messages from the last 0-7 days")),
  new SlashCommandBuilder().setName("unban").setDescription("Unban a user id")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addStringOption((o) => o.setName("user_id").setDescription("Discord user id").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Why")),
  new SlashCommandBuilder().setName("kick").setDescription("Kick a member")
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Why")),
  new SlashCommandBuilder().setName("timeout").setDescription("Timeout a member")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
    .addIntegerOption((o) => o.setName("minutes").setDescription("How long").setRequired(true).setMinValue(1).setMaxValue(40320))
    .addStringOption((o) => o.setName("reason").setDescription("Why")),
  new SlashCommandBuilder().setName("warn").setDescription("Warn a member and log it")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Why").setRequired(true)),
  new SlashCommandBuilder().setName("warnings").setDescription("See warnings for a member")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true)),
  new SlashCommandBuilder().setName("purge").setDescription("Delete recent messages")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((o) => o.setName("count").setDescription("2 to 100").setRequired(true).setMinValue(2).setMaxValue(100)),
  new SlashCommandBuilder().setName("lock").setDescription("Stop members from sending messages")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder().setName("unlock").setDescription("Let members send messages again")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder().setName("slowmode").setDescription("Set slowmode seconds")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addIntegerOption((o) => o.setName("seconds").setDescription("0 to turn off").setRequired(true).setMinValue(0).setMaxValue(21600)),
  new SlashCommandBuilder().setName("help").setDescription("Show every Guildora command, or one command")
    .addStringOption((o) => o.setName("command").setDescription("Command name, like ban or poll")),
  new SlashCommandBuilder().setName("connect").setDescription("Get a code and paste it on the Guildora dashboard")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName("disconnect").setDescription("How to unlink this Discord from Guildora")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName("ping").setDescription("Check that Guildora is online"),
  new SlashCommandBuilder().setName("announce").setDescription("Post an announcement")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((o) => o.setName("text").setDescription("What to post").setRequired(true))
    .addChannelOption((o) => o.setName("channel").setDescription("Channel").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
  new SlashCommandBuilder().setName("guildora").setDescription("Show every command")
].map((cmd) => cmd.toJSON()).concat(extraCommands(), musicCommands(), communityCommands());

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [Partials.Message, Partials.Reaction, Partials.Channel]
});

function hostOf(interaction) {
  return interaction.member?.displayName || interaction.user.globalName || interaction.user.username;
}

async function sessionChannel(interaction) {
  const picked = interaction.options.getChannel("channel");
  if (picked && picked.isTextBased()) return picked;
  const id = process.env.SESSION_CHANNEL_ID;
  if (id) {
    const channel = await interaction.guild.channels.fetch(id).catch(() => null);
    if (channel && channel.isTextBased()) return channel;
  }
  return interaction.channel;
}

async function startSession(guild, channel, host, fields) {
  const name = sessionName(host);
  const hook = await ensureWebhook(channel, name);
  const session = {
    id: guild.id + ":" + host.toLowerCase(),
    host,
    title: fields.title || "Session",
    stage: fields.stage || "Starting",
    note: fields.note || "",
    roster: fields.roster || [],
    status: "live",
    channelId: channel.id,
    webhookId: hook.id,
    webhookToken: hook.token,
    messageId: ""
  };
  const sent = await hook.send({
    username: name,
    embeds: [sessionEmbed(session)]
  });
  session.messageId = sent.id;
  remember(session.id, session);
  return session;
}

async function editSession(session, patch) {
  Object.assign(session, patch);
  const channel = await client.channels.fetch(session.channelId);
  const hook = (await channel.fetchWebhooks()).get(session.webhookId)
    || await ensureWebhook(channel, sessionName(session.host));
  session.webhookId = hook.id;
  session.webhookToken = hook.token;
  if (session.messageId) {
    await hook.editMessage(session.messageId, {
      content: session.status === "ended" ? "SESSION CONCLUDED REMOVING IN 3" : "",
      embeds: [sessionEmbed(session)],
      username: sessionName(session.host)
    });
  }
  remember(session.id, session);
  return session;
}

async function endSession(session) {
  session.status = "ended";
  session.stage = "Concluded";
  await editSession(session, session);
  setTimeout(async () => {
    try {
      const channel = await client.channels.fetch(session.channelId);
      const hook = (await channel.fetchWebhooks()).get(session.webhookId);
      if (hook && session.messageId) await hook.deleteMessage(session.messageId);
    } catch (e) {}
    forget(session.id);
  }, 3000);
}

function readGuildConfig(id) {
  try {
    const all = JSON.parse(fs.readFileSync("/tmp/guildora-bot-guilds.json", "utf8"));
    return (all && all[id]) || {};
  } catch (e) {
    return {};
  }
}

async function postAlert(guild, title, description, color, channelId) {
  const cfg = readGuildConfig(guild.id);
  const id = channelId || cfg.alertChannel || cfg.logChannel || process.env.ALERT_CHANNEL_ID;
  if (!id) return false;
  const channel = await guild.channels.fetch(id).catch(() => null);
  if (!channel || !channel.isTextBased()) return false;
  await channel.send({
    embeds: [{
      title,
      description: String(description || "").slice(0, 4000),
      color,
      footer: { text: "Guildora" },
      timestamp: new Date().toISOString()
    }]
  });
  return true;
}

async function applyAutomod(guild, automod) {
  const wanted = automod || {};
  const rules = await guild.autoModerationRules.fetch();
  async function sync(key, name, triggerType, metadata) {
    const existing = rules.find((rule) => rule.name === name);
    try {
      if (!wanted[key]) {
        if (existing) await existing.delete();
        return key + ":off";
      }
      const payload = {
        name,
        enabled: true,
        eventType: AutoModerationRuleEventType.MessageSend,
        triggerType,
        triggerMetadata: metadata,
        actions: [{ type: AutoModerationActionType.BlockMessage }]
      };
      if (existing) await existing.edit(payload);
      else await guild.autoModerationRules.create(payload);
      return key + ":on";
    } catch (error) {
      return key + ":" + (error && error.message ? error.message : "failed");
    }
  }
  return [
    await sync("invites", "Guildora · invites", AutoModerationRuleTriggerType.Keyword, {
      regexPatterns: ["(?:https?://)?(?:www\\.)?(?:discord\\.gg|discord(?:app)?\\.com/invite)/[a-z0-9-]+"]
    }),
    await sync("mentions", "Guildora · mentions", AutoModerationRuleTriggerType.MentionSpam, { mentionTotalLimit: 5 }),
    await sync("spam", "Guildora · spam", AutoModerationRuleTriggerType.Spam, {})
  ].join(", ");
}

client.on("interactionCreate", async (interaction) => {
  if (interaction.isButton()) {
    try {
      if (await handleCommunity(interaction)) return;
      await handleExtra(interaction, client);
    } catch (e) {
      if (!interaction.replied && !interaction.deferred) await interaction.reply({ ephemeral: true, content: "That button failed." }).catch(() => {});
    }
    return;
  }
  if (!interaction.isChatInputCommand() || !interaction.guild) return;
  try {
    addXp(interaction);
    if (await handleMusic(interaction)) return;
    if (await handleCommunity(interaction)) return;
    if (interaction.commandName === "help" || interaction.commandName === "guildora") {
      await interaction.reply({
        ephemeral: true,
        embeds: [helpEmbed(interaction.options.getString("command"))]
      });
      return;
    }
    if (interaction.commandName === "ping") {
      await interaction.reply({ ephemeral: true, content: "Guildora is online." });
      return;
    }
    if (interaction.commandName === "connect") {
      let channels = [];
      try {
        const all = await interaction.guild.channels.fetch();
        channels = [...all.values()]
          .filter((channel) => channel && (channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement))
          .slice(0, 25)
          .map((channel) => ({ id: channel.id, name: channel.name }));
      } catch (e) {}
      let webhookUrl = "";
      try {
        if (interaction.channel && interaction.channel.createWebhook) {
          const hook = await interaction.channel.createWebhook({ name: "Guildora", reason: "Guildora session posts" });
          if (hook && hook.url) webhookUrl = hook.url;
        }
      } catch (e) {}
      const link = issueLink({
        guildId: interaction.guild.id,
        guildName: interaction.guild.name,
        guildIcon: interaction.guild.iconURL({ extension: "png", size: 128 }) || "",
        channelId: interaction.channelId,
        userId: interaction.user.id,
        userTag: interaction.user.tag,
        webhookUrl,
        channels
      });
      await interaction.reply({
        ephemeral: true,
        embeds: [{
          title: "Connect this server",
          description: "On Guildora, open Organizations and press **Create bot server**. Paste this whole code. It expires in 10 minutes.\n\n```\n" + link.code + "\n```",
          color: 0xfbbf24,
          footer: { text: interaction.guild.name }
        }]
      });
      return;
    }
    if (interaction.commandName === "disconnect") {
      await interaction.reply({
        ephemeral: true,
        content: "On Organizations, open this bot server and press the connect symbol, then uncheck every organization and save. Run /connect when you want a new code."
      });
      return;
    }
    if (interaction.commandName === "announce") {
      const text = interaction.options.getString("text", true).slice(0, 1800);
      const channel = interaction.options.getChannel("channel") || interaction.channel;
      await channel.send({
        embeds: [{
          title: "Announcement",
          description: text,
          color: 0xfbbf24,
          footer: { text: "Posted by " + hostOf(interaction) }
        }]
      });
      await interaction.reply({ ephemeral: true, content: "Posted in <#" + channel.id + ">." });
      return;
    }

    if (interaction.commandName === "session") {
      await interaction.reply({ ephemeral: true, content: "Sessions are not a command. Host one on the Guildora dashboard. If this server is linked, the session posts here." });
      return;
    }
    if (await handleExtra(interaction, client)) return;
    const blocked = blockReason(interaction.guild.id, interaction.commandName);
    if (blocked) {
      await interaction.reply({ ephemeral: true, content: blocked });
      return;
    }

    if (interaction.commandName === "system") {
      if (!canModerate(interaction.member)) {
        await interaction.reply({ ephemeral: true, content: "Only moderators can post system alerts." });
        return;
      }
      const status = interaction.options.getString("status");
      const name = interaction.options.getString("name");
      const reason = interaction.options.getString("reason") || "";
      const down = status === "offline";
      const ok = await postAlert(
        interaction.guild,
        down ? "System offline" : "System online",
        name + (down ? " is offline." : " is back online.") + (reason ? " " + reason : ""),
        down ? 0xef4444 : 0x22c55e
      );
      await interaction.reply({ ephemeral: true, content: ok ? "Alert posted." : "Set ALERT_CHANNEL_ID so the bot knows where to post." });
      return;
    }

    if (!canModerate(interaction.member)) {
      await interaction.reply({ ephemeral: true, content: "You need moderation permissions for that." });
      return;
    }

    if (interaction.commandName === "ban") {
      const user = interaction.options.getUser("user", true);
      const reason = interaction.options.getString("reason") || "Banned by Guildora";
      const days = interaction.options.getInteger("delete_days") || 0;
      const sent = await dmModeration(user, interaction.guild, "ban", reason);
      await interaction.guild.members.ban(user, { deleteMessageSeconds: Math.min(7, days) * 86400, reason });
      await logMod(interaction.guild, interaction.user.tag + " banned " + user.tag + ". " + reason);
      await interaction.reply({ ephemeral: true, content: "Banned " + user.tag + "." + (sent ? " A direct message was sent with the reason." : " Their direct messages are closed, so the notice could not be delivered.") });
      return;
    }
    if (interaction.commandName === "unban") {
      const userId = interaction.options.getString("user_id", true).replace(/\D/g, "");
      const reason = interaction.options.getString("reason") || "Unbanned by Guildora";
      await interaction.guild.bans.remove(userId, reason);
      await logMod(interaction.guild, interaction.user.tag + " unbanned " + userId + ". " + reason);
      await interaction.reply({ ephemeral: true, content: "Unbanned " + userId + "." });
      return;
    }
    if (interaction.commandName === "kick") {
      const member = interaction.options.getMember("user");
      const reason = interaction.options.getString("reason") || "Kicked by Guildora";
      if (!member) { await interaction.reply({ ephemeral: true, content: "That member is not in the server." }); return; }
      const sent = await dmModeration(member.user, interaction.guild, "kick", reason);
      await member.kick(reason);
      await logMod(interaction.guild, interaction.user.tag + " kicked " + member.user.tag + ". " + reason);
      await interaction.reply({ ephemeral: true, content: "Kicked " + member.user.tag + "." + (sent ? " A direct message was sent with the reason." : " Their direct messages are closed, so the notice could not be delivered.") });
      return;
    }
    if (interaction.commandName === "timeout") {
      const member = interaction.options.getMember("user");
      const minutes = interaction.options.getInteger("minutes", true);
      const reason = interaction.options.getString("reason") || "Timed out by Guildora";
      if (!member) { await interaction.reply({ ephemeral: true, content: "That member is not in the server." }); return; }
      await member.timeout(minutes * 60000, reason);
      await logMod(interaction.guild, interaction.user.tag + " timed out " + member.user.tag + " for " + minutes + " minutes. " + reason);
      await interaction.reply({ ephemeral: true, content: "Timed out " + member.user.tag + " for " + minutes + " minutes." });
      return;
    }
    if (interaction.commandName === "warn") {
      const user = interaction.options.getUser("user", true);
      const reason = interaction.options.getString("reason", true);
      const list = addWarning(interaction.guild.id, user.id, { reason, by: interaction.user.tag, at: Date.now() });
      await logMod(interaction.guild, interaction.user.tag + " warned " + user.tag + " (" + list.length + "). " + reason);
      await interaction.reply({ ephemeral: true, content: "Warned " + user.tag + ". They have " + list.length + " warning" + (list.length === 1 ? "" : "s") + "." });
      return;
    }
    if (interaction.commandName === "warnings") {
      const user = interaction.options.getUser("user", true);
      const list = warningsFor(interaction.guild.id, user.id);
      await interaction.reply({
        ephemeral: true,
        content: list.length ? list.map((w, i) => (i + 1) + ". " + w.reason + " — " + w.by).join("\n").slice(0, 1800) : "No warnings."
      });
      return;
    }
    if (interaction.commandName === "purge") {
      const count = interaction.options.getInteger("count", true);
      const removed = await interaction.channel.bulkDelete(count, true);
      await interaction.reply({ ephemeral: true, content: "Deleted " + removed.size + " messages." });
      return;
    }
    if (interaction.commandName === "lock" || interaction.commandName === "unlock") {
      const lock = interaction.commandName === "lock";
      await interaction.channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: lock ? false : null });
      await interaction.reply({ content: lock ? "Channel locked." : "Channel unlocked." });
      return;
    }
    if (interaction.commandName === "slowmode") {
      const seconds = interaction.options.getInteger("seconds", true);
      await interaction.channel.setRateLimitPerUser(seconds);
      await interaction.reply({ content: seconds ? "Slowmode is " + seconds + " seconds." : "Slowmode is off." });
    }
  } catch (error) {
    const text = "Discord refused that: " + (error && error.message ? error.message : "unknown error");
    if (interaction.deferred || interaction.replied) await interaction.editReply(text).catch(() => {});
    else await interaction.reply({ ephemeral: true, content: text }).catch(() => {});
  }
});

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString() || "{}")); }
      catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

function listenHttp() {
  const secret = process.env.BOT_HTTP_SECRET || "";
  if (!secret) return;
  const port = Number(process.env.PORT || 8787);
  http.createServer(async (req, res) => {
    if (req.method !== "POST" || !req.url || !req.url.startsWith("/guildora/")) {
      res.writeHead(404); res.end(); return;
    }
    if (req.headers.authorization !== "Bearer " + secret) {
      res.writeHead(401); res.end('{"ok":false}'); return;
    }
    try {
      const body = await readBody(req);
      if (req.url === "/guildora/link") {
      const row = takeLink(body.code);
      if (!row) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end('{"ok":false,"error":"That code expired or does not match. Run /connect again."}');
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        ok: true,
        guildId: row.guildId,
        guildName: row.guildName,
        guildIcon: row.guildIcon || "",
        channelId: row.channelId,
        userTag: row.userTag
      }));
      return;
    }
    if (req.url === "/guildora/config") {
      const id = String(body.guildId || "").replace(/\D/g, "");
      if (!id) throw new Error("Missing server.");
      let all = {};
      try { all = JSON.parse(fs.readFileSync("/tmp/guildora-bot-guilds.json", "utf8")); } catch (e) { all = {}; }
      all[id] = Object.assign({}, all[id] || {}, body, { guildId: id });
      fs.writeFileSync("/tmp/guildora-bot-guilds.json", JSON.stringify(all));
      res.writeHead(200, { "content-type": "application/json" });
      res.end('{"ok":true}');
      return;
    }
    if (req.url === "/guildora/webhook") {
      const channel = await client.channels.fetch(body.channelId);
      if (!channel || !channel.isTextBased()) throw new Error("Set a session channel on the bot server.");
      const hook = await ensureWebhook(channel, String(body.name || "Guildora session").slice(0, 80));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        ok: true,
        url: "https://discord.com/api/webhooks/" + hook.id + "/" + hook.token,
        name: hook.name
      }));
      return;
    }
    if (req.url === "/guildora/channels") {
      const guild = await client.guilds.fetch(body.guildId);
      const channels = await guild.channels.fetch();
      const list = [];
      channels.forEach((channel) => {
        if (!channel || channel.isThread?.() || !channel.isTextBased()) return;
        list.push({ id: channel.id, name: channel.name || "channel" });
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        ok: true,
        name: guild.name,
        icon: guild.iconURL({ extension: "png", size: 128 }) || "",
        channels: list
      }));
      return;
    }
    if (req.url === "/guildora/apply") {
      const guild = await client.guilds.fetch(body.guildId);
      const note = await applyAutomod(guild, body.automod || {});
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, note }));
      return;
    }
    if (req.url === "/guildora/alert") {
      const guild = await client.guilds.fetch(body.guildId);
      const down = body.status === "offline";
      const ok = await postAlert(
        guild,
        down ? "System offline" : "System online",
        (body.name || "Guildora") + (down ? " is offline." : " is back online.") + (body.reason ? " " + body.reason : ""),
        down ? 0xef4444 : 0x22c55e,
        body.channelId
      );
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: !!ok, error: ok ? "" : "Pick an alert channel in Modify." }));
      return;
    }
    const guild = await client.guilds.fetch(body.guildId || guildId);
      if (req.url === "/guildora/alert") {
        const down = body.status === "offline";
        await postAlert(guild, down ? "System offline" : "System online", (body.name || "Guildora") + (down ? " is offline." : " is back online."), down ? 0xef4444 : 0x22c55e);
      } else if (req.url === "/guildora/session") {
        const channel = await guild.channels.fetch(body.channelId || process.env.SESSION_CHANNEL_ID);
        if (body.action === "end") {
          const current = recall(guild.id + ":" + String(body.host || "").toLowerCase());
          if (current) await endSession(current);
        } else if (body.action === "update") {
          const current = recall(guild.id + ":" + String(body.host || "").toLowerCase());
          if (current) await editSession(current, { stage: body.stage, note: body.note, roster: body.roster || current.roster, title: body.title || current.title });
        } else {
          await startSession(guild, channel, body.host || "Host", body);
        }
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end('{"ok":true}');
    } catch (error) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: error.message || "failed" }));
    }
  }).listen(port);
}

async function register() {
  const rest = new REST({ version: "10" }).setToken(token);
  await rest.put(Routes.applicationCommands(clientId), { body: commands });
  if (guildId) await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
}

if (!token || !clientId) {
  console.error("Set DISCORD_TOKEN and CLIENT_ID. See .env.example.");
  process.exit(1);
}

client.once("ready", () => {
  console.log("Guildora bot online as " + client.user.tag);
  bootExtras(client);
  bootCommunity(client);
  listenHttp();
});

register().then(() => client.login(token)).catch((error) => {
  console.error(error);
  process.exit(1);
});
