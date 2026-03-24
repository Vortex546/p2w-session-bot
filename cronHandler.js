const cron = require('node-cron');
const { getAll, saveAll } = require('../utils/jsonbin');
const { tierRoleId } = require('../utils/checks');
const { formatDisplay, fromISO, nowCET } = require('../utils/time');
const { tierBadge } = require('../utils/embeds');

function startCronJobs(client) {
  // ── Daily midnight CET: check sub expiry ──
  cron.schedule('0 0 * * *', async () => {
    console.log('[CRON] Running subscription expiry check...');
    try {
      const players = await getAll(process.env.PLAYERS_BIN_ID);
      const now = new Date();
      let changed = false;

      for (const player of players) {
        if (player.tier === 'free' || !player.subExpiry) continue;
        if (new Date(player.subExpiry) <= now) {
          const oldTier = player.tier;
          player.tier = 'free';
          player.subExpiry = null;
          changed = true;

          // Revoke Discord role
          try {
            const guild = client.guilds.cache.first();
            const member = await guild.members.fetch(player.userId);
            for (const t of ['pro', 'elite']) {
              const rid = tierRoleId(t);
              if (rid && member.roles.cache.has(rid)) await member.roles.remove(rid);
            }
          } catch { /* member may have left */ }

          // DM user
          try {
            const user = await client.users.fetch(player.userId);
            await user.send(`⚠️ Your **${tierBadge(oldTier)}** subscription on PayTwoWin has expired.\n\nYou have been moved to Free tier. Renew at https://paytwowin.com`);
          } catch { /* DMs off */ }

          console.log(`[CRON] Demoted ${player.username} from ${oldTier} to free`);
        }
      }

      if (changed) await saveAll(process.env.PLAYERS_BIN_ID, players);
    } catch (e) {
      console.error('[CRON] Sub expiry check failed:', e.message);
    }
  }, { timezone: 'Europe/Brussels' });

  // ── Every 5 minutes: check session reminders ──
  cron.schedule('*/5 * * * *', async () => {
    try {
      const sessions = await getAll(process.env.SESSIONS_BIN_ID);
      const now = nowCET();

      for (const session of sessions) {
        if (['completed', 'cancelled', 'in_progress'].includes(session.status)) continue;

        const sessionTime = fromISO(session.dateTime);
        const minutesUntil = sessionTime.diff(now, 'minutes').minutes;

        // T-60 min reminder
        if (minutesUntil > 58 && minutesUntil <= 62) {
          await sendSessionReminder(client, session, '**60 minutes**');
        }
        // T-30 min reminder
        if (minutesUntil > 28 && minutesUntil <= 32) {
          await sendSessionReminder(client, session, '**30 minutes**');
        }
      }
    } catch (e) {
      console.error('[CRON] Reminder check failed:', e.message);
    }
  }, { timezone: 'Europe/Brussels' });

  console.log('[CRON] All cron jobs started.');
}

async function sendSessionReminder(client, session, timeStr) {
  const regs = (await getAll(process.env.REGISTRATIONS_BIN_ID))
    .filter(r => r.sessionId === session.sessionId && r.paymentStatus === 'confirmed');

  const dt = formatDisplay(fromISO(session.dateTime));

  for (const reg of regs) {
    try {
      const user = await client.users.fetch(reg.userId);
      await user.send(`🔔 Reminder: Session **${session.sessionId}** starts in ${timeStr}!\n📅 ${dt}\n🎮 Mode: ${session.mode}\n\nMake sure you're ready in the lobby!`);
    } catch { /* DMs off */ }
  }
}

module.exports = { startCronJobs };
