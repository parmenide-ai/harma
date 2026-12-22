# Changelog

All notable changes to harma, newest first. Versions follow [semantic versioning](https://semver.org/).

## 0.9.0 (2026-12-22)

- Add Claude Opus and Sonnet 5.6, Gemini Helium, Kimi K3.2 Flash and Muse Ember 1.1. Check the local Antigravity inventory and Kimi Flash alias before launching.
- Refresh scores and task costs to Artificial Analysis v5.1. Keep unnamed results separate from named efforts and reject incomplete or incompatible benchmark pages before updating the cache.
- Include DeepSeek Flash 1214, Mistral 5 Flash and Nano, and Muse Glimmer 1.5 in the benchmark catalog.

## 0.8.1 (2026-12-14)

Credit balances an agent can't misread:

- **The JSON shapes are in the skill**: the skill told agents to run `harma credits --json` without saying what it prints, so an orchestrator looked for the providers under keys that don't exist, found none, and told the user that harma knew no balance because CodexBar was missing. CodexBar was running, and the output had every balance under `rows`. The skill's command reference now lists the keys of `models`, `credits`, `rank`, `route`, `status` and `costs`. An agent whose parsing finds nothing reads the table without `--json` before it reports anything, and it gives the reason harma prints for an unknown balance, never one of its own
- **An unknown balance says why**: the `gemini-api` row of `harma credits` was empty. It now says CodexBar doesn't meter that CLI and that the spend shows at https://aistudio.google.com/spend. `harma costs` passes on each unknown row's reason, such as CodexBar's own error, instead of always suggesting to enable the provider in CodexBar or declare a budget, which can't help for `gemini-api`

## 0.8.0 (2026-12-13)

harma runs more than agents: images, video, speech, transcription and music.

- **Six media jobs**: `immagini`, `modifica-immagini`, `video`, `voce`, `trascrizione` and `musica` join the agent jobs, with English aliases (`image`, `image-edit`, `tts`, `transcribe`, `music`). `harma dispatch --task-type immagini --prompt "…" [--input file] [--out path]` runs the job through a media CLI and writes the result to a file: `--out` names it, otherwise it lands in `.harma/runs/<job>/out/`. `--wait` returns the file's path, and `harma read` lists the files once the job ends
- **Two media CLIs**: the Gemini API CLI (`gemini-api`) for all six jobs, with Nano Banana 3, Gemini Omni Flash 1.2, Gemini 3.8 Flash TTS, Gemini 3.5 Transcribe and Lyria 3.5; MiniMax's `mmx` for images (image-01), video (Hailuo 2.3, `--input` as first frame), speech (Speech 2.8 HD) and music (Music 2.6, which writes the lyrics from the description). Each command was checked with the CLI's `--dry-run`
- **Chosen by Artificial Analysis's media leaderboards**: a media job ranks its models by Elo from blind comparisons, or by word error rate for transcription, instead of the Intelligence Index. `harma rank --task-type <job>` shows the leaderboard, `harma route <job>` and `harma select` propose from it, and the selection screen lists only the models that do each job, with no effort step. `harma rank --refresh` reads the free media leaderboards too, one request each
- **`harma models`** shows the media CLIs and a `lavori` column: `agente`, or the media jobs a model does
- Media models live in `data/media.json`, which harma maintains, since the registry that generates `data/catalog.json` doesn't list them yet
- Every generation is billed by the provider and needs the user's yes, like any dispatch; a request the provider refuses (no billing on the API key, a quota) fails the dispatch at once with its message
- **Setting up Nano Banana 3**: the docs explain how to install the Gemini API CLI, why the API is billed apart from the Gemini app, how Google AI Pro and Ultra subscribers spend their monthly Google Cloud credits on it, and what "limit: 0 requests per day on Free Tier" means. `harma doctor` lists the media CLIs it finds

## 0.7.4 (2026-12-12)

Headless jobs that start, or say why they didn't:

- **Headless jobs on herdr start again**: herdr drops the name harma gives a job as soon as it recognizes the CLI inside (`claude -p`, `codex exec`), so `dispatch` waited for a name that never came, declared `harma _run non è partito` after 20 seconds and closed the pane, killing a job that was running. harma now knows the job started from its pane, and the runner gives the job its name back while it runs
- **`codex exec` outside a git repository**: harma passes `--skip-git-repo-check`. Before, Codex 0.177 refused the job in a folder that isn't a repository ("Not inside a trusted directory"), and trusting the folder in Codex's configuration didn't help
- **A job that exits at once fails the dispatch**: when the CLI ends with an error within 3 seconds, `dispatch` exits with code 1, shows what the CLI wrote on stderr, closes the job's terminal (and removes a worktree made for it) and records it with no session. Before, it answered `started: true` and only `harma wait` showed the error
- **`dispatch --headless --read-only`**: research and reviews that must not change files run in the CLI's own read-only mode, `codex exec --sandbox read-only` (over a `sandbox_mode` in Codex's configuration) or Claude Code's `--permission-mode plan`. harma refuses it for CLIs whose read-only mode it doesn't know
- **No session from someone else**: a headless job that ended before Codex opened a session got, at `cleanup`, the next `codex exec` run in the same folder, for example one the orchestrator ran by hand, and `harma resume` would have reopened that. A headless job now takes its session only from its own output. For interactive Codex agents, the search in `~/.codex/sessions` skips `codex exec` runs and sessions other agents already have
- **Codex's model list from another Codex**: `~/.codex/models_cache.json` can be written by another Codex on the machine, such as the desktop app, with an older version that OpenAI sends fewer models (GPT-6.3 Astra was missing). When the list comes from another version than the installed `codex`, harma fetches it again with `codex debug models`, which makes no model call; offline, the source column says the list may lack models
- **Models Codex hides**: `harma models` listed models Codex marks hidden, such as `codex-auto-review` and `gpt-reserve`, as usable. Codex marks them `"hide"`, and harma looked for `"hidden"`

