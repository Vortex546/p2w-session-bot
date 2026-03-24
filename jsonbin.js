const axios = require('axios');

const BASE_URL = 'https://api.jsonbin.io/v3/b';
const API_KEY = process.env.JSONBIN_API_KEY;

const headers = {
  'X-Master-Key': API_KEY,
  'Content-Type': 'application/json',
};

// Retry helper — max 3 attempts with 500ms delay
async function withRetry(fn, retries = 3, delay = 500) {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err) {
      const isLast = i === retries - 1;
      if (isLast) throw err;
      const status = err?.response?.status;
      // Only retry on rate limit (429) or server errors (5xx)
      if (status === 429 || (status >= 500 && status < 600)) {
        await new Promise(r => setTimeout(r, delay * (i + 1)));
      } else {
        throw err;
      }
    }
  }
}

// Fetch all records from a bin (returns array)
async function getAll(binId) {
  return withRetry(async () => {
    const res = await axios.get(`${BASE_URL}/${binId}/latest`, { headers });
    const data = res.data?.record;
    return Array.isArray(data) ? data : [];
  });
}

// Overwrite entire bin with new array
async function saveAll(binId, array) {
  return withRetry(async () => {
    await axios.put(`${BASE_URL}/${binId}`, array, { headers });
  });
}

// Find first matching record
async function findOne(binId, matchFn) {
  const all = await getAll(binId);
  return all.find(matchFn) || null;
}

// Update if found, append if not
async function upsert(binId, matchFn, newObj) {
  const all = await getAll(binId);
  const idx = all.findIndex(matchFn);
  if (idx !== -1) {
    all[idx] = { ...all[idx], ...newObj };
  } else {
    all.push(newObj);
  }
  await saveAll(binId, all);
  return newObj;
}

// Remove matching record(s)
async function removeOne(binId, matchFn) {
  const all = await getAll(binId);
  const filtered = all.filter(r => !matchFn(r));
  await saveAll(binId, filtered);
}

module.exports = { getAll, saveAll, findOne, upsert, removeOne };
