const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { isAdmin, getOrCreatePlayer } = require('../utils/checks');
const { getAll, upsert, saveAll } = require('../utils/jsonbin');
const { errorEmbed, successEmbed, COLORS } = require('../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('admin')
    .setDescription('Admin utilities for PayTwoWin')
    .addSubcommand(s => s
      .setName('warn')
      .setDescription('Warn a player')
      .addUserOption(o => o.setName('user').setDescription('Player').setRequired(true))
      .addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(true)))
    .addSubcommand(s => s
      .setName('strikes')
      .setDescription('View a player\'s strikes')
      .addUserOption(o => o.setName('user').setDescription('Player').setRequired(true)))
    .addSubcommand(s => s
      .setName('ban')
      .setDescription('Ban a player from sessions')
      .addUserOption(o => o.setName('user').setDescription('Player').setRequired(true))
      .addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(true)))
    .addSubcommand(s => s
      .setName('unban')
      .setDescription('Unban a player')
      .addUserOption(o => o.setName('user').setDescription('Player').setRequired(true)))
    .addSubcommand(s => s
      .setName('announce')
      .setDescription('Post an announcement')
      .addStringOption(o => o.setName('message').setDescription('Announcement text').setRequired(true)))
    .addSubcommand(s => s
      .setName('stats')
      .setDescription('View bot-wide stats')),

  async execute(interaction) {
    if (!isAdmin(interaction)) {
      return interaction.reply({ embeds: [errorEmbed('Admin only.')], ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });
    const sub = interaction.options.getSubcommand();

    if (sub === 'warn') {
      const targetUser = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason');
      const player = await getOrCreatePlayer(targetUser.id, targetUser.username);
      player.warnings = (player.warnings || 0) + 1;
      await upsert(process.env.PLAYERS_BIN_ID, p => p.userId === targetUser.id, player);

      // Log to mod-log
      const modLog = interaction.guild.channels.cache.get(process.env.MOD_LOG_CHANNEL_ID);
      if (modLog) {
        const embed = new EmbedBuilder()
          .setColor(COLORS.warning)
          .setTitle('⚠️ Warning Issued')
          .addFields(
            { name: 'Player', value: `${targetUser.tag}`, inline: true },
            { name: 'Strikes', value: `${player.warnings}`, inline: true },
            { name: 'Reason', value: reason, inline: false },
            { name: 'By', value: `${interaction.user.tag}`, inline: true },
          )
          .setTimestamp();
        await modLog.send({ embeds: [embed] });
      }

      try {
        await targetUser.send(`⚠️ You have received a warning on PayTwoWin.\n\n**Reason:** ${reason}\n**Total Warnings:** ${player.warnings}`);
      } catch { /* ignore */ }

      return interaction.editReply({ embeds: [successEmbed('Warning Issued', `**${targetUser.username}** now has **${player.warnings}** strike(s).`)] });
    }

    if (sub === 'strikes') {
      const targetUser = interaction.options.getUser('user');
      const player = await getOrCreatePlayer(targetUser.id, targetUser.username);
      return interaction.editReply({
        embeds: [new EmbedBuilder()
          .setColor(COLORS.warning)
          .setTitle(`⚠️ Strikes — ${targetUser.username}`)
          .setDescription(`**${player.warnings || 0}** warning(s) on record.`)
          .setThumbnail(process.env.P2W_LOGO_URL)
          .setTimestamp()],
      });
    }

    if (sub === 'ban') {
      const targetUser = interaction.options.getUser('user');
      const reason = interaction.options.getString('reason');
      const player = await getOrCreatePlayer(targetUser.id, targetUser.username);
      player.isBanned = true;
      await upsert(process.env.PLAYERS_BIN_ID, p => p.userId === targetUser.id, player);

      const modLog = interaction.guild.channels.cache.get(process.env.MOD_LOG_CHANNEL_ID);
      if (modLog) {
        const embed = new EmbedBuilder()
          .setColor(COLORS.error)
          .setTitle('🔨 Player Banned')
          .addFields(
            { name: 'Player', value: targetUser.tag, inline: true },
            { name: 'Reason', value: reason, inline: false },
            { name: 'By', value: interaction.user.tag, inline: true },
          )
          .setTimestamp();
        await modLog.send({ embeds: [embed] });
      }

      try {
        await targetUser.send(`🔨 You have been banned from PayTwoWin sessions.\n\n**Reason:** ${reason}\n\nContact an admin to appeal.`);
      } catch { /* ignore */ }

      return interaction.editReply({ embeds: [successEmbed('Player Banned', `**${targetUser.username}** has been banned from sessions.`)] });
    }

    if (sub === 'unban') {
      const targetUser = interaction.options.getUser('user');
      const player = await getOrCreatePlayer(targetUser.id, targetUser.username);
      player.isBanned = false;
      await upsert(process.env.PLAYERS_BIN_ID, p => p.userId === targetUser.id, player);

      try {
        await targetUser.send(`✅ Your ban on PayTwoWin has been lifted. You can now register for sessions again.`);
      } catch { /* ignore */ }

      return interaction.editReply({ embeds: [successEmbed('Player Unbanned', `**${targetUser.username}**'s ban has been removed.`)] });
    }

    if (sub === 'announce') {
      const message = interaction.options.getString('message');
      const announceCh = interaction.guild.channels.cache.get(process.env.ANNOUNCEMENTS_CHANNEL_ID);
      if (!announceCh) return interaction.editReply({ embeds: [errorEmbed('Announcements channel not configured.')] });

      const embed = new EmbedBuilder()
        .setColor(COLORS.primary)
        .setTitle('📢 PayTwoWin Announcement')
        .setDescription(message)
        .setThumbnail(process.env.P2W_LOGO_URL)
        .setFooter({ text: `Posted by ${interaction.user.username}` })
        .setTimestamp();

      await announceCh.send({ content: '@everyone', embeds: [embed] });
      return interaction.editReply({ embeds: [successEmbed('Announced', 'Announcement posted!')] });
    }

    if (sub === 'stats') {
      const [players, sessions, regs, payouts] = await Promise.all([
        getAll(process.env.PLAYERS_BIN_ID),
        getAll(process.env.SESSIONS_BIN_ID),
        getAll(process.env.REGISTRATIONS_BIN_ID),
        getAll(process.env.PAYOUTS_BIN_ID),
      ]);

      const activeSessions = sessions.filter(s => !['completed', 'cancelled'].includes(s.status)).length;
      const totalPrizes = payouts.reduce((sum, p) => sum + (p.amount || 0), 0);
      const confirmedRegs = regs.filter(r => r.paymentStatus === 'confirmed');
      const totalRevenue = confirmedRegs.reduce((sum, r) => {
        const s = sessions.find(x => x.sessionId === r.sessionId);
        return sum + (s?.entryFee || 0);
      }, 0);

      const embed = new EmbedBuilder()
        .setColor(COLORS.primary)
        .setTitle('📊 PayTwoWin Bot Stats')
        .setThumbnail(process.env.P2W_LOGO_URL)
        .addFields(
          { name: '👥 Total Players', value: `${players.length}`, inline: true },
          { name: '🎮 Active Sessions', value: `${activeSessions}`, inline: true },
          { name: '💶 Total Prizes Paid', value: `€${totalPrizes.toFixed(2)}`, inline: true },
          { name: '💰 Total Revenue', value: `€${totalRevenue.toFixed(2)}`, inline: true },
          { name: '⭐ Pro Subs', value: `${players.filter(p => p.tier === 'pro').length}`, inline: true },
          { name: '💎 Elite Subs', value: `${players.filter(p => p.tier === 'elite').length}`, inline: true },
        )
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    }
  },
};
