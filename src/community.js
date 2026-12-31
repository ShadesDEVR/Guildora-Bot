import fs from "node:fs";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder } from "discord.js";

const levelsFile = "/tmp/guildora-levels.json";
const starsFile = "/tmp/guildora-stars.json";

function read(path, fallback) {
  try {
    const data = JSON.parse(fs.readFileSync(path, "utf8"));
    return data && typeof data === "object" ? data : fallback;
  } catch (e) {
    return fallback;
  }
}

function write(path, data) {
  fs.writeFileSync(path, JSON.stringify(data));
}

function guilds() {
  return read("/tmp/guildora-bot-guilds.json", {});
}

function saveGuild(id, patch) {
  const all = guilds();
  all[id] = Object.assign({}, all[id] || {}, patch, { guildId: id });
  write("/tmp/guildora-bot-guilds.json", all);
  return all[id];
}

function cfg(guildId) {
  return guilds()[guildId] || {};
}

function moduleOff(guildId, key) {
  const modules = cfg(guildId).modules || {};
  return modules[key] === false;
}

export function addXp(interaction) {
  if (!interaction.guild || !interaction.user || interaction.user.bot) return;
  if (moduleOff(interaction.guild.id, "levels")) return;
  const all = read(levelsFile, {});
  const guild = all[interaction.guild.id] || {};
  const row = guild[interaction.user.id] || { xp: 0, name: interaction.user.username };
  row.xp += 8;
  row.name = interaction.user.username;
  guild[interaction.user.id] = row;
  all[interaction.guild.id] = guild;
  write(levelsFile, all);
}

function levelFor(xp) {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 20)) + 1;
}

export function communityCommands() {
  return [
    new SlashCommandBuilder().setName("rank").setDescription("Show your level from using commands")
      .addUserOption((o) => o.setName("user").setDescription("Someone else")),
    new SlashCommandBuilder().setName("cmd").setDescription("Run or manage a custom command")
      .addSubcommand((s) => s.setName("run").setDescription("Run a saved command").addStringOption((o) => o.setName("name").setDescription("Command name").setRequired(true)))
      .addSubcommand((s) => s.setName("add").setDescription("Save a custom command").addStringOption((o) => o.setName("name").setDescription("One word").setRequired(true)).addStringOption((o) => o.setName("response").setDescription("What the bot says").setRequired(true)))
      .addSubcommand((s) => s.setName("list").setDescription("List custom commands")),
    new SlashCommandBuilder().setName("roles").setDescription("Post reaction-role buttons")
      .addRoleOption((o) => o.setName("role").setDescription("Add this role to the panel"))
      .addStringOption((o) => o.setName("label").setDescription("Button text")),
    new SlashCommandBuilder().setName("testwelcome").setDescription("Post the welcome message into its channel")
  ].map((cmd) => cmd.toJSON());
}

function roleRows(list) {
  const buttons = list.slice(0, 8).map((item) => new ButtonBuilder()
    .setCustomId("rr:" + item.roleId)
    .setLabel(String(item.label || "Role").slice(0, 80))
    .setStyle(ButtonStyle.Secondary));
  const rows = [];
  for (let i = 0; i < buttons.length; i += 4) rows.push(new ActionRowBuilder().addComponents(buttons.slice(i, i + 4)));
  return rows;
}

export function bootCommunity(client) {
  client.on("messageReactionAdd", async (reaction, user) => {
    try {
      if (user.bot) return;
      if (reaction.partial) reaction = await reaction.fetch();
      if (reaction.emoji.name !== "⭐") return;
      const message = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
      if (!message.guild || message.author.bot) return;
      if (moduleOff(message.guild.id, "starboard")) return;
      const star = row.starboard || {};
      if (!star.channelId) return;
      const need = Math.max(1, Number(star.threshold) || 3);
      if (reaction.count < need) return;
      const stars = read(starsFile, {});
      const key = message.id;
      if (stars[key]) return;
      const channel = await message.guild.channels.fetch(star.channelId).catch(() => null);
      if (!channel || !channel.isTextBased()) return;
      const sent = await channel.send({
        embeds: [{
          title: "Starboard",
          description: (message.content || "(no text)").slice(0, 1500),
          color: 0xfbbf24,
          fields: [{ name: "Jump", value: message.url }],
          footer: { text: message.author.tag + " · " + reaction.count + " stars" }
        }]
      });
      stars[key] = sent.id;
      write(starsFile, stars);
    } catch (e) {}
  });
}

