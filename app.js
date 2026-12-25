/*
 * 星夜 · 13140 粒子圣诞树（网页版）
 * ------------------------------------------------------------
 * 由 christmas_tree.c（Win32 GDI 像素缓冲版）逐段移植到 HTML5 Canvas + JavaScript：
 *   - 粒子 SoA 数据、3 段状态机（地面星尘 -> 3D 旋转圣诞树 -> 花体祝福文字）
 *   - 13140 粒子：树体 10000 / 散点彩灯 260 / 彩球 300 / 树干 300 / 树顶星 360 / 光尘 320 / 礼物 1600
 *   - 5 个 3D 粒子礼物盒（盒身 + 盒盖 + 蝴蝶结），各自可点击，盒盖分离并飘出粒子祝福语
 *   - 暖白 + 浅金 + 少量淡绿树体；树干改为深木棕且不发光，与亮树体明显区分
 *   - 深蓝到近黑渐变夜空、暖白星点、很淡的粒子轮廓小月；纯白飘雪
 *   - 文字态：毛笔花体「圣诞快乐」+ 花体英文「Merry Christmas」+ 倾斜红白圣诞帽 + 外围粒子装饰
 *   - 自适应横竖屏 / 手机竖屏，支持鼠标与触摸；C 键或按钮切换「暖金 / 粉金」配色
 */
