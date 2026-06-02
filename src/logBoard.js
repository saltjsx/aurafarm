import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from "discord.js";
import { countLogs, getLogPage, getBoard, setBoard } from "./db.js";
import { ensureLogChannel } from "./logChannel.js";

const PAGE_SIZE = 10;
// Bursts of logs are coalesced into at most one board edit per interval.
const REFRESH_INTERVAL_MS = 1500;
const BUTTON_PREFIX = "auralog:";

// Per-guild runtime state.
const boardMessages = new Map(); // guildId -> Message
const pages = new Map(); // guildId -> current page index (0 = newest)
const queues = new Map(); // guildId -> serialized edit chain
const refreshTimers = new Map(); // guildId -> pending coalesce timer

/** Serialize all edits to a guild's board so concurrent updates can't race. */
function boardQueue(guildId, task) {
  const prev = queues.get(guildId) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => task())
    .catch((err) => console.error("[aurafarm] board update failed:", err));
  queues.set(guildId, next);
  return next;
}

async function buildPayload(guild, page) {
  const total = await countLogs(guild.id);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(Math.max(page, 0), totalPages - 1);
  const rows = total
    ? await getLogPage(guild.id, current * PAGE_SIZE, PAGE_SIZE)
    : [];

  const embed = new EmbedBuilder()
    .setColor(0x9b59b6)
    .setTitle(`✨ Aura Log — ${guild.name}`)
    .setFooter({ text: `Page ${current + 1}/${totalPages} • ${total} changes` })
    .setTimestamp();

  if (!rows.length) {
    embed.setDescription("No aura changes yet. Start farming. 🌱");
  } else {
    embed.setDescription(
      rows
        .map((r) => {
          const sign = r.delta > 0 ? "+" : "";
          const emoji = r.delta > 0 ? "📈" : "📉";
          const ts = Math.floor(new Date(r.createdAt).getTime() / 1000);
          const reason = r.reason.length > 160 ? `${r.reason.slice(0, 157)}…` : r.reason;
          const head = `${emoji} **${sign}${r.delta}** <@${r.userId}> → **${r.newTotal}** · <t:${ts}:R>`;
          return `${head}\n┗ ${reason}`;
        })
        .join("\n")
    );
  }

  const atNewest = current <= 0;
  const atOldest = current >= totalPages - 1;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}first`)
      .setEmoji("⏮️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atNewest),
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}prev`)
      .setLabel("Newer")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(atNewest),
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}next`)
      .setLabel("Older")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(atOldest),
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}last`)
      .setEmoji("⏭️")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(atOldest)
  );

  return { embeds: [embed], components: [row] };
}

async function getOrCreateBoardMessage(guild) {
  const cached = boardMessages.get(guild.id);
  if (cached) return cached;

  const channel = await ensureLogChannel(guild);
  if (!channel) return null;

  const saved = await getBoard(guild.id);
  if (saved && saved.channelId === channel.id) {
    try {
      const msg = await channel.messages.fetch(saved.messageId);
      boardMessages.set(guild.id, msg);
      return msg;
    } catch {
      // Stored board message was deleted; fall through and recreate.
    }
  }

  const msg = await channel.send(await buildPayload(guild, 0));
  await setBoard(guild.id, channel.id, msg.id);
  boardMessages.set(guild.id, msg);
  return msg;
}

/** Ensure the board message exists for a guild (called on startup). */
export async function ensureBoard(guild) {
  return boardQueue(guild.id, async () => {
    const msg = await getOrCreateBoardMessage(guild);
    if (msg) await msg.edit(await buildPayload(guild, pages.get(guild.id) ?? 0));
  });
}

/**
 * Request the board reflect new log(s). Coalesces bursts into one edit per
 * interval so a flood of messages can't spam edits or hit rate limits.
 */
export function refreshBoard(guild) {
  if (refreshTimers.has(guild.id)) return;
  const timer = setTimeout(() => {
    refreshTimers.delete(guild.id);
    boardQueue(guild.id, async () => {
      const msg = await getOrCreateBoardMessage(guild);
      if (msg) await msg.edit(await buildPayload(guild, pages.get(guild.id) ?? 0));
    });
  }, REFRESH_INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();
  refreshTimers.set(guild.id, timer);
}

export function isLogButton(interaction) {
  return interaction.isButton() && interaction.customId.startsWith(BUTTON_PREFIX);
}

/** Handle a pagination button click. */
export async function handleLogButton(interaction) {
  const action = interaction.customId.slice(BUTTON_PREFIX.length);
  const guild = interaction.guild;
  await boardQueue(guild.id, async () => {
    const total = await countLogs(guild.id);
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    let page = pages.get(guild.id) ?? 0;
    if (action === "first") page = 0;
    else if (action === "prev") page = page - 1;
    else if (action === "next") page = page + 1;
    else if (action === "last") page = totalPages - 1;
    page = Math.min(Math.max(page, 0), totalPages - 1);
    pages.set(guild.id, page);
    // interaction.update edits the board message in place and acknowledges the click.
    await interaction.update(await buildPayload(guild, page));
    boardMessages.set(guild.id, interaction.message);
  });
}
