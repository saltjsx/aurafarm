import { Client, Events, GatewayIntentBits } from "discord.js";
import { config } from "./config.js";
import { initDb } from "./db.js";
import { handleMessage } from "./scanner.js";
import { ensureLogChannel } from "./logChannel.js";
import { ensureBoard, isLogButton, handleLogButton } from "./logBoard.js";
import { ensureStatusBoard } from "./statusBoard.js";
import { commandMap } from "./commands/index.js";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.once(Events.ClientReady, async (c) => {
  console.log(`[aurafarm] Logged in as ${c.user.tag}`);
  // Make sure each guild has its #aura-logs channel, log board, and status panel.
  for (const guild of c.guilds.cache.values()) {
    await ensureLogChannel(guild);
    await ensureBoard(guild);
    await ensureStatusBoard(guild);
  }
});

client.on(Events.GuildCreate, async (guild) => {
  await ensureLogChannel(guild);
  await ensureBoard(guild);
  await ensureStatusBoard(guild);
});

client.on(Events.MessageCreate, (message) => {
  handleMessage(message);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (isLogButton(interaction)) {
    try {
      await handleLogButton(interaction);
    } catch (err) {
      console.error("[aurafarm] Error handling log button:", err);
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  const command = commandMap.get(interaction.commandName);
  if (!command) return;

  try {
    await command.execute(interaction);
  } catch (err) {
    console.error(`[aurafarm] Error in /${interaction.commandName}:`, err);
    const payload = { content: "Something went wrong running that command.", ephemeral: true };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(payload).catch(() => {});
    } else {
      await interaction.reply(payload).catch(() => {});
    }
  }
});

async function main() {
  await initDb();
  await client.login(config.discordToken);
}

main().catch((err) => {
  console.error("[aurafarm] Fatal startup error:", err);
  process.exit(1);
});
