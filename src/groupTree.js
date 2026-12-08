const db = require('./db');
const tree = require('./treeRenderer');
const treeImage = require('./treeImage');

function registerGroupHandlers(bot) {
  function isGroup(ctx) {
    return ctx.chat && (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup');
  }

  function sendGroupTree(ctx, group) {
    const pngBuf = treeImage.generateTreePNG({
      name: group.name,
      treeStyle: group.treeStyle || 'classic',
      ornaments: group.ornaments || ['⭐', '🎄'],
      wishes: group.wishes || [],
      snowflakes: Object.keys(group.members || {}).length * 10
    });

    const caption =
      '🎄 <b>' + tree.escapeHtml(group.name) + ' — Guruh Archasi</b>\n\n' +
      '✨ Bezaklar: <b>' + (group.ornaments || []).length + ' ta</b>\n' +
      '👥 Qatnashgan a\'zolar: <b>' + Object.keys(group.members || {}).length + ' kishi</b>\n' +
      tree.getNewYearCountdown() + '\n\n' +
      '👇 Guruh a\'zolari, birgalikda archani bezang!';

    return ctx.replyWithPhoto(
      { source: pngBuf },
      {
        caption: caption,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🎁 Guruh archasini bezash (+1 bezak)', callback_data: 'grp_decorate_' + group.id }],
            [{ text: '🎅 Bugungi Qorbobo sovg\'asi', callback_data: 'grp_santa_' + group.id }]
          ]
        }
      }
    );
  }

  bot.command('archa', function (ctx) {
    if (!isGroup(ctx)) return;
    const group = db.getOrCreateGroup(ctx.chat);
    if (ctx.from) {
      group.members[String(ctx.from.id)] = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ');
      db.saveDB();
    }
    return sendGroupTree(ctx, group);
  });

  bot.action(/^grp_decorate_(-?\d+)$/, function (ctx) {
    const chatId = ctx.match[1];
    const data = db.loadDB();
    const group = data.groups[chatId];
    if (!group) return ctx.answerCbQuery('Guruh archasi topilmadi', true);

    const uid = String(ctx.from.id);
    const now = Date.now();
    const cooldown = 60 * 60 * 1000; // 1 soat
    group.lastDecoratedBy = group.lastDecoratedBy || {};

    if (group.lastDecoratedBy[uid] && (now - group.lastDecoratedBy[uid]) < cooldown) {
      const mins = Math.ceil((cooldown - (now - group.lastDecoratedBy[uid])) / 60000);
      return ctx.answerCbQuery('⏳ Yana bezash uchun ' + mins + ' daqiqa kuting!', true);
    }

    const icons = ['🎁', '❤️', '🔔', '🍊', '🌟', '🕯️', '🎀', '💎', '🧸'];
    const picked = icons[Math.floor(Math.random() * icons.length)];
    group.ornaments.push(picked);
    group.lastDecoratedBy[uid] = now;
    group.members = group.members || {};
    group.members[uid] = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ');
    db.saveDB();

    ctx.answerCbQuery(picked + ' bezak guruh archasiga osildi!');
    return sendGroupTree(ctx, group);
  });

  bot.action(/^grp_santa_(-?\d+)$/, function (ctx) {
    const chatId = ctx.match[1];
    const data = db.loadDB();
    const group = data.groups[chatId];
    if (!group) return ctx.answerCbQuery('Guruh topilmadi', true);

    const uid = String(ctx.from.id);
    group.members = group.members || {};
    group.members[uid] = [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ');
    db.saveDB();

    const memberNames = Object.keys(group.members).map(function (k) { return group.members[k]; });
    const lucky = memberNames[Math.floor(Math.random() * memberNames.length)] || ctx.from.first_name;
    const gifts = ['🍎 Qop to\'la mandarin', '📱 Yangi iPhone (orzu)', '💸 1 million kulgu', '☕ Issiq kofe', '🌟 Omad yulduzi'];
    const gift = gifts[Math.floor(Math.random() * gifts.length)];

    ctx.answerCbQuery();
    return ctx.reply(
      '🎅 <b>Qorbobo bugun ' + tree.escapeHtml(lucky) + 'ga sovg\'a tanladi:</b>\n' +
      '🎁 Sovg\'a: <b>' + gift + '</b>!',
      { parse_mode: 'HTML' }
    );
  });
}

module.exports = {
  registerGroupHandlers
};
