const { DateTime } = require('luxon');

const TZ = 'Europe/Brussels';

// Parse "DD/MM/YYYY" + "HH:MM" into a Luxon DateTime in CET
function parseCET(dateStr, timeStr) {
  const [day, month, year] = dateStr.split('/');
  const [hour, minute] = timeStr.split(':');
  return DateTime.fromObject(
    { year: +year, month: +month, day: +day, hour: +hour, minute: +minute },
    { zone: TZ }
  );
}

// Now in CET
function nowCET() {
  return DateTime.now().setZone(TZ);
}

// ISO string → Luxon DateTime in CET
function fromISO(iso) {
  return DateTime.fromISO(iso).setZone(TZ);
}

// Format for display: "Sat 29 Mar 2025 — 20:00 CET"
function formatDisplay(dt) {
  return dt.toFormat("EEE dd MMM yyyy '—' HH:mm 'CET'");
}

// Countdown string: "in 2h 15m" or "2h 15m ago"
function countdown(dt) {
  const diff = dt.diff(nowCET(), ['hours', 'minutes']).toObject();
  const h = Math.floor(Math.abs(diff.hours));
  const m = Math.floor(Math.abs(diff.minutes) % 60);
  const parts = [];
  if (h > 0) parts.push(`${h}h`);
  parts.push(`${m}m`);
  const str = parts.join(' ');
  return diff.hours >= 0 ? `in ${str}` : `${str} ago`;
}

// Days until expiry
function daysUntil(isoString) {
  if (!isoString) return null;
  const exp = DateTime.fromISO(isoString).setZone(TZ);
  const diff = exp.diff(nowCET(), 'days').days;
  return Math.ceil(diff);
}

module.exports = { parseCET, nowCET, fromISO, formatDisplay, countdown, daysUntil, TZ };
