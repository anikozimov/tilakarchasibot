const { Markup } = require('telegraf');
const db = require('./db');
const tree = require('./treeRenderer');

function isAdmin(ctx) {
  const adminId = String(process.env.ADMIN_ID || '').trim();
  if (!adminId || !ctx.from) return false;
  return String(ctx.from.id) === adminId;
}

function getAdminKeyboard() {
  const data = db.loadDB();
  const ch = data.settings.requiredChannel || 'Yo\'q';
  const maint = data.settings.maintenance ? '🔴 YOQIQ' : '🟢 O\'CHIQ';
  const vipP = data.settings.vipStarsPrice || 50;
  const revP = data.settings.revealStarsPrice || 25;

  return Markup.inlineKeyboard([
    [
      Markup.button.callback('📊 Statistika', 'adm_stats'),
      Markup.button.callback('👥 Oxirgi userlar', 'adm_users')
    ],
    [Markup.button.callback('📢 Xabar tarqatish (Broadcast)', 'adm_broadcast')],
    [Markup.button.callback('📺 Majburiy obuna: ' + ch, 'adm_channel')],
    [
      Markup.button.callback('➕ Savol qo\'shish', 'adm_add_q'),
      Markup.button.callback('🧩 Savollar ro\'yxati', 'adm_list_q')
    ],
    [
      Markup.button.callback('⭐ VIP: ' + vipP + ' ⭐', 'adm_set_vip_price'),
      Markup.button.callback('🕵️ Sir: ' + revP + ' ⭐', 'adm_set_rev_price')
    ],
    [
      Markup.button.callback('🎟️ Promokod +', 'adm_promo'),
      Markup.button.callback('📋 Promokodlar', 'adm_promo_list')
    ],
    [
      Markup.button.callback('❄️ Uchqun / VIP berish', 'adm_give_snow'),
      Markup.button.callback('🛠️ Texnik rejim: ' + maint, 'adm_toggle_maint')
    ]
  ]);
}

