// Every drawing of the dashboard, as original pixel art written in text: one character per
// pixel, looked up in COLORS. Sprites are shared by the map (canvas) and the panel (SVG).
export const COLORS = {
  k: '#1b1424', w: '#fcf8ec', s: '#f2bd94', S: '#b9704a', b: '#4468e0', B: '#22307c', r: '#e04038', R: '#8c1c28',
  g: '#46a84c', G: '#1f6a3a', l: '#a0e070', y: '#f8cc3c', Y: '#b87c14', o: '#ec7c2c', O: '#a04410', n: '#9c6030', N: '#5c3418',
  p: '#9c64dc', P: '#54308c', c: '#64d0ec', C: '#2478ac', a: '#b0b8c8', A: '#5c6480', m: '#f484b4', e: '#f4e0a8', E: '#c49c54',
};
const mirror = (rows) => rows.map((r) => r + [...r].reverse().join(''));
const blank = (n) => Array(n).fill('........');

// ------------------------------------------------------------------ people (left half; 1/2 clothes, 3/4 hat or hair, 5 boots)
const BODY = ['...kk111', '..k11111', '..ks1111', '..ks2222', '...k1111', '...k55k.', '...kkkk.'];
const ROBE = ['..kk1www', '..k111ww', '.ks1111w', '.ks11111', '..k11111', '..k22222', '..kkkkkk'];
const FACE = ['...k3sss', '...k3sks', '...kssss', '....kssS'];
const HEAD = {
  hair: ['........', '.....kkk', '....k333', '...k3333', '...k3333', ...FACE],
  mage: ['.......k', '......k3', '.....k33', '....k333', '..kk4444', '.k333333', '...kssks', '...kssww', '...kwwww'],
  smith: ['........', '........', '....kkkk', '...k3333', '..k33333', '..k44444', '...kssks', '...kssss', '...knnnn'],
  knight: ['.......4', '......k4', '....kkkk', '...k3333', '...k3333', '...k3333', '...kkkck', '...k3333', '....k333'],
  captain: ['........', '....kkkk', '...kwwww', '..kwwwwy', '..k33333', '...kkkkk', '...kssks', '...kssss', '....kssS'],
  hood: ['........', '.....kkk', '....k333', '...k3333', '..k33333', '..k33sss', '..k33sks', '...k3sss', '....k333'],
};
const LOOK = {
  hero: ['hair', BODY, { 1: 'b', 2: 'r', 3: 'o', 4: 'O', 5: 'N' }],
  agent: ['hair', BODY, { 1: 'c', 2: 'C', 3: 'n', 4: 'N', 5: 'N' }],
  plan: ['mage', ROBE, { 1: 'p', 2: 'P', 3: 'p', 4: 'y', 5: 'N' }],
  build: ['smith', BODY, { 1: 'o', 2: 'N', 3: 'y', 4: 'Y', 5: 'N' }],
  test: ['knight', BODY, { 1: 'a', 2: 'b', 3: 'a', 4: 'r', 5: 'A' }],
  ship: ['captain', BODY, { 1: 'B', 2: 'y', 3: 'B', 4: 'B', 5: 'N' }],
  scout: ['hood', BODY, { 1: 'E', 2: 'N', 3: 'n', 4: 'N', 5: 'N' }],
  security: ['knight', BODY, { 1: 'R', 2: 'y', 3: 'y', 4: 'r', 5: 'A' }],
  review: ['mage', ROBE, { 1: 'w', 2: 'a', 3: 'C', 4: 'w', 5: 'N' }],
  sync: ['hood', BODY, { 1: 'g', 2: 'G', 3: 'C', 4: 'C', 5: 'N' }],
};
const dress = (rows, look) => rows.map((r) => r.replace(/[1-5]/g, (d) => look[d]));
export const PEOPLE = Object.keys(LOOK);
/** 16x16 person. frame 0 = standing, 1 and 2 = steps. */
function person(name, frame = 0) {
  const [head, body, look] = LOOK[name];
  const rows = dress(mirror([...HEAD[head], ...body]), look);
  if (!frame) return rows;
  // lift one foot, then the other
  const cut = (r, left) => (left ? '........' + r.slice(8) : r.slice(0, 8) + '........');
  rows[15] = cut(rows[15], frame === 1);
  if (body === BODY) rows[14] = frame === 1 ? '...kkkk.' + rows[14].slice(8) : rows[14].slice(0, 8) + '.kkkk...';
  return rows;
}

