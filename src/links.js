import crypto from "node:crypto";
import fs from "node:fs";

const file = "/tmp/guildora-link-codes.json";
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function read() {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return data && typeof data === "object" ? data : {};
  } catch (e) {
    return {};
  }
}

function write(links) {
  fs.writeFileSync(file, JSON.stringify(links));
}

function freshCode() {
  let code = "";
  for (let i = 0; i < 6; i += 1) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

function signingKey() {
  const raw = process.env.LINK_PRIVATE_KEY || "";
  if (!raw) return null;
  try {
    return crypto.createPrivateKey({ key: Buffer.from(raw, "base64"), format: "der", type: "pkcs8" });
  } catch (e) {
    return null;
  }
}

export function issueLink(entry) {
  const expires = Date.now() + 10 * 60 * 1000;
  const key = signingKey();
  if (key) {
    const payload = {
      g: String(entry.guildId || ""),
      n: String(entry.guildName || "").slice(0, 80),
      i: String(entry.guildIcon || "").slice(0, 180),
      c: String(entry.channelId || ""),
      u: String(entry.userTag || "").slice(0, 40),
      e: expires,
      w: String(entry.webhookUrl || ""),
      h: (Array.isArray(entry.channels) ? entry.channels : []).slice(0, 40).map(function (channel) {
        return { id: String(channel.id || ""), name: String(channel.name || "").slice(0, 80) };
      }).filter(function (channel) { return channel.id && channel.name; })
    };
    const data = Buffer.from(JSON.stringify(payload));
    const sig = crypto.sign(null, data, key);
    return {
      code: data.toString("base64url") + "." + sig.toString("base64url"),
      guildId: payload.g,
      guildName: payload.n,
      expires
    };
  }
  const links = read();
  const now = Date.now();
  Object.keys(links).forEach((code) => {
    const row = links[code];
    if (!row || row.used || row.expires < now) delete links[code];
  });
  let code = freshCode();
  while (links[code]) code = freshCode();
  links[code] = {
    code,
    guildId: entry.guildId,
    guildName: entry.guildName,
    guildIcon: entry.guildIcon || "",
    channelId: entry.channelId,
    userId: entry.userId,
    userTag: entry.userTag,
    expires,
    used: false
  };
  write(links);
  return links[code];
}

export function takeLink(raw) {
  const key = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const links = read();
  const row = links[key];
  if (!row || row.used || row.expires < Date.now()) return null;
  row.used = true;
  links[key] = row;
  write(links);
  return row;
}
