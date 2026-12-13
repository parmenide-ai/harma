import {
  cmdInit, cmdModels, cmdCredits, cmdRank, cmdRoute, cmdDispatch, cmdSend, cmdRead,
  cmdStatus, cmdCosts, cmdCleanup, cmdResume, cmdSelect, cmdTrust, cmdWorktree, cmdAnswer, cmdAnswers,
  cmdKeep, cmdWait,
} from './commands.mjs';
import { cmdRun } from './run.mjs';
import { cmdInstall, cmdUninstall, cmdDoctor } from './install.mjs';
import { HarmaError } from './util.mjs';

const BOOLEAN = new Set(['json', 'yes', 'wait', 'refresh', 'dry-run', 'force', 'all', 'print-only', 'help', 'version', 'workspace', 'open', 'accept', 'show', 'close-tab', 'worktree', 'trust-project', 'headless', 'read-only', 'keep', 'pending', 'off', 'any']);

export function parseArgs(argv) {
  const flags = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { flags._.push(...argv.slice(i + 1)); break; }
    if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split(/=(.*)/s);
      if (inline !== undefined) flags[k] = inline;
      else if (BOOLEAN.has(k)) flags[k] = true;
      else if (i + 1 < argv.length) flags[k] = argv[++i];
      else throw new HarmaError(`--${k} richiede un valore`);
    } else if (a === '-h') flags.help = true;
    else flags._.push(a);
  }
  return flags;
}

export const HELP = `harma — un modello orchestratore che dirige gli altri agenti del progetto

Uso: harma <comando> [opzioni]   (--json su ogni comando per output leggibile da un agente)

Progetto
  init --orchestrator <harness>:<model> --effort <level> [--backend auto|herdr|hc] [--policy confirm|auto-within-budget]
       [--layout auto|workspace|tab|split[:right|:down]] [--trust-project] [--worktree-copy ".env,…"]
  trust [off|worktrees|on]       chi risponde al dialogo "fidati della cartella" degli agenti: worktrees
                                 (default) harma per i worktree che crea; on anche per il progetto; off mai
  worktree [--copy ".env,…"]     file che git non traccia da copiare in ogni worktree che harma crea
  answers [off|questions|permissions|all]   fin dove l'orchestratore risponde agli agenti bloccati:
                                 permissions (default) domande e permessi una volta; «non chiedere più» all'utente

Conoscere le risorse
  models                         CLI di agenti, modelli ed effort su questa macchina
  credits                        crediti e limiti per provider (CodexBar, budget, stima dai log)
  rank [--refresh] [--top N]     intelligenza per modello × effort (Artificial Analysis)
  rank --task-type <lavoro>      immagini, video, voce, trascrizione, musica: la classifica AA (Elo, WER)
  route <tipo> [--author h:m]    classifica per: pianificazione, sviluppo, review, debugging, ricerca, estrazione

Scegliere i modelli (l'utente valida o cambia le proposte)
  select                         TUI: modello ed effort per l'orchestratore; per ogni lavoro uno o più
                                 modelli in ordine (al dispatch: il primo con crediti utilizzabili)
  select --open [--wait]         apre la TUI in un tab herdr (o terminale hc) e aspetta il salvataggio
  select --accept | --set "sviluppo=codex:gpt-6.2-sol@high|claude:claude-sonnet-5-5@high,review=none" | --show

Delegare (con policy "confirm" serve --yes, dopo il consenso dell'utente)
  dispatch --name <n> (--model h:m [--effort e] | --task-type <tipo>) [--prompt "…" | --prompt-file f] [--wait] [--yes]
           [--layout auto|workspace|tab|split[:right|:down]] [--worktree [--branch b] [--base ref]]
           [--headless [--max-time s] [--read-only]] [--input f[,f]] [--out percorso] [--machine <macchina herdr> --cwd <cartella là>]
                                 layout auto: dentro herdr un pane accanto all'orchestratore finché c'è
                                 spazio, poi un tab; fuori un workspace per progetto
                                 --worktree: checkout git separato; --base: parte da quel branch o commit
                                 (es. origin/<branch della PR>)
                                 --headless: un compito, una risposta (modo print della CLI), in un pane
                                 --read-only: il lavoro non scrive (codex --sandbox read-only,
                                 claude --permission-mode plan); per ricerca e review
                                 immagini, modifica-immagini, video, voce, trascrizione, musica:
                                 --input i file di partenza, --out dove va il risultato (un file, o
                                 una cartella che finisce con /; senza, .harma/runs/<nome>/out/)
                                 --machine: l'agente gira sul server herdr di un'altra macchina
  send <nome> "<testo>" [--wait] [--yes]
                                 harma controlla che l'agente parta; se resta fermo rimanda il testo una volta
  send <nome> --pending          consegna il compito che harma ha tenuto da parte (agente bloccato o fermo)
  read <nome> [--lines N]        schermo dell'agente; per un lavoro non interattivo, la sua risposta
  answer <nome> --kind question|permission (--option "<testo o n.>" [--text "…"] | --text "…" | --keys "down,enter")
         [--reason "…"] [--yes]  risponde a un agente bloccato su una domanda o un permesso; harma
                                 controlla sullo schermo l'opzione selezionata prima di Invio

Sorvegliare
  status [--all]                 stato di ogni agente aperto, compito consegnato o no, agenti tenuti
  wait [<nome>…] [--any] [--timeout S]   aspetta che gli agenti si fermino (default 540 s); consegna i
                                 compiti tenuti da parte; esce con 4 se uno aspetta una risposta, 5 se lavorano ancora
  costs                          costo per agente, crediti per provider, indicazioni di delega

Pulire e riprendere
  cleanup [--dry-run] [--agent <nome>] [--force] [--workspace]   salva l'id di sessione e chiude le finestre finite
  keep <nome> [--off]            cleanup lascia aperto l'agente finché non lo nomini (anche dispatch --keep)
  resume <nome> [--yes] [--print-only] [--layout …] riapre la sessione salvata con il suo contesto

Installazione
  install [--target claude|codex|both] [--force]   installa la skill
  uninstall [--target …]
  doctor                                           controlla l'ambiente
`;

