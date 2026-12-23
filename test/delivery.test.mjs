import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as D from '../pipeline/delivery.mjs';
import { createState, apply, projectDetail, stageOf, supportLabel } from '../shared/fleet-core.mjs';

const g = (nota) => ({ nota, porque: 'motivo', evidencia: ['src/a.js:1'] });
const scoutMd = ({ pisos = [], seguranca = 'baixo', dados = 'baixo', lugares = ['src/a.js', 'src/jobs/**'], complexidade = 'medio' } = {}) =>
  'Resumo\n\n```json\n' + JSON.stringify({
    complexidade: g(complexidade), impacto: { ...g('baixo'), lugares },
    risco: { comportamento: g('medio'), contrato: g('baixo'), dados: g(dados), seguranca: g(seguranca), degradacao: g('nao-avaliado') },
    pisos, caminhos: ['caminho feliz'],
  }) + '\n```\n';

function repo(t) {
  const root = mkdtempSync(join(tmpdir(), 'fleet-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const put = (f, s) => {
    mkdirSync(join(root, f, '..'), { recursive: true });
    writeFileSync(join(root, f), s);
  };
  git('init', '-q', '-b', 'main');
  put('src/a.js', '1\n');
  put('src/old.js', '1\n');
  git('add', '.');
  git('commit', '-qm', 'base');
  const dir = join(root, '.agent-pipeline', 'x');
  const doc = (f, s) => put(`.agent-pipeline/x/${f}`, s);
  return { root, git, put, dir, doc, start: (o = {}) => D.start(dir, { task: 'x', repo: root, ...o }) };
}
const ready = (r, scout) => {
  r.start();
  r.doc('SCOUT.md', scoutMd(scout));
  D.scout(r.dir);
  D.begin(r.dir, 'plan');
  r.doc('PLAN.md', 'plano');
};
const step = (r, name, file, v, extra = '') => {
  D.begin(r.dir, name);
  r.doc(file, `# x\n${extra}\nVEREDITO: ${v}\n`);
  return D.verdict(r.dir, name);
};
const build = (r) => {
  D.begin(r.dir, 'build');
  r.doc('IMPLEMENTATION.md', 'feito');
};

test('scout: fixed floors win over the grade and bad reports are refused', () => {
  const s = D.parseScout(scoutMd({ pisos: ['login', 'dados-sem-volta'] }));
  assert.equal(s.scores.risco.seguranca, 'alto');
  assert.equal(s.scores.risco.dados, 'alto');
  assert.deepEqual(s.places, ['src/a.js', 'src/jobs/']);
  assert.throws(() => D.parseScout('sem bloco'), /json/);
  assert.throws(() => D.parseScout(scoutMd({ seguranca: 'talvez' })), /Nota inválida/);
  assert.throws(() => D.parseScout(scoutMd({ lugares: [] })), /lugares/);
  assert.throws(() => D.parseScout(scoutMd({ pisos: ['outro'] })), /Piso/);
});

test('demands: worst dimension rules, unknown security takes the stricter path', () => {
  const low = D.demands(D.parseScout(scoutMd({ complexidade: 'baixo' })).scores);
  assert.deepEqual([low.risco, low.plano, low.seguranca, low.rollback], ['medio', 'curto', false, true]);
  assert.deepEqual(low.naoAvaliado, ['degradacao']);
  assert.equal(D.demands(D.parseScout(scoutMd({ seguranca: 'nao-avaliado' })).scores).seguranca, true);
  const high = D.demands(D.parseScout(scoutMd({ dados: 'alto' })).scores);
  assert.deepEqual(high.protecoes.map((p) => p.dimensao), ['dados']);
});

test('no code before the user approves, and a changed plan needs a new approval', (t) => {
  const r = repo(t);
  ready(r);
  assert.throws(() => D.begin(r.dir, 'build'), /não aprovou/);
  D.approve(r.dir);
  r.doc('PLAN.md', 'plano mudado');
  assert.throws(() => D.begin(r.dir, 'build'), /mudou/);
  D.approve(r.dir);
  D.grade(r.dir, { axis: 'risco.dados', to: 'alto', why: 'migra' });
  assert.throws(() => D.begin(r.dir, 'build'), /não aprovou/);
});

test('security gate is required before approval, and the floor cannot be lowered', (t) => {
  const r = repo(t);
  ready(r, { pisos: ['pagamento'] });
  assert.throws(() => D.approve(r.dir), /SECURITY/);
  assert.throws(() => D.grade(r.dir, { axis: 'risco.seguranca', to: 'baixo', why: 'x' }), /Piso fixo/);
  D.begin(r.dir, 'security');
  r.doc('SECURITY.md', 'SEC-1');
  D.approve(r.dir);
  D.begin(r.dir, 'build');
});

test('stages cannot be skipped and any failure goes back through QA', (t) => {
  const r = repo(t);
  ready(r);
  D.approve(r.dir);
  build(r);
  assert.throws(() => D.begin(r.dir, 'review'), /QA/);
  assert.equal(step(r, 'qa', 'QA.md', 'APROVADO').next, 'review');
  assert.throws(() => D.begin(r.dir, 'sync'), /revisão/);
  assert.equal(step(r, 'review', 'REVIEW.md', 'REPROVADO').next, 'build');
  assert.throws(() => D.begin(r.dir, 'review'), /QA/);
  build(r);
  step(r, 'qa', 'QA.md', 'APROVADO');
  D.begin(r.dir, 'review');
  assert.ok(existsSync(join(r.dir, 'REVIEW-r1.md')));
  assert.throws(() => D.verdict(r.dir, 'review'), /Falta o REVIEW/, 'the old verdict is not reused');
  assert.throws(() => D.begin(r.dir, 'ship'), /reteste/);
});

test('rework limit blocks the delivery until the user reopens it', (t) => {
  const r = repo(t);
  ready(r);
  D.approve(r.dir);
  for (let i = 0; i < 3; i++) {
    build(r);
    assert.equal(step(r, 'qa', 'QA.md', 'REPROVADO').next, 'build');
  }
  build(r);
  assert.equal(step(r, 'qa', 'QA.md', 'REPROVADO').next, 'stop');
  assert.throws(() => D.begin(r.dir, 'build'), /blocked/);
  D.approve(r.dir);
  D.begin(r.dir, 'build');
  assert.equal(D.load(r.dir).reworks, 3);
});

test('resume: next says what is missing at every stop', (t) => {
  const r = repo(t);
  const next = () => D.nextOf(r.dir);
  r.start();
  assert.equal(next(), 'scout');
  r.doc('SCOUT.md', scoutMd({ pisos: ['login'] }));
  D.scout(r.dir);
  assert.equal(next(), 'plan');
  D.begin(r.dir, 'plan');
  assert.equal(next(), 'plan');
  r.doc('PLAN.md', 'plano');
  assert.equal(next(), 'security');
  D.begin(r.dir, 'security');
  assert.equal(next(), 'security');
  r.doc('SECURITY.md', 'SEC-1');
  assert.equal(next(), 'approval');
  D.approve(r.dir);
  assert.equal(next(), 'build');
  build(r);
  assert.equal(next(), 'qa');
  D.begin(r.dir, 'qa');
  assert.equal(next(), 'qa');
  r.doc('QA.md', 'VEREDITO: APROVADO');
  assert.equal(next(), 'verdict qa');
  D.verdict(r.dir, 'qa');
  assert.equal(next(), 'review');
  step(r, 'review', 'REVIEW.md', 'REPROVADO');
  assert.deepEqual([next(), D.load(r.dir).failed], ['build', 'REVIEW.md']);
  D.begin(r.dir, 'build');
  r.doc('IMPLEMENTATION.md', 'feito de novo');
  step(r, 'qa', 'QA.md', 'APROVADO');
  assert.equal(next(), 'review', 'the REVIEW.md of the previous round is not read as done');
  assert.throws(() => D.verdict(r.dir, 'review'), /begin/);
});

test('a new plan drops old approvals, passes and security report, even when blocked', (t) => {
  const r = repo(t);
  ready(r);
  D.approve(r.dir);
  build(r);
  step(r, 'qa', 'QA.md', 'APROVADO');
  step(r, 'review', 'REVIEW.md', 'APROVADO');
  D.begin(r.dir, 'plan');
  r.doc('PLAN.md', 'outro');
  D.approve(r.dir);
  assert.throws(() => D.begin(r.dir, 'sync'), /revisão/);
  for (let i = 0; i < 4; i++) {
    build(r);
    step(r, 'qa', 'QA.md', 'REPROVADO');
  }
  assert.equal(D.nextOf(r.dir), 'user-decision');
  D.begin(r.dir, 'plan');
  assert.throws(() => D.begin(r.dir, 'build'), /não aprovou/);
});

test('a finished delivery with the same slug is kept aside', (t) => {
  const r = repo(t);
  ready(r);
  D.finish(r.dir, { outcome: 'dropped', out: join(r.root, '.agent-pipeline', 's.jsonl') });
  const st = r.start({ task: 'outra' });
  assert.deepEqual([st.resumed, st.task, D.nextOf(r.dir)], [undefined, 'outra', 'scout']);
  assert.ok(existsSync(join(r.dir + '-encerrada-1', 'PLAN.md')));
});

test('worktree: the main checkout can be dropped, nested repos are ignored, a missing one is tolerated', (t) => {
  const r = repo(t);
  ready(r);
  r.git('worktree', 'add', '-q', '-b', 'feat/x', 'wt');
  const wt = join(r.root, 'wt');
  r.put('do-usuario.md', 'x');
  assert.deepEqual(D.files(r.dir).repos[0].files, ['do-usuario.md']);
  assert.throws(() => D.removeRepo(r.dir, { path: r.root }), /pelo menos um/);
  D.addRepo(r.dir, { path: wt });
  D.removeRepo(r.dir, { path: r.root });
  r.put('wt/src/a.js', '2\n');
  assert.deepEqual(D.files(r.dir).repos.map((x) => x.files), [['src/a.js']]);
  r.git('worktree', 'remove', '--force', 'wt');
  assert.equal(D.files(r.dir).repos[0].indisponivel, true);
});

test('base: a local branch name becomes the remote one', (t) => {
  const r = repo(t);
  r.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  assert.equal(r.start({ base: 'main' }).repos[0].base, 'origin/main');
  assert.equal(r.git('status', '--porcelain').trim(), '', 'the pipeline folder is out of git');
});

test('start resumes an existing delivery', (t) => {
  const r = repo(t);
  ready(r);
  const st = r.start({ task: 'outra' });
  assert.deepEqual([st.resumed, st.step, st.task], [true, 'plan', 'x']);
  assert.equal(D.nextOf(r.dir), 'approval');
});

test('verdict only counts on the last line', () => {
  assert.equal(D.readVerdict('VEREDITO: APROVADO\nmas falta algo'), null);
  assert.equal(D.readVerdict('x\r\n**VEREDITO: REPROVADO**\r\n\r\n'), 'fail');
  assert.deepEqual(D.readUnpredicted('## Não previstos pelo scout\r\n- fila cheia\r\n- timeout\r\n\r\nVEREDITO: APROVADO'), ['fila cheia', 'timeout']);
  assert.deepEqual(D.readUnpredicted('## Não previstos pelo scout\n- Nenhum aviso quando a fila enche'), ['Nenhum aviso quando a fila enche']);
  assert.deepEqual(D.readUnpredicted('## Não previstos pelo scout\n- nenhum\n## Outra\n- x'), []);
});

test('touched files: only this delivery, before the commit, during a conflict and after the base is merged', (t) => {
  const r = repo(t);
  r.git('switch', '-qc', 'feat/x');
  r.put('src/before.js', '1\n');
  r.put('src/both.js', '1\n2\n3\n4\n5\n');
  r.git('add', 'src');
  r.git('commit', '-qm', 'trabalho anterior');
  r.put('rascunho.md', 'do usuário\n');
  ready(r);
  r.put('src/a.js', '2\n');
  r.put('src/jobs/ação.js', '1\n');
  r.put('src/surprise.js', '1\n');
  r.put('test/a.test.js', '1\n');
  const mine = ['src/a.js', 'src/jobs/ação.js', 'src/surprise.js', 'test/a.test.js'];
  const now = () => D.files(r.dir).repos[0].files;
  assert.deepEqual(now(), mine);
  r.git('add', 'src', 'test');
  r.git('commit', '-qm', 'entrega');
  r.git('switch', '-q', 'main');
  r.put('src/from-main.js', '1\n');
  r.put('src/both.js', '1\n2\n3\n4\n5\n6\n');
  r.put('src/a.js', '3\n');
  r.git('add', 'src');
  r.git('commit', '-qm', 'outra entrega');
  r.git('switch', '-q', 'feat/x');
  assert.throws(() => r.git('merge', '--no-edit', 'main'));
  r.put('src/a.js', '4\n');
  r.put('src/both.js', '1\n2\n3\n4\n5\n6\n7\n');
  r.git('add', 'src/a.js', 'src/both.js');
  assert.deepEqual(now(), mine);
  r.git('commit', '-qm', 'merge');
  assert.deepEqual(now(), mine);
  const f = D.files(r.dir);
  assert.deepEqual([f.missed, f.unused, f.tests], [['src/surprise.js'], [], 1]);
});

test('finish records what was predicted and what happened, once per delivery', (t) => {
  const r = repo(t);
  const out = join(r.root, '..', `signals-${Date.now()}.jsonl`);
  t.after(() => rmSync(out, { force: true }));
  ready(r, { lugares: ['src/a.js', 'src/never.js'] });
  D.grade(r.dir, { axis: 'impacto', to: 'medio', why: 'duas telas' });
  D.approve(r.dir);
  assert.throws(() => D.finish(r.dir, { out }), /ainda não passou/);
  D.begin(r.dir, 'build');
  r.doc('IMPLEMENTATION.md', 'feito');
  r.put('src/a.js', '2\n');
  r.put('src/surprise.js', '1\n');
  step(r, 'qa', 'QA.md', 'APROVADO', '## Não previstos pelo scout\n- mensagem duplicada');
  step(r, 'review', 'REVIEW.md', 'APROVADO', '## Não previstos pelo scout\n- nenhum');
  step(r, 'sync', 'SYNC.md', 'APROVADO');
  D.begin(r.dir, 'ship');
  D.finish(r.dir, { out });
  D.finish(r.dir, { out });
  const [rec, ...rest] = D.readSignals(out);
  assert.equal(rest.length, 0);
  assert.deepEqual([rec.initial.impacto, rec.final.impacto, rec.changes.length], ['baixo', 'medio', 1]);
  assert.deepEqual([rec.places.missed, rec.places.unused], [['src/surprise.js'], ['src/never.js']]);
  assert.deepEqual(rec.unpredicted, { qa: ['mensagem duplicada'], review: [] });
  assert.deepEqual(D.report([rec]).comCaminhoNaoPrevisto, 1);
});

test('dashboard: supporting agents share a station without counting as rework', () => {
  assert.deepEqual(['risk-scout', 'security-gate', 'diff-reviewer', 'sync-gate'].map((x) => stageOf(`agent-fleet-3d:${x}`)), ['plan', 'plan', 'test', 'test']);
  assert.equal(supportLabel('agent-fleet-3d:qa'), null);
  const st = createState();
  let t = 1000;
  const proj = { id: 'p', name: 'p', root: '/p' };
  const run = (aid, role, msg = 'ok') => {
    for (const e of ['SubagentStart', 'SubagentStop']) apply(st, { t: t++, e, sid: 's', proj, aid, at: `agent-fleet-3d:${role}`, msg });
  };
  const last = () => projectDetail(st, 'p', t).flows[0];
  run('1', 'risk-scout');
  run('2', 'tech-lead');
  run('3', 'engineer');
  run('4', 'qa', 'VEREDITO: APROVADO');
  run('5', 'diff-reviewer', 'VEREDITO: REPROVADO');
  assert.equal(last().run.status, 'blocked');
  assert.equal(last().run.stages[2].by, 'Revisão do diff');
  assert.deepEqual(last().run.stages.map((s) => s.attempts), [1, 1, 1, 0]);
  run('6', 'engineer');
  run('7', 'qa', 'VEREDITO: APROVADO');
  run('8', 'diff-reviewer', 'VEREDITO: APROVADO');
  run('9', 'sync-gate', 'VEREDITO: APROVADO');
  run('10', 'devops', 'BASE ANDOU');
  assert.equal(last().run.status, 'waiting');
  run('11', 'sync-gate', 'VEREDITO: APROVADO');
  run('12', 'devops', 'PR aberto');
  assert.equal(last().completed, 1);
  assert.deepEqual([last().runs, last().run.status, last().run.reworks, last().run.stages[2].attempts], [1, 'complete', 1, 2]);
});
