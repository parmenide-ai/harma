// How harma drives each agent CLI ("harness"): launch argv for a model and an
// effort, which CodexBar provider meters it, which herdr agent kind it is,
// how its native session id is obtained and how a session is resumed.
import { randomUUID } from 'node:crypto';
import { harnesses } from './catalog.mjs';
import { HarmaError } from './util.mjs';

// Facts not in the model catalog. Session/resume syntax verified with
// `claude --help` (2.1.319), `codex resume --help` (codex-cli 0.167.0) and
// `muse resume --help` (Muse Code 1.4.24).
export const HARNESS_META = {
  claude: { herdrKind: 'claude', codexbar: 'claude', logs: 'claude', presetSession: '--session-id', resume: (id) => ['claude', '--resume', id] },
  codex: { herdrKind: 'codex', codexbar: 'codex', logs: 'codex', resume: (id) => ['codex', 'resume', id] },
  agy: { herdrKind: 'agy', codexbar: 'antigravity' },
  kimi: { herdrKind: 'kimi', codexbar: 'kimi' },
  grok: { herdrKind: 'grok', codexbar: 'grok' },
  muse: { herdrKind: 'muse', codexbar: 'muse', interactiveBinary: 'muse', resume: (id) => ['muse', 'resume', id] },
  qwen: { herdrKind: 'qwen', codexbar: 'qwencloud' },
  mmx: { codexbar: 'minimax' },
  vibe: { codexbar: 'mistral' },
  // CodexBar doesn't meter the Gemini API: its spend shows only in AI Studio.
  'gemini-api': { spendUrl: 'https://aistudio.google.com/spend' },
  // Claude Code pointed at another provider: needs that provider's env set up.
  'claude-moonshot': { codexbar: 'moonshot', variantOf: 'claude' },
  'claude-zai': { codexbar: 'zai', variantOf: 'claude' },
  'claude-qwencloud': { codexbar: 'qwencloud', variantOf: 'claude' },
};

export function meta(name) {
  return HARNESS_META[name] ?? {};
}

/** The herdr agent kind: a Claude Code variant is still Claude Code to herdr. */
export function herdrKind(name) {
  const m = meta(name);
  return m.herdrKind ?? (m.variantOf ? meta(m.variantOf).herdrKind : undefined) ?? null;
}

// One-shot, non-interactive runs ("headless"). Each entry turns the
// interactive argv (binary, model, effort, session flags) into the CLI's
// print mode and says how the prompt goes in: on stdin, as the value of a
// flag, or as a file. Flags checked with each CLI's --help on 2026-11-19:
// claude 2.1.3xx -p; codex exec (reads stdin with "-"); agy -p; kimi -p;
// qwen -p; grok -p (--single); muse exec --prompt-file; mmx text chat
// --message --non-interactive; vibe --prompt-file.
// codex exec refuses a folder outside git unless told: harma's own consent
// covers that (codex-cli 0.177.3). `readOnly` is the CLI's own way to forbid
// writes, for a job that only reads (--read-only): Codex's sandbox, Claude
// Code's plan mode. The other CLIs have none harma knows.
const HEADLESS = {
  claude: { argv: (a, { readOnly } = {}) => [...a, ...(readOnly ? ['--permission-mode', 'plan'] : []), '-p'], prompt: { via: 'stdin' }, readOnly: '--permission-mode plan' },
  codex: {
    argv: ([bin, ...rest], { readOnly } = {}) => [bin, 'exec', '--skip-git-repo-check', ...(readOnly ? ['--sandbox', 'read-only'] : []), ...rest, '-'],
    prompt: { via: 'stdin' }, sessionPattern: /session id:\s*([0-9a-f-]{36})/i, readOnly: '--sandbox read-only',
  },
  agy: { argv: (a) => a, prompt: { via: 'flag', flag: '-p' } },
  kimi: { argv: (a) => a, prompt: { via: 'flag', flag: '-p' } },
  qwen: { argv: (a) => a, prompt: { via: 'flag', flag: '-p' } },
  grok: { argv: (a) => a, prompt: { via: 'flag', flag: '-p' } },
  muse: { argv: ([bin, ...rest]) => [bin, 'exec', ...rest], prompt: { via: 'file', flag: '--prompt-file' } },
  mmx: { argv: ([bin, ...rest]) => [bin, 'text', 'chat', ...rest, '--non-interactive', '--quiet', '--no-color', '--output', 'text'], prompt: { via: 'flag', flag: '--message' } },
  vibe: { argv: (a) => [...a, '--output', 'text'], prompt: { via: 'file', flag: '--prompt-file' } },
};

