const TREE_STYLES = {
  classic: { name: 'Klassik Archa', leaf: '🎄', top: '⭐', base: '🪵' },
  snowy:   { name: 'Qorli Archa',   leaf: '❄️', top: '🌟', base: '⛄' },
  golden:  { name: 'Oltin Archa',   leaf: '✨', top: '👑', base: '🏆' },
  cyber:   { name: 'Kiber Archa',   leaf: '💠', top: '⚡', base: '🚀' }
};

const ORNAMENT_SHOP = [
  { icon: '🎁', name: 'Sovg\'a', price: 0 },
  { icon: '❤️', name: 'Mehr', price: 0 },
  { icon: '🔔', name: 'Qo\'ng\'iroq', price: 0 },
  { icon: '🍊', name: 'Mandarin', price: 0 },
  { icon: '🕯️', name: 'Shamchiroq', price: 10 },
  { icon: '🎀', name: 'Bantik', price: 15 },
  { icon: '🧸', name: 'Ayiqcha', price: 20 },
  { icon: '💎', name: 'Olmos', price: 35 },
  { icon: '🌟', name: 'Oltin Yulduz', price: 50 }
];

function getTreeLevel(ornamentCount) {
  if (ornamentCount >= 50) return { level: 5, title: 'Afsonaviy Qorbobo Archasi' };
  if (ornamentCount >= 30) return { level: 4, title: 'Qirollik Archasi' };
  if (ornamentCount >= 15) return { level: 3, title: 'Bayramona Archa' };
  if (ornamentCount >= 5)  return { level: 2, title: 'Bezakli Archa' };
  return { level: 1, title: 'Yosh Archacha' };
}

function getNewYearCountdown() {
  // Toshkent vaqti (UTC+5) bo'yicha keyingi Yangi yilni hisoblash
  const now = new Date();
  const utcMs = now.getTime() + (now.getTimezoneOffset() * 60000);
  const tashkentNow = new Date(utcMs + (5 * 3600000));
  const nextYear = tashkentNow.getFullYear() + 1;
  const target = new Date(Date.UTC(nextYear, 0, 1, 0, 0, 0) - (5 * 3600000));
  const diff = target.getTime() - now.getTime();

  if (diff <= 0) {
    return '🎉 Yangi ' + nextYear + '-yil muborak!';
  }

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);

  return '⏳ ' + nextYear + '-yilgacha: ' + days + ' kun, ' + hours + ' soat, ' + mins + ' daqiqa';
}

function pickOrnament(list, index, fallback) {
  if (!list || list.length === 0) return fallback;
  return list[index % list.length] || fallback;
}

function renderTreeVisual(user) {
  const styleKey = user.treeStyle && TREE_STYLES[user.treeStyle] ? user.treeStyle : 'classic';
  const style = TREE_STYLES[styleKey];
  const ornaments = user.ornaments && user.ornaments.length ? user.ornaments : ['⭐'];
  const leaf = style.leaf;

  // Archaning 5 qatorli vizual ko'rinishi
  const o1 = pickOrnament(ornaments, 1, leaf);
  const o2 = pickOrnament(ornaments, 2, leaf);
  const o3 = pickOrnament(ornaments, 3, leaf);
  const o4 = pickOrnament(ornaments, 4, leaf);
  const o5 = pickOrnament(ornaments, 5, leaf);
  const o6 = pickOrnament(ornaments, 6, leaf);
  const o7 = pickOrnament(ornaments, 7, leaf);

  const lines = [
    '        ' + style.top,
    '       ' + leaf + o1 + leaf,
    '      ' + leaf + o2 + leaf + o3 + leaf,
    '     ' + leaf + o4 + leaf + o5 + leaf + o6 + leaf,
    '    ' + leaf + o7 + leaf + o1 + leaf + o2 + leaf + o3 + leaf,
    '        ' + style.base + style.base
  ];

  return lines.join('\n');
}

function escapeHtml(text) {
  return String(text || '')
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;');
}

function formatTreeCard(user, isOwner) {
  const levelInfo = getTreeLevel((user.ornaments || []).length);
  const styleKey = user.treeStyle && TREE_STYLES[user.treeStyle] ? user.treeStyle : 'classic';
  const style = TREE_STYLES[styleKey];
  const visual = renderTreeVisual(user);

  const header = isOwner
    ? '🎄 <b>Sizning Tilak Archangiz</b>'
    : '🎄 <b>' + escapeHtml(user.name) + 'ning Tilak Archasi</b>';

  const stats = [
    '🏅 Daraja: <b>' + levelInfo.level + '-bosqich (' + levelInfo.title + ')</b>',
    '🎨 Fason: <b>' + style.name + '</b>',
    '✨ Bezaklar: <b>' + (user.ornaments || []).length + ' ta</b> | 💌 Tilaklar: <b>' + (user.wishes || []).length + ' ta</b>',
    '❄️ Qor uchqunlari: <b>' + (user.snowflakes || 0) + '</b>'
  ].join('\n');

  return header + '\n\n' + visual + '\n\n' + stats + '\n\n' + getNewYearCountdown();
}

module.exports = {
  TREE_STYLES,
  ORNAMENT_SHOP,
  getTreeLevel,
  getNewYearCountdown,
  renderTreeVisual,
  formatTreeCard,
  escapeHtml
};
