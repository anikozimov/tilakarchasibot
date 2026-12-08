const { Telegraf, Markup } = require('telegraf');
const db = require('./db');
const tree = require('./treeRenderer');
const treeImage = require('./treeImage');
const ai = require('./aiService');
const admin = require('./admin');
const groupTree = require('./groupTree');

function createBot(BOT_TOKEN) {
  const bot = new Telegraf(BOT_TOKEN);
  let botUsername = '';
  const userStates = {};
  const WEBAPP_URL = (process.env.WEBAPP_URL || '').trim();

  const MAIN_MENU = Markup.keyboard([
    ['🎄 Mening Archam', '🎁 Bezaklar & Fason'],
    ['✨ AI Tabrik & Bashorat', '🎅 Qorboboga Xat'],
    ['🧩 Viktorina (Quiz)', '🎲 Kunlik Bonus'],
    ['🏆 Reyting', '🎟️ Promokod']
  ]).resize();

  // Bot username ni bir marta olish
  async function ensureBotUsername() {
    if (!botUsername) {
      const me = await bot.telegram.getMe();
      botUsername = me.username;
    }
    return botUsername;
  }

  // Vercel va DB tayyorligini har so'rovda tekshirish + Texnik rejim
  bot.use(async (ctx, next) => {
    await db.ensureReady();
    await ensureBotUsername();
    const data = db.loadDB();
    if (data.settings.maintenance && !admin.isAdmin(ctx)) {
      if (ctx.chat && ctx.chat.type === 'private') {
        return ctx.reply('🛠️ Botda texnik ishlar ketmoqda. Birozdan so\'ng urinib ko\'ring.');
      }
      return;
    }
    return next();
  });

  function getOwnerTreeButtons(userId) {
    const shareUrl = 'https://t.me/' + botUsername + '?start=tree_' + userId;
    const shareText = encodeURIComponent('🎄 Mening Tilak Archamni bezang va menga Yangi yil tilagi yozing! ✨');
    const forwardUrl = 'https://t.me/share/url?url=' + encodeURIComponent(shareUrl) + '&text=' + shareText;
    const vipPrice = db.loadDB().settings.vipStarsPrice || 50;

    const rows = [];
    if (WEBAPP_URL.startsWith('https://')) {
      rows.push([Markup.button.webApp('📱 Mini Appni ochish (Interaktiv Archa)', WEBAPP_URL)]);
    }
    rows.push([Markup.button.url('📤 Do\'stlarga yuborish', forwardUrl)]);
    rows.push([
      Markup.button.callback('💌 Tilaklarni o\'qish', 'my_wishes_0'),
      Markup.button.callback('🎨 Fasonni o\'zgartirish', 'shop_styles')
    ]);
    rows.push([
      Markup.button.callback('📸 Stories Rasm (9:16)', 'get_story_png'),
      Markup.button.callback('⭐ VIP To\'plam (' + vipPrice + ' ⭐)', 'buy_vip_stars')
    ]);
    rows.push([Markup.button.callback('🧩 Viktorina yaratish / natijalar', 'my_quiz_menu')]);
    return Markup.inlineKeyboard(rows);
  }

  function getFriendTreeButtons(targetId, hasQuiz) {
    const rows = [];
    if (WEBAPP_URL.startsWith('https://')) {
      const sep = WEBAPP_URL.includes('?') ? '&' : '?';
      rows.push([Markup.button.webApp('📱 Mini Appda bezash', WEBAPP_URL + sep + 'startapp=tree_' + targetId)]);
    }
    rows.push([Markup.button.callback('💌 Tilak yozish va bezak osish', 'wish_start_' + targetId)]);
    if (hasQuiz) {
      rows.push([Markup.button.callback('🧩 Viktorinani yechish (+bezak)', 'play_quiz_' + targetId)]);
    }
    rows.push([Markup.button.callback('🎄 O\'z archamni yasash', 'go_my_tree')]);
    return Markup.inlineKeyboard(rows);
  }

  async function checkSubscription(ctx) {
    const data = db.loadDB();
    const channel = data.settings.requiredChannel;
    if (!channel || !ctx.from) return true;
    if (admin.isAdmin(ctx)) return true;

    try {
      const member = await ctx.telegram.getChatMember(channel, ctx.from.id);
      if (member && ['creator', 'administrator', 'member'].includes(member.status)) {
        return true;
      }
    } catch (e) {
      return true;
    }

    const chClean = channel.replace('@', '');
    await ctx.reply(
      '❄️ Botdan to\'liq foydalanish uchun quyidagi kanalimizga obuna bo\'ling:',
      Markup.inlineKeyboard([
        [Markup.button.url('📺 Kanalga obuna bo\'lish', 'https://t.me/' + chClean)],
        [Markup.button.callback('✅ Obuna bo\'ldim', 'check_sub')]
      ])
    );
    return false;
  }

  function sendMyTree(ctx) {
    const user = db.getOrCreateUser(ctx.from);
    const shareUrl = 'https://t.me/' + botUsername + '?start=tree_' + user.id;
    const pngBuf = treeImage.generateTreePNG(user);
    const levelInfo = tree.getTreeLevel((user.ornaments || []).length);
    const styleKey = user.treeStyle && tree.TREE_STYLES[user.treeStyle] ? user.treeStyle : 'classic';
    const style = tree.TREE_STYLES[styleKey];
    const vipBadge = user.isVip ? '👑 VIP · ' : '';

    const caption =
      '🎄 <b>Sizning Tilak Archangiz</b>\n' +
      '🏅 ' + vipBadge + 'Daraja: <b>' + levelInfo.level + '-bosqich (' + levelInfo.title + ')</b>\n' +
      '🎨 Fason: <b>' + style.name + '</b> | ❄️ <b>' + (user.snowflakes || 0) + '</b>\n' +
      '✨ Bezaklar: <b>' + (user.ornaments || []).length + '</b> | 💌 Tilaklar: <b>' + (user.wishes || []).length + '</b>\n' +
      tree.getNewYearCountdown() + '\n\n' +
      '🔗 Archangiz havolasi:\n<code>' + shareUrl + '</code>';

    return ctx.replyWithPhoto(
      { source: pngBuf },
      { caption, parse_mode: 'HTML', ...getOwnerTreeButtons(user.id) }
    );
  }

  bot.command('cancel', (ctx) => {
    delete userStates[String(ctx.from.id)];
    return ctx.reply('❌ Amal bekor qilindi.', MAIN_MENU);
  });

  bot.command('promo', (ctx) => {
    const parts = (ctx.message.text || '').split(' ');
    const code = (parts[1] || '').trim().toUpperCase();
    if (!code) {
      userStates[String(ctx.from.id)] = { step: 'enter_promo' };
      return ctx.reply('🎟️ Promokodni yuboring:');
    }
    return redeemPromo(ctx, code);
  });

  function redeemPromo(ctx, code) {
    const user = db.getOrCreateUser(ctx.from);
    const data = db.loadDB();
    const promo = Object.prototype.hasOwnProperty.call(data.promos, code) ? data.promos[code] : null;
    if (!promo || promo.usesLeft <= 0) {
      return ctx.reply('❌ Bunday promokod topilmadi yoki muddati tugagan.');
    }
    if (user.usedPromos.includes(code)) {
      return ctx.reply('⚠️ Siz bu promokoddan allaqachon foydalangansiz.');
    }
    user.usedPromos.push(code);
    user.snowflakes = (user.snowflakes || 0) + promo.reward;
    promo.usesLeft -= 1;
    db.saveDB();
    return ctx.reply('🎉 Promokod faollashtirildi: +' + promo.reward + ' ❄️ Qor uchquni!');
  }

  bot.start(async (ctx) => {
    if (ctx.chat && ctx.chat.type !== 'private') return;
    delete userStates[String(ctx.from.id)];

    const existed = Boolean(db.getUser(ctx.from.id));
    const user = db.getOrCreateUser(ctx.from);
    const payload = (ctx.startPayload || '').trim();

    if (!existed && payload.startsWith('tree_')) {
      const refId = payload.slice(5);
      const refUser = db.getUser(refId);
      if (refUser && refUser.id !== user.id) {
        refUser.snowflakes = (refUser.snowflakes || 0) + 15;
        refUser.referrals = (refUser.referrals || 0) + 1;
        db.saveDB();
        try {
          await bot.telegram.sendMessage(
            refUser.id,
            '🎉 Do\'stingiz <b>' + tree.escapeHtml(user.name) + '</b> sizning havolangiz orqali o\'z archasini yasadi! Sizga <b>+15 ❄️</b> berildi!',
            { parse_mode: 'HTML' }
          );
        } catch (e) {}
      }
    }

    if (!(await checkSubscription(ctx))) return;

    if (payload.startsWith('tree_')) {
      const targetId = payload.slice(5);
      if (targetId === user.id) return sendMyTree(ctx);
      const targetUser = db.getUser(targetId);
      if (!targetUser) {
        return ctx.reply('😔 Bunday archa topilmadi. O\'z archangizni yasashingiz mumkin!', MAIN_MENU);
      }

      const pngBuf = treeImage.generateTreePNG(targetUser);
      const levelInfo = tree.getTreeLevel((targetUser.ornaments || []).length);
      const caption =
        '🎄 <b>' + tree.escapeHtml(targetUser.name) + 'ning Tilak Archasi</b>\n' +
        '🏅 ' + levelInfo.level + '-bosqich (' + levelInfo.title + ')\n' +
        '✨ Bezaklar: <b>' + (targetUser.ornaments || []).length + '</b> | 💌 Tilaklar: <b>' + (targetUser.wishes || []).length + '</b>\n' +
        tree.getNewYearCountdown() + '\n\n' +
        '👇 Do\'stingiz archasiga bezak osing yoki viktorinani yeching:';

      return ctx.replyWithPhoto(
        { source: pngBuf },
        { caption, parse_mode: 'HTML', ...getFriendTreeButtons(targetUser.id, Boolean(targetUser.quiz)) }
      );
    }

    const welcomeText =
      '🎄 <b>Assalomu alaykum, ' + tree.escapeHtml(user.name) + '!</b>\n\n' +
      '<b>Tilak Archasi Bot</b>ga xush kelibsiz! Bu yerda:\n' +
      '• 🎄 Virtual Yangi yil archangizni yasaysiz\n' +
      '• 💌 Do\'stlaringiz tilak va bezaklar osadi\n' +
      '• 🧩 "Meni qanchalik bilasan?" viktorinasini tuzasiz\n' +
      '• ✨ AI tabriklar va 2027 bashoratini olasiz\n' +
      '• 🎅 Qorboboga xat yozasiz!\n\n' +
      'Boshlash uchun tugmalardan foydalaning 👇';

    await ctx.reply(welcomeText, { parse_mode: 'HTML', ...MAIN_MENU });
    return sendMyTree(ctx);
  });

  bot.action('check_sub', async (ctx) => {
    const ok = await checkSubscription(ctx);
    if (ok) {
      await ctx.answerCbQuery('Rahmat!');
      return sendMyTree(ctx);
    }
    return ctx.answerCbQuery('Hali obuna bo\'lmadingiz!');
  });

  bot.hears('🎄 Mening Archam', async (ctx) => {
    delete userStates[String(ctx.from.id)];
    if (!(await checkSubscription(ctx))) return;
    return sendMyTree(ctx);
  });

  bot.action('go_my_tree', (ctx) => {
    ctx.answerCbQuery();
    return sendMyTree(ctx);
  });

  bot.action(/^my_wishes_(\d+)$/, (ctx) => {
    const page = parseInt(ctx.match[1], 10) || 0;
    const user = db.getOrCreateUser(ctx.from);
    const wishes = user.wishes || [];
    if (!wishes.length) {
      return ctx.answerCbQuery('Hozircha tilaklar yo\'q. Havolangizni do\'stlarga yuboring!', { show_alert: true });
    }

    const perPage = 5;
    const start = page * perPage;
    const slice = wishes.slice(start, start + perPage);
    const totalPages = Math.ceil(wishes.length / perPage);
    const revPrice = db.loadDB().settings.revealStarsPrice || 25;

    const lines = ['💌 <b>Archangizdagi tilaklar (' + (page + 1) + '/' + totalPages + '):</b>\n'];
    const revealBtns = [];
    slice.forEach((w, idx) => {
      const sender = w.isAnon ? '🎭 Anonim do\'st' : '👤 ' + tree.escapeHtml(w.fromName);
      lines.push((start + idx + 1) + '. ' + (w.ornament || '🎁') + ' <b>' + sender + '</b>:\n    <i>"' + tree.escapeHtml(w.text) + '"</i>');
      if (w.isAnon && /^\d+$/.test(String(w.fromId || ''))) {
        revealBtns.push([Markup.button.callback('🕵️ ' + (start + idx + 1) + '-tilak egasini ko\'rish (' + revPrice + ' ⭐)', 'reveal_anon_' + w.id)]);
      }
    });

    const nav = [];
    if (page > 0) nav.push(Markup.button.callback('⬅️ Oldingi', 'my_wishes_' + (page - 1)));
    if (start + perPage < wishes.length) nav.push(Markup.button.callback('Keyingi ➡️', 'my_wishes_' + (page + 1)));

    const kb = revealBtns.slice(0, 3);
    if (nav.length) kb.push(nav);
    kb.push([Markup.button.callback('🔙 Archaga qaytish', 'go_my_tree')]);

    ctx.answerCbQuery();
    return ctx.reply(lines.join('\n\n'), {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard(kb)
    });
  });

  bot.action(/^wish_start_(\d+)$/, (ctx) => {
    const targetId = ctx.match[1];
    const targetUser = db.getUser(targetId);
    if (!targetUser) return ctx.answerCbQuery('Archa topilmadi', { show_alert: true });

    ctx.answerCbQuery();
    return ctx.reply(
      '🎄 <b>' + tree.escapeHtml(targetUser.name) + '</b>ning archasiga qaysi bezakni osasiz?',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [
            Markup.button.callback('🎁 Sovg\'a', 'wish_orn_' + targetId + '_🎁'),
            Markup.button.callback('❤️ Mehr', 'wish_orn_' + targetId + '_❤️'),
            Markup.button.callback('🔔 Qo\'ng\'iroq', 'wish_orn_' + targetId + '_🔔')
          ],
          [
            Markup.button.callback('🍊 Mandarin', 'wish_orn_' + targetId + '_🍊'),
            Markup.button.callback('🌟 Yulduz', 'wish_orn_' + targetId + '_🌟'),
            Markup.button.callback('🧸 Ayiqcha', 'wish_orn_' + targetId + '_🧸')
          ]
        ])
      }
    );
  });

  bot.action(/^wish_orn_(\d+)_(.+)$/, (ctx) => {
    const targetId = ctx.match[1];
    const ornament = ctx.match[2];
    ctx.answerCbQuery();
    return ctx.editMessageText(
      'Bezak tanlandi: ' + ornament + '\n\nTilak qanday ko\'rinsin?',
      Markup.inlineKeyboard([
        [Markup.button.callback('👤 Ismim bilan', 'wish_mode_' + targetId + '_' + ornament + '_named')],
        [Markup.button.callback('🎭 Anonim (yashirin)', 'wish_mode_' + targetId + '_' + ornament + '_anon')]
      ])
    );
  });

  bot.action(/^wish_mode_(\d+)_(.+)_(named|anon)$/, (ctx) => {
    userStates[String(ctx.from.id)] = {
      step: 'writing_wish',
      targetId: ctx.match[1],
      ornament: ctx.match[2],
      isAnon: ctx.match[3] === 'anon'
    };
    ctx.answerCbQuery();
    return ctx.reply('✍️ Endi Yangi yil tilagingizni yozib yuboring (bekor qilish: /cancel):');
  });

  bot.action(/^reply_wish_(\d+)$/, (ctx) => {
    userStates[String(ctx.from.id)] = { step: 'replying_wish', toId: ctx.match[1] };
    ctx.answerCbQuery();
    return ctx.reply('💬 Do\'stingizga javob xatingizni yozing (bekor qilish: /cancel):');
  });

  bot.hears('🎁 Bezaklar & Fason', async (ctx) => {
    if (!(await checkSubscription(ctx))) return;
    const user = db.getOrCreateUser(ctx.from);
    return ctx.reply(
      '🛍️ <b>Archa Do\'koni</b>\n\nHisobingiz: <b>' + (user.snowflakes || 0) + ' ❄️</b>',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🎨 Archa Fasonlari', 'shop_styles')],
          [Markup.button.callback('✨ Bezak sotib olish', 'shop_ornaments')]
        ])
      }
    );
  });

  bot.action('shop_styles', (ctx) => {
    const user = db.getOrCreateUser(ctx.from);
    ctx.answerCbQuery();
    const rows = Object.keys(tree.TREE_STYLES).map((key) => {
      const s = tree.TREE_STYLES[key];
      const active = user.treeStyle === key ? ' ✅' : '';
      const priceLabel = key === 'classic' ? 'Bepul' : '20 ❄️';
      return [Markup.button.callback(s.leaf + ' ' + s.name + ' (' + priceLabel + ')' + active, 'buy_style_' + key)];
    });
    return ctx.reply('🎨 Fason tanlang (Hisob: ' + (user.snowflakes || 0) + ' ❄️):', Markup.inlineKeyboard(rows));
  });

  bot.action(/^buy_style_(.+)$/, (ctx) => {
    const styleKey = ctx.match[1];
    const user = db.getOrCreateUser(ctx.from);
    if (!tree.TREE_STYLES[styleKey]) return ctx.answerCbQuery('Topilmadi');
    const cost = styleKey === 'classic' ? 0 : 20;
    if (user.treeStyle === styleKey) return ctx.answerCbQuery('Allaqachon tanlangan!', { show_alert: true });
    if ((user.snowflakes || 0) < cost) return ctx.answerCbQuery(cost + ' ❄️ kerak!', { show_alert: true });

    user.snowflakes -= cost;
    user.treeStyle = styleKey;
    db.saveDB();
    ctx.answerCbQuery('Fason o\'zgartirildi!');
    return sendMyTree(ctx);
  });

  bot.action('shop_ornaments', (ctx) => {
    const user = db.getOrCreateUser(ctx.from);
    ctx.answerCbQuery();
    const rows = tree.ORNAMENT_SHOP.filter((o) => o.price > 0).map((o) => [
      Markup.button.callback(o.icon + ' ' + o.name + ' — ' + o.price + ' ❄️', 'buy_orn_' + o.icon + '_' + o.price)
    ]);
    return ctx.reply('✨ Maxsus bezaklar (Hisob: ' + (user.snowflakes || 0) + ' ❄️):', Markup.inlineKeyboard(rows));
  });

  bot.action(/^buy_orn_(.+)_(\d+)$/, (ctx) => {
    const icon = ctx.match[1];
    const price = parseInt(ctx.match[2], 10);
    const user = db.getOrCreateUser(ctx.from);
    if ((user.snowflakes || 0) < price) return ctx.answerCbQuery('Uchqun yetarli emas!', { show_alert: true });
    user.snowflakes -= price;
    user.ornaments.push(icon);
    db.saveDB();
    ctx.answerCbQuery(icon + ' osildi!');
    return sendMyTree(ctx);
  });

  bot.hears('✨ AI Tabrik & Bashorat', async (ctx) => {
    if (!(await checkSubscription(ctx))) return;
    return ctx.reply(
      '✨ <b>AI Yangi Yil Studiyasi</b>\n\nNima yaratmoqchisiz?',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🔮 2027-yil Bashoratim', 'ai_predict')],
          [
            Markup.button.callback('🤝 Do\'stga tabrik', 'ai_greet_dost'),
            Markup.button.callback('👨‍👩‍👧 Ota-onaga tabrik', 'ai_greet_otaona')
          ],
          [
            Markup.button.callback('❤️ Sevgan insonga', 'ai_greet_sevgi'),
            Markup.button.callback('💼 Rasmiy tabrik', 'ai_greet_rasmiy')
          ]
        ])
      }
    );
  });

  bot.action('ai_predict', async (ctx) => {
    const user = db.getOrCreateUser(ctx.from);
    const now = Date.now();
    if (user.lastPredictionText && (now - user.lastPredictionAt) < 6 * 3600000) {
      ctx.answerCbQuery();
      return ctx.reply('🔮 <b>Sizning 2027-yil bashoratingiz:</b>\n\n' + user.lastPredictionText, { parse_mode: 'HTML' });
    }
    await ctx.answerCbQuery('Yulduzlar o\'qilmoqda...');
    const prediction = await ai.generatePrediction(user.name);
    user.lastPredictionAt = now;
    user.lastPredictionText = prediction;
    db.saveDB();
    return ctx.reply('🔮 <b>Sizning 2027-yil bashoratingiz:</b>\n\n' + prediction, { parse_mode: 'HTML' });
  });

  bot.action(/^ai_greet_(dost|otaona|sevgi|rasmiy)$/, (ctx) => {
    userStates[String(ctx.from.id)] = { step: 'ai_greet_name', category: ctx.match[1] };
    ctx.answerCbQuery();
    return ctx.reply('✍️ Tabriklamoqchi bo\'lgan insoningizning ismini yozing:');
  });

  bot.hears('🎅 Qorboboga Xat', async (ctx) => {
    if (!(await checkSubscription(ctx))) return;
    userStates[String(ctx.from.id)] = { step: 'santa_letter' };
    return ctx.reply('🎅 2027-yildagi eng katta orzuingizni Qorboboga yozing (bekor qilish: /cancel):');
  });

  bot.hears('🎲 Kunlik Bonus', async (ctx) => {
    if (!(await checkSubscription(ctx))) return;
    const user = db.getOrCreateUser(ctx.from);
    const now = Date.now();
    const cooldown = 12 * 3600000;
    if (now - (user.lastDailyAt || 0) < cooldown) {
      const left = cooldown - (now - user.lastDailyAt);
      return ctx.reply('⏳ Keyingi bonusga ' + Math.floor(left / 3600000) + ' soat ' + Math.floor((left % 3600000) / 60000) + ' daqiqa qoldi.');
    }
    const rewardSnow = Math.floor(5 + Math.random() * 16);
    const bonusOrnaments = ['🎁', '❄️', '🔔', '🍊', '🍬', '🕯️'];
    const gotOrn = bonusOrnaments[Math.floor(Math.random() * bonusOrnaments.length)];
    user.lastDailyAt = now;
    user.snowflakes = (user.snowflakes || 0) + rewardSnow;
    user.ornaments.push(gotOrn);
    db.saveDB();
    return ctx.reply('🎲 <b>Qorbobo Qopi:</b> +' + rewardSnow + ' ❄️ va ' + gotOrn + ' olindi!', { parse_mode: 'HTML' });
  });

  bot.hears('🏆 Reyting', async (ctx) => {
    if (!(await checkSubscription(ctx))) return;
    const top = db.getTopTrees(10);
    if (!top.length) return ctx.reply('Reyting bo\'sh.');
    const medals = ['🥇', '🥈', '🥉'];
    const lines = ['🏆 <b>TOP 10 Tilak Archalari:</b>\n'];
    top.forEach((item, idx) => {
      const vip = item.isVip ? '👑 ' : '';
      lines.push((medals[idx] || (idx + 1) + '.') + ' ' + vip + '<b>' + tree.escapeHtml(item.name) + '</b> — ' + item.ornamentCount + ' ✨ / ' + item.wishCount + ' 💌');
    });
    return ctx.reply(lines.join('\n'), { parse_mode: 'HTML' });
  });

  bot.hears('🎟️ Promokod', (ctx) => {
    userStates[String(ctx.from.id)] = { step: 'enter_promo' };
    return ctx.reply('🎟️ Promokodni kiriting (bekor qilish: /cancel):');
  });

  bot.hears('🧩 Viktorina (Quiz)', async (ctx) => {
    if (!(await checkSubscription(ctx))) return;
    return sendQuizMenu(ctx);
  });

  bot.action('my_quiz_menu', (ctx) => {
    ctx.answerCbQuery();
    return sendQuizMenu(ctx);
  });

  function sendQuizMenu(ctx) {
    const user = db.getOrCreateUser(ctx.from);
    if (!user.quiz) {
      return ctx.reply(
        '🧩 <b>"Meni qanchalik bilasan?" Viktorinasi</b>\n\nO\'zingiz haqingizda 5 ta savolga javob bering:',
        { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('✨ Viktorina tuzish', 'create_quiz_start')]]) }
      );
    }
    const players = user.quizPlayers || {};
    const list = Object.keys(players).map((pid) => players[pid]).sort((a, b) => b.score - a.score);
    const statsText = list.length
      ? list.slice(0, 10).map((p, i) => (i + 1) + '. ' + tree.escapeHtml(p.name) + ' — ' + p.score + '/' + p.total).join('\n')
      : 'Hali hech kim yechmadi.';

    return ctx.reply(
      '🧩 <b>Viktorinangiz tayyor!</b>\n\n👥 Natijalar:\n' + statsText,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🔄 Qaytadan tuzish', 'create_quiz_start')],
          [Markup.button.callback('🔙 Archamga qaytish', 'go_my_tree')]
        ])
      }
    );
  }

  bot.action('create_quiz_start', (ctx) => {
    userStates[String(ctx.from.id)] = { step: 'creating_quiz', index: 0, answers: [] };
    ctx.answerCbQuery();
    return askQuizSetupQuestion(ctx, 0);
  });

  function askQuizSetupQuestion(ctx, qIndex) {
    const allQs = db.loadDB().questions || [];
    const q = allQs[qIndex];
    if (!q) return;
    const buttons = q.options.map((opt, idx) => [Markup.button.callback(opt, 'qsetup_' + qIndex + '_' + idx)]);
    return ctx.reply('📝 <b>Savol ' + (qIndex + 1) + '/5:</b>\n' + tree.escapeHtml(q.question), {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard(buttons)
    });
  }

  bot.action(/^qsetup_(\d+)_(\d+)$/, (ctx) => {
    const qIndex = parseInt(ctx.match[1], 10);
    const optIndex = parseInt(ctx.match[2], 10);
    const userId = String(ctx.from.id);
    const state = userStates[userId];
    if (!state || state.step !== 'creating_quiz' || state.index !== qIndex) return ctx.answerCbQuery('Eski savol');

    state.answers.push({ qIndex, correctOption: optIndex });
    state.index += 1;
    ctx.answerCbQuery('Saqlandi!');

    if (state.index < 5) return askQuizSetupQuestion(ctx, state.index);

    const user = db.getOrCreateUser(ctx.from);
    user.quiz = { questions: state.answers, createdAt: Date.now() };
    user.quizPlayers = {};
    db.saveDB();
    delete userStates[userId];
    return ctx.reply('🎉 <b>Viktorina tayyor!</b> Havolangizni ulashing:', {
      parse_mode: 'HTML',
      ...getOwnerTreeButtons(user.id)
    });
  });

  bot.action(/^play_quiz_(\d+)$/, (ctx) => {
    const targetId = ctx.match[1];
    const target = db.getUser(targetId);
    if (!target || !target.quiz) return ctx.answerCbQuery('Viktorina topilmadi', { show_alert: true });
    userStates[String(ctx.from.id)] = { step: 'playing_quiz', targetId, index: 0, score: 0 };
    ctx.answerCbQuery();
    return askFriendQuizQuestion(ctx, target, 0);
  });

  function askFriendQuizQuestion(ctx, target, stepIdx) {
    const allQs = db.loadDB().questions || [];
    const item = target.quiz.questions[stepIdx];
    const q = allQs[item.qIndex] || allQs[0];
    const buttons = q.options.map((opt, idx) => [Markup.button.callback(opt, 'qplay_' + target.id + '_' + stepIdx + '_' + idx)]);
    return ctx.reply('🧩 <b>' + tree.escapeHtml(target.name) + ' haqida (' + (stepIdx + 1) + '/5):</b>\n' + tree.escapeHtml(q.question), {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard(buttons)
    });
  }

  bot.action(/^qplay_(\d+)_(\d+)_(\d+)$/, async (ctx) => {
    const targetId = ctx.match[1];
    const stepIdx = parseInt(ctx.match[2], 10);
    const chosenOpt = parseInt(ctx.match[3], 10);
    const playerId = String(ctx.from.id);
    const state = userStates[playerId];
    if (!state || state.step !== 'playing_quiz' || state.targetId !== targetId || state.index !== stepIdx) {
      return ctx.answerCbQuery('Eski savol');
    }
    const target = db.getUser(targetId);
    if (!target || !target.quiz) return ctx.answerCbQuery('Topilmadi');

    if (target.quiz.questions[stepIdx].correctOption === chosenOpt) {
      state.score += 1;
      await ctx.answerCbQuery('✅ To\'g\'ri!');
    } else {
      await ctx.answerCbQuery('❌ Noto\'g\'ri!');
    }

    state.index += 1;
    if (state.index < target.quiz.questions.length) return askFriendQuizQuestion(ctx, target, state.index);

    const finalScore = state.score;
    const total = target.quiz.questions.length;
    delete userStates[playerId];
    const player = db.getOrCreateUser(ctx.from);
    target.quizPlayers = target.quizPlayers || {};
    if (!target.quizPlayers[player.id]) {
      target.quizPlayers[player.id] = { name: player.name, score: finalScore, total };
      if (finalScore >= 3) target.ornaments.push('🌟');
      else if (finalScore >= 1) target.ornaments.push('🎈');
      db.saveDB();
      try {
        await bot.telegram.sendMessage(
          target.id,
          '🧩 <b>' + tree.escapeHtml(player.name) + '</b> viktorinangizni yechdi: <b>' + finalScore + '/' + total + '</b>! 🎄',
          { parse_mode: 'HTML' }
        );
      } catch (e) {}
    }

    return ctx.reply('🏁 <b>Natija: ' + finalScore + ' / ' + total + '</b>', {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([[Markup.button.callback('🎄 O\'z archamni yasash', 'go_my_tree')]])
    });
  });

  bot.action('get_story_png', (ctx) => {
    const user = db.getOrCreateUser(ctx.from);
    ctx.answerCbQuery('Stories rasmi tayyorlanmoqda...');
    const storyBuf = treeImage.generateStoryPNG(user, botUsername);
    return ctx.replyWithPhoto(
      { source: storyBuf },
      {
        caption: '📸 <b>Stories (9:16)</b> uchun tayyor rasm!\n🔗 <code>https://t.me/' + botUsername + '?start=tree_' + user.id + '</code>',
        parse_mode: 'HTML'
      }
    );
  });

  bot.action('buy_vip_stars', (ctx) => {
    const vipPrice = db.loadDB().settings.vipStarsPrice || 50;
    ctx.answerCbQuery();
    return ctx.replyWithInvoice({
      title: '⭐ VIP Archa To\'plami',
      description: '👑 VIP maqomi, +200 ❄️ Qor uchquni va maxsus bezaklar!',
      payload: 'vip_pack_' + ctx.from.id,
      provider_token: '',
      currency: 'XTR',
      prices: [{ label: 'VIP To\'plam', amount: vipPrice }]
    });
  });

  bot.action(/^reveal_anon_(.+)$/, (ctx) => {
    const revPrice = db.loadDB().settings.revealStarsPrice || 25;
    ctx.answerCbQuery();
    return ctx.replyWithInvoice({
      title: '🕵️ Anonim Tilak Egasini Ko\'rish',
      description: 'Ushbu anonim tilakni kim yozganini bilib oling.',
      payload: 'reveal_' + ctx.from.id + '_' + ctx.match[1],
      provider_token: '',
      currency: 'XTR',
      prices: [{ label: 'Maxfiy ko\'zoynak', amount: revPrice }]
    });
  });

  bot.on('pre_checkout_query', (ctx) => ctx.answerPreCheckoutQuery(true));

  bot.on('successful_payment', (ctx) => {
    const payload = (ctx.message.successful_payment && ctx.message.successful_payment.invoice_payload) || '';
    const user = db.getOrCreateUser(ctx.from);
    if (payload.startsWith('vip_pack_')) {
      user.isVip = true;
      user.snowflakes = (user.snowflakes || 0) + 200;
      user.ornaments.push('👑');
      db.saveDB();
      return ctx.reply('🎉 <b>VIP To\'plam faollashtirildi!</b> +200 ❄️ va 👑 qo\'shildi!', { parse_mode: 'HTML' });
    }
    if (payload.startsWith('reveal_')) {
      const wishId = payload.split('_')[2];
      const wish = (user.wishes || []).find((w) => String(w.id) === String(wishId));
      if (wish) {
        return ctx.reply('🕵️ <b>Sir ochildi!</b> Ushbu tilakni <b>' + tree.escapeHtml(wish.fromName) + '</b> yozgan!', { parse_mode: 'HTML' });
      }
    }
  });

  bot.on('inline_query', (ctx) => {
    const user = db.getOrCreateUser(ctx.from);
    const query = (ctx.inlineQuery.query || '').trim();
    const shareUrl = 'https://t.me/' + botUsername + '?start=tree_' + user.id;

    const results = [{
      type: 'article',
      id: 'share_tree_' + user.id,
      title: '🎄 Mening Tilak Archamni ulashish',
      description: 'Do\'stlaringiz tilak va bezak osishi uchun yuboring',
      input_message_content: {
        message_text: tree.formatTreeCard(user, false) + '\n\n👇 Archamga tilak yozing:\n' + shareUrl,
        parse_mode: 'HTML'
      }
    }];

    if (query) {
      results.push({
        type: 'article',
        id: 'quick_wish_' + Date.now(),
        title: '✨ "' + query + '" ga Yangi yil tabrigi',
        description: 'Tayyor Yangi yil tabrigini yuborish',
        input_message_content: {
          message_text: '🎄 <b>' + tree.escapeHtml(query) + '</b>, kirib kelayotgan Yangi 2027-yil muborak bo\'lsin! ✨🎁',
          parse_mode: 'HTML'
        }
      });
    }
    return ctx.answerInlineQuery(results, { cache_time: 5 });
  });

  groupTree.registerGroupHandlers(bot);
  admin.registerAdminHandlers(bot, userStates);

  bot.on('text', async (ctx, next) => {
    const userId = String(ctx.from.id);
    const state = userStates[userId];
    const text = (ctx.message.text || '').trim();
    if (!state) return next();

    if (state.step.startsWith('admin_')) {
      if (admin.isAdmin(ctx)) return admin.handleAdminState(ctx, state, bot, userStates);
      delete userStates[userId];
      return;
    }

    if (state.step === 'enter_promo') {
      delete userStates[userId];
      return redeemPromo(ctx, text.toUpperCase());
    }

    if (state.step === 'replying_wish') {
      const toId = state.toId;
      const sender = db.getOrCreateUser(ctx.from);
      delete userStates[userId];
      try {
        await bot.telegram.sendMessage(
          toId,
          '💌 <b>' + tree.escapeHtml(sender.name) + '</b> tilagingizga javob yozdi:\n\n<i>"' + tree.escapeHtml(text.slice(0, 400)) + '"</i>',
          { parse_mode: 'HTML' }
        );
        return ctx.reply('✅ Javobingiz yetkazildi!', MAIN_MENU);
      } catch (e) {
        return ctx.reply('❌ Javob yuborilmadi.', MAIN_MENU);
      }
    }

    if (state.step === 'writing_wish') {
      const sender = db.getOrCreateUser(ctx.from);
      const wishObj = {
        id: String(Date.now()),
        fromId: sender.id,
        fromName: sender.name,
        isAnon: state.isAnon,
        ornament: state.ornament,
        text: text.slice(0, 400),
        createdAt: Date.now()
      };
      const target = db.addWishToTree(state.targetId, wishObj);
      delete userStates[userId];
      if (!target) return ctx.reply('❌ Archa topilmadi.', MAIN_MENU);

      const senderLabel = state.isAnon ? '🎭 Anonim do\'stingiz' : '👤 ' + tree.escapeHtml(sender.name);
      try {
        await bot.telegram.sendMessage(
          target.id,
          '🔔 <b>Archangizga yangi tilak osildi!</b>\n\nBezak: ' + state.ornament + '\nKimdan: <b>' + senderLabel + '</b>\nTilak: <i>"' + tree.escapeHtml(wishObj.text) + '"</i>\n\n+5 ❄️ qo\'shildi!',
          {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([[Markup.button.callback('💬 Javob yozish', 'reply_wish_' + sender.id)]])
          }
        );
      } catch (e) {}
      return ctx.reply('✅ Tilagingiz ' + state.ornament + ' bezagi bilan osildi!', MAIN_MENU);
    }

    if (state.step === 'ai_greet_name') {
      const cat = state.category;
      delete userStates[userId];
      await ctx.reply('✨ Tabrik tayyorlanmoqda...');
      const greeting = await ai.generateGreeting(cat, text.slice(0, 50));
      return ctx.reply(greeting, MAIN_MENU);
    }

    if (state.step === 'santa_letter') {
      const user = db.getOrCreateUser(ctx.from);
      delete userStates[userId];
      await ctx.reply('🎅 Qorbobo xatingizni o\'qimoqda...');
      const replyText = await ai.generateSantaReply(user.name, text.slice(0, 400));
      return ctx.reply(replyText, MAIN_MENU);
    }
  });

  bot.catch((err) => console.error('Bot xatosi:', err));

  return { bot, getBotUsername: () => botUsername, ensureBotUsername };
}

module.exports = { createBot };