/** How <harness> runs one prompt without a session to talk to, or null. */
export function headlessOf(name) {
  return HEADLESS[name] ?? (meta(name).variantOf ? HEADLESS[meta(name).variantOf] : null) ?? null;
}

/** The headless argv for a launch spec: {argv, prompt, sessionPattern, readOnly}. */
export function headlessSpec(harness, spec, { readOnly = false } = {}) {
  const h = headlessOf(harness);
  if (!h) throw new HarmaError(`${harness} non ha una modalità non interattiva nota a harma`);
  if (readOnly && !h.readOnly) {
    const known = Object.keys(HEADLESS).filter((k) => HEADLESS[k].readOnly).join(', ');
    throw new HarmaError(`harma non conosce una modalità di sola lettura per ${harness}`, { hint: `--read-only vale per ${known}; senza, il lavoro può scrivere nella cartella` });
  }
  return { argv: h.argv(spec.argv, { readOnly }), prompt: h.prompt, sessionPattern: h.sessionPattern ?? null, readOnly: readOnly ? h.readOnly : null };
}

/** Parse "codex:gpt-6.2-astra" or a bare model id (harness inferred from the catalog). */
export function parseTarget(spec, catalog) {
  if (!spec) throw new HarmaError('Manca il modello: usa <harness>:<model>, es. codex:gpt-6.2-astra');
  const hs = harnesses(catalog);
  if (spec.includes(':')) {
    const [harness, model] = spec.split(/:(.*)/s);
    if (!hs[harness]) throw new HarmaError(`Harness sconosciuto: ${harness}`, { hint: `Noti: ${Object.keys(hs).join(', ')}` });
    return { harness, model };
  }
  const owners = Object.entries(hs).filter(([n, h]) => h.models?.[spec] && !meta(n).variantOf).map(([n]) => n);
  if (owners.length === 1) return { harness: owners[0], model: spec };
  if (owners.length > 1) throw new HarmaError(`Il modello ${spec} gira su più CLI: ${owners.join(', ')}`, { hint: 'Specifica <harness>:<model>' });
  throw new HarmaError(`Modello sconosciuto: ${spec}`, { hint: 'Vedi `harma models`' });
}

export function effortValues(harness, model, catalog) {
  const h = harnesses(catalog)[harness];
  return h?.models?.[model]?.effort_values ?? h?.effort_values ?? catalog.models?.[model]?.efforts ?? [];
}

/**
 * The argv and env that start <harness> on <model> at <effort>.
 * Returns {argv, modelId, env, effortApplied, sessionId, notes}.
 */
export function launchSpec({ harness, model, effort }, catalog, { sessionId } = {}) {
  const h = harnesses(catalog)[harness];
  if (!h) throw new HarmaError(`Harness sconosciuto: ${harness}`);
  const m = meta(harness);
  const hm = h.models?.[model];
  if (!hm) throw new HarmaError(`${harness} non serve il modello ${model}`, { hint: `Modelli: ${Object.keys(h.models ?? {}).join(', ')}` });

  const allowed = effortValues(harness, model, catalog);
  if (effort && allowed.length && !allowed.includes(effort)) {
    throw new HarmaError(`Effort ${effort} non supportato da ${harness}:${model}`, { hint: `Valori: ${allowed.join(', ')}` });
  }

  const binary = m.interactiveBinary ?? h.binary.split(' ')[0];
  const name = (effort && hm.names?.[effort]) || hm.name || model;
  const argv = [binary];
  const env = {};
  const notes = [];
  if (h.model_flag?.startsWith('env:')) env[h.model_flag.slice(4)] = name;
  else if (h.model_flag) argv.push(h.model_flag, name);
  else notes.push('questa CLI non ha un flag per il modello: usa quello configurato');

  let effortApplied = false;
  if (effort && h.effort_via) {
    const [kind, key] = h.effort_via.split(/:(.*)/s);
    if (kind === 'flag') { argv.push(key, effort); effortApplied = true; }
    else if (kind === 'config') { argv.push('-c', `${key}="${effort}"`); effortApplied = true; }
    else if (kind === 'env') { env[key] = effort; effortApplied = true; }
  }
  if (effort && !effortApplied) notes.push(`effort ${effort} non impostabile per ${harness}: resta il default della CLI`);

  let sid = null;
  if (m.presetSession) {
    sid = sessionId ?? randomUUID();
    argv.push(m.presetSession, sid);
  }
  return { argv, modelId: name, env, effortApplied, sessionId: sid, notes, billing: h.billing };
}

export function resumeArgv(harness, sessionId) {
  const m = meta(harness);
  if (!sessionId) return null;
  return m.resume ? m.resume(sessionId) : null;
}
