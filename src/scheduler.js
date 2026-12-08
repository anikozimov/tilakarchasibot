const db = require('./db');

function startNewYearScheduler(bot) {
  setInterval(async function () {
    try {
      const data = db.loadDB();
      if (data.settings.newYearSent2027) return;

      // Toshkent vaqti (UTC+5)
      const now = new Date();
      const utcMs = now.getTime() + (now.getTimezoneOffset() * 60000);
      const tashkent = new Date(utcMs + (5 * 3600000));

      const year = tashkent.getFullYear();
      const month = tashkent.getMonth(); // 0 = Yanvar
      const day = tashkent.getDate();
      const hour = tashkent.getHours();

      // 2027-yil 1-yanvar 00:00 dan keyin ishga tushadi
      if (year >= 2027 && month === 0 && day === 1 && hour >= 0) {
        data.settings.newYearSent2027 = true;
        db.saveDB();

        const ids = db.getAllUserIds();
        for (let i = 0; i < ids.length; i++) {
          const u = db.getUser(ids[i]);
          if (!u) continue;
          const msg =
            '🎆 <b>YANGI 2027-YIL MUBORAK BO\'LSIN!</b> 🎄\n\n' +
            'Aziz <b>' + u.name + '</b>, kirib kelgan yangi yil sizga sog\'lik, baxt va ulkan zafarlar olib kelsin!\n\n' +
            '📊 <b>Yil yakuni — Sizning Archangiz:</b>\n' +
            '• ✨ Yig\'ilgan bezaklar: <b>' + (u.ornaments || []).length + ' ta</b>\n' +
            '• 💌 Qabul qilingan tilaklar: <b>' + (u.wishes || []).length + ' ta</b>\n' +
            '• ❄️ Qor uchqunlari: <b>' + (u.snowflakes || 0) + '</b>\n\n' +
            'Archangizdagi barcha tilaklar ijobat bo\'lsin! ✨';
          try {
            await bot.telegram.sendMessage(u.id, msg, { parse_mode: 'HTML' });
          } catch (e) {}
          if (i % 20 === 0) {
            await new Promise(function (r) { setTimeout(r, 100); });
          }
        }
      }
    } catch (e) {
      console.error('Scheduler xatosi:', e.message);
    }
  }, 60000);
}

module.exports = {
  startNewYearScheduler
};
