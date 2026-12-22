// Images, image editing, video, speech, transcription and music: media
// models ranked by Artificial Analysis's media leaderboards, run as one-shot
// jobs that write a file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { sandbox } from './helpers.mjs';
import { main } from '../src/cli.mjs';
import { cmdRun } from '../src/run.mjs';
import { readEvents, agentsFromEvents, loadConfig } from '../src/state.mjs';
import { loadCatalog } from '../src/catalog.mjs';
import { refreshFromAA } from '../src/rank.mjs';
import { mediaScore } from '../src/media.mjs';
import { initState, reduce, modelList } from '../src/tui.mjs';

const run = (sb, args, extra) => main(args, sb.opts(extra));
const agents = (sb) => agentsFromEvents(readEvents(sb.project));
const jobOf = (a) => JSON.parse(readFileSync(join(a.run_dir, 'job.json'), 'utf8'));
const capture = () => { let text = ''; return { err: (s) => { text += s; }, text: () => text }; };
const INSIDE = { HERDR_ENV: '1', HERDR_WORKSPACE_ID: 'w9', HERDR_TAB_ID: 'w9:t1', HERDR_PANE_ID: 'w9:p1' };
const BINS = ['herdr', 'hc', 'codexbar', 'claude', 'codex', 'mmx', 'gemini-api'];

async function project({ bins = BINS } = {}) {
  const sb = sandbox({ bins });
  Object.assign(sb.env, INSIDE);
  await run(sb, ['init', '--orchestrator', 'claude:claude-opus-5-5', '--effort', 'high', '--backend', 'herdr']);
  sb.clear();
  return sb;
}
const plan = async (sb, args) => {
  sb.clear();
  const code = await run(sb, ['dispatch', ...args, '--json']);
  return { code, plan: code === 3 ? JSON.parse(sb.output()).plan : null };
};

// ── what harma knows ──────────────────────────────────────────────────────
test('models lists media models with their jobs; rank and route order them by AA Elo or WER', async () => {
  const sb = await project();
  await run(sb, ['models', '--json']);
  const rows = JSON.parse(sb.output()).models;
  const nano = rows.find((m) => m.model === 'gemini-nano-banana-3');
  assert.deepEqual([nano.harness, nano.jobs, nano.efforts], ['gemini-api', ['immagini', 'modifica-immagini'], []]);
  assert.deepEqual(rows.find((m) => m.model === 'minimax-m4').jobs, []); // an agent's model

  sb.clear();
  await run(sb, ['rank', '--task-type', 'immagini', '--json']);
  const ranked = JSON.parse(sb.output()).rows;
  assert.deepEqual(ranked.map((r) => r.model), ['gemini-nano-banana-3', 'minimax-image-01']); // unknown Elo last
  assert.equal(ranked[0].text, 'Elo 1212 ±14');
  sb.clear();
  await run(sb, ['rank', '--json']);
  assert.ok(!JSON.parse(sb.output()).rows.some((r) => r.model === 'gemini-nano-banana-3')); // the intelligence table is for agents

  sb.clear();
  await run(sb, ['route', 'music', '--json']); // an alias
  const res = JSON.parse(sb.output());
  assert.equal(res.profile.type, 'musica');
  assert.deepEqual(res.candidates.map((r) => `${r.harness}:${r.model}`), ['gemini-api:lyria-3.5', 'mmx:minimax-music-2.6']);
  sb.clear();
  await run(sb, ['route', 'sviluppo', '--json']);
  assert.ok(!JSON.parse(sb.output()).candidates.some((r) => r.harness === 'gemini-api'));
  sb.clear();
  await run(sb, ['route', 'immagini', '--json']);
  assert.match(JSON.parse(sb.output()).skipped[0].reason, /Elo sconosciuto/); // mmx image-01 has no AA score
});

test('transcription ranks by word error rate: fewer errors, higher score', () => {
  const m = { media: { trascrizione: { wer: 0.026 } } };
  assert.deepEqual(mediaScore(m, 'trascrizione'), { score: 974, text: 'WER 2.6%', wer: 0.026 });
  assert.equal(mediaScore({ media: { immagini: { elo: null } } }, 'immagini').score, null);
});

