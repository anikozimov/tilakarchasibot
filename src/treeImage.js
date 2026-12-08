const zlib = require('zlib');

// CRC32 jadvali (PNG chunklar uchun)
const CRC_TABLE = (function () {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter none
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16)
  ];
}

// 5x7 bitmap shrift
const FONT_5X7 = {
  'A': [0x0e,0x11,0x11,0x1f,0x11,0x11,0x11],
  'B': [0x1e,0x11,0x11,0x1e,0x11,0x11,0x1e],
  'C': [0x0e,0x11,0x10,0x10,0x10,0x11,0x0e],
  'D': [0x1e,0x11,0x11,0x11,0x11,0x11,0x1e],
  'E': [0x1f,0x10,0x10,0x1e,0x10,0x10,0x1f],
  'F': [0x1f,0x10,0x10,0x1e,0x10,0x10,0x10],
  'G': [0x0e,0x11,0x10,0x17,0x11,0x11,0x0e],
  'H': [0x11,0x11,0x11,0x1f,0x11,0x11,0x11],
  'I': [0x0e,0x04,0x04,0x04,0x04,0x04,0x0e],
  'J': [0x07,0x02,0x02,0x02,0x02,0x12,0x0c],
  'K': [0x11,0x12,0x14,0x18,0x14,0x12,0x11],
  'L': [0x10,0x10,0x10,0x10,0x10,0x10,0x1f],
  'M': [0x11,0x1b,0x15,0x15,0x11,0x11,0x11],
  'N': [0x11,0x19,0x15,0x13,0x11,0x11,0x11],
  'O': [0x0e,0x11,0x11,0x11,0x11,0x11,0x0e],
  'P': [0x1e,0x11,0x11,0x1e,0x10,0x10,0x10],
  'Q': [0x0e,0x11,0x11,0x11,0x15,0x12,0x0d],
  'R': [0x1e,0x11,0x11,0x1e,0x14,0x12,0x11],
  'S': [0x0f,0x10,0x10,0x0e,0x01,0x01,0x1e],
  'T': [0x1f,0x04,0x04,0x04,0x04,0x04,0x04],
  'U': [0x11,0x11,0x11,0x11,0x11,0x11,0x0e],
  'V': [0x11,0x11,0x11,0x11,0x11,0x0a,0x04],
  'W': [0x11,0x11,0x11,0x15,0x15,0x1b,0x11],
  'X': [0x11,0x11,0x0a,0x04,0x0a,0x11,0x11],
  'Y': [0x11,0x11,0x0a,0x04,0x04,0x04,0x04],
  'Z': [0x1f,0x01,0x02,0x04,0x08,0x10,0x1f],
  '0': [0x0e,0x11,0x13,0x15,0x19,0x11,0x0e],
  '1': [0x04,0x0c,0x04,0x04,0x04,0x04,0x0e],
  '2': [0x0e,0x11,0x01,0x02,0x04,0x08,0x1f],
  '3': [0x1e,0x01,0x01,0x0e,0x01,0x01,0x1e],
  '4': [0x02,0x06,0x0a,0x12,0x1f,0x02,0x02],
  '5': [0x1f,0x10,0x1e,0x01,0x01,0x11,0x0e],
  '6': [0x06,0x08,0x10,0x1e,0x11,0x11,0x0e],
  '7': [0x1f,0x01,0x02,0x04,0x08,0x08,0x08],
  '8': [0x0e,0x11,0x11,0x0e,0x11,0x11,0x0e],
  '9': [0x0e,0x11,0x11,0x0f,0x01,0x02,0x0c],
  ' ': [0x00,0x00,0x00,0x00,0x00,0x00,0x00],
  ':': [0x00,0x04,0x04,0x00,0x04,0x04,0x00],
  '-': [0x00,0x00,0x00,0x1f,0x00,0x00,0x00],
  '|': [0x04,0x04,0x04,0x04,0x04,0x04,0x04],
  '.': [0x00,0x00,0x00,0x00,0x00,0x06,0x06],
  '\'': [0x04,0x04,0x08,0x00,0x00,0x00,0x00]
};

