const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { isAdmin } = require('../utils/checks');
const { getAll, saveAll } = require('../utils/jsonbin');
const { leaderboardEmbed, errorEmbed, successEmbed } = require('../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('View the PayTwoWin leaderboard')
    .addSubcommand(s => s
      .setName('view')
      .setDescription('View the leaderboard')
      .addStringOption(o => o.setName('type').setDescription('Ranking type').setRequired(false)
        .addChoices(
          { name: 'Most Wins 🏆', value: 'wins' },
          { name: 'Most Cash 💶', value: 'cash' },
          { name: 'Most Sessions 🎮', value: 'sessions' },
        )))
    .addSubcommand(s => s
      .setName('reset')
      .setDescription('[Admin] Reset all stats')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'view') {
      await interaction.deferReply();
      const type = interaction.options.getString('type') || 'wins';
      const players = await getAll(process.env.PLAYERS_BIN_ID);
      if (!players.length) return interaction.editReply({ embeds: [errorEmbed('No players found yet.')] });
      return interaction.editReply({ embeds: [leaderboardEmbed(players, type)] });
    }

    if (sub === 'reset') {
      if (!isAdmin(interaction)) {
        return interaction.reply({ embeds: [errorEmbed('Admin only.')], ephemeral: true });
      }
      await interaction.deferReply({ ephemeral: true });

      // Confirmation via buttons
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('leaderboard_reset_confirm').setLabel('✅ Confirm Reset').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('leaderboard_reset_cancel').setLabel('❌ Cancel').setStyle(ButtonStyle.Secondary),
      );

      await interaction.editReply({
        content: '⚠️ **Are you sure you want to reset ALL stats?** This cannot be undone.',
        components: [row],
      });
    }
  },
};
