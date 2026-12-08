const { createBot } = require('../src/botApp');
const { createWebApp } = require('../src/webServer');

const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
const { bot, getBotUsername } = createBot(BOT_TOKEN);
const app = createWebApp(bot, getBotUsername);

module.exports = app;
