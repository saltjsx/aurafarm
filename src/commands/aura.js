import { SlashCommandBuilder, EmbedBuilder } from "discord.js";
import { getAura } from "../db.js";

export const data = new SlashCommandBuilder()
  .setName("aura")
  .setDescription("Check your aura, or someone else's.")
  .addUserOption((option) =>
    option
      .setName("user")
      .setDescription("Whose aura to check (defaults to you)")
      .setRequired(false)
  );

export async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: "Aura only exists inside a server.",
      ephemeral: true,
    });
  }

  const target = interaction.options.getUser("user") ?? interaction.user;
  const score = await getAura(interaction.guild.id, target.id);
  const isSelf = target.id === interaction.user.id;

  const embed = new EmbedBuilder()
    .setColor(score >= 0 ? 0x9b59b6 : 0x95a5a6)
    .setAuthor({ name: target.tag, iconURL: target.displayAvatarURL() })
    .setDescription(
      `${isSelf ? "You have" : `${target.username} has`} **${score} aura** ✨`
    );

  return interaction.reply({ embeds: [embed] });
}
