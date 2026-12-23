#!/usr/bin/env node
// Delivery state and signals for the pipeline. Zero dependencies, no model calls.
//   node delivery.mjs <command> --dir .agent-pipeline/<slug> [options]
// state.json (in the pipeline folder) says where the delivery is, so it can be resumed, and refuses steps
// out of order. ~/.agent-fleet/signals.jsonl gets one line per delivery: what the scout predicted and what
// happened. Signals are only recorded; nothing here changes the criteria.
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync, renameSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, basename } from 'node:path';
import { HOME } from '../telemetry/common.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const CRITERIA = JSON.parse(readFileSync(join(here, 'criteria.json'), 'utf8'));
export const SIGNALS = join(HOME, 'signals.jsonl');
const DIMS = Object.keys(CRITERIA.risco);
const RANK = { 'nao-avaliado': -1, baixo: 0, medio: 1, alto: 2 };
const VERDICT_FILE = { qa: 'QA.md', review: 'REVIEW.md', sync: 'SYNC.md' };
const STEPS = ['plan', 'security', 'build', 'qa', 'review', 'sync', 'ship'];

const fail = (msg) => {
  throw new Error(msg);
};
const read = (dir, f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : null);
const sha = (s) => createHash('sha1').update(s).digest('hex');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
const tryGit = (cwd, ...args) => {
  try {
    return git(cwd, ...args).trim();
  } catch {
    return null;
  }
};
const list = (out) => (out || '').split('\0').filter(Boolean);

// --- state -----------------------------------------------------------------
export function load(dir) {
  const raw = read(dir, 'state.json');
  return raw ? JSON.parse(raw) : fail(`Sem state.json em ${dir}. Rode "start" antes.`);
}
function save(dir, st) {
  st.updated = new Date().toISOString();
  writeFileSync(join(dir, 'state.json'), JSON.stringify(st, null, 2) + '\n');
  return st;
}

