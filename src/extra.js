import fs from "node:fs";
import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from "discord.js";
import { warningsFor, logMod, dmModeration } from "./moderation.js";

const file = "/tmp/guildora-bot-guilds.json";
const remindFile = "/tmp/guildora-reminders.json";
const polls = new Map();
const giveaways = new Map();
const PRO = new Set(["embed", "ticket", "giveaway", "steal", "banner"]);

function read(path, fallback) {
  try {
    const data = JSON.parse(fs.readFileSync(path, "utf8"));
    return data && typeof data === "object" ? data : fallback;
  } catch (e) {
    return fallback;
  }
}

export function loadGuilds() {
  return read(file, {});
}

function paidPlan(plan) {
  const p = String(plan || "");
  return p === "Premium" || p === "Guild+" || p === "Plus" || p === "Ultimate" || p === "Guild Plus" || p === "Guild Ultimate";
}

export function isPro(guildId) {
  const row = loadGuilds()[guildId] || {};
  return row.premium === true || paidPlan(row.plan);
}

export function blockReason(guildId, command) {
  const row = loadGuilds()[guildId] || {};
  const modules = row.modules || {};
  const proCommands = PRO;
  if (proCommands.has(command) && !isPro(guildId)) return "That command needs Premium. Premium, Guild Plus, or Guild Ultimate unlocks it. Open the bot dashboard and press Save.";
  const mod = ["ban", "unban", "softban", "kick", "timeout", "warn", "warnings", "clearwarns", "purge", "lock", "unlock", "slowmode", "nick", "role", "log"];
  if (mod.includes(command) && modules.moderation === false) return "Moderation is off for this server. Turn it on in the bot dashboard.";
  if (["poll", "remind", "calc", "choose", "coin", "dice", "8ball"].includes(command) && modules.fun === false) return "Fun commands are off for this server.";
  if (proCommands.has(command) && modules.pro === false) return "Pro modules are off for this server.";
  return "";
}

function textChannel(channel) {
  return channel && typeof channel.isTextBased === "function" && channel.isTextBased();
}

