import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseTranscript, promptText, pipelineOf, filterChats, groupChats, dateGroup, chatStatus, withTokens, totalTok, fmtTokens } from '../shared/history-core.mjs';
import { demoTranscripts } from '../shared/history-demo.mjs';

const T0 = Date.parse('2026-10-20T12:00:00Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();
const base = (s) => ({ sessionId: 'sess-1', cwd: '/code/shop', gitBranch: 'feat/x', timestamp: at(s) });

function sampleLines() {
  return [
    { type: 'ai-title', aiTitle: 'Título gerado', sessionId: 'sess-1' },
    { type: 'user', message: { role: 'user', content: [{ type: 'text', text: '<system-reminder>ignore</system-reminder>' }, { type: 'text', text: 'conserte o checkout' }] }, origin: { kind: 'human' }, ...base(0) },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Vou olhar.' }, { type: 'tool_use', id: 't1', name: 'Read', input: { file_path: '/code/shop/src/a.ts' } }] }, ...base(1) },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] }, ...base(2) },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'npm test', description: 'Rodar testes' } }] }, ...base(3) },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't2', content: 'exit 1', is_error: true }] }, ...base(9) },
    { type: 'user', isMeta: true, message: { content: 'Caveat: meta line' }, ...base(10) },
    { type: 'user', message: { role: 'user', content: '<command-name>/agent-fleet-3d:pipeline</command-name><command-args>corrigir bug</command-args>' }, ...base(20) },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a1', name: 'Agent', input: { subagent_type: 'agent-fleet-3d:qa', description: 'Testar', prompt: 'Teste a pasta X' } }] }, ...base(21) },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a1', content: [{ type: 'text', text: 'falhou\nVEREDITO: REPROVADO' }] }] }, ...base(40) },
    { type: 'cost-state', totalCostUSD: 1.25, sessionId: 'sess-1' },
  ];
}

test('prompt detection skips tool results, meta lines and reminders', () => {
  const lines = sampleLines();
  assert.equal(promptText(lines[1]), 'conserte o checkout');
  assert.equal(promptText(lines[3]), null);
  assert.equal(promptText(lines[6]), null);
  assert.equal(promptText(lines[7]), '/agent-fleet-3d:pipeline corrigir bug');
});

test('transcript becomes turns, tools, agents and meta', () => {
  const sub = [
    { type: 'user', message: { content: 'Teste a pasta X' }, timestamp: at(22) },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 's1', name: 'Bash', input: { description: 'npm test' } }] }, timestamp: at(23) },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 's1', content: 'ok' }] }, timestamp: at(30) },
  ];
  const { meta, turns, events } = parseTranscript(sampleLines(), { subagents: [sub] });
  assert.equal(meta.id, 'sess-1');
  assert.equal(meta.title, 'Título gerado');
  assert.equal(meta.branch, 'feat/x');
  assert.equal(meta.prompts, 2);
  assert.equal(meta.tools, 2);
  assert.equal(meta.agents, 1);
  assert.equal(meta.errors, 1);
  assert.equal(meta.cost, 1.25);
  assert.equal(meta.pipeline, true);
  assert.deepEqual(meta.stages, ['test']);
  assert.equal(turns.length, 2);
  assert.equal(turns[0].reply, 'Vou olhar.');
  assert.equal(turns[0].tools[1].err, 'exit 1');
  const qa = turns[1].agents[0];
  assert.equal(qa.verdict, 'fail');
  assert.equal(qa.tools.length, 1, 'subagent transcript matched by prompt');
  assert.ok(events.some((e) => e.e === 'SubagentStop' && e.verdict === 'fail'));
});

test('demo transcripts rebuild a pipeline with rework', () => {
  const t = demoTranscripts(T0)[0];
  const p = parseTranscript(t.lines, { subagents: t.subagents });
  const d = pipelineOf(p.events, p.meta.id, T0 + 3600e3);
  const run = d.flows[0].run;
  assert.equal(run.status, 'complete');
  assert.equal(run.reworks, 1);
  assert.equal(d.flows[0].label, 'Seu pedido');
});

