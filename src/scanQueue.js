// A Discord-free, unbounded FIFO work queue with bounded concurrency.
// It tracks per-item metadata (which guild, who, a content snippet) and emits a
// change event whenever the queue/active set changes, so a status board can show
// live progress. Nothing is ever dropped: a flood just backs up and drains.

export const MAX_CONCURRENT = 3;

let active = 0;
const queue = []; // pending items: { guildId, guild, author, snippet, run }
const activeItems = new Set(); // items currently running
const listeners = new Set();

/** Subscribe to queue changes. Returns an unsubscribe function. */
export function onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(guild) {
  for (const listener of listeners) {
    try {
      listener(guild);
    } catch (err) {
      console.error("[aurafarm] queue listener failed:", err);
    }
  }
}

/**
 * Enqueue a unit of work.
 * @param meta { guild, guildId, author, snippet }
 * @param run  async function performing the work
 */
export function enqueue(meta, run) {
  queue.push({ ...meta, run });
  emit(meta.guild);
  pump();
}

function pump() {
  while (active < MAX_CONCURRENT && queue.length > 0) {
    const item = queue.shift();
    active += 1;
    activeItems.add(item);
    emit(item.guild);
    Promise.resolve()
      .then(() => item.run())
      .catch((err) => console.error("[aurafarm] scan task failed:", err))
      .finally(() => {
        active -= 1;
        activeItems.delete(item);
        emit(item.guild);
        pump();
      });
  }
}

/** Snapshot of queue state, scoped to one guild plus global totals. */
export function getStatus(guildId) {
  const processing = [];
  for (const item of activeItems) {
    if (item.guildId === guildId) {
      processing.push({ author: item.author, snippet: item.snippet });
    }
  }
  let queuedHere = 0;
  for (const item of queue) {
    if (item.guildId === guildId) queuedHere += 1;
  }
  return {
    processing,
    queuedHere,
    totalActive: active,
    totalQueued: queue.length,
    maxConcurrent: MAX_CONCURRENT,
  };
}
