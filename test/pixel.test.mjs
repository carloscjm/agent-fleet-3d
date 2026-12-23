import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLORS, SPRITES, PEOPLE, spriteRows, iconFor, icon2d, lookOf } from '../ui/pixel.js';
import { userTurn, createState, apply, projectDetail } from '../shared/fleet-core.mjs';
import { chatStatus } from '../shared/history-core.mjs';

test('todo sprite é retangular e só usa cores da paleta', () => {
  const all = [...Object.keys(SPRITES).map((n) => [n, 0]), ...PEOPLE.flatMap((n) => [[n, 0], [n, 1], [n, 2]])];
  for (const [name, frame] of all) {
    const rows = spriteRows(name, frame);
    for (const r of rows) {
      assert.equal(r.length, rows[0].length, `${name}/${frame}: ${r}`);
      for (const ch of r) assert.ok(ch === '.' || COLORS[ch], `${name}/${frame}: cor "${ch}"`);
    }
    if (PEOPLE.includes(name)) assert.equal(rows.length, 16, name);
  }
});

test('cada ação e cada agente têm desenho próprio', () => {
  for (const c of ['read', 'search', 'edit', 'write', 'exec', 'web', 'skill', 'task', 'mcp']) assert.equal(iconFor(c), c);
  assert.equal(iconFor('delegate'), 'agent');
  assert.equal(iconFor('algo-novo'), 'other');
  assert.equal(lookOf({ type: 'agent-fleet-3d:risk-scout', stage: 'plan' }), 'scout');
  assert.equal(lookOf({ type: 'agent-fleet-3d:diff-reviewer', stage: 'test' }), 'review');
  assert.equal(lookOf({ type: 'agent-fleet-3d:engineer', stage: 'build' }), 'build');
  assert.equal(lookOf({ type: 'Explore' }), 'agent');
  assert.match(icon2d('read'), /^<svg .*<rect /);
});

test('diz quando a vez é do usuário', () => {
  const state = createState();
  const base = { sid: 's1', proj: { id: 'p', name: 'p', root: 'p' } };
  let t = Date.now() - 60000;
  const send = (e, x = {}) => apply(state, { t: (t += 100), e, ...base, ...x });
  const turn = () => {
    const f = projectDetail(state, 'p').flows[0];
    return userTurn({ run: f.run, status: f.status, step: f.step, busy: ['running', 'thinking'].includes(f.status) })?.kind || null;
  };
  const agent = (aid, at, stop) => {
    send('SubagentStart', { aid, at });
    assert.equal(turn(), null, `${at} trabalhando`);
    send('SubagentStop', { aid, at, ...stop });
  };
  send('SessionStart');
  send('UserPromptSubmit', { step: 'Prompt: tarefa' });
  assert.equal(turn(), null);
  agent('a1', 'agent-fleet-3d:tech-lead', { msg: 'PLAN.md' });
  assert.equal(turn(), null, 'o coordenador ainda está escrevendo o resumo');
  send('Stop');
  assert.equal(turn(), 'approve');
  send('UserPromptSubmit', { step: 'Prompt: aprovado' });
  agent('a2', 'agent-fleet-3d:engineer', { msg: 'ok' });
  agent('a3', 'agent-fleet-3d:qa', { msg: 'VEREDITO: REPROVADO' });
  send('Stop');
  assert.equal(turn(), 'decide');
  send('UserPromptSubmit', { step: 'Prompt: corrija' });
  send('PreToolUse', { tool: 'AskUserQuestion', step: 'Perguntou a você', tuid: 'q' });
  assert.equal(turn(), 'answer');
  send('PostToolUse', { tool: 'AskUserQuestion', tuid: 'q' });
  agent('a4', 'agent-fleet-3d:engineer', { msg: 'ok' });
  agent('a5', 'agent-fleet-3d:qa', { msg: 'VEREDITO: APROVADO' });
  send('Stop');
  assert.equal(turn(), 'resume');
  send('UserPromptSubmit', { step: 'Prompt: siga' });
  agent('a6', 'agent-fleet-3d:devops', { msg: 'PR #1 aberto' });
  send('Stop');
  assert.equal(turn(), 'merge');
});

test('plano sem aprovação aparece como sua vez na lista, por uma semana', () => {
  const day = 86400000;
  assert.equal(chatStatus({ needsApproval: true, pipelineStatus: 'partial', updated: Date.now() - day }), 'waiting');
  assert.equal(chatStatus({ needsApproval: true, pipelineStatus: 'partial', updated: Date.now() - 8 * day }), 'done');
  assert.equal(chatStatus({ needsApproval: true, live: true, status: 'running' }), 'working');
});
