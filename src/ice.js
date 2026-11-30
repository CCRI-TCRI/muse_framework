// Connection helpers handed to phones for live video.
// STUN lets two devices find each other's public address. That's enough on
// most home wifi, but mobile networks put many phones behind one shared
// address, so phones there need a TURN relay to pass the video along.
const config = require('./config');

const STUN = { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] };
let cached = null; // { servers, until }

async function fromCloudflare({ keyId, token }) {
  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ttl: 86400 }),
  });
  if (!r.ok) throw new Error(`Cloudflare relay answered ${r.status}`);
  const data = await r.json();
  return Array.isArray(data.iceServers) ? data.iceServers : [data.iceServers];
}

async function fromMetered({ apiKey, domain }) {
  const r = await fetch(`https://${domain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`);
  if (!r.ok) throw new Error(`Metered relay answered ${r.status}`);
  return r.json();
}

// Returns { iceServers, relay } where relay says whether a TURN relay is set up.
async function iceServers() {
  if (cached && cached.until > Date.now()) return cached.value;
  let relays = [];
  try {
    if (config.cloudflareTurn) relays = await fromCloudflare(config.cloudflareTurn);
    else if (config.meteredTurn) relays = await fromMetered(config.meteredTurn);
  } catch (err) {
    console.error('Live video relay unavailable:', err.message);
    relays = [];
  }
  if (config.turn) relays.push(config.turn);
  const value = { iceServers: [STUN, ...relays], relay: relays.length > 0 };
  // Cloudflare credentials last a day; refresh well before that. Retry soon if it failed.
  cached = { value, until: Date.now() + (value.relay || !(config.cloudflareTurn || config.meteredTurn) ? 6 * 3600e3 : 60e3) };
  return value;
}

module.exports = { iceServers };
