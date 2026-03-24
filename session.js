const {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
} = require('discord.js');
const { isAdmin, nextSessionId, genId, getOrCreatePlayer, getEffectiveTier } = require('../utils/checks');
const { getAll, upsert, saveAll } = require('../utils/jsonbin');
const { sessionEmbed, errorEmbed, successEmbed, COLORS, paymentBadge, tierBadge } = require('../utils/embeds');
const { parseCET, formatDisplay, fromISO } = require('../utils/time');

// In-memory map of pending slot release timers: "sessionId_slot" -> timeoutId
const slotTimers = new Map();

function sessionButtons(sessionId, status) {
  const canRegister = ['elite_early', 'pro_early', 'open'].includes(status);
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`register_${sessionId}`)
      .setLabel('🟢 Register')
      .setStyle(ButtonStyle.Success)
      .setDisabled(!canRegister),
    new ButtonBuilder()
      .setCustomId(`viewteams_${sessionId}`)
      .setLabel('👥 View Teams')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`rules_${sessionId}`)
      .setLabel('📋 Rules')
      .setStyle(ButtonStyle.Primary),
  );
}

module.exports = {
  slotTimers,
  sessionButtons,

  data: new SlashCommandBuilder()
    .setName('session')
    .setDescription('Manage P2W sessions')
    .addSubcommand(s => s
      .setName('create')
      .setDescription('[Admin] Create a new session')
      .addStringOption(o => o.setName('mode').setDescription('Game mode').setRequired(true)
        .addChoices(
          { name: 'Duos BR', value: 'Duos BR' },
          { name: 'Duos Reload', value: 'Duos Reload' },
          { name: 'Trios BR', value: 'Trios BR' },
          { name: 'Solo BR', value: 'Solo BR' },
        ))
      .addStringOption(o => o.setName('date').setDescription('DD/MM/YYYY').setRequired(true))
      .addStringOption(o => o.setName('time').setDescription('HH:MM (CET)').setRequired(true))
      .addNumberOption(o => o.setName('entry_fee').setDescription('Entry fee in EUR').setRequired(true))
      .addNumberOption(o => o.setName('prize_pool').setDescription('Prize pool in EUR (0 = auto)').setRequired(true))
      .addIntegerOption(o => o.setName('max_teams').setDescription('Max teams (default 50)'))
      .addStringOption(o => o.setName('notes').setDescription('Optional notes')))
    .addSubcommand(s => s
      .setName('list')
      .setDescription('List upcoming and recent sessions'))
    .addSubcommand(s => s
      .setName('info')
      .setDescription('View session details')
      .addStringOption(o => o.setName('id').setDescription('Session ID (e.g. P2W-042)').setRequired(true)))
    .addSubcommand(s => s
      .setName('cancel')
      .setDescription('[Admin] Cancel a session')
      .addStringOption(o => o.setName('id').setDescription('Session ID').setRequired(true)))
    .addSubcommand(s => s
      .setName('confirm-payment')
      .setDescription('[Admin] Confirm payment for a slot')
      .addStringOption(o => o.setName('id').setDescription('Session ID').setRequired(true))
      .addIntegerOption(o => o.setName('slot').setDescription('Slot number').setRequired(true)))
    .addSubcommand(s => s
      .setName('set-results')
      .setDescription('[Admin] Record session results')
      .addStringOption(o => o.setName('id').setDescription('Session ID').setRequired(true))
      .addIntegerOption(o => o.setName('first').setDescription('1st place slot').setRequired(true))
      .addIntegerOption(o => o.setName('second').setDescription('2nd place slot').setRequired(true))
      .addIntegerOption(o => o.setName('third').setDescription('3rd place slot').setRequired(true)))
    .addSubcommand(s => s
      .setName('send-lobby')
      .setDescription('[Admin] Send lobby code to confirmed players')
      .addStringOption(o => o.setName('id').setDescription('Session ID').setRequired(true))
      .addStringOption(o => o.setName('code').setDescription('Lobby code').setRequired(true))
      .addStringOption(o => o.setName('password').setDescription('Lobby password').setRequired(true))),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    // Admin-only subcommands
    const adminSubs = ['create', 'cancel', 'confirm-payment', 'set-results', 'send-lobby'];
    if (adminSubs.includes(sub) && !isAdmin(interaction)) {
      return interaction.reply({ embeds: [errorEmbed('Admin only.')], ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: sub !== 'list' && sub !== 'info' });

    // ── CREATE ──
    if (sub === 'create') {
      const mode = interaction.options.getString('mode');
      const date = interaction.options.getString('date');
      const time = interaction.options.getString('time');
      const entryFee = interaction.options.getNumber('entry_fee');
      const maxTeams = interaction.options.getInteger('max_teams') || 50;
      const rawPrize = interaction.options.getNumber('prize_pool');
      const prizePool = rawPrize === 0 ? entryFee * maxTeams * 0.8 : rawPrize;
      const notes = interaction.options.getString('notes') || null;

      const dt = parseCET(date, time);
      if (!dt.isValid) return interaction.editReply({ embeds: [errorEmbed('Invalid date or time format.')] });

      const sessionId = await nextSessionId();
      const session = {
        sessionId,
        mode,
        dateTime: dt.toISO(),
        maxTeams,
        entryFee,
        prizePool,
        status: 'closed',
        notes,
        createdBy: interaction.user.id,
        createdAt: new Date().toISOString(),
        messageId: null,
        channelId: null,
        lobbyCode: null,
        lobbyPassword: null,
      };

      await upsert(process.env.SESSIONS_BIN_ID, () => false, session);

      // Post embed to sessions channel
      const channel = interaction.guild.channels.cache.get(process.env.SESSIONS_CHANNEL_ID);
      if (!channel) return interaction.editReply({ embeds: [errorEmbed('Sessions channel not found. Check SESSIONS_CHANNEL_ID.')] });

      const embed = sessionEmbed(session, 0);
      const row = sessionButtons(sessionId, 'closed');
      const msg = await channel.send({ embeds: [embed], components: [row] });

      session.messageId = msg.id;
      session.channelId = channel.id;
      await upsert(process.env.SESSIONS_BIN_ID, s => s.sessionId === sessionId, session);

      // Schedule registration windows
      scheduleWindows(interaction.client, session);

      return interaction.editReply({ embeds: [successEmbed('Session Created', `Session **${sessionId}** created! 🎮\n\nDate: **${formatDisplay(dt)}**\nPrize Pool: **€${prizePool.toFixed(2)}**`)] });
    }

    // ── LIST ──
    if (sub === 'list') {
      const sessions = await getAll(process.env.SESSIONS_BIN_ID);
      const active = sessions.filter(s => !['completed', 'cancelled'].includes(s.status)).slice(-10);
      if (!active.length) return interaction.editReply({ embeds: [errorEmbed('No active sessions found.')] });

      const rows = active.map(s => {
        const dt = fromISO(s.dateTime);
        return `**${s.sessionId}** — ${s.mode} — ${formatDisplay(dt)} — ${s.status}`;
      }).join('\n');

      const embed = new EmbedBuilder()
        .setColor(COLORS.primary)
        .setTitle('📋 Active Sessions')
        .setDescription(rows)
        .setThumbnail(process.env.P2W_LOGO_URL)
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    }

    // ── INFO ──
    if (sub === 'info') {
      const id = interaction.options.getString('id').toUpperCase();
      const session = (await getAll(process.env.SESSIONS_BIN_ID)).find(s => s.sessionId === id);
      if (!session) return interaction.editReply({ embeds: [errorEmbed(`Session **${id}** not found.`)] });

      const regs = (await getAll(process.env.REGISTRATIONS_BIN_ID)).filter(r => r.sessionId === id && r.paymentStatus !== 'cancelled');
      return interaction.editReply({ embeds: [sessionEmbed(session, regs.length)] });
    }

    // ── CANCEL ──
    if (sub === 'cancel') {
      const id = interaction.options.getString('id').toUpperCase();
      const sessions = await getAll(process.env.SESSIONS_BIN_ID);
      const session = sessions.find(s => s.sessionId === id);
      if (!session) return interaction.editReply({ embeds: [errorEmbed(`Session **${id}** not found.`)] });

      session.status = 'cancelled';
      await saveAll(process.env.SESSIONS_BIN_ID, sessions.map(s => s.sessionId === id ? session : s));

      // Notify registered players
      const regs = (await getAll(process.env.REGISTRATIONS_BIN_ID)).filter(r => r.sessionId === id && r.paymentStatus !== 'cancelled');
      for (const reg of regs) {
        try {
          const user = await interaction.client.users.fetch(reg.userId);
          await user.send(`❌ Session **${id}** has been cancelled. You will receive a full refund.`);
        } catch { /* ignore */ }
      }

      // Update embed if exists
      await updateSessionEmbed(interaction.client, session, 0);

      return interaction.editReply({ embeds: [successEmbed('Session Cancelled', `Session **${id}** has been cancelled and all registered players notified.`)] });
    }

    // ── CONFIRM PAYMENT ──
    if (sub === 'confirm-payment') {
      const id = interaction.options.getString('id').toUpperCase();
      const slot = interaction.options.getInteger('slot');
      const regs = await getAll(process.env.REGISTRATIONS_BIN_ID);
      const reg = regs.find(r => r.sessionId === id && r.slotNumber === slot);
      if (!reg) return interaction.editReply({ embeds: [errorEmbed(`No registration found for slot ${slot} in session ${id}.`)] });

      reg.paymentStatus = 'confirmed';
      reg.confirmedAt = new Date().toISOString();
      await saveAll(process.env.REGISTRATIONS_BIN_ID, regs.map(r => (r.sessionId === id && r.slotNumber === slot) ? reg : r));

      // Cancel slot release timer
      const timerKey = `${id}_${slot}`;
      if (slotTimers.has(timerKey)) {
        clearTimeout(slotTimers.get(timerKey));
        slotTimers.delete(timerKey);
      }

      try {
        const user = await interaction.client.users.fetch(reg.userId);
        await user.send(`✅ Your payment for **${id} — Slot #${slot}** has been confirmed! See you in the lobby. 🎮`);
      } catch { /* ignore */ }

      return interaction.editReply({ embeds: [successEmbed('Payment Confirmed', `Slot #${slot} in **${id}** is now confirmed.`)] });
    }

    // ── SET RESULTS ──
    if (sub === 'set-results') {
      const id = interaction.options.getString('id').toUpperCase();
      const firstSlot = interaction.options.getInteger('first');
      const secondSlot = interaction.options.getInteger('second');
      const thirdSlot = interaction.options.getInteger('third');

      const sessions = await getAll(process.env.SESSIONS_BIN_ID);
      const session = sessions.find(s => s.sessionId === id);
      if (!session) return interaction.editReply({ embeds: [errorEmbed(`Session **${id}** not found.`)] });

      const regs = await getAll(process.env.REGISTRATIONS_BIN_ID);
      const places = [
        { slot: firstSlot, place: '🥇 1st', share: 0.5 },
        { slot: secondSlot, place: '🥈 2nd', share: 0.3 },
        { slot: thirdSlot, place: '🥉 3rd', share: 0.2 },
      ];

      const resultLines = [];
      const payouts = [];

      for (const { slot, place, share } of places) {
        const reg = regs.find(r => r.sessionId === id && r.slotNumber === slot);
        if (!reg) { resultLines.push(`${place}: Slot #${slot} — *not found*`); continue; }

        const player = await getOrCreatePlayer(reg.userId, 'Unknown');
        const tier = getEffectiveTier(player);
        const prizeShare = session.prizePool * share;
        const earned = tier === 'elite' ? prizeShare : tier === 'pro' ? prizeShare * 0.5 : 0;

        if (earned > 0) {
          player.sessionsWon = (player.sessionsWon || 0) + (place.includes('1st') ? 1 : 0);
          player.cashEarned = (player.cashEarned || 0) + earned;
          await upsert(process.env.PLAYERS_BIN_ID, p => p.userId === reg.userId, player);

          const payout = { payoutId: genId('PAY'), sessionId: id, userId: reg.userId, amount: earned, tierAtTime: tier, paidAt: null };
          payouts.push(payout);
          await upsert(process.env.PAYOUTS_BIN_ID, () => false, payout);

          try {
            const user = await interaction.client.users.fetch(reg.userId);
            await user.send(`🏆 Congratulations! You finished **${place}** in session **${id}**.\n\n💶 Your prize of **€${earned.toFixed(2)}** will be sent within **48 hours**.`);
          } catch { /* ignore */ }
        }

        resultLines.push(`${place}: **${player.username}** (Slot #${slot}) — €${earned.toFixed(2)} ${earned === 0 ? '*(Free tier — ineligible)*' : ''}`);
      }

      // Post to results channel
      const resultsChannel = interaction.guild.channels.cache.get(process.env.RESULTS_CHANNEL_ID);
      if (resultsChannel) {
        const embed = new EmbedBuilder()
          .setColor(COLORS.gold)
          .setTitle(`🏆 Results — ${id}`)
          .setDescription(resultLines.join('\n'))
          .setThumbnail(process.env.P2W_LOGO_URL)
          .setTimestamp();
        await resultsChannel.send({ embeds: [embed] });
      }

      // Log to payout log
      const payoutLogChannel = interaction.guild.channels.cache.get(process.env.PAYOUT_LOG_CHANNEL_ID);
      if (payoutLogChannel) {
        const logEmbed = new EmbedBuilder()
          .setColor(COLORS.primary)
          .setTitle(`💶 Payout Log — ${id}`)
          .setDescription(payouts.map(p => `**${p.userId}** — €${p.amount.toFixed(2)} (${p.tierAtTime})`).join('\n') || 'No eligible payouts.')
          .setTimestamp();
        await payoutLogChannel.send({ embeds: [logEmbed] });
      }

      // Save result
      await upsert(process.env.RESULTS_BIN_ID, () => false, {
        resultId: genId('RES'), sessionId: id, firstSlot, secondSlot, thirdSlot,
        recordedAt: new Date().toISOString(), recordedBy: interaction.user.id,
      });

      // Mark session completed
      session.status = 'completed';
      await saveAll(process.env.SESSIONS_BIN_ID, sessions.map(s => s.sessionId === id ? session : s));

      return interaction.editReply({ embeds: [successEmbed('Results Recorded', resultLines.join('\n'))] });
    }

    // ── SEND LOBBY ──
    if (sub === 'send-lobby') {
      const id = interaction.options.getString('id').toUpperCase();
      const code = interaction.options.getString('code');
      const password = interaction.options.getString('password');

      const sessions = await getAll(process.env.SESSIONS_BIN_ID);
      const session = sessions.find(s => s.sessionId === id);
      if (!session) return interaction.editReply({ embeds: [errorEmbed(`Session **${id}** not found.`)] });

      const regs = (await getAll(process.env.REGISTRATIONS_BIN_ID))
        .filter(r => r.sessionId === id && r.paymentStatus === 'confirmed');

      let sent = 0;
      for (const reg of regs) {
        try {
          const user = await interaction.client.users.fetch(reg.userId);
          await user.send(`🎮 **Lobby for ${id}**\n\nCode: \`${code}\`\nPassword: \`${password}\`\n\nGood luck! 🏆`);
          sent++;
        } catch { /* ignore */ }
      }

      session.lobbyCode = code;
      session.lobbyPassword = password;
      await saveAll(process.env.SESSIONS_BIN_ID, sessions.map(s => s.sessionId === id ? session : s));

      return interaction.editReply({ embeds: [successEmbed('Lobby Sent', `Lobby code sent to **${sent}** confirmed players.`)] });
    }
  },
};

