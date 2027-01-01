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

export async function dmModeration(user, guild, action, reason) {
  const title = action === "ban" ? "You have been banned" : "You have been removed";
  const detail = action === "ban"
    ? "Your access to this server has been removed. The moderation team recorded this decision."
    : "You were removed from this server. You can rejoin only if the server still allows it.";
  try {
    await user.send({
      embeds: [{
        author: { name: guild.name, icon_url: guild.iconURL({ size: 128 }) || undefined },
        title,
        description: detail,
        color: 0x27272a,
        fields: [
          { name: "Server", value: guild.name, inline: true },
          { name: "Action", value: action === "ban" ? "Ban" : "Kick", inline: true },
          { name: "Reason", value: String(reason || "No reason was given.").slice(0, 1000) }
        ],
        footer: { text: "Guildora. Contact the server staff if you think this was a mistake." },
        timestamp: new Date().toISOString()
      }]
    });
    return true;
  } catch (e) {
    return false;
  }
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
