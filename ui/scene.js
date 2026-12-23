// Delivery pipeline as a pixel art map. The hero carries the task from your house to the
// Tech Lead's tower, the Engineer's forge, the QA's keep, the DevOps harbor and the Git chest.
// Between the tower and the forge there is a gate that only the user's approval opens.
// The road walked so far is bright and the rest is gray. When something is rejected, the path
// back to the forge opens, with slimes on it.
import { createWorld, el, tileKey, hashText, calm, T } from './world.js';
import { sprite, place, gate, iconFor, lookOf, COLORS, BIOMES } from './pixel.js';
import { shadow, brackets, halo } from './scene-history.js';
import { stepCategory } from '../shared/history-core.mjs';
import { supportLabel, workingAgents } from '../shared/fleet-core.mjs';
import { agentLabel } from '../shared/steps.mjs';

const MAX_ROWS = 4;
const BLOCK = 19; // tiles from one delivery to the next
const COLS = 23;
// where each place stands: the tile in front of its door
const SPOTS = [
  { key: 'home', x: 3, y: 6 },
  { key: 'plan', x: 10, y: 6 },
  { key: 'gate', x: 13, y: 6 },
  { key: 'build', x: 18, y: 6 },
  { key: 'test', x: 18, y: 15 },
  { key: 'ship', x: 11, y: 15 },
  { key: 'git', x: 3, y: 15 },
];
const GATE_X = 14; // the hero waits one tile before it
const BACK_X = 15; // column of the rework path
const STAGE_KEYS = ['plan', 'build', 'test', 'ship'];
const stageOf = (spot) => STAGE_KEYS.indexOf(spot.key);
const stopAt = (key) => SPOTS.findIndex((s) => s.key === key);
const GIT = stopAt('git');
const LABELS = ['Tech Lead', 'Engenheiro', 'QA', 'DevOps'];
// what each place does, in plain words (shown while it hasn't started yet)
const STAGE_JOB = ['Vai planejar', 'Vai programar', 'Vai testar', 'Vai enviar ao Git'];
const STAGE_DID = ['Planejou', 'Programou', 'Aprovou', 'Enviou'];