test('chat filter and grouping', () => {
  const chats = demoTranscripts(T0).map((t) => parseTranscript(t.lines).meta);
  assert.ok(filterChats(chats, { q: 'whatsapp' }).length >= 2);
  assert.ok(filterChats(chats, { q: 'acessibilidade' }).length >= 1, 'search ignores accents');
  assert.equal(filterChats(chats, { show: 'pipeline' }).every((c) => c.pipeline), true);
  const byProject = groupChats(chats, 'project', T0);
  assert.equal(new Set(byProject.map((g) => g.key)).size, byProject.length);
  assert.equal(byProject.reduce((n, g) => n + g.chats.length, 0), chats.length);
  assert.equal(dateGroup(T0, T0).label, 'Hoje');
  const byDate = groupChats(chats, 'date', T0);
  assert.equal(byDate[0].label, 'Hoje');
});

test('server index reads every session on disk, cached by mtime', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fleet-hist-'));
  const proj = join(dir, 'projects', '-code-shop');
  mkdirSync(join(proj, 'sess-1', 'subagents'), { recursive: true });
  writeFileSync(join(proj, 'sess-1.jsonl'), sampleLines().map((l) => JSON.stringify(l)).join('\n') + '\n');
  writeFileSync(join(proj, 'sess-1', 'subagents', 'agent-x.jsonl'), JSON.stringify({ type: 'user', message: { content: 'Teste a pasta X' }, timestamp: at(22) }) + '\n');
  writeFileSync(join(proj, 'empty.jsonl'), '');
  process.env.AGENT_FLEET_CLAUDE_DIR = dir;
  process.env.AGENT_FLEET_HOME = join(dir, 'home');
  const { createHistory } = await import('../server/history.mjs');
  const h = createHistory({ cacheFile: join(dir, 'home', 'idx.json') });
  const list = h.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Título gerado');
  const d = h.detail('sess-1');
  assert.equal(d.turns.length, 2);
  assert.equal(d.pipeline.flows[0].run.stages[2].status, 'failed');
});

const usage = (i, o, cw, cr) => ({ input_tokens: i, output_tokens: o, cache_creation_input_tokens: cw, cache_read_input_tokens: cr });
const prompt = (text, s) => ({ type: 'user', message: { role: 'user', content: text }, origin: { kind: 'human' }, ...base(s) });
const call = (id, u, content, s) => ({ type: 'assistant', message: { id, usage: u, content }, ...base(s) });
const result = (id, s, text = 'ok') => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: text }] }, ...base(s) });

test('tokens: a call saved in several lines counts once and is split between its actions', () => {
  const u = usage(10, 100, 1000, 5000);
  const { meta, turns } = parseTranscript([
    prompt('leia os dois arquivos', 0),
    // one call, three lines: Claude Code writes a line per content block and repeats the usage
    call('m1', u, [{ type: 'text', text: 'Vou ler.' }], 1),
    call('m1', u, [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: 'a.ts' } }], 1),
    call('m1', u, [{ type: 'tool_use', id: 't2', name: 'Read', input: { file_path: 'b.ts' } }], 1),
    result('t1', 2),
    result('t2', 2),
    call('m2', usage(1, 51, 0, 7000), [{ type: 'text', text: 'Pronto.' }], 5), // a call that asked for no action
  ]);
  assert.equal(meta.tokens.calls, 2);
  assert.deepEqual(meta.tokens.main, { in: 11, out: 151, cw: 1000, cr: 12000 });
  assert.equal(totalTok(meta.tokens.total), 13162);
  assert.equal(totalTok(meta.tokens.agents), 0);
  assert.equal(meta.tokens.other, null);
  assert.deepEqual(turns[0].tools.map((t) => totalTok(t.tok)), [3055, 3055], 'the call is split between the two reads');
  assert.deepEqual(turns[0].tok, meta.tokens.main, 'the request also counts the call without action');
});

test('tokens: a transcript without usage has no token numbers', () => {
  const { meta, turns, tokens } = parseTranscript(sampleLines());
  assert.equal(meta.tokens, null);
  assert.equal(tokens, null);
  assert.equal(totalTok(turns[0].tok), 0);
});

