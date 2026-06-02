import { createClient } from "@libsql/client";
import { config } from "./config.js";

const db = createClient({
  url: config.tursoUrl,
  authToken: config.tursoToken,
});

export async function initDb() {
  await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS aura (
         guild_id TEXT NOT NULL,
         user_id  TEXT NOT NULL,
         score    INTEGER NOT NULL DEFAULT 0,
         PRIMARY KEY (guild_id, user_id)
       )`,
      `CREATE TABLE IF NOT EXISTS rules (
         id         INTEGER PRIMARY KEY AUTOINCREMENT,
         guild_id   TEXT NOT NULL,
         rule_text  TEXT NOT NULL,
         created_by TEXT NOT NULL,
         created_at TEXT NOT NULL
       )`,
      `CREATE TABLE IF NOT EXISTS logs (
         id         INTEGER PRIMARY KEY AUTOINCREMENT,
         guild_id   TEXT NOT NULL,
         user_id    TEXT NOT NULL,
         user_tag   TEXT NOT NULL,
         delta      INTEGER NOT NULL,
         new_total  INTEGER NOT NULL,
         reason     TEXT NOT NULL,
         jump_url   TEXT,
         created_at TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_logs_guild ON logs (guild_id, id)`,
      `CREATE TABLE IF NOT EXISTS log_board (
         guild_id   TEXT PRIMARY KEY,
         channel_id TEXT NOT NULL,
         message_id TEXT NOT NULL
       )`,
      `CREATE TABLE IF NOT EXISTS status_board (
         guild_id   TEXT PRIMARY KEY,
         channel_id TEXT NOT NULL,
         message_id TEXT NOT NULL
       )`,
    ],
    "write"
  );
}

/**
 * Apply a (positive or negative) delta to a user's aura and return the new total.
 */
export async function applyAura(guildId, userId, delta) {
  await db.execute({
    sql: `INSERT INTO aura (guild_id, user_id, score)
          VALUES (?, ?, ?)
          ON CONFLICT(guild_id, user_id)
          DO UPDATE SET score = score + excluded.score`,
    args: [guildId, userId, delta],
  });
  return getAura(guildId, userId);
}

export async function getAura(guildId, userId) {
  const result = await db.execute({
    sql: `SELECT score FROM aura WHERE guild_id = ? AND user_id = ?`,
    args: [guildId, userId],
  });
  return result.rows.length ? Number(result.rows[0].score) : 0;
}

export async function getLeaderboard(guildId, limit = 10) {
  const result = await db.execute({
    sql: `SELECT user_id, score FROM aura
          WHERE guild_id = ?
          ORDER BY score DESC
          LIMIT ?`,
    args: [guildId, limit],
  });
  return result.rows.map((row) => ({
    userId: String(row.user_id),
    score: Number(row.score),
  }));
}

export async function addRule(guildId, ruleText, createdBy, createdAt) {
  await db.execute({
    sql: `INSERT INTO rules (guild_id, rule_text, created_by, created_at)
          VALUES (?, ?, ?, ?)`,
    args: [guildId, ruleText, createdBy, createdAt],
  });
}

export async function getRules(guildId) {
  const result = await db.execute({
    sql: `SELECT rule_text FROM rules WHERE guild_id = ? ORDER BY id ASC`,
    args: [guildId],
  });
  return result.rows.map((row) => String(row.rule_text));
}

export async function addLog(entry) {
  await db.execute({
    sql: `INSERT INTO logs (guild_id, user_id, user_tag, delta, new_total, reason, jump_url, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      entry.guildId,
      entry.userId,
      entry.userTag,
      entry.delta,
      entry.newTotal,
      entry.reason,
      entry.jumpUrl ?? null,
      entry.createdAt,
    ],
  });
}

export async function countLogs(guildId) {
  const result = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM logs WHERE guild_id = ?`,
    args: [guildId],
  });
  return Number(result.rows[0].n);
}

/** Newest-first page of log entries. */
export async function getLogPage(guildId, offset, limit) {
  const result = await db.execute({
    sql: `SELECT user_id, user_tag, delta, new_total, reason, jump_url, created_at
          FROM logs
          WHERE guild_id = ?
          ORDER BY id DESC
          LIMIT ? OFFSET ?`,
    args: [guildId, limit, offset],
  });
  return result.rows.map((row) => ({
    userId: String(row.user_id),
    userTag: String(row.user_tag),
    delta: Number(row.delta),
    newTotal: Number(row.new_total),
    reason: String(row.reason),
    jumpUrl: row.jump_url ? String(row.jump_url) : null,
    createdAt: String(row.created_at),
  }));
}

export async function getBoard(guildId) {
  const result = await db.execute({
    sql: `SELECT channel_id, message_id FROM log_board WHERE guild_id = ?`,
    args: [guildId],
  });
  if (!result.rows.length) return null;
  return {
    channelId: String(result.rows[0].channel_id),
    messageId: String(result.rows[0].message_id),
  };
}

export async function setBoard(guildId, channelId, messageId) {
  await db.execute({
    sql: `INSERT INTO log_board (guild_id, channel_id, message_id)
          VALUES (?, ?, ?)
          ON CONFLICT(guild_id)
          DO UPDATE SET channel_id = excluded.channel_id, message_id = excluded.message_id`,
    args: [guildId, channelId, messageId],
  });
}

export async function getStatusBoard(guildId) {
  const result = await db.execute({
    sql: `SELECT channel_id, message_id FROM status_board WHERE guild_id = ?`,
    args: [guildId],
  });
  if (!result.rows.length) return null;
  return {
    channelId: String(result.rows[0].channel_id),
    messageId: String(result.rows[0].message_id),
  };
}

export async function setStatusBoard(guildId, channelId, messageId) {
  await db.execute({
    sql: `INSERT INTO status_board (guild_id, channel_id, message_id)
          VALUES (?, ?, ?)
          ON CONFLICT(guild_id)
          DO UPDATE SET channel_id = excluded.channel_id, message_id = excluded.message_id`,
    args: [guildId, channelId, messageId],
  });
}
