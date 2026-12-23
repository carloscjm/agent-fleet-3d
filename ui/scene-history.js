// History of one chat as a trail through a pixel art map: a sign for each of your requests, an
// item on the ground for each action and, off the trail, the people Claude called to help.
// The hero stands where the chat is now; clicking a sign only moves the camera.
import { createWorld, el, tileKey, hashText, calm, T } from './world.js';
import { sprite, iconFor, lookOf, COLORS, BIOMES } from './pixel.js';
import { clip, agentLabel } from '../shared/steps.mjs';
import { supportLabel } from '../shared/fleet-core.mjs';

const MAX_ITEMS = 1500;
const STAGE_LABEL = { plan: 'Tech Lead', build: 'Engenheiro', test: 'QA', ship: 'DevOps' };
const STAGE_DONE = { plan: 'planejou a tarefa', build: 'escreveu o código', test: 'testou o resultado', ship: 'enviou para o GitHub' };
const STAGE_DOING = { plan: 'planejando', build: 'escrevendo o código', test: 'testando', ship: 'enviando para o GitHub' };
const GEM = { read: 'b', search: 'c', edit: 'w', write: 'e', exec: 'a', web: 'C', skill: 'p', task: 'g', mcp: 'y' };

export function createHistoryScene(host, { onSelectTurn, onHover } = {}) {
  let data = null;
  let live = false;
  let model = null;
  let chosen = null; // turn the user picked; null = where the chat is now
  let now = null; // { title, text, meta, tone, label }: what to say about the current moment
  let userZoom = false;
  const hero = { i: 0, to: 0 }; // position along the trail, in tiles

  const world = createWorld(host, {
    paint,
    pick: (x, y) => model?.spots.get(tileKey(Math.floor(x / T), Math.floor(y / T))) || null,
    onClick: (p) => p?.turn && onSelectTurn?.(p.turn.n, p),
    onHover,
    onLayout(why) {
      if (why === 'zoom') userZoom = true;
      if (data) build(true);
    },
  });

  const open = () => live || (now?.tone || '').includes('you');

  // ---------------------------------------------------------------- data → tiles
  function layout(h) {
    const area = world.area();
    const s = world.scale();
    const cols = Math.max(9, Math.min(40, Math.floor(area.w / s / T) - 2));
    const span = Math.min(cols - 1, Math.ceil(184 / (T * s))); // tiles an agent's name takes
    const nameRows = Math.ceil(46 / (T * s));

    let first = 0;
    for (let i = h.turns.length - 1, n = 0; i >= 0; i--) {
      n += h.turns[i].items.length;
      if (n > MAX_ITEMS) {
        first = i + 1;
        break;
      }
    }
    // rows of cells; each entry sits at `c` cells from where its row starts
    const rows = [{ list: [], agents: false }];
    let c = 0;
    const put = (entry, size) => {
      if (c + size > cols - 1) rows.push({ list: [], agents: false }), (c = 1);
      const row = rows[rows.length - 1];
      row.list.push({ ...entry, c: c + Math.floor((size - 1) / 2) });
      if (entry.kind === 'agent') row.agents = true;
      c += size;
    };
    for (const turn of h.turns.slice(first)) {
      put({ kind: 'turn', turn }, 2);
      for (const it of turn.items) put({ kind: it.kind, ref: it.ref, turn }, it.kind === 'agent' ? span : 1);
    }
    const lastCell = c;

    const m = { id: h.meta.id, trail: [], path: new Set(), todo: new Set(), clear: new Set(), spots: new Map(), signs: [], tools: [], agents: [] };
    const step = (x, y) => {
      m.trail.push({ x, y });
      m.path.add(tileKey(x, y));
    };
    let y = 2;
    rows.forEach((row, r) => {
      const at = (cell) => 1 + (r % 2 ? cols - 1 - cell : cell);
      const base = m.trail.length;
      const end = r === rows.length - 1 ? Math.min(cols - 1, lastCell) : cols - 1;
      for (let i = 0; i <= end; i++) step(at(i), y);
      for (const it of row.list) {
        const x = at(it.c);
        const i = base + it.c;
        if (it.kind === 'turn') {
          m.signs.push({ x, y: y - 1, i, turn: it.turn });
          const p = { kind: 'turn', turn: it.turn };
          m.spots.set(tileKey(x, y - 1), p).set(tileKey(x, y), p);
        } else if (it.kind === 'tool') {
          m.tools.push({ x, y, i, tool: it.ref });
          m.spots.set(tileKey(x, y), { kind: 'tool', tool: it.ref, turn: it.turn });
        } else {
          m.agents.push({ x, y: y + 2, i, agent: it.ref });
          m.path.add(tileKey(x, y + 1)).add(tileKey(x, y + 2));
          m.spots.set(tileKey(x, y + 2), { kind: 'agent', agent: it.ref, turn: it.turn });
          for (let dx = -3; dx <= 3; dx++) for (let dy = 1; dy <= 3 + nameRows; dy++) m.clear.add(tileKey(x + dx, y + dy));
        }
      }
      if (r === rows.length - 1 && open()) {
        // the road goes on, in gray: there is more to come
        for (let k = 1, x = at(end), ty = y; k <= 5; k++) {
          if (end + k <= cols - 1) x = at(end + k);
          else ty++;
          m.path.add(tileKey(x, ty));
          m.todo.add(tileKey(x, ty));
          m.clear.add(tileKey(x - 1, ty)).add(tileKey(x + 1, ty));
        }
      }
      for (let x = 0; x <= cols + 1; x++) for (const dy of [-1, 1]) m.clear.add(tileKey(x, y + dy));
      const height = 3 + (row.agents ? 2 + nameRows : 0);
      if (r < rows.length - 1) for (let k = 1; k < height; k++) step(at(end), y + k);
      y += height;
    });
    m.w = (cols + 2) * T;
    m.h = y * T;
    m.count = m.signs.length + m.tools.length + m.agents.length;
    m.seed = hashText(h.meta.id);
    // every project is a region of its own
    m.biome = hashText(h.meta.project?.name || h.meta.cwd || '') % BIOMES.length;
    return m;
  }

  function build(keepPlace) {
    const before = model;
    const scale = world.scale();
    if (!userZoom) {
      // the biggest zoom that shows the whole trail, never below two CSS pixels per map pixel
      const r = world.ratio();
      const area = world.area();
      const min = Math.max(1, Math.ceil((area.w > 420 ? 2 : 1.5) * r));
      for (let z = Math.round(4 * r); z >= min; z--) {
        world.setZoom(z);
        model = layout(data);
        if (model.h * world.scale() <= area.h && model.trail.length > 1) break;
      }
    } else model = layout(data);
    world.setMap(model);

    const cards = model.agents.map(({ x, y, agent: a }) => {
      const doing = !a.end && a.live;
      const support = supportLabel(a.type);
      const sub = a.stage
        ? a.verdict === 'fail' ? 'reprovou: volta para o Engenheiro' : a.verdict === 'pass' ? 'aprovou o resultado' : support ? (doing ? 'trabalhando' : 'terminou') : doing ? STAGE_DOING[a.stage] : STAGE_DONE[a.stage]
        : clip(a.desc || 'agente ajudante', 34);
      const card = el('div', `fcard ${a.verdict === 'fail' || a.err ? 'failed' : doing ? 'active' : 'done'}`);
      card.append(el('div', 'n', support || (a.stage ? STAGE_LABEL[a.stage] : agentLabel(a.type))), el('div', 'm', sub));
      return { el: card, x: x * T + 8, y: (y + 1) * T + 8 };
    });
    const target = model.trail.length - 1;
    const end = model.trail[target];
    if (now) {
      const c = el('div', `fcard now ${now.tone}`);
      c.append(el('div', 'n', now.label));
      cards.push({ el: c, above: true, x: end.x * T + 8, y: end.y * T - 6 });
    }
    world.setLabels(cards);

    hero.to = target;
    // a new layout moves the tiles, so the hero cannot keep an old position
    if (calm || !before || before.id !== model.id) hero.i = calm ? target : Math.max(0, target - 14);
    else if (before.trail.length !== model.trail.length || keepPlace) hero.i = Math.min(hero.i, model.trail.length - 1);
    if (!before || before.id !== model.id || keepPlace || scale !== world.scale()) focus(true);
    else if (chosen == null && model.signs.length > before.signs.length) focus(); // a new request: follow the hero
    announce();
  }

  // ---------------------------------------------------------------- selection
  const selection = () => (chosen == null ? null : model?.signs.find((s) => s.turn.n === chosen)) || null;
  function focus(jump) {
    const s = selection() || model?.trail[model.trail.length - 1];
    if (s) world.lookAt(s.x * T + 8, s.y * T + 8, jump);
  }
  function announce() {
    const t = selection()?.turn;
    if (!t) return now ? world.say(now.title, now.text, now.meta, now.tone, now.extra?.()) : world.say(null);
    const n = t.tools.length;
    const did = n ? `O Claude fez ${n} ${n === 1 ? 'ação' : 'ações'}` : t.agents.length ? 'O Claude' : 'Só respondeu, sem usar ferramentas';
    const called = t.agents.length ? ` ${n ? 'e ' : ''}chamou ${t.agents.length} ${t.agents.length > 1 ? 'agentes' : 'agente'}` : '';
    world.say(t.prompt ? `Seu pedido nº ${t.n + 1}` : 'Começo do chat', t.prompt || 'O Claude trabalhou antes do primeiro pedido', did + called);
  }

  // ---------------------------------------------------------------- drawing
  function paint({ g, t, dt, x: vx, y: vy, w: vw, h: vh, hover }) {
    if (!model) return;
    const seen = (o) => o.x * T > vx - 48 && o.x * T < vx + vw + 48 && o.y * T > vy - 48 && o.y * T < vy + vh + 48;
    const beat = Math.floor(t * 4) % 2;
    for (const o of model.tools) if (seen(o)) g.drawImage(sprite(o.tool.err ? 'error' : iconFor(o.tool.cat)), o.x * T + 2, o.y * T + 2);
    const sel = selection();
    for (const s of model.signs) {
      if (!seen(s)) continue;
      g.drawImage(sprite('prompt'), s.x * T + 2, s.y * T + 4);
      if (s === sel) g.drawImage(sprite('arrow'), s.x * T + 3, s.y * T - 5 - beat);
    }
    for (const o of model.agents) {
      if (!seen(o)) continue;
      const a = o.agent;
      const doing = !a.end && a.live;
      const x = o.x * T;
      const y = o.y * T;
      shadow(g, x, y);
      g.drawImage(sprite(lookOf(a), doing ? 1 + beat : 0), x, y);
      if (a.verdict === 'fail' || a.err) g.drawImage(sprite('slime'), x + 17, y - beat);
      // the last things this agent did, as small gems
      const last = a.tools.slice(-8);
      last.forEach((tl, i) => {
        const gx = x + 8 - last.length * 3 + i * 6;
        g.fillStyle = COLORS.k;
        g.fillRect(gx, y + 17, 5, 5);
        g.fillStyle = COLORS[tl.err ? 'r' : GEM[tl.cat] || 'Y'];
        g.fillRect(gx + 1, y + 18, 3, 3);
      });
    }

    // the hero walks to the end of the trail, where the chat is; faster when it is far away
    const gap = hero.to - hero.i;
    const walking = Math.abs(gap) > 0.02;
    if (walking) {
      const v = Math.max(6, Math.abs(gap) * 2.5) * dt;
      hero.i = calm || Math.abs(gap) <= v ? hero.to : hero.i + Math.sign(gap) * v;
    }
    const a = model.trail[Math.floor(hero.i)];
    const b = model.trail[Math.ceil(hero.i)] || a;
    if (!a) return;
    const f = hero.i % 1;
    const hx = Math.round((a.x + (b.x - a.x) * f) * T);
    const hy = Math.round((a.y + (b.y - a.y) * f) * T) - 3;
    shadow(g, hx, hy);
    g.drawImage(sprite('hero', walking ? 1 + (Math.floor(t * 8) % 2) : 0), hx, hy);

    if (open()) halo(g, hx, hy + 1, 16, 16, t, (now?.tone || '').includes('you') ? 'm' : 'y');
    if (hover) for (const [k, p] of model.spots) if (p === hover) return brackets(g, ...k.split(',').map(Number));
  }

  return {
    setHistory(h, { isLive = false, state = null } = {}) {
      now = state;
      const same = model && h && model.id === h.meta.id;
      data = h;
      live = isLive;
      if (!same) userZoom = false;
      if (h) build(false);
    },
    selectTurn(n) {
      chosen = n;
      if (!model) return;
      focus();
      announce();
    },
    setInset: world.setInset,
    /** Back to where the chat is now. */
    recenter() {
      userZoom = false;
      chosen = null;
      if (data) build(true);
    },
    setVisible: world.setVisible,
  };
}

