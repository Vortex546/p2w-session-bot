require('dotenv').config();
const { Client, GatewayIntentBits, Partials } = require('discord.js');
const { loadCommands } = require('./handlers/commandHandler');
const { handleButton } = require('./handlers/buttonHandler');
const { startCronJobs } = require('./handlers/cronHandler');
const { errorEmbed } = require('./utils/embeds');

// On startup, also reschedule any upcoming session windows from DB
const { scheduleWindows } = require('./commands/session');
const { getAll } = require('./utils/jsonbin');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel],
});

// ── Load commands ──
loadCommands(client);

// ── Ready ──
client.once('ready', async () => {
  console.log(`[P2W] Logged in as ${client.user.tag}`);
  console.log(`[P2W] Serving ${client.guilds.cache.size} guild(s)`);

  // Start cron jobs
  startCronJobs(client);

  // Reschedule all pending session windows on restart
  try {
    const sessions = await getAll(process.env.SESSIONS_BIN_ID);
    const pending = sessions.filter(s => !['completed', 'cancelled', 'in_progress'].includes(s.status));
    for (const session of pending) {
      scheduleWindows(client, session);
    }
    console.log(`[P2W] Rescheduled windows for ${pending.length} pending session(s)`);
  } catch (e) {
    console.error('[P2W] Failed to reschedule session windows:', e.message);
  }

  // Set bot activity
  client.user.setActivity('PayTwoWin 🎮', { type: 0 });
});

// ── Slash commands ──
client.on('interactionCreate', async interaction => {
  if (interaction.isChatInputCommand()) {
    const command = client.commands.get(interaction.commandName);
    if (!command) return;
    try {
      await command.execute(interaction);
    } catch (err) {
      console.error(`[CMD ERROR] /${interaction.commandName}:`, err);
      const errEmbed = errorEmbed('An unexpected error occurred. Please try again.');
      try {
        if (interaction.deferred || interaction.replied) {
          await interaction.editReply({ embeds: [errEmbed] });
        } else {
          await interaction.reply({ embeds: [errEmbed], ephemeral: true });
        }
      } catch { /* ignore */ }
    }
  }

  if (interaction.isButton()) {
    try {
      await handleButton(interaction);
    } catch (err) {
      console.error('[BTN ERROR]', interaction.customId, err);
      const errEmbed = errorEmbed('An error occurred processing this button.');
      try {
        if (interaction.deferred || interaction.replied) {
          await interaction.editReply({ embeds: [errEmbed] });
        } else {
          await interaction.reply({ embeds: [errEmbed], ephemeral: true });
        }
      } catch { /* ignore */ }
    }
  }
});

// ── Bot log channel ──
client.on('ready', () => {
  const logCh = client.guilds.cache.first()?.channels.cache.get(process.env.BOT_LOG_CHANNEL_ID);
  if (logCh) logCh.send(`✅ PayTwoWin bot started at <t:${Math.floor(Date.now() / 1000)}:F>`).catch(() => {});
});

// ── Graceful shutdown ──
process.on('SIGINT', () => { client.destroy(); process.exit(0); });
process.on('unhandledRejection', err => console.error('[UNHANDLED]', err));

client.login(process.env.DISCORD_TOKEN);
