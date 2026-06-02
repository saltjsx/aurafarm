import { applyAura, getAura, getRules, addLog } from "./db.js";
import { scoreMessage } from "./ai.js";
import { isLogChannel } from "./logChannel.js";
import { refreshBoard } from "./logBoard.js";
import { enqueue } from "./scanQueue.js";

const CONTEXT_LIMIT = 10;
// Retries on AI failure before falling back to a default nonzero delta.
const AI_RETRIES = 1;
// Applied when the AI is unavailable, so a message still affects aura.
const FALLBACK_DELTA = 1;

/**
 * Entry point for messageCreate. Does cheap filtering, then enqueues the scan
 * so heavy AI work never blocks the gateway or runs unbounded in parallel.
 */
export function handleMessage(message) {
  if (message.author.bot || message.system) return;
  if (!message.guild) return;
  if (isLogChannel(message.channel)) return;
  if (!message.content || !message.content.trim()) return;

  const snippet = message.content.trim().replace(/\s+/g, " ").slice(0, 100);
  enqueue(
    {
      guild: message.guild,
      guildId: message.guild.id,
      author: message.member?.displayName || message.author.username,
      snippet,
    },
    () => processMessage(message)
  );
}

async function scoreWithRetry(payload) {
  let lastErr;
  for (let attempt = 0; attempt <= AI_RETRIES; attempt += 1) {
    try {
      return await scoreMessage(payload);
    } catch (err) {
      lastErr = err;
      console.error(
        `[aurafarm] AI scoring failed (attempt ${attempt + 1}/${AI_RETRIES + 1}):`,
        err.message
      );
    }
  }
  // Fallback: still rank the message so nothing is ever silently dropped.
  return {
    delta: FALLBACK_DELTA,
    reason: `Aura engine unavailable — minimal default applied. (${lastErr?.message ?? "unknown error"})`,
  };
}

async function processMessage(message) {
  const contextMessages = await fetchContext(message);
  const rules = await getRules(message.guild.id);
  const currentAura = await getAura(message.guild.id, message.author.id);

  const { delta: rawDelta, reason } = await scoreWithRetry({
    content: message.content,
    author: message.member?.displayName || message.author.username,
    currentAura,
    rules,
    contextMessages,
  });

  // Every message must affect aura: never let the change be exactly 0.
  const delta = rawDelta === 0 ? 1 : rawDelta;

  const newTotal = await applyAura(message.guild.id, message.author.id, delta);

  await addLog({
    guildId: message.guild.id,
    userId: message.author.id,
    userTag: message.author.tag,
    delta,
    newTotal,
    reason,
    jumpUrl: message.url,
    createdAt: new Date().toISOString(),
  });

  refreshBoard(message.guild);
}

/** Fetch the last 10 messages before this one, oldest-first. */
async function fetchContext(message) {
  try {
    const fetched = await message.channel.messages.fetch({
      limit: CONTEXT_LIMIT,
      before: message.id,
    });
    return [...fetched.values()]
      .reverse()
      .filter((m) => m.content && m.content.trim())
      .map((m) => ({
        author: m.member?.displayName || m.author.username,
        content: m.content,
      }));
  } catch (err) {
    console.error("[aurafarm] Failed to fetch context:", err);
    return [];
  }
}