const STYLE_PALETTE = {
  classic: ['#10b981', '#047857', '#065f46', '#fbbf24'],
  snowy:   ['#bae6fd', '#38bdf8', '#0284c7', '#fef08a'],
  golden:  ['#fde68a', '#f59e0b', '#b45309', '#ffffff'],
  cyber:   ['#a5f3fc', '#06b6d4', '#1e3a8a', '#f472b6']
};

const ORNAMENT_COLORS = {
  '🎁': ['#ef4444', '#fbbf24'],
  '❤️': ['#f43f5e', '#fecdd3'],
  '🔔': ['#fbbf24', '#fef08a'],
  '🍊': ['#f97316', '#fed7aa'],
  '🌟': ['#facc15', '#ffffff'],
  '⭐': ['#fbbf24', '#fef9c3'],
  '🧸': ['#d97706', '#fde68a'],
  '🕯️': ['#fb923c', '#fef08a'],
  '🎀': ['#ec4899', '#fbcfe8'],
  '💎': ['#38bdf8', '#e0f2fe'],
  '❄️': ['#7dd3fc', '#ffffff'],
  '🍬': ['#f43f5e', '#ffffff'],
  '🎈': ['#3b82f6', '#bfdbfe']
};

function generateTreePNG(user) {
  const W = 640;
  const H = 760;
  const buf = Buffer.alloc(W * H * 4);

  function blendPixel(x, y, r, g, b, a) {
    if (x < 0 || x >= W || y < 0 || y >= H || a <= 0) return;
    const idx = (y * W + x) * 4;
    if (a >= 255) {
      buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = 255;
      return;
    }
    const alpha = a / 255;
    const inv = 1 - alpha;
    buf[idx] = Math.round(r * alpha + buf[idx] * inv);
    buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
    buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
    buf[idx + 3] = 255;
  }

  function fillRect(x0, y0, w, h, rgb, a) {
    const x1 = Math.max(0, Math.floor(x0));
    const y1 = Math.max(0, Math.floor(y0));
    const x2 = Math.min(W, Math.floor(x0 + w));
    const y2 = Math.min(H, Math.floor(y0 + h));
    for (let y = y1; y < y2; y++) {
      for (let x = x1; x < x2; x++) {
        blendPixel(x, y, rgb[0], rgb[1], rgb[2], a);
      }
    }
  }

  function fillCircle(cx, cy, radius, rgb, a) {
    const r2 = radius * radius;
    const x1 = Math.floor(cx - radius);
    const x2 = Math.ceil(cx + radius);
    const y1 = Math.floor(cy - radius);
    const y2 = Math.ceil(cy + radius);
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) {
          blendPixel(x, y, rgb[0], rgb[1], rgb[2], a);
        }
      }
    }
  }

  function fillTriangle(x1, y1, x2, y2, x3, y3, rgb, a) {
    const minY = Math.max(0, Math.floor(Math.min(y1, y2, y3)));
    const maxY = Math.min(H - 1, Math.ceil(Math.max(y1, y2, y3)));
    const minX = Math.max(0, Math.floor(Math.min(x1, x2, x3)));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(x1, x2, x3)));

    function edge(ax, ay, bx, by, px, py) {
      return (px - ax) * (by - ay) - (py - ay) * (bx - ax);
    }

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const w1 = edge(x1, y1, x2, y2, x, y);
        const w2 = edge(x2, y2, x3, y3, x, y);
        const w3 = edge(x3, y3, x1, y1, x, y);
        if ((w1 >= 0 && w2 >= 0 && w3 >= 0) || (w1 <= 0 && w2 <= 0 && w3 <= 0)) {
          blendPixel(x, y, rgb[0], rgb[1], rgb[2], a);
        }
      }
    }
  }

  function drawText(str, cx, y, scale, rgb) {
    const clean = String(str || '').toUpperCase().replace(/[^A-Z0-9 :\-|.']/g, ' ');
    const charW = 6 * scale;
    const totalW = clean.length * charW;
    let startX = Math.round(cx - totalW / 2);

    for (let i = 0; i < clean.length; i++) {
      const glyph = FONT_5X7[clean[i]] || FONT_5X7[' '];
      for (let row = 0; row < 7; row++) {
        const bits = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (bits & (1 << (4 - col))) {
            fillRect(startX + col * scale, y + row * scale, scale, scale, rgb, 255);
          }
        }
      }
      startX += charW;
    }
  }

  // 1. Qishki tun foni (gradient)
  for (let y = 0; y < H; y++) {
    const t = y / H;
    const r = Math.round(7 + 14 * Math.sin(t * Math.PI));
    const g = Math.round(12 + 24 * Math.sin(t * Math.PI));
    const b = Math.round(24 + 42 * Math.sin(t * Math.PI));
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = 255;
    }
  }

  // 2. Osmondagi yulduzlar va qor uchqunlari (deterministik pseudo-tasodifiy)
  let seed = 42;
  function rand() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 65; i++) {
    const sx = Math.floor(rand() * W);
    const sy = Math.floor(rand() * (H - 120));
    const sr = 1 + rand() * 2.5;
    fillCircle(sx, sy, sr, [226, 232, 240], Math.floor(90 + rand() * 140));
  }

  // 3. Pastki qor tepaligi
  fillCircle(320, 1080, 480, [226, 232, 240], 45);
  fillRect(0, 625, W, 135, [15, 23, 42], 180);

  // 4. Yuqori sarlavha paneli (Glassmorphism)
  fillRect(36, 24, W - 72, 64, [255, 255, 255], 18);
  drawText('TILAK ARCHASI', W / 2, 36, 3, [251, 191, 36]);
  drawText((user.name || 'FOYDALANUVCHI').slice(0, 22), W / 2, 64, 2, [241, 245, 249]);

  // 5. Archa tanasi (saytdagi SVG ga mos)
  const styleKey = user.treeStyle && STYLE_PALETTE[user.treeStyle] ? user.treeStyle : 'classic';
  const pal = STYLE_PALETTE[styleKey];
  const cTop = hexToRgb(pal[0]);
  const cMid = hexToRgb(pal[1]);
  const cBot = hexToRgb(pal[2]);
  const cStar = hexToRgb(pal[3]);

  // Daraxt tanasi
  fillRect(292, 535, 56, 75, [120, 53, 15], 255);
  fillRect(302, 535, 16, 75, [146, 64, 14], 255);

  // 3 ta uchburchak qavat
  fillTriangle(320, 315, 130, 545, 510, 545, cBot, 255);
  fillTriangle(320, 220, 165, 425, 475, 425, cMid, 255);
  fillTriangle(320, 130, 210, 300, 430, 300, cTop, 255);

  // Tepadagi Yulduz (nur bilan)
  fillCircle(320, 125, 34, cStar, 40);
  fillCircle(320, 125, 22, cStar, 90);
  fillTriangle(320, 95, 302, 138, 338, 138, cStar, 255);
  fillTriangle(320, 148, 298, 113, 342, 113, cStar, 255);

  // Chiroqlar (Garland)
  const lights = [
    [295, 215], [345, 230], [270, 275], [320, 285], [375, 270],
    [250, 345], [305, 360], [360, 350], [410, 395], [225, 405],
    [200, 480], [265, 495], [330, 485], [395, 500], [450, 480]
  ];
  const lightCols = [[251,191,36], [244,63,94], [56,189,248], [167,243,208]];
  lights.forEach(function (pt, idx) {
    const col = lightCols[idx % lightCols.length];
    fillCircle(pt[0], pt[1], 8, col, 65);
    fillCircle(pt[0], pt[1], 4, col, 255);
  });

  // 6. Foydalanuvchi bezaklarini archaga osish
  const ORN_POS = [
    [320, 200],
    [280, 265], [360, 265],
    [245, 355], [320, 345], [395, 355],
    [205, 465], [280, 475], [360, 470], [435, 465],
    [175, 520], [250, 525], [320, 520], [390, 525], [465, 520]
  ];

  const orns = (user.ornaments || ['⭐']).slice(-15);
  orns.forEach(function (icon, idx) {
    const pos = ORN_POS[idx % ORN_POS.length];
    const pair = ORNAMENT_COLORS[icon] || ['#fbbf24', '#ffffff'];
    const mainRgb = hexToRgb(pair[0]);
    const hiRgb = hexToRgb(pair[1]);

    // Soya va yaltiroq sharcha
    fillCircle(pos[0], pos[1], 17, mainRgb, 55);
    fillCircle(pos[0], pos[1], 12, mainRgb, 255);
    fillCircle(pos[0] - 4, pos[1] - 4, 4, hiRgb, 220);
  });

  // 7. Pastki statistika paneli
  fillRect(36, 642, W - 72, 92, [255, 255, 255], 20);
  const ornCount = (user.ornaments || []).length;
  const wishCount = (user.wishes || []).length;
  const snowCount = user.snowflakes || 0;

  drawText('BEZAKLAR: ' + ornCount + '  |  TILAKLAR: ' + wishCount, W / 2, 660, 2, [251, 191, 36]);
  drawText('QOR UCHQUNI: ' + snowCount + '  |  2027-YIL MUBORAK', W / 2, 696, 2, [148, 163, 184]);

  return encodePNG(W, H, buf);
}