function agentChat() {
  const lines = [
    prompt('/agent-fleet-3d:pipeline entregar', 0),
    call('m1', usage(5, 50, 500, 2000), [{ type: 'tool_use', id: 'a1', name: 'Agent', input: { subagent_type: 'agent-fleet-3d:engineer', description: 'Implementar', prompt: 'Pasta X' } }], 1),
    result('a1', 20, 'feito'),
    call('m2', usage(5, 50, 0, 3000), [{ type: 'tool_use', id: 'a2', name: 'Agent', input: { subagent_type: 'agent-fleet-3d:qa', description: 'Testar', prompt: 'Pasta X' } }], 21),
    result('a2', 40, 'VEREDITO: APROVADO'),
  ];
  const side = (s) => ({ timestamp: at(s), isSidechain: true });
  const subagents = [
    // same prompt as the engineer and listed first: only the id of the Agent call tells them apart
    { toolUseId: 'a2', agentId: 'ag-qa', lines: [{ type: 'user', message: { content: 'Pasta X' }, ...side(22) }, { type: 'assistant', message: { id: 'q1', usage: usage(1, 10, 100, 1000), content: [{ type: 'tool_use', id: 's1', name: 'Bash', input: { description: 'npm test' } }] }, ...side(23) }] },
    { toolUseId: 'a1', agentId: 'ag-eng', lines: [{ type: 'user', message: { content: 'Pasta X' }, ...side(2) }, { type: 'assistant', message: { id: 'e1', usage: usage(2, 20, 200, 2000), content: [{ type: 'tool_use', id: 's2', name: 'Agent', input: { subagent_type: 'Explore', description: 'Mapear', prompt: 'Onde fica Y' } }] }, ...side(3) }] },
    // called by the engineer, not by the chat: counts for the engineer
    { toolUseId: 's2', agentId: 'ag-nested', lines: [{ type: 'assistant', message: { id: 'n1', usage: usage(3, 30, 300, 3000), content: [{ type: 'text', text: 'Fica em Z' }] }, ...side(4) }] },
    // a file that no call explains
    { toolUseId: 'gone', agentId: 'ag-lost', lines: [{ type: 'assistant', message: { id: 'x1', usage: usage(4, 40, 400, 4000), content: [{ type: 'text', text: '?' }] }, ...side(5) }] },
  ];
  return parseTranscript(lines, { subagents });
}

test('tokens: each agent is charged for its own transcript, found by the call that created it', () => {
  const { meta, turns, tokens } = agentChat();
  const [eng, qa] = turns[0].agents;
  assert.equal(totalTok(eng.used), 2222 + 3333, 'the engineer and the agent it called');
  assert.equal(totalTok(qa.used), 1111);
  assert.equal(qa.tools.length, 1);
  assert.equal(totalTok(eng.tok), 2555, 'what the chat spent to delegate is separate from what the agent spent');
  assert.equal(meta.tokens.other.n, 1);
  assert.equal(totalTok(meta.tokens.other.tok), 4444);
  assert.equal(totalTok(meta.tokens.main), 2555 + 3055);
  assert.equal(totalTok(meta.tokens.agents), 5555 + 1111 + 4444);
  assert.equal(totalTok(meta.tokens.total), 5610 + 11110);
  assert.equal(meta.tokens.calls, 6);
  assert.equal(tokens.agents['ag-eng'], eng.used, 'the hooks know the agent by its agent id');
  assert.equal(totalTok(tokens.tools.s1), 1111);
});

