import { spawn } from "node:child_process";
import fs from "node:fs";
import { SlashCommandBuilder } from "discord.js";
import {
  AudioPlayerStatus,
  NoSubscriberBehavior,
  StreamType,
  createAudioPlayer,
  createAudioResource,
  entersState,
  joinVoiceChannel,
  getVoiceConnection
} from "@discordjs/voice";

const bin = fs.existsSync(new URL("../bin/yt-dlp", import.meta.url))
  ? new URL("../bin/yt-dlp", import.meta.url).pathname
  : "yt-dlp";

const rooms = new Map();

function guildFile() {
  try {
    return JSON.parse(fs.readFileSync("/tmp/guildora-bot-guilds.json", "utf8"));
  } catch (e) {
    return {};
  }
}

function musicOff(guildId) {
  const row = guildFile()[guildId] || {};
  return row.modules && row.modules.music === false;
}

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(err.trim() || "yt-dlp failed"));
    });
  });
}

async function findTrack(query) {
  const target = /^https?:\/\//i.test(query) ? query : "ytsearch1:" + query;
  const raw = await run(["--dump-single-json", "--no-playlist", "--no-warnings", "--flat-playlist", target]);
  const data = JSON.parse(raw);
  const entry = Array.isArray(data.entries) ? data.entries[0] : data;
  if (!entry) throw new Error("No results.");
  const url = entry.webpage_url || entry.url || (entry.id ? "https://www.youtube.com/watch?v=" + entry.id : "");
  if (!url) throw new Error("No results.");
  return { title: entry.title || "Track", url };
}

function room(guildId) {
  if (!rooms.has(guildId)) {
    const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Play } });
    const state = { player, connection: null, queue: [], current: null, textId: "" };
    player.on(AudioPlayerStatus.Idle, () => {
      state.current = null;
      playNext(guildId).catch(() => {});
    });
    player.on("error", () => {
      state.current = null;
      playNext(guildId).catch(() => {});
    });
    rooms.set(guildId, state);
  }
  return rooms.get(guildId);
}

async function playNext(guildId) {
  const state = rooms.get(guildId);
  if (!state || state.current || !state.queue.length) return;
  const track = state.queue.shift();
  state.current = track;
  const download = spawn(bin, ["-f", "bestaudio/best", "-o", "-", "--quiet", "--no-playlist", "--no-warnings", track.url], {
    stdio: ["ignore", "pipe", "ignore"]
  });
  const ffmpeg = spawn("ffmpeg", ["-i", "pipe:0", "-vn", "-ac", "2", "-ar", "48000", "-c:a", "libopus", "-b:a", "96k", "-f", "opus", "pipe:1"], {
    stdio: ["pipe", "pipe", "ignore"]
  });
  download.stdout.pipe(ffmpeg.stdin);
  const resource = createAudioResource(ffmpeg.stdout, { inputType: StreamType.OggOpus });
  state.player.play(resource);
  if (state.textId && state.connection) {
    const channel = state.connection.joinConfig;
    void channel;
  }
}

export function musicCommands() {
  return [
    new SlashCommandBuilder().setName("play").setDescription("Play a song in your voice channel")
      .addStringOption((o) => o.setName("song").setDescription("Name or YouTube link").setRequired(true)),
    new SlashCommandBuilder().setName("skip").setDescription("Skip the current song"),
    new SlashCommandBuilder().setName("stop").setDescription("Stop music and leave the voice channel"),
    new SlashCommandBuilder().setName("pause").setDescription("Pause the music"),
    new SlashCommandBuilder().setName("resume").setDescription("Resume the music"),
    new SlashCommandBuilder().setName("queue").setDescription("Show the song queue"),
    new SlashCommandBuilder().setName("np").setDescription("Show the song that is playing")
  ].map((cmd) => cmd.toJSON());
}

export async function handleMusic(interaction) {
  const name = interaction.commandName;
  if (!["play", "skip", "stop", "pause", "resume", "queue", "np"].includes(name)) return false;
  if (!interaction.guild) return false;
  if (musicOff(interaction.guild.id)) {
    await interaction.reply({ ephemeral: true, content: "Music is off for this server. Turn it on in the bot dashboard." });
    return true;
  }
  const state = room(interaction.guild.id);
  if (name === "queue") {
    const lines = state.current ? ["Now: " + state.current.title] : ["Nothing is playing."];
    state.queue.slice(0, 10).forEach((track, i) => lines.push((i + 1) + ". " + track.title));
    await interaction.reply({ ephemeral: true, content: lines.join("\n").slice(0, 1800) });
    return true;
  }
  if (name === "np") {
    await interaction.reply({ ephemeral: true, content: state.current ? "Playing " + state.current.title : "Nothing is playing." });
    return true;
  }
  if (name === "pause") {
    state.player.pause();
    await interaction.reply({ ephemeral: true, content: "Paused." });
    return true;
  }
  if (name === "resume") {
    state.player.unpause();
    await interaction.reply({ ephemeral: true, content: "Resumed." });
    return true;
  }
  if (name === "skip") {
    state.player.stop();
    await interaction.reply({ ephemeral: true, content: "Skipped." });
    return true;
  }
  if (name === "stop") {
    state.queue = [];
    state.current = null;
    state.player.stop();
    const connection = getVoiceConnection(interaction.guild.id);
    if (connection) connection.destroy();
    state.connection = null;
    await interaction.reply({ ephemeral: true, content: "Stopped. I left the voice channel." });
    return true;
  }
  const member = interaction.member;
  const voice = member && member.voice && member.voice.channel;
  if (!voice) {
    await interaction.reply({ ephemeral: true, content: "Join a voice channel first, then use /play." });
    return true;
  }
  await interaction.deferReply();
  try {
    const track = await findTrack(interaction.options.getString("song", true).slice(0, 200));
    const connection = joinVoiceChannel({
      channelId: voice.id,
      guildId: interaction.guild.id,
      adapterCreator: interaction.guild.voiceAdapterCreator,
      selfDeaf: true
    });
    state.connection = connection;
    state.textId = interaction.channelId;
    await entersState(connection, "ready", 20_000);
    connection.subscribe(state.player);
    state.queue.push(track);
    if (state.player.state.status !== AudioPlayerStatus.Playing) await playNext(interaction.guild.id);
    await interaction.editReply("Queued **" + track.title.slice(0, 180) + "**.");
  } catch (error) {
    await interaction.editReply("Could not play that. Try a YouTube link. " + (error.message || "").slice(0, 180));
  }
  return true;
}