test('select: media jobs get proposals and take media models; the TUI lists only models that do the job', async () => {
  const sb = await project();
  await run(sb, ['select', '--show', '--json']);
  const voce = JSON.parse(sb.output()).rows.find((r) => r.lavoro === 'voce');
  assert.equal(voce.proposta, 'gemini-api:gemini-3.8-flash-tts → mmx:minimax-speech-2.8-hd');
  sb.clear();
  assert.equal(await run(sb, ['select', '--set', 'immagini=gemini-api:gemini-nano-banana-3|mmx:minimax-image-01']), 0);
  assert.deepEqual(loadConfig(sb.project).roster.immagini.picks.map((p) => [p.model, p.effort]), [['gemini-nano-banana-3', null], ['minimax-image-01', null]]);

  const models = [
    { harness: 'claude', model: 'claude-opus-5-5', efforts: [{ effort: 'high', index: 50 }], best: { effort: 'high', index: 50 }, credit: 'ok' },
    { harness: 'gemini-api', model: 'gemini-nano-banana-3', efforts: [{ effort: null, index: null }], credit: 'sconosciuto', jobs: ['immagini', 'modifica-immagini'], media: { immagini: { score: 1212, text: 'Elo 1212 ±14' } } },
    { harness: 'mmx', model: 'minimax-music-2.6', efforts: [{ effort: null, index: null }], credit: 'ok', jobs: ['musica'], media: { musica: { score: 992, text: 'Elo 992 ±15' } } },
  ];
  const tuiRows = [
    { type: 'sviluppo', label: 'dev', proposal: null, choice: null, original: null },
    { type: 'immagini', label: 'img', proposal: null, choice: null, original: null },
  ];
  let s = initState({ rows: tuiRows, models });
  assert.deepEqual(modelList(s).filter((m) => !m.none).map((m) => m.model), ['claude-opus-5-5']);
  s = reduce(s, 'down');
  assert.deepEqual(modelList(s).filter((m) => !m.none).map((m) => m.model), ['gemini-nano-banana-3']);
  s = ['return', 'down', 'return'].reduce(reduce, s); // open the list, past "no model", choose: no effort step
  assert.deepEqual(s.rows[1].choice.picks, [{ harness: 'gemini-api', model: 'gemini-nano-banana-3', effort: null }]);
  assert.equal(s.view, 'picks');
});

// ── the dispatch plan ─────────────────────────────────────────────────────
test('dispatch: an image job is a one-shot job whose prompt goes as an argument and whose result is a file', async () => {
  const sb = await project();
  let { code, plan: p } = await plan(sb, ['--name', 'hero', '--task-type', 'immagini', '--prompt', 'un faro']);
  assert.equal(code, 3);
  assert.deepEqual([p.mode, p.media.job, p.effort], ['headless', 'immagini', null]);
  assert.deepEqual(p.argv.slice(0, 5), ['gemini-api', 'image', '--no-interactive', '--model', 'gemini-nano-banana-3']);
  assert.deepEqual(p.argv.slice(-2), ['--out', '.harma/runs/hero-<ora>/out']);

  ({ plan: p } = await plan(sb, ['--name', 'hero', '--task-type', 'immagini', '--prompt', 'un faro', '--out', 'assets/hero.png']));
  assert.deepEqual(p.argv.slice(-2), ['--out', join(sb.project, 'assets', 'hero.png')]);
  assert.deepEqual(p.media.outputs, { file: join(sb.project, 'assets', 'hero.png') });

  writeFileSync(join(sb.project, 'foto.png'), 'PNG');
  ({ plan: p } = await plan(sb, ['--name', 'blu', '--model', 'gemini-api:gemini-nano-banana-3', '--input', 'foto.png', '--prompt', 'rendila blu']));
  assert.equal(p.media.job, 'modifica-immagini'); // an image model given a picture edits it
  assert.deepEqual(p.argv.slice(5, 7), ['-i', join(sb.project, 'foto.png')]);
});

