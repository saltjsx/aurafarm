import { SlashCommandBuilder, MessageFlags } from "discord.js";
import { addRule } from "../db.js";
import { isAdmin } from "../config.js";

export const data = new SlashCommandBuilder()
  .setName("addrule")
  .setDescription("Add an aura-scoring rule the AI will follow (admins only).")
  .addStringOption((option) =>
    option
      .setName("rule")
      .setDescription('e.g. "Praising cats gives big aura"')
      .setRequired(true)
      .setMaxLength(500)
  );

export async function execute(interaction) {
  if (!isAdmin(interaction.user.id)) {
    return interaction.reply({
      content: "🚫 You're not allowed to add aura rules.",
      flags: MessageFlags.Ephemeral,
    });
  }

  if (!interaction.guild) {
    return interaction.reply({
      content: "Rules can only be added inside a server.",
      flags: MessageFlags.Ephemeral,
    });
  }

  const rule = interaction.options.getString("rule", true).trim();
  const createdAt = new Date().toISOString();

  await addRule(interaction.guild.id, rule, interaction.user.id, createdAt);

  return interaction.reply(`✅ Rule added: *${rule}*`);
}
