import { ChannelType, PermissionFlagsBits } from "discord.js";
import { LOG_CHANNEL_NAME } from "./config.js";

// Cache resolved log channels per guild so we don't search every time.
const cache = new Map();

/**
 * Find (or create, if permitted) the #aura-logs channel for a guild.
 * Returns the channel, or null if it can't be found/created.
 */
export async function ensureLogChannel(guild) {
  const cached = cache.get(guild.id);
  if (cached) return cached;

  let channel = guild.channels.cache.find(
    (c) => c.type === ChannelType.GuildText && c.name === LOG_CHANNEL_NAME
  );

  if (!channel) {
    const me = guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
      console.warn(
        `[aurafarm] No #${LOG_CHANNEL_NAME} in "${guild.name}" and missing Manage Channels permission.`
      );
      return null;
    }
    try {
      channel = await guild.channels.create({
        name: LOG_CHANNEL_NAME,
        type: ChannelType.GuildText,
        topic: "Aurafarm logs every aura change here.",
      });
      console.log(`[aurafarm] Created #${LOG_CHANNEL_NAME} in "${guild.name}".`);
    } catch (err) {
      console.error(`[aurafarm] Failed to create log channel:`, err);
      return null;
    }
  }

  cache.set(guild.id, channel);
  return channel;
}

export function isLogChannel(channel) {
  return channel?.type === ChannelType.GuildText && channel.name === LOG_CHANNEL_NAME;
}