test('tokens: the pipeline view shows what each stage, agent and step spent', () => {
  const p = agentChat();
  const d = pipelineOf(p.events, p.meta.id, T0 + 3600e3, p.tokens);
  const [, build, test] = d.flows[0].run.stages;
  assert.equal(totalTok(build.used), 5555);
  assert.equal(totalTok(test.used), 1111);
  assert.equal(totalTok(d.agents.find((a) => a.id === 'a1').used), 5555);
  assert.equal(totalTok(d.agents.find((a) => a.id === 'sess-1').used), 5610, 'the coordinator only counts the main conversation');
  assert.equal(totalTok(d.agents.find((a) => a.id === 'a2').steps[0].tok), 1111);

  // live view: the same numbers, with the ids the hooks use
  const live = { agents: [{ id: 'ag-eng', steps: [{ id: 's2', tool: 'Agent' }, { tool: 'Prompt' }] }], flows: [{ sid: 'sess-1', run: { stages: [{ key: 'build', history: [{ id: 'ag-eng' }] }, { key: 'ship' }] } }, { sid: 'other', run: null }] };
  const out = withTokens(live, p.tokens);
  assert.equal(totalTok(out.agents[0].used), 5555);
  assert.equal(totalTok(out.agents[0].steps[0].tok), 2222);
  assert.equal(out.agents[0].steps[1].tok, undefined);
  assert.equal(totalTok(out.flows[0].run.stages[0].used), 5555);
  assert.equal(out.flows[0].run.stages[1].used, undefined);
  assert.equal(live.agents[0].used, undefined, 'the reducer state is not changed');
  assert.equal(live.agents[0].steps[0].tok, undefined);
  assert.equal(withTokens(live, null), live);
});

test('tokens: numbers are written the short way', () => {
  assert.deepEqual([0, 875, 1000, 152400, 999949, 999950, 1250000, 65330000].map(fmtTokens), ['0', '875', '1 mil', '152,4 mil', '999,9 mil', '1 mi', '1,25 mi', '65,33 mi']);
});

test('tokens: the demo chats carry usage, so the demo shows the numbers', () => {
  const t = demoTranscripts(T0)[0];
  const p = parseTranscript(t.lines, { subagents: t.subagents });
  const agents = p.turns.flatMap((x) => x.agents);
  assert.ok(totalTok(p.meta.tokens.main) > 0);
  assert.ok(agents.every((a) => totalTok(a.used) > 0), 'every agent of the demo was matched to its transcript');
  assert.equal(totalTok(p.meta.tokens.agents), agents.reduce((n, a) => n + totalTok(a.used), 0));
  const d = pipelineOf(p.events, p.meta.id, T0 + 3600e3, p.tokens);
  assert.ok(d.flows[0].run.stages.every((s) => totalTok(s.used) > 0));
});

