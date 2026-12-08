const fs = require('fs');
const path = require('path');
const { DEFAULT_QUESTIONS } = require('./quizData');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const IS_VERCEL = Boolean(process.env.VERCEL);

const DEFAULT_DB = {
  users: {},
  groups: {},
  promos: {},
  questions: DEFAULT_QUESTIONS.slice(),
  settings: {
    requiredChannel: process.env.REQUIRED_CHANNEL || '',
    maintenance: false,
    newYearSent2027: false,
    vipStarsPrice: 50,
    revealStarsPrice: 25
  }
};

let db = null;
let mongoModel = null;
let mongoReadyPromise = null;
let mongoSaveTimer = null;

function ensureDataDir() {
  if (IS_VERCEL) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadDB() {
  if (db) return db;
  try {
    if (!IS_VERCEL && fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      db = {
        users: parsed.users || {},
        groups: parsed.groups || {},
        promos: parsed.promos || {},
        questions: Array.isArray(parsed.questions) && parsed.questions.length ? parsed.questions : DEFAULT_QUESTIONS.slice(),
        settings: Object.assign({}, DEFAULT_DB.settings, parsed.settings || {})
      };
    } else {
      db = JSON.parse(JSON.stringify(DEFAULT_DB));
      saveDB();
    }
  } catch (err) {
    console.error('DB yuklashda xatolik:', err.message);
    db = JSON.parse(JSON.stringify(DEFAULT_DB));
  }
  return db;
}

function saveDB() {
  if (!db) return;
  if (!IS_VERCEL) {
    try {
      ensureDataDir();
      const tmpPath = DB_PATH + '.tmp';
      fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
      fs.renameSync(tmpPath, DB_PATH);
    } catch (err) {
      console.error('DB saqlashda xatolik:', err.message);
    }
  }

  if (mongoModel) {
    if (mongoSaveTimer) clearTimeout(mongoSaveTimer);
    mongoSaveTimer = setTimeout(function () {
      mongoModel.findOneAndUpdate(
        { _id: 'main_state' },
        { data: db, updatedAt: new Date() },
        { upsert: true }
      ).catch(function (e) {
        console.error('MongoDB sinxronlash xatosi:', e.message);
      });
    }, 600);
  }
}

async function saveDBImmediate() {
  saveDB();
  if (mongoModel && db) {
    await mongoModel.findOneAndUpdate(
      { _id: 'main_state' },
      { data: db, updatedAt: new Date() },
      { upsert: true }
    );
  }
}

function ensureReady() {
  if (mongoReadyPromise) return mongoReadyPromise;
  mongoReadyPromise = initMongo();
  return mongoReadyPromise;
}

async function initMongo() {
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) {
    loadDB();
    return false;
  }

  try {
    const mongoose = require('mongoose');
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(uri);
    }
    const StateSchema = new mongoose.Schema({
      _id: String,
      data: mongoose.Schema.Types.Mixed,
      updatedAt: Date
    });
    mongoModel = mongoose.models.BotState || mongoose.model('BotState', StateSchema);
    const doc = await mongoModel.findById('main_state').lean();
    if (doc && doc.data) {
      db = {
        users: doc.data.users || {},
        groups: doc.data.groups || {},
        promos: doc.data.promos || {},
        questions: Array.isArray(doc.data.questions) && doc.data.questions.length ? doc.data.questions : DEFAULT_QUESTIONS.slice(),
        settings: Object.assign({}, DEFAULT_DB.settings, doc.data.settings || {})
      };
      console.log('🍃 MongoDB Atlas ulandi va ma\'lumotlar yuklandi.');
    } else {
      loadDB();
      await mongoModel.findOneAndUpdate(
        { _id: 'main_state' },
        { data: db, updatedAt: new Date() },
        { upsert: true }
      );
      console.log('🍃 MongoDB Atlas ulandi (yangi baza yaratildi).');
    }
    return true;
  } catch (err) {
    console.error('⚠️ MongoDB ulanishda xato:', err.message);
    loadDB();
    return false;
  }
}