test('dispatch: MiniMax video, speech and music use their own flags', async () => {
  const sb = await project();
  writeFileSync(join(sb.project, 'primo.png'), 'PNG');
  let { plan: p } = await plan(sb, ['--name', 'clip', '--model', 'mmx:minimax-hailuo-2.3', '--input', 'primo.png', '--prompt', 'onde']);
  assert.deepEqual(p.argv.slice(0, 3), ['mmx', 'video', 'generate']);
  assert.deepEqual(p.argv.slice(p.argv.indexOf('--first-frame'), p.argv.indexOf('--first-frame') + 2), ['--first-frame', join(sb.project, 'primo.png')]);
  assert.match(p.argv[p.argv.indexOf('--download') + 1], /out\/video\.mp4$/);
  ({ plan: p } = await plan(sb, ['--name', 'canzone', '--model', 'mmx:minimax-music-2.6', '--prompt', 'rock']));
  assert.ok(p.argv.includes('--lyrics-optimizer')); // a song needs lyrics: mmx writes them
  ({ plan: p } = await plan(sb, ['--name', 'img', '--model', 'mmx:minimax-image-01', '--prompt', 'un faro']));
  assert.ok(!p.argv.includes('--model')); // mmx image has one model and no flag for it
  assert.equal(p.argv[p.argv.length - 2], '--out-dir');
});

test('dispatch refuses media jobs that lack what they need, and media options on an agent', async () => {
  const sb = await project();
  const fails = async (args, re) => {
    const e = capture();
    assert.equal(await run(sb, ['dispatch', ...args], { err: e.err }), 1);
    assert.match(e.text(), re);
  };
  await fails(['--name', 'tr', '--task-type', 'trascrizione'], /parte da un file: passa --input/);
  await fails(['--name', 'ed', '--task-type', 'modifica-immagini', '--prompt', 'x'], /parte da un file/);
  await fails(['--name', 'tr', '--task-type', 'trascrizione', '--input', 'manca.mp3'], /manca\.mp3 non esiste/);
  await fails(['--name', 'im', '--task-type', 'immagini'], /parte da una descrizione/);
  await fails(['--name', 'im', '--task-type', 'immagini', '--prompt', 'x', '--out', 'senza-estensione'], /un file con la sua estensione/);
  await fails(['--name', 'ag', '--model', 'claude:claude-sonnet-5-5', '--prompt', 'x', '--out', 'a.png'], /--input e --out valgono per immagini/);
  await fails(['--name', 'ro', '--task-type', 'immagini', '--prompt', 'x', '--read-only'], /--read-only non vale per immagini/);
  await fails(['--name', 'tt', '--task-type', 'ricerca', '--model', 'gemini-api:gemini-nano-banana-3', '--prompt', 'x'], /fa immagini, modifica-immagini, non ricerca/);
  writeFileSync(join(sb.project, 'a.png'), 'PNG');
  writeFileSync(join(sb.project, 'b.png'), 'PNG');
  await fails(['--name', 'v2', '--model', 'mmx:minimax-hailuo-2.3', '--input', 'a.png,b.png', '--prompt', 'x'], /al massimo 1 file/);
  assert.equal(agents(sb).length, 0);
});

// ── running it ────────────────────────────────────────────────────────────
test('dispatch --yes: the job writes into its run folder; read, status and cleanup follow it', async () => {
  const sb = await project();
  assert.equal(await run(sb, ['dispatch', '--name', 'hero', '--task-type', 'immagini', '--prompt', 'un faro', '--yes', '--wait', '--json'], { env: { ...sb.env, FAKE_RUN_FINISH: '1' }, pollMs: 10 }), 0);
  const out = JSON.parse(sb.output());
  const [a] = agents(sb);
  const job = jobOf(a);
  assert.deepEqual([job.media, job.prompt], ['immagini', { via: 'arg' }]);
  assert.deepEqual(job.outputs, { dir: join(a.run_dir, 'out') });
  assert.deepEqual(out.files, [join(a.run_dir, 'out', 'out.png')]);
  assert.equal(readEvents(sb.project).find((e) => e.type === 'started').media, 'immagini');

  sb.clear();
  await run(sb, ['read', 'hero']);
  assert.match(sb.output(), /\(hero, immagini: done · file: .*out\.png\)/);
  sb.clear();
  await run(sb, ['status', '--json']);
  assert.equal(JSON.parse(sb.output()).agents[0].modo, 'immagini');
  sb.clear();
  assert.equal(await run(sb, ['cleanup', '--json']), 0);
  const [closed] = JSON.parse(sb.output()).report;
  assert.equal(closed.azione, 'chiuso');
  assert.match(closed.motivo, /file: .*out\.png/); // a media job's result is its file
  assert.equal(agents(sb)[0].session_id, null);
});

