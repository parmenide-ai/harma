// The model catalog: models, efforts, prices, Artificial Analysis figures,
// and how each agent CLI takes a model and an effort.
// A local AA refresh supplies benchmark figures for the bundled snapshot.
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { readJson } from './util.mjs';

const BUNDLED = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'catalog.json');
// Media models (images, video, speech, music) live in harma's own file: the
// registry that generates catalog.json doesn't know them yet.
const MEDIA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'media.json');

/** The catalog with the media models and their CLIs added. */
export function withMedia(catalog, media) {
  if (!media) return catalog;
  const harnesses = { ...catalog.harnesses };
  for (const [tool, h] of Object.entries(media.harnesses ?? {})) {
    const base = harnesses[tool];
    harnesses[tool] = base ? { ...base, models: { ...base.models, ...h.models } } : h;
  }
  return { ...catalog, models: { ...catalog.models, ...media.models }, harnesses, media_generated_at: media.generated_at ?? null };
}

export function aaCachePath(env = process.env) {
  const base = env.XDG_CONFIG_HOME || join(env.HOME || homedir(), '.config');
  return join(base, 'harma', 'aa-benchmarks.json');
}

export function loadCatalog({ env = process.env, path } = {}) {
  if (path) return readJson(path);
  const bundled = withMedia(readJson(BUNDLED), readJson(MEDIA));
  const catalog_fingerprint = createHash('sha256').update(JSON.stringify(bundled)).digest('hex');
  const catalog = { ...bundled, catalog_fingerprint, origin: 'bundled' };
  const user = readJson(aaCachePath(env));
  if (user?.catalog_fingerprint !== catalog_fingerprint ||
      (user.generated_at ?? '') < (bundled?.generated_at ?? '')) {
    return catalog;
  }
  const models = { ...catalog.models };
  for (const [id, benchmark] of Object.entries(user.benchmarks ?? {})) {
    if (!Object.hasOwn(models, id) || !models[id].aa || !benchmark?.date) continue;
    const { index, cost_per_task, date } = benchmark;
    const aa = { ...models[id].aa, index, cost_per_task, date, source: 'aa-api' };
    models[id] = { ...models[id], aa };
  }
  // Media scores: per model and job, {elo, ci_95} or {wer}.
  for (const [id, jobs] of Object.entries(user.media ?? {})) {
    if (!models[id]?.media) continue;
    const media = { ...models[id].media };
    for (const [job, score] of Object.entries(jobs)) if (media[job]) media[job] = { ...media[job], ...score, source: 'aa-api' };
    models[id] = { ...models[id], media, media_date: user.generated_at };
  }
  return { ...catalog, models, generated_at: user.generated_at, origin: 'user-refresh' };
}

/** "claude-cli" -> "claude"; "claude-cli-zai" -> "claude-zai". */
export function harnessName(tool) {
  return tool.replace(/-cli(-|$)/, (_, tail) => (tail ? '-' : ''));
}

/** Harnesses keyed by short name. */
export function harnesses(catalog) {
  const out = {};
  for (const [tool, h] of Object.entries(catalog.harnesses ?? {})) {
    out[harnessName(tool)] = { tool, ...h };
  }
  return out;
}

/** AA index for a model at an effort: a named effort requires a matching measurement. */
export function aaIndex(model, effort) {
  const idx = model?.aa?.index;
  if (!idx) return null;
  if (idx[effort] !== undefined) return idx[effort];
  if (!effort && idx.default !== undefined && Object.keys(idx).length === 1) return idx.default;
  return null;
}

export function aaCost(model, effort) {
  const c = model?.aa?.cost_per_task;
  if (!c) return null;
  if (c[effort] != null) return c[effort];
  if (!effort && Object.keys(c).length === 1) return c.default ?? null;
  return null;
}
