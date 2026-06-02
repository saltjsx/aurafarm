import { REST, Routes } from "discord.js";
import { config } from "./config.js";
import { commands } from "./commands/index.js";

const body = commands.map((c) => c.data.toJSON());

const rest = new REST({ version: "10" }).setToken(config.discordToken);

let failed = false;
for (const guildId of config.guildIds) {
  try {
    console.log(`Registering ${body.length} slash command(s) to guild ${guildId}...`);
    await rest.put(
      Routes.applicationGuildCommands(config.clientId, guildId),
      { body }
    );
    console.log(`✅ Registered to guild ${guildId}.`);
  } catch (err) {
    failed = true;
    console.error(`Failed to register to guild ${guildId}:`, err);
  }
}

if (failed) process.exit(1);
