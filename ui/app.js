import { createScene } from './scene.js';
import { createHistoryScene } from './scene-history.js';
import { createState, apply, listProjects, projectDetail, startDemo, STAGES, supportLabel, userTurn, workingAgents } from '../shared/fleet-core.mjs';
import { parseTranscript, pipelineOf, historyFromLive, filterChats, groupChats, chatStatus, CHAT_STATUS, stepCategory, noTok, addTok, totalTok, fmtTokens } from '../shared/history-core.mjs';
import { demoTranscripts } from '../shared/history-demo.mjs';
import { KIND_PT, agentLabel } from '../shared/steps.mjs';
import { icon2d, lookOf } from './pixel.js';

const $ = (s) => document.querySelector(s);
const STATUS_PT = {
  running: 'Executando',
  thinking: 'Pensando',
  waiting: 'Aguardando você',
  error: 'Erro no último passo',
  idle: 'Ocioso',
  ready: 'Pronto',
  done: 'Concluído',
  stale: 'Sem atividade',
  ended: 'Encerrado',
};
const STAGE_PT = { pending: 'Aguardando', active: 'Em andamento', done: 'Concluído', failed: 'Reprovado', stale: 'Sem atividade' };
const RUN_PT = { running: 'Em andamento', complete: 'Entregue', blocked: 'Reprovado, aguardando correção', waiting: 'Aguardando próxima etapa' };
const STAGE_LABEL = { plan: 'Tech Lead', build: 'Engenheiro', test: 'QA', ship: 'DevOps' };
// what each stage does, in plain words
const STAGE_DESC = {
  plan: 'O scout mede complexidade, impacto e risco; o Tech Lead escreve o plano; com risco de segurança, há um portão extra. Depois, você aprova.',
  build: 'Segue o plano e faz as mudanças no código.',
  test: 'O QA confere cada item do plano, um revisor independente lê o diff e tudo é testado de novo com a versão atual da base.',
  ship: 'Envia as mudanças para o Git e abre o pedido de revisão (pull request). O merge é seu.',
};
/** Friendly name for a subagent: "Tech Lead" instead of "agent-fleet-3d:tech-lead". */
const agentName = (a) => supportLabel(a.type) || (a.stage ? STAGE_LABEL[a.stage] : agentLabel(a.type));
// all actions in a turn, including the ones its helper agents did
const turnActions = (t) => t.tools.length + t.agents.reduce((n, a) => n + (a.tools?.length || 0), 0);
const VERDICT_PT = { pass: 'Aprovou', fail: 'Reprovou' };
const verdictBy = (s) => `${s.by || 'QA'}: ${VERDICT_PT[s.verdict].toLowerCase()}`;
// short badge for the chat list, by chatStatus()
const BADGE = { waiting: ['waiting', 'sua vez'], working: ['running', 'trabalhando'], blocked: ['error', 'sua vez: barrado no QA'], error: ['error', 'terminou com erro'], shipped: ['thinking', 'entregue no Git'] };
const iconEl = (key, cls = '') => {
  const s = document.createElement('span');
  s.className = `ic c-${key} ${cls}`;
  s.innerHTML = icon2d(key);
  return s;
};
const iconKey = (cat) => (cat === 'delegate' ? 'agent' : cat);
const COUNT_PT = {
  read: ['leu 1 arquivo', 'leu # arquivos'],
  search: ['fez 1 busca no código', 'fez # buscas no código'],
  edit: ['editou 1 arquivo', 'editou # arquivos'],
  write: ['criou 1 arquivo', 'criou # arquivos'],
  exec: ['rodou 1 comando', 'rodou # comandos'],
  web: ['pesquisou 1 vez na web', 'pesquisou # vezes na web'],
  skill: ['consultou 1 skill', 'consultou # skills'],
  task: ['atualizou a lista de tarefas', 'atualizou a lista de tarefas'],
  mcp: ['usou 1 conector', 'usou # conectores'],
  other: ['fez mais 1 ação', 'fez mais # ações'],
};
/** "Leu 3 arquivos, editou 2 arquivos e rodou 1 comando." */
function actionSummary(tools) {
  const n = {};
  for (const t of tools) n[t.cat || 'other'] = (n[t.cat || 'other'] || 0) + 1;
  const parts = Object.keys(COUNT_PT).filter((k) => n[k]).map((k) => COUNT_PT[k][n[k] > 1 ? 1 : 0].replace('#', n[k]));
  if (!parts.length) return '';
  const txt = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' e ' + parts[parts.length - 1] : parts[0];
  return txt.charAt(0).toUpperCase() + txt.slice(1) + '.';
}
const secs = (ms) => (ms < 60000 ? `${Math.max(0.1, ms / 1000).toFixed(1).replace('.', ',')}s` : dur(ms));

const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('fleet:' + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('fleet:' + k, JSON.stringify(v));
    } catch {}
  },
};

const ui = {
  mode: 'connecting',
  chats: [],
  chatId: null,
  detail: null,
  detailSig: '',
  view: 'pipeline', // what is on screen; a chat that never ran the pipeline shows its history
  turn: null,
  sel: null, // pipeline selection: { type: 'agent', id } | { type: 'stage', sid, key }
  q: '',
  group: store.get('group', 'date'),
  show: store.get('show', 'all'),
  collapsed: new Set(store.get('collapsed', [])),
  routes: null,
  dirs: [],
};