test('runner: the prompt as an argument, the output folder made, only the files the job wrote', async () => {
  const sb = sandbox();
  const dir = join(sb.root, 'run');
  const out = join(dir, 'out');
  mkdirSync(dir, { recursive: true });
  // Writes an image where --out points, after an old file was already there.
  writeFileSync(join(sb.bin, 'fakeimg'), `#!/usr/bin/env node
const fs = require('fs');
const a = process.argv.slice(2);
const o = a[a.indexOf('--out') + 1];
fs.writeFileSync(o + '/gemini-image-1.png', 'PNG');
console.log(o + '/gemini-image-1.png prompt=' + a.at(-1));
`, { mode: 0o755 });
  writeFileSync(join(dir, 'prompt.md'), 'un faro al tramonto');
  const job = {
    name: 'hero', harness: 'gemini-api', model: 'gemini-nano-banana-3', argv: ['fakeimg', 'image', '--out', out], env: {},
    prompt: { via: 'arg' }, prompt_file: join(dir, 'prompt.md'), run_dir: dir, cwd: null, report: false, keep_alive: false,
    session_id: null, resume_argv: null, session_pattern: null, timeout_sec: 30, media: 'immagini', outputs: { dir: out },
  };
  writeFileSync(join(dir, 'job.json'), JSON.stringify(job));
  const quiet = { write() {}, on() {} };
  const res = await cmdRun({ _: [join(dir, 'job.json')] }, { env: sb.env, stdout: quiet, stderr: quiet });
  assert.equal(res.exitCode, 0);
  const result = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8'));
  assert.deepEqual(result.files, [join(out, 'gemini-image-1.png')]);
  assert.match(readFileSync(join(dir, 'output.md'), 'utf8'), /prompt=un faro al tramonto/);

  // A --out file that the CLI didn't write is no result.
  const job2 = { ...job, argv: ['fakeimg', 'image', '--out', out], outputs: { file: join(sb.root, 'elsewhere', 'hero.png') } };
  writeFileSync(join(dir, 'job.json'), JSON.stringify(job2));
  await cmdRun({ _: [join(dir, 'job.json')] }, { env: sb.env, stdout: quiet, stderr: quiet });
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')).files, []);
  assert.ok(existsSync(join(sb.root, 'elsewhere'))); // its folder was made for it
});

// ── fresh scores ──────────────────────────────────────────────────────────
test('rank --refresh reads each media leaderboard once and keeps the new scores', async () => {
  const sb = sandbox();
  const catalog = loadCatalog({ env: sb.env });
  const urls = [];
  const boards = {
    'text-to-image': [{ slug: 'nano-banana-3', elo: 1230, ci_95: 9 }],
    'image-editing': [{ slug: 'nano-banana-3', elo: 1190, ci_95: 9 }],
    'speech-to-text': [{ name: 'Gemini 3.5 Transcribe', aa_wer_index: 0.021 }],
    'music/with-vocals': [{ name: 'Lyria 3.5', elo: 1060, ci_95: 12 }],
  };
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url.includes('/language/')) return { ok: true, json: async () => ({ intelligence_index_version: 5.1, pagination: { page: 1, has_more: false }, data: [] }) };
    const board = Object.keys(boards).find((b) => url.includes(`/media/${b}/`));
    return board ? { ok: true, json: async () => ({ data: boards[board] }) } : { ok: false, status: 403 };
  };
  const res = await refreshFromAA(catalog, { env: { ...sb.env, AA_API_KEY: 'k' }, fetchImpl });
  assert.equal(urls.filter((u) => u.includes('/media/')).length, 6);
  assert.ok(res.changes.some((c) => c.model === 'gemini-nano-banana-3' && c.job === 'immagini' && c.new === 1230));
  assert.ok(res.changes.some((c) => /classifica text-to-video non letta: HTTP 403/.test(c.change)));
  const fresh = loadCatalog({ env: sb.env });
  assert.equal(fresh.models['gemini-nano-banana-3'].media.immagini.elo, 1230);
  assert.equal(fresh.models['gemini-3.5-transcribe'].media.trascrizione.wer, 0.021);
  assert.equal(fresh.models['gemini-omni-1.2-flash'].media.video.elo, 1112); // a board not read keeps the bundled score
});