export async function handleCommunity(interaction) {
  if (interaction.isButton() && interaction.customId.startsWith("rr:")) {
    const roleId = interaction.customId.slice(3).replace(/\D/g, "");
    const member = interaction.member;
    if (!member || !roleId) return true;
    const has = member.roles.cache.has(roleId);
    if (has) await member.roles.remove(roleId).catch(() => null);
    else await member.roles.add(roleId).catch(() => null);
    await interaction.reply({ ephemeral: true, content: has ? "Role removed." : "Role added." });
    return true;
  }
  if (!interaction.isChatInputCommand()) return false;
  const name = interaction.commandName;
  if (!["rank", "cmd", "roles", "testwelcome"].includes(name)) return false;
  if (name === "rank") {
    if (moduleOff(interaction.guild.id, "levels")) {
      await interaction.reply({ ephemeral: true, content: "Levels are off in the bot dashboard." });
      return true;
    }
    const user = interaction.options.getUser("user") || interaction.user;
    const row = (read(levelsFile, {})[interaction.guild.id] || {})[user.id] || { xp: 0 };
    const level = levelFor(row.xp || 0);
    await interaction.reply({ ephemeral: true, content: user.username + " is level " + level + " (" + (row.xp || 0) + " xp). You earn xp by using Guildora commands." });
    return true;
  }
  if (name === "cmd") {
    if (moduleOff(interaction.guild.id, "commands")) {
      await interaction.reply({ ephemeral: true, content: "Custom commands are off in the bot dashboard." });
      return true;
    }
    const sub = interaction.options.getSubcommand();
    const saved = Array.isArray(cfg(interaction.guild.id).customCommands) ? cfg(interaction.guild.id).customCommands : [];
    if (sub === "list") {
      await interaction.reply({ ephemeral: true, content: saved.length ? saved.map((item) => item.name).join(", ") : "No custom commands yet. Add them on the dashboard or with /cmd add." });
      return true;
    }
    if (sub === "add") {
      if (!interaction.memberPermissions || !interaction.memberPermissions.has("ManageGuild")) {
        await interaction.reply({ ephemeral: true, content: "You need Manage Server to add a command." });
        return true;
      }
      const commandName = interaction.options.getString("name", true).toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 20);
      const response = interaction.options.getString("response", true).slice(0, 500);
      if (!commandName) {
        await interaction.reply({ ephemeral: true, content: "Use letters and numbers for the name." });
        return true;
      }
      const next = saved.filter((item) => item.name !== commandName).concat([{ name: commandName, response }]).slice(0, 12);
      saveGuild(interaction.guild.id, { customCommands: next });
      await interaction.reply({ ephemeral: true, content: "Saved /cmd run name:" + commandName });
      return true;
    }
    const commandName = interaction.options.getString("name", true).toLowerCase();
    const hit = saved.find((item) => item.name === commandName);
    if (!hit) {
      await interaction.reply({ ephemeral: true, content: "No command named " + commandName + "." });
      return true;
    }
    await interaction.reply({ content: String(hit.response).slice(0, 500).replaceAll("{user}", "<@" + interaction.user.id + ">").replaceAll("{server}", interaction.guild.name) });
    return true;
  }
  if (name === "testwelcome") {
    const welcome = cfg(interaction.guild.id).welcome || {};
    const text = String(welcome.message || "Welcome to {server}, {user}.").replaceAll("{user}", "<@" + interaction.user.id + ">").replaceAll("{server}", interaction.guild.name);
    const channelId = welcome.channelId || interaction.channelId;
    const channel = await interaction.guild.channels.fetch(channelId).catch(() => interaction.channel);
    await channel.send({ embeds: [{ title: "Welcome", description: text.slice(0, 1500), color: 0xfbbf24 }] });
    await interaction.reply({ ephemeral: true, content: "Posted the welcome message." });
    return true;
  }
  if (moduleOff(interaction.guild.id, "roles")) {
    await interaction.reply({ ephemeral: true, content: "Reaction roles are off in the bot dashboard." });
    return true;
  }
  let list = Array.isArray(cfg(interaction.guild.id).reactionRoles) ? cfg(interaction.guild.id).reactionRoles.slice() : [];
  const role = interaction.options.getRole("role");
  const label = interaction.options.getString("label");
  if (role) {
    list = list.filter((item) => item.roleId !== role.id).concat([{ roleId: role.id, label: label || role.name }]).slice(0, 8);
    saveGuild(interaction.guild.id, { reactionRoles: list });
  }
  if (!list.length) {
    await interaction.reply({ ephemeral: true, content: "Add a role on the dashboard, or run /roles role:@Role label:Member." });
    return true;
  }
  await interaction.reply({ content: "Pick a role. Click again to take it off.", components: roleRows(list) });
  return true;
}
