// Intelligence per model x effort: the Artificial Analysis Intelligence Index.
// From the catalog snapshot, or refreshed from the AA API when a key exists
// (AA_API_KEY, or the delegation-kit key file). Missing scores stay null and
// are printed as "sconosciuto"; nothing is interpolated.
import { randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync, existsSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { aaIndex, aaCost, aaCachePath } from './catalog.mjs';
import { EFFORT_ORDER, HarmaError } from './util.mjs';
import { mediaJobsOf, mediaScore, refreshMedia } from './media.mjs';

/**
 * One row per installed model and effort, with its AA index and cost per task.
 * A media model has one row, with `media`: its score for each job it does.
 */
export function rankRows(catalog, inventoryModels) {
  const rows = [];
  for (const m of inventoryModels) {
    const model = catalog.models?.[m.model];
    const jobs = mediaJobsOf(model);
    if (jobs.length) {
      rows.push({
        harness: m.harness, model: m.model, effort: null, index: null, cost_per_task: null,
        provider: model.provider ?? null, aa_date: model.media_date ?? null, index_version: null,
        media: Object.fromEntries(jobs.map((j) => [j, mediaScore(model, j)])),
      });
      continue;
    }
    const efforts = m.efforts?.length ? m.efforts : [null];
    for (const effort of efforts) {
      rows.push({
        harness: m.harness,
        model: m.model,
        effort,
        index: model ? aaIndex(model, effort) : null,
        cost_per_task: model ? aaCost(model, effort) : null,
        provider: model?.provider ?? null,
        aa_date: model?.aa?.date ?? null,
        index_version: model?.aa?.index_version ?? null,
      });
    }
  }
  return rows.sort((a, b) => (b.index ?? -1) - (a.index ?? -1)
    || EFFORT_ORDER.indexOf(a.effort) - EFFORT_ORDER.indexOf(b.effort));
}

const VARIANT = /^(.*?)\s*\(([^()]*)\)\s*$/;
const VARIANT_WORDS = new Set([...EFFORT_ORDER, 'non-reasoning', 'reasoning', 'thinking']);

/**
 * AA rows -> family slug -> variant -> index. Same rule as controller-models:
 * the variant is the first effort word in the name's parenthetical
 * ("Claude Opus 5.5 (Max)") and the family slug drops "-<variant>".
 */
export function aaFamilies(rows, pick = (r) => r.evaluations?.artificial_analysis_intelligence_index ?? null) {
  const out = {};
  for (const r of rows) {
    const name = r.name ?? '';
    const slug = r.slug ?? '';
    let variant = null;
    const m = name.match(VARIANT);
    if (m) variant = m[2].split(',').map((p) => p.trim().toLowerCase()).find((p) => VARIANT_WORDS.has(p)) ?? null;
    let family = variant && slug.endsWith(`-${variant}`) ? slug.slice(0, -variant.length - 1) : slug;
    // The 1214 max row uses an undated slug, while high includes the revision.
    if (m?.[1].trim() === 'DeepSeek V4.1 Flash 1214') family = 'deepseek-v4-1-flash-1214';
    (out[family] ??= {})[variant ?? 'default'] = pick(r);
  }
  return out;
}

/** Cost per task in USD from an AA language-models row (V2 shape), or null. */
const aaRowCost = (r) => r.artificial_analysis_intelligence_index_cost?.cost_per_task?.total_cost ?? null;

// The legacy /api/v2/data/llms/models endpoint was retired on 2026-11-04.
export const AA_FREE_URL = 'https://artificialanalysis.ai/api/v2/language/models/free';
const aaUrl = (catalog) => (!catalog.aa_api_url || catalog.aa_api_url.includes('/data/llms/') ? AA_FREE_URL : catalog.aa_api_url);
const MAX_PAGES = 20;

const sameScores = (a, b) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort());
const nonNull = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== null && v !== undefined));

export function aaKey(env = process.env) {
  if (env.AA_API_KEY) return env.AA_API_KEY;
  const file = join(env.HOME || homedir(), '.local/share/delegation-kit/config/artificial-analysis.env');
  if (!existsSync(file)) return null;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (line.startsWith('AA_API_KEY=')) return line.slice(11).trim().replace(/^['"]|['"]$/g, '');
  }
  return null;
}

/** Fetch AA and cache the figures for this catalog. Returns a change list. */
export async function refreshFromAA(catalog, { env = process.env, fetchImpl = fetch } = {}) {
  const key = aaKey(env);
  if (!key) {
    throw new HarmaError('Nessuna chiave Artificial Analysis', { hint: 'Imposta AA_API_KEY (gratuita su artificialanalysis.ai). Senza chiave harma usa lo snapshot incluso.' });
  }
  const url = aaUrl(catalog);
  const version = Object.values(catalog.models).find((model) => model.aa?.index_version)?.aa.index_version;
  const rows = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    let res;
    try {
      res = await fetchImpl(`${url}${url.includes('?') ? '&' : '?'}page=${page}`, { headers: { 'x-api-key': key, Accept: 'application/json', 'User-Agent': 'harma' } });
    } catch (e) {
      throw new HarmaError(`Artificial Analysis non raggiungibile: ${e.name}`);
    }
    if (!res.ok) throw new HarmaError(`Artificial Analysis ha risposto HTTP ${res.status}`);
    const body = await res.json();
    if (!version || String(body?.intelligence_index_version) !== version) {
      throw new HarmaError('Versione di Artificial Analysis incompatibile con il catalogo');
    }
    const { data, pagination } = body;
    if (!Array.isArray(data) || pagination?.page !== page || typeof pagination.has_more !== 'boolean') {
      throw new HarmaError('Risposta Artificial Analysis inattesa');
    }
    rows.push(...data);
    if (!pagination.has_more) break;
    if (!data.length || page === MAX_PAGES) throw new HarmaError('Risposta Artificial Analysis incompleta');
  }
  const fams = aaFamilies(rows);
  const costs = aaFamilies(rows, aaRowCost);
  const today = new Date().toISOString().slice(0, 10);
  const benchmarks = {};
  const changes = [];
  for (const [id, model] of Object.entries(catalog.models)) {
    const aa = model.aa;
    const fam = aa?.slug ? fams[aa.slug] : null;
    if (!fam) {
      changes.push({ model: id, change: aa?.slug ? 'non trovato su AA' : 'senza slug AA' });
      if (catalog.origin === 'user-refresh' && aa?.source === 'aa-api') {
        benchmarks[id] = { index: aa.index, cost_per_task: aa.cost_per_task, date: aa.date };
      }
      continue;
    }
    const index = nonNull(fam);
    const cost = nonNull(costs[aa.slug]);
    if (!sameScores(index, aa.index)) changes.push({ model: id, change: 'indice aggiornato', old: aa.index, new: index });
    benchmarks[id] = {
      index: Object.keys(index).length ? index : null,
      cost_per_task: Object.keys(cost).length ? cost : null,
      date: today,
    };
  }
  // Media models: their own leaderboards (Elo, or word error rate).
  const media = await refreshMedia(catalog, { key, fetchImpl });
  changes.push(...media.changes);
  const snapshot = { catalog_fingerprint: catalog.catalog_fingerprint, generated_at: today, benchmarks, media: media.media };
  const dest = aaCachePath(env);
  const tmp = `${dest}.${randomUUID()}.tmp`;
  mkdirSync(dirname(dest), { recursive: true });
  try {
    writeFileSync(tmp, JSON.stringify(snapshot, null, 2) + '\n');
    renameSync(tmp, dest);
  } finally {
    rmSync(tmp, { force: true });
  }
  return { dest, changes };
}
