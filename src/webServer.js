const path = require('path');
const express = require('express');
const db = require('./db');
const tree = require('./treeRenderer');
const ai = require('./aiService');
const security = require('./security');

function createWebApp(bot, getBotUsername) {
  const app = express();
  const botToken = (process.env.BOT_TOKEN || '').trim();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // Vercel Serverless uchun MongoDB tayyorligini kutish
  app.use(async (req, res, next) => {
    await db.ensureReady();
    next();
  });

  app.use(express.static(path.join(__dirname, '..', 'public')));

  const apiLimiter = security.createRateLimiter(60, 60000);
  const strictLimiter = security.createRateLimiter(12, 60000);
  app.use('/api/', apiLimiter);

  function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = security.verifySessionToken(token);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Avval Telegram orqali kiring' });
    }
    req.authUser = session;
    return next();
  }

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, time: Date.now(), vercel: Boolean(process.env.VERCEL) });
  });

  app.get('/api/config', (req, res) => {
    res.json({
      ok: true,
      botUsername: typeof getBotUsername === 'function' ? getBotUsername() : ''
    });
  });

  app.post('/api/auth/webapp', (req, res) => {
    const initData = (req.body && req.body.initData) || '';
    const tgUser = security.verifyTelegramWebAppData(initData, botToken);
    if (!tgUser || !tgUser.id) {
      return res.status(401).json({ ok: false, error: 'Telegram Mini App imzasi yaroqsiz' });
    }
    const user = db.getOrCreateUser(tgUser);
    const token = security.createSessionToken(user);
    return res.json({ ok: true, token, userId: user.id, name: user.name });
  });

  app.post('/api/auth/widget', (req, res) => {
    const authData = req.body || {};
    const tgUser = security.verifyTelegramLoginWidget(authData, botToken);
    if (!tgUser || !tgUser.id) {
      return res.status(401).json({ ok: false, error: 'Telegram Login imzasi yaroqsiz' });
    }
    const user = db.getOrCreateUser(tgUser);
    const token = security.createSessionToken(user);
    return res.json({ ok: true, token, userId: user.id, name: user.name });
  });

  // Archa ma'lumotlari (anonim tilak yuboruvchining ID/ismi yashiriladi!)
  app.get('/api/tree/:userId', (req, res) => {
    const userId = String(req.params.userId || '').trim();
    if (!security.isNumericId(userId)) {
      return res.status(400).json({ ok: false, error: 'Noto\'g\'ri ID formati' });
    }
    const user = db.getUser(userId);
    if (!user) {
      return res.status(404).json({ ok: false, error: 'Archa topilmadi' });
    }

    const safeWishes = (user.wishes || []).slice(0, 30).map((w) => ({
      id: w.id,
      fromName: w.isAnon ? 'Anonim do\'st' : w.fromName,
      isAnon: Boolean(w.isAnon),
      ornament: w.ornament,
      text: w.text,
      createdAt: w.createdAt
    }));

    const levelInfo = tree.getTreeLevel((user.ornaments || []).length);
    return res.json({
      ok: true,
      user: {
        id: user.id,
        name: user.name,
        isVip: Boolean(user.isVip),
        snowflakes: user.snowflakes || 0,
        treeStyle: user.treeStyle || 'classic',
        ornaments: user.ornaments || ['⭐'],
        wishes: safeWishes,
        hasQuiz: Boolean(user.quiz),
        level: levelInfo
      }
    });
  });

  app.post('/api/wish', strictLimiter, async (req, res) => {
    const body = req.body || {};
    const targetId = String(body.targetId || '').trim();
    if (!security.isNumericId(targetId)) {
      return res.status(400).json({ ok: false, error: 'Noto\'g\'ri archa ID si' });
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = security.verifySessionToken(token);

    const fromId = session ? session.id : 'web_guest';
    const fromName = session ? session.name : String(body.fromName || 'Sayt mehmoni').trim().slice(0, 50);
    const ornament = security.sanitizeOrnament(String(body.ornament || '🎁').trim());
    const text = String(body.text || '').trim().slice(0, 400);
    const isAnon = Boolean(body.isAnon);

    if (!text) return res.status(400).json({ ok: false, error: 'Tilak matnini kiriting' });

    const wishObj = {
      id: String(Date.now()),
      fromId,
      fromName,
      isAnon,
      ornament,
      text,
      createdAt: Date.now()
    };

    const target = db.addWishToTree(targetId, wishObj);
    if (!target) return res.status(404).json({ ok: false, error: 'Archa topilmadi' });

    if (bot) {
      const senderLabel = isAnon ? '🎭 Anonim do\'stingiz' : '👤 ' + tree.escapeHtml(fromName);
      const replyMarkup = security.isNumericId(fromId)
        ? { inline_keyboard: [[{ text: '💬 Javob yozish', callback_data: 'reply_wish_' + fromId }]] }
        : undefined;
      try {
        await bot.telegram.sendMessage(
          target.id,
          '🔔 <b>Sayt / Mini App orqali archangizga tilak osildi!</b>\n\n' +
          'Bezak: ' + ornament + '\nKimdan: <b>' + senderLabel + '</b>\n' +
          'Tilak: <i>"' + tree.escapeHtml(text) + '"</i>\n\n+5 ❄️ Qor uchquni qo\'shildi!',
          { parse_mode: 'HTML', reply_markup: replyMarkup }
        );
      } catch (e) {}
    }

    return res.json({ ok: true, ornamentCount: target.ornaments.length });
  });

  app.get('/api/quiz-questions', (req, res) => {
    const data = db.loadDB();
    res.json({ ok: true, questions: (data.questions || []).slice(0, 5) });
  });

  app.post('/api/quiz/create', requireAuth, (req, res) => {
    const user = db.getUser(req.authUser.id);
    const answers = (req.body && Array.isArray(req.body.answers)) ? req.body.answers : [];
    if (!user || answers.length < 5) {
      return res.status(400).json({ ok: false, error: '5 ta savolga javob tanlang' });
    }
    const formatted = [];
    for (let i = 0; i < 5; i++) {
      formatted.push({ qIndex: i, correctOption: parseInt(answers[i], 10) || 0 });
    }
    user.quiz = { questions: formatted, createdAt: Date.now() };
    user.quizPlayers = {};
    db.saveDB();
    return res.json({ ok: true });
  });

  app.get('/api/quiz/:userId', (req, res) => {
    const userId = String(req.params.userId || '').trim();
    if (!security.isNumericId(userId)) return res.status(400).json({ ok: false, error: 'Noto\'g\'ri ID' });
    const target = db.getUser(userId);
    if (!target || !target.quiz) return res.status(404).json({ ok: false, error: 'Viktorina topilmadi' });

    const allQs = db.loadDB().questions || [];
    const safeQuestions = target.quiz.questions.map((item) => {
      const q = allQs[item.qIndex] || allQs[0];
      return { question: q.question, options: q.options };
    });

    return res.json({ ok: true, ownerName: target.name, questions: safeQuestions });
  });

  app.post('/api/quiz/:userId/submit', strictLimiter, async (req, res) => {
    const userId = String(req.params.userId || '').trim();
    if (!security.isNumericId(userId)) return res.status(400).json({ ok: false, error: 'Noto\'g\'ri ID' });
    const target = db.getUser(userId);
    if (!target || !target.quiz) return res.status(404).json({ ok: false, error: 'Viktorina topilmadi' });

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = security.verifySessionToken(token);
    const ip = req.ip || 'guest';
    const playerKey = session ? ('tg_' + session.id) : ('ip_' + ip);

    target.quizPlayers = target.quizPlayers || {};
    const alreadyPlayed = Object.prototype.hasOwnProperty.call(target.quizPlayers, playerKey);

    const answers = (req.body && Array.isArray(req.body.answers)) ? req.body.answers : [];
    const playerName = session ? session.name : String((req.body && req.body.playerName) || 'Mehmon').trim().slice(0, 40);

    let score = 0;
    const total = target.quiz.questions.length;
    for (let i = 0; i < total; i++) {
      if (parseInt(answers[i], 10) === target.quiz.questions[i].correctOption) score++;
    }

    if (!alreadyPlayed) {
      target.quizPlayers[playerKey] = { name: playerName, score, total };
      if (score >= 3) target.ornaments.push('🌟');
      else if (score >= 1) target.ornaments.push('🎈');
      db.saveDB();

      if (bot) {
        try {
          await bot.telegram.sendMessage(
            target.id,
            '🧩 <b>' + tree.escapeHtml(playerName) + '</b> sayt/Mini Appda viktorinangizni yechdi: <b>' + score + '/' + total + '</b>! Archangizga bezak qo\'shildi! 🎄',
            { parse_mode: 'HTML' }
          );
        } catch (e) {}
      }
    }

    return res.json({ ok: true, score, total, alreadyPlayed });
  });

  app.post('/api/daily', requireAuth, (req, res) => {
    const user = db.getUser(req.authUser.id);
    if (!user) return res.status(404).json({ ok: false, error: 'Foydalanuvchi topilmadi' });

    const now = Date.now();
    const cooldown = 12 * 60 * 60 * 1000;
    if (now - (user.lastDailyAt || 0) < cooldown) {
      const leftMs = cooldown - (now - user.lastDailyAt);
      const hrs = Math.floor(leftMs / 3600000);
      const mins = Math.floor((leftMs % 3600000) / 60000);
      return res.json({ ok: false, error: 'Keyingi bonusga ' + hrs + ' soat ' + mins + ' daqiqa qoldi' });
    }

    const rewardSnow = Math.floor(5 + Math.random() * 16);
    const bonusOrnaments = ['🎁', '❄️', '🔔', '🍊', '🍬', '🕯️'];
    const gotOrn = bonusOrnaments[Math.floor(Math.random() * bonusOrnaments.length)];

    user.lastDailyAt = now;
    user.snowflakes = (user.snowflakes || 0) + rewardSnow;
    user.ornaments.push(gotOrn);
    db.saveDB();

    return res.json({ ok: true, rewardSnow, ornament: gotOrn, snowflakes: user.snowflakes, ornaments: user.ornaments });
  });

  app.post('/api/shop/style', requireAuth, (req, res) => {
    const user = db.getUser(req.authUser.id);
    const styleKey = String((req.body && req.body.style) || '');
    if (!user || !Object.prototype.hasOwnProperty.call(tree.TREE_STYLES, styleKey)) {
      return res.status(400).json({ ok: false, error: 'Noto\'g\'ri fason' });
    }
    if (user.treeStyle === styleKey) return res.json({ ok: false, error: 'Bu fason allaqachon faol' });

    const cost = styleKey === 'classic' ? 0 : 20;
    if ((user.snowflakes || 0) < cost) return res.json({ ok: false, error: cost + ' ❄️ kerak' });

    user.snowflakes -= cost;
    user.treeStyle = styleKey;
    db.saveDB();
    return res.json({ ok: true, snowflakes: user.snowflakes, treeStyle: user.treeStyle });
  });

  app.post('/api/shop/ornament', requireAuth, (req, res) => {
    const user = db.getUser(req.authUser.id);
    const icon = String((req.body && req.body.icon) || '');
    const item = tree.ORNAMENT_SHOP.find((o) => o.icon === icon && o.price > 0);
    if (!user || !item) return res.status(400).json({ ok: false, error: 'Bezak topilmadi' });
    if ((user.snowflakes || 0) < item.price) return res.json({ ok: false, error: item.price + ' ❄️ kerak' });

    user.snowflakes -= item.price;
    user.ornaments.push(item.icon);
    db.saveDB();
    return res.json({ ok: true, snowflakes: user.snowflakes, ornaments: user.ornaments });
  });

  app.post('/api/ai/predict', strictLimiter, requireAuth, async (req, res) => {
    const user = db.getUser(req.authUser.id);
    const name = user ? user.name : 'Do\'stimiz';
    const now = Date.now();
    const sixHours = 6 * 60 * 60 * 1000;
    if (user && user.lastPredictionText && (now - user.lastPredictionAt) < sixHours) {
      return res.json({ ok: true, text: user.lastPredictionText });
    }
    const text = await ai.generatePrediction(name);
    if (user) {
      user.lastPredictionAt = now;
      user.lastPredictionText = text;
      db.saveDB();
    }
    return res.json({ ok: true, text });
  });

  app.post('/api/ai/greeting', strictLimiter, async (req, res) => {
    const body = req.body || {};
    const allowedCats = ['dost', 'otaona', 'sevgi', 'rasmiy'];
    const category = allowedCats.includes(body.category) ? body.category : 'dost';
    const targetName = String(body.targetName || 'Aziz inson').trim().slice(0, 50);
    const text = await ai.generateGreeting(category, targetName);
    return res.json({ ok: true, text });
  });

  app.get('/api/leaderboard', (req, res) => {
    res.json({ ok: true, list: db.getTopTrees(10) });
  });

  // Telegram Webhook endpoint (Vercel uchun)
  if (bot) {
    app.use(bot.webhookCallback('/api/webhook'));
  }

  return app;
}

module.exports = {
  createWebApp
};