'use strict';
(function () {
  // ======================= 常量 =======================
  const BW = 960, BH = 720;
  const N = 13140;
  const N_BODY = 10000, N_LIGHT = 260, N_ORN = 300, N_TRUNK = 300, N_TOPSTAR = 360, N_MOTE = 320;
  const N_GIFT = 1600, GIFT_COUNT = 5, GIFT_PER = 320, GIFT_START = N - N_GIFT;
  const STAR_START = N_BODY + N_LIGHT + N_ORN + N_TRUNK;
  const CX = 480, CY = 720 * 0.68;
  const TREE_H = 395, BASE_R = 185, SPIN = 0.30, MORPH_SEC = 0.98;
  const F_GLOW = 1, F_DECO = 2, F_GIFT = 4, F_SIZE1 = 8;
  const ST_GROUND = 0, ST_TREE = 1, ST_TEXT = 2;
  const TAU = Math.PI * 2;
  const INV255 = 1 / 255;
  const TITLE_CHARS = ['圣', '诞', '快', '乐'];
  const TITLE_FS = 140, TITLE_CY = 326, EN_FS = 64, EN_STR = 'Merry Christmas';
  const HAT_ANG = -0.20;
  const FONT_CN = '"XmasBrush", "STXingkai", "KaiTi", "楷体", serif';
  const FONT_EN = '"XmasScript", "Brush Script MT", "Segoe Script", cursive';
  const BLESS_MSG = ['愿你平安喜乐', '愿所有美好如期而至', '圣诞快乐，天天开心', '愿冬天有温暖', '愿你被温柔包围'];

  // 树体配色（0 暖白 1 浅金白 2 柔金 3 亮暖白 4 淡绿层次 5 金白高光 6 星芒暖白 7 暗金 8 树干深棕）
  const TREE_GOLD = [
    [255, 247, 230], [255, 232, 194], [245, 214, 152], [255, 252, 244], [188, 214, 174],
    [255, 240, 206], [255, 253, 246], [220, 196, 158], [116, 78, 46]
  ];
  // 粉金对比配色
  const TREE_PINK = [
    [255, 224, 236], [255, 202, 224], [248, 174, 206], [255, 244, 228], [226, 208, 168],
    [255, 234, 194], [255, 250, 244], [236, 180, 186], [124, 84, 62]
  ];
  // 彩灯 / 彩球：暖黄、浅红、浅蓝、淡金、淡绿、少量粉
  const DECO_COLORS = [
    [255, 224, 132], [244, 152, 158], [164, 210, 242], [252, 232, 186], [176, 214, 168], [255, 186, 214]
  ];
  // 文字与圣诞帽色表
  const TEXT_COLORS = [
    [255, 247, 228], [255, 218, 152], [255, 194, 216], [222, 42, 56], [172, 24, 38], [255, 252, 246],
    [236, 232, 226], [246, 206, 132], [232, 116, 126], [146, 198, 150], [208, 186, 230], [250, 246, 236]
  ];
  // 礼物配色（每个礼物 4 色：盒身 / 缎带 / 盒盖 / 蝴蝶结）
  const GIFT_COLORS = [
    [250, 124, 138], [255, 214, 126], [255, 152, 164], [255, 230, 150],   // 0 浅红+金
    [255, 248, 232], [240, 188, 96], [255, 252, 242], [252, 210, 128],    // 1 奶白+金
    [190, 152, 228], [214, 222, 240], [208, 176, 236], [236, 242, 252],   // 2 淡紫+银
    [252, 138, 150], [252, 212, 122], [255, 166, 176], [255, 226, 144],   // 3 浅红+金
    [252, 244, 228], [226, 194, 126], [194, 160, 230], [232, 240, 252]    // 4 奶白+淡紫银
  ];
  // 文字采样色 -> 色表索引（与 C 版 TEXT_TAG 一致）
  const TAGS = [
    [255, 255, 255, 0], [230, 40, 55, 3], [170, 20, 35, 4], [210, 210, 210, 5],
    [246, 206, 132, 7], [232, 116, 126, 8], [146, 198, 150, 9], [208, 186, 230, 10], [250, 246, 236, 11]
  ];

  // ======================= 随机数（固定种子，保证每次布局一致） =======================
  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  let rng = makeRng(20241225);
  const fr = (a, b) => a + (b - a) * rng();

  // ======================= 粒子 SoA =======================
  const x0 = new Float32Array(N), y0 = new Float32Array(N), z0 = new Float32Array(N);
  const x1 = new Float32Array(N), y1 = new Float32Array(N), z1 = new Float32Array(N);
  const x2 = new Float32Array(N), y2 = new Float32Array(N), z2 = new Float32Array(N);
  const c1 = new Uint8Array(N), c2 = new Uint8Array(N);
  const flag = new Uint16Array(N);   // F_* | 礼物部件号<<4 | 礼物序号<<6
  const attr = new Uint8Array(N);    // 低 4 位：尺寸/透明度档；高 4 位：闪烁相位

  // ======================= 运行状态 =======================
  let g_t = 0, g_frame = 0, g_angle = 0;
  let g_state = ST_GROUND, g_from = ST_GROUND, g_morphing = false, g_morphStart = -100;
  let g_pal = 0;
  let g_hoverGift = -1;
  let giftScale = 1;
  let ready = false;

  let treeShade, decoShade, textShade, giftShade;

  // 礼物
  const gifts = [];
  for (let k = 0; k < GIFT_COUNT; k++) {
    gifts.push({ x: 0, y: 0, z: 0, w: 0, h: 0, d: 0, scrX: CX, scrY: CY, scrR: 24, hover: 0, popT: -1, openT: -1 });
  }
  // 祝福语
  const bless = [];
  for (let k = 0; k < GIFT_COUNT; k++) {
    bless.push({ dx: new Int16Array(1), dy: new Int16Array(1), cc: new Uint8Array(1), n: 0, halfW: 60, halfH: 20, x0: CX, y0: CY, age: -1, closing: false });
  }

  // ======================= 色表构建 =======================
  function makeShades(colors, base, span) {
    const out = new Uint8Array(colors.length * 16 * 3);
    for (let t = 0; t < colors.length; t++) {
      const r = colors[t][0], g = colors[t][1], b = colors[t][2];
      for (let c = 0; c < 16; c++) {
        const k = base + span * (c / 15);
        const o = (t * 16 + c) * 3;
        out[o] = Math.min(255, r * k + 0.5);
        out[o + 1] = Math.min(255, g * k + 0.5);
        out[o + 2] = Math.min(255, b * k + 0.5);
      }
    }
    return out;
  }

  function buildShades(pal) {
    treeShade = makeShades(pal === 0 ? TREE_GOLD : TREE_PINK, 0.74, 0.26);
    decoShade = makeShades(DECO_COLORS, 0.80, 0.20);
    const tc = TEXT_COLORS.map((c, i) => (pal === 1 && i === 1 ? [255, 196, 220] : c));
    textShade = makeShades(tc, 0.76, 0.24);
    giftShade = makeShades(GIFT_COLORS, 0.76, 0.24);
  }

  // ======================= 像素缓冲（960x720 逻辑分辨率 RGBA） =======================
  const bufCanvas = document.createElement('canvas');
  bufCanvas.width = BW; bufCanvas.height = BH;
  const bctx = bufCanvas.getContext('2d');
  const bImg = bctx.createImageData(BW, BH);
  const buf = bImg.data;

  function putPx(x, y, rr, gg, bb, aa) {
    if (x < 0 || x >= BW || y < 0 || y >= BH || aa <= 0) return;
    const p = (y * BW + x) << 2;
    const a = aa >= 255 ? 1 : aa * INV255;
    buf[p] += (rr - buf[p]) * a;
    buf[p + 1] += (gg - buf[p + 1]) * a;
    buf[p + 2] += (bb - buf[p + 2]) * a;
    buf[p + 3] += (255 - buf[p + 3]) * a;
  }

  // 粒子大小档：0=1px，1=2x2，2=2x2+十字柔边
  function addParticle(x, y, sh, off, size, alpha) {
    const r = sh[off], g = sh[off + 1], b = sh[off + 2];
    putPx(x, y, r, g, b, alpha);
    if (size === 0) return;
    putPx(x + 1, y, r, g, b, alpha);
    putPx(x, y + 1, r, g, b, alpha);
    putPx(x + 1, y + 1, r, g, b, alpha);
    if (size >= 2) {
      const a2 = (alpha * 2 / 3) | 0;
      putPx(x - 1, y, r, g, b, a2);
      putPx(x + 2, y, r, g, b, a2);
      putPx(x, y - 1, r, g, b, a2);
      putPx(x, y + 2, r, g, b, a2);
    }
  }

  // 柔光只向亮色混合（暖金 / 柔粉），绝不发黑
  const GLOW_W = [1, 2, 1, 2, 4, 2, 1, 2, 1];
  function softGlow(x, y, strength) {
    const gc = g_pal === 0 ? [255, 220, 162] : [255, 176, 212];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        let a = strength * GLOW_W[(dy + 1) * 3 + dx + 1];
        if (a <= 0) continue;
        if (a > 130) a = 130;
        putPx(x + dx, y + dy, gc[0], gc[1], gc[2], a);
      }
    }
  }

  // 树顶五角星柔和光晕（粒子汇聚过半才亮起，离树时淡出）
  function drawTopStarGlow() {
    if (g_state !== ST_TREE && g_from !== ST_TREE) return;
    let fac = 1;
    if (g_morphing) {
      const mk = (g_t - g_morphStart) / MORPH_SEC;
      if (g_state === ST_TREE) fac = mk > 0.55 ? (mk - 0.55) / 0.45 : 0;
      else fac = 1 - mk;
    }
    if (fac <= 0.02) return;
    const sx = CX, sy = CY - (TREE_H + 18);
    const gc = g_pal === 0 ? [255, 220, 162] : [255, 176, 212];
    for (let k = 0; k < 16; k++) {
      const f = k / 15;
      const rr = 50 * (1 - 0.78 * f);
      const a = (2 + 30 * Math.pow(f, 1.6)) * fac;
      const x0i = Math.max(0, Math.floor(sx - rr)), x1i = Math.min(BW - 1, Math.ceil(sx + rr));
      const y0i = Math.max(0, Math.floor(sy - rr)), y1i = Math.min(BH - 1, Math.ceil(sy + rr));
      for (let y = y0i; y <= y1i; y++) {
        const dy = (y - sy) / rr;
        for (let x = x0i; x <= x1i; x++) {
          const dx = (x - sx) / rr;
          if (dx * dx + dy * dy > 1) continue;
          putPx(x, y, gc[0], gc[1], gc[2], a);
        }
      }
    }
  }

  // ======================= 文字 / 圣诞帽 / 外围装饰的矢量绘制 =======================
  // 圣诞帽：弯曲红帽体 + 暗红阴影 + 宽白帽檐 + 白色末端绒球 + 帽檐绒毛下缘，整体略倾斜
  function drawHatShape(c, cx, baseY, ang) {
    c.save();
    const px = cx, py = baseY - 40;
    c.translate(px, py); c.rotate(ang); c.translate(-px, -py);
    // 红色帽体
    const pts = [[-48, 2], [-44, -22], [-28, -50], [-2, -74], [30, -86], [50, -82], [34, -60], [26, -34], [44, 2]];
    c.fillStyle = 'rgb(230,40,55)';
    c.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const x = cx + pts[i][0], y = baseY + pts[i][1];
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.closePath(); c.fill();
    // 帽体暗红阴影
    c.fillStyle = 'rgb(170,20,35)';
    c.beginPath();
    c.moveTo(cx - 48, baseY + 2); c.lineTo(cx - 18, baseY + 2); c.lineTo(cx + 16, baseY - 78);
    c.closePath(); c.fill();
    // 宽白帽檐 + 末端白色绒球
    c.fillStyle = 'rgb(210,210,210)';
    c.beginPath(); c.ellipse(cx, baseY - 3, 56, 11, 0, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(cx + 52, baseY - 86, 16, 16, 0, 0, TAU); c.fill();
    // 帽檐绒毛下缘
    c.fillStyle = 'rgb(236,232,226)';
    c.beginPath(); c.ellipse(cx - 1, baseY + 3, 50, 4, 0, 0, TAU); c.fill();
    c.restore();
  }

  // 外围粒子装饰：0 雪花 1 星星 2 圣诞球 3 冬青叶 4 铃铛 5 小礼物
  function drawDecoShape(c, kind, cx, cy, sc) {
    c.save();
    if (kind === 0) {
      c.fillStyle = 'rgb(250,246,236)';
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        for (let k = 0.25; k <= 1.001; k += 0.25) {
          const x = cx + Math.cos(a) * 11 * sc * k, y = cy + Math.sin(a) * 11 * sc * k;
          c.beginPath(); c.arc(x, y, 1.7 * sc, 0, TAU); c.fill();
        }
      }
      c.beginPath(); c.arc(cx, cy, 2 * sc, 0, TAU); c.fill();
    } else if (kind === 1) {
      c.fillStyle = 'rgb(246,206,132)';
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = (i % 2 === 0 ? 10 : 4.5) * sc, a = -Math.PI / 2 + i * Math.PI / 5;
        const x = cx + rr * Math.cos(a), y = cy + rr * Math.sin(a);
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.closePath(); c.fill();
    } else if (kind === 2) {
      c.fillStyle = 'rgb(232,116,126)';
      c.beginPath(); c.arc(cx, cy, 7 * sc, 0, TAU); c.fill();
      c.fillStyle = 'rgb(246,206,132)';
      c.beginPath(); c.ellipse(cx, cy - 2.5 * sc, 2 * sc, 1.4 * sc, 0, 0, TAU); c.fill();
    } else if (kind === 3) {
      c.fillStyle = 'rgb(146,198,150)';
      c.beginPath(); c.ellipse(cx - 5 * sc, cy, 8 * sc, 3.5 * sc, -0.45, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(cx + 5 * sc, cy, 8 * sc, 3.5 * sc, 0.45, 0, TAU); c.fill();
      c.fillStyle = 'rgb(232,116,126)';
      c.beginPath(); c.arc(cx, cy, 2 * sc, 0, TAU); c.fill();
      c.beginPath(); c.arc(cx + 3 * sc, cy - 2 * sc, 2 * sc, 0, TAU); c.fill();
    } else if (kind === 4) {
      const bx = [-7, -5, -3, 3, 5, 7, 8, 0, -8], by = [7, 1, -5, -5, 1, 7, 8, 9, 8];
      c.fillStyle = 'rgb(246,206,132)';
      c.beginPath();
      for (let i = 0; i < 9; i++) {
        const x = cx + bx[i] * sc, y = cy + by[i] * sc;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.closePath(); c.fill();
      c.beginPath(); c.arc(cx, cy + 9 * sc, 2 * sc, 0, TAU); c.fill();
    } else {
      c.fillStyle = 'rgb(208,186,230)';
      c.fillRect(cx - 7 * sc, cy - 5 * sc, 14 * sc, 12 * sc);
      c.fillStyle = 'rgb(246,206,132)';
      c.fillRect(cx - 1.5 * sc, cy - 5 * sc, 3 * sc, 12 * sc);
      c.fillRect(cx - 7 * sc, cy, 14 * sc, 2.5 * sc);
    }
    c.restore();
  }

  function matchTag(r, g, b) {
    if (r < 90 && g < 90 && b < 90) return 255;
    let best = 1 << 30, code = 255;
    for (let k = 0; k < TAGS.length; k++) {
      const dr = r - TAGS[k][0], dg = g - TAGS[k][1], db = b - TAGS[k][2];
      const d = dr * dr + dg * dg + db * db;
      if (d < best) { best = d; code = TAGS[k][3]; }
    }
    return best < 95 * 95 ? code : 255;
  }

  // 文字点阵容器
  let spotX = new Int16Array(1), spotY = new Int16Array(1), spotC = new Uint8Array(1), spotN = 0;
  let titleBox = { x0: 0, x1: 0, y0: 0, y1: 0 }, sanBox = { x0: 0, x1: 0, y0: 0, y1: 0 };
  let enBox = { x0: 0, x1: 0, y0: 0, y1: 0 }, hatBox = { x0: 0, x1: 0, y0: 0, y1: 0 };
  const tCv = document.createElement('canvas'); tCv.width = BW; tCv.height = BH;
  const tctx = tCv.getContext('2d', { willReadFrequently: true });
  const mCv = document.createElement('canvas'); mCv.width = BW; mCv.height = BH;
  const mctx = mCv.getContext('2d', { willReadFrequently: true });

  function inkBox(drawFn, rx0, ry0, rx1, ry1) {
    if (rx0 === undefined) { rx0 = 0; ry0 = 0; rx1 = BW - 1; ry1 = BH - 1; }
    rx0 = Math.max(0, rx0 | 0); ry0 = Math.max(0, ry0 | 0);
    rx1 = Math.min(BW - 1, rx1 | 0); ry1 = Math.min(BH - 1, ry1 | 0);
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.fillStyle = '#000'; mctx.fillRect(0, 0, BW, BH);
    drawFn(mctx);
    const w = rx1 - rx0 + 1, h = ry1 - ry0 + 1;
    const im = mctx.getImageData(rx0, ry0, w, h).data;
    let x0i = 1e9, x1i = -1, y0i = 1e9, y1i = -1;
    for (let y = 0; y < h; y++) {
      const row = y * w * 4;
      for (let x = 0; x < w; x++) {
        const p = row + x * 4;
        if (im[p] + im[p + 1] + im[p + 2] > 200) {
          if (x < x0i) x0i = x; if (x > x1i) x1i = x;
          if (y < y0i) y0i = y; if (y > y1i) y1i = y;
        }
      }
    }
    if (x1i < 0) return { x0: rx0, x1: rx0, y0: ry0, y1: ry0 };
    return { x0: x0i + rx0, x1: x1i + rx0, y0: y0i + ry0, y1: y1i + ry0 };
  }

  // 外围装饰坐标：宽屏用原版环绕布局；竖屏用紧凑布局，全部落在可见范围内且避开文字/圣诞帽
  function buildDecoList(tb, eb, hb) {
    const kind = [0, 1, 2, 3, 4, 5, 1, 0, 5, 3, 2, 4, 3, 2, 1, 5, 0, 4];
    const out = [];
    if (!cam.compact) {
      const pos = [];
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        pos.push([62 + (i % 2) * 52, 120 + t * 450, 0.85 + (i % 3) * 0.15]);
        pos.push([BW - 62 - (i % 2) * 52, 120 + t * 450, 0.85 + ((i + 1) % 3) * 0.15]);
      }
      for (let i = 0; i < 6; i++) pos.push([110 + i * 145, (i % 2) ? 66 : 92, 0.8 + (i % 2) * 0.2]);
      for (let i = 0; i < 6; i++) pos.push([110 + i * 145, (i % 2) ? BH - 78 : BH - 108, 0.8 + (i % 3) * 0.15]);
      const bx0 = tb.x0 - 26, bx1 = tb.x1 + 26, by0 = hb.y0 - 14, by1 = eb.y1 + 18;
      for (let i = 0; i < pos.length; i++) {
        const x = pos[i][0], y = pos[i][1];
        if (x > bx0 && x < bx1 && y > by0 && y < by1) continue;
        out.push({ k: kind[i % 18], x, y, s: pos[i][2] });
      }
      return out;
    }
    const left = Math.max(cam.visX0 + 22, tb.x0 - 29);
    const right = Math.min(cam.visX1 - 22, tb.x1 + 29);
    const topY = 70;
    return [
      { k: 4, x: 262, y: topY, s: 1.0 }, { k: 0, x: 374, y: topY + 18, s: 0.9 }, { k: 1, x: 480, y: topY - 2, s: 0.95 },
      { k: 2, x: 588, y: topY + 16, s: 1.0 }, { k: 5, x: 700, y: topY, s: 0.95 },
      { k: 1, x: left, y: 226, s: 0.9 }, { k: 0, x: left, y: 336, s: 0.85 }, { k: 3, x: left, y: 446, s: 0.9 },
      { k: 2, x: right, y: 216, s: 0.9 }, { k: 5, x: right, y: 326, s: 0.95 }, { k: 4, x: right, y: 440, s: 0.9 },
      { k: 3, x: 262, y: 552, s: 0.95 }, { k: 0, x: 372, y: 566, s: 0.9 }, { k: 1, x: 480, y: 550, s: 1.0 },
      { k: 2, x: 590, y: 568, s: 0.95 }, { k: 4, x: 702, y: 554, s: 0.95 }
    ];
  }

  // 渲染花体标题、花体英文、倾斜圣诞帽与外围装饰，并采样成粒子点阵
  function buildTextSpots() {
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.font = TITLE_FS + 'px ' + FONT_CN;
    const ws = TITLE_CHARS.map(ch => mctx.measureText(ch).width);
    const gap = -0.035 * TITLE_FS;
    let total = 0;
    for (const w of ws) total += w;
    total += gap * 3;
    let px = (BW - total) / 2;
    const centers = [];
    for (let i = 0; i < TITLE_CHARS.length; i++) { centers.push(px + ws[i] / 2); px += ws[i] + gap; }

    const titleDraw = c => {
      c.font = TITLE_FS + 'px ' + FONT_CN;
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
      for (let i = 0; i < TITLE_CHARS.length; i++) c.fillText(TITLE_CHARS[i], centers[i], TITLE_CY);
    };
    titleBox = inkBox(titleDraw);
    const c0 = centers[0];
    sanBox = inkBox(titleDraw, c0 - 88, titleBox.y0 - 8, c0 + 88, titleBox.y1 + 8);

    // 花体英文：上缘贴住标题下缘
    let enCy = titleBox.y1 + 28;
    const enDraw = cy => c => {
      c.font = EN_FS + 'px ' + FONT_EN;
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
      c.fillText(EN_STR, BW / 2, cy);
    };
    let eb = inkBox(enDraw(enCy), 80, 250, 880, 650);
    enCy += (titleBox.y1 + 2 - eb.y0);
    const enDrawFinal = enDraw(enCy);
    enBox = inkBox(enDrawFinal, 80, 250, 880, 650);

    // 圣诞帽：戴在「圣」字上方，整体略倾斜
    const hatCx = (sanBox.x0 + sanBox.x1) / 2;
    const hatBaseY = sanBox.y0 + 10;
    const hatDraw = c => drawHatShape(c, hatCx, hatBaseY, HAT_ANG);
    hatBox = inkBox(hatDraw, hatCx - 95, hatBaseY - 130, hatCx + 105, hatBaseY + 30);

    // 合成完整文字画面
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.fillStyle = '#000'; tctx.fillRect(0, 0, BW, BH);
    titleDraw(tctx);
    enDrawFinal(tctx);
    hatDraw(tctx);
    const decos = buildDecoList(titleBox, enBox, hatBox);
    for (const d of decos) drawDecoShape(tctx, d.k, d.x, d.y, d.s);

    // 采样：逐像素按最近色标归类
    const im = tctx.getImageData(0, 0, BW, BH).data;
    const cap = 140000;
    if (spotX.length < cap) { spotX = new Int16Array(cap); spotY = new Int16Array(cap); spotC = new Uint8Array(cap); }
    let n = 0;
    for (let y = 0; y < BH && n < cap; y++) {
      for (let x = 0; x < BW; x++) {
        const p = (y * BW + x) << 2;
        let code = matchTag(im[p], im[p + 1], im[p + 2]);
        if (code === 255) continue;
        if (code === 0 && ((x * 7 + y * 3) % 11 === 0)) code = 1;   // 少量浅金点缀
        spotX[n] = x - CX; spotY[n] = CY - y; spotC[n] = code; n++;
        if (n >= cap) break;
      }
    }
    spotN = n;
  }

  // 把 13140 个粒子均匀映射到文字点阵
  function mapTextTargets() {
    const n = spotN;
    for (let i = 0; i < N; i++) {
      const h = Math.floor(i * n / N);
      x2[i] = spotX[h] + fr(-0.5, 0.5);
      y2[i] = spotY[h] + fr(-0.5, 0.5);
      z2[i] = fr(-3, 3);
      c2[i] = spotC[h];
    }
  }

  // ======================= 祝福语点阵 =======================
  let blessFS = 34;
  function buildBlessingSpots() {
    blessFS = cam.compact ? 44 : 34;
    const bw = 620, bh = 110, cx = bw / 2, cy = bh / 2;
    const cv = document.createElement('canvas'); cv.width = bw; cv.height = bh;
    const c = cv.getContext('2d', { willReadFrequently: true });
    for (let k = 0; k < GIFT_COUNT; k++) {
      c.fillStyle = '#000'; c.fillRect(0, 0, bw, bh);
      c.font = blessFS + 'px ' + FONT_CN;
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
      c.fillText(BLESS_MSG[k], cx, cy);
      const tw = c.measureText(BLESS_MSG[k]).width;
      const im = c.getImageData(0, 0, bw, bh).data;
      const dxs = [], dys = [], ccs = [];
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          const p = (y * bw + x) << 2;
          if (im[p] > 150 && im[p + 1] > 150 && im[p + 2] > 150) {
            dxs.push(x - cx); dys.push(y - cy); ccs.push(((x * 5 + y * 3) % 9 === 0) ? 1 : 0);
          }
        }
      }
      const b = bless[k];
      b.dx = Int16Array.from(dxs);
      b.dy = Int16Array.from(dys);
      b.cc = Uint8Array.from(ccs);
      b.n = dxs.length;
      b.halfW = tw / 2;
      b.halfH = blessFS * 0.58;
    }
  }

  // ======================= 初始化粒子（地面 / 树 / 礼物 / 文字目标） =======================
  let giftGeom = [];
  function initParticles() {
    let idx = 0;

    // 1) 地面起点：暖金星尘，中心密、边缘疏
    for (let i = 0; i < N; i++) {
      const a = fr(0, TAU);
      const rad = 320 * Math.pow(fr(0, 1), 1.15);
      x0[i] = rad * Math.cos(a);
      y0[i] = -56 + fr(-2, 2);
      z0[i] = rad * Math.sin(a);
      attr[i] = Math.floor(rng() * 16) & 15;
    }

    // 2) 3D 锥形树体：暖白 + 浅金为主，少量淡绿层次，约 5% 边缘粒子自然散开
    const layers = 48;
    const perLayer = new Float64Array(layers);
    let sumR = 0;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      perLayer[i] = BASE_R * Math.pow(t, 0.88) + 4 * (1 - t);
      sumR += perLayer[i];
    }
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const rmax = perLayer[i];
      const cnt = i === layers - 1 ? (N_BODY - idx) : Math.floor(N_BODY * rmax / sumR + 0.5);
      for (let j = 0; j < cnt && idx < N_BODY; j++, idx++) {
        const a = fr(0, TAU);
        let rr = rmax * Math.sqrt(fr(0, 1));
        const r = Math.floor(rng() * 100);
        if (fr(0, 1) < 0.05) rr += fr(3, 16);
        x1[idx] = rr * Math.cos(a);
        y1[idx] = TREE_H * (1 - t) + fr(-3, 3);
        z1[idx] = rr * Math.sin(a);
        c1[idx] = r < 11 ? 4 : r < 34 ? 0 : r < 62 ? 1 : r < 80 ? 2 : r < 92 ? 3 : 7;
        flag[idx] = F_GLOW | (Math.floor(rng() * 5) === 0 ? F_SIZE1 : 0);
        attr[idx] = Math.floor(rng() * 16) & 15;
      }
    }

    // 3) 散点彩灯：少量暖黄 / 浅红 / 浅蓝，随机散点，不排成连续线条
    for (let j = 0; j < N_LIGHT; j++, idx++) {
      const t = fr(0.05, 0.98);
      const a = fr(0, TAU);
      const rr = (BASE_R * Math.pow(t, 0.88) + 4 * (1 - t)) * fr(0.92, 1.04);
      x1[idx] = rr * Math.cos(a);
      y1[idx] = TREE_H * (1 - t) + fr(-3, 3);
      z1[idx] = rr * Math.sin(a);
      c1[idx] = Math.floor(rng() * 3);
      flag[idx] = F_DECO | F_GLOW;
      attr[idx] = Math.floor(rng() * 16) & 15;
    }

    // 4) 少量圣诞彩球：10 个球 × 30 粒（含 1 个淡粉作为少量点缀）
    const ballCols = [0, 1, 5, 2, 3, 4, 0, 1, 2, 4];
    for (let j = 0; j < N_ORN; j++, idx++) {
      const ball = Math.floor(j / 30);
      const t = 0.16 + 0.76 * ((ball * 0.6180339887) - Math.floor(ball * 0.6180339887));
      const a = ball * 2.3999632;
      const rr = BASE_R * Math.pow(t, 0.88);
      const bx = rr * Math.cos(a), by = TREE_H * (1 - t), bz = rr * Math.sin(a);
      const u = fr(-1, 1), phi = fr(0, TAU);
      const s = Math.sqrt(1 - u * u), rball = fr(0, 5.8);
      x1[idx] = bx + rball * s * Math.cos(phi);
      y1[idx] = by + rball * u;
      z1[idx] = bz + rball * s * Math.sin(phi);
      c1[idx] = ballCols[ball % 10];
      flag[idx] = F_DECO | F_GLOW;
      attr[idx] = Math.floor(rng() * 16) & 15;
    }

    // 5) 树干：深木棕、底部微微外扩、哑光不发光（与明亮树体明显区分）
    for (let j = 0; j < N_TRUNK; j++, idx++) {
      const ty = fr(0, 1);                       // 0 底部 -> 1 顶部
      const a = fr(0, TAU);
      const radMax = 15.5 + 5.0 * (1 - ty) * (1 - ty);
      const rr = radMax * Math.sqrt(fr(0, 1));
      x1[idx] = rr * Math.cos(a);
      y1[idx] = -64 + 62 * ty;
      z1[idx] = rr * Math.sin(a);
      c1[idx] = 8;
      flag[idx] = 0;                             // 无 F_GLOW：保持深棕哑光
      attr[idx] = Math.floor(rng() * 16) & 15;
    }

    // 6) 树顶五角星（按多边形内点采样，紧贴树尖）
    {
      const vx = [], vy = [];
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + k * Math.PI / 5;
        const rr = (k % 2 === 0) ? 30 : 13;
        vx.push(rr * Math.cos(a)); vy.push(rr * Math.sin(a));
      }
      for (let j = 0; j < N_TOPSTAR; j++, idx++) {
        let px = 0, py = 0;
        for (let t = 0; t < 60; t++) {
          let inside = false;
          px = fr(-30, 30); py = fr(-30, 30);
          for (let e = 0, p = 9; e < 10; p = e++) {
            if (((vy[e] > py) !== (vy[p] > py)) &&
                (px < (vx[p] - vx[e]) * (py - vy[e]) / (vy[p] - vy[e]) + vx[e])) inside = !inside;
          }
          if (inside) break;
        }
        x1[idx] = px;
        y1[idx] = TREE_H + 18 + py;
        z1[idx] = fr(-2, 2);
        c1[idx] = j % 3 === 0 ? 6 : 5;
        flag[idx] = F_GLOW;
        attr[idx] = 0xDC;
      }
    }

    // 7) 漂浮光尘 320 粒
    for (let j = 0; j < N_MOTE; j++, idx++) {
      const a = fr(0, TAU);
      const rad = fr(110, 300);
      x1[idx] = rad * Math.cos(a);
      y1[idx] = fr(-20, TREE_H + 40);
      z1[idx] = rad * Math.sin(a);
      c1[idx] = (j % 2) ? 5 : 3;
      flag[idx] = F_GLOW;
      attr[idx] = Math.floor(rng() * 16) & 15;
    }

    // 8) 5 个 3D 粒子礼物盒：不同高度 / 角度，盒身 + 盒盖 + 蝴蝶结
    const giftH = [0.10, 0.22, 0.34, 0.46, 0.58];
    const giftA = [0.45, 1.85, 3.20, 4.55, 5.65];
    const giftW = [18, 17, 18, 16, 15];
    const giftB = [14, 13, 14, 13, 12];
    const giftD = [15, 14, 15, 14, 13];
    const gs = giftScale;
    giftGeom = [];
    for (let k = 0; k < GIFT_COUNT; k++) {
      const h = giftH[k], a = giftA[k];
      const rad = (BASE_R * Math.pow(1 - h, 0.88) + 4 * h) * 1.02;
      const gx = rad * Math.cos(a), gy = TREE_H * h, gz = rad * Math.sin(a);
      const bw = giftW[k] * gs, bh = giftB[k] * gs, bd = giftD[k] * gs, lidH = 4 * gs;
      const ca = Math.cos(a), sa = Math.sin(a);
      const baseIdx = GIFT_START + k * GIFT_PER;
      const g = gifts[k];
      g.x = gx; g.y = gy; g.z = gz; g.w = bw; g.h = bh + lidH; g.d = bd;
      g.hover = 0; g.popT = -1; g.openT = -1; g.scrX = CX; g.scrY = CY; g.scrR = 24;
      giftGeom.push({ gs });
      for (let j = 0; j < GIFT_PER; j++) {
        let part, role, lx, ly, lz;
        const ii = baseIdx + j;
        if (j < 175) {                              // 盒身：六面 + 十字缎带
          const face = Math.floor(rng() * 6);
          part = 0;
          lx = fr(-bw, bw); ly = fr(-bh, bh); lz = fr(-bd, bd);
          if (face === 0) lx = -bw; else if (face === 1) lx = bw;
          else if (face === 2) ly = -bh; else if (face === 3) ly = bh;
          else if (face === 4) lz = -bd; else lz = bd;
          role = (Math.abs(lx) < 2.6 * gs || Math.abs(lz) < 2.6 * gs || Math.abs(ly) < 2.2 * gs) ? 1 : 0;
        } else if (j < 260) {                       // 盒盖：略大的扁盒 + 缎带
          const face = Math.floor(rng() * 6);
          const lw = bw * 1.15, ld = bd * 1.15;
          part = 1;
          lx = fr(-lw, lw); ly = fr(bh, bh + lidH); lz = fr(-ld, ld);
          if (face === 0) lx = -lw; else if (face === 1) lx = lw;
          else if (face === 2) ly = bh; else if (face === 3) ly = bh + lidH;
          else if (face === 4) lz = -ld; else lz = ld;
          role = (Math.abs(lx) < 2.8 * gs || Math.abs(lz) < 2.8 * gs) ? 1 : 2;
        } else {                                    // 蝴蝶结：双环 + 结 + 飘带
          const q = j - 260;
          part = 2; role = 3;
          if (q < 24) {
            const ang = fr(-0.6, 2.5);
            lx = (-7 + 6.5 * Math.cos(ang)) * gs;
            ly = bh + lidH + (6 + 4.2 * Math.sin(ang)) * gs;
            lz = fr(-2.5, 2.5) * gs;
          } else if (q < 48) {
            const ang = fr(0.6, 3.7);
            lx = (7 + 6.5 * Math.cos(ang)) * gs;
            ly = bh + lidH + (6 + 4.2 * Math.sin(ang)) * gs;
            lz = fr(-2.5, 2.5) * gs;
          } else if (q < 54) {
            lx = fr(-2.8, 2.8) * gs; ly = bh + lidH + fr(2, 6) * gs; lz = fr(-2.2, 2.2) * gs;
          } else {
            const t = fr(0, 1);
            const side = (q & 1) ? 1 : -1;
            lx = (side * (2 + 7 * t) + fr(-1, 1)) * gs;
            ly = bh + lidH + (3 - 7 * t) * gs + fr(-1, 1) * gs;
            lz = fr(-2, 2) * gs;
          }
        }
        x1[ii] = gx + lx * ca - lz * sa;
        y1[ii] = gy + ly;
        z1[ii] = gz + lx * sa + lz * ca;
        c1[ii] = k * 4 + role;
        flag[ii] = F_GIFT | (part << 4) | (k << 6);
        attr[ii] = (part === 2) ? 0xDD : 0xC5;
      }
    }

    // 9) 文字目标
    mapTextTargets();
  }

  // ======================= 礼物逻辑 =======================
  let adjDx = 0, adjDy = 0, adjDz = 0, adjBoost = 0;
  function giftAdjust(i) {
    adjDx = 0; adjDy = 0; adjDz = 0; adjBoost = 0;
    const gi = (flag[i] >> 6) & 7;
    if (gi >= GIFT_COUNT) return;
    const part = (flag[i] >> 4) & 3;
    const g = gifts[gi];
    let pop = 0, sep = 0;
    if (g.popT >= 0 && g.popT < 0.45) pop = Math.sin(Math.PI * g.popT / 0.45) * 0.18;
    if (g.openT >= 0) {
      let u = (g.openT - 0.12) / 0.70;
      if (u < 0) u = 0; else if (u > 1) u = 1;
      sep = (1 - Math.pow(1 - u, 3)) * 36 * giftScale;
    }
    if (pop > 0) {
      adjDx = (x1[i] - g.x) * pop;
      adjDy = (y1[i] - g.y) * pop;
      adjDz = (z1[i] - g.z) * pop;
    }
    if (part === 1 || part === 2) {
      adjDy += sep * (part === 2 ? 1.25 : 1.0);
      adjDx += sep * 0.12 * (x1[i] >= g.x ? 1 : -1);
    }
    if (g.hover > 0.02 || pop > 0.01) adjBoost = Math.floor(11 * (g.hover + pop * 3));
    // 偶尔轻轻闪烁，提示可点击
    const pulse = Math.pow(0.5 + 0.5 * Math.sin(g_t * 1.8 + gi * 1.9), 18);
    adjBoost += Math.floor(7 * pulse);
  }

  function updateGiftScreen() {
    const ca = Math.cos(g_angle), sa = Math.sin(g_angle);
    for (let k = 0; k < GIFT_COUNT; k++) {
      const g = gifts[k];
      const xr = g.x * ca - g.z * sa;
      const zr = g.x * sa + g.z * ca;
      const s = 1 - zr * 0.00055;
      g.scrX = CX + xr * s;
      g.scrY = CY - (g.y + zr * 0.22) * s - 4 * s;
      g.scrR = (g.w + 9) * s;
    }
  }

  function hitTestGift(x, y) {
    if (g_state !== ST_TREE || g_morphing) return -1;
    let best = -1, bestD = 1e9;
    const minR = 26 / cam.s;                 // 触摸最小命中半径 26 CSS px
    for (let k = 0; k < GIFT_COUNT; k++) {
      const g = gifts[k];
      const r = Math.max(g.scrR, minR);
      const d = Math.sqrt((x - g.scrX) * (x - g.scrX) + (y - g.scrY) * (y - g.scrY));
      if (d <= r && d < bestD) { bestD = d; best = k; }
    }
    return best;
  }

  function openGift(k) {
    const g = gifts[k], b = bless[k];
    const dir = g.scrX < CX ? -1 : 1;
    let x0b = g.scrX + dir * 105, y0b = g.scrY - 46;
    if (g.scrX > CX - 40 && g.scrX < CX + 40) x0b = g.scrX + (k % 2 ? 120 : -120);
    const hw = b.halfW + 12, hh = b.halfH + 8;
    const loX = cam.visX0 + hw + 8, hiX = cam.visX1 - hw - 8;
    if (loX <= hiX) x0b = Math.max(loX, Math.min(hiX, x0b)); else x0b = CX;
    const loY = cam.visY0 + hh + 46, hiY = cam.visY1 - hh - 120;
    if (loY <= hiY) y0b = Math.max(loY, Math.min(hiY, y0b)); else y0b = CY - 120;
    g.popT = 0;
    g.openT = 0;
    b.x0 = x0b; b.y0 = y0b;
    b.age = 0;
    b.closing = false;
  }

  // ======================= 粒子渲染（缓冲层） =======================
  function clamp15(v) { return v < 0 ? 0 : (v > 15 ? 15 : v); }

  function renderGifts() {
    const ca = Math.cos(g_angle), sa = Math.sin(g_angle);
    for (let i = GIFT_START; i < N; i++) {
      giftAdjust(i);
      const x = x1[i] + adjDx, y = y1[i] + adjDy, z = z1[i] + adjDz;
      const xr = x * ca - z * sa, zr = x * sa + z * ca;
      const s = 1 - zr * 0.00055;
      const sx = CX + xr * s;
      const sy = CY - (y + zr * 0.22) * s;
      const gi = (flag[i] >> 6) & 7;
      let sh = ((attr[i] >> 4) + (g_frame >> 2)) & 15;
      sh += adjBoost + ((-zr * 0.03) | 0);
      sh = clamp15(sh);
      addParticle(sx | 0, sy | 0, giftShade, (c1[i] * 16 + sh) * 3, 2, 255);
      if (gi < GIFT_COUNT && (gifts[gi].hover > 0.25 || gifts[gi].popT >= 0) && (i % 6 === 0)) {
        softGlow(sx | 0, sy | 0, 16);
      }
    }
  }

  function renderParticles() {
    const ca = Math.cos(g_angle), sa = Math.sin(g_angle);
    const from = g_from, to = g_state;

    if (!g_morphing && from === to) {
      // ---------- 稳态（不形变） ----------
      const tx = to === ST_TEXT ? x2 : to === ST_TREE ? x1 : x0;
      const ty = to === ST_TEXT ? y2 : to === ST_TREE ? y1 : y0;
      const tz = to === ST_TEXT ? z2 : to === ST_TREE ? z1 : z0;
      const rotate = to !== ST_TEXT;
      for (let i = 0; i < N; i++) {
        const fl = flag[i];
        if (to === ST_TREE && (fl & F_GIFT)) continue;   // 礼物单独一层，最后绘制
        const av = attr[i] & 15;
        let size = av < 5 ? 0 : (av < 14 ? 1 : 2);
        let alpha = 130 + (av % 3) * 62;
        let sh = ((attr[i] >> 4) + (g_frame >> 2)) & 15;
        let depthBoost = 0;
        let sx, sy;
        const isStar = to === ST_TREE && i >= STAR_START && i < STAR_START + N_TOPSTAR;
        if (to === ST_TEXT) { size = 1; alpha = 205 + (av % 4) * 16; }
        if (rotate && !isStar) {
          const x = tx[i], y = ty[i], z = tz[i];
          const xr = x * ca - z * sa;
          const zr = x * sa + z * ca;
          const s = 1 - zr * 0.00055;
          sx = CX + xr * s;
          sy = CY - (y + zr * 0.22) * s;
          depthBoost = (-zr * 0.045) | 0;
        } else {
          sx = CX + tx[i];
          sy = CY - ty[i];
        }
        sh = clamp15(sh + depthBoost);
        let arr, ci;
        if (to === ST_TEXT) { arr = textShade; ci = c2[i]; }
        else if (fl & F_GIFT) { arr = giftShade; ci = c1[i]; }
        else if (to !== ST_GROUND && (fl & F_DECO)) { arr = decoShade; ci = c1[i]; }
        else { arr = treeShade; ci = c1[i]; }
        addParticle(sx | 0, sy | 0, arr, (ci * 16 + sh) * 3, size, alpha);
        if (to !== ST_TEXT && (fl & F_GLOW) && size > 0 && av > 10) softGlow(sx | 0, sy | 0, 20);
      }
      if (to === ST_TREE) renderGifts();
      return;
    }

    // ---------- 形变：先散开 - 飞行 - 重新汇聚 ----------
    let k = (g_t - g_morphStart) / MORPH_SEC;
    if (k < 0) k = 0; else if (k > 1) k = 1;
    const burst = k < 0.32 ? Math.sin(Math.PI * k / 0.32) * 0.16 : 0;
    let ease = (k - 0.10) / 0.90;
    if (ease < 0) ease = 0;
    ease = 1 - Math.pow(1 - ease, 3);
    const arc = Math.sin(Math.PI * k) * 85;
    const fx = from === ST_TEXT ? x2 : from === ST_TREE ? x1 : x0;
    const fy = from === ST_TEXT ? y2 : from === ST_TREE ? y1 : y0;
    const fz = from === ST_TEXT ? z2 : from === ST_TREE ? z1 : z0;
    const tx = to === ST_TEXT ? x2 : to === ST_TREE ? x1 : x0;
    const ty = to === ST_TEXT ? y2 : to === ST_TREE ? y1 : y0;
    const tz = to === ST_TEXT ? z2 : to === ST_TREE ? z1 : z0;
    const colState = k > 0.5 ? to : from;

    for (let i = 0; i < N; i++) {
      let fxv = fx[i], fyv = fy[i], fzv = fz[i];
      let tdx = 0, tdy = 0, tdz = 0;
      const av = attr[i] & 15;
      const size = av < 5 ? 0 : 1;
      const alpha = 165 + (av % 4) * 28;
      let sh = ((attr[i] >> 4) + (g_frame >> 2)) & 15;
      const hh = (Math.imul(i, 1103515245) + 12345) >>> 0;
      const isStar = i >= STAR_START && i < STAR_START + N_TOPSTAR;
      const fl = flag[i];
      if (from === ST_TREE && (fl & F_GIFT)) {
        giftAdjust(i); fxv += adjDx; fyv += adjDy; fzv += adjDz; sh += adjBoost;
      }
      if (to === ST_TREE && (fl & F_GIFT)) {
        giftAdjust(i); tdx = adjDx; tdy = adjDy; tdz = adjDz; sh += adjBoost;
      }
      let psx, psy, tsx, tsy;
      if (from !== ST_TEXT && !(from === ST_TREE && isStar)) {
        const xr = fxv * ca - fzv * sa, zr = fxv * sa + fzv * ca;
        const s = 1 - zr * 0.00055;
        psx = CX + xr * s; psy = CY - (fyv + zr * 0.22) * s;
      } else {
        psx = CX + fxv; psy = CY - fyv;
      }
      if (to !== ST_TEXT && !(to === ST_TREE && isStar)) {
        const xv = tx[i] + tdx, yv = ty[i] + tdy, zv = tz[i] + tdz;
        const xr = xv * ca - zv * sa, zr = xv * sa + zv * ca;
        const s = 1 - zr * 0.00055;
        tsx = CX + xr * s; tsy = CY - (yv + zr * 0.22) * s;
      } else {
        tsx = CX + tx[i] + tdx; tsy = CY - ty[i] + tdy;
      }
      const sx = psx + (tsx - psx) * ease
        + (((hh & 1023) / 1023) - 0.5) * arc
        + (psx - CX) * burst;
      const sy = psy + (tsy - psy) * ease
        + ((((hh >>> 10) & 1023) / 1023) - 0.5) * arc
        + (psy - CY) * burst;
      sh = clamp15(sh);
      let arr, ci;
      if (colState === ST_TEXT) { arr = textShade; ci = c2[i]; }
      else if (fl & F_GIFT) { arr = giftShade; ci = c1[i]; }
      else if (colState !== ST_GROUND && (fl & F_DECO)) { arr = decoShade; ci = c1[i]; }
      else { arr = treeShade; ci = c1[i]; }
      addParticle(sx | 0, sy | 0, arr, (ci * 16 + sh) * 3, size, alpha);
    }
  }

  // ======================= 相机 / 视口 =======================
  const stageEl = document.getElementById('stage');
  const canvasEl = document.getElementById('scene');
  const hintEl = document.getElementById('hint');
  const palBtn = document.getElementById('palBtn');
  const loadingEl = document.getElementById('loading');
  const sctx = canvasEl.getContext('2d');
  const bgCanvas = document.createElement('canvas');
  let DPR = 1, viewW = 0, viewH = 0;
  const cam = { s: 1, x: 0, y: 0, visX0: 0, visX1: 960, visY0: 0, visY1: 720, compact: false };
  let layoutWasCompact = false;

  // 竖屏：把约 600 逻辑 px 宽的内容放大铺满屏幕宽度；横屏/桌面：整幅 960x720 居中
  function computeCam() {
    const w = viewW, h = viewH;
    const aspect = w / h;
    let s, x, y;
    if (aspect < 0.95) {
      s = Math.min(w * 0.94 / 600, h * 0.70 / 560);
      x = w / 2 - CX * s;
      y = h * 0.47 - 312 * s;
    } else {
      s = Math.min(w / BW, h / BH);
      x = (w - BW * s) / 2;
      y = (h - BH * s) / 2;
    }
    cam.s = s; cam.x = x; cam.y = y;
    cam.visX0 = -x / s; cam.visX1 = (w - x) / s;
    cam.visY0 = -y / s; cam.visY1 = (h - y) / s;
    cam.compact = aspect < 0.95 && (cam.visX1 - cam.visX0) < 905;
  }

  function measureView() {
    DPR = Math.min(window.devicePixelRatio || 1, 3);
    viewW = Math.max(1, stageEl.clientWidth || window.innerWidth);
    viewH = Math.max(1, stageEl.clientHeight || window.innerHeight);
    canvasEl.width = Math.max(1, Math.round(viewW * DPR));
    canvasEl.height = Math.max(1, Math.round(viewH * DPR));
    computeCam();
  }

  // ======================= 背景（缓存到离屏画布，resize 时重建） =======================
  function rgb(r, g, b) { return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')'; }
  function bgColorAt(t) {
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return [2 + 9 * t, 4 + 14 * t, 12 + 28 * t];
  }

  function buildBackground() {
    const w = viewW, h = viewH;
    bgCanvas.width = Math.max(1, Math.round(w * DPR));
    bgCanvas.height = Math.max(1, Math.round(h * DPR));
    const g = bgCanvas.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);

    // 深蓝到近黑夜空渐变
    const cTop = bgColorAt(cam.visY0 / BH), cBot = bgColorAt(cam.visY1 / BH);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, rgb(cTop[0], cTop[1], cTop[2]));
    grad.addColorStop(1, rgb(cBot[0], cBot[1], cBot[2]));
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    const brng = makeRng(0x51A7F00D);

    // 地面极淡暖金雾（融入夜色）
    {
      const gx = cam.x + CX * cam.s, gy = cam.y + (CY + 56) * cam.s;
      g.save();
      g.translate(gx, gy);
      g.scale(1, 0.165);
      const rad = Math.max(40, 300 * cam.s);
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, rad);
      rg.addColorStop(0, 'rgba(176,148,108,0.13)');
      rg.addColorStop(0.5, 'rgba(176,148,108,0.065)');
      rg.addColorStop(1, 'rgba(176,148,108,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(0, 0, rad, 0, TAU); g.fill();
      g.restore();
    }

    // 少量细小暖白星点
    const visW = cam.visX1 - cam.visX0;
    const visH = cam.visY1 - cam.visY0;
    const starH = Math.min(visH, 1400);
    const starN = Math.round(110 * (visW * starH) / (BW * BH));
    const starCols = [[255, 248, 232], [255, 238, 210], [226, 234, 248], [255, 244, 224]];
    for (let i = 0; i < starN; i++) {
      const lx = cam.visX0 + brng() * visW;
      const ly = cam.visY0 + brng() * starH * 0.94;
      const x = Math.round(cam.x + lx * cam.s), y = Math.round(cam.y + ly * cam.s);
      const c = starCols[(brng() * 4) | 0];
      const a = 0.36 + 0.58 * brng();
      const sz = brng() < 0.13 ? 2 : 1;
      g.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(2) + ')';
      g.fillRect(x, y, sz, sz);
    }

    // 很淡的粒子轮廓小月（纯离散淡金小点，无实心填充、无粗描边）
    let mx, my, mr;
    if (!cam.compact) {
      mx = cam.x + 796.8 * cam.s;
      my = cam.y + 108 * cam.s;
      mr = 11 * cam.s;
    } else {
      mx = w - Math.max(w * 0.13, 34);
      my = Math.max(h * 0.085, 54);
      mr = Math.max(8, 11 * cam.s);
    }
    const dotS = mr > 10 ? 1.4 : 1.15;
    for (let k = 0; k < 92; k++) {
      const a = (k / 92) * TAU;
      const jr = mr + (brng() * 2 - 1) * 1.2 * (mr / 11);
      const x = mx + jr * Math.cos(a), y = my + jr * Math.sin(a);
      g.fillStyle = 'rgba(246,224,176,' + (0.11 + 0.22 * brng()).toFixed(3) + ')';
      g.fillRect(x, y, dotS, dotS);
      if (k % 7 === 0) g.fillRect(x + (k % 2 ? 1 : -1), y, dotS, dotS);
    }
    for (let k = 0; k < 14; k++) {
      const a = brng() * TAU, rr = mr * (1.35 + brng() * 0.95);
      g.fillStyle = 'rgba(246,224,176,' + (0.045 + 0.09 * brng()).toFixed(3) + ')';
      g.fillRect(mx + rr * Math.cos(a), my + rr * Math.sin(a), 1, 1);
    }
  }

  // ======================= 纯白飘雪 + 星芒 =======================
  let snow = [], snowCount = 700, twinkles = [];
  const snowRng = makeRng(0x5EED2024);
  function initSnow() {
    const area = viewW * viewH;
    snowCount = Math.max(340, Math.min(920, Math.round(700 * area / (960 * 720))));
    snow = [];
    for (let i = 0; i < snowCount; i++) {
      snow.push({
        x: snowRng() * viewW,
        y: snowRng() * (viewH * 2) - viewH,
        r: 0.7 + snowRng() * 1.2,
        vy: 0.7 + snowRng() * 1.6,
        vx: -0.3 + snowRng() * 0.7,
        sw: 0.4 + snowRng() * 0.9,
        ph: snowRng() * TAU
      });
    }
    twinkles = [];
    for (let i = 0; i < 24; i++) {
      twinkles.push({ fx: snowRng(), fy: snowRng() * 0.68, ph: snowRng() * TAU });
    }
  }

  function drawSnowAndTwinkle(g) {
    g.fillStyle = 'rgba(255,255,255,0.95)';
    for (let i = 0; i < snow.length; i++) {
      const f = snow[i];
      const x = f.x | 0, y = f.y | 0;
      g.fillRect(x, y, 1, 1);
      if (f.r > 1.35) g.fillRect(x + 1, y + 1, 1, 1);
    }
    const sc = Math.max(0.75, Math.min(1.5, Math.min(viewW, viewH) / 720));
    g.fillStyle = 'rgba(255,250,238,0.9)';
    for (let i = 0; i < twinkles.length; i++) {
      const t = twinkles[i];
      const rr = 0.55 + 0.45 * Math.sin(g_t * 2.0 + t.ph);
      const len = Math.max(1, Math.round(rr * 2.2 * sc));
      const cx = Math.round(t.fx * viewW), cy = Math.round(t.fy * viewH * 0.72);
      g.fillRect(cx - len, cy, len * 2 + 1, 1);
      g.fillRect(cx, cy - len, 1, len * 2 + 1);
    }
  }

  // ======================= 祝福语：缓慢浮起、停留数秒后淡出 =======================
  function drawBlessings(g) {
    if (g_state !== ST_TREE && g_state !== ST_TEXT) return;
    for (let k = 0; k < GIFT_COUNT; k++) {
      const b = bless[k];
      if (b.age < 0 || b.age > 5.8 || b.n === 0) continue;
      let fade = (b.age - 0.55) / 0.95;
      if (fade < 0) fade = 0; else if (fade > 1) fade = 1;
      if (b.closing) {
        let cf = 1 - b.age / 0.8;
        if (cf < 0) cf = 0;
        fade *= cf;
      } else {
        let fo = (5.8 - b.age) / 1.4;
        if (fo < 0) fo = 0;
        if (fo < 1) fade *= fo;
      }
      if (fade <= 0.01) continue;
      const rise = Math.max(0, (b.age - 0.55) * 11);
      const scatter = (1 - fade) * 26;
      const idx = Math.min(15, Math.floor(11 + 4 * fade));
      const dxs = b.dx, dys = b.dy, cc = b.cc, n = b.n, bx = b.x0, by = b.y0;

      g.save();
      g.setTransform(DPR * cam.s, 0, 0, DPR * cam.s, DPR * cam.x, DPR * cam.y);

      // 柔和暗色衬底：祝福语飘在明亮树体前时依然清晰（随淡入淡出）
      {
        const rx = b.halfW + 44, ry = b.halfH + 24;
        g.save();
        g.translate(bx, by - rise);
        g.scale(1, ry / rx);
        const rg = g.createRadialGradient(0, 0, rx * 0.30, 0, 0, rx);
        rg.addColorStop(0, 'rgba(5,9,22,' + (0.42 * fade).toFixed(3) + ')');
        rg.addColorStop(0.62, 'rgba(5,9,22,' + (0.27 * fade).toFixed(3) + ')');
        rg.addColorStop(1, 'rgba(5,9,22,0)');
        g.fillStyle = rg;
        g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill();
        g.restore();
      }

      // 少量柔光点
      if (fade > 0.5) {
        g.globalAlpha = 0.15 * fade;
        g.fillStyle = 'rgb(255,216,160)';
        g.beginPath();
        for (let j = 0; j < n; j += 5) {
          const hh = (Math.imul(j, 1103515245) + 12345) >>> 0;
          const x = bx + dxs[j] + (((hh & 255) / 255) - 0.5) * scatter;
          const y = by - rise + dys[j] + ((((hh >>> 8) & 255) / 255) - 0.5) * scatter;
          g.rect(x - 2.1, y - 2.1, 4.2, 4.2);
        }
        g.fill();
      }
      // 暖白 / 浅金 两种粒子
      for (let c = 0; c < 2; c++) {
        const o = (c * 16 + idx) * 3;
        g.fillStyle = 'rgb(' + textShade[o] + ',' + textShade[o + 1] + ',' + textShade[o + 2] + ')';
        g.globalAlpha = fade;
        g.beginPath();
        for (let j = 0; j < n; j++) {
          if (cc[j] !== c) continue;
          const hh = (Math.imul(j, 1103515245) + 12345) >>> 0;
          const x = bx + dxs[j] + (((hh & 255) / 255) - 0.5) * scatter;
          const y = by - rise + dys[j] + ((((hh >>> 8) & 255) / 255) - 0.5) * scatter;
          g.rect(x - 0.95, y - 0.95, 1.9, 1.9);
        }
        g.fill();
      }
      g.restore();
    }
  }

  // ======================= 合成一帧 =======================
  function drawScene() {
    buf.fill(0);
    renderParticles();
    drawTopStarGlow();
    bctx.putImageData(bImg, 0, 0);

    sctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    sctx.globalAlpha = 1;
    sctx.imageSmoothingEnabled = true;
    sctx.drawImage(bgCanvas, 0, 0, viewW, viewH);
    sctx.drawImage(bufCanvas, cam.x, cam.y, BW * cam.s, BH * cam.s);
    drawSnowAndTwinkle(sctx);
    drawBlessings(sctx);
  }

  // ======================= 每帧更新 =======================
  function update(dt) {
    g_t += dt;
    g_frame++;
    if (g_state === ST_TREE) {
      g_angle = (g_angle + SPIN * dt) % TAU;
    } else {
      g_angle *= Math.pow(0.86, dt * 30);
      if (g_angle < 0.0005) g_angle = 0;
    }
    if (g_morphing && g_t - g_morphStart >= MORPH_SEC) {
      g_morphing = false;
      g_from = g_state;
      updateHint();
    }
    updateGiftScreen();

    const hoverK = 1 - Math.pow(0.75, dt * 30);
    for (let k = 0; k < GIFT_COUNT; k++) {
      const g = gifts[k];
      const target = (g_hoverGift === k && g_state === ST_TREE && !g_morphing) ? 1 : 0;
      g.hover += (target - g.hover) * hoverK;
      if (g.popT >= 0) {
        g.popT += dt;
        if (g.popT > 0.6) g.popT = -1;
      }
      if (g.openT >= 0) g.openT += dt;
    }
    for (let k = 0; k < GIFT_COUNT; k++) {
      const b = bless[k];
      if (b.age >= 0) {
        b.age += dt * (b.closing ? 3.5 : 1);
        if (b.age > 6.0) b.age = -1;
      }
    }
    const sdt = dt * 30;
    for (let i = 0; i < snow.length; i++) {
      const f = snow[i];
      f.y += f.vy * sdt;
      f.x += (f.vx + Math.sin(g_t * 1.4 + f.ph) * f.sw) * sdt;
      if (f.y > viewH + 8) { f.y = -8; f.x = snowRng() * viewW; }
      if (f.x < -12) f.x = viewW + 12;
      else if (f.x > viewW + 12) f.x = -12;
    }
    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 1) { lastFps = fpsFrames / fpsAccum; fpsFrames = 0; fpsAccum = 0; }
  }

  let lastNow = 0, fpsFrames = 0, fpsAccum = 0, lastFps = 60;
  function loop(now) {
    requestAnimationFrame(loop);
    if (!lastNow) lastNow = now;
    let dt = (now - lastNow) / 1000;
    lastNow = now;
    if (dt <= 0) dt = 0.001;
    if (dt > 0.08) dt = 0.08;
    update(dt);
    drawScene();
  }

  // ======================= 交互 =======================
  const tapWord = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ? '轻触' : '点击';
  let hintTexts = [];
  function updateHint() {
    if (!hintEl) return;
    if (!ready || g_morphing) { hintEl.style.opacity = '0'; return; }
    hintEl.textContent = hintTexts[g_state] || '';
    hintEl.style.opacity = '1';
  }

  function togglePal() {
    g_pal = (g_pal + 1) % 2;
    buildShades(g_pal);
    if (palBtn) palBtn.textContent = g_pal === 0 ? '配色：暖金圣诞' : '配色：粉金圣诞';
  }

  function closeAllGifts() {
    for (let k = 0; k < GIFT_COUNT; k++) {
      gifts[k].openT = -1;
      gifts[k].popT = -1;
      if (bless[k].age >= 0) bless[k].closing = true;
    }
    g_hoverGift = -1;
    canvasEl.style.cursor = 'default';
  }

  function onTap(lx, ly) {
    if (!ready) return;
    updateGiftScreen();
    const hit = hitTestGift(lx, ly);
    if (hit >= 0) { openGift(hit); return; }
    if (g_morphing) return;
    closeAllGifts();
    g_from = g_state;
    g_state = (g_state + 1) % 3;
    g_morphStart = g_t;
    g_morphing = true;
    updateHint();
  }

  function toLogical(clientX, clientY) {
    const r = canvasEl.getBoundingClientRect();
    return {
      x: (clientX - r.left - cam.x) / cam.s,
      y: (clientY - r.top - cam.y) / cam.s
    };
  }

  function bindEvents() {
    canvasEl.addEventListener('pointerdown', e => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      const p = toLogical(e.clientX, e.clientY);
      onTap(p.x, p.y);
    }, { passive: false });

    canvasEl.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      const p = toLogical(e.clientX, e.clientY);
      const h = hitTestGift(p.x, p.y);
      if (h !== g_hoverGift) {
        g_hoverGift = h;
        canvasEl.style.cursor = h >= 0 ? 'pointer' : 'default';
      }
    });

    canvasEl.addEventListener('pointerleave', e => {
      if (e.pointerType !== 'mouse') return;
      g_hoverGift = -1;
      canvasEl.style.cursor = 'default';
    });

    canvasEl.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('dblclick', e => e.preventDefault());

    window.addEventListener('keydown', e => {
      if (e.key === 'c' || e.key === 'C' || e.code === 'KeyC') togglePal();
    });

    if (palBtn) {
      palBtn.addEventListener('click', e => {
        e.preventDefault();
        togglePal();
      });
    }

    let rt = 0;
    const onResize = () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        if (!ready) return;
        measureView();
        buildBackground();
        initSnow();
        updateGiftScreen();
        if (cam.compact !== layoutWasCompact) {
          layoutWasCompact = cam.compact;
          buildTextSpots();
          mapTextTargets();
          buildBlessingSpots();
        }
      }, 90);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
  }

  // ======================= 启动 =======================
  async function loadFonts() {
    if (!document.fonts || !document.fonts.load) return;
    try {
      const p = Promise.all([
        document.fonts.load(TITLE_FS + 'px "XmasBrush"', '圣诞快乐'),
        document.fonts.load(EN_FS + 'px "XmasScript"', EN_STR)
      ]);
      await Promise.race([p, new Promise(res => setTimeout(res, 2200))]);
    } catch (err) { /* 字体失败则退回系统字体，不阻塞启动 */ }
  }

  async function boot() {
    await loadFonts();
    measureView();
    buildShades(0);
    layoutWasCompact = cam.compact;
    giftScale = cam.compact ? 1.42 : 1.0;
    buildBackground();
    buildTextSpots();
    initParticles();
    buildBlessingSpots();
    initSnow();
    updateGiftScreen();
    hintTexts = [
      tapWord + '画面，让星尘聚成一棵圣诞树',
      tapWord + '礼物盒拆开祝福 · ' + tapWord + '空白处变成文字',
      tapWord + '画面，让文字散回地面星尘'
    ];
    bindEvents();
    ready = true;
    loadingEl.classList.add('hide');
    setTimeout(() => { if (loadingEl && loadingEl.parentNode) loadingEl.parentNode.removeChild(loadingEl); }, 800);
    updateHint();
    requestAnimationFrame(loop);

    // 调试 / 自动化验证接口（不影响页面功能）
    window.__xmas = {
      get ready() { return ready; },
      togglePal,
      giftCss() {
        return gifts.map((g, k) => ({
          k,
          x: cam.x + g.scrX * cam.s,
          y: cam.y + g.scrY * cam.s,
          r: Math.max(g.scrR, 26 / cam.s) * cam.s,
          hover: g.hover, openT: g.openT, popT: g.popT
        }));
      },
      debug() {
        return {
          state: g_state, from: g_from, morphing: g_morphing, angle: g_angle, palette: g_pal,
          frame: g_frame, fps: lastFps, spotN, snow: snowCount,
          compact: cam.compact, cam: { s: cam.s, x: cam.x, y: cam.y },
          view: { w: viewW, h: viewH, dpr: DPR },
          giftScale, blessFS,
          boxes: { title: titleBox, en: enBox, hat: hatBox },
          bless: bless.map(b => ({ n: b.n, age: b.age, halfW: b.halfW, x0: b.x0, y0: b.y0, closing: b.closing })),
          gifts: gifts.map(g => ({ hover: g.hover, popT: g.popT, openT: g.openT, scrX: g.scrX, scrY: g.scrY, scrR: g.scrR }))
        };
      }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