export function extraCommands() {
  const user = new SlashCommandBuilder().setName("user").setDescription("Show a member's account info")
    .addUserOption((o) => o.setName("user").setDescription("Member"));
  const server = new SlashCommandBuilder().setName("server").setDescription("Show this server");
  const avatar = new SlashCommandBuilder().setName("avatar").setDescription("Show an avatar")
    .addUserOption((o) => o.setName("user").setDescription("Member"));
  const members = new SlashCommandBuilder().setName("members").setDescription("How many people are in the server");
  const invite = new SlashCommandBuilder().setName("invite").setDescription("Invite Guildora to a server");
  const modules = new SlashCommandBuilder().setName("modules").setDescription("Which modules are on");
  const poll = new SlashCommandBuilder().setName("poll").setDescription("Post a button poll")
    .addStringOption((o) => o.setName("question").setDescription("Question").setRequired(true))
    .addStringOption((o) => o.setName("option1").setDescription("First choice").setRequired(true))
    .addStringOption((o) => o.setName("option2").setDescription("Second choice").setRequired(true))
    .addStringOption((o) => o.setName("option3").setDescription("Third choice"))
    .addStringOption((o) => o.setName("option4").setDescription("Fourth choice"));
  const remind = new SlashCommandBuilder().setName("remind").setDescription("Ping you later in this channel")
    .addIntegerOption((o) => o.setName("minutes").setDescription("How long to wait").setRequired(true).setMinValue(1).setMaxValue(1440))
    .addStringOption((o) => o.setName("text").setDescription("What to remind you").setRequired(true));
  const calc = new SlashCommandBuilder().setName("calc").setDescription("Simple math")
    .addStringOption((o) => o.setName("expression").setDescription("Example: (12+4)*2").setRequired(true));
  const choose = new SlashCommandBuilder().setName("choose").setDescription("Pick one option")
    .addStringOption((o) => o.setName("options").setDescription("Comma separated").setRequired(true));
  const coin = new SlashCommandBuilder().setName("coin").setDescription("Flip a coin");
  const dice = new SlashCommandBuilder().setName("dice").setDescription("Roll a die")
    .addIntegerOption((o) => o.setName("sides").setDescription("Sides").setMinValue(2).setMaxValue(1000));
  const ball = new SlashCommandBuilder().setName("8ball").setDescription("Ask a yes or no question")
    .addStringOption((o) => o.setName("question").setDescription("Question").setRequired(true));
  const role = new SlashCommandBuilder().setName("role").setDescription("Add or remove a role")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addStringOption((o) => o.setName("action").setDescription("add or remove").setRequired(true).addChoices(
      { name: "Add", value: "add" },
      { name: "Remove", value: "remove" }
    ))
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
    .addRoleOption((o) => o.setName("role").setDescription("Role").setRequired(true));
  const nick = new SlashCommandBuilder().setName("nick").setDescription("Change a nickname")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames)
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
    .addStringOption((o) => o.setName("name").setDescription("Leave empty to clear"));
  const softban = new SlashCommandBuilder().setName("softban").setDescription("Ban and unban to delete recent messages")
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Why"));
  const clearwarns = new SlashCommandBuilder().setName("clearwarns").setDescription("Clear stored warnings")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member").setRequired(true));
  const log = new SlashCommandBuilder().setName("log").setDescription("Set the moderation log channel")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("channel").setDescription("Log channel").setRequired(true).addChannelTypes(ChannelType.GuildText));
  const embed = new SlashCommandBuilder().setName("embed").setDescription("Pro. Post your own embed")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((o) => o.setName("title").setDescription("Title").setRequired(true))
    .addStringOption((o) => o.setName("text").setDescription("Body").setRequired(true))
    .addChannelOption((o) => o.setName("channel").setDescription("Channel").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement));
  const ticket = new SlashCommandBuilder().setName("ticket").setDescription("Pro. Open a private ticket channel")
    .addStringOption((o) => o.setName("topic").setDescription("What you need"));
  const giveaway = new SlashCommandBuilder().setName("giveaway").setDescription("Pro. Start a giveaway")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName("prize").setDescription("Prize").setRequired(true))
    .addIntegerOption((o) => o.setName("minutes").setDescription("How long").setRequired(true).setMinValue(1).setMaxValue(1440));
  const steal = new SlashCommandBuilder().setName("steal").setDescription("Pro. Copy a custom emoji into this server")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuildExpressions)
    .addStringOption((o) => o.setName("emoji").setDescription("Custom emoji or image URL").setRequired(true))
    .addStringOption((o) => o.setName("name").setDescription("Name to save it as"));
  const banner = new SlashCommandBuilder().setName("banner").setDescription("Pro. Show the server banner");
  return [user, server, avatar, members, invite, modules, poll, remind, calc, choose, coin, dice, ball, role, nick, softban, clearwarns, log, embed, ticket, giveaway, steal, banner].map((cmd) => cmd.toJSON());
}

function answers() {
  return ["Yes.", "No.", "Maybe.", "Ask again later.", "It is likely.", "Don't count on it.", "Signs point to yes."];
}

function armReminder(client, row) {
  const wait = Math.max(0, row.at - Date.now());
  setTimeout(async () => {
    try {
      const channel = await client.channels.fetch(row.channelId);
      if (channel && channel.isTextBased()) await channel.send({ content: "<@" + row.userId + "> " + row.text });
    } catch (e) {}
    const rows = read(remindFile, []);
    fs.writeFileSync(remindFile, JSON.stringify(rows.filter((item) => item.id !== row.id)));
  }, wait);
}

export function bootExtras(client) {
  const rows = read(remindFile, []);
  rows.forEach((row) => armReminder(client, row));
}

