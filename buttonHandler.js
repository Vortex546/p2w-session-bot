const { EmbedBuilder } = require('discord.js');
const { getAll, saveAll, upsert } = require('../utils/jsonbin');
const { getOrCreatePlayer, getEffectiveTier, genId } = require('../utils/checks');
const { errorEmbed, successEmbed, COLORS, tierBadge, paymentBadge } = require('../utils/embeds');
const { sessionEmbed } = require('../utils/embeds');
const { slotTimers, sessionButtons, updateSessionEmbed } = require('../commands/session');

async function handleButton(interaction) {
  const { customId } = interaction;

  // ── REGISTER ──
  if (customId.startsWith('register_')) {
    await interaction.deferReply({ ephemeral: true });
    const sessionId = customId.replace('register_', '');

    const sessions = await getAll(process.env.SESSIONS_BIN_ID);
    const session = sessions.find(s => s.sessionId === sessionId);
    if (!session) return interaction.editReply({ embeds: [errorEmbed('Session not found.')] });

    // Check window is open at all
    if (!['elite_early', 'pro_early', 'open'].includes(session.status)) {
      return interaction.editReply({ embeds: [errorEmbed('Registration is currently closed for this session.')] });
    }

    const player = await getOrCreatePlayer(interaction.user.id, interaction.user.username);
    const tier = getEffectiveTier(player);

    // Check ban
    if (player.isBanned) {
      return interaction.editReply({ embeds: [errorEmbed('🚫 You are banned from PayTwoWin sessions.')] });
    }

    // Check tier window
    if (session.status === 'elite_early' && tier !== 'elite') {
      return interaction.editReply({
        embeds: [errorEmbed('💎 **Elite Early Access** is active.\n\nOnly Elite members can register right now.\n\nUpgrade at https://paytwowin.com')],
      });
    }
    if (session.status === 'pro_early' && tier === 'free') {
      return interaction.editReply({
        embeds: [errorEmbed('⭐ **Pro Early Access** is active.\n\nPro & Elite members can register right now.\n\nUpgrade at https://paytwowin.com')],
      });
    }

    // Check daily registration limit for Free
    if (tier === 'free') {
      const today = new Date().toISOString().slice(0, 10);
      const regsToday = (await getAll(process.env.REGISTRATIONS_BIN_ID)).filter(
        r => r.userId === interaction.user.id && r.registeredAt?.startsWith(today) && r.paymentStatus !== 'cancelled'
      );
      if (regsToday.length >= 1) {
        return interaction.editReply({ embeds: [errorEmbed('🆓 Free members can only register for **1 session per day**.\n\nUpgrade to Pro or Elite for unlimited access!')] });
      }
    }

    // Check already registered
    const allRegs = await getAll(process.env.REGISTRATIONS_BIN_ID);
    const alreadyReg = allRegs.find(r => r.sessionId === sessionId && r.userId === interaction.user.id && r.paymentStatus !== 'cancelled');
    if (alreadyReg) {
      return interaction.editReply({ embeds: [errorEmbed(`You are already registered as **Slot #${alreadyReg.slotNumber}** in this session.`)] });
    }

    // Check session full
    const activeRegs = allRegs.filter(r => r.sessionId === sessionId && r.paymentStatus !== 'cancelled');
    if (activeRegs.length >= session.maxTeams) {
      return interaction.editReply({ embeds: [errorEmbed('🔴 This session is full.')] });
    }

    // Determine slot
    const takenSlots = new Set(activeRegs.map(r => r.slotNumber));
    let slot = null;

    if (tier === 'elite') {
      // Try slots 1–10 first
      for (let i = 1; i <= 10; i++) { if (!takenSlots.has(i)) { slot = i; break; } }
    } else if (tier === 'pro') {
      // Try slots 1–25 first
      for (let i = 1; i <= 25; i++) { if (!takenSlots.has(i)) { slot = i; break; } }
    }
    // Fallback: any available slot
    if (!slot) {
      for (let i = 1; i <= session.maxTeams; i++) { if (!takenSlots.has(i)) { slot = i; break; } }
    }

    if (!slot) return interaction.editReply({ embeds: [errorEmbed('No slots available.')] });

    // Create registration
    const reg = {
      regId: genId('REG'),
      sessionId,
      userId: interaction.user.id,
      slotNumber: slot,
      paymentStatus: 'pending',
      registeredAt: new Date().toISOString(),
      confirmedAt: null,
    };
    await upsert(process.env.REGISTRATIONS_BIN_ID, () => false, reg);

    // Update player sessions entered
    player.sessionsEntered = (player.sessionsEntered || 0) + 1;
    await upsert(process.env.PLAYERS_BIN_ID, p => p.userId === interaction.user.id, player);

    // Update session embed counter
    const newCount = activeRegs.length + 1;
    await updateSessionEmbed(interaction.client, session, newCount);

    // Notify #session-registrations
    const regsCh = interaction.guild.channels.cache.get(process.env.REGISTRATIONS_CHANNEL_ID);
    if (regsCh) {
      await regsCh.send(`✅ **${interaction.user.username}** ${tierBadge(tier)} registered as **Team #${slot}** for session **${sessionId}**`);
    }

    // If full, post notification
    if (newCount >= session.maxTeams) {
      const sessionsCh = interaction.guild.channels.cache.get(process.env.SESSIONS_CHANNEL_ID);
      if (sessionsCh) await sessionsCh.send(`🔴 Session **${sessionId}** is now **FULL**!`);
    }

    const ref = `${sessionId}-SLOT-${slot}`;
    const paypal = process.env.PAYPAL_EMAIL;

    // Reply to user
    await interaction.editReply({
      embeds: [new EmbedBuilder()
        .setColor(COLORS.success)
        .setTitle(`✅ Registered — Team #${slot}`)
        .setThumbnail(process.env.P2W_LOGO_URL)
        .addFields(
          { name: '🎮 Session', value: sessionId, inline: true },
          { name: '🔢 Your Slot', value: `#${slot}`, inline: true },
          { name: '💶 Entry Fee', value: `€${session.entryFee.toFixed(2)}`, inline: true },
          { name: '💳 Payment', value: `**PayPal:** ${paypal}\n**Reference:** \`${ref}\`\n\nSend the exact amount with the reference as description.`, inline: false },
          { name: '⏳ Important', value: 'Your slot is held for **30 minutes**. If payment is not confirmed, your slot will be released.', inline: false },
          { name: '🗺️ Spawn Claim', value: '[landingtutorial.com](https://landingtutorial.com)', inline: true },
        )
        .setTimestamp()],
    });

    // Schedule auto-release after 30 minutes
    const timerKey = `${sessionId}_${slot}`;
    const timerId = setTimeout(async () => {
      try {
        const currentRegs = await getAll(process.env.REGISTRATIONS_BIN_ID);
        const thisReg = currentRegs.find(r => r.sessionId === sessionId && r.slotNumber === slot);
        if (!thisReg || thisReg.paymentStatus === 'confirmed') return;

        // Release slot
        thisReg.paymentStatus = 'cancelled';
        await saveAll(process.env.REGISTRATIONS_BIN_ID, currentRegs.map(r =>
          (r.sessionId === sessionId && r.slotNumber === slot) ? thisReg : r
        ));

        // Update embed
        const updatedRegs = currentRegs.filter(r => r.sessionId === sessionId && r.paymentStatus !== 'cancelled');
        await updateSessionEmbed(interaction.client, session, updatedRegs.length);

        try {
          const user = await interaction.client.users.fetch(interaction.user.id);
          await user.send(`⏰ Your slot **#${slot}** in session **${sessionId}** has been released due to no payment confirmation within 30 minutes.`);
        } catch { /* ignore */ }
      } catch (e) { console.error('Auto-release error:', e); }
    }, 30 * 60 * 1000);

    slotTimers.set(timerKey, timerId);
  }

  // ── VIEW TEAMS ──
  if (customId.startsWith('viewteams_')) {
    await interaction.deferReply({ ephemeral: true });
    const sessionId = customId.replace('viewteams_', '');
    const regs = (await getAll(process.env.REGISTRATIONS_BIN_ID))
      .filter(r => r.sessionId === sessionId && r.paymentStatus !== 'cancelled')
      .sort((a, b) => a.slotNumber - b.slotNumber);

    if (!regs.length) return interaction.editReply({ embeds: [errorEmbed('No registrations yet.')] });

    const players = await getAll(process.env.PLAYERS_BIN_ID);

    // Paginate: 10 per page
    const page = regs.slice(0, 10);
    const rows = page.map(r => {
      const p = players.find(pl => pl.userId === r.userId);
      const badge = p ? (p.tier === 'elite' ? '💎' : p.tier === 'pro' ? '⭐' : '🆓') : '';
      const epic = p?.epicUsername ? ` *(${p.epicUsername})*` : '';
      return `**#${r.slotNumber}** ${badge} ${p?.username || 'Unknown'}${epic} — ${paymentBadge(r.paymentStatus)}`;
    }).join('\n');

    const embed = new EmbedBuilder()
      .setColor(COLORS.primary)
      .setTitle(`👥 Registered Teams — ${sessionId} (${regs.length} total)`)
      .setDescription(rows)
      .setThumbnail(process.env.P2W_LOGO_URL)
      .setFooter({ text: regs.length > 10 ? `Showing 1–10 of ${regs.length}` : `${regs.length} team(s) registered` })
      .setTimestamp();

    return interaction.editReply({ embeds: [embed] });
  }

  // ── RULES ──
  if (customId.startsWith('rules_')) {
    await interaction.deferReply({ ephemeral: true });
    const embed = new EmbedBuilder()
      .setColor(COLORS.secondary)
      .setTitle('📋 PayTwoWin Session Rules')
      .setThumbnail(process.env.P2W_LOGO_URL)
      .setDescription([
        '1. **No teaming** — playing with players outside your registered duo/trio is forbidden.',
        '2. **No stream sniping** — finding enemy positions via stream is a ban.',
        '3. **No glitches or exploits** of any kind.',
        '4. **Spawn claim is final** — once your slot is claimed on landingtutorial.com, it cannot be changed.',
        '5. **Payment must be completed within 30 minutes** of registration or your slot is released.',
        '6. **Results are final** — admin decisions are not subject to appeal after 24h.',
        '7. **Be respectful** in all PayTwoWin channels.',
        '',
        '*Breaking rules may result in disqualification, forfeit of prize, or permanent ban.*',
      ].join('\n'))
      .setTimestamp();

    return interaction.editReply({ embeds: [embed] });
  }

  // ── LEADERBOARD RESET CONFIRM ──
  if (customId === 'leaderboard_reset_confirm') {
    await interaction.deferUpdate();
    const players = await getAll(process.env.PLAYERS_BIN_ID);
    const reset = players.map(p => ({ ...p, sessionsEntered: 0, sessionsWon: 0, cashEarned: 0 }));
    await saveAll(process.env.PLAYERS_BIN_ID, reset);
    return interaction.editReply({ content: '✅ All stats have been reset.', components: [] });
  }

  if (customId === 'leaderboard_reset_cancel') {
    await interaction.deferUpdate();
    return interaction.editReply({ content: '❌ Reset cancelled.', components: [] });
  }
}

module.exports = { handleButton };
