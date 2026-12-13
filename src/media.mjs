// Media jobs: images, image editing, video, speech, transcription, music.
// Each job maps to an Artificial Analysis media leaderboard (Elo from blind
// comparisons, or word error rate for transcription), and each media CLI has
// its own command, flags and way of writing the result to a file.
// Flags checked with each CLI's --help and --dry-run on 2026-12-13:
// gemini-api 0.7.0 (Gemini API CLI), mmx 1.0.16 (MiniMax).
import { existsSync, statSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { HarmaError } from './util.mjs';

export const MEDIA_JOBS = {
  immagini: { aa: 'text-to-image', metric: 'elo', label: 'immagini: un\'immagine da una descrizione' },
  'modifica-immagini': { aa: 'image-editing', metric: 'elo', input: 'required', label: 'modifica di immagini: cambia le immagini date come dice la descrizione' },
  video: { aa: 'text-to-video', metric: 'elo', label: 'video: un video da una descrizione (o da un primo fotogramma)' },
  voce: { aa: 'text-to-speech', metric: 'elo', label: 'voce: legge il testo ad alta voce' },
  trascrizione: { aa: 'speech-to-text', metric: 'wer', input: 'required', prompt: 'none', label: 'trascrizione: il testo di un audio o di un video' },
  musica: { aa: 'music/with-vocals', metric: 'elo', label: 'musica: un brano cantato da una descrizione' },
};

export const MEDIA_ALIASES = {
  image: 'immagini', images: 'immagini', immagine: 'immagini',
  'image-editing': 'modifica-immagini', 'image-edit': 'modifica-immagini', modifica: 'modifica-immagini',
  tts: 'voce', speech: 'voce', voice: 'voce', 'text-to-speech': 'voce',
  transcription: 'trascrizione', transcribe: 'trascrizione', stt: 'trascrizione',
  music: 'musica',
};

/** The media jobs a catalog model serves, in MEDIA_JOBS order ([] for an agent's model). */
export function mediaJobsOf(model) {
  return model?.media ? Object.keys(MEDIA_JOBS).filter((j) => model.media[j]) : [];
}

/** Score for routing (higher is better) and its text, from a model's entry for a job. */
export function mediaScore(model, job) {
  const e = model?.media?.[job];
  if (!e) return { score: null, text: '—' };
  if (MEDIA_JOBS[job].metric === 'wer') {
    if (e.wer == null) return { score: null, text: 'WER sconosciuto' };
    // Fewer errors is better: 2.6% WER scores 974.
    return { score: Math.round((1 - e.wer) * 1000), text: `WER ${(e.wer * 100).toFixed(1)}%`, wer: e.wer };
  }
  if (e.elo == null) return { score: null, text: 'Elo sconosciuto' };
  return { score: e.elo, text: `Elo ${e.elo}${e.ci_95 ? ` ±${e.ci_95}` : ''}`, elo: e.elo };
}

// How each CLI runs a job. prompt: how the description goes in ('arg', a flag
// with the text, a flag with the prompt file, or none); input: the flag for
// each input file; out: where the result goes, as a directory when the CLI
// takes one, or as a file named here.
const COMMANDS = {
  'gemini-api': {
    fixed: ['--no-interactive'],
    jobs: {
      immagini: { args: ['image'], prompt: { via: 'arg' }, input: '-i', out: { flag: '--out', dir: true } },
      'modifica-immagini': { args: ['image'], prompt: { via: 'arg' }, input: '-i', out: { flag: '--out', dir: true } },
      video: { args: ['video'], prompt: { via: 'arg' }, input: '-i', out: { flag: '--out', dir: true } },
      voce: { args: ['tts'], prompt: { via: 'file', flag: '-f' }, out: { flag: '--out', dir: true } },
      trascrizione: { args: ['transcribe'], prompt: { via: 'none' }, input: '-i', out: { flag: '--out', dir: true } },
      musica: { args: ['music'], prompt: { via: 'file', flag: '-f' }, out: { flag: '--out', dir: true } },
    },
  },
  mmx: {
    fixed: ['--non-interactive', '--quiet', '--no-color'],
    jobs: {
      // mmx image has a single model (image-01) and no --model flag.
      immagini: { args: ['image', 'generate'], model: false, prompt: { via: 'flag', flag: '--prompt' }, out: { flag: '--out', dirFlag: '--out-dir', dir: true } },
      video: { args: ['video', 'generate'], prompt: { via: 'flag', flag: '--prompt' }, input: '--first-frame', maxInputs: 1, out: { flag: '--download', file: 'video.mp4' } },
      voce: { args: ['speech', 'synthesize'], prompt: { via: 'file', flag: '--text-file' }, out: { flag: '--out', file: 'voce.mp3' } },
      // A song needs lyrics: mmx writes them from the description.
      musica: { args: ['music', 'generate'], extra: ['--lyrics-optimizer'], prompt: { via: 'flag', flag: '--prompt' }, out: { flag: '--out', file: 'musica.mp3' } },
    },
  },
};

/** The command for <harness> on <job>, or null when that CLI can't do it. */
export function mediaCommand(harness, job) {
  return COMMANDS[harness]?.jobs?.[job] ? { ...COMMANDS[harness].jobs[job], fixed: COMMANDS[harness].fixed ?? [] } : null;
}

/**
 * Which media job a dispatch runs: the task type when it is one, else the
 * model's only job; an image model with --input edits. Null for an agent.
 */
export function mediaJobFor({ taskType, model, inputs = [] }) {
  const jobs = mediaJobsOf(model);
  if (!jobs.length) {
    if (taskType && MEDIA_JOBS[taskType]) throw new HarmaError(`Il modello scelto non fa ${taskType}`, { hint: 'harma rank --task-type ' + taskType + ' elenca i modelli adatti' });
    return null;
  }
  if (taskType && MEDIA_JOBS[taskType]) {
    if (!jobs.includes(taskType)) throw new HarmaError(`Il modello scelto non fa ${taskType}`, { hint: `Fa: ${jobs.join(', ')}` });
    return taskType;
  }
  if (taskType) throw new HarmaError(`Il modello scelto fa ${jobs.join(', ')}, non ${taskType}`, { hint: `Usa --task-type ${jobs[0]}, o un modello per ${taskType}` });
  if (jobs.length === 1) return jobs[0];
  if (jobs.includes('immagini') && jobs.includes('modifica-immagini') && jobs.length === 2) return inputs.length ? 'modifica-immagini' : 'immagini';
  throw new HarmaError(`Il modello fa più lavori (${jobs.join(', ')}): scegli con --task-type`);
}

/** Absolute paths of --input "a.png,b.png", each checked to exist. */
export function mediaInputs(value, cwd) {
  if (!value) return [];
  return String(value).split(',').map((s) => s.trim()).filter(Boolean).map((p) => {
    const abs = resolve(cwd, p);
    if (!existsSync(abs)) throw new HarmaError(`--input: ${p} non esiste`);
    return abs;
  });
}

/**
 * The argv of a media job and where its result goes. `outPath` is the user's
 * --out (a file, or a directory when it ends with / or exists as one);
 * without it the result goes into `defaultDir`. Returns {argv, prompt, outputs}
 * with outputs {dir} or {file}.
 */
export function mediaSpec({ harness, binary, modelName, job, inputs = [], outPath = null, defaultDir }) {
  const cmd = mediaCommand(harness, job);
  if (!cmd) throw new HarmaError(`${harness} non fa ${job}`);
  const def = MEDIA_JOBS[job];
  if (def.input === 'required' && !inputs.length) {
    throw new HarmaError(`${job} parte da un file: passa --input <file>`, { hint: job === 'trascrizione' ? 'Un audio o un video, es. --input intervista.mp3' : 'Le immagini da modificare, es. --input foto.png' });
  }
  if (inputs.length && !cmd.input) throw new HarmaError(`${harness} non prende file in ingresso per ${job}`);
  if (cmd.maxInputs && inputs.length > cmd.maxInputs) throw new HarmaError(`${harness} prende al massimo ${cmd.maxInputs} file per ${job}`);
  const argv = [binary, ...cmd.args, ...cmd.fixed, ...(cmd.extra ?? [])];
  if (cmd.model !== false) argv.push('--model', modelName);
  for (const i of inputs) argv.push(cmd.input, i);
  const userDir = outPath && (outPath.endsWith('/') || (existsSync(outPath) && statSync(outPath).isDirectory()));
  let outputs;
  if (outPath && !userDir) {
    if (!extname(outPath)) throw new HarmaError(`--out ${outPath}: un file con la sua estensione, o una cartella che finisce con /`);
    argv.push(cmd.out.flag, outPath);
    outputs = { file: outPath };
  } else {
    const dir = outPath ? resolve(outPath) : defaultDir;
    if (cmd.out.dir) argv.push(cmd.out.dirFlag ?? cmd.out.flag, dir);
    else argv.push(cmd.out.flag, join(dir, cmd.out.file));
    outputs = cmd.out.dir ? { dir } : { file: join(dir, cmd.out.file) };
  }
  return { argv, prompt: cmd.prompt, outputs };
}

const AA_MEDIA_URL = 'https://artificialanalysis.ai/api/v2/media';

/**
 * Current Artificial Analysis media scores for the catalog's media models:
 * one request per leaderboard they appear in. A leaderboard row is matched by
 * slug, or by name where AA gives none (music, transcription).
 * Returns {media: {model: {job: score}}, changes}.
 */
export async function refreshMedia(catalog, { key, fetchImpl = fetch }) {
  const wanted = new Set();
  for (const m of Object.values(catalog.models ?? {})) for (const j of mediaJobsOf(m)) wanted.add(j);
  const media = {};
  const changes = [];
  for (const job of Object.keys(MEDIA_JOBS).filter((j) => wanted.has(j))) {
    const def = MEDIA_JOBS[job];
    let rows;
    try {
      const res = await fetchImpl(`${AA_MEDIA_URL}/${def.aa}/models/free`, { headers: { 'x-api-key': key, Accept: 'application/json', 'User-Agent': 'harma' } });
      if (!res.ok) { changes.push({ job, change: `classifica ${def.aa} non letta: HTTP ${res.status}` }); continue; }
      const body = await res.json();
      rows = Array.isArray(body) ? body : body?.data;
    } catch (e) {
      changes.push({ job, change: `classifica ${def.aa} non raggiungibile: ${e.name}` });
      continue;
    }
    if (!Array.isArray(rows)) { changes.push({ job, change: `classifica ${def.aa}: risposta inattesa` }); continue; }
    for (const [id, model] of Object.entries(catalog.models)) {
      const entry = model.media?.[job];
      if (!entry) continue;
      const row = rows.find((r) => (entry.aa_slug && r.slug === entry.aa_slug) || (entry.aa_name && r.name === entry.aa_name));
      if (!row) {
        if (entry.aa_slug || entry.aa_name) changes.push({ model: id, job, change: 'non trovato su AA' });
        continue;
      }
      const score = def.metric === 'wer' ? { wer: row.aa_wer_index ?? null } : { elo: row.elo ?? null, ci_95: row.ci_95 ?? null };
      const before = def.metric === 'wer' ? entry.wer : entry.elo;
      const after = def.metric === 'wer' ? score.wer : score.elo;
      if (before !== after) changes.push({ model: id, job, change: 'punteggio aggiornato', old: before ?? null, new: after });
      (media[id] ??= {})[job] = score;
    }
  }
  return { media, changes };
}