export function shadow(g, x, y) {
  g.fillStyle = 'rgba(20,14,30,0.35)';
  g.fillRect(x + 3, y + 14, 10, 2);
}
/** Blinking frame that marks where the flow is. */
export function halo(g, x, y, w, h, t, color) {
  const out = calm ? 3 : 2 + Math.round((Math.sin(t * 5) + 1) * 1.5);
  const [l, u, r, b] = [x - out, y - out, x + w + out, y + h + out];
  for (const [c, k] of [['k', 1], [color, 0]]) {
    g.fillStyle = COLORS[c];
    for (const [cx, cy, sx, sy] of [[l, u, 0, 0], [r, u, 1, 0], [l, b, 0, 1], [r, b, 1, 1]]) {
      const n = Math.round(w / 3);
      g.fillRect(cx - sx * n - k, cy - sy * 2 - k, n + k * 2, 2 + k * 2);
      g.fillRect(cx - sx * 2 - k, cy - sy * n - k, 2 + k * 2, n + k * 2);
    }
  }
}
export function brackets(g, x, y, w = 1, h = 1) {
  g.fillStyle = COLORS.w;
  const [l, t, r, b] = [x * T - 1, y * T - 1, (x + w) * T, (y + h) * T];
  for (const [cx, cy, sx, sy] of [[l, t, 0, 0], [r, t, -4, 0], [l, b, 0, -4], [r, b, -4, -4]]) g.fillRect(cx + sx, cy, 5, 1), g.fillRect(cx, cy + sy, 1, 5);
}