// ------------------------------------------------------------------ items (12x12): one per kind of action
const ITEMS = {
  prompt: ['.kkkkkkkkkk.', 'knnnnnnnnnnk', 'kneeeeeeeenk', 'kneNNNNNeenk', 'kneeeeeeeenk', 'kneNNNNeeenk', 'kneeeeeeeenk', 'knnnnnnnnnnk', '.kkkkNNkkkk.', '....kNNk....', '....kNNk....', '....kkkk....'],
  read: ['..kkkkkkkk..', '.kbbbbbbbbk.', '.kbyyyyyybk.', '.kbbbbbbbbk.', '.kbyyyyybbk.', '.kbbbbbbbbk.', '.kbbbbbbbbk.', '.kbbbbbbbbk.', '.kkkkkkkkkk.', '.kwwwwwwwwk.', '.kBBBBBBBBk.', '..kkkkkkkk..'],
  search: ['...kkkk.....', '..kaaaak....', '.kaccccak...', 'kacwcccak...', 'kacccccak...', 'kacccccak...', '.kaccccak...', '..kaaaakk...', '...kkkknnk..', '........knnk', '.........kNk', '..........k.'],
  edit: ['.........kkk', '.......kkwwk', '......kwwwwk', '.....kwwwak.', '....kwwwak..', '...kwwwak...', '...kwwak....', '..kwakk.....', '..kyk.......', '.kyk........', '.kk.........', 'k...........'],
  write: ['.kkkkkkkkkk.', 'keEeeeeeeEek', '.kkkkkkkkkk.', '..keeeeeek..', '..keNNNNek..', '..keeeeeek..', '..keNNNeek..', '..keeeeeek..', '.kkkkkkkkkk.', 'keEeeeeeeEek', '.kkkkkkkkkk.', '............'],
  exec: ['.........kwk', '........kwwk', '.......kwak.', '......kwak..', '.....kwak...', '.kk.kwak....', '.kykwak.....', '..kyak......', '..knyyk.....', '.knkkyk.....', 'knk..kk.....', '.k..........'],
  web: ['...kkkkkk...', '..kccccggk..', '.kcwccggggk.', 'kcwccccggcck', 'kccggccccCCk', 'kcgggggccCCk', 'kccgggcccCCk', '.kccgccgCCk.', '..kccCCCCk..', '...kkkkkk...', '..kyyyyyyk..', '..kkkkkkkk..'],
  skill: ['.....kk.....', '....kwpk....', '...kwppPk...', '..kwpppPPk..', '.kwppppPPPk.', '.kppppppPPk.', '.kppppppPPk.', '..kppppPPk..', '...kpppPk...', '....kpPk....', '.....kk.....', '............'],
  task: ['....kkkk....', '.kkkkyykkkk.', '.kwwwwwwwwk.', '.kwgwNNNNwk.', '.kwwwwwwwwk.', '.kwgwNNNNwk.', '.kwwwwwwwwk.', '.kwrwNNNwwk.', '.kwwwwwwwwk.', '.kaaaaaaaak.', '.kkkkkkkkkk.', '............'],
  mcp: ['..kkkk......', '.kyyyyk.....', 'kyykkyyk....', 'kyk..kyk....', 'kyykkyyk....', '.kyyyyk.....', '..kyyk......', '..kyyk......', '..kyyykk....', '..kyyYYk....', '..kyykk.....', '..kkkk......'],
  other: ['....kkkk....', '..kkyyyykk..', '.kyywwyyYYk.', '.kywyyyyyYk.', 'kyywyyyyyYYk', 'kyywyyyyyYYk', 'kyyyyyyyyYYk', 'kyyyyyyyyYYk', '.kyyyyyyYYk.', '.kyyyyyYYYk.', '..kkYYYYkk..', '....kkkk....'],
  error: ['..kkkkkkkk..', '.kwwwwwwwwk.', 'kwwwwwwwwwwk', 'kwkkkwwkkkwk', 'kwkrkwwkrkwk', 'kwkkkwwkkkwk', 'kwwwwkkwwwwk', '.kwwwwwwwwk.', '..kwkwwkwk..', '..kwkwwkwk..', '...kkkkkk...', '............'],
  git: ['............', '.kkkkkkkkkk.', 'knnnnyynnnnk', 'knnnnyynnnnk', 'kNNNNyyNNNNk', 'kkkkkkkkkkkk', 'knnnkyyknnnk', 'knnnkyyknnnk', 'knnnnkknnnnk', 'kNNNNNNNNNNk', '.kkkkkkkkkk.', '............'],
};

