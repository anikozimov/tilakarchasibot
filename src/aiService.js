const https = require('https');

function callGemini(promptText) {
  return new Promise(function (resolve) {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return resolve(null);
    }

    const payload = JSON.stringify({
      contents: [
        {
          parts: [{ text: promptText }]
        }
      ],
      generationConfig: {
        temperature: 0.85,
        maxOutputTokens: 350
      }
    });

    const options = {
      hostname: 'generativelanguage.googleapis.com',
      path: '/v1beta/models/gemini-2.0-flash:generateContent?key=' + encodeURIComponent(apiKey),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    };

    const req = https.request(options, function (res) {
      let body = '';
      res.on('data', function (chunk) {
        body += chunk;
      });
      res.on('end', function () {
        try {
          const json = JSON.parse(body);
          if (
            json &&
            json.candidates &&
            json.candidates[0] &&
            json.candidates[0].content &&
            json.candidates[0].content.parts &&
            json.candidates[0].content.parts[0] &&
            json.candidates[0].content.parts[0].text
          ) {
            resolve(json.candidates[0].content.parts[0].text.trim());
          } else {
            resolve(null);
          }
        } catch (e) {
          resolve(null);
        }
      });
    });

    req.on('error', function () {
      resolve(null);
    });

    req.setTimeout(10000, function () {
      req.destroy();
      resolve(null);
    });

    req.write(payload);
    req.end();
  });
}

const FALLBACK_GREETINGS = {
  dost: [
    '🎄 Do\'stim {name}, kirib kelayotgan Yangi 2027-yil muborak bo\'lsin! Eski yildagi barcha charchoqlar qor bilan erib ketsin, yangi yilda esa eng katta orzularing, katta loyihalaring va quvonchli kunlaring ko\'p bo\'lsin. Har doim shunday zo\'r va ishonchli do\'st bo\'lib qol! ✨',
    '❄️ {name}, Yangi yil senga cheksiz omad, hamyoningga baraka va ko\'nglingga xotirjamlik olib kelsin! 2027-yilda birgalikda yangi marralarni zabt etamiz. Bayraming muborak! 🎁'
  ],
  otaona: [
    '🌟 Qadrli {name}, kirib kelayotgan Yangi yil bilan chin qalbdan tabriklayman! Doimo sog\'-salomat, yuzingizdan tabassum arimasin. Xonadonimizdan fayz-u baraka, tinchlik va mehr-oqibat hech qachon arimasin. Sizlarni juda yaxshi ko\'raman! ❤️',
    '🎄 Aziz {name}, 2027-yil sizga mustahkam sog\'lik, uzoq umr va baxtli onlarni hadya etsin. Barcha ezgu duolaringiz ijobat bo\'lsin! ✨'
  ],
  sevgi: [
    '❤️ Hayotimning eng chiroyli bezagi {name}, Yangi yiling muborak bo\'lsin! 2027-yilda ham har bir kunimiz mehr, kulgu va unutilmas xotiralarga to\'la bo\'lsin. Yonimda borliging uchun rahmat! ❄️✨',
    '🎀 Azizim {name}, kirib kelayotgan yil bizga yanada ko\'proq baxtli kunlar va musaffo orzular olib kelsin. Har doim kulib yur! 🎁'
  ],
  rasmiy: [
    '✨ Hurmatli {name}, Sizni kirib kelayotgan Yangi 2027-yil bilan samimiy muborakbod etaman! Kelgusi yilda ishlaringizda ulkan zafarlar, mustahkam sog\'lik va oilaviy xotirjamlik tilayman. Bayramingiz muborak bo\'lsin! 🎄',
    '🎄 Qadrli {name}, Yangi yil Sizga yangi imkoniyatlar, muvaffaqiyatli loyihalar va farovonlik olib kelsin. Ezgu tilaklar bilan! 🌟'
  ]
};