function registerAdminHandlers(bot, userStates) {
  bot.command('admin', (ctx) => {
    if (!isAdmin(ctx)) return ctx.reply('⛔ Bu bo\'lim faqat admin uchun.');
    delete userStates[String(ctx.from.id)];
    return ctx.reply('⚙️ <b>Super-Admin Panel — Tilak Archasi Bot v3</b>', {
      parse_mode: 'HTML',
      ...getAdminKeyboard()
    });
  });

  bot.action('adm_stats', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    const data = db.loadDB();
    const s = db.getStats();
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    let todayUsers = 0;
    for (const id of Object.keys(data.users)) {
      if ((data.users[id].joinedAt || 0) >= dayAgo) todayUsers++;
    }

    const text = [
      '📊 <b>Bot Statistikasi:</b>',
      '',
      '👥 Foydalanuvchilar: <b>' + s.users + '</b> (24s: +' + todayUsers + ')',
      '💬 Guruhlar: <b>' + s.groups + '</b>',
      '💌 Jami tilaklar: <b>' + s.wishes + '</b>',
      '✨ Jami bezaklar: <b>' + s.ornaments + '</b>',
      '🧩 Viktorinalar: <b>' + s.quizzes + '</b> (Savollar: ' + s.questions + ')',
      '🎟️ Promokodlar: <b>' + s.promos + '</b>'
    ].join('\n');

    return ctx.editMessageText(text, {
      parse_mode: 'HTML',
      ...getAdminKeyboard()
    }).catch(() => {});
  });

  bot.action('adm_users', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    const data = db.loadDB();
    const list = Object.keys(data.users).map((id) => data.users[id]);
    list.sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0));

    const lines = ['👥 <b>Oxirgi 10 ta foydalanuvchi:</b>\n'];
    list.slice(0, 10).forEach((u, i) => {
      const vip = u.isVip ? '👑 ' : '';
      lines.push((i + 1) + '. ' + vip + '<b>' + tree.escapeHtml(u.name) + '</b> (<code>' + u.id + '</code>) — ' + (u.snowflakes || 0) + ' ❄️');
    });

    ctx.answerCbQuery();
    return ctx.reply(lines.join('\n'), { parse_mode: 'HTML' });
  });

  bot.action('adm_toggle_maint', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    const data = db.loadDB();
    data.settings.maintenance = !data.settings.maintenance;
    db.saveDB();
    ctx.answerCbQuery(data.settings.maintenance ? 'Texnik rejim yoqildi' : 'Texnik rejim o\'chirildi');
    return ctx.editMessageReplyMarkup(getAdminKeyboard().reply_markup).catch(() => {});
  });

  bot.action('adm_broadcast', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    userStates[String(ctx.from.id)] = { step: 'admin_broadcast' };
    ctx.answerCbQuery();
    return ctx.reply('📢 Barcha foydalanuvchilarga yuboriladigan xabar matnini yozing (bekor qilish: /cancel):');
  });

  bot.action('adm_channel', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    userStates[String(ctx.from.id)] = { step: 'admin_channel' };
    ctx.answerCbQuery();
    return ctx.reply(
      '📺 Majburiy obuna kanalini kiriting (masalan: <code>@kanal_nomi</code>).\n' +
      '<i>Eslatma: Bot kanalda admin bo\'lishi shart!</i>\nO\'chirish uchun <code>off</code> yozing:',
      { parse_mode: 'HTML' }
    );
  });

  bot.action('adm_add_q', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    userStates[String(ctx.from.id)] = { step: 'admin_add_q' };
    ctx.answerCbQuery();
    return ctx.reply(
      '🧩 Yangi viktorina savolini quyidagi formatda yuboring:\n\n' +
      '<code>Savol matni | Variant 1 | Variant 2 | Variant 3 | Variant 4</code>',
      { parse_mode: 'HTML' }
    );
  });

  bot.action('adm_list_q', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    const data = db.loadDB();
    const qs = data.questions || [];
    ctx.answerCbQuery();
    if (qs.length === 0) return ctx.reply('Savollar yo\'q.');

    const lines = ['🧩 <b>Viktorina savollari (' + qs.length + ' ta):</b>\n'];
    const buttons = [];
    qs.forEach((q, idx) => {
      lines.push((idx + 1) + '. ' + tree.escapeHtml(q.question));
      if (idx >= 8) {
        buttons.push([Markup.button.callback('🗑️ ' + (idx + 1) + '-savolni o\'chirish', 'adm_del_q_' + idx)]);
      }
    });
    return ctx.reply(lines.join('\n'), {
      parse_mode: 'HTML',
      ...(buttons.length ? Markup.inlineKeyboard(buttons) : {})
    });
  });

  bot.action(/^adm_del_q_(\d+)$/, (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    const idx = parseInt(ctx.match[1], 10);
    const data = db.loadDB();
    if (data.questions && data.questions[idx]) {
      data.questions.splice(idx, 1);
      db.saveDB();
      ctx.answerCbQuery('Savol o\'chirildi!');
      return ctx.reply('🗑️ ' + (idx + 1) + '-savol o\'chirildi.');
    }
    return ctx.answerCbQuery('Topilmadi');
  });

  bot.action('adm_set_vip_price', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    userStates[String(ctx.from.id)] = { step: 'admin_vip_price' };
    ctx.answerCbQuery();
    return ctx.reply('⭐ VIP To\'plam uchun yangi Telegram Stars narxini kiriting (masalan: 50):');
  });

  bot.action('adm_set_rev_price', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    userStates[String(ctx.from.id)] = { step: 'admin_rev_price' };
    ctx.answerCbQuery();
    return ctx.reply('🕵️ Anonim tilak egasini ochish uchun yangi Stars narxini kiriting (masalan: 25):');
  });

  bot.action('adm_promo', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    const code = 'ARCHA' + Math.floor(1000 + Math.random() * 9000);
    const data = db.loadDB();
    data.promos[code] = { reward: 25, usesLeft: 50 };
    db.saveDB();
    ctx.answerCbQuery('Promokod yaratildi!');
    return ctx.reply(
      '🎟️ Yangi promokod:\n<code>' + code + '</code> — <b>25 ❄️</b> (50 ta limit)',
      { parse_mode: 'HTML' }
    );
  });

  bot.action('adm_promo_list', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    const data = db.loadDB();
    const keys = Object.keys(data.promos);
    ctx.answerCbQuery();
    if (!keys.length) return ctx.reply('🎟️ Promokodlar yo\'q.');
    const lines = ['🎟️ <b>Mavjud promokodlar:</b>\n'];
    keys.forEach((k) => {
      const p = data.promos[k];
      lines.push('• <code>' + k + '</code> — ' + p.reward + ' ❄️ (qoldi: ' + p.usesLeft + ')');
    });
    return ctx.reply(lines.join('\n'), { parse_mode: 'HTML' });
  });

  bot.action('adm_give_snow', (ctx) => {
    if (!isAdmin(ctx)) return ctx.answerCbQuery('Ruxsat yo\'q');
    userStates[String(ctx.from.id)] = { step: 'admin_give_snow' };
    ctx.answerCbQuery();
    return ctx.reply(
      '❄️ Uchqun berish: <code>ID 50</code>\n👑 VIP berish: <code>vip ID</code>',
      { parse_mode: 'HTML' }
    );
  });
}