async function handleButton(interaction) {
  if (interaction.customId.startsWith("poll:")) {
    const poll = polls.get(interaction.message.id);
    if (!poll) {
      await interaction.reply({ ephemeral: true, content: "That poll is closed." });
      return true;
    }
    const choice = Number(interaction.customId.split(":")[1]);
    poll.votes.set(interaction.user.id, choice);
    const counts = poll.options.map((_, i) => 0);
    poll.votes.forEach((value) => { counts[value] += 1; });
    await interaction.update({
      content: "**" + poll.question + "**\n" + poll.options.map((label, i) => label + " — " + counts[i]).join("\n")
    });
    return true;
  }
  if (interaction.customId === "giveaway:enter") {
    const giveaway = giveaways.get(interaction.message.id);
    if (!giveaway || giveaway.done) {
      await interaction.reply({ ephemeral: true, content: "That giveaway is over." });
      return true;
    }
    giveaway.users.add(interaction.user.id);
    await interaction.reply({ ephemeral: true, content: "You are in. " + giveaway.users.size + " entered." });
    return true;
  }
  if (interaction.customId === "ticket:close") {
    await interaction.reply({ content: "Closing this ticket." });
    setTimeout(() => interaction.channel.delete("Ticket closed").catch(() => {}), 2000);
    return true;
  }
  return false;
}