function fmtDur(ms) {
  if (!ms || ms < 0) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${s % 60}s` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
const line = (x0, y0, x1, y1) => {
  const out = [];
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) out.push({ x: x0 + Math.sign(x1 - x0) * i, y: y0 + Math.sign(y1 - y0) * i });
  return out;
};
// house → forge, around the corner, keep → chest
const TRAIL = [...line(3, 6, 21, 6), ...line(21, 7, 21, 15), ...line(20, 15, 3, 15)];
const BACK = [...line(BACK_X, 15, BACK_X, 6)];
const STOP = SPOTS.map((s) => TRAIL.findIndex((p) => p.x === s.x && p.y === s.y));

export function createScene(host, { onSelect, onFocusRow } = {}) {
  let detail = null;
  let selected = null;
  let focused = null;
  let userZoom = false;
  let now = null; // what to say about the current moment, from the app
  let places = '';
  let shape = ''; // what the camera was last framed for
  const rows = new Map(); // sid → { flow, top, hero, ... }

  const world = createWorld(host, {
    paint,
    pick,
    onClick(p) {
      if (!p) return onSelect?.(null);
      if (p.sid) onFocusRow?.(p.sid);
      if (p.kind === 'main') onSelect?.(p.sid);
      else if (p.kind === 'stage') onSelect?.({ sid: p.sid, key: p.key });
      else onSelect?.(p.id);
    },
    onLayout(why) {
      if (why === 'zoom') userZoom = true;
      frame(why !== 'zoom');
    },
  });

  // ---------------------------------------------------------------- data
  const stopOf = (run) => {
    if (!run) return 0;
    if (run.current === 'complete') return GIT;
    if (run.stages[0].status === 'stale' && run.stages[1].status === 'pending') return stopAt('plan'); // stopped halfway
    // between two stages the work has not entered the next one yet
    if (run.current === 'build' && run.stages[1].status === 'pending') return stopAt('gate');
    return Math.max(0, stopAt(run.current));
  };
  const mine = () => (now?.tone || '').includes('you');

  /** Tiles from one place to another; going back from the keep uses the rework path. */
  function route(from, to) {
    if (to >= from) return TRAIL.slice(STOP[from] + 1, STOP[to] + 1);
    const [build, test] = [stopAt('build'), stopAt('test')];
    if (from >= test && to === build) return [...line(SPOTS[from].x + (from > test ? 1 : -1), 15, BACK_X, 15), ...BACK.slice(1), ...line(BACK_X + 1, 6, SPOTS[build].x, 6)];
    return TRAIL.slice(STOP[to], STOP[from]).reverse();
  }
  function send(row, stop) {
    if (row.stop === stop) return;
    if (calm) (row.pos = { ...SPOTS[stop] }), (row.queue = []);
    else row.queue.push(...route(row.stop, stop));
    row.stop = stop;
  }

  function setProject(d, { state = null } = {}) {
    now = state;
    const changed = d?.id !== detail?.id || d?.flows[0]?.sid !== detail?.flows[0]?.sid;
    detail = d;
    if (changed) rows.clear(), (selected = null), (userZoom = false);
    const flows = (d?.flows || []).slice(0, MAX_ROWS);
    if (!flows.some((f) => f.sid === focused)) focused = flows[0]?.sid || null;
    for (const sid of rows.keys()) if (!flows.some((f) => f.sid === sid)) rows.delete(sid);
    flows.forEach((flow, i) => {
      const stop = stopOf(flow.run);
      if (!rows.has(flow.sid)) {
        const start = calm ? stop : Math.max(0, stop - 1);
        rows.set(flow.sid, { stop: start, pos: { x: SPOTS[start].x, y: SPOTS[start].y }, queue: [] });
      }
      const row = rows.get(flow.sid);
      Object.assign(row, { flow, top: i * BLOCK });
      send(row, stop);
    });
    drawMap();
    drawLabels();
    const stops = [...rows.values()].map((r) => r.stop).join();
    const framed = `${d?.id}:${flows[0]?.sid}:${flows.length}`;
    if (framed !== shape) frame(true);
    else if (stops !== places) frame(false); // follow the work to the other half of the map
    shape = framed;
    places = stops;
  }

  const resting = (flow) => flow.others.filter((id) => !workingAgents(detail?.agents || [], flow.sid).some((a) => a.id === id));
  const reworked = (run) => !!run && (run.reworks > 0 || run.stages[2].status === 'failed');

  function drawMap() {
    const path = new Set();
    const todo = new Set();
    const clear = new Set();
    for (const { flow, top, stop } of rows.values()) {
      TRAIL.forEach((p, i) => {
        path.add(tileKey(p.x, p.y + top));
        if (i > STOP[stop]) todo.add(tileKey(p.x, p.y + top));
      });
      if (reworked(flow.run)) for (const p of BACK) path.add(tileKey(p.x, p.y + top));
      for (let x = 0; x < COLS; x++) for (let y = 0; y < BLOCK - 1; y++) clear.add(tileKey(x, y + top));
    }
    world.setMap({ path, todo, clear, biome: hashText(detail?.name || detail?.id || '') % BIOMES.length, seed: hashText(detail?.id || ''), w: COLS * T, h: Math.max(1, rows.size) * BLOCK * T });
  }

  function drawLabels() {
    const list = [];
    for (const row of rows.values()) {
      const { flow, top, stop } = row;
      const run = flow.run;
      for (const a of crewOf(row)) list.push({ el: el('div', `fcard crewtag ${a.id === selected ? 'sel' : ''}`, a.name), above: false, x: a.x + 16, y: a.y + 35 });
      const here = flow.sid === focused ? SPOTS[stop].key : null;
      const card = (i, cls, parts, at) => {
        const c = el('div', `fcard ${cls}`);
        for (const [k, v] of parts) if (v) c.append(el('div', k, v));
        list.push({ el: c, above: true, x: SPOTS[i].x * T + 8, y: (SPOTS[i].y + top - 3) * T - 4, ...at });
      };
      const task = run ? `${run.task || 'Pipeline'}${flow.runs > 1 ? ` · execução ${flow.runs}` : ''}` : 'Sem pipeline';
      card(0, flow.status, [['n', 'Seu pedido'], ['s', task]]);
      STAGE_KEYS.forEach((key, i) => {
        const s = run ? run.stages[i] : { status: 'pending', attempts: 0 };
        let text = STAGE_JOB[i];
        if (s.status === 'active') text = s.step || 'Em andamento';
        else if (s.status === 'done') text = key === 'ship' && s.result ? s.result.split('\n').pop() : [STAGE_DID[i], fmtDur(s.dur)].filter(Boolean).join(' em ');
        else if (s.status === 'failed') text = s.by ? `${s.by}: reprovou` : ['Reprovou', fmtDur(s.dur)].filter(Boolean).join(' em ');
        else if (s.status === 'stale') text = 'Sem atividade';
        const meta = [s.attempts > 1 ? (key === 'build' ? `retrabalho ${s.attempts - 1}` : `${s.attempts}ª tentativa`) : null, s.skill ? `skill ${s.skill}` : null].filter(Boolean).join(' · ');
        const on = here === key;
        card(stopAt(key), `${s.status} ${s.agentStatus || ''} ${on ? `now ${mine() ? 'you' : ''}` : ''} ${selected && s.agentId === selected ? 'sel' : ''}`, [['tag', on ? `Agora: etapa ${i + 1} de 4` : null], ['n', s.label || LABELS[i]], ['s', text], ['m', meta]]);
      });
      const approved = run && run.stages[1].status !== 'pending';
      const wait = here === 'gate';
      card(0, wait ? `now ${mine() ? 'you' : ''}` : approved ? 'done' : 'pending', [['tag', wait && mine() ? 'Sua vez' : null], ['n', approved ? 'Você aprovou' : 'Você aprova o plano'], ['s', wait && mine() ? 'Responda no chat' : null]], { above: !!approved, x: GATE_X * T + 8, y: approved ? (SPOTS[1].y + top) * T - 12 : (SPOTS[1].y + top + 2) * T + 4 });
      const shipped = run?.stages[3].status === 'done';
      card(GIT, shipped ? 'now you soft' : 'pending', [['tag', shipped ? 'Agora é com você' : null], ['n', shipped ? 'Faça o merge' : 'Git: você faz o merge'], ['s', shipped ? 'PR aberto' : run?.status === 'blocked' ? 'Aguardando correção' : 'Aguardando DevOps'], ['m', flow.completed ? `${flow.completed} entrega${flow.completed > 1 ? 's' : ''} nesta sessão` : null]]);
      if (reworked(run)) {
        const failed = run.stages[2].status === 'failed';
        const text = !failed ? `Retrabalho ×${run.reworks}` : run.stages[1].status === 'active' ? 'Retrabalho em andamento' : `${run.stages[2].by || 'QA'}: reprovou`;
        card(2, `rework ${failed ? 'failed' : ''}`, [['n', text]], { above: false, x: 12 * T, y: (top + 8.2) * T });
      }
    }
    world.setLabels(list);
    if (now) world.say(now.title, now.text, now.meta, now.tone, now.extra?.());
    else world.say(null);
  }

  /** Agents working in a delivery and where each one stands: twice the size of the ones at rest. */
  function crewOf({ flow, top }) {
    const used = {};
    return workingAgents(detail?.agents || [], flow.sid).flatMap((a) => {
      const spot = SPOTS[a.stage ? stopAt(a.stage) : 0];
      const n = (used[spot.key] = (used[spot.key] ?? -1) + 1);
      if (n > 2) return [];
      const x = a.stage ? spot.x - 2.5 - n * 2.5 : spot.x - 2 + n * 2.5;
      return [{ ...a, x: Math.round(x * T), y: (spot.y + top + 1) * T + 2, look: lookOf(a), name: supportLabel(a.type) || (a.stage ? LABELS[STAGE_KEYS.indexOf(a.stage)] : agentLabel(a.type)) }];
    });
  }

  // ---------------------------------------------------------------- picking
  function pick(mx, my) {
    const x = Math.floor(mx / T);
    const y = Math.floor(my / T);
    for (const [sid, row] of rows) {
      const { flow, top } = row;
      const a = crewOf(row).find((c) => mx >= c.x && mx < c.x + 32 && my >= c.y && my < c.y + 34);
      if (a) return { kind: 'agent', id: a.id, tile: [a.x / T, a.y / T, 2, 2] };
      const i = SPOTS.findIndex((s) => Math.abs(x - s.x) <= 1 && y - top >= s.y - 3 && y - top <= s.y + 1);
      if (i === 0) {
        if (y - top === SPOTS[0].y + 1) {
          const id = resting(flow)[x - SPOTS[0].x + 1];
          if (id) return { kind: 'agent', id, tile: [x, y] };
        }
        return { kind: 'main', sid, tile: [SPOTS[0].x - 1, top + SPOTS[0].y - 3, 3, 3] };
      }
      if (stageOf(SPOTS[i] || {}) >= 0) return { kind: 'stage', sid, key: SPOTS[i].key, tile: [SPOTS[i].x - 1, top + SPOTS[i].y - 3, 3, 3] };
    }
    return null;
  }

  // ---------------------------------------------------------------- drawing
  function paint({ g, t, dt, hover }) {
    const beat = Math.floor(t * 4) % 2;
    for (const row of rows.values()) {
      const { flow, top } = row;
      const run = flow.run;
      const crew = crewOf(row);
      const here = SPOTS[row.stop].key;
      const tint = mine() ? 'm' : 'y';
      SPOTS.forEach((spot, i) => {
        if (spot.key === 'gate') {
          const y = (spot.y + top) * T - 8;
          g.drawImage(gate(!!run && run.stages[1].status !== 'pending'), GATE_X * T, y);
          if (here === 'gate') {
            halo(g, GATE_X * T + 1, y, 14, 32, t, tint);
            if (mine()) g.drawImage(sprite('alert'), GATE_X * T + 6, y - 14 - beat * 2);
          }
          return;
        }
        const k = stageOf(spot);
        const s = k >= 0 ? run?.stages[k] : null;
        const status = i === 0 ? 'done' : i === GIT ? (run?.stages[3].status === 'done' ? 'done' : 'pending') : s?.status || 'pending';
        const x = (spot.x - 1) * T;
        const y = (spot.y + top - 3) * T;
        const lit = status === 'done' || (status === 'active' && (beat || calm));
        g.drawImage(place(spot.key, status === 'pending' ? 'dim' : lit ? 'on' : 'off'), x, y);
        if (status === 'active' && spot.key === 'build')
          for (let k = 0; k < 3; k++) {
            const u = (t * 0.6 + k / 3) % 1;
            g.fillStyle = `rgba(240,240,248,${0.8 - u * 0.8})`;
            g.fillRect(x + 34 + Math.round(Math.sin(u * 6) * 2), y - Math.round(u * 14), 4, 4);
          }
        if (here === spot.key && i > 0) halo(g, x - 1, y - 1, 50, 50, t, i === GIT ? 'm' : tint);
        if (k >= 0 && (status === 'done' || status === 'failed')) flag(g, x + 45, y + 22, status === 'done' ? 'g' : 'r', beat);
        if (!s) return;
        // who works here and the last things they did
        const px = (spot.x - 2) * T;
        const py = (spot.y + top + 1) * T;
        const busy = crew.some((a) => a.stage === spot.key);
        if (status !== 'pending' && !busy) {
          shadow(g, px, py);
          g.drawImage(sprite(lookOf(detail.agents.find((a) => a.id === s.agentId) || { stage: spot.key }), 0), px, py);
        }
        (s.steps || []).slice(-4).forEach((st, k) => g.drawImage(sprite(st.st === 'error' || st.err ? 'error' : iconFor(st.cat || stepCategory(st.tool, st.step))), px + (busy ? 30 : 18) + k * 14, py + (busy ? 8 : 3)));
      });

      crew.forEach((a, k) => worker(g, a, t, k));
      resting(flow).slice(0, 3).forEach((id, k) => {
        const a = detail.agents.find((x) => x.id === id);
        if (!a) return;
        const x = (SPOTS[0].x - 1 + k) * T;
        const y = (SPOTS[0].y + top + 1) * T;
        shadow(g, x, y);
        g.drawImage(sprite('agent'), x, y);
      });
      if (flow.status === 'waiting') g.drawImage(sprite('alert'), SPOTS[0].x * T + 6, (SPOTS[0].y + top - 3) * T - 2 + beat);

      if (run?.stages[2].status === 'failed') for (const [k, y] of [8, 13].entries()) g.drawImage(sprite('slime'), BACK_X * T, (y + top) * T + Math.round(Math.sin(t * 5 + k * 2) * 2));

      // the hero, with the task over the head
      const next = row.queue[0];
      if (next) {
        const v = Math.max(5, row.queue.length) * dt;
        const dx = next.x - row.pos.x;
        const dy = next.y - row.pos.y;
        if (Math.hypot(dx, dy) <= v) (row.pos = { ...next }), row.queue.shift();
        else (row.pos.x += Math.sign(dx) * Math.min(v, Math.abs(dx))), (row.pos.y += Math.sign(dy) * Math.min(v, Math.abs(dy)));
      }
      const hx = Math.round(row.pos.x * T);
      const hy = Math.round((row.pos.y + top) * T) - 2;
      shadow(g, hx, hy);
      g.drawImage(sprite('hero', next ? 1 + (Math.floor(t * 8) % 2) : 0), hx, hy);
      if (run && run.status !== 'complete') g.drawImage(sprite('parcel'), hx + 4, hy - 8 + (next ? 0 : beat));
    }
    if (hover) brackets(g, ...hover.tile);
  }
  /** An agent at work: big, on a lit floor, stepping, with sparks and the tool in hand. */
  function worker(g, a, t, k) {
    const phase = Math.floor(t * 5 + k) % 2;
    const color = COLORS[a.status === 'waiting' ? 'm' : 'y'];
    g.fillStyle = color;
    g.globalAlpha = 0.28 + (calm ? 0 : 0.14 * Math.sin(t * 5 + k));
    g.fillRect(a.x - 4, a.y + 22, 40, 12);
    g.fillRect(a.x, a.y + 19, 32, 18);
    g.globalAlpha = 1;
    g.drawImage(sprite(a.look, calm ? 0 : 1 + phase), a.x, a.y - phase, 32, 32);
    if (a.status === 'waiting') return g.drawImage(sprite('alert'), a.x + 14, a.y - 11 - phase);
    for (let i = 0; i < 4 && !calm; i++) {
      const u = (t * 0.9 + i / 4 + k * 0.3) % 1;
      const side = i % 2 ? 33 + (i % 3) : -3 - (i % 3);
      g.fillStyle = color;
      g.fillRect(Math.round(a.x + side), Math.round(a.y + 26 - u * 24), u < 0.6 ? 2 : 1, u < 0.6 ? 2 : 1);
    }
  }
  function flag(g, x, y, color, beat) {
    g.fillStyle = COLORS.k;
    g.fillRect(x, y, 1, 26);
    g.fillRect(x + 1, y, 10, 8);
    g.fillStyle = COLORS[color];
    g.fillRect(x + 1, y + 1, 9 - beat, 6);
  }

  // ---------------------------------------------------------------- camera
  function frame(now) {
    if (!rows.size) return;
    const h = BLOCK * T;
    const row = rows.get(focused);
    if (!userZoom) {
      const r = world.ratio();
      const area = world.area();
      let z = Math.round(5 * r);
      // a slightly tall map may scroll; a cut one on the sides would hide places
      const min = Math.max(1, Math.ceil(1.6 * r)); // below this the names cover each other: scroll instead
      while (z > min && (COLS * T * z > area.w * r || h * z > area.h * r * 1.2)) z--;
      world.setZoom(z);
    }
    const fits = COLS * T * world.scale() <= world.area().w;
    const at = SPOTS[row?.stop || 0];
    const top = (row?.top || 0) * T;
    // too tall to fit: show the half where the work is
    const tall = h * world.scale() > world.area().h;
    world.lookAt(fits ? (COLS * T) / 2 : at.x * T + 8, top + (!fits ? (at.y - 2) * T : !tall ? h / 2 : at.y > 10 ? h : 0), now);
  }

  return {
    setProject,
    select(id) {
      selected = id;
      drawLabels();
    },
    focusRow(sid) {
      focused = sid;
      drawLabels();
    },
    setInset: world.setInset,
    recenter() {
      userZoom = false;
      frame(false);
    },
    setVisible: world.setVisible,
  };
}