const FALLBACK_PREDICTIONS = [
  '🔮 2027-yil siz uchun "Katta sakrash yili" bo\'ladi! Bahorda kutilmagan yaxshi xabar, yozda esa daromadli yangi imkoniyat eshigini ochasiz. Asosiysi — boshlagan ishingizni oxiriga yetkazing! 🚀',
  '✨ Yulduzlar 2027-yilda sizga yangi do\'stlar, sayohat va uzoq kutilgan yutuqni va\'da qilmoqda. Fevral va sentabr oylarida omad siz tomonda bo\'ladi! 🌟',
  '🎁 2027-yilda sizning mehnatingiz albatta meva beradi! O\'zingizga bo\'lgan ishonchni oshiring — bu yil orzu qilgan narsangizga erishasiz. ❄️',
  '🍀 Yangi yilda sog\'lig\'ingiz mustahkam, kayfiyatingiz esa a\'lo bo\'ladi. Kichik qadamlardan qo\'rqmang, ular sizni katta marralarga olib chiqadi! 🎄'
];

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function generateGreeting(category, targetName) {
  const cleanName = targetName || 'Aziz inson';
  const labels = {
    dost: 'yaqin do\'stga hazil-mutoyiba va samimiy ruhda',
    otaona: 'ota-onaga chuqur hurmat va mehr bilan',
    sevgi: 'sevgan insonga romantik va iliq ruhda',
    rasmiy: 'hamkasb yoki ustozga rasmiy va chiroyli uslubda'
  };
  const styleDesc = labels[category] || labels.dost;

  const prompt =
    'O\'zbek tilida (lotin yozuvida) Yangi 2027-yil uchun chiroyli, samimiy tabrik yozib ber. ' +
    'Kimga: ' + cleanName + '. Uslub: ' + styleDesc + '. ' +
    'Uzunligi 3-4 gap bo\'lsin, mos emojilar qo\'sh, ortiqcha kirish so\'zlarisiz faqat tabrik matnini ber.';

  const aiRes = await callGemini(prompt);
  if (aiRes) return aiRes;

  const list = FALLBACK_GREETINGS[category] || FALLBACK_GREETINGS.dost;
  return pickRandom(list).split('{name}').join(cleanName);
}

async function generatePrediction(userName) {
  const prompt =
    'O\'zbek tilida (lotin yozuvida) ' + (userName || 'do\'stimiz') + ' uchun Yangi 2027-yil haqida qiziqarli, ijobiy va ilhomlantiruvchi "Yangi yil bashorati" yozib ber. ' +
    '2-3 gapdan iborat bo\'lsin, emojilar bilan chiroyli bezalgan bo\'lsin. Faqat bashorat matnini yoz.';

  const aiRes = await callGemini(prompt);
  if (aiRes) return aiRes;

  return pickRandom(FALLBACK_PREDICTIONS);
}

async function generateSantaReply(userName, letterText) {
  const prompt =
    'Sen mehribon, quvnoq Qorbobosan. ' + (userName || 'Bolakay/Do\'stim') + ' senga shunday xat yozdi: "' + letterText + '". ' +
    'O\'zbek tilida (lotin yozuvida) unga iliq, hazilkash va ruhlantiruvchi javob yoz. 3-4 gap bo\'lsin. Faqat Qorbobo javobini ber.';

  const aiRes = await callGemini(prompt);
  if (aiRes) return aiRes;

  return (
    '🎅 Ho-ho-ho! Salom, aziz ' + (userName || 'do\'stim') + '!\n\n' +
    'Sening xating menga shimoliy qutbdan yetib keldi va uni o\'qib juda xursand bo\'ldim! ' +
    'Yozgan tilaging qog\'ozga emas, sehrli daftarimga yozib qo\'yildi. ' +
    '2027-yilda harakatdan to\'xtama — men va mo\'jizalar albatta senga yordam beramiz! 🎄✨'
  );
}

module.exports = {
  generateGreeting,
  generatePrediction,
  generateSantaReply
};