function generateStoryPNG(user, botUsername) {
  const W = 720;
  const H = 1280;
  const buf = Buffer.alloc(W * H * 4);

  function blendPixel(x, y, r, g, b, a) {
    if (x < 0 || x >= W || y < 0 || y >= H || a <= 0) return;
    const idx = (y * W + x) * 4;
    if (a >= 255) {
      buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = 255;
      return;
    }
    const alpha = a / 255;
    const inv = 1 - alpha;
    buf[idx] = Math.round(r * alpha + buf[idx] * inv);
    buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
    buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
    buf[idx + 3] = 255;
  }

  function fillRect(x0, y0, w, h, rgb, a) {
    const x1 = Math.max(0, Math.floor(x0));
    const y1 = Math.max(0, Math.floor(y0));
    const x2 = Math.min(W, Math.floor(x0 + w));
    const y2 = Math.min(H, Math.floor(y0 + h));
    for (let y = y1; y < y2; y++) {
      for (let x = x1; x < x2; x++) {
        blendPixel(x, y, rgb[0], rgb[1], rgb[2], a);
      }
    }
  }

  function fillCircle(cx, cy, radius, rgb, a) {
    const r2 = radius * radius;
    const x1 = Math.floor(cx - radius);
    const x2 = Math.ceil(cx + radius);
    const y1 = Math.floor(cy - radius);
    const y2 = Math.ceil(cy + radius);
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) blendPixel(x, y, rgb[0], rgb[1], rgb[2], a);
      }
    }
  }

  function fillTriangle(x1, y1, x2, y2, x3, y3, rgb, a) {
    const minY = Math.max(0, Math.floor(Math.min(y1, y2, y3)));
    const maxY = Math.min(H - 1, Math.ceil(Math.max(y1, y2, y3)));
    const minX = Math.max(0, Math.floor(Math.min(x1, x2, x3)));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(x1, x2, x3)));
    function edge(ax, ay, bx, by, px, py) { return (px - ax) * (by - ay) - (py - ay) * (bx - ax); }
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const w1 = edge(x1, y1, x2, y2, x, y);
        const w2 = edge(x2, y2, x3, y3, x, y);
        const w3 = edge(x3, y3, x1, y1, x, y);
        if ((w1 >= 0 && w2 >= 0 && w3 >= 0) || (w1 <= 0 && w2 <= 0 && w3 <= 0)) {
          blendPixel(x, y, rgb[0], rgb[1], rgb[2], a);
        }
      }
    }
  }

  function drawText(str, cx, y, scale, rgb) {
    const clean = String(str || '').toUpperCase().replace(/[^A-Z0-9 :\-|.']/g, ' ');
    const charW = 6 * scale;
    let startX = Math.round(cx - (clean.length * charW) / 2);
    for (let i = 0; i < clean.length; i++) {
      const glyph = FONT_5X7[clean[i]] || FONT_5X7[' '];
      for (let row = 0; row < 7; row++) {
        const bits = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (bits & (1 << (4 - col))) fillRect(startX + col * scale, y + row * scale, scale, scale, rgb, 255);
        }
      }
      startX += charW;
    }
  }

  for (let y = 0; y < H; y++) {
    const t = y / H;
    const r = Math.round(7 + 16 * Math.sin(t * Math.PI));
    const g = Math.round(12 + 26 * Math.sin(t * Math.PI));
    const b = Math.round(24 + 48 * Math.sin(t * Math.PI));
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = 255;
    }
  }

  let seed = 99;
  function rand() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  for (let i = 0; i < 110; i++) {
    fillCircle(Math.floor(rand() * W), Math.floor(rand() * (H - 180)), 1.5 + rand() * 3, [226, 232, 240], Math.floor(80 + rand() * 150));
  }

  fillRect(48, 80, W - 96, 110, [255, 255, 255], 20);
  drawText('MENING TILAK ARCHAM', W / 2, 102, 3, [251, 191, 36]);
  drawText((user.name || 'FOYDALANUVCHI').slice(0, 20), W / 2, 145, 3, [241, 245, 249]);

  const styleKey = user.treeStyle && STYLE_PALETTE[user.treeStyle] ? user.treeStyle : 'classic';
  const pal = STYLE_PALETTE[styleKey];
  const cTop = hexToRgb(pal[0]);
  const cMid = hexToRgb(pal[1]);
  const cBot = hexToRgb(pal[2]);
  const cStar = hexToRgb(pal[3]);

  fillRect(326, 845, 68, 95, [120, 53, 15], 255);
  fillTriangle(360, 520, 120, 860, 600, 860, cBot, 255);
  fillTriangle(360, 390, 165, 680, 555, 680, cMid, 255);
  fillTriangle(360, 265, 220, 490, 500, 490, cTop, 255);

  fillCircle(360, 255, 42, cStar, 45);
  fillTriangle(360, 215, 336, 272, 384, 272, cStar, 255);
  fillTriangle(360, 286, 330, 240, 390, 240, cStar, 255);

  const ORN_POS = [
    [360, 365], [310, 445], [410, 445],
    [265, 580], [360, 565], [455, 580],
    [220, 740], [310, 755], [410, 750], [500, 740],
    [180, 825], [270, 830], [360, 825], [450, 830], [540, 825]
  ];
  const orns = (user.ornaments || ['⭐']).slice(-15);
  orns.forEach(function (icon, idx) {
    const pos = ORN_POS[idx % ORN_POS.length];
    const pair = ORNAMENT_COLORS[icon] || ['#fbbf24', '#ffffff'];
    fillCircle(pos[0], pos[1], 22, hexToRgb(pair[0]), 60);
    fillCircle(pos[0], pos[1], 15, hexToRgb(pair[0]), 255);
    fillCircle(pos[0] - 5, pos[1] - 5, 5, hexToRgb(pair[1]), 220);
  });

  fillRect(48, 980, W - 96, 175, [255, 255, 255], 22);
  drawText('BEZAKLAR: ' + (user.ornaments || []).length + '  |  TILAKLAR: ' + (user.wishes || []).length, W / 2, 1005, 3, [251, 191, 36]);
  drawText('ARCHAMGA TILAK YOZING!', W / 2, 1055, 3, [241, 245, 249]);
  drawText('TELEGRAM: ' + (botUsername ? botUsername : 'TILAKARCHASIBOT'), W / 2, 1105, 2, [125, 211, 252]);

  return encodePNG(W, H, buf);
}

module.exports = {
  generateTreePNG,
  generateStoryPNG
};