// ------------------------------------------------------------------ scenery (16x16) and markers
const SCENERY = {
  tree: mirror(['.....kkk', '...kkggg', '..kgglgg', '.kgglggg', '.kglgggg', 'kggggggg', 'kgggggGg', 'kgGggggg', 'kGgggGgg', '.kGGgggG', '.kkGGGGG', '...kkkkk', '......kn', '......kn', '.....knN', '.....kkk']),
  pine: mirror(['.......k', '......kw', '.....kww', '....kwGG', '....kGGG', '...kwwGG', '..kwGGGG', '..kkGGGG', '...kwwGG', '..kwwGGG', '.kwGGGGG', 'kkGGGGGG', '.kkkkkkk', '......kn', '......kN', '......kk']),
  cactus: mirror(['......kk', '.....kgl', '.....kgg', '.kk..kgl', 'kglk.kgg', 'kggk.kgl', 'kglk.kgg', 'kgggkkgl', '.kgggggg', '..kkkkgg', '.....kgl', '.....kgg', '.....kgl', '.....kgg', '....kkkk', '........']),
  rock: mirror([...blank(5), '......kk', '....kkaa', '...kaawa', '..kaaaaa', '..kaaAaa', '.kaaaaaA', '.kAaaAAA', '.kAAAAAA', '..kkkkkk', ...blank(2)]),
  slime: mirror([...blank(5), '......kk', '....kkrr', '...krrrr', '..krrrrr', '..krwkrr', '..krwkrr', '.krrrrrr', '.krrrkkk', '.kRrrrrr', '.kRRRRRR', '..kkkkkk']),
  parcel: ['kkkkkkkk', 'knnyynnk', 'knnyynnk', 'kyyyyyyk', 'knnyynnk', 'kNNyyNNk', 'kkkkkkkk'],
  arrow: ['kkkkkkkkk', 'kyyyyyyyk', '.kyyyyyk.', '..kyyyk..', '...kyk...', '....k....'],
  alert: ['.kkk.', 'kwwwk', 'kwrwk', 'kwrwk', 'kwrwk', 'kwwwk', 'kwrwk', 'kwwwk', '.kkk.'],
};
export const SPRITES = { ...ITEMS, ...SCENERY };
/** Rows of any sprite: an item, a piece of scenery or a person (frame 0 to 2). */
export const spriteRows = (name, frame = 0) => (LOOK[name] ? person(name, frame) : SPRITES[name] || SPRITES.other);

/** Kind of action → item on the trail. */
export const iconFor = (cat) => (ITEMS[cat] ? cat : cat === 'delegate' ? 'agent' : 'other');

/** Which person an agent looks like. Support roles have their own look. */
export function lookOf(agent) {
  const t = String(agent?.type || '');
  if (/risk-scout/.test(t)) return 'scout';
  if (/security-gate/.test(t)) return 'security';
  if (/diff-reviewer/.test(t)) return 'review';
  if (/sync-gate/.test(t)) return 'sync';
  return LOOK[agent?.stage] ? agent.stage : 'agent';
}

