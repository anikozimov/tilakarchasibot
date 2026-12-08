require('dns').setDefaultResultOrder('ipv4first');
require('dotenv').config();
const db = require('./src/db');
const { createBot } = require('./src/botApp');
const { createWebApp } = require('./src/webServer');
const scheduler = require('./src/scheduler');

const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
if (!BOT_TOKEN || BOT_TOKEN === '123456789:ABCdefGHIjklMNOpqrsTUVwxyz') {
  console.error('❌ XATO: .env faylida BOT_TOKEN ko\'rsatilmagan!');
  process.exit(1);
}

const { bot, getBotUsername, ensureBotUsername } = createBot(BOT_TOKEN);
const app = createWebApp(bot, getBotUsername);
const PORT = parseInt(process.env.PORT || '3000', 10);

async function main() {
  await db.ensureReady();
  const username = await ensureBotUsername();
  app.listen(PORT, () => {
    console.log('🌐 Mini App + Web Server ishga tushdi: http://localhost:' + PORT);
  });

  if (process.env.USE_WEBHOOK === '1' && process.env.WEBAPP_URL) {
    const hookUrl = process.env.WEBAPP_URL.replace(/\/$/, '') + '/api/webhook';
    await bot.telegram.setWebhook(hookUrl);
    console.log('🔗 Webhook ulandi: ' + hookUrl);
  } else {
    scheduler.startNewYearScheduler(bot);
    await bot.launch();
    console.log('🎄 Tilak Archasi Bot (Node 26 / Telegraf v4) ishga tushdi: @' + username);
  }
}

main().catch((err) => {
  console.error('❌ Ishga tushirishda xato:', err.message);
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
