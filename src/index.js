import http from "node:http";
import fs from "node:fs";
import {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType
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
import { canModerate, addWarning, warningsFor, logMod } from "./moderation.js";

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
    .setName("session")
    .setDescription("Host a live Guildora session webhook")
    .addSubcommand((sub) => sub.setName("start").setDescription("Create a webhook named after you and post the session")
      .addStringOption((o) => o.setName("title").setDescription("What the session is").setRequired(true))
      .addStringOption((o) => o.setName("stage").setDescription("Starting stage"))
      .addChannelOption((o) => o.setName("channel").setDescription("Channel for the webhook").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
    .addSubcommand((sub) => sub.setName("update").setDescription("Edit the live session post")
      .addStringOption((o) => o.setName("stage").setDescription("New stage"))
      .addStringOption((o) => o.setName("note").setDescription("Note on the card"))
      .addStringOption((o) => o.setName("roster").setDescription("Comma separated names")))
    .addSubcommand((sub) => sub.setName("end").setDescription("Say the session concluded, then delete the post"))
    .addSubcommand((sub) => sub.setName("list").setDescription("Show live sessions in this server")),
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
  new SlashCommandBuilder().setName("guildora").setDescription("What this bot can do")
].map((cmd) => cmd.toJSON());

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildModeration
  ]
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

async function postAlert(guild, title, description, color) {
  const id = process.env.ALERT_CHANNEL_ID;
  const channel = id ? await guild.channels.fetch(id).catch(() => null) : null;
  const target = channel && channel.isTextBased() ? channel : null;
  if (!target) return false;
  await target.send({
    embeds: [{
      title,
      description: description.slice(0, 4000),
      color,
      footer: { text: "Guildora" },
      timestamp: new Date().toISOString()
    }]
  });
  return true;
}

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand() || !interaction.guild) return;
  try {
    if (interaction.commandName === "guildora") {
      await interaction.reply({
        ephemeral: true,
        content: [
          "Guildora bot",
          "/session start creates a webhook named after the host, like GSDobie's session, and keeps that post live.",
          "/session update changes the stage, note, or roster on the same post.",
          "/session end says SESSION CONCLUDED REMOVING IN 3, then deletes it.",
          "/system posts when a system is offline or back.",
          "Moderation: /ban /unban /kick /timeout /warn /warnings /purge /lock /unlock /slowmode."
        ].join("\n")
      });
      return;
    }

    if (interaction.commandName === "session") {
      const sub = interaction.options.getSubcommand();
      const key = interaction.guild.id + ":" + hostOf(interaction).toLowerCase();
      if (sub === "list") {
        const rows = listSessions().filter((s) => s.id.startsWith(interaction.guild.id + ":") && s.status !== "ended");
        await interaction.reply({
          ephemeral: true,
          content: rows.length ? rows.map((s) => sessionName(s.host) + " · " + s.title + " · " + s.stage).join("\n") : "No live sessions."
        });
        return;
      }
      if (sub === "start") {
        await interaction.deferReply({ ephemeral: true });
        const channel = await sessionChannel(interaction);
        const session = await startSession(interaction.guild, channel, hostOf(interaction), {
          title: interaction.options.getString("title"),
          stage: interaction.options.getString("stage") || "Starting"
        });
        await interaction.editReply("Posted **" + sessionName(session.host) + "** in <#" + channel.id + ">.");
        return;
      }
      const current = recall(key);
      if (!current) {
        await interaction.reply({ ephemeral: true, content: "You do not have a live session. Use /session start." });
        return;
      }
      if (sub === "end") {
        await interaction.reply({ ephemeral: true, content: "Session concluded. The Discord post deletes in 3 seconds." });
        await endSession(current);
        return;
      }
      const rosterRaw = interaction.options.getString("roster");
      await editSession(current, {
        stage: interaction.options.getString("stage") || current.stage,
        note: interaction.options.getString("note") || current.note,
        roster: rosterRaw ? rosterRaw.split(",").map((n) => n.trim()).filter(Boolean) : current.roster
      });
      await interaction.reply({ ephemeral: true, content: "Updated " + sessionName(current.host) + "." });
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
      await interaction.guild.members.ban(user, { deleteMessageSeconds: Math.min(7, days) * 86400, reason });
      await logMod(interaction.guild, interaction.user.tag + " banned " + user.tag + ". " + reason);
      await interaction.reply({ ephemeral: true, content: "Banned " + user.tag + "." });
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
      await member.kick(reason);
      await logMod(interaction.guild, interaction.user.tag + " kicked " + member.user.tag + ". " + reason);
      await interaction.reply({ ephemeral: true, content: "Kicked " + member.user.tag + "." });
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
  if (guildId) await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
  else await rest.put(Routes.applicationCommands(clientId), { body: commands });
}

if (!token || !clientId) {
  console.error("Set DISCORD_TOKEN and CLIENT_ID. See .env.example.");
  process.exit(1);
}

client.once("ready", () => {
  console.log("Guildora bot online as " + client.user.tag);
  listenHttp();
});

register().then(() => client.login(token)).catch((error) => {
  console.error(error);
  process.exit(1);
});