// ─── Schedule registration window timers ───
function scheduleWindows(client, session) {
  const sessionTime = new Date(session.dateTime).getTime();
  const now = Date.now();

  const schedule = (offsetMs, newStatus, label) => {
    const delay = (sessionTime + offsetMs) - now;
    if (delay <= 0) return;
    setTimeout(async () => {
      try {
        await updateSessionStatus(client, session.sessionId, newStatus);
        if (label) {
          const ch = client.guilds.cache.first()?.channels.cache.get(process.env.SESSIONS_CHANNEL_ID);
          if (ch) {
            const roleTag = newStatus === 'elite_early'
              ? `<@&${process.env.ELITE_ROLE_ID}> 💎 Elite Early Access is now open for **${session.sessionId}**!`
              : newStatus === 'pro_early'
                ? `<@&${process.env.PRO_ROLE_ID}> ⭐ Pro Early Access is now open for **${session.sessionId}**!`
                : `@everyone 🟢 Registration is now open for **${session.sessionId}**!`;
            await ch.send(roleTag);
          }
        }
      } catch (e) { console.error('Window schedule error:', e); }
    }, delay);
  };

  schedule(-20 * 60000, 'elite_early', true);  // T-20 min
  schedule(-10 * 60000, 'pro_early', true);    // T-10 min
  schedule(0, 'open', true);                   // T-0 min
  schedule(0, 'in_progress', false);           // session start → disable reg
}

