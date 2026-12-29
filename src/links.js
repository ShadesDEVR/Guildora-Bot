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

export function issueLink(entry) {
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
    expires: now + 10 * 60 * 1000,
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