/** Same sprite as SVG, for the legend and the side panel. */
const svgs = new Map();
export function icon2d(key, cls = '') {
  if (!svgs.has(key)) {
    const rows = spriteRows(key);
    let body = '';
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; ) {
        let n = 1;
        while (row[x + n] === row[x]) n++;
        if (row[x] !== '.') body += `<rect x="${x}" y="${y}" width="${n}" height="1" fill="${COLORS[row[x]]}"/>`;
        x += n;
      }
    });
    svgs.set(key, [rows[0].length, rows.length, body]);
  }
  const [w, h, body] = svgs.get(key);
  return `<svg class="ico ${cls}" viewBox="0 0 ${w} ${h}" width="${w > 12 ? 24 : 18}" height="${w > 12 ? 24 : 18}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
}

// ------------------------------------------------------------------ canvas side
export function makeCanvas(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  paint((color, x, y, rw = 1, rh = 1) => {
    g.fillStyle = COLORS[color] || color;
    g.fillRect(x, y, rw, rh);
  }, g);
  return c;
}
const cache = new Map();
const cached = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};
export const sprite = (name, frame = 0) =>
  cached(`s:${name}:${frame}`, () => {
    const rows = spriteRows(name, frame);
    return makeCanvas(rows[0].length, rows.length, (px) => rows.forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && px(ch, x, y))));
  });

// ---- places of the pipeline, 48x48, standing on the bottom edge
const brick = (px, x, y, w, h, base, line) => {
  px(base, x, y, w, h);
  for (let r = 0; r * 4 < h; r++) {
    px(line, x, y + r * 4 + 3, w, 1);
    for (let k = r % 2 ? 2 : 6; k < w; k += 8) px(line, x + k, y + r * 4, 1, Math.min(3, h - r * 4));
  }
};
const door = (px, x, y) => (px('k', x - 1, y - 1, 10, 13), px('n', x, y, 8, 12), px('N', x + 3, y, 1, 12), px('y', x + 6, y + 6));
const win = (px, x, y, lit) => (px('k', x - 1, y - 1, 7, 7), px(lit ? 'y' : 'B', x, y, 5, 5), px(lit ? 'w' : 'b', x, y, 2, 2));
const roof = (px, x, y, w, h, c, d) => {
  for (let i = 0; i < h; i++) {
    const inset = Math.round(((h - 1 - i) / h) * (w / 2 - 3));
    px('k', x + inset, y + i, w - inset * 2, 1);
    px(i % 3 === 2 ? d : c, x + inset + 1, y + i, w - inset * 2 - 2, 1);
  }
  px('k', x, y + h, w, 1);
};
const PLACES = {
  home(px, lit) {
    px('k', 7, 24, 34, 24), brick(px, 8, 24, 32, 23, 'e', 'E');
    roof(px, 3, 8, 42, 16, 'r', 'R');
    door(px, 20, 35), win(px, 11, 30, lit), win(px, 32, 30, lit);
    px('k', 33, 5, 7, 9), px('a', 34, 6, 5, 8);
  },
  plan(px, lit) {
    px('k', 12, 18, 24, 30), brick(px, 13, 18, 22, 29, 'a', 'A');
    roof(px, 8, 0, 32, 18, 'p', 'P');
    door(px, 20, 35), win(px, 21, 23, lit);
    px('y', 23, 7, 2, 6), px('y', 21, 9, 6, 2);
  },
  build(px, lit) {
    px('k', 4, 22, 40, 26), brick(px, 5, 22, 38, 25, 'n', 'N');
    px('k', 31, 2, 11, 18), brick(px, 32, 3, 9, 17, 'A', 'k');
    roof(px, 1, 12, 46, 10, 'o', 'O');
    px('k', 8, 29, 16, 18), px(lit ? 'o' : 'N', 9, 30, 14, 17), px(lit ? 'y' : 'k', 12, 37, 8, 10), px(lit ? 'w' : 'k', 14, 42, 4, 5);
    px('k', 28, 36, 13, 4), px('a', 29, 37, 11, 2), px('k', 32, 40, 5, 4), px('A', 33, 40, 3, 4), px('k', 30, 44, 9, 3);
  },
  test(px, lit) {
    for (const x of [2, 34]) {
      px('k', x, 8, 12, 40), brick(px, x + 1, 9, 10, 38, 'a', 'A');
      for (const m of [0, 5, 10]) px('k', x + m, 4, 3, 5), px('a', x + m + (m ? 0 : 1), 5, 2, 4);
      win(px, x + 4, 18, lit);
    }
    px('k', 13, 18, 22, 30), brick(px, 14, 19, 20, 28, 'a', 'A');
    for (const m of [14, 20, 26, 32]) px('k', m, 15, 3, 4);
    px('k', 18, 21, 12, 11), px('b', 19, 22, 10, 7), px('b', 21, 29, 6, 2), px('y', 23, 22, 2, 8), px('y', 20, 24, 8, 2);
    px('k', 18, 35, 12, 13), px('N', 19, 36, 10, 12);
    for (const m of [20, 23, 26]) px('a', m, 36, 1, 12);
    for (const m of [39, 43]) px('a', 19, m, 10, 1);
  },
  ship(px, lit) {
    px('k', 0, 26, 48, 22), px('C', 1, 27, 46, 20);
    for (const [x, y] of [[4, 30], [36, 32], [8, 40], [38, 42], [28, 45]]) px('c', x, y, 6, 1);
    px('n', 17, 40, 14, 8), px('N', 17, 43, 14, 1), px('N', 17, 47, 14, 1), px('k', 16, 40, 1, 8), px('k', 31, 40, 1, 8);
    px('k', 6, 28, 36, 3), px('k', 8, 31, 32, 3), px('k', 11, 34, 26, 3), px('n', 8, 28, 32, 3), px('N', 10, 31, 28, 3), px('N', 13, 34, 22, 2);
    for (const x of [14, 22, 30]) px(lit ? 'y' : 'k', x, 31, 3, 2);
    px('k', 23, 3, 3, 25), px('n', 24, 4, 1, 24);
    px('k', 9, 7, 30, 16), px('w', 10, 8, 28, 14), px('e', 10, 19, 28, 3), px('C', 21, 10, 7, 7), px('w', 23, 12, 3, 3);
    px('r', 26, 2, 7, 3);
  },
  git(px, lit) {
    px('k', 3, 36, 42, 12), px('a', 4, 37, 40, 4), px('A', 4, 41, 40, 6), px('k', 4, 41, 40, 1);
    if (lit) {
      for (const [x, y, h] of [[8, 4, 6], [24, 0, 7], [39, 5, 6], [15, 9, 4], [33, 9, 4]]) px('y', x, y, 1, h), px('w', x, y + 1, 1, 2);
      px('k', 10, 12, 28, 7), px('n', 11, 13, 26, 5), px('N', 11, 16, 26, 2);
      px('y', 13, 18, 22, 4), px('w', 16, 18, 3, 2), px('w', 27, 19, 3, 2);
    } else px('k', 10, 14, 28, 9), px('n', 11, 15, 26, 7), px('N', 11, 20, 26, 2), px('y', 14, 15, 3, 7), px('y', 31, 15, 3, 7);
    px('k', 10, 22, 28, 15), px('n', 11, 23, 26, 13), px('N', 11, 32, 26, 4), px('y', 14, 23, 3, 13), px('y', 31, 23, 3, 13);
    px('k', 21, 21, 6, 8), px('y', 22, 22, 4, 6), px('k', 23, 24, 2, 3);
  },
};
/** state: 'dim' (not started, in gray), 'on' (lights on) or 'off'. */
export const place = (name, state) =>
  cached(`p:${name}:${state}`, () =>
    makeCanvas(48, 48, (px, g) => {
      PLACES[name](px, state === 'on');
      if (state !== 'dim') return;
      const img = g.getImageData(0, 0, 48, 48);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.round((img.data[i] * 0.3 + img.data[i + 1] * 0.59 + img.data[i + 2] * 0.11) * 0.62 + 30);
        img.data.set([v, v, v + 6], i);
      }
      g.putImageData(img, 0, 0);
    })
  );

/** Barrier across the road, 16x32: closed until the user approves the plan. */
export const gate = (open) =>
  cached(`gate:${open}`, () =>
    makeCanvas(16, 32, (px) => {
      for (const y of [0, 22]) px('k', 4, y, 8, 10), px(open ? 'g' : 'm', 5, y + 1, 6, 8), px('w', 6, y + 2, 2, 2);
      if (open) return;
      px('k', 5, 10, 6, 12);
      for (let y = 10; y < 22; y++) px((y >> 1) % 2 ? 'w' : 'r', 6, y, 4, 1);
    })
  );

// ---- ground, 16x16 tiles in three regions
export const BIOMES = [
  { name: 'meadow', base: '#5cb450', tuft: '#3f9440', dirt: '#ecbc5c', dirtDark: '#b8843c', deco: ['tree', 'tree', 'tree', 'rock'], bloom: ['r', 'w', 'y'] },
  { name: 'desert', base: '#ecc878', tuft: '#cfa04c', dirt: '#cc7c3c', dirtDark: '#94501c', deco: ['cactus', 'cactus', 'rock', 'cactus'], bloom: ['w', 'E', 'E'] },
  { name: 'snow', base: '#dce8f4', tuft: '#a8c4dc', dirt: '#e4ac5c', dirtDark: '#a87030', deco: ['pine', 'pine', 'pine', 'rock'], bloom: ['c', 'w', 'w'] },
];
export const grassTile = (b, v) =>
  cached(`g:${b}:${v}`, () =>
    makeCanvas(16, 16, (px) => {
      const t = BIOMES[b];
      px(t.base, 0, 0, 16, 16);
      if (v === 1 || v === 4) for (const [x, y] of [[3, 4], [11, 10]]) px(t.tuft, x, y, 1, 2), px(t.tuft, x + 2, y, 1, 2), px(t.tuft, x + 1, y + 1);
      if (v === 2) for (const [x, y] of [[8, 3], [2, 12], [13, 7]]) px(t.tuft, x, y, 2, 1);
      if (v === 3) for (const [x, y, c] of [[4, 5, 0], [11, 11, 1]]) px(t.bloom[c], x - 1, y, 3, 1), px(t.bloom[c], x, y - 1, 1, 3), px(t.bloom[2], x, y);
    })
  );
/** sides: bit 1 north, 2 east, 4 south, 8 west = there is grass on that side. todo: road not walked yet, in gray. */
export const dirtTile = (b, sides, v, todo) =>
  cached(`d:${b}:${sides}:${v}:${todo}`, () =>
    makeCanvas(16, 16, (px, g) => {
      const cut = (x, y, w, h) => g.clearRect(x, y, w, h); // the grass below shows through
      const t = todo ? { ...BIOMES[b], ...(todo === 'night' ? { dirt: '#6c6c70', dirtDark: '#4c4c50' } : { dirt: '#b0b0b0', dirtDark: '#888888' }) } : BIOMES[b];
      px(t.dirt, 0, 0, 16, 16);
      for (const [x, y] of v ? [[4, 6], [10, 11]] : [[11, 5], [5, 12]]) px(t.dirtDark, x, y, 2, 1);
      for (let i = 0; i < 16; i++) {
        const bump = [0, 0, 1, 1, 0, 0, 0, 1][(i + v * 3) % 8];
        if (sides & 1) cut(i, 0, 1, 1 + bump), px(t.dirtDark, i, 1 + bump);
        if (sides & 4) cut(i, 15 - bump, 1, 1 + bump), px(t.dirtDark, i, 14 - bump);
        if (sides & 8) cut(0, i, 1 + bump, 1), px(t.dirtDark, 1 + bump, i);
        if (sides & 2) cut(15 - bump, i, 1 + bump, 1), px(t.dirtDark, 14 - bump, i);
      }
      for (const [need, x, y] of [[9, 0, 0], [3, 13, 0], [12, 0, 13], [6, 13, 13]]) if ((sides & need) === need) cut(x, y, 3, 3);
    })
  );
