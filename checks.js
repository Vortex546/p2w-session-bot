const { getAll } = require('./jsonbin');

// Check if interaction user has Admin or Mod role
function isAdmin(interaction) {
  const adminId = process.env.ADMIN_ROLE_ID;
  const modId = process.env.MOD_ROLE_ID;
  const roles = interaction.member?.roles?.cache;
  if (!roles) return false;
  return roles.has(adminId) || roles.has(modId);
}

// Get Discord role ID for tier
function tierRoleId(tier) {
  if (tier === 'elite') return process.env.ELITE_ROLE_ID;
  if (tier === 'pro') return process.env.PRO_ROLE_ID;
  return null;
}

// Check if member has a specific tier role
function hasTierRole(member, tier) {
  const roleId = tierRoleId(tier);
  if (!roleId) return tier === 'free'; // everyone is at least free
  return member?.roles?.cache?.has(roleId) ?? false;
}

// Get effective tier from DB player object (and check expiry)
function getEffectiveTier(player) {
  if (!player) return 'free';
  if (player.tier === 'free') return 'free';
  if (!player.subExpiry) return 'free';
  const now = new Date();
  const expiry = new Date(player.subExpiry);
  if (expiry <= now) return 'free';
  return player.tier;
}

// Get or create player profile
async function getOrCreatePlayer(userId, username) {
  const { findOne, upsert } = require('./jsonbin');
  const binId = process.env.PLAYERS_BIN_ID;
  let player = await findOne(binId, p => p.userId === userId);
  if (!player) {
    player = {
      userId,
      username,
      tier: 'free',
      subExpiry: null,
      sessionsEntered: 0,
      sessionsWon: 0,
      cashEarned: 0,
      registeredAt: new Date().toISOString(),
      country: null,
      epicUsername: null,
      warnings: 0,
      isBanned: false,
      freeSessionCredits: 0,
    };
    await upsert(binId, p => p.userId === userId, player);
  }
  return player;
}

// Generate unique ID like "P2W-042"
async function nextSessionId() {
  const { getAll } = require('./jsonbin');
  const sessions = await getAll(process.env.SESSIONS_BIN_ID);
  if (!sessions.length) return 'P2W-001';
  const nums = sessions.map(s => parseInt(s.sessionId?.split('-')[1] || '0', 10));
  const max = Math.max(...nums);
  return `P2W-${String(max + 1).padStart(3, '0')}`;
}

// Generate random short ID for registrations/payouts
function genId(prefix = 'REG') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

module.exports = { isAdmin, tierRoleId, hasTierRole, getEffectiveTier, getOrCreatePlayer, nextSessionId, genId };