test('server ties a subagent file to its Agent call through meta.json', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fleet-tok-'));
  const proj = join(dir, 'projects', '-code-shop');
  const subs = join(proj, 'sess-2', 'subagents');
  mkdirSync(subs, { recursive: true });
  const lines = [
    prompt('entregar', 0),
    call('m1', usage(5, 50, 500, 2000), [{ type: 'tool_use', id: 'a1', name: 'Agent', input: { subagent_type: 'agent-fleet-3d:engineer', description: 'Implementar', prompt: 'Pasta X' } }], 1),
    result('a1', 20, 'feito'),
  ].map((l) => ({ ...l, sessionId: 'sess-2' }));
  writeFileSync(join(proj, 'sess-2.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  // the first line of the file is not the prompt, so only meta.json can tie it to the call
  writeFileSync(join(subs, 'agent-ag1.jsonl'), JSON.stringify({ type: 'assistant', message: { id: 'e1', usage: usage(2, 20, 200, 2000), content: [{ type: 'tool_use', id: 's1', name: 'Bash', input: { description: 'npm test' } }] }, timestamp: at(3), isSidechain: true }) + '\n');
  writeFileSync(join(subs, 'agent-ag1.meta.json'), JSON.stringify({ agentType: 'agent-fleet-3d:engineer', toolUseId: 'a1' }));
  process.env.AGENT_FLEET_CLAUDE_DIR = dir;
  const { createHistory } = await import('../server/history.mjs');
  const h = createHistory({ cacheFile: join(dir, 'home', 'idx.json') });
  assert.equal(h.tokens('sess-2'), null, 'nothing was read yet');
  const d = h.detail('sess-2');
  assert.equal(totalTok(d.turns[0].agents[0].used), 2222);
  assert.equal(totalTok(d.meta.tokens.total), 2555 + 2222);
  assert.equal(totalTok(d.pipeline.flows[0].run.stages[1].used), 2222);
  assert.equal(totalTok(h.tokens('sess-2').agents.ag1), 2222, 'the live view finds the agent by the id in the file name');
});

test('favorites grouping keeps the order of the app and leaves the rest below', () => {
  const chats = [
    { id: 'a', updated: 9 },
    { id: 'b', updated: 1, fav: 0 },
    { id: 'c', updated: 8, fav: 2 },
    { id: 'd', updated: 5 },
    { id: 'e', updated: 7, fav: 1 },
  ];
  const g = groupChats(chats, 'favorites');
  assert.deepEqual(g.map((x) => x.key), ['fav', 'rest']);
  assert.equal(g[0].label, 'Favoritos');
  assert.deepEqual(g[0].chats.map((c) => c.id), ['b', 'e', 'c'], 'pinned order, not date');
  assert.deepEqual(g[1].chats.map((c) => c.id), ['a', 'd'], 'the rest, newest first');
  assert.deepEqual(groupChats(chats.filter((c) => c.fav == null), 'favorites').map((x) => x.key), ['rest']);
});

test('favorites come from the desktop app: starred sessions, in the pinned order', async () => {
  const { createFavorites } = await import('../server/favorites.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'fleet-fav-'));
  const sess = join(dir, 'claude-code-sessions', 'acc', 'org');
  mkdirSync(sess, { recursive: true });
  const session = (id, cli, extra) => writeFileSync(join(sess, `local_${id}.json`), JSON.stringify({ sessionId: `local_${id}`, cliSessionId: cli, ...extra }));
  session('1', 'chat-1', { isStarred: true });
  session('2', 'chat-2', { isStarred: true });
  session('3', 'chat-3', { isStarred: false }); // unpinned, still in the order list
  session('4', 'chat-4', {}); // never pinned
  session('5', 'chat-5', { isStarred: true, lastActivityAt: 50 }); // pinned, missing from the order list
  session('6', null, { isStarred: true }); // no transcript yet
  writeFileSync(join(sess, 'local_7.json'), '{ broken');
  writeFileSync(join(sess, 'scheduled-tasks.json'), JSON.stringify({ isStarred: true, cliSessionId: 'not-a-session' }));
  writeFileSync(join(dir, 'claude_desktop_config.json'), JSON.stringify({ preferences: { epitaxyPrefs: { 'dframe-local-slice': { pinnedOrder: ['code:local_2', 'code:local_3', 'code:local_1'] } } } }));

  const favs = createFavorites({ dir, ttl: 0 });
  assert.deepEqual([...favs.map()], [['chat-2', 0], ['chat-1', 1], ['chat-5', 2]]);

  // unpinning in the app is picked up on the next read
  session('2', 'chat-2', { isStarred: false, pad: 'changed size' });
  assert.deepEqual([...favs.map()], [['chat-1', 0], ['chat-5', 1]]);

  // the app's files are not ours: a missing folder or an unexpected config is just "no favorites"
  assert.equal(createFavorites({ dir: join(dir, 'nope') }).map().size, 0);
  writeFileSync(join(dir, 'claude_desktop_config.json'), '{"preferences":{"epitaxyPrefs":"other shape"}}');
  assert.deepEqual([...createFavorites({ dir }).map().keys()], ['chat-5', 'chat-1'], 'without the order list, the most recently used first');
});

test('status grouping puts what needs you first', () => {
  const now = Date.now();
  const metas = demoTranscripts(now).map((t) => parseTranscript(t.lines, { subagents: t.subagents }).meta);
  const statuses = new Set(metas.map((m) => chatStatus(m)));
  assert.ok(statuses.has('shipped'), 'some demo chat went all the way to git');
  assert.ok(statuses.has('done'));
  const chats = [
    { id: 'a', updated: 5, pipelineStatus: 'complete' },
    { id: 'b', updated: 4, live: true, status: 'waiting' },
    { id: 'c', updated: 3, pipelineStatus: 'blocked' },
    { id: 'd', updated: 2, lastErrors: 2 },
    { id: 'e', updated: 1, live: true, status: 'running' },
    { id: 'f', updated: 0 },
  ];
  const g = groupChats(chats, 'status');
  assert.deepEqual(g.map((x) => x.key), ['waiting', 'working', 'blocked', 'error', 'shipped', 'done']);
  assert.equal(g[0].label, 'Esperando sua resposta');
});
