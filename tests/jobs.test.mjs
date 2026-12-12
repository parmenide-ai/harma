// Headless jobs as they fail in practice: herdr drops a job's name, a CLI
// exits at once, a session that belongs to someone else, a stale model list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox, CODEX_MODELS_CACHE } from './helpers.mjs';
import { main } from '../src/cli.mjs';
import { cmdRun } from '../src/run.mjs';
import { readEvents, agentsFromEvents } from '../src/state.mjs';
import { findCodexSession } from '../src/usage.mjs';

const run = (sb, args, extra) => main(args, sb.opts(extra));
const agents = (sb) => agentsFromEvents(readEvents(sb.project));
const calls = (sb, tool, g, c) => (sb.state()[tool]?.calls ?? []).filter((x) => x[0] === g && (!c || x[1] === c));
const jobOf = (a) => JSON.parse(readFileSync(join(a.run_dir, 'job.json'), 'utf8'));
const capture = () => { let text = ''; return { err: (s) => { text += s; }, text: () => text }; };
const INSIDE = { HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w9', HERDR_TAB_ID: 'w9:t1', HERDR_PANE_ID: 'w9:p1' };
const STDERR = 'Not inside a trusted directory and --skip-git-repo-check was not specified.';

async function project({ backend = 'herdr', bins } = {}) {
  const sb = sandbox(bins ? { bins } : {});
  if (backend === 'herdr') Object.assign(sb.env, INSIDE);
  await run(sb, ['init', '--orchestrator', 'claude:claude-opus-5-5', '--effort', 'high', '--backend', backend]);
  sb.clear();
  return sb;
}
const dispatch = (sb, name, model, extra = [], env = {}, opts = {}) =>
  run(sb, ['dispatch', '--name', name, '--model', model, '--prompt', 'cerca le fonti', '--yes', ...extra], { env: { ...sb.env, ...env }, ...opts });

/** A Codex session log, as Codex writes it under ~/.codex/sessions. */
function codexSession(sb, { id, cwd, at = new Date(), originator }) {
  const dir = join(sb.home, '.codex', 'sessions', '2026', '12', '12');
  mkdirSync(dir, { recursive: true });
  const meta = { timestamp: at.toISOString(), type: 'session_meta', payload: { id, timestamp: at.toISOString(), cwd, originator, cli_version: '0.177.3' } };
  writeFileSync(join(dir, `rollout-2026-12-12T16-58-13-${id}.jsonl`), JSON.stringify(meta) + '\n');
}

// ── herdr and the job's name ──────────────────────────────────────────────
test('herdr drops a job\'s name when it recognizes the CLI: dispatch finds the job on its pane, status follows it', async () => {
  const sb = await project();
  assert.equal(await dispatch(sb, 'consulto', 'claude:claude-sonnet-5-5', ['--headless'], { FAKE_RUN_NAME_DROPPED: '1' }), 0);
  assert.equal(sb.state().herdr.agents[0].name, null);
  assert.equal(calls(sb, 'herdr', 'tab', 'close').length, 0); // the job was not taken for dead
  sb.clear();
  await run(sb, ['status', '--json']);
  const row = JSON.parse(sb.output()).agents[0];
  assert.deepEqual([row.registro, row.stato], ['aperto', 'working']);
});

test('runner: when herdr drops the job\'s name, the runner gives it back', async () => {
  const sb = sandbox();
  const dir = join(sb.root, 'run');
  mkdirSync(dir, { recursive: true });
  // A CLI herdr recognizes: herdr drops the name when it starts, and again just before it ends.
  writeFileSync(join(sb.bin, 'fakecli'), `#!/usr/bin/env node
const fs = require('fs');
const drop = () => { const st = JSON.parse(fs.readFileSync(process.env.FAKE_STATE, 'utf8')); for (const a of st.herdr.agents) a.name = null; fs.writeFileSync(process.env.FAKE_STATE, JSON.stringify(st)); };
drop();
setTimeout(() => { drop(); console.log('fatto'); }, 400);
`, { mode: 0o755 });
  writeFileSync(join(dir, 'prompt.md'), 'x');
  const job = {
    name: 'scout', harness: 'claude', model: 'claude-fable-5-2', argv: ['fakecli'], env: {}, prompt: { via: 'stdin' },
    prompt_file: join(dir, 'prompt.md'), run_dir: dir, cwd: null, report: true, keep_alive: false,
    session_id: null, resume_argv: null, session_pattern: null, timeout_sec: 30,
  };
  writeFileSync(join(dir, 'job.json'), JSON.stringify(job));
  const quiet = { write() {}, on() {} };
  await cmdRun({ _: [join(dir, 'job.json')] }, { env: { ...sb.env, HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1' }, stdout: quiet, stderr: quiet, nameFastMs: 20 });
  const h = sb.state().herdr;
  assert.equal(h.agents[0].name, 'scout');
  assert.ok(calls(sb, 'herdr', 'agent', 'get').length >= 2); // it checked while the CLI ran, not only at the end
});

// ── codex exec, read-only ─────────────────────────────────────────────────
test('codex exec runs outside a git repository; --read-only uses the CLI\'s own read-only mode', async () => {
  const sb = await project();
  assert.equal(await dispatch(sb, 'astra', 'codex:gpt-6.3-astra', ['--effort', 'max', '--headless', '--read-only']), 0);
  const job = jobOf(agents(sb)[0]);
  assert.deepEqual(job.argv.slice(0, 5), ['codex', 'exec', '--skip-git-repo-check', '--sandbox', 'read-only']);
  assert.equal(job.argv.at(-1), '-');
  assert.equal(readEvents(sb.project).find((e) => e.type === 'started').read_only, true);

  assert.equal(await dispatch(sb, 'plain', 'codex:gpt-6.3-astra', ['--headless']), 0);
  const plain = jobOf(agents(sb).find((a) => a.name === 'plain'));
  assert.deepEqual(plain.argv.slice(0, 3), ['codex', 'exec', '--skip-git-repo-check']);
  assert.ok(!plain.argv.includes('read-only'));

  assert.equal(await dispatch(sb, 'fable', 'claude:claude-sonnet-5-5', ['--headless', '--read-only']), 0);
  const fable = jobOf(agents(sb).find((a) => a.name === 'fable'));
  assert.deepEqual(fable.argv.slice(-3), ['--permission-mode', 'plan', '-p']);

  sb.clear();
  assert.equal(await run(sb, ['dispatch', '--name', 'plan', '--model', 'codex:gpt-6.3-astra', '--headless', '--read-only', '--prompt', 'x']), 3);
  assert.match(sb.output(), /Modo: non interattivo .* · sola lettura \(--sandbox read-only\)/);
});

test('--read-only is refused for an interactive agent and for a CLI with no read-only mode harma knows', async () => {
  const sb = await project({ bins: ['herdr', 'hc', 'codexbar', 'claude', 'codex', 'mmx'] });
  let e = capture();
  assert.equal(await dispatch(sb, 'live', 'codex:gpt-6.3-astra', ['--read-only'], {}, { err: e.err }), 1);
  assert.match(e.text(), /--read-only vale per i lavori non interattivi/);
  e = capture();
  assert.equal(await dispatch(sb, 'chat', 'mmx:minimax-m3.1-flash', ['--read-only'], {}, { err: e.err }), 1);
  assert.match(e.text(), /non conosce una modalità di sola lettura per mmx[\s\S]*claude, codex/);
  assert.equal(agents(sb).length, 0);
});

// ── a CLI that exits at once ──────────────────────────────────────────────
test('hc: a headless job whose CLI exits at once fails the dispatch with its stderr, is closed, and has no session', async () => {
  const sb = await project({ backend: 'hc' });
  const code = await run(sb, ['dispatch', '--name', 'consulto-astra', '--model', 'codex:gpt-6.3-astra', '--effort', 'max', '--headless', '--prompt', 'x', '--yes', '--json'],
    { env: { ...sb.env, FAKE_RUN_FAIL: STDERR } });
  assert.equal(code, 1);
  const out = JSON.parse(sb.output());
  assert.deepEqual([out.started, out.failed, out.session_id], [false, true, null]);
  assert.equal(out.stderr, STDERR);
  const [a] = agents(sb);
  assert.deepEqual([a.state, a.session_id], ['closed', null]);
  assert.ok(!a.history.includes('prompted'));
  assert.equal(calls(sb, 'hc', 'kill').length, 1);
  assert.equal(calls(sb, 'hc', 'rm').length, 1);
});

test('herdr: the same failure closes the job\'s tab and says what the CLI wrote', async () => {
  const sb = await project();
  assert.equal(await dispatch(sb, 'consulto', 'codex:gpt-6.3-astra', ['--headless'], { FAKE_RUN_FAIL: STDERR }), 1);
  assert.match(sb.output(), /NON PARTITO: consulto .* uscito subito, errore \(exit 1\)[\s\S]*Not inside a trusted directory/);
  assert.equal(calls(sb, 'herdr', 'tab', 'close').length, 1);
  assert.equal(agents(sb)[0].state, 'closed');
});

test('a job that ends fine at once is not a failure', async () => {
  const sb = await project();
  assert.equal(await dispatch(sb, 'rapido', 'codex:gpt-6.3-astra', ['--headless', '--json'], { FAKE_RUN_FINISH: '1' }), 0);
  assert.equal(JSON.parse(sb.output()).started, true);
  assert.equal(agents(sb)[0].state, 'open');
});

// ── whose session ─────────────────────────────────────────────────────────
test('cleanup: a headless job that ended without a session gets none, not a codex exec run in the same folder', async () => {
  const sb = await project();
  assert.equal(await dispatch(sb, 'consulto-astra', 'codex:gpt-6.3-astra', ['--headless']), 0);
  const [a] = agents(sb);
  // It failed after a while, before Codex opened a session; meanwhile the orchestrator ran codex exec there.
  writeFileSync(join(a.run_dir, 'result.json'), JSON.stringify({ exit_code: 1, signal: null, session_id: null, ended_at: 'now' }));
  const st = sb.state(); st.herdr.agents[0].agent_status = 'done'; writeFileSync(sb.statePath, JSON.stringify(st));
  codexSession(sb, { id: 'exec-of-the-orchestrator', cwd: a.cwd, originator: 'codex_exec' });
  sb.clear();
  assert.equal(await run(sb, ['cleanup', '--json']), 0);
  const [r] = JSON.parse(sb.output()).report;
  assert.equal(r.azione, 'chiuso');
  assert.equal(agents(sb)[0].session_id, null);
});

test('the log search for an interactive Codex agent skips codex exec runs and sessions other agents own', () => {
  const sb = sandbox();
  const cwd = '/work/terme';
  const t0 = Date.now() - 60_000;
  codexSession(sb, { id: 'exec-run', cwd, at: new Date(t0 + 1000), originator: 'codex_exec' });
  codexSession(sb, { id: 'other-agent', cwd, at: new Date(t0 + 2000), originator: 'codex-tui' });
  codexSession(sb, { id: 'mine', cwd, at: new Date(t0 + 3000), originator: 'codex-tui' });
  assert.equal(findCodexSession({ env: sb.env, cwd, sinceMs: t0, exclude: ['other-agent'] }), 'mine');
  assert.equal(findCodexSession({ env: sb.env, cwd, sinceMs: t0 }), 'other-agent');
});

// ── Codex's model list ────────────────────────────────────────────────────
function codexWithModels(sb) {
  // codex-cli 0.177.3, whose `debug models` lists GPT-6.3 Astra (unless offline).
  writeFileSync(join(sb.bin, 'codex'), `#!/usr/bin/env node
const a = process.argv.slice(2);
const fs = require('fs');
if (a[0] === '--version') console.log('codex-cli 0.177.3');
else if (a[0] === 'debug' && a[1] === 'models' && !process.env.FAKE_CODEX_OFFLINE) {
  fs.appendFileSync(process.env.FAKE_STATE + '.codex', 'debug models\\n');
  console.log(JSON.stringify({ models: [{ slug: 'gpt-6.3-astra', default_reasoning_level: 'medium', supported_reasoning_levels: [{ effort: 'medium' }, { effort: 'max' }] }] }));
} else process.exit(1);
`, { mode: 0o755 });
}
const codexRows = (sb) => JSON.parse(sb.output()).models.filter((m) => m.harness === 'codex');

test('a Codex model list written by another Codex version is fetched again from the installed one', async () => {
  const sb = sandbox();
  codexWithModels(sb);
  sb.write('.codex/models_cache.json', { ...CODEX_MODELS_CACHE, client_version: '0.176.0' });
  assert.equal(await run(sb, ['models', '--json']), 0);
  const rows = codexRows(sb);
  assert.deepEqual(rows.map((m) => m.model), ['gpt-6.3-astra']);
  assert.match(rows[0].source, /codex debug models \(Codex 0\.177\.3/);
});

test('offline, the old list stays and says it may lack models; a list from the installed version is used as is', async () => {
  const sb = sandbox();
  codexWithModels(sb);
  sb.write('.codex/models_cache.json', { ...CODEX_MODELS_CACHE, client_version: '0.176.0' });
  assert.equal(await run(sb, ['models', '--json'], { env: { ...sb.env, FAKE_CODEX_OFFLINE: '1' } }), 0);
  let rows = codexRows(sb);
  assert.ok(rows.some((m) => m.model === 'gpt-6-astra'));
  assert.match(rows[0].source, /scritta da Codex 0\.176\.0, installato 0\.177\.3; può mancare qualche modello/);

  sb.clear();
  sb.write('.codex/models_cache.json', { ...CODEX_MODELS_CACHE, client_version: '0.177.3' });
  assert.equal(await run(sb, ['models', '--json']), 0);
  rows = codexRows(sb);
  assert.match(rows[0].source, /^~\/\.codex\/models_cache\.json \(2026-11-08\)$/);
  assert.throws(() => readFileSync(sb.statePath + '.codex', 'utf8')); // codex debug models never ran
});

// ── after the review ──────────────────────────────────────────────────────
test('a Claude Code job that exits at once keeps no session, though harma chose its id up front', async () => {
  const sb = await project();
  assert.equal(await dispatch(sb, 'consulto-fable', 'claude:claude-sonnet-5-5', ['--headless'], { FAKE_RUN_FAIL: 'model not found' }), 1);
  const [a] = agents(sb);
  assert.ok(readEvents(sb.project).find((e) => e.type === 'started').session_id); // chosen up front
  assert.deepEqual([a.state, a.session_id], ['closed', null]);
});

test('a --worktree job that exits at once leaves no worktree behind, so the same dispatch can run again', async () => {
  const sb = await project();
  assert.equal(await dispatch(sb, 'consulto', 'codex:gpt-6.3-astra', ['--headless', '--worktree'], { FAKE_RUN_FAIL: STDERR }), 1);
  assert.match(sb.output(), /worktree rimosso/);
  assert.equal(sb.state().herdr.removedWorktrees.length, 1);
  sb.clear();
  assert.equal(await dispatch(sb, 'consulto', 'codex:gpt-6.3-astra', ['--headless', '--worktree']), 0);
});

test('a job harma stopped at its --max-time within the first seconds is not reported as a CLI that refused it', async () => {
  const sb = await project();
  const { HerdrBackend } = await import('../src/backends.mjs');
  const backend = new HerdrBackend({ env: sb.env });
  const real = backend.startHeadless.bind(backend);
  backend.startHeadless = async (o) => {
    const res = await real(o);
    const job = JSON.parse(readFileSync(o.command.at(-1), 'utf8'));
    writeFileSync(join(job.run_dir, 'result.json'), JSON.stringify({ exit_code: null, signal: 'SIGTERM', timed_out: true, session_id: null, ended_at: 'now' }));
    return res;
  };
  assert.equal(await dispatch(sb, 'breve', 'codex:gpt-6.3-astra', ['--headless', '--max-time', '1', '--json'], {}, { backend }), 0);
  assert.equal(JSON.parse(sb.output()).started, true);
  assert.equal(agents(sb)[0].state, 'open');
});

test('models Codex hides (visibility "hide") are not listed', async () => {
  const sb = sandbox();
  sb.write('.codex/models_cache.json', { ...CODEX_MODELS_CACHE, models: [...CODEX_MODELS_CACHE.models, { slug: 'codex-auto-review', visibility: 'hide', supported_reasoning_levels: [] }] });
  assert.equal(await run(sb, ['models', '--json']), 0);
  const names = codexRows(sb).map((m) => m.model);
  assert.ok(names.includes('gpt-6.1-sol'));
  assert.ok(!names.includes('codex-auto-review') && !names.includes('gpt-hidden'));
});
