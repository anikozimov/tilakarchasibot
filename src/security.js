const crypto = require('crypto');

const SESSION_SECRET = (process.env.SESSION_SECRET || '').trim() ||
  crypto.createHmac('sha256', 'tilak_archasi_secret').update(process.env.BOT_TOKEN || 'fallback_key').digest('hex');

const ALLOWED_ORNAMENTS = ['🎁', '❤️', '🔔', '🍊', '🌟', '⭐', '🧸', '🕯️', '🎀', '💎', '❄️', '🍬', '🎈'];

function parseQueryString(qs) {
  const params = {};
  const pairs = String(qs || '').split('&');
  for (let i = 0; i < pairs.length; i++) {
    const idx = pairs[i].indexOf('=');
    if (idx === -1) continue;
    const k = decodeURIComponent(pairs[i].slice(0, idx));
    const v = decodeURIComponent(pairs[i].slice(idx + 1).split('+').join(' '));
    params[k] = v;
  }
  return params;
}

// Telegram Mini App initData HMAC-SHA256 tekshiruvi
function verifyTelegramWebAppData(initData, botToken) {
  if (!initData || !botToken) return null;
  const params = parseQueryString(initData);
  const hash = params.hash;
  if (!hash) return null;

  const authDate = parseInt(params.auth_date || '0', 10);
  const nowSec = Math.floor(Date.now() / 1000);
  // 24 soatdan eski initData ni rad etish
  if (!authDate || (nowSec - authDate) > 86400) {
    return null;
  }

  const keys = Object.keys(params).filter(function (k) { return k !== 'hash'; }).sort();
  const dataCheckString = keys.map(function (k) { return k + '=' + params[k]; }).join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  if (!timingSafeEqualHex(computedHash, hash)) {
    return null;
  }

  try {
    return JSON.parse(params.user || '{}');
  } catch (e) {
    return null;
  }
}

// Telegram Login Widget (sayt orqali kirish) HMAC-SHA256 tekshiruvi
function verifyTelegramLoginWidget(authData, botToken) {
  if (!authData || !authData.hash || !botToken) return null;
  const authDate = parseInt(authData.auth_date || '0', 10);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!authDate || (nowSec - authDate) > 86400) {
    return null;
  }

  const allowedKeys = ['id', 'first_name', 'last_name', 'username', 'photo_url', 'auth_date'];
  const keys = allowedKeys.filter(function (k) {
    return authData[k] !== undefined && authData[k] !== null && authData[k] !== '';
  }).sort();

  const dataCheckString = keys.map(function (k) { return k + '=' + authData[k]; }).join('\n');
  const secretKey = crypto.createHash('sha256').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  if (!timingSafeEqualHex(computedHash, String(authData.hash))) {
    return null;
  }

  return {
    id: String(authData.id),
    first_name: String(authData.first_name || 'Foydalanuvchi'),
    last_name: String(authData.last_name || ''),
    username: String(authData.username || '')
  };
}

function timingSafeEqualHex(a, b) {
  try {
    const strA = String(a || '');
    const strB = String(b || '');
    if (strA.length !== strB.length || strA.length === 0 || strA.length % 2 !== 0) {
      return false;
    }
    if (!/^[0-9a-f]+$/i.test(strA) || !/^[0-9a-f]+$/i.test(strB)) {
      return false;
    }
    const bufA = Buffer.from(strA, 'hex');
    const bufB = Buffer.from(strB, 'hex');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch (e) {
    return false;
  }
}

// Imzolangan sessiya tokeni (stateless HMAC token)
function createSessionToken(user) {
  const payload = {
    id: String(user.id),
    name: String(user.name || 'Foydalanuvchi').slice(0, 60),
    exp: Date.now() + (7 * 24 * 60 * 60 * 1000)
  };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('hex');
  return b64 + '.' + sig;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const b64 = parts[0];
  const sig = parts[1];
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('hex');
  if (!timingSafeEqualHex(expected, sig)) return null;

  try {
    const payload = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    if (!payload || !payload.id || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch (e) {
    return null;
  }
}

// Oddiy Rate Limiter (DoS va spamdan himoya)
function createRateLimiter(maxRequests, windowMs) {
  const hits = {};
  setInterval(function () {
    const now = Date.now();
    Object.keys(hits).forEach(function (ip) {
      if (now > hits[ip].resetAt) {
        delete hits[ip];
      }
    });
  }, windowMs).unref();

  return function (req, res, next) {
    const ip = req.ip || (req.connection && req.connection.remoteAddress) || 'unknown';
    const now = Date.now();
    if (!hits[ip] || now > hits[ip].resetAt) {
      hits[ip] = { count: 1, resetAt: now + windowMs };
      return next();
    }
    hits[ip].count += 1;
    if (hits[ip].count > maxRequests) {
      return res.status(429).json({ ok: false, error: 'Juda ko\'p so\'rov. Biroz kuting.' });
    }
    return next();
  };
}

function isNumericId(val) {
  return /^\d{1,20}$/.test(String(val || ''));
}

function sanitizeOrnament(icon) {
  if (ALLOWED_ORNAMENTS.indexOf(icon) !== -1) return icon;
  return '🎁';
}

module.exports = {
  ALLOWED_ORNAMENTS,
  verifyTelegramWebAppData,
  verifyTelegramLoginWidget,
  createSessionToken,
  verifySessionToken,
  createRateLimiter,
  isNumericId,
  sanitizeOrnament
};