export function defaultBase(cwd) {
  const head = tryGit(cwd, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD');
  return [head, 'origin/main', 'origin/master', 'main', 'master'].find((r) => r && tryGit(cwd, 'rev-parse', '--verify', '--quiet', `${r}^{commit}`)) || null;
}
// entries ending in "/" are nested repositories or worktrees, never files of this delivery
const untracked = (cwd) => list(tryGit(cwd, 'ls-files', '--others', '--exclude-standard', '-z')).filter((f) => !f.endsWith('/'));
const hashOf = (cwd, f) => {
  try {
    return sha(readFileSync(join(cwd, f)));
  } catch {
    return null; // deleted
  }
};
function snapshot(path, base) {
  const root = tryGit(path, 'rev-parse', '--show-toplevel') || fail(`Não é um repositório git: ${path}`);
  let ref = base || defaultBase(root) || fail(`Branch base não encontrada em ${root}. Informe --base.`);
  // a local "main" goes stale: retest against the remote one whenever it exists
  if (tryGit(root, 'rev-parse', '--verify', '--quiet', `refs/remotes/origin/${ref}`)) ref = `origin/${ref}`;
  if (!tryGit(root, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`)) fail(`Base inexistente em ${root}: ${ref}`);
  const dirty = [...list(tryGit(root, 'diff', '--name-only', '--no-renames', '-z', 'HEAD')), ...untracked(root)];
  return { path: root, base: ref, start: git(root, 'rev-parse', 'HEAD').trim(), dirty: Object.fromEntries(dirty.map((f) => [f, hashOf(root, f)])) };
}

export function start(dir, { task, kind = 'feature', repo = process.cwd(), base } = {}) {
  if (existsSync(join(dir, 'state.json'))) {
    const st = load(dir);
    if (!['delivered', 'dropped'].includes(st.status)) return { ...st, resumed: true };
    // same slug, finished delivery: keep it aside and start a new one
    let n = 1;
    while (existsSync(`${resolve(dir)}-encerrada-${n}`)) n++;
    renameSync(dir, `${resolve(dir)}-encerrada-${n}`);
  }
  if (!task) fail('Informe --task.');
  if (!['feature', 'bug'].includes(kind)) fail('--kind é feature ou bug.');
  const first = snapshot(repo, base);
  mkdirSync(dir, { recursive: true });
  exclude(dir);
  const now = new Date().toISOString();
  return save(dir, {
    v: 1, slug: basename(resolve(dir)), task, kind, criteria: CRITERIA.version, status: 'running', step: 'scout', started: now,
    repos: [first], scores: null, initial: null, changes: [], approved: null,
    begun: true, failed: null, passes: {}, reworks: 0, left: CRITERIA.maxReworks, verdicts: [], unpredicted: { qa: [], review: [] },
  });
}

/** Keeps the pipeline folder out of git without changing tracked files (works in worktrees too). */
function exclude(dir) {
  const p = tryGit(dir, 'rev-parse', '--git-path', 'info/exclude');
  if (!p || tryGit(dir, 'check-ignore', '-q', join(resolve(dir), 'state.json')) !== null) return;
  const file = resolve(dir, p);
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, '\n.agent-pipeline/\n');
}

export function removeRepo(dir, { path }) {
  const st = load(dir);
  const root = tryGit(path || fail('Informe --path.'), 'rev-parse', '--show-toplevel') || path;
  const rest = st.repos.filter((r) => r.path !== root);
  if (rest.length === st.repos.length) fail(`Repositório não registrado: ${root}`);
  if (!rest.length) fail('A entrega precisa de pelo menos um repositório. Registre o outro antes.');
  st.repos = rest;
  return save(dir, st);
}

export function addRepo(dir, { path, base }) {
  const st = load(dir);
  const r = snapshot(path || fail('Informe --path.'), base);
  if (!st.repos.some((x) => x.path === r.path)) st.repos.push(r);
  return save(dir, st);
}

// --- scout -----------------------------------------------------------------
/** Reads the JSON block of SCOUT.md, checks it and applies the fixed floors. */
export function parseScout(md) {
  const m = String(md || '').match(/```json\s*\n([\s\S]*?)\n```/);
  if (!m) fail('SCOUT.md sem o bloco ```json.');
  let d;
  try {
    d = JSON.parse(m[1]);
  } catch (e) {
    fail(`JSON inválido no SCOUT.md: ${e.message}`);
  }
  const check = (name, x) => {
    if (!x || !CRITERIA.grades.includes(x.nota)) fail(`Nota inválida em ${name}: use ${CRITERIA.grades.join(', ')}.`);
    if (!x.porque) fail(`Falta "porque" em ${name}.`);
    if (['medio', 'alto'].includes(x.nota) && !x.evidencia?.length) fail(`Falta "evidencia" em ${name}.`);
  };
  check('complexidade', d.complexidade);
  check('impacto', d.impacto);
  for (const k of DIMS) check(`risco.${k}`, d.risco?.[k]);
  const places = d.impacto.lugares;
  if (!Array.isArray(places) || !places.length || places.some((p) => typeof p !== 'string' || !p.trim())) fail('impacto.lugares precisa listar os arquivos ou pastas que devem mudar.');
  const pisos = d.pisos || [];
  for (const p of pisos) if (!CRITERIA.pisos[p]) fail(`Piso desconhecido: ${p}. Use ${Object.keys(CRITERIA.pisos).join(', ')}.`);
  const scores = { complexidade: d.complexidade.nota, impacto: d.impacto.nota, risco: Object.fromEntries(DIMS.map((k) => [k, d.risco[k].nota])) };
  for (const p of pisos) scores.risco[CRITERIA.pisos[p]] = 'alto';
  return { scores, pisos, places: places.map(cleanPlace), paths: d.caminhos || [] };
}
const cleanPlace = (p) => p.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/:\d+(-\d+)?$/, '').replace(/\/?\*+$/, '/');

export function scout(dir) {
  const st = load(dir);
  if (st.initial) fail('As notas já foram registradas. Para mudar uma nota, use "grade".');
  const s = parseScout(read(dir, 'SCOUT.md'));
  Object.assign(st, { scores: s.scores, initial: structuredClone(s.scores), pisos: s.pisos, places: s.places, paths: s.paths, step: 'plan', begun: false });
  return save(dir, st);
}

/** What the scores ask from the rest of the pipeline. */
export function demands(scores) {
  const r = scores.risco;
  const high = DIMS.filter((k) => r[k] === 'alto');
  const unknown = DIMS.filter((k) => r[k] === 'nao-avaliado');
  const worst = DIMS.reduce((w, k) => (RANK[r[k]] > RANK[w] ? r[k] : w), 'nao-avaliado');
  return {
    risco: worst,
    naoAvaliado: unknown,
    // unknown complexity or security is treated as high: in doubt, the stricter path
    plano: { alto: 'completo', 'nao-avaliado': 'completo', medio: 'normal', baixo: 'curto' }[scores.complexidade],
    seguranca: ['alto', 'nao-avaliado'].includes(r.seguranca),
    regressao: { alto: 'completa', 'nao-avaliado': 'completa', medio: 'partes ligadas', baixo: 'ponto alterado' }[scores.impacto],
    rollback: worst === 'alto' || worst === 'medio',
    protecoes: high.map((k) => ({ dimensao: k, protecao: CRITERIA.risco[k].protecao })),
  };
}

/** Only the user changes a grade; a fixed floor cannot be lowered. */
export function grade(dir, { axis, to, why }) {
  const st = load(dir);
  if (!st.scores) fail('Ainda não há notas do scout.');
  if (!CRITERIA.grades.includes(to)) fail(`Nota inválida: ${to}.`);
  if (!why) fail('Informe --why.');
  const dim = axis?.startsWith('risco.') ? axis.slice(6) : null;
  if (dim ? !DIMS.includes(dim) : !['complexidade', 'impacto'].includes(axis)) fail(`Eixo inválido: ${axis}.`);
  const floor = dim && st.pisos.find((p) => CRITERIA.pisos[p] === dim);
  if (floor && to !== 'alto') fail(`Piso fixo: ${floor} é sempre risco alto.`);
  const from = dim ? st.scores.risco[dim] : st.scores[axis];
  if (dim) st.scores.risco[dim] = to;
  else st.scores[axis] = to;
  st.changes.push({ t: new Date().toISOString(), axis, from, to, why });
  replan(st); // the plan was written for the old grades
  return save(dir, st);
}

// --- steps -----------------------------------------------------------------
function replan(st) {
  Object.assign(st, { approved: null, passes: {}, failed: null, secured: false, status: 'running', step: 'plan', begun: false });
}
const hashFile = (dir, f) => (read(dir, f) ? sha(read(dir, f)) : null);

/** What to do now, from the state and the files: enough to resume after an interruption. */
export function nextOf(dir, st = load(dir)) {
  if (st.status === 'blocked') return 'user-decision';
  if (st.status !== 'running') return 'none';
  if (!st.scores) return 'scout';
  if (!st.approved || st.approved.plan !== hashFile(dir, 'PLAN.md')) {
    if (st.step === 'plan' && (!st.begun || hashFile(dir, 'PLAN.md') === st.before)) return 'plan';
    if (demands(st.scores).seguranca && !(st.secured && read(dir, 'SECURITY.md'))) return 'security';
    return 'approval';
  }
  if (st.step === 'build') return st.begun && hashFile(dir, 'IMPLEMENTATION.md') !== st.before ? 'qa' : 'build';
  const file = VERDICT_FILE[st.step];
  return file && st.begun && readVerdict(read(dir, file)) ? `verdict ${st.step}` : st.step;
}

export function approve(dir) {
  const st = load(dir);
  const plan = read(dir, 'PLAN.md') || fail('Não há PLAN.md para aprovar.');
  if (!st.scores) fail('Faltam as notas do scout.');
  if (!['running', 'blocked'].includes(st.status)) fail(`Entrega ${st.status}.`);
  if (demands(st.scores).seguranca && !(st.secured && read(dir, 'SECURITY.md'))) fail('Falta o SECURITY.md: a segurança pede o portão antes da aprovação.');
  Object.assign(st, { approved: { t: new Date().toISOString(), plan: sha(plan) }, status: 'running', left: CRITERIA.maxReworks, passes: {}, step: 'build', begun: false });
  return save(dir, st);
}

export function begin(dir, step) {
  const st = load(dir);
  if (!STEPS.includes(step)) fail(`Etapa desconhecida: ${step}. Use ${STEPS.join(', ')}.`);
  // a blocked delivery can be replanned; anything else waits for a new approval
  if (st.status !== 'running' && !(st.status === 'blocked' && step === 'plan')) fail(`Entrega ${st.status}: o usuário decide como seguir.`);
  const need = (ok, msg) => ok || fail(msg);
  need(st.scores, 'Registre as notas do scout antes.');
  if (step === 'plan') {
    replan(st);
    st.before = hashFile(dir, 'PLAN.md');
  }
  if (step === 'security') {
    need(read(dir, 'PLAN.md'), 'Falta o PLAN.md.');
    st.secured = true;
  }
  if (['build', 'qa', 'review', 'sync', 'ship'].includes(step)) {
    need(st.approved, 'O usuário ainda não aprovou o plano.');
    need(sha(read(dir, 'PLAN.md') || '') === st.approved.plan, 'O PLAN.md mudou depois da aprovação: peça uma nova.');
  }
  if (step === 'build') {
    st.passes = {};
    st.before = hashFile(dir, 'IMPLEMENTATION.md');
  }
  if (step === 'qa') {
    need(read(dir, 'IMPLEMENTATION.md'), 'Falta o IMPLEMENTATION.md.');
    st.passes = {};
  }
  if (step === 'review') need(st.passes.qa, 'O QA ainda não aprovou.');
  if (step === 'sync') need(st.passes.review, 'A revisão do diff ainda não aprovou.');
  if (step === 'ship') need(st.passes.sync, 'O reteste com a base ainda não aprovou.');
  const file = VERDICT_FILE[step] || (step === 'security' ? 'SECURITY.md' : null);
  if (file) {
    // keep the previous round, so an old verdict is never read as the new one
    delete st.passes[step];
    if (read(dir, file)) {
      let n = 1;
      while (existsSync(join(dir, file.replace('.md', `-r${n}.md`)))) n++;
      renameSync(join(dir, file), join(dir, file.replace('.md', `-r${n}.md`)));
    }
  }
  Object.assign(st, { step, begun: true });
  return save(dir, st);
}

export function readVerdict(md) {
  const last = String(md || '').trimEnd().split(/\r?\n/).pop();
  const m = last.match(/^[*_`\s]*VEREDITO:\s*(APROVADO|REPROVADO)[*_`\s]*$/);
  return m ? (m[1] === 'APROVADO' ? 'pass' : 'fail') : null;
}
/** Bullets under the "Não previstos pelo scout" heading. */
export function readUnpredicted(md) {
  const m = String(md || '').match(/^#+[^\n]*não previstos pelo scout[^\n]*\r?\n([\s\S]*?)(?=^#|^\W*VEREDITO:|(?![\s\S]))/im);
  if (!m) return [];
  return [...m[1].matchAll(/^[-*]\s+(.+?)\s*$/gm)].map((x) => x[1]).filter((x) => !/^nenhum[a\s.]*$/i.test(x));
}

export function verdict(dir, step) {
  const st = load(dir);
  const file = VERDICT_FILE[step] || fail(`"${step}" não tem veredito.`);
  if (st.step !== step || !st.begun) fail(`A etapa ${step} não está em andamento. Rode "begin" antes.`);
  const md = read(dir, file) || fail(`Falta o ${file}.`);
  const v = readVerdict(md) || fail(`A última linha do ${file} precisa ser VEREDITO: APROVADO ou VEREDITO: REPROVADO.`);
  st.verdicts.push({ t: new Date().toISOString(), step, v });
  if (st.unpredicted[step]) st.unpredicted[step] = [...new Set([...st.unpredicted[step], ...readUnpredicted(md)])];
  let next;
  st.begun = false;
  st.failed = v === 'fail' ? file : null;
  if (v === 'pass') {
    st.passes[step] = true;
    st.step = next = { qa: 'review', review: 'sync', sync: 'ship' }[step];
  } else if (st.left > 0) {
    st.left--;
    st.reworks++;
    st.passes = {};
    st.step = next = 'build';
  } else {
    st.passes = {};
    st.status = 'blocked';
    next = 'stop';
  }
  save(dir, st);
  return { verdict: v, next, file, reworks: st.reworks, left: st.left };
}

// --- signals ---------------------------------------------------------------
/** Files this delivery changed: committed or not, without what came from the base or was there before. */
export function touched(repo) {
  const { path: cwd, base, start: from, dirty } = repo;
  // with a merge in progress (conflict being solved), the incoming side is the reference
  const incoming = tryGit(cwd, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD');
  const fork = incoming || tryGit(cwd, 'merge-base', 'HEAD', base) || from;
  const changed = (ref) => list(git(cwd, 'diff', '--name-only', '--no-renames', '-z', ref));
  // commits made since the start, without merges (those bring the base) + what is not committed yet
  const commits = list(git(cwd, 'log', '--first-parent', '--no-merges', '--no-renames', '--name-only', '--format=', '-z', `${from}..HEAD`)).map((f) => f.replace(/^\n+/, ''));
  const fromBase = new Set(incoming ? changed(`HEAD...${incoming}`) : []);
  const mine = new Set([...commits, ...changed('HEAD').filter((f) => !fromBase.has(f))]);
  const files = [...changed(fork).filter((f) => mine.has(f)), ...untracked(cwd)];
  return [...new Set(files)].filter((f) => !f.startsWith('.agent-pipeline/') && !(f in dirty && dirty[f] === hashOf(cwd, f))).sort();
}
const isTest = (f) => /(^|\/)(tests?|specs?|__tests__|e2e|cypress)\/|\.(test|spec)\.[^/]+$/i.test(f);
const covers = (place, f) => f === place || f.startsWith(place.endsWith('/') ? place : place + '/');

export function compare(places, files) {
  const code = files.filter((f) => !isTest(f));
  return {
    changed: code.length,
    tests: files.length - code.length,
    missed: code.filter((f) => !places.some((p) => covers(p, f))),
    unused: places.filter((p) => !files.some((f) => covers(p, f))),
  };
}

export function files(dir) {
  const st = load(dir);
  const all = st.repos.map((r) => {
    const there = existsSync(r.path) && tryGit(r.path, 'rev-parse', '--show-toplevel');
    return { repo: r.path, base: r.base, files: there ? touched(r) : [], ...(there ? {} : { indisponivel: true }) };
  });
  return { repos: all, ...compare(st.places || [], all.flatMap((r) => r.files)) };
}

/** Appends one line per delivery. Running it again adds a newer line with the same id; readers keep the last. */
export function finish(dir, { outcome = 'delivered', out = SIGNALS } = {}) {
  const st = load(dir);
  if (!['delivered', 'blocked', 'dropped'].includes(outcome)) fail('--outcome é delivered, blocked ou dropped.');
  if (outcome === 'delivered' && (!st.passes.sync || st.step !== 'ship' || !st.begun)) fail('A entrega ainda não passou por todas as etapas.');
  const { repos, changed, tests, missed, unused } = files(dir);
  const rec = {
    v: 1, id: `${st.slug}@${st.started}`, t: new Date().toISOString(), slug: st.slug, kind: st.kind, repos: st.repos.map((r) => basename(r.path)),
    outcome, criteria: st.criteria, initial: st.initial, final: st.scores, changes: st.changes, pisos: st.pisos || [],
    places: { predicted: (st.places || []).length, changed, tests, missed, unused, ...(repos.some((r) => r.indisponivel) ? { incompleto: true } : {}) },
    unpredicted: st.unpredicted, reworks: st.reworks, verdicts: st.verdicts.map(({ step, v }) => ({ step, v })),
  };
  mkdirSync(dirname(out), { recursive: true });
  appendFileSync(out, JSON.stringify(rec) + '\n');
  st.status = outcome;
  save(dir, st);
  return rec;
}

export function readSignals(file = SIGNALS) {
  if (!existsSync(file)) return [];
  const byId = new Map();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    try {
      const r = JSON.parse(line);
      byId.delete(r.id);
      byId.set(r.id, r);
    } catch {} // a half-written line never hides the others
  }
  return [...byId.values()];
}

/** Counts, never advice: with few deliveries a pattern is only a coincidence. */
export function report(recs) {
  const rows = recs.map((r) => ({
    entrega: r.slug, resultado: r.outcome, lugares: `${r.places.predicted} previstos, ${r.places.missed.length} fora`,
    caminhos: r.unpredicted.qa.length + r.unpredicted.review.length, retrabalhos: r.reworks, notasMudadas: r.changes.length,
  }));
  return {
    entregas: recs.length,
    comLugarForaDaLista: recs.filter((r) => r.places.missed.length).length,
    comCaminhoNaoPrevisto: recs.filter((r) => r.unpredicted.qa.length + r.unpredicted.review.length).length,
    comNotaMudada: recs.filter((r) => r.changes.length).length,
    rows,
  };
}

// --- CLI -------------------------------------------------------------------
function options(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) fail(`Argumento inesperado: ${argv[i]}`);
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) fail(`Falta o valor de ${argv[i]}.`);
    o[argv[i].slice(2)] = argv[++i];
  }
  return o;
}
const brief = (st, dir) => ({
  slug: st.slug, task: st.task, status: st.status, next: nextOf(dir, st), failed: st.failed || undefined, resumed: st.resumed, scores: st.scores || undefined, demands: st.scores ? demands(st.scores) : undefined,
  approved: !!st.approved, reworks: st.reworks, left: st.left, repos: st.repos.map((r) => `${r.path} (base ${r.base})`),
});