export async function handleExtra(interaction, client) {
  if (interaction.isButton()) return handleButton(interaction);
  if (!interaction.isChatInputCommand()) return false;
  const name = interaction.commandName;
  const known = new Set(extraCommands().map((cmd) => cmd.name));
  if (!known.has(name)) return false;
  const blocked = blockReason(interaction.guild.id, name);
  if (blocked) {
    await interaction.reply({ ephemeral: true, content: blocked });
    return true;
  }
  if (name === "user") {
    const user = interaction.options.getUser("user") || interaction.user;
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    const roles = member ? member.roles.cache.filter((role) => role.id !== interaction.guild.id).map((role) => role.name).slice(0, 12).join(", ") : "";
    await interaction.reply({
      ephemeral: true,
      embeds: [{
        title: user.tag,
        thumbnail: { url: user.displayAvatarURL({ size: 256 }) },
        color: 0xfbbf24,
        description: [
          "**Id:** " + user.id,
          "**Created:** <t:" + Math.floor(user.createdTimestamp / 1000) + ":R>",
          member && member.joinedTimestamp ? "**Joined:** <t:" + Math.floor(member.joinedTimestamp / 1000) + ":R>" : "",
          roles ? "**Roles:** " + roles : ""
        ].filter(Boolean).join("\n")
      }]
    });
    return true;
  }
  if (name === "server") {
    const guild = interaction.guild;
    await interaction.reply({
      ephemeral: true,
      embeds: [{
        title: guild.name,
        color: 0xfbbf24,
        description: [
          "**Id:** " + guild.id,
          "**Owner:** <@" + guild.ownerId + ">",
          "**Members:** " + guild.memberCount,
          "**Boosts:** " + (guild.premiumSubscriptionCount || 0),
          "**Pro:** " + (isPro(guild.id) ? "Yes" : "No")
        ].join("\n")
      }]
    });
    return true;
  }
  if (name === "avatar") {
    const user = interaction.options.getUser("user") || interaction.user;
    await interaction.reply({ content: user.displayAvatarURL({ size: 512 }) });
    return true;
  }
  if (name === "members") {
    await interaction.reply({ ephemeral: true, content: interaction.guild.name + " has " + interaction.guild.memberCount + " members." });
    return true;
  }
  if (name === "invite") {
    await interaction.reply({
      ephemeral: true,
      content: "https://discord.com/oauth2/authorize?client_id=1585405480430338101&permissions=1100048591894&scope=bot%20applications.commands"
    });
    return true;
  }
  if (name === "modules") {
    const row = loadGuilds()[interaction.guild.id] || {};
    const modules = row.modules || {};
    await interaction.reply({
      ephemeral: true,
      content: [
        "Plan: " + (row.pro ? "Pro" : "Free"),
        "Moderation: " + (modules.moderation === false ? "off" : "on"),
        "Sessions: " + (modules.sessions === false ? "off" : "on"),
        "Fun: " + (modules.fun === false ? "off" : "on"),
        "Pro tools: " + (row.pro && modules.pro !== false ? "on" : "locked")
      ].join("\n")
    });
    return true;
  }
  if (name === "poll") {
    const options = ["option1", "option2", "option3", "option4"].map((key) => interaction.options.getString(key)).filter(Boolean).slice(0, 4);
    const question = interaction.options.getString("question", true).slice(0, 200);
    const sent = await interaction.reply({
      fetchReply: true,
      content: "**" + question + "**\n" + options.map((label) => label + " — 0").join("\n"),
      components: [{
        type: 1,
        components: options.map((label, i) => ({ type: 2, style: 1, label: label.slice(0, 80), custom_id: "poll:" + i }))
      }]
    });
    polls.set(sent.id, { question, options, votes: new Map() });
    return true;
  }
  if (name === "remind") {
    const minutes = interaction.options.getInteger("minutes", true);
    const text = interaction.options.getString("text", true).slice(0, 300);
    const row = { id: Date.now() + ":" + interaction.user.id, at: Date.now() + minutes * 60000, channelId: interaction.channelId, userId: interaction.user.id, text };
    const rows = read(remindFile, []);
    rows.push(row);
    fs.writeFileSync(remindFile, JSON.stringify(rows));
    armReminder(client, row);
    await interaction.reply({ ephemeral: true, content: "I will remind you in " + minutes + " minutes." });
    return true;
  }
  if (name === "calc") {
    const expression = interaction.options.getString("expression", true);
    if (!/^[\d+\-*/().\s]+$/.test(expression) || expression.length > 80) {
      await interaction.reply({ ephemeral: true, content: "Use only numbers and + - * / ( )." });
      return true;
    }
    try {
      const value = Function("\"use strict\"; return (" + expression + ")")();
      if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("bad");
      await interaction.reply({ content: expression + " = **" + value + "**" });
    } catch (e) {
      await interaction.reply({ ephemeral: true, content: "I could not do that math." });
    }
    return true;
  }
  if (name === "choose") {
    const options = interaction.options.getString("options", true).split(",").map((item) => item.trim()).filter(Boolean);
    if (options.length < 2) {
      await interaction.reply({ ephemeral: true, content: "Give at least two options, separated by commas." });
      return true;
    }
    await interaction.reply({ content: "I pick **" + options[Math.floor(Math.random() * options.length)] + "**." });
    return true;
  }
  if (name === "coin") {
    await interaction.reply({ content: Math.random() < 0.5 ? "Heads." : "Tails." });
    return true;
  }
  if (name === "dice") {
    const sides = interaction.options.getInteger("sides") || 6;
    await interaction.reply({ content: "You rolled **" + (1 + Math.floor(Math.random() * sides)) + "** on a d" + sides + "." });
    return true;
  }
  if (name === "8ball") {
    await interaction.reply({ content: answers()[Math.floor(Math.random() * answers().length)] });
    return true;
  }
  if (name === "role") {
    const member = interaction.options.getMember("user");
    const role = interaction.options.getRole("role", true);
    if (!member) { await interaction.reply({ ephemeral: true, content: "That person is not in the server." }); return true; }
    if (interaction.options.getString("action") === "remove") await member.roles.remove(role);
    else await member.roles.add(role);
    await interaction.reply({ ephemeral: true, content: "Updated roles for " + member.user.tag + "." });
    return true;
  }
  if (name === "nick") {
    const member = interaction.options.getMember("user");
    if (!member) { await interaction.reply({ ephemeral: true, content: "That person is not in the server." }); return true; }
    await member.setNickname(interaction.options.getString("name") || null);
    await interaction.reply({ ephemeral: true, content: "Nickname updated." });
    return true;
  }
  if (name === "softban") {
    const user = interaction.options.getUser("user", true);
    const reason = interaction.options.getString("reason") || "Softbanned by Guildora";
    const sent = await dmModeration(user, interaction.guild, "ban", reason);
    await interaction.guild.members.ban(user, { deleteMessageSeconds: 7 * 86400, reason });
    await interaction.guild.bans.remove(user.id, reason);
    await logMod(interaction.guild, interaction.user.tag + " softbanned " + user.tag + ". " + reason);
    await interaction.reply({ ephemeral: true, content: "Softbanned " + user.tag + "." + (sent ? " A direct message was sent with the reason." : " Their direct messages are closed, so the notice could not be delivered.") });
    return true;
  }
  if (name === "clearwarns") {
    const user = interaction.options.getUser("user", true);
    const { loadState, saveState } = await import("./store.js");
    const state = loadState();
    state.warnings = state.warnings || {};
    const had = (warningsFor(interaction.guild.id, user.id) || []).length;
    delete state.warnings[interaction.guild.id + ":" + user.id];
    saveState(state);
    await interaction.reply({ ephemeral: true, content: "Cleared " + had + " warning" + (had === 1 ? "" : "s") + "." });
    return true;
  }
  if (name === "log") {
    const channel = interaction.options.getChannel("channel", true);
    const all = loadGuilds();
    all[interaction.guild.id] = Object.assign({ modules: {} }, all[interaction.guild.id], { logChannel: channel.id, name: interaction.guild.name });
    fs.writeFileSync(file, JSON.stringify(all));
    await interaction.reply({ ephemeral: true, content: "Moderation logs will try <#" + channel.id + ">." });
    return true;
  }
  if (name === "embed") {
    const channel = interaction.options.getChannel("channel") || interaction.channel;
    await channel.send({
      embeds: [{
        title: interaction.options.getString("title", true).slice(0, 200),
        description: interaction.options.getString("text", true).slice(0, 4000),
        color: 0xfbbf24,
        footer: { text: "Guildora" }
      }]
    });
    await interaction.reply({ ephemeral: true, content: "Posted." });
    return true;
  }
  if (name === "ticket") {
    const topic = interaction.options.getString("topic") || "Support";
    const channel = await interaction.guild.channels.create({
      name: "ticket-" + interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16),
      type: ChannelType.GuildText,
      permissionOverwrites: [
        { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
        { id: interaction.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }
      ]
    });
    await channel.send({
      content: "<@" + interaction.user.id + "> " + topic,
      components: [{ type: 1, components: [{ type: 2, style: 4, label: "Close ticket", custom_id: "ticket:close" }] }]
    });
    await interaction.reply({ ephemeral: true, content: "Opened <#" + channel.id + ">." });
    return true;
  }
  if (name === "giveaway") {
    const prize = interaction.options.getString("prize", true).slice(0, 100);
    const minutes = interaction.options.getInteger("minutes", true);
    const sent = await interaction.reply({
      fetchReply: true,
      embeds: [{ title: "Giveaway", description: "**" + prize + "**\nEnds in " + minutes + " minutes. Press Enter.", color: 0xfbbf24 }],
      components: [{ type: 1, components: [{ type: 2, style: 1, label: "Enter", custom_id: "giveaway:enter" }] }]
    });
    const giveaway = { prize, users: new Set(), done: false };
    giveaways.set(sent.id, giveaway);
    setTimeout(async () => {
      giveaway.done = true;
      const ids = Array.from(giveaway.users);
      const winner = ids.length ? ids[Math.floor(Math.random() * ids.length)] : "";
      try {
        await sent.edit({
          embeds: [{ title: "Giveaway ended", description: winner ? "Winner: <@" + winner + ">\nPrize: " + prize : "Nobody entered.\nPrize: " + prize, color: 0x64748b }],
          components: []
        });
      } catch (e) {}
    }, minutes * 60000);
    return true;
  }
  if (name === "steal") {
    const raw = interaction.options.getString("emoji", true);
    const named = (interaction.options.getString("name") || "").replace(/[^a-zA-Z0-9_]/g, "").slice(0, 32);
    const match = raw.match(/<?(a)?:(\w+):(\d+)>?/);
    const image = match ? "https://cdn.discordapp.com/emojis/" + match[3] + "." + (match[1] ? "gif" : "png") : raw;
    const emojiName = named || (match ? match[2] : "guildora");
    if (!/^https?:\/\//.test(image)) {
      await interaction.reply({ ephemeral: true, content: "Paste a custom emoji or an image URL." });
      return true;
    }
    await interaction.guild.emojis.create({ attachment: image, name: emojiName });
    await interaction.reply({ ephemeral: true, content: "Added :" + emojiName + ":." });
    return true;
  }
  if (name === "banner") {
    const url = interaction.guild.bannerURL({ size: 512 });
    await interaction.reply({ ephemeral: true, content: url || "This server has no banner." });
    return true;
  }
  return false;
}
