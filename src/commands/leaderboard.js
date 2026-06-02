import { SlashCommandBuilder, EmbedBuilder } from "discord.js";
import { getLeaderboard } from "../db.js";

const MEDALS = ["🥇", "🥈", "🥉"];

export const data = new SlashCommandBuilder()
  .setName("leaderboard")
  .setDescription("Show the top aura farmers in this server.");

export async function execute(interaction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: "Aura only exists inside a server.",
      ephemeral: true,
    });
  }

  const rows = await getLeaderboard(interaction.guild.id, 10);

  if (!rows.length) {
    return interaction.reply("No one has any aura yet. Start farming. 🌱");
  }

  const lines = rows.map((row, i) => {
    const rank = MEDALS[i] ?? `**${i + 1}.**`;
    return `${rank} <@${row.userId}> — **${row.score}** aura`;
  });

  const embed = new EmbedBuilder()
    .setColor(0xf1c40f)
    .setTitle(`✨ Aura Leaderboard — ${interaction.guild.name}`)
    .setDescription(lines.join("\n"));

  return interaction.reply({ embeds: [embed] });
}