export function main(argv) {
  const [cmd, ...rest] = argv;
  const o = options(rest);
  if (cmd === 'report') return report(readSignals());
  const dir = o.dir || fail('Informe --dir.');
  switch (cmd) {
    case 'start': return brief(start(dir, o), dir);
    case 'status': return brief(load(dir), dir);
    case 'repo': return brief(addRepo(dir, o), dir);
    case 'repo-remove': return brief(removeRepo(dir, o), dir);
    case 'scout': return brief(scout(dir), dir);
    case 'grade': return brief(grade(dir, o), dir);
    case 'approve': return brief(approve(dir), dir);
    case 'begin': return brief(begin(dir, o.step), dir);
    case 'verdict': return verdict(dir, o.step);
    case 'files': return files(dir);
    case 'finish': return finish(dir, { outcome: o.outcome });
    default: return fail('Comandos: start, status, repo, repo-remove, scout, grade, approve, begin, verdict, files, finish, report.');
  }
}

const norm = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
if (process.argv[1] && existsSync(process.argv[1]) && norm(realpathSync(fileURLToPath(import.meta.url))) === norm(realpathSync(process.argv[1]))) {
  try {
    console.log(JSON.stringify(main(process.argv.slice(2)), null, 2));
  } catch (e) {
    console.error(`ERRO: ${e.message}`);
    process.exit(1);
  }
}