async function updateSessionStatus(client, sessionId, newStatus) {
  const sessions = await getAll(process.env.SESSIONS_BIN_ID);
  const session = sessions.find(s => s.sessionId === sessionId);
  if (!session) return;
  session.status = newStatus;
  await saveAll(process.env.SESSIONS_BIN_ID, sessions.map(s => s.sessionId === sessionId ? session : s));

  const regs = (await getAll(process.env.REGISTRATIONS_BIN_ID)).filter(r => r.sessionId === sessionId && r.paymentStatus !== 'cancelled');
  await updateSessionEmbed(client, session, regs.length);
}

async function updateSessionEmbed(client, session, teamsCount) {
  if (!session.channelId || !session.messageId) return;
  try {
    const guild = client.guilds.cache.first();
    const channel = guild?.channels.cache.get(session.channelId);
    if (!channel) return;
    const msg = await channel.messages.fetch(session.messageId);
    const { sessionButtons } = module.exports;
    await msg.edit({
      embeds: [sessionEmbed(session, teamsCount)],
      components: [sessionButtons(session.sessionId, session.status)],
    });
  } catch (e) { console.error('Embed update error:', e); }
}

module.exports.updateSessionEmbed = updateSessionEmbed;
module.exports.scheduleWindows = scheduleWindows;
