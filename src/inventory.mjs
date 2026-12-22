// What this machine can run: agent CLIs on PATH, their models, their efforts.
// Codex lists its models and efforts in ~/.codex/models_cache.json (machine
// source). Google models require an exact match in the Antigravity account's
// model inventory. Other models come from the catalog.
import { join } from 'node:path';
import { homedir } from 'node:os';
import { which, run, readJson, now, parseJson } from './util.mjs';
import { harnesses } from './catalog.mjs';
import { meta } from './harness.mjs';
import { mediaJobsOf } from './media.mjs';

export async function agyModelIds(binary, env) {
  const result = await run(binary, ['models'], { env, timeout: 10_000 });
  return new Set(result.ok ? result.stdout.split('\n').map((line) => line.split('\t', 1)[0].trim()) : []);
}

// Kimi Code only accepts aliases configured on the local machine.
export async function kimiFlashEfforts(binary, env) {
  const result = await run(binary, ['provider', 'list', '--json'], { env, timeout: 10_000 });
  const entry = result.ok && parseJson(result.stdout)?.models?.['kimi-code/k3.2-flash'];
  return entry?.model === 'k3.2-flash' && Array.isArray(entry.supportEfforts) ? entry.supportEfforts : [];
}

export async function inventory({ catalog, env = process.env, config = {}, versions = true } = {}) {
  const hs = harnesses(catalog);
  const clis = [];
  const rows = [];
  for (const [name, h] of Object.entries(hs)) {
    const m = meta(name);
    const bin = h.binary.split(' ')[0];
    const path = which(bin, env);
    let state = path ? 'installato' : 'assente';
    if (path && m.variantOf && !config.harnesses?.[name]?.enabled) {
      state = 'richiede configurazione';
    }
    let version = null;
    if (path && versions && !m.variantOf) {
      const v = await run(bin, ['--version'], { env, timeout: 10_000 });
      version = v.ok ? v.stdout.trim().split('\n')[0].slice(0, 60) : null;
    }
    clis.push({ harness: name, binary: bin, state, version, billing: h.billing, effort_via: h.effort_via });
    if (state !== 'installato') continue;

    const machine = name === 'codex' ? await codexModels(env, path, version) : null;
    const agyIds = name === 'agy' ? await agyModelIds(path, env) : null;
    const models = machine ?? Object.keys(h.models ?? {}).map((id) => {
      // A media model has no effort: it makes one image, video or audio per job.
      if (mediaJobsOf(catalog.models?.[id]).length) return { model: id, efforts: [], default: null, source: `catalogo multimediale di harma (${catalog.media_generated_at ?? h.verified_on})` };
      const def = h.models[id].effort_default ?? catalog.models?.[id]?.effort_default ?? null;
      // A CLI with no effort control runs at its own default: list only that.
      if (!h.effort_via) {
        return { model: id, efforts: def ? [def] : [], effort_fixed: true, default: def, source: `catalogo (${h.source}, ${h.verified_on}); effort non impostabile dalla CLI` };
      }
      return {
        model: id,
        efforts: h.models[id].effort_values ?? h.effort_values ?? catalog.models?.[id]?.efforts ?? [],
        default: def,
        source: `catalogo (${h.models[id].source ?? h.source}, ${h.models[id].verified_on ?? h.verified_on})`,
      };
    });
    for (const mm of models) {
      if (name === 'kimi' && mm.model === 'kimi-k3.2-flash') {
        const available = await kimiFlashEfforts(path, env);
        mm.efforts = mm.efforts.filter((effort) => available.includes(effort));
        if (!mm.efforts.length) continue;
        if (!mm.efforts.includes(mm.default)) mm.default = null;
        mm.source = 'kimi provider list';
      }
      if (agyIds) {
        mm.efforts = mm.efforts.filter((effort) => agyIds.has(h.models[mm.model].names?.[effort]));
        if (!mm.efforts.length) continue;
        if (!mm.efforts.includes(mm.default)) mm.default = null;
        mm.source = 'agy models';
      }
      rows.push({
        harness: name,
        model: mm.model,
        efforts: mm.efforts,
        effort_fixed: Boolean(mm.effort_fixed),
        default_effort: mm.default ?? null,
        in_catalog: Boolean(catalog.models?.[mm.model]),
        // An agent's model, or the media jobs (images, video, …) a model does.
        jobs: mediaJobsOf(catalog.models?.[mm.model]),
        source: mm.source,
      });
    }
  }
  return { fetched_at: now(), clis, models: rows };
}

/**
 * Codex's models. Its cache records the Codex version that fetched it, and
 * OpenAI sends each version the models it can run: a list written by another
 * Codex on this machine (the desktop app, an older install) can lack the
 * newest. Then the installed Codex is asked again (`codex debug models`: no
 * model call, it refreshes the cache), and failing that the source says so.
 */
async function codexModels(env, bin, versionLine = null) {
  const path = join(env.HOME || homedir(), '.codex', 'models_cache.json');
  let data = readJson(path);
  let source = `~/.codex/models_cache.json (${(data?.fetched_at ?? '').slice(0, 10)})`;
  if (data?.client_version && bin) {
    // The installed version: the last word of the first line ("codex-cli 0.177.3"), read once per inventory.
    let line = versionLine;
    if (!line) {
      const v = await run(bin, ['--version'], { env, timeout: 10_000 });
      line = v.ok ? v.stdout.trim().split('\n')[0] : null;
    }
    const installed = line ? line.trim().split(/\s+/).pop() : null;
    if (installed && installed !== data.client_version) {
      const fresh = await run(bin, ['debug', 'models'], { env, timeout: 30_000 });
      const list = fresh.ok ? parseJson(fresh.stdout) : null;
      if (Array.isArray(list?.models)) {
        data = list;
        source = `codex debug models (Codex ${installed}, ${now().slice(0, 10)})`;
      } else {
        source += `: scritta da Codex ${data.client_version}, installato ${installed}; può mancare qualche modello (codex debug models la aggiorna)`;
      }
    }
  }
  if (!Array.isArray(data?.models)) return null;
  // Codex marks the models it doesn't offer with visibility "hide".
  return data.models
    .filter((m) => m.slug && !['hide', 'hidden'].includes(m.visibility))
    .map((m) => ({
      model: m.slug,
      efforts: (m.supported_reasoning_levels ?? []).map((l) => l.effort).filter(Boolean),
      default: m.default_reasoning_level ?? null,
      source,
    }));
}