## 0.7.3 (2026-12-12)

- Add GPT-6.3 Astra to the Codex catalog from low through max effort, with Artificial Analysis v5.0.2 scores and benchmark task costs.

## 0.7.2 (2026-12-07)

- Add GLM-5.4 for Z.ai Claude Code setups and MiniMax-M4 for headless jobs via `mmx`.
- Bundle AA v5.0.2 benchmark data for both models and Qwen4 35B A3B.

## 0.7.1 (2026-11-25)

- Bundle Artificial Analysis Intelligence Index v5.0.2 scores and benchmark task costs from November 25.
- Show the benchmark cost of a named effort only at that effort. For example, the GLM-5.3-Flash max cost now stays with max.

## 0.7.0 (2026-11-23)

Agents that don't lose their task, and an orchestrator that doesn't poll:

- **The task reaches the agent**: `dispatch` and `send` check that the agent took the task, which on herdr means it leaves `idle` within 20 seconds. Muse can update itself at launch and restart with an empty prompt, and harma marked it `idle` like an agent that had finished. Now harma sends the task once more (or presses Enter again when the text sits in the input box) and says so
- **Tasks kept aside**: a task that still doesn't arrive, or that a dialog stopped (for example Muse's "Do you trust this workspace?" in a folder harma didn't create), is kept in `.harma/prompts/` and `dispatch` exits with code 4. `harma wait` delivers it as soon as the agent is free, and `harma send <agent> --pending` delivers it now, both under the yes already given. Before, the task was lost and the orchestrator had to send it again
- **`harma wait [agents…] [--any] [--timeout s]`**: waits until agents stop, instead of loops the orchestrator wrote itself. It exits with 0 when they stop, 4 as soon as one waits on a question, and 5 when the time runs out (default 540 s, under an agent's 10-minute shell limit). It waits through a folder-trust dialog, which is the user's
- **`harma keep <agent>` and `dispatch --keep`**: `cleanup` leaves the agent open until you name it with `--agent`. Before, `cleanup` closed every finished agent, including a builder still needed for review fixes
- **`status` says whether the task arrived**: a `compito` column (`consegnato … fa`, `NON consegnato`, `nessuno`) and a `tenuto` column, since `idle` alone means finished, waiting for instructions or never started
- **Muse sessions**: harma reads the session ID from `muse sessions --json`, so `cleanup` closes a Muse agent without `--force` and `harma resume` reopens it with `muse resume`. Before, Muse agents could only be closed with `--force`, losing the session
- **Muse's trust dialog**: harma recognizes it (its `⟩` marker and its options numbered "1  Trust and continue") and answers it in the worktrees it creates, as for the other CLIs. `harma answer` reads Muse's choice lists too
- **Tabs closed by hand**: the next `status`, `wait` or `cleanup` records the agent as closed, with its session ID when harma has it, instead of showing it open but not found. harma first asks herdr or hc for that one terminal, so an agent a listing misses for a moment stays open
- **A task kept aside goes out once**: a `harma wait` running in the background and a `harma send` don't both deliver it; the second one says the task is already on its way
- **Review a pull request in a worktree: `dispatch --worktree --base <ref>`**: the worktree starts from that branch or commit, for example `origin/feature-x` after `git fetch`. harma answers its folder-trust dialog, under the `worktrees` policy, only when that commit is already the project's own: in a branch on `origin`, in a tag, or in a local branch that doesn't track another remote. For a fork's pull request it leaves the dialog to the user, under any policy, and the plan says so. Before, a review worktree made by hand got the trust dialog every time
- **Deliveries herdr's state can't settle**: a CLI command such as `/clear` is sent once without the check, since it may start no turn. For an agent herdr shows as `unknown`, the screen decides, no key is pressed blindly, and the output says the delivery isn't verified. A turn that ends between two checks counts as delivered, through herdr's `completion_seq`. Whether the text appeared on screen is judged against the screen before the send, so a long-paste placeholder from an earlier message (Claude Code's `[Pasted text …]`, Codex's `[Pasted Content …]`) no longer passes for the new one
- **`harma wait` tries a kept task once**: if the agent still doesn't take it, later waits stop with code 4 and leave it to `harma send --pending`, instead of sending it on every wait
- **Claude Code variants and folder trust**: harma now answers the trust dialog of `claude-zai`, `claude-moonshot` and `claude-qwencloud` in the worktrees it creates. Before, it didn't recognize their dialog as Claude Code's and the dispatch stopped with code 4

## 0.6.0 (2026-11-20)

The orchestrator answers agents that wait:

- **`harma answer`**: when an agent stops on a question or a permission request (herdr state `blocked`), the orchestrator answers it instead of sending you to the agent's tab. It names the option by its text or its number; harma walks the list on screen, moves to that option, reads the selection again and only then presses Enter. Text that fits more than one option, or none, sends nothing and lists the options. `--text` types a free answer, `--keys` sends keys as given. Each answer is recorded in `.harma/agents.jsonl` with its reason
- **`harma answers off|questions|permissions|all`**: how far the orchestrator may go. The default, `permissions`, covers questions about the work and permissions for the one request on screen; an option that keeps a permission ("don't ask again", "allow always") still needs your yes. The skill tells the orchestrator to approve only actions inside the agent's task and folder, to leave a push, a deploy, deletions outside the folder, payments and credentials to you, and to tell you what it answered and why
- **`harma send` to a waiting agent** exits with code 4 and says to answer first, instead of passing on herdr's error

Until now the skill told the orchestrator never to answer and to send you to the agent's tab, so a question stopped that agent until you got there. Existing projects get the new default, `permissions`; `harma answers off` brings back the old behavior. The folder-trust dialog still follows `harma trust`.

## 0.5.0 (2026-11-20)

Worktrees without surprises:

- **Folder trust in worktrees**: Antigravity asks "do you trust this folder?" for every new worktree, and Codex once per repository. The trust policy now has three levels, and the new default `worktrees` lets harma answer that dialog in the worktrees it just created, which hold the project's committed files; the project folder stays with you. `harma trust on` adds the project folder, `harma trust off` turns it off. Projects that ran `trust on` or `trust off` keep their choice
- **What a worktree lacks**: before a `--worktree` dispatch, the plan counts the uncommitted changes the agent won't see, since the worktree starts from the last commit, and names the `.env` files git doesn't track
- **Copy into worktrees**: `harma worktree --copy ".env,.env.local"` (or `init --worktree-copy`) lists untracked files or folders that harma copies into each new worktree before the agent starts, never over a file already there

## 0.4.0 (2026-11-19)

More ways to run agents in herdr:

- **Beside the orchestrator by default**: inside herdr, `--layout auto` now opens a new agent in a pane beside the orchestrator, as herdr advises for subagents: to the right when the pane is wide, down when it is narrow, and only while both panes keep at least 60 columns or 15 rows. Then it opens tabs, as before. `split` picks the direction by size; `split:right` and `split:down` force it. The selection screen still opens as a tab
- **Headless jobs**: `dispatch --headless` runs one task in the CLI's print mode (`claude -p`, `codex exec`, `agy -p`, `kimi -p`, `qwen -p`, `grok -p`, `muse exec`, `mmx text chat`, `vibe --prompt-file`) and keeps prompt, answer and result in `.harma/runs/`. On herdr harma's runner reports the job's state on its pane, so it shows up as an agent named after the job, `working` then `done`. `read` prints the answer, `--wait` waits for it, `--max-time` limits the job (default one hour), `send` is refused, and `cleanup` closes a finished job without its session ID
- **CLIs herdr doesn't drive**: MiniMax (`mmx`) and Mistral Vibe (`vibe`) now run on herdr as headless jobs instead of failing with "usa --backend hc". Claude Code on Z.ai, Moonshot or QwenCloud now starts on herdr as the Claude Code it is
- **Another machine**: `dispatch --machine <name> --cwd <folder>` runs the agent on the herdr server of a machine saved with `herdr machine add`. `status`, `read`, `send`, `cleanup`, `resume` and `cleanup --workspace` follow it there
- **Mistral Vibe model**: harma passed `env:VIBE_ACTIVE_MODEL` as an argument; it now sets that variable

## 0.3.2 (2026-11-19)

Fixes for agents in herdr:

- **Shell still starting**: `dispatch` failed with `herdr agent start fallito: pane … is not an available shell` when the new pane's shell had not reached its prompt yet, which happens most often in a new worktree. herdr refuses that start without launching anything, so harma now repeats it for up to 20 seconds and starts the agent as soon as the shell is ready
- **Worktree left behind**: when the agent of a `--worktree` dispatch did not start, its empty checkout stayed on disk and the same dispatch then failed with "already exists". harma now asks herdr to remove that checkout (never forced) and keeps the branch

## 0.3.1 (2026-11-19)

New model:

- **Gemini 4 Neon** in Antigravity (`agy:gemini-4-neon`) at low, medium, high and xhigh, with prices from Google's official page and Artificial Analysis Intelligence Index v5.0.1 per effort. `harma models` lists only the efforts `agy models` shows for your account, and `dispatch` checks the exact model ID again before starting the agent

## 0.3.0 (2026-11-19)

Interactive agents on herdr, closer to herdr's own way of running subagents:

- **Agents next to the orchestrator**: when the orchestrator runs inside herdr, new agents open as tabs in its own workspace instead of a separate `harma:<project>` workspace. `--layout split` puts one in a pane beside the orchestrator; `--layout workspace` keeps the old behaviour, which stays the default outside herdr. `harma init --layout` sets the project default
- **Worktrees**: `dispatch --worktree` gives an agent its own git checkout on branch `harma/<name>`, opened by herdr as a workspace grouped with the project's. harma never deletes it; `cleanup` says where it is
- **Folder trust**: `harma trust on` (or `init --trust-project`) lets harma answer the "trust this folder?" dialog of Claude Code, Codex and Antigravity, for the project folder and its worktrees only, after matching the dialog's exact text and folder. Off by default; tool permissions are never answered
- **Score refresh cache**: `harma rank --refresh` now stores only Artificial Analysis figures, in `~/.config/harma/aa-benchmarks.json`, and applies them to the bundled catalog they were fetched for; models, prices and CLI settings always come from the bundled catalog. Run the refresh again after upgrading

## 0.2.2 (2026-11-18)

herdr backend, checked against the herdr 0.9.5 documentation:

- **No empty tab**: a new `harma:<project>` workspace no longer keeps herdr's first tab as an idle shell next to the agents. The first agent, or the selection screen, runs in that tab; when it needs another folder or its own environment, harma opens a new tab and closes the empty one. herdr closes the workspace with its last agent, and the next dispatch creates a new one
- **`harma read` while working**: reading a working Claude Code agent failed with `agent_not_idle`; harma now falls back to the visible screen
- **`cleanup --workspace`**: a workspace herdr already closed counts as closed, so harma forgets its ID instead of reporting an error

## 0.2.1 (2026-11-18)

New models and a fix for score refresh:

- **New models**: GPT-6.2 Astra and GPT-6.2 Sol (Codex), Qwen4 Max (Qwen Code, and Claude Code on QwenCloud as `claude-qwencloud`), Claude Fable 5.2 and Gemini 4 Hydrogen, with prices from the official pages and Artificial Analysis Intelligence Index v5.0.1 per effort
- **Score refresh**: Artificial Analysis retired the endpoint `harma rank --refresh` used on 2026-11-04, so the command stopped working; it now reads the free `/api/v2/language/models/free` endpoint, follows every page and updates cost per task as well as the index
- **Catalog**: rebuilt from the controller-models registry on 2026-11-18
- **Examples**: the docs use `gpt-6.2-sol` in place of `gpt-6.1-sol`

## 0.2.0 (2026-11-09)

You can now choose the models for each job yourself, or accept the orchestrator's proposals:

- **Selection screen**: `harma select` opens a terminal screen with the orchestrator and each job, showing the proposal next to your choice; every model and effort level shows its AA index, cost per task and credit state
- **Several models per job**: add, remove and reorder up to five models per job, in order of preference; the proposal pairs the best candidate with a backup on another CLI
- **Choice by credits**: at dispatch, harma takes the first model on your list whose CLI is installed and whose credits aren't exhausted, prefers a later model over one whose credits are low, and records which models it skipped and why
- **For agents**: `select --open --wait` opens the screen in a focused herdr tab (or an `hc` terminal) and returns your choices when you save
- **Without the screen**: `select --set "job=harness:model@effort|…"`, `--accept` and `--show`
- **Routing**: `route` shows your list and which model on it `dispatch` would use now; `dispatch --task-type` uses your list before the routing proposal
- **Docs**: the README is now a short overview, with guides and reference pages in `docs/`

A saved choice isn't consent to start an agent: each dispatch still asks. Choices saved by earlier builds, with one model per job, still work.

## 0.1.0 (2026-11-08)

First release:

- **`init`**: records the orchestrator model and effort for a project
- **`models`**: lists agent CLIs, models and effort levels; Codex models come from `~/.codex/models_cache.json`, the others from the catalog
- **`credits`**: reads CodexBar, falling back to a declared budget against an estimate from local logs
- **`rank`**: Artificial Analysis Intelligence Index for each model and effort; `--refresh` updates it from the AA API with a key
- **`route`**: profiles for planning, development, review (another vendor), debugging, research and extraction (cheapest)
- **`dispatch`, `send`, `read`**: run agents through herdr or herdr-core, with the `confirm` policy as the default; `dispatch` exits with code 4 when the agent waits on a dialog and the task wasn't sent
- **`status`, `costs`**: live state, estimated cost per agent and delegation advice
- **`cleanup`, `resume`**: save session IDs, close finished agents and reopen them with their context; `cleanup --workspace` closes harma's herdr workspace once no agent is open
- **`install`, `uninstall`, `doctor`**: install the skill for Claude Code and Codex and check the setup
