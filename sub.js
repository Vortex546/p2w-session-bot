const { SlashCommandBuilder } = require('discord.js');
const { isAdmin, tierRoleId, getOrCreatePlayer, genId } = require('../utils/checks');
const { getAll, upsert, saveAll } = require('../utils/jsonbin');
const { errorEmbed, successEmbed, tierBadge, COLORS } = require('../utils/embeds');
const { daysUntil, fromISO } = require('../utils/time');
const { EmbedBuilder } = require('discord.js');
const { DateTime } = require('luxon');

async function grantDiscordRole(guild, userId, tier) {
  try {
    const roleId = tierRoleId(tier);
    if (!roleId) return;
    const member = await guild.members.fetch(userId);
    await member.roles.add(roleId);
    // Remove other tier roles if present
    const otherTiers = ['pro', 'elite'].filter(t => t !== tier);
    for (const t of otherTiers) {
      const rid = tierRoleId(t);
      if (rid && member.roles.cache.has(rid)) await member.roles.remove(rid);
    }
  } catch (e) {
    console.error('Role grant failed:', e.message);
  }
}

async function revokeDiscordRole(guild, userId) {
  try {
    const member = await guild.members.fetch(userId);
    for (const tier of ['pro', 'elite']) {
      const rid = tierRoleId(tier);
      if (rid && member.roles.cache.has(rid)) await member.roles.remove(rid);
    }
  } catch (e) {
    console.error('Role revoke failed:', e.message);
  }
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('sub')
    .setDescription('Manage PayTwoWin subscriptions')
    .addSubcommand(sub => sub
      .setName('grant')
      .setDescription('[Admin] Grant a subscription')
      .addUserOption(o => o.setName('user').setDescription('Player').setRequired(true))
      .addStringOption(o => o.setName('tier').setDescription('pro or elite').setRequired(true)
        .addChoices({ name: 'Pro ⭐', value: 'pro' }, { name: 'Elite 💎', value: 'elite' }))
      .addIntegerOption(o => o.setName('days').setDescription('Duration in days').setRequired(true)))
    .addSubcommand(sub => sub
      .setName('revoke')
      .setDescription('[Admin] Revoke a subscription')
      .addUserOption(o => o.setName('user').setDescription('Player').setRequired(true)))
    .addSubcommand(sub => sub
      .setName('check')
      .setDescription('[Admin] Check a player\'s subscription')
      .addUserOption(o => o.setName('user').setDescription('Player').setRequired(true)))
    .addSubcommand(sub => sub
      .setName('list')
      .setDescription('[Admin] List all active Pro + Elite subscribers'))
    .addSubcommand(sub => sub
      .setName('expiring')
      .setDescription('[Admin] List subscribers expiring within 7 days')),

  async execute(interaction) {
    if (!isAdmin(interaction)) {
      return interaction.reply({ embeds: [errorEmbed('You do not have permission to use this command.')], ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });
    const sub = interaction.options.getSubcommand();

    if (sub === 'grant') {
      const targetUser = interaction.options.getUser('user');
      const tier = interaction.options.getString('tier');
      const days = interaction.options.getInteger('days');
      const expiry = DateTime.now().plus({ days }).toISO();

      const player = await getOrCreatePlayer(targetUser.id, targetUser.username);
      player.tier = tier;
      player.subExpiry = expiry;
      if (tier === 'pro') player.freeSessionCredits += 1;
      if (tier === 'elite') player.freeSessionCredits += 2;
      await upsert(process.env.PLAYERS_BIN_ID, p => p.userId === targetUser.id, player);

      // Log to sub log
      await upsert(process.env.SUB_LOG_BIN_ID, () => false, {
        logId: genId('SUB'),
        userId: targetUser.id,
        tier,
        grantedBy: interaction.user.id,
        grantedAt: new Date().toISOString(),
        expiresAt: expiry,
        revokedAt: null,
      });

      await grantDiscordRole(interaction.guild, targetUser.id, tier);

      try {
        await targetUser.send(`🎉 You've been granted **${tierBadge(tier)}** on PayTwoWin for **${days} days**!\n\nExpires: <t:${Math.floor(new Date(expiry).getTime() / 1000)}:F>`);
      } catch { /* DMs disabled */ }

      return interaction.editReply({
        embeds: [successEmbed('Subscription Granted', `${tierBadge(tier)} granted to **${targetUser.username}** for **${days} days**.`)],
      });
    }

    if (sub === 'revoke') {
      const targetUser = interaction.options.getUser('user');
      const player = await getOrCreatePlayer(targetUser.id, targetUser.username);
      const oldTier = player.tier;
      player.tier = 'free';
      player.subExpiry = null;
      await upsert(process.env.PLAYERS_BIN_ID, p => p.userId === targetUser.id, player);

      await revokeDiscordRole(interaction.guild, targetUser.id);

      try {
        await targetUser.send(`⚠️ Your **${tierBadge(oldTier)}** subscription on PayTwoWin has been revoked by an admin.`);
      } catch { /* DMs disabled */ }

      return interaction.editReply({
        embeds: [successEmbed('Subscription Revoked', `**${targetUser.username}**'s subscription has been revoked. They are now on Free tier.`)],
      });
    }

    if (sub === 'check') {
      const targetUser = interaction.options.getUser('user');
      const player = await getOrCreatePlayer(targetUser.id, targetUser.username);
      const days = daysUntil(player.subExpiry);

      const embed = new EmbedBuilder()
        .setColor(COLORS.primary)
        .setTitle(`💳 Subscription — ${targetUser.username}`)
        .setThumbnail(process.env.P2W_LOGO_URL)
        .addFields(
          { name: 'Tier', value: tierBadge(player.tier), inline: true },
          { name: 'Expires', value: player.subExpiry ? `<t:${Math.floor(new Date(player.subExpiry).getTime() / 1000)}:F>` : 'N/A', inline: true },
          { name: 'Days Left', value: days !== null ? `${days}` : 'N/A', inline: true },
          { name: 'Free Credits', value: `${player.freeSessionCredits}`, inline: true },
        );

      return interaction.editReply({ embeds: [embed] });
    }

    if (sub === 'list') {
      const players = await getAll(process.env.PLAYERS_BIN_ID);
      const active = players.filter(p => (p.tier === 'pro' || p.tier === 'elite') && p.subExpiry && new Date(p.subExpiry) > new Date());
      if (!active.length) return interaction.editReply({ embeds: [errorEmbed('No active subscribers found.')] });

      const rows = active.map(p => {
        const days = daysUntil(p.subExpiry);
        return `${tierBadge(p.tier)} **${p.username}** — expires in ${days}d`;
      }).join('\n');

      const embed = new EmbedBuilder()
        .setColor(COLORS.gold)
        .setTitle(`💳 Active Subscribers (${active.length})`)
        .setDescription(rows)
        .setThumbnail(process.env.P2W_LOGO_URL)
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    }

    if (sub === 'expiring') {
      const players = await getAll(process.env.PLAYERS_BIN_ID);
      const expiring = players.filter(p => {
        const days = daysUntil(p.subExpiry);
        return days !== null && days <= 7 && days > 0 && p.tier !== 'free';
      });

      if (!expiring.length) return interaction.editReply({ embeds: [successEmbed('No Expiring Subs', 'No subscriptions expiring within 7 days.')] });

      const rows = expiring.map(p => `${tierBadge(p.tier)} **${p.username}** — ${daysUntil(p.subExpiry)}d left`).join('\n');
      const embed = new EmbedBuilder()
        .setColor(COLORS.warning)
        .setTitle('⚠️ Expiring Subscriptions (≤7 days)')
        .setDescription(rows)
        .setThumbnail(process.env.P2W_LOGO_URL)
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    }
  },
};
