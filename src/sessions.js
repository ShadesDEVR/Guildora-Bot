import { loadState, saveState } from "./store.js";

export function sessionName(host) {
  const name = String(host || "Host").replace(/^@/, "").trim().slice(0, 70) || "Host";
  return /s$/i.test(name) ? name + "' session" : name + "'s session";
}

export function sessionEmbed(session) {
  const roster = (session.roster || []).filter(Boolean);
  const live = session.status !== "ended";
  return {
    title: live ? "SESSION ALERT" : "SESSION CONCLUDED",
    color: live ? 0xfbbf24 : 0x64748b,
    description: [
      "**Host:** " + session.host,
      session.title ? "**Session:** " + session.title : "",
      session.stage ? "**Stage:** " + session.stage : "",
      roster.length ? "**Roster:** " + roster.map((n) => "@" + n).join(", ") : "",
      session.note || ""
    ].filter(Boolean).join("\n").slice(0, 4000),
    footer: { text: "Guildora" },
    timestamp: new Date().toISOString()
  };
}

export async function ensureWebhook(channel, name) {
  const hooks = await channel.fetchWebhooks();
  const existing = hooks.find((hook) => hook.name === name);
  if (existing) return existing;
  return channel.createWebhook({ name, reason: "Guildora session for " + name });
}

export function remember(id, session) {
  const state = loadState();
  state.sessions[id] = session;
  saveState(state);
}

export function recall(id) {
  return loadState().sessions[id] || null;
}

export function forget(id) {
  const state = loadState();
  delete state.sessions[id];
  saveState(state);
}

export function listSessions() {
  return Object.values(loadState().sessions || {});
}
