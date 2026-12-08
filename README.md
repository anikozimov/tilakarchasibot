# 🎄 Tilak Archasi Bot v3 (Node.js 26.24.1 + Vercel)

## 1. Lokal kompyuterda ishga tushirish
```cmd
npm install
copy .env.example .env
node index.js
```

## 2. Vercel ga hosting qilish (Bepul)
Vercel serverless muhit bo'lgani uchun:
1. **MongoDB Atlas** dan bepul baza ochib `MONGODB_URI` ni oling (Vercelda lokal `db.json` saqlanmaydi).
2. Loyihani Vercel ga yuklang va **Environment Variables** bo'limiga quyidagilarni kiriting:
   - `BOT_TOKEN`
   - `ADMIN_ID`
   - `MONGODB_URI`
   - `WEBAPP_URL` (Vercel bergan `https://sizning-loyihangiz.vercel.app` manzili)
   - `GEMINI_API_KEY` (ixtiyoriy)
3. Deploy tugagach, brauzerda bir marta quyidagi havolani ochib Telegram Webhook ni ulang:
   `https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<SIZNING-VERCEL-DOMEN>/api/webhook`
