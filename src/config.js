import "dotenv/config";

function required(name) {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function optional(name, fallback) {
  const value = process.env[name];
  return value && value.trim() !== "" ? value.trim() : fallback;
}

export const config = {
  discordToken: required("DISCORD_TOKEN"),
  clientId: required("DISCORD_CLIENT_ID"),
  // One or more comma-separated guild IDs to register slash commands to.
  guildIds: required("DISCORD_GUILD_ID")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean),
  adminIds: optional("AURAFARM_ADMIN_IDS", "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean),
  tursoUrl: required("TURSO_DATABASE_URL"),
  tursoToken: required("TURSO_AUTH_TOKEN"),
  openrouterKey: required("OPENROUTER_API_KEY"),
  openrouterModel: optional("OPENROUTER_MODEL", "moonshotai/kimi-k2.6:free"),
};

export const LOG_CHANNEL_NAME = "aura-logs";

export function isAdmin(userId) {
  return config.adminIds.includes(userId);
}
