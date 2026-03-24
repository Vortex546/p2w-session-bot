const translations = {
  en: {
    banned: '🚫 You are banned from PayTwoWin sessions.',
    alreadyRegistered: '⚠️ You are already registered for this session.',
    sessionFull: '🔴 This session is full. No slots remaining.',
    windowNotOpen: '⏳ Registration is not open for your tier yet.\n\n⭐ **Pro** members can register 10 min early.\n💎 **Elite** members can register 20 min early.\n\nUpgrade at: https://paytwowin.com',
    slotHeld: '⏳ Your slot is held for **30 minutes**. Please complete payment to confirm.',
    paymentInstructions: (fee, ref, paypal) =>
      `💶 **Entry Fee:** €${fee}\n📧 **PayPal:** ${paypal}\n🔖 **Reference:** \`${ref}\`\n\n_Send the exact amount with the reference in the description._`,
    lobbyCodeDM: (session, code, pass) =>
      `🎮 **Lobby for ${session}**\n\nCode: \`${code}\`\nPassword: \`${pass}\`\n\nGood luck! 🏆`,
    subExpiredDM: tier => `⚠️ Your **${tier}** subscription on PayTwoWin has expired. You have been moved to Free tier.`,
    prizeWonDM: (place, amount, session) =>
      `🏆 Congratulations! You finished **${place}** in session **${session}**.\n\n💶 Your prize of **€${amount}** will be sent within **48 hours**.`,
    reminderDM: (session, dt) => `🔔 Reminder: Session **${session}** starts at **${dt}**. Make sure you're ready!`,
  },
  nl: {
    banned: '🚫 Je bent verbannen van PayTwoWin sessions.',
    alreadyRegistered: '⚠️ Je bent al ingeschreven voor deze sessie.',
    sessionFull: '🔴 Deze sessie is vol. Er zijn geen slots meer beschikbaar.',
    windowNotOpen: '⏳ Registratie is nog niet open voor jouw tier.\n\n⭐ **Pro** leden kunnen 10 min eerder registreren.\n💎 **Elite** leden kunnen 20 min eerder registreren.\n\nUpgrade via: https://paytwowin.com',
    slotHeld: '⏳ Je slot wordt **30 minuten** gereserveerd. Betaal tijdig om je plek te bevestigen.',
    paymentInstructions: (fee, ref, paypal) =>
      `💶 **Inschrijfgeld:** €${fee}\n📧 **PayPal:** ${paypal}\n🔖 **Referentie:** \`${ref}\`\n\n_Stuur het exacte bedrag met de referentie als omschrijving._`,
    lobbyCodeDM: (session, code, pass) =>
      `🎮 **Lobby voor ${session}**\n\nCode: \`${code}\`\nWachtwoord: \`${pass}\`\n\nVeel succes! 🏆`,
    subExpiredDM: tier => `⚠️ Je **${tier}** abonnement op PayTwoWin is verlopen. Je bent teruggeplaatst naar Free tier.`,
    prizeWonDM: (place, amount, session) =>
      `🏆 Gefeliciteerd! Je werd **${place}** in sessie **${session}**.\n\n💶 Je prijs van **€${amount}** wordt binnen **48 uur** uitbetaald.`,
    reminderDM: (session, dt) => `🔔 Herinnering: Sessie **${session}** begint om **${dt}**. Zorg dat je klaar bent!`,
  },
};

// Default language
const DEFAULT_LANG = 'en';

function t(key, lang = DEFAULT_LANG, ...args) {
  const dict = translations[lang] || translations[DEFAULT_LANG];
  const val = dict[key] || translations[DEFAULT_LANG][key];
  if (typeof val === 'function') return val(...args);
  return val || key;
}

module.exports = { t };
