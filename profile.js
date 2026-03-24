const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { getOrCreatePlayer, getEffectiveTier } = require('../utils/checks');
const { upsert } = require('../utils/jsonbin');
const { profileEmbed, errorEmbed, successEmbed } = require('../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('profile')
    .setDescription('View or update your PayTwoWin profile')
    .addSubcommand(sub => sub
      .setName('view')
      .setDescription('View your profile or another player\'s')
      .addUserOption(opt => opt.setName('user').setDescription('Player to view (leave empty for yourself)')))
    .addSubcommand(sub => sub
      .setName('set-epic')
      .setDescription('Link your Epic Games username')
      .addStringOption(opt => opt.setName('epic').setDescription('Your Epic username').setRequired(true)))
    .addSubcommand(sub => sub
      .setName('set-country')
      .setDescription('Set your country')
      .addStringOption(opt => opt.setName('country').setDescription('e.g. 🇧🇪 Belgium').setRequired(true)))
    .addSubcommand(sub => sub
      .setName('stats')
      .setDescription('View detailed session stats')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'view') {
      await interaction.deferReply({ ephemeral: true });
      const targetUser = interaction.options.getUser('user') || interaction.user;
      const player = await getOrCreatePlayer(targetUser.id, targetUser.username);
      // Sync effective tier
      player.tier = getEffectiveTier(player);
      const embed = profileEmbed(player, targetUser);
      return interaction.editReply({ embeds: [embed] });
    }

    if (sub === 'set-epic') {
      await interaction.deferReply({ ephemeral: true });
      const epic = interaction.options.getString('epic');
      const player = await getOrCreatePlayer(interaction.user.id, interaction.user.username);
      player.epicUsername = epic;
      await upsert(process.env.PLAYERS_BIN_ID, p => p.userId === interaction.user.id, player);
      return interaction.editReply({ embeds: [successEmbed('Epic Username Updated', `Your Epic username is now set to **${epic}**.`)] });
    }

    if (sub === 'set-country') {
      await interaction.deferReply({ ephemeral: true });
      const country = interaction.options.getString('country');
      const player = await getOrCreatePlayer(interaction.user.id, interaction.user.username);
      player.country = country;
      await upsert(process.env.PLAYERS_BIN_ID, p => p.userId === interaction.user.id, player);
      return interaction.editReply({ embeds: [successEmbed('Country Updated', `Your country is now set to **${country}**.`)] });
    }

    if (sub === 'stats') {
      await interaction.deferReply({ ephemeral: true });
      const player = await getOrCreatePlayer(interaction.user.id, interaction.user.username);
      const winRate = player.sessionsEntered > 0
        ? ((player.sessionsWon / player.sessionsEntered) * 100).toFixed(1)
        : '0.0';

      const { EmbedBuilder } = require('discord.js');
      const { COLORS } = require('../utils/embeds');
      const embed = new EmbedBuilder()
        .setColor(COLORS.primary)
        .setTitle(`📊 Stats — ${player.username}`)
        .setThumbnail(process.env.P2W_LOGO_URL)
        .addFields(
          { name: '🎮 Sessions Entered', value: `${player.sessionsEntered}`, inline: true },
          { name: '🏆 Sessions Won', value: `${player.sessionsWon}`, inline: true },
          { name: '📈 Win Rate', value: `${winRate}%`, inline: true },
          { name: '💶 Cash Earned', value: `€${player.cashEarned.toFixed(2)}`, inline: true },
          { name: '🎟️ Free Credits', value: `${player.freeSessionCredits}`, inline: true },
        )
        .setTimestamp();
      return interaction.editReply({ embeds: [embed] });
    }
  },
};
