const express = require('express');
const { createBot } = require('../src/botApp');
const { createWebApp } = require('../src/webServer');

let appInstance = null;

function getApp() {
  if (appInstance) return appInstance;

  const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
  if (!BOT_TOKEN) {
    const fallback = express();
    fallback.use((req, res) => {
      res.status(500).json({
        ok: false,
        error: 'Vercel Environment Variables ichida BOT_TOKEN topilmadi. Qo\'shib Redeploy qiling.'
      });
    });
    return fallback;
  }

  try {
    const { bot, getBotUsername } = createBot(BOT_TOKEN);
    appInstance = createWebApp(bot, getBotUsername);
    return appInstance;
  } catch (err) {
    console.error('Vercel init error:', err);
    const errApp = express();
    errApp.use((req, res) => {
      res.status(500).json({ ok: false, error: err.message });
    });
    return errApp;
  }
}

module.exports = (req, res) => {
  const app = getApp();
  return app(req, res);
};