const COMMANDS = {
  init: cmdInit, models: cmdModels, credits: cmdCredits, rank: cmdRank, route: cmdRoute,
  dispatch: cmdDispatch, send: cmdSend, read: cmdRead, status: cmdStatus, costs: cmdCosts,
  cleanup: cmdCleanup, resume: cmdResume, select: cmdSelect, trust: cmdTrust, install: cmdInstall, uninstall: cmdUninstall, doctor: cmdDoctor,
  worktree: cmdWorktree, answer: cmdAnswer, answers: cmdAnswers, keep: cmdKeep, wait: cmdWait,
  _run: cmdRun, // internal: the runner of a headless job, typed by harma into its terminal
};

export async function main(argv, opts = {}) {
  const out = opts.out ?? ((s) => process.stdout.write(s + '\n'));
  const err = opts.err ?? ((s) => process.stderr.write(s + '\n'));
  let flags;
  try { flags = parseArgs(argv); } catch (e) { err(`harma: ${e.message}`); return 2; }
  const [cmd, ...rest] = flags._;
  if (flags.version || cmd === 'version') {
    const { readFileSync } = await import('node:fs');
    out(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
    return 0;
  }
  if (!cmd || flags.help || cmd === 'help') { out(HELP); return 0; }
  const fn = COMMANDS[cmd];
  if (!fn) { err(`harma: comando sconosciuto "${cmd}"\n\n${HELP}`); return 2; }
  flags._ = rest;
  try {
    const res = await fn(flags, { ...opts, out });
    return res?.exitCode ?? 0;
  } catch (e) {
    if (e instanceof HarmaError) {
      if (flags.json) out(JSON.stringify({ error: e.message, hint: e.hint ?? null }));
      else err(`harma: ${e.message}${e.hint ? `\n  → ${e.hint}` : ''}`);
      return e.exitCode ?? 1;
    }
    err(`harma: errore inatteso: ${e.stack ?? e}`);
    return 1;
  }
}
