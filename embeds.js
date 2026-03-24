const { EmbedBuilder } = require('discord.js');
const { formatDisplay, daysUntil, fromISO } = require('./time');

const COLORS = {
  primary: 0x00C2FF,
  secondary: 0x1A1A2E,
  gold: 0xFFD700,
  success: 0x00FF88,
  error: 0xFF4444,
  warning: 0xFFA500,
  grey: 0x808080,
};

const LOGO = () => process.env.P2W_LOGO_URL || null;

function tierBadge(tier) {
  if (tier === 'elite') return '💎 Elite';
  if (tier === 'pro') return '⭐ Pro';
  return '🆓 Free';
}

function tierColor(tier) {
  if (tier === 'elite') return COLORS.gold;
  if (tier === 'pro') return COLORS.primary;
  return COLORS.grey;
}

function paymentBadge(status) {
  if (status === 'confirmed') return '✅ Confirmed';
  if (status === 'cancelled') return '❌ Cancelled';
  return '⏳ Pending';
}

function statusBadge(status) {
  const map = {
    closed:       '🔴 Closed',
    elite_early:  '🟡 Elite Early Access',
    pro_early:    '🟠 Pro Early Access',
    open:         '🟢 Open',
    in_progress:  '🔵 In Progress',
    completed:    '⚫ Completed',
    cancelled:    '❌ Cancelled',
  };
  return map[status] || status;
}

// Error embed
function errorEmbed(message) {
  return new EmbedBuilder()
    .setColor(COLORS.error)
    .setTitle('❌ Error')
    .setDescription(message)
    .setThumbnail(LOGO())
    .setTimestamp();
}

// Success embed
function successEmbed(title, message) {
  return new EmbedBuilder()
    .setColor(COLORS.success)
    .setTitle(`✅ ${title}`)
    .setDescription(message)
    .setThumbnail(LOGO())
    .setTimestamp();
}

// Profile embed
function profileEmbed(player, user) {
  const days = daysUntil(player.subExpiry);
  const subStatus = player.tier === 'free'
    ? 'No subscription'
    : days !== null && days > 0
      ? `Expires in **${days}** day(s)`
      : '⚠️ Expired';

  const winRate = player.sessionsEntered > 0
    ? ((player.sessionsWon / player.sessionsEntered) * 100).toFixed(1)
    : '0.0';

  const color = tierColor(player.tier);

  return new EmbedBuilder()
    .setColor(color)
    .setTitle(`${tierBadge(player.tier)} — ${player.username}`)
    .setThumbnail(user?.displayAvatarURL({ dynamic: true }) || LOGO())
    .addFields(
      { name: '🎮 Epic Username', value: player.epicUsername || '*Not set*', inline: true },
      { name: '🌍 Country', value: player.country || '*Not set*', inline: true },
      { name: '\u200B', value: '\u200B', inline: true },
      { name: '📊 Sessions Entered', value: `${player.sessionsEntered}`, inline: true },
      { name: '🏆 Sessions Won', value: `${player.sessionsWon}`, inline: true },
      { name: '📈 Win Rate', value: `${winRate}%`, inline: true },
      { name: '💶 Total Cash Earned', value: `€${player.cashEarned.toFixed(2)}`, inline: true },
      { name: '🎟️ Free Credits', value: `${player.freeSessionCredits}`, inline: true },
      { name: '⚠️ Warnings', value: `${player.warnings}`, inline: true },
      { name: '💳 Subscription', value: `${tierBadge(player.tier)}\n${subStatus}`, inline: false },
    )
    .setFooter({ text: `Member since ${fromISO(player.registeredAt).toFormat('dd MMM yyyy')}` })
    .setTimestamp();
}

// Session embed
function sessionEmbed(session, teamsCount = 0) {
  const dt = fromISO(session.dateTime);
  const prize1 = (session.prizePool * 0.5).toFixed(2);
  const prize2 = (session.prizePool * 0.3).toFixed(2);
  const prize3 = (session.prizePool * 0.2).toFixed(2);

  return new EmbedBuilder()
    .setColor(COLORS.primary)
    .setTitle(`🎮 Session **${session.sessionId}** — ${session.mode}`)
    .setThumbnail(LOGO())
    .addFields(
      { name: '📅 Date & Time', value: formatDisplay(dt), inline: false },
      { name: '💶 Entry Fee', value: `€${session.entryFee.toFixed(2)}`, inline: true },
      { name: '💰 Prize Pool', value: `€${session.prizePool.toFixed(2)}`, inline: true },
      { name: '👥 Teams', value: `${teamsCount}/${session.maxTeams}`, inline: true },
      { name: '🏆 Prizes', value: `🥇 €${prize1} · 🥈 €${prize2} · 🥉 €${prize3}`, inline: false },
      { name: '📋 Status', value: statusBadge(session.status), inline: true },
    )
    .setDescription(session.notes ? `📝 *${session.notes}*` : null)
    .setFooter({ text: `PayTwoWin • ${session.sessionId}` })
    .setTimestamp();
}

// Leaderboard embed
function leaderboardEmbed(players, type) {
  const typeLabel = { wins: '🏆 Most Wins', cash: '💶 Most Cash Earned', sessions: '🎮 Most Sessions' }[type];

  const sorted = [...players].sort((a, b) => {
    if (type === 'wins') return b.sessionsWon - a.sessionsWon;
    if (type === 'cash') return b.cashEarned - a.cashEarned;
    return b.sessionsEntered - a.sessionsEntered;
  }).slice(0, 10);

  const medals = ['🥇', '🥈', '🥉'];

  const rows = sorted.map((p, i) => {
    const medal = medals[i] || `**${i + 1}.**`;
    const badge = p.tier === 'elite' ? '💎' : p.tier === 'pro' ? '⭐' : '';
    const name = p.tier === 'elite' ? `**${p.username}**` : p.username;
    const flag = p.country ? ` ${p.country}` : '';
    const value = type === 'wins' ? `${p.sessionsWon} wins`
      : type === 'cash' ? `€${p.cashEarned.toFixed(2)}`
      : `${p.sessionsEntered} sessions`;
    return `${medal} ${badge}${name}${flag} — ${value}`;
  }).join('\n');

  return new EmbedBuilder()
    .setColor(COLORS.gold)
    .setTitle(`🏅 PayTwoWin Leaderboard — ${typeLabel}`)
    .setDescription(rows || '*No data yet*')
    .setThumbnail(LOGO())
    .setTimestamp();
}

module.exports = {
  COLORS, tierBadge, tierColor, paymentBadge, statusBadge,
  errorEmbed, successEmbed, profileEmbed, sessionEmbed, leaderboardEmbed,
};