async function handleAdminState(ctx, state, bot, userStates) {
  const userId = String(ctx.from.id);
  const text = (ctx.message && ctx.message.text) ? ctx.message.text.trim() : '';
  const data = db.loadDB();

  if (state.step === 'admin_channel') {
    if (text.toLowerCase() === 'off') {
      data.settings.requiredChannel = '';
      db.saveDB();
      delete userStates[userId];
      return ctx.reply('✅ Majburiy obuna o\'chirildi.');
    }
    const normalized = text.startsWith('@') ? text : '@' + text.replace('https://t.me/', '');
    data.settings.requiredChannel = normalized;
    db.saveDB();
    delete userStates[userId];
    return ctx.reply('✅ Majburiy obuna kanali o\'rnatildi: ' + normalized);
  }

  if (state.step === 'admin_add_q') {
    const parts = text.split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 3) {
      return ctx.reply('⚠️ Kamida savol va 2 ta variant kiriting: Savol | Var1 | Var2 | Var3 | Var4');
    }
    data.questions = data.questions || [];
    data.questions.push({ question: parts[0], options: parts.slice(1, 5) });
    db.saveDB();
    delete userStates[userId];
    return ctx.reply('✅ Yangi savol qo\'shildi! Jami savollar: ' + data.questions.length);
  }

  if (state.step === 'admin_vip_price' || state.step === 'admin_rev_price') {
    const price = parseInt(text, 10);
    if (isNaN(price) || price < 1 || price > 10000) {
      return ctx.reply('⚠️ 1 dan 10000 gacha butun son kiriting.');
    }
    if (state.step === 'admin_vip_price') data.settings.vipStarsPrice = price;
    else data.settings.revealStarsPrice = price;
    db.saveDB();
    delete userStates[userId];
    return ctx.reply('✅ Yangi Stars narxi saqlandi: <b>' + price + ' ⭐</b>', { parse_mode: 'HTML' });
  }

  if (state.step === 'admin_give_snow') {
    const parts = text.split(/\s+/);
    if (parts[0].toLowerCase() === 'vip' && parts[1]) {
      const target = db.getUser(parts[1]);
      if (!target) return ctx.reply('❌ User topilmadi.');
      target.isVip = !target.isVip;
      db.saveDB();
      delete userStates[userId];
      return ctx.reply('✅ ' + tree.escapeHtml(target.name) + ' VIP holati: ' + (target.isVip ? '👑 YOQILDI' : 'O\'chirildi'), { parse_mode: 'HTML' });
    }
    const targetId = parts[0];
    const amount = parseInt(parts[1], 10);
    if (!targetId || isNaN(amount)) return ctx.reply('⚠️ Format: ID 50 yoki vip ID');
    const target = db.getUser(targetId);
    if (!target) return ctx.reply('❌ Foydalanuvchi topilmadi.');
    target.snowflakes = (target.snowflakes || 0) + amount;
    db.saveDB();
    delete userStates[userId];
    return ctx.reply('✅ ' + tree.escapeHtml(target.name) + ' balansiga ' + amount + ' ❄️ qo\'shildi.', { parse_mode: 'HTML' });
  }

  if (state.step === 'admin_broadcast') {
    delete userStates[userId];
    const ids = db.getAllUserIds();
    await ctx.reply('⏳ ' + ids.length + ' ta foydalanuvchiga yuborilmoqda...');
    let sent = 0;
    let failed = 0;
    for (let i = 0; i < ids.length; i++) {
      try {
        await bot.telegram.sendMessage(ids[i], text);
        sent++;
      } catch (e) {
        failed++;
      }
      if (i % 20 === 0) await new Promise((r) => setTimeout(r, 100));
    }
    return ctx.reply('✅ Tugadi! Yuborildi: ' + sent + ', Xatolik: ' + failed);
  }
}

module.exports = {
  isAdmin,
  registerAdminHandlers,
  handleAdminState
};