function getOrCreateUser(tgUser) {
  const data = loadDB();
  const id = String(tgUser.id);
  const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || 'Foydalanuvchi';

  if (!Object.prototype.hasOwnProperty.call(data.users, id)) {
    data.users[id] = {
      id: id,
      name: fullName,
      username: tgUser.username || '',
      joinedAt: Date.now(),
      snowflakes: 10,
      isVip: false,
      treeStyle: 'classic',
      ornaments: ['⭐'],
      wishes: [],
      quiz: null,
      quizPlayers: {},
      lastDailyAt: 0,
      lastPredictionAt: 0,
      lastPredictionText: '',
      usedPromos: [],
      referrals: 0
    };
    saveDB();
  } else {
    let changed = false;
    if (data.users[id].name !== fullName) {
      data.users[id].name = fullName;
      changed = true;
    }
    if ((tgUser.username || '') !== data.users[id].username) {
      data.users[id].username = tgUser.username || '';
      changed = true;
    }
    if (changed) saveDB();
  }
  return data.users[id];
}

function getUser(userId) {
  const data = loadDB();
  const k = String(userId);
  return Object.prototype.hasOwnProperty.call(data.users, k) ? data.users[k] : null;
}

function getOrCreateGroup(chat) {
  const data = loadDB();
  const id = String(chat.id);
  const title = chat.title || 'Guruh Archasi';
  if (!Object.prototype.hasOwnProperty.call(data.groups, id)) {
    data.groups[id] = {
      id: id,
      name: title,
      treeStyle: 'classic',
      ornaments: ['⭐', '🎄'],
      wishes: [],
      members: {},
      lastDecoratedBy: {}
    };
    saveDB();
  } else if (data.groups[id].name !== title) {
    data.groups[id].name = title;
    saveDB();
  }
  return data.groups[id];
}

function addWishToTree(targetUserId, wishObj) {
  const target = getUser(targetUserId);
  if (!target) return null;

  target.wishes.unshift(wishObj);
  if (wishObj.ornament) {
    target.ornaments.push(wishObj.ornament);
  }
  target.snowflakes = (target.snowflakes || 0) + 5;
  saveDB();
  return target;
}

function getTopTrees(limit = 10) {
  const data = loadDB();
  const list = Object.keys(data.users).map((id) => {
    const u = data.users[id];
    return {
      id: u.id,
      name: u.name,
      isVip: Boolean(u.isVip),
      ornamentCount: (u.ornaments || []).length,
      wishCount: (u.wishes || []).length,
      snowflakes: u.snowflakes || 0
    };
  });

  list.sort((a, b) => {
    if (b.ornamentCount !== a.ornamentCount) return b.ornamentCount - a.ornamentCount;
    return b.wishCount - a.wishCount;
  });

  return list.slice(0, limit);
}

function getAllUserIds() {
  const data = loadDB();
  return Object.keys(data.users);
}

function getStats() {
  const data = loadDB();
  const userIds = Object.keys(data.users);
  let totalWishes = 0;
  let totalOrnaments = 0;
  let totalQuizzes = 0;

  for (const id of userIds) {
    const u = data.users[id];
    totalWishes += (u.wishes || []).length;
    totalOrnaments += (u.ornaments || []).length;
    if (u.quiz) totalQuizzes += 1;
  }

  return {
    users: userIds.length,
    groups: Object.keys(data.groups || {}).length,
    wishes: totalWishes,
    ornaments: totalOrnaments,
    quizzes: totalQuizzes,
    promos: Object.keys(data.promos).length,
    questions: (data.questions || []).length
  };
}

module.exports = {
  loadDB,
  saveDB,
  saveDBImmediate,
  ensureReady,
  initMongo,
  getOrCreateUser,
  getUser,
  getOrCreateGroup,
  addWishToTree,
  getTopTrees,
  getAllUserIds,
  getStats
};
