import { EmbedBuilder } from "discord.js";
import { getStatus, onChange } from "./scanQueue.js";
import { ensureLogChannel } from "./logChannel.js";
import { getStatusBoard, setStatusBoard } from "./db.js";

// Coalesce status edits so a burst of queue changes can't spam Discord.
const STATUS_INTERVAL_MS = 2000;

const statusMessages = new Map(); // guildId -> Message
const queues = new Map(); // guildId -> serialized edit chain
const timers = new Map(); // guildId -> pending coalesce timer

function boardQueue(guildId, task) {
  const prev = queues.get(guildId) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => task())
    .catch((err) => console.error("[aurafarm] status update failed:", err));
  queues.set(guildId, next);
  return next;
}

function sanitize(text) {
  // Keep snippets from breaking the embed: strip backticks, clamp length.
  const clean = (text ?? "").replace(/`/g, "'").trim();
  if (!clean) return "*(no text)*";
  return clean.length > 90 ? `${clean.slice(0, 87)}…` : clean;
}

function buildPayload(guild) {
  const s = getStatus(guild.id);
  const busy = s.processing.length > 0 || s.queuedHere > 0;

  const lines = [`**State:** ${busy ? "⚙️ Processing" : "Idle"}`];

  if (s.processing.length) {
    lines.push("", "**Now scanning:**");
    for (const p of s.processing) {
      lines.push(`• **${p.author}** — ${sanitize(p.snippet)}`);
    }
  }

  lines.push("");
  const queueExtra =
    s.totalQueued !== s.queuedHere ? ` _(${s.totalQueued} across all servers)_` : "";
  lines.push(`**Queue:** ${s.queuedHere} waiting${queueExtra}`);
  lines.push(`**Workers:** ${s.totalActive}/${s.maxConcurrent} busy`);

  const embed = new EmbedBuilder()
    .setColor(busy ? 0xf1c40f : 0x2ecc71)
    .setTitle(`${busy ? "🟡" : "🟢"} Aurafarm Status`)
    .setDescription(lines.join("\n"))
    .setTimestamp();

  return { embeds: [embed] };
}

async function getOrCreateStatusMessage(guild) {
  const cached = statusMessages.get(guild.id);
  if (cached) return cached;

  const channel = await ensureLogChannel(guild);
  if (!channel) return null;

  const saved = await getStatusBoard(guild.id);
  if (saved && saved.channelId === channel.id) {
    try {
      const msg = await channel.messages.fetch(saved.messageId);
      statusMessages.set(guild.id, msg);
      return msg;
    } catch {
      // Stored status message was deleted; recreate below.
    }
  }

  const msg = await channel.send(buildPayload(guild));
  await setStatusBoard(guild.id, channel.id, msg.id);
  statusMessages.set(guild.id, msg);
  return msg;
}

/** Ensure the status message exists (called on startup / guild join). */
export async function ensureStatusBoard(guild) {
  return boardQueue(guild.id, async () => {
    const msg = await getOrCreateStatusMessage(guild);
    if (msg) await msg.edit(buildPayload(guild));
  });
}

function scheduleStatus(guild) {
  if (!guild || timers.has(guild.id)) return;
  const timer = setTimeout(() => {
    timers.delete(guild.id);
    boardQueue(guild.id, async () => {
      const msg = await getOrCreateStatusMessage(guild);
      if (msg) await msg.edit(buildPayload(guild));
    });
  }, STATUS_INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();
  timers.set(guild.id, timer);
}

// Re-render a guild's status panel whenever its queue changes.
onChange((guild) => scheduleStatus(guild));