// ------------------------------------------------------------------ scenes
const history = createHistoryScene($('#scene-history'), {
  onSelectTurn: (n) => selectTurn(n),
  onHover: (p, at) => showTip(p, at),
});
const pipeline = createScene($('#scene'), {
  onSelect: (s) => selectStage(s == null ? null : typeof s === 'string' ? { type: 'agent', id: s } : { type: 'stage', ...s }),
  onFocusRow: () => {},
});
pipeline.setVisible(false);

// ------------------------------------------------------------------ helpers
function ago(t) {
  if (!t) return '';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 10) return 'agora';
  if (s < 60) return `há ${s}s`;
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  if (s < 86400 * 7) return `há ${Math.round(s / 86400)} d`;
  return new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}
function dur(ms) {
  if (!ms || ms < 0) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${s % 60}s` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function button(cls, onClick, ...children) {
  const b = el('button', cls);
  b.type = 'button';
  b.onclick = onClick;
  b.append(...children);
  return b;
}
function item(child) {
  const li = el('li');
  li.append(child);
  return li;
}
function setConn(text, cls) {
  const c = $('#conn');
  c.textContent = text;
  c.className = 'conn ' + cls;
}
function pipeBar(stages, compact) {
  const bar = el('div', 'pipe' + (compact ? ' compact' : ''));
  STAGES.forEach((def, i) => {
    const seg = el('span', `seg ${stages[i] || 'pending'}`);
    seg.append(el('i'), el('span', null, def.label));
    bar.append(seg);
  });
  return bar;
}
const money = (v) => (v == null ? null : `US$ ${v.toFixed(2).replace('.', ',')}`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ------------------------------------------------------------------ tokens
const TOK_KINDS = [['in', 'Entrada nova'], ['out', 'Saída'], ['cw', 'Gravado no cache'], ['cr', 'Lido do cache']];
/** "1,2 mi tokens", or null when the chat has no usage on disk (live-only and demo sessions). */
const tokText = (k) => (totalTok(k) ? `${fmtTokens(totalTok(k))} tokens` : null);
/** The four kinds, in full numbers, for the hover text. */
const tokTitle = (k) => (totalTok(k) ? TOK_KINDS.map(([f, name]) => `${name}: ${(k[f] || 0).toLocaleString('pt-BR')}`).join('\n') : '');
/** What a request spent: the main conversation plus the agents it called. */
const turnTok = (t) => t.agents.reduce((sum, a) => addTok(sum, a.used), addTok(noTok(), t.tok));

/** Chat total, who spent it (Claude and each helper agent) and the four kinds of token. */
function tokenPanel(d) {
  const k = d.meta.tokens;
  const box = el('section', 'tokens');
  box.append(el('p', 'sub-h', 'Tokens gastos neste chat'));
  const total = el('p', 'tok-total');
  total.append(el('b', null, fmtTokens(totalTok(k.total))), document.createTextNode(` tokens em ${plural(k.calls, 'chamada ao modelo', 'chamadas ao modelo')}`));
  total.title = tokTitle(k.total);
  box.append(total);

  const dl = el('dl', 'tok-split');
  const row = (name, tok) => {
    const dd = el('dd', null, fmtTokens(totalTok(tok)));
    dd.title = tokTitle(tok);
    dl.append(el('dt', null, name), dd);
  };
  const agents = d.turns.flatMap((t) => t.agents.map((a) => ({ a, n: t.n }))).filter((x) => totalTok(x.a.used));
  row('Claude, na conversa principal', k.main);
  if (totalTok(k.agents)) row(agents.length ? plural(agents.length + (k.other?.n || 0), 'agente ajudante', 'agentes ajudantes') : 'Agentes ajudantes', k.agents);
  box.append(dl);

  const kinds = el('dl', 'tok-kinds');
  for (const [f, name] of TOK_KINDS) kinds.append(el('dt', null, name), el('dd', null, fmtTokens(k.total[f])));
  box.append(kinds);

  if (agents.length) {
    const det = el('details', 'tok-agents');
    det.open = !!ui.tokOpen;
    det.addEventListener('toggle', () => (ui.tokOpen = det.open));
    det.append(el('summary', null, 'Quanto cada agente gastou'));
    const ul = el('ul', 'agents');
    for (const { a, n } of agents.sort((x, y) => totalTok(y.a.used) - totalTok(x.a.used))) {
      const b = button('agent-btn tok-agent', () => selectTurn(n), iconEl(lookOf(a)), el('span', 'n', agentName(a)), el('span', 'k', fmtTokens(totalTok(a.used))), el('span', 's', `${a.desc || ''} · pedido nº ${n + 1}`));
      b.title = tokTitle(a.used);
      ul.append(item(b));
    }
    det.append(ul);
    box.append(det);
  }
  if (k.other && agents.length) box.append(el('p', 'hint', `Fora da lista: ${plural(k.other.n, 'agente', 'agentes')} sem ligação com um pedido deste chat, ${tokText(k.other.tok)}.`));
  box.append(el('p', 'how', 'O total soma tudo o que o modelo leu e escreveu em cada chamada, inclusive o cache. Cada ação mostra os tokens da chamada que a pediu; quando uma chamada pede várias ações, o valor é dividido igualmente entre elas.'));
  return box;
}

// ------------------------------------------------------------------ data: live server
async function getJSON(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

let pollTimer = null;
async function connectLive() {
  if (!location.protocol.startsWith('http')) return false;
  try {
    const h = await getJSON('/api/health');
    if (h.demo) return false;
    ui.mode = 'live';
    await refreshList();
    pollTimer = setInterval(refreshList, 5000);
    setInterval(refreshDetail, 3000);
    return true;
  } catch {
    return false;
  }
}
async function refreshList() {
  if (ui.mode !== 'live') return;
  try {
    const d = await getJSON('/api/chats');
    ui.chats = d.chats;
    ui.routes = d.routes;
    ui.dirs = d.dirs || [];
    render();
  } catch {
    setConn('Reconectando…', '');
  }
}
async function refreshDetail() {
  if (!ui.chatId) return;
  if (ui.mode === 'demo') return setDetail(demoDetail(ui.chatId));
  try {
    setDetail(await getJSON(`/api/chats/${encodeURIComponent(ui.chatId)}`));
  } catch {}
}

// ------------------------------------------------------------------ data: demo (no server)
let demo = null;
const DEMO_FAVS = [5, 1];
function startLocalDemo() {
  if (demo) return;
  clearInterval(pollTimer);
  ui.mode = 'demo';
  const now = Date.now();
  const parsed = demoTranscripts(now).map((t) => parseTranscript(t.lines, { subagents: t.subagents }));
  const state = createState();
  startDemo((ev) => apply(state, ev), { speed: 1.2 });
  demo = { parsed, state };
  const pull = () => {
    const now = Date.now();
    const live = [];
    for (const p of listProjects(state, now)) {
      const d = projectDetail(state, p.id, now);
      for (const f of d.flows) {
        const h = historyFromLive(d, f.sid);
        const crew = workingAgents(d.agents, f.sid, now);
        const status = crew.length && f.status !== 'waiting' ? 'running' : f.status;
        if (h) live.push({ ...h.meta, crew, live: status !== 'idle', status, step: f.step, _live: { pid: p.id } });
      }
    }
    // the demo has no desktop app to read: two chats stand in for the pinned ones
    ui.chats = [...live, ...parsed.map((p, i) => ({ ...p.meta, live: false, ...(DEMO_FAVS.includes(i) ? { fav: DEMO_FAVS.indexOf(i) } : {}) }))];
    ui.routes = state.routes;
    render();
    if (ui.chatId && live.some((c) => c.id === ui.chatId)) setDetail(demoDetail(ui.chatId));
  };
  pull();
  setInterval(pull, 1500);
}
function demoDetail(id) {
  const now = Date.now();
  const p = demo.parsed.find((x) => x.meta.id === id);
  if (p) return { meta: p.meta, turns: p.turns, pipeline: p.meta.pipeline ? pipelineOf(p.events, id, now, p.tokens) : null, live: false };
  const c = ui.chats.find((x) => x.id === id);
  if (!c?._live) return null;
  const d = projectDetail(demo.state, c._live.pid, now);
  const h = historyFromLive(d, id);
  return h ? { ...h, pipeline: { ...d, flows: d.flows.filter((f) => f.sid === id) }, crew: c.crew, live: c.live, status: c.status } : null;
}

// ------------------------------------------------------------------ list
function visibleChats() {
  return filterChats(ui.chats, { q: ui.q, show: ui.show });
}

function chatStages(c) {
  if (!c.pipeline) return null;
  if (c.pipelineStatus === 'complete') return STAGES.map(() => 'done');
  const at = STAGES.findIndex((s) => s.key === c.stageNow);
  const here = c.pipelineStatus === 'blocked' && !c.live ? 'failed' : c.live && !c.needsApproval ? 'active' : 'done';
  return STAGES.map((_, i) => (i < at ? 'done' : i === at ? here : 'pending'));
}

function renderList() {
  const box = $('#chats');
  const focusId = document.activeElement?.dataset?.cid;
  box.replaceChildren();
  const list = visibleChats();
  $('#count').textContent = ui.chats.length ? `${list.length} de ${plural(ui.chats.length, 'chat', 'chats')}` : '';
  if (!ui.chats.length) {
    const e = el('div', 'empty');
    e.append(el('p', null, ui.mode === 'live' ? 'Nenhum chat do Claude Code encontrado neste computador.' : 'Carregando chats…'));
    if (ui.mode === 'live' && ui.dirs.length === 0) e.append(el('p', 'hint', 'A pasta de histórico do Claude Code não foi encontrada. Use o Claude Code na aba Code ao menos uma vez.'));
    if (ui.mode !== 'demo') e.append(button(null, startLocalDemo, 'Ver demonstração'));
    box.append(e);
    return;
  }
  if (!list.length) {
    box.append(el('div', 'empty', 'Nenhum chat corresponde à busca e ao filtro.'));
    return;
  }
  if (ui.group === 'favorites' && !ui.chats.some((c) => c.fav != null)) box.append(el('p', 'hint pad', 'Nenhum favorito encontrado. Fixe um chat no app do Claude e ele aparece aqui em instantes.'));
  for (const g of groupChats(list, ui.group)) {
    const sec = el('section', 'group');
    const open = !ui.collapsed.has(g.key);
    if (ui.group !== 'none') {
      const h = button('group-h', () => {
        if (ui.collapsed.has(g.key)) ui.collapsed.delete(g.key);
        else ui.collapsed.add(g.key);
        store.set('collapsed', [...ui.collapsed]);
        renderList();
      });
      h.setAttribute('aria-expanded', String(open));
      h.append(el('span', 'chev', open ? '▾' : '▸'));
      if (ui.group === 'status') h.append(el('span', `dot ${(BADGE[g.key] || ['idle'])[0]}`));
      h.append(el('span', 'gname', g.label), el('span', 'gcount', String(g.chats.length)));
      if (g.sub) h.title = g.sub;
      sec.append(h);
    }
    if (open) {
      const ul = el('ul', 'chat-ul');
      for (const c of g.chats) {
        const row = el('div', 'row');
        row.append(el('span', 'name', c.title), el('span', 'when', ago(c.updated)));
        const meta = el('div', 'cmeta');
        const badge = BADGE[chatStatus(c)];
        if (badge) {
          const bd = el('span', `cstat ${badge[0]}`);
          bd.append(el('span', `dot ${badge[0]}`), document.createTextNode(badge[1]));
          if (ui.group !== 'status') meta.append(bd);
          else meta.append(el('span', `dot ${badge[0]}`));
        }
        if (ui.group !== 'project') meta.append(el('span', 'proj', c.project?.name || ''));
        if (c.branch && !badge) meta.append(el('span', 'branch', c.branch));
        meta.append(el('span', 'counts', plural(c.prompts, 'pedido', 'pedidos')));
        const parts = [row, meta];
        const st = chatStages(c);
        if (st) parts.push(pipeBar(st, true));
        if (c.crew?.length) parts.push(crewRows(c.crew));
        else if (c.live && c.step) parts.push(el('div', 'step', c.step));
        const b = button(`chat ${chatStatus(c)}`, () => selectChat(c.id), ...parts);
        b.dataset.cid = c.id;
        b.setAttribute('aria-current', String(c.id === ui.chatId));
        ul.append(item(b));
        if (c.id === focusId) queueMicrotask(() => b.focus());
      }
      sec.append(ul);
    }
    box.append(sec);
  }
}

// ------------------------------------------------------------------ who is working now
/** Compact lines for the chat list: face, name and what each agent is doing. */
function crewRows(crew) {
  const box = el('div', 'crew-rows');
  for (const a of crew.slice(0, 3)) {
    const r = el('div', 'crew-row');
    r.append(iconEl(lookOf(a)), el('b', null, agentName(a)), el('span', null, a.step || ''));
    box.append(r);
  }
  if (crew.length > 3) box.append(el('div', 'crew-row more', `e mais ${crew.length - 3}`));
  return box;
}
const clock = (since) => {
  const s = Math.max(0, Math.round((Date.now() - since) / 1000));
  return s < 3600 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
};
/** One card per agent for the dialogue box, with a running clock. */
function crewCards(crew) {
  const box = el('div', 'crew');
  for (const a of crew.slice(0, 4)) {
    const card = button(`crew-card ${a.status === 'waiting' ? 'waiting' : ''}`, () => {
      if (!hasPipeline()) return;
      if (ui.view !== 'pipeline') setView('pipeline');
      selectStage({ type: 'agent', id: a.id });
    });
    const time = el('span', 'time', clock(a.started));
    time.dataset.since = a.started;
    card.append(iconEl(lookOf(a)), el('span', 'n', agentName(a)), time, el('span', 's', a.step || 'Começando'), el('span', 'm', plural(a.tools || 0, 'ação feita', 'ações feitas')));
    box.append(card);
  }
  if (crew.length > 4) box.append(el('span', 'more', `e mais ${crew.length - 4} trabalhando`));
  return box;
}
setInterval(() => {
  for (const n of document.querySelectorAll('[data-since]')) n.textContent = clock(+n.dataset.since);
}, 1000);

// ------------------------------------------------------------------ detail
/** Where the chat is right now, for the hero's label and the dialogue box: whose turn it is and what is going on. */
function stateOf(d) {
  const listed = ui.chats.find((c) => c.id === d.meta.id);
  const flow = d.pipeline?.flows?.find((f) => f.run);
  const run = flow?.run || null;
  const crew = d.crew || [];
  const busy = crew.length > 0 || (d.status ? ['running', 'thinking'].includes(d.status) : !!(d.live || listed?.live));
  const turn = userTurn({ run, status: d.status, step: listed?.step, busy });
  const i = run ? STAGES.findIndex((s) => s.key === run.current) : -1;
  const stage = i >= 0 ? `Etapa ${i + 1} de 4: ${STAGES[i].label}` : null;
  if (turn) return { tone: turn.kind === 'merge' ? 'you soft' : 'you', label: 'Sua vez!', title: `Sua vez: ${turn.title}`, text: turn.text, meta: run?.task };
  if (crew.length) {
    const many = plural(crew.length, 'agente trabalhando agora', 'agentes trabalhando agora');
    return { tone: 'busy', label: many, title: [stage, many].filter(Boolean).join(' · '), extra: () => crewCards(crew) };
  }
  if (busy) return { tone: 'busy', label: 'Trabalhando agora', title: stage || 'Trabalhando agora', text: (run && run.stages[i]?.step) || listed?.step || 'O Claude está trabalhando', meta: 'Você não precisa fazer nada agora' };
  return { tone: 'end', label: 'Fim', title: 'Conversa encerrada', text: d.meta.lastPrompt || d.meta.title, meta: 'Nada pendente. Clique numa placa para ver um pedido.' };
}
function sigOf(d) {
  if (!d) return '';
  const last = d.turns[d.turns.length - 1];
  return [d.meta.id, d.status, JSON.stringify(d.crew || ''), JSON.stringify(stateOf(d)), d.turns.length, d.meta.tools, totalTok(d.meta.tokens?.total), last?.items.length, last?.end, d.live, JSON.stringify(d.pipeline?.flows?.[0]?.run?.stages?.map((s) => s.status + s.step) || '')].join('|');
}
function setDetail(d) {
  if (!d || d.meta?.id !== ui.chatId) return;
  const sig = sigOf(d);
  if (sig === ui.detailSig) return;
  ui.detailSig = sig;
  ui.detail = d;
  const state = stateOf(d);
  history.setHistory(d, { isLive: !!d.live, state });
  if (d.pipeline) pipeline.setProject(d.pipeline, { state });
  // each chat opens on its pipeline; the history is one click away
  if (ui.fresh) setView(hasPipeline() ? 'pipeline' : 'history');
  else if (ui.view === 'pipeline' && !hasPipeline()) setView('history');
  ui.fresh = false;
  renderStage();
}
const hasPipeline = () => !!ui.detail?.pipeline?.flows?.some((f) => f.run);

async function selectChat(id) {
  if (id === ui.chatId) return;
  ui.chatId = id;
  ui.fresh = true;
  ui.detail = null;
  ui.detailSig = '';
  ui.turn = null;
  ui.sel = null;
  history.selectTurn(null);
  render();
  await refreshDetail();
}
function selectTurn(n) {
  ui.turn = n;
  history.selectTurn(n);
  if (n == null) history.recenter();
  renderStage();
  const li = document.querySelector(`[data-turn="${n}"]`);
  li?.scrollIntoView({ block: 'nearest' });
}
function selectStage(sel) {
  ui.sel = sel;
  const f = ui.detail?.pipeline?.flows?.[0];
  let agentId = sel?.type === 'agent' ? sel.id : null;
  if (sel?.type === 'stage') agentId = f?.run?.stages.find((s) => s.key === sel.key)?.agentId || null;
  pipeline.select(agentId);
  renderStage();
}
function setView(v) {
  ui.view = v;
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === v));
  history.setVisible(v === 'history');
  pipeline.setVisible(v === 'pipeline');
  $('#legend-history').hidden = v !== 'history';
  $('#legend-pipeline').hidden = v !== 'pipeline';
  $('#tip').hidden = true;
  renderStage();
}

function renderTitle(d) {
  const m = d.meta;
  $('#p-name').textContent = m.title;
  const when = m.created ? new Date(m.created).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  $('#p-root').textContent = [m.project?.root || m.cwd, m.branch ? `branch ${m.branch}` : null, when ? `início ${when}` : null].filter(Boolean).join('   ');
  const chips = $('#p-chips');
  chips.replaceChildren();
  const chip = (cls, b, text) => {
    const ch = el('span', `chip ${cls}`);
    ch.append(el('b', null, String(b)), document.createTextNode(' ' + text));
    chips.append(ch);
    return ch;
  };
  const cs = CHAT_STATUS.find((x) => x.key === chatStatus({ ...m, live: d.live, status: d.status }));
  if (cs) chip(`st ${(BADGE[cs.key] || ['idle'])[0]}`, '●', cs.label.toLowerCase());
  chip('', m.prompts, m.prompts === 1 ? 'pedido seu' : 'pedidos seus');
  const acts = d.turns.reduce((n, t) => n + turnActions(t), 0);
  chip('', acts, acts === 1 ? 'ação' : 'ações');
  if (m.agents) chip('', m.agents, m.agents === 1 ? 'agente ajudante' : 'agentes ajudantes');
  if (m.errors) chip('error', m.errors, m.errors === 1 ? 'erro' : 'erros');
  if (totalTok(m.tokens?.total)) chip('', fmtTokens(totalTok(m.tokens.total)), 'tokens').title = tokTitle(m.tokens.total);
  if (m.cost != null) chip('', money(m.cost), '');
}

function renderHistoryDrawer(d) {
  const head = $('#d-head');
  const body = $('#d-body');
  head.replaceChildren();
  body.replaceChildren();
  const m = d.meta;
  head.append(
    el('h3', null, 'O que aconteceu neste chat'),
    el('p', null, `Você fez ${plural(m.prompts, 'pedido', 'pedidos')} e o Claude realizou ${plural(d.turns.reduce((n, t) => n + turnActions(t), 0), 'ação', 'ações')} para atender${m.agents ? `, com a ajuda de ${plural(m.agents, 'agente', 'agentes')}` : ''}.`),
    el('p', 'how', 'No mapa, cada placa é um pedido seu. Os itens na trilha mostram, em ordem, o que o Claude fez: ler um arquivo, editar, rodar um comando, pesquisar na web… As pessoas fora da trilha são agentes que ele chamou para ajudar. Clique numa placa para ver tudo o que aconteceu nele.'),
  );
  if (m.skills?.length) head.append(el('p', 'skills', `Skills (manuais de instruções) consultadas: ${m.skills.join(', ')}`));
  const ol = el('ol', 'turns');
  const sel = ui.turn ?? d.turns[d.turns.length - 1]?.n;
  for (const t of d.turns) {
    const li = el('li');
    li.dataset.turn = t.n;
    const on = t.n === sel;
    const errs = t.tools.filter((x) => x.err).length;
    const b = button('turn-btn' + (on ? ' on' : ''), () => selectTurn(t.n), el('span', 'tn', String(t.n + 1)), el('span', 'tp', t.prompt || '(início da conversa)'), el('span', 'tm', [plural(turnActions(t), 'ação', 'ações'), t.agents.length ? plural(t.agents.length, 'agente', 'agentes') : null, errs ? plural(errs, 'erro', 'erros') : null, tokText(turnTok(t)), ago(t.t)].filter(Boolean).join(' · ')));
    li.append(b);
    if (on) li.append(turnDetail(t));
    ol.append(li);
  }
  if (totalTok(m.tokens?.total)) body.append(tokenPanel(d), el('p', 'sub-h', 'Pedido a pedido'));
  body.append(ol);
}

function turnDetail(t) {
  const box = el('div', 'turn-detail');
  if (t.prompt) {
    box.append(el('p', 'sub-h', 'O que você pediu'));
    box.append(el('p', 'full-prompt', t.prompt));
  }
  if (t.tools.length) {
    const sum = actionSummary(t.tools);
    if (sum) box.append(el('p', 'summary', sum));
  }
  const spent = turnTok(t);
  if (totalTok(spent)) {
    const helpers = totalTok(spent) - totalTok(t.tok);
    const p = el('p', 'tok-line', `Este pedido gastou ${tokText(spent)}${helpers ? `: ${fmtTokens(totalTok(t.tok))} do Claude e ${fmtTokens(helpers)} dos agentes` : ''}.`);
    p.title = tokTitle(spent);
    box.append(p);
  }
  if (t.reply) {
    box.append(el('p', 'sub-h', 'O que o Claude respondeu'));
    box.append(el('p', 'reply', t.reply));
  }
  if (t.agents.length) {
    box.append(el('p', 'sub-h', t.agents.length > 1 ? 'Agentes que ajudaram' : 'Agente que ajudou'));
    const ul = el('ul', 'agents');
    for (const a of t.agents) {
      const st = a.verdict === 'fail' || a.err ? 'error' : a.end ? 'done' : 'running';
      const b = el('div', `agent-row ${st}`);
      b.append(iconEl(lookOf(a)), el('span', 'n', agentName(a)), el('span', 's', a.desc || ''));
      if (a.verdict) b.append(el('span', 's ' + a.verdict, VERDICT_PT[a.verdict]));
      else if (a.err) b.append(el('span', 's fail', `Deu erro: ${a.err}`));
      else if (a.result) b.append(el('span', 's', a.result));
      if (a.end && a.t) b.append(el('span', 'm', [plural(a.tools.length, 'ação', 'ações'), dur(a.end - a.t)].filter(Boolean).join(' em ')));
      else if (!a.end) b.append(el('span', 'm', 'Ainda trabalhando…'));
      if (totalTok(a.used)) {
        const k = el('span', 'm tok', `Gastou ${tokText(a.used)}${a.end ? '' : ' até agora'}`);
        k.title = tokTitle(a.used);
        b.append(k);
      }
      ul.append(item(b));
    }
    box.append(ul);
  }
  if (t.tools.length) {
    box.append(el('p', 'sub-h', 'O que o Claude fez, passo a passo'));
    box.append(stepList(t.tools.map((s) => ({ ...s, ms: s.end && s.t ? s.end - s.t : null }))));
  }
  return box;
}

/** Step list with an icon per action: what it did (bold), what kind of action it is and how long it took. */
function stepList(steps) {
  const tl = el('ol', 'steps');
  for (const s of steps) {
    const cat = s.cat || stepCategory(s.tool || s.name, s.step);
    const li = el('li', s.err || s.st === 'error' ? 'error' : s.st === 'running' ? 'running' : 'done');
    li.append(iconEl(s.err || s.st === 'error' ? 'error' : iconKey(cat)));
    const txt = el('div', 'txt');
    const m = el('div', 'm', [KIND_PT[cat] || 'Ação', s.st === 'running' ? 'agora' : null, s.ms != null ? secs(s.ms) : null, tokText(s.tok)].filter(Boolean).join(' · '));
    m.title = tokTitle(s.tok);
    txt.append(el('div', 't', s.step), m);
    if (s.err) txt.append(el('div', 'err', `Deu erro: ${s.err}`));
    li.append(txt);
    tl.append(li);
  }
  return tl;
}

// ----- pipeline drawer (same content as the project flow view)
function renderPipelineDrawer(det) {
  const head = $('#d-head');
  const body = $('#d-body');
  head.replaceChildren();
  body.replaceChildren();
  const back = () => button('back', () => selectStage(null), 'Voltar ao pipeline');
  if (ui.sel?.type === 'stage') {
    const f = det.flows[0];
    const s = f?.run?.stages.find((x) => x.key === ui.sel.key);
    const def = STAGES.find((x) => x.key === ui.sel.key);
    const h3 = el('h3', 'with-ic');
    h3.append(iconEl(def.key), document.createTextNode(def.label));
    head.append(back(), h3, el('p', null, STAGE_DESC[def.key]), el('p', 'how', `Situação: ${(s ? STAGE_PT[s.status] : 'Aguardando').toLowerCase()}${s?.dur && s.status !== 'pending' ? `, levou ${dur(s.dur)}` : ''}${totalTok(s?.used) ? `, gastou ${tokText(s.used)}` : ''}.`));
    const a = s?.agentId && det.agents.find((x) => x.id === s.agentId);
    if (!a) return body.append(el('p', 'hint pad', 'Esta etapa ainda não começou. Ela começa quando a etapa anterior terminar.'));
    if (s.history?.length > 1) {
      body.append(el('p', 'sub-h pad', 'Quem trabalhou nesta etapa'));
      const ul = el('ul', 'agents');
      const spentBy = (id) => tokText(det.agents.find((x) => x.id === id)?.used);
      s.history.forEach((h) => ul.append(item(button('agent-btn', () => selectStage({ type: 'agent', id: h.id }), el('span', `dot ${h.verdict === 'fail' ? 'error' : h.status}`), el('span', 'n', h.label), el('span', 's', [h.verdict ? (h.verdict === 'pass' ? 'aprovou' : 'reprovou') : STATUS_PT[h.status] || '', spentBy(h.id)].filter(Boolean).join(' · '))))));
      body.append(ul);
    }
    body.append(...agentTimeline(a));
    return;
  }
  if (ui.sel?.type === 'agent') {
    const a = det.agents.find((x) => x.id === ui.sel.id);
    if (a) {
      head.append(back(), el('h3', null, a.kind === 'main' ? 'Claude (coordenador)' : agentName({ stage: a.stage, type: a.type || a.label })), el('p', null, `${STATUS_PT[a.status] || a.status}: ${a.step}`));
      return body.append(...agentTimeline(a));
    }
  }
  head.append(
    el('h3', null, 'Pipeline de entrega'),
    el('p', null, 'Seu pedido passa por 4 lugares: na torre do Tech Lead, o risco é medido e o plano é escrito para você aprovar; na forja, o Engenheiro escreve o código; no castelo do QA, ele é testado, revisado e testado de novo com a base atual; no porto, o DevOps envia para o Git.'),
    el('p', 'how', 'Se algo for reprovado no castelo, o trabalho volta para o Engenheiro corrigir e é testado de novo. Clique num lugar para ver o que ela fez.'),
  );
  for (const f of det.flows) {
    if (!f.run) continue;
    const box = el('section', 'flow focus');
    const fh = el('div', 'flow-head static');
    fh.append(el('span', 'n', f.run.task || 'Execução'), el('span', 'pstatus ' + f.run.status, RUN_PT[f.run.status]));
    box.append(fh);
    const ol = el('ol', 'stages');
    for (const s of f.run.stages) {
      const meta = [STAGE_PT[s.status], s.dur && s.status !== 'pending' ? dur(s.dur) : null, s.attempts > 1 ? `${s.attempts} tentativas` : null, tokText(s.used)].filter(Boolean).join(', ');
      const b = button(`stage-btn ${s.status}`, () => selectStage({ type: 'stage', sid: f.sid, key: s.key }), iconEl(s.key), el('span', 'n', s.label), el('span', 'm', meta));
      if (totalTok(s.used)) b.title = tokTitle(s.used);
      if (s.status === 'pending') b.append(el('span', 's', STAGE_DESC[s.key]));
      if (s.status === 'active') b.append(el('span', 's', s.step || ''));
      if (s.key === 'test' && s.verdict) b.append(el('span', 's ' + s.verdict, verdictBy(s)));
      if (s.key === 'ship' && s.status === 'done' && s.result) b.append(el('span', 's', s.result.split('\n').pop()));
      ol.append(item(b));
      if (s.key === 'plan') ol.append(yourStep('Você aprova o plano', f.run.stages[1].status !== 'pending' ? 'done' : s.status === 'done' ? 'now' : 'pending'));
      if (s.key === 'ship') ol.append(yourStep('Você faz o merge', s.status === 'done' ? 'now' : 'pending'));
    }
    box.append(ol);
    if (f.run.reworks) box.append(el('p', 'hint', `O trabalho voltou para o Engenheiro corrigir ${f.run.reworks === 1 ? '1 vez' : `${f.run.reworks} vezes`}.`));
    if (f.runs > 1) box.append(el('p', 'hint', `Este chat passou pelo pipeline ${f.runs} vezes; a cena mostra a última.`));
    body.append(box);
  }
  const spent = ui.detail?.meta.tokens;
  if (totalTok(spent?.total)) {
    const p = el('p', 'hint tok-line', `Este chat já gastou ${tokText(spent.total)}: ${fmtTokens(totalTok(spent.main))} do Claude na conversa principal e ${fmtTokens(totalTok(spent.agents))} dos agentes. O detalhe por pedido e por agente está em Histórico.`);
    p.title = tokTitle(spent.total);
    body.append(p);
  }
}
/** A step of the pipeline that depends on the user. */
function yourStep(name, status) {
  const row = el('li', `your-step ${status}`);
  row.append(iconEl('hero'), el('span', 'n', name), el('span', 'm', { done: 'Feito', now: 'Sua vez', pending: 'Depois' }[status]));
  return row;
}
function agentTimeline(a) {
  const dl = el('dl', 'facts');
  const fact = (k, v) => v != null && v !== '' && dl.append(el('dt', null, k), el('dd', null, String(v)));
  fact('Quem é', a.kind === 'main' ? 'O Claude, coordenando o trabalho' : agentName({ stage: a.stage, type: a.type }));
  fact('Situação', STATUS_PT[a.status] || a.status);
  if (a.skill) fact('Skill consultada', a.skill);
  fact('Ações feitas', a.tools);
  if (totalTok(a.used)) {
    fact('Tokens gastos', `${fmtTokens(totalTok(a.used))}${a.kind === 'main' ? ' (só a conversa principal, sem os agentes)' : ''}`);
    dl.lastChild.title = tokTitle(a.used);
    fact('Por tipo', TOK_KINDS.filter(([f]) => a.used[f]).map(([f, name]) => `${name.toLowerCase()} ${fmtTokens(a.used[f])}`).join(' · '));
  }
  if (a.errors) fact('Erros', a.errors);
  fact('Começou', ago(a.started));
  if (a.result) fact('Resultado', a.result);
  const title = el('p', 'sub-h pad', 'Passo a passo (o mais recente primeiro)');
  return [dl, title, stepList([...a.steps].reverse().map((s) => ({ ...s, ms: s.dur })))];
}

function renderStage() {
  const d = ui.detail;
  $('#placeholder').hidden = !!d;
  $('#title').hidden = !d;
  $('#drawer').hidden = !d;
  $('#recenter').hidden = !d;
  $('#views').hidden = !(d && hasPipeline());
  $('#legend-history').hidden = !d || ui.view !== 'history';
  $('#legend-pipeline').hidden = !d || ui.view !== 'pipeline';
  if (!d) {
    if (ui.chatId) $('#placeholder').firstElementChild.textContent = 'Carregando o histórico…';
    return;
  }
  renderTitle(d);
  const inset = $('#drawer').offsetWidth + 24;
  const top = $('#title').offsetTop + $('#title').offsetHeight;
  history.setInset(inset, top);
  pipeline.setInset(inset, top);
  if (ui.view === 'pipeline' && d.pipeline) renderPipelineDrawer(d.pipeline);
  else renderHistoryDrawer(d);
}

function renderFooter() {
  if (ui.mode === 'live') setConn('Ao vivo', 'live');
  else if (ui.mode === 'demo') setConn('Demonstração', 'demo');
  const r = ui.routes;
  const box = $('#router-stats');
  box.replaceChildren();
  if (r && r.total) {
    const avg = r.injected ? Math.round(r.tokens / r.injected) : 0;
    box.append(document.createTextNode('Roteador de skills: '), el('strong', null, `${r.injected} de ${r.total}`), document.createTextNode(` prompts com skill, cerca de ${avg} tokens por sugestão`));
  }
}

function showTip(p, at) {
  const tip = $('#tip');
  if (!p || ui.view !== 'history') return (tip.hidden = true);
  tip.replaceChildren();
  if (p.kind === 'tool') {
    tip.append(el('b', null, p.tool.step), el('span', null, `${KIND_PT[p.tool.cat] || 'Ação'} · no seu pedido nº ${p.turn.n + 1}`));
    if (p.tool.err) tip.append(el('span', 'err', `Deu erro: ${p.tool.err}`));
  } else if (p.kind === 'agent') {
    const a = p.agent;
    tip.append(el('b', null, agentName(a)), el('span', null, a.desc || ''));
    if (a.verdict) tip.append(el('span', null, VERDICT_PT[a.verdict]));
  } else if (p.kind === 'turn') {
    tip.append(el('b', null, `Seu pedido nº ${p.turn.n + 1}`), el('span', null, (p.turn.prompt || '(início da conversa)').slice(0, 140)), el('span', null, 'Clique para ver os detalhes'));
  }
  tip.style.left = `${Math.min(at.x + 14, (tip.parentElement.clientWidth || 800) - 280)}px`;
  tip.style.top = `${at.y + 14}px`;
  tip.hidden = false;
}

let raf = 0;
function render() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    if (!ui.chatId && ui.chats.length && matchMedia('(min-width: 901px)').matches) {
      // open on a pipeline: one being worked on, then one that needs the user, then the latest
      const list = groupChats(visibleChats(), ui.group).flatMap((g) => g.chats);
      const withPipe = list.filter((c) => c.pipeline);
      const first = withPipe.find((c) => c.live) || withPipe.find((c) => chatStatus(c) === 'waiting') || withPipe[0] || list[0];
      if (first) selectChat(first.id);
    }
    const yours = ui.chats.filter((c) => chatStatus(c) === 'waiting').length;
    document.title = `${yours ? `(${yours}) ` : ''}Agent Fleet`;
    renderList();
    renderStage();
    renderFooter();
  });
}

// ------------------------------------------------------------------ legends (same sprites as the map)
function fillLegends() {
  const add = (box, key, text, cls = '') => {
    const sp = el('span', cls);
    sp.append(iconEl(key), document.createTextNode(text));
    box.append(sp);
  };
  const lh = $('#legend-history');
  for (const [k, t] of [['prompt', 'Seu pedido'], ['read', 'Leu arquivo'], ['search', 'Buscou no código'], ['edit', 'Editou'], ['write', 'Criou arquivo'], ['exec', 'Rodou comando'], ['web', 'Web'], ['skill', 'Skill'], ['mcp', 'Conector'], ['agent', 'Agente ajudante'], ['error', 'Deu erro']]) add(lh, k, t);
  const lp = $('#legend-pipeline');
  for (const [k, t] of [['plan', 'Tech Lead planeja'], ['build', 'Engenheiro programa'], ['test', 'QA testa'], ['ship', 'DevOps envia'], ['git', 'Git']]) add(lp, k, t);
  const sep = el('span', 'sep');
  lp.append(sep);
  for (const [c, t] of [['idle', 'falta'], ['running', 'agora'], ['thinking', 'concluído'], ['waiting', 'sua vez'], ['error', 'reprovado']]) {
    const sp = el('span');
    sp.append(el('i', `dot ${c}`), document.createTextNode(t));
    lp.append(sp);
  }
}
fillLegends();
// the dialogue box sits right above the legend, however many lines the legend needs
const legendSize = new ResizeObserver(() => {
  const h = Math.max(...[...document.querySelectorAll('.legend')].map((l) => l.offsetHeight));
  if (h) document.documentElement.style.setProperty('--legend-h', `${h}px`);
});
for (const l of document.querySelectorAll('.legend')) legendSize.observe(l);

// ------------------------------------------------------------------ controls
$('#filter').addEventListener('input', (e) => {
  ui.q = e.target.value;
  renderList();
});
$('#group').value = ui.group;
$('#show').value = ui.show;
$('#group').addEventListener('change', (e) => {
  ui.group = e.target.value;
  store.set('group', ui.group);
  renderList();
});
$('#show').addEventListener('change', (e) => {
  ui.show = e.target.value;
  store.set('show', ui.show);
  renderList();
});
for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => setView(b.dataset.view));
$('#recenter').addEventListener('click', () => (ui.view === 'pipeline' ? pipeline.recenter() : selectTurn(null)));
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (ui.view === 'pipeline' && ui.sel) selectStage(null);
});

const params = new URLSearchParams(location.search);
if (params.has('demo')) startLocalDemo();
else if (!(await connectLive())) startLocalDemo();
setInterval(() => {
  renderList();
  renderFooter();
}, 30000); // keep relative times fresh
render();
