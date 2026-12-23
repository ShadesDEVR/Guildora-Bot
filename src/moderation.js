import { PermissionFlagsBits } from "discord.js";
import { loadState, saveState } from "./store.js";

export function canModerate(member) {
  if (!member) return false;
  return member.permissions.has(PermissionFlagsBits.BanMembers)
    || member.permissions.has(PermissionFlagsBits.KickMembers)
    || member.permissions.has(PermissionFlagsBits.ModerateMembers);
}

export function addWarning(guildId, userId, entry) {
  const state = loadState();
  const key = guildId + ":" + userId;
  state.warnings[key] = state.warnings[key] || [];
  state.warnings[key].push(entry);
  saveState(state);
  return state.warnings[key];
}

export function warningsFor(guildId, userId) {
  const state = loadState();
  return state.warnings[guildId + ":" + userId] || [];
}

export async function logMod(guild, text) {
  const channelId = process.env.ALERT_CHANNEL_ID;
  if (!channelId) return;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) return;
  await channel.send({
    embeds: [{
      title: "Moderation",
      description: String(text).slice(0, 4000),
      color: 0xef4444,
      footer: { text: "Guildora" },
      timestamp: new Date().toISOString()
    }]
  }).catch(() => {});
}
