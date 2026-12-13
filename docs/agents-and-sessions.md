# Agents, sessions and backends

This page explains where harma runs agents, how it keeps each agent's session ID so you can resume it, and which files it writes in your project. harma only closes what it started, as recorded in `.harma/agents.jsonl`.

## Backends

harma runs each agent in a terminal managed by one of two backends. With `--backend auto` (the default) it uses herdr when herdr is running, otherwise herdr-core. harma never starts, stops or restarts the backend's server.

- **[herdr](https://herdr.dev)**: each agent gets a tab or a pane, placed as described in [where agents open](#where-agents-open). herdr's agent detection reports each agent's state and session ID. While a full-screen agent such as Claude Code is working, `harma read` shows its visible screen, because herdr scrolls back through that agent's history only when it is idle. herdr drives only the CLIs it recognizes as agents; harma runs any other CLI it knows (MiniMax `mmx`, Mistral `vibe`) as a [headless job](#headless-jobs). Claude Code pointed at another provider (`claude-zai`, `claude-moonshot`, `claude-qwencloud`) is still Claude Code to herdr.
- **[herdr-core](https://github.com/herdrdev/herdr-core) (`hc`)**: harma starts headless terminals labelled `harma.project` and `harma.agent`, with `--outlive-parent` so they survive the orchestrator's session. State comes from the terminal's status reports. Open one with `hc attach agent_name`.

## Where agents open

On herdr, the layout decides where a new agent goes. Set the project default with `harma init --layout`, or pass `--layout` to `dispatch` and `resume`.

| Layout | Where the agent opens |
|---|---|
| `auto` (default) | Inside herdr: a pane beside the orchestrator while both stay usable, then a tab. Outside herdr: like `workspace` |
| `tab` | A new tab in the orchestrator's own workspace, without moving focus |
| `split` | A pane beside the orchestrator's pane, in the direction that fits its size |
| `split:right`, `split:down` | A pane beside the orchestrator's pane, always in that direction |
| `workspace` | The project workspace, labelled `harma:<project>` |

`auto` follows herdr's own advice for subagents: split the orchestrator's pane to the right when it is wide (at least twice as many columns as rows) and down when it is narrow or tall, and keep both panes usable, at least 60 columns or 15 rows each. When neither direction leaves that much room, typically after two agents, the next agent opens as a tab. An explicit `split` always splits. The selection screen (`select --open`) keeps opening as a tab.

harma knows it runs inside herdr from the variables herdr sets in each pane (`HERDR_ENV`, `HERDR_WORKSPACE_ID`, `HERDR_PANE_ID`); `tab` and `split` need them. In the project workspace, the first agent uses the tab herdr creates with the workspace, so no empty shell tab is left; herdr closes that workspace with its last tab, and the next agent opens a new one. Closing an agent closes its tab, or its pane for `split`.

### Worktrees

`dispatch --worktree` gives the agent its own git checkout, so agents that write code in parallel don't overwrite each other. herdr creates the worktree on branch `harma/agent_name` (or `--branch`), under its worktrees folder, and opens it as a workspace grouped with the project's in the sidebar. The agent works there; the orchestrator reviews the branch and merges it.

`--base ref` starts the worktree from another branch or commit instead of the project's current one, for example to review a pull request: `git fetch origin feature-x`, then `dispatch --worktree --base origin/feature-x`. The new branch is still `harma/agent_name` (or `--branch`), made from that ref.

Before starting, `dispatch` tells you what the agent won't find there. A worktree starts from the last commit: changes you haven't committed stay in your folder, and the plan counts them (harma's own `.harma/` excepted). Files git doesn't track are missing too; for `.env` files at the project root the plan names them and the command that copies them.

To copy untracked files into every worktree harma creates, list them once:

```sh
harma worktree --copy ".env,.env.local"   # paths relative to the project root
harma worktree --copy ""                  # copy nothing
```

harma copies them from the project after creating the worktree and before starting the agent, files or whole folders, and never over a file already there. A large folder such as `node_modules` takes as long to copy as its size. On another machine nothing is copied.

harma never deletes a worktree, because it holds the agent's work. `cleanup` closes the agent and prints where the checkout is; remove it with `git worktree remove` once the work is merged. The one exception is a worktree whose agent did not start: nothing has worked there yet, so harma asks herdr to remove the checkout (never forced) and keeps the branch, and the same dispatch can run again.

### Another machine

`dispatch --machine <name> --cwd <folder>` runs the agent on the herdr server of another machine, one you saved with `herdr machine add` (list them with `herdr machine list`). herdr forwards every command over SSH, so `status`, `read`, `send`, `cleanup` and `resume` reach the agent there. On that machine the agent opens in a project workspace `harma:<project>`, whose ID harma keeps per machine in `config.json`; `--worktree` works too.

- `--cwd` is required: the project's folder on that machine, absolute or starting with `~`
- harma checks CLIs and models only on this machine: make sure the other one has the CLI and is signed in
- the trust policy does not apply there: the user answers the folder-trust dialog
- `costs` can't read that agent's usage, which stays in the other machine's logs
- headless jobs run only on this machine

### When the shell is still starting

herdr starts an agent only in a pane whose shell is at its prompt. A new pane, above all in a new worktree, can spend a few seconds in its startup files (`.zshrc`, git or node hooks), and herdr answers `agent_pane_busy` meanwhile, before starting anything. harma repeats the start for up to 20 seconds; if the shell is still busy, it reports the error and nothing is started.

## Headless jobs

`dispatch --headless` runs one task in the CLI's print mode (`claude -p`, `codex exec`, `agy -p`, …): the agent answers once and ends, with no conversation to continue. Use it for extraction, research or a review whose answer you just read; keep interactive agents for work you'll follow up on.

harma writes the task, the job and later the answer to `.harma/runs/<agent>-<time>/`, and types its own runner (`harma _run`) in a terminal placed like any agent's. On herdr the runner waits for the shell to reach its prompt, then reports to herdr: the pane shows up as an agent with its name, `working` while the CLI runs and `done` after. herdr drops that name when it recognizes the CLI the runner starts (`claude`, `codex`, …), so the runner gives it back while the job runs, and `dispatch` knows the job started from its pane. The pane stays open until `cleanup` closes it. On herdr-core the runner runs in a background terminal and ends with the CLI.

A CLI that refuses the job exits within moments, for example `codex exec` in a folder it won't run in. `dispatch` watches the job for its first 3 seconds: when it has already ended with an error, `dispatch` exits with code 1 and shows what the CLI wrote on stderr, closes the job's terminal (removing a worktree made for it, so the same dispatch can run again), and records it closed with no session.

`--read-only` runs the job in the CLI's own read-only mode, for research and reviews that must not change files: `codex exec --sandbox read-only`, which overrides a `sandbox_mode` in Codex's configuration, and Claude Code's `--permission-mode plan`. harma refuses `--read-only` for the other CLIs, since it doesn't know their read-only mode, and for interactive agents.

`codex exec` refuses a folder outside a git repository unless told otherwise: harma passes `--skip-git-repo-check`, since your yes to the dispatch covers that folder. Inside a repository the flag changes nothing.

- `harma read <agent>` prints the answer from `output.md`, partial while the job runs; `--lines` keeps the last lines
- `dispatch --headless --wait` waits for the answer and prints it; `--timeout` (default 600 s) limits the wait, not the job
- the job is stopped after an hour, or after `--max-time` seconds
- `send` is refused: the job has its task. To continue the conversation, `cleanup` it and `resume` it, which reopens the session interactively (Claude Code and Codex)
- `cleanup` closes a finished job without needing its session ID, since the answer stays on disk

Nobody answers permission requests in print mode: each CLI applies its own non-interactive defaults, usually refusing actions that need approval. Antigravity can stay alive after printing its answer; the answer is already in `output.md`, and the job ends at its time limit or with `cleanup --force`.

## Images, video and audio

A media job makes one image, video, speech track, transcript or song and writes it to a file. harma runs it like a headless job, through a media CLI: the Gemini API CLI (`gemini-api`) or MiniMax's (`mmx`). Each generation is billed by the provider, so each one needs your yes like any dispatch.

```sh
harma dispatch --name hero --task-type immagini --prompt "a lighthouse at sunset, watercolor" --out assets/hero.png
harma dispatch --name blue --task-type modifica-immagini --input assets/hero.png --prompt "make the sky stormy"
harma dispatch --name intro --task-type voce --prompt-file script.md --out audio/
harma dispatch --name notes --task-type trascrizione --input interview.mp3
```

- The task type picks the model from your choices or from the Artificial Analysis leaderboard; `--model gemini-api:gemini-nano-banana-3` names one, and an image model given `--input` edits
- `--prompt` is the description (or the text to read, for `voce`); `trascrizione` takes only `--input`
- `--out` is a file with its extension, or a folder ending with `/`. Without it, the result goes to `.harma/runs/<job>/out/`, which git ignores: copy it where it belongs
- `--wait` waits for the file and prints its path; otherwise `harma read <job>` lists the files once it ends
- A request the provider refuses (no billing on the API key, a quota) fails the dispatch at once with the provider's message, as for any headless job

| CLI | Jobs | Models |
|---|---|---|
| `gemini-api` (paid API key) | `immagini`, `modifica-immagini`, `video`, `voce`, `trascrizione`, `musica` | Nano Banana 3, Gemini Omni Flash 1.2, Gemini 3.8 Flash TTS, Gemini 3.5 Transcribe, Lyria 3.5 |
| `mmx` (MiniMax) | `immagini`, `video`, `voce`, `musica` | image-01, Hailuo 2.3 (`--input` is the first frame), Speech 2.8 HD, Music 2.6 (lyrics written from the description) |

### Set up the Gemini API CLI for Nano Banana 3

Nano Banana 3 and the other Gemini media models run through the Gemini API, which is billed apart from the Gemini app. A Google AI Pro or Ultra subscription lets you use Nano Banana 3 in the Gemini app, but not from the command line. To use it with harma:

1. Install the Gemini API CLI. Its official script checks the download's checksum and installs `gemini-api` into `/usr/local/bin` or `~/.local/bin`; with Go you can build it instead:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/google-gemini/gemini-api-cli/main/scripts/install.sh | bash
   # or
   go install github.com/google-gemini/gemini-api-cli/cmd/gemini-api@latest
   ```

2. Turn on billing for the Google Cloud project your API key belongs to, at [aistudio.google.com/spend](https://aistudio.google.com/spend). The free tier allows no Nano Banana 3 requests at all. Google AI Pro and Ultra subscribers can claim monthly Google Cloud credits in Google AI Studio, through a Google Developer Program profile and a Cloud billing account, and spend them on the API; Google asks for a small prepaid balance first. The credits belong to the billing account, so a project you already use them for works too. See [Google AI plans](https://aistudio.google.com/docs/google-ai-plans).
3. Create an API key in that project, in Google AI Studio under API keys, and store it with the CLI. `gemini-api auth login` keeps it in the macOS keychain; `GEMINI_API_KEY` works too. Don't paste the key into an agent's chat.

   ```sh
   gemini-api auth login
   ```

4. Check the setup without generating anything, then try a dispatch:

   ```sh
   harma doctor                                   # lists gemini-api under the media CLIs
   gemini-api models get gemini-nano-banana-3     # answers when the key works
   harma dispatch --name test --task-type immagini --prompt "a lighthouse at sunset, watercolor" --wait
   ```

If the dispatch fails with "limit: 0 requests per day on Free Tier", the key's project still has no billing: see [troubleshooting](troubleshooting.md#a-media-job-fails-with-a-quota-or-billing-error). Each image is billed at Google's API price for the model; check it on Google's pricing page before generating many.

MiniMax's `mmx` uses your MiniMax account (`mmx auth login`); `mmx quota show` lists what your plan includes.

## Folder trust

The first time Claude Code, Codex, Antigravity or Muse opens a folder, it asks whether you trust it, and waits. Each CLI keeps that answer differently, which matters for worktrees:

- **Claude Code** didn't ask in a new worktree of a project it already trusted, in our tests
- **Codex** applies the answer to the whole repository root, so it asks once per repository, worktrees included
- **Antigravity** and **Muse** ask for every new folder, worktrees included

The project's trust policy decides who answers:

| Policy | Who answers the folder-trust dialog |
|---|---|
| `worktrees` (default) | harma, for a worktree it just created for the agent; you, for any other folder |
| `on` | harma, for the project folder, a folder under it, or a worktree it created |
| `off` | You, always |

```sh
harma trust             # shows the policy
harma trust worktrees   # or: on, off; harma init … --trust-project sets on
```

A worktree harma just created holds the project's own committed files, on a branch harma made, so `worktrees` is on by default. A worktree made with `--base` follows the same rule only when that commit is already the project's own: in a branch on `origin`, in a tag, or in a local branch that doesn't track another remote. A pull request from a fork (`refs/pull/…`, another remote, or the branch `gh pr checkout` makes for it) isn't: once its folder is trusted, the agent's CLI can load that code's hooks and settings, so harma leaves the dialog to you under any policy, and the plan says so before you approve. With Codex, trusting a worktree means trusting the repository, as Codex's own dialog says. Projects set up before 0.5.0 keep their choice: `trust on` stays `on`, `trust off` stays `off`.

When an agent stops at startup and the policy covers its folder, harma reads its screen and answers only if all of these hold:

- the screen is that CLI's folder-trust dialog, matched on its exact text
- the dialog names that folder
- the selected option is the trust option; harma moves to it and checks again before pressing Enter

Otherwise it leaves the agent waiting: `dispatch` exits with code 4 and keeps the task aside until you've answered, as [the task reaches the agent](#the-task-reaches-the-agent) explains. Each answer is recorded in `.harma/agents.jsonl` as a `trusted` event, and each refusal as `trust_skipped`. harma never answers a tool-permission dialog by itself, such as a request to run a command; the orchestrator can, as the next section explains.

## Questions and permissions

An agent can stop in the middle of a task to ask something: a choice about the work, or permission to run a command, write a file or use the network. herdr shows it as `blocked`, and it waits. The orchestrator can answer it with `harma answer`, as far as the project's answer policy allows:

| Policy | What the orchestrator may answer |
|---|---|
| `off` | Nothing: you answer in the agent's terminal |
| `questions` | Questions about the work; permission requests stay with you |
| `permissions` (default) | Questions, and a permission for the one request on screen |
| `all` | Everything, including options that keep a permission, such as "don't ask again" |

```sh
harma answers               # shows the policy
harma answers questions     # or: off, permissions, all
```

The orchestrator reads the screen, then names the option it chose:

```sh
harma read trend-server --lines 40
harma answer trend-server --kind question --option "Omit and list the currency" --reason "the contract lists excluded currencies"
harma answer builder --kind permission --option "Yes, proceed" --reason "runs the project's tests"
```

harma first checks that the agent is `blocked`. It then moves the selection through the list to read every option, picks the one named (by number when the options are numbered, otherwise by its text), moves to it, and reads the screen again before pressing Enter. Text that fits more than one option, or none, sends nothing, and the error lists the options on screen. `--text "…"` types a free answer, after the option that asks for one; `--keys "down,enter"` sends keys as given, with no check.

Under the default policy, an option that keeps a permission ("Yes, and don't ask again", "allow all edits during this session", "allow always") needs your approval, whatever `--kind` says: harma exits with code 3 and the orchestrator asks you. So does a permission given with `--keys`, since harma can't read what it approves. The folder-trust dialog follows the [trust policy](#folder-trust), not this one.

The skill tells the orchestrator how to judge:

- it answers a question about the work from the brief and your decisions, and asks you when the choice changes the scope, the cost or something you decided
- it approves a permission once only when the action belongs to the agent's task and stays in its folder or worktree; a push, a deploy, deleting outside that folder, payments, credentials and sending data out stay with you
- it tells you what it answered and why

After pressing Enter, harma waits until the agent leaves `blocked`. If another question appears instead, it prints its last lines, and the orchestrator answers that one the same way. Each answer is recorded in `.harma/agents.jsonl` as an `answered` event, with the option, the reason and what allowed it (`policy answers permissions`, or `utente (--yes)`). `harma send` can't reach a waiting agent: it exits with code 4 and says to answer first.

## The task reaches the agent

`dispatch` and `send` check that the agent took the task: on herdr it has to leave `idle` within 20 seconds, for `working`, `blocked` or `done`, or herdr has to count a finished turn since the send (a turn quick enough to end between two checks). An agent that stays idle lost the text. Muse, for one, updates itself at launch and restarts with an empty prompt. harma then tries once more: it presses Enter again when the text appeared on screen since the send (typed but not submitted), and sends the whole text again otherwise. The output says when it did. If the agent restarts into its folder-trust dialog right after the send, the text is gone: harma keeps it aside as below.

Two cases herdr's state can't settle:

- **A CLI command** such as `/clear` may start no turn at all, so harma sends it once and doesn't check it
- **An agent herdr shows as `unknown`**: harma looks at the screen. Text that appeared there counts as delivered, and the output says it isn't verified. harma presses no key for it, since Enter could pick the default option of a dialog herdr can't see. Text that didn't appear is sent once more

When the task still doesn't arrive, or a dialog stopped the agent first, harma keeps the task aside in `.harma/prompts/` and exits with code 4. `harma status` shows `NON consegnato` in the `compito` column, and `cleanup` leaves the agent open. `harma wait agent_name` delivers the task as soon as the agent is free, for example once you've trusted the folder; `harma send agent_name --pending` delivers it now. `wait` tries once: if the agent still doesn't take the task, it stops with code 4, and later waits leave the task to `send --pending`, so that nobody sends it over and over. When a `wait` in the background and a `send` reach the same task, only one delivers it. Neither needs a new `--yes`, since you approved that task when it was dispatched or sent. A new `send` replaces a task kept aside, and its output says where the old task's file is.

On herdr-core, harma sends the task without this check.

## Wait for agents

```sh
harma wait builder reviewer --timeout 540
```

`wait` returns when the agents named stop, or every open agent when you name none:

| Exit code | When |
|---|---|
| 0 | Every agent is `idle` or `done` at two checks in a row, five seconds apart, a headless job has its result, or a terminal has closed. With `--any`, the first agent that stops is enough |
| 4 | An agent waits on a question or a permission, which the orchestrator answers with `harma answer`; or a task kept aside didn't start when `wait` sent it, or `wait` had already tried it (then `harma send agent_name --pending`) |
| 5 | Time ran out (`--timeout`, default 540 seconds) while agents still work: run it again |

`wait` keeps waiting through a folder-trust dialog, which is yours to answer, and delivers a task kept aside as soon as its agent is free. The default timeout stays under the 10-minute limit of an agent's shell tool.

`idle` means only that the agent's turn ended: it finished, or it waits for instructions. The `compito` column of `harma status` says whether its task was delivered (`consegnato … fa`), is still kept aside (`NON consegnato`), or was never given (`nessuno`).

## Session IDs

A session ID lets the agent CLI reopen a conversation with its full context. harma records it as soon as it's known:

- **Claude Code**: harma generates the ID and passes it with `--session-id` when it starts the agent
- **Codex**: Codex creates the ID on its first turn; harma reads it from herdr's agent detection, or from `~/.codex/sessions` by matching the folder and start time, skipping `codex exec` runs and sessions other agents already have. For a headless `codex exec`, harma reads it only from the job's output: a job that ended before Codex opened a session has none, even when someone ran `codex exec` in the same folder meanwhile
- **Muse**: harma reads it from `muse sessions --json`, which lists the sessions Muse runs on this machine: the agent's is the one harma doesn't know yet in the agent's folder. When several fit, harma doesn't guess

Other CLIs run normally, but harma can resume only Claude Code, Codex and Muse sessions.

## Clean up finished agents

At the end of each step, the orchestrator runs:

```sh
harma cleanup --dry-run
harma cleanup
```

The first command lists what would close, with session IDs. The second saves each session ID to `.harma/agents.jsonl`, then closes the agent's tab or terminal.

`cleanup` keeps an agent open when:

- it's still `working` or `blocked`
- harma can't find its session ID, since closing it would lose the context; a finished headless job closes anyway, since its answer stays on disk
- its task hasn't been delivered yet
- it's marked to stay open, with `harma keep agent_name` or `dispatch --keep`: a builder that will get review fixes, or a reviewer for more rounds

`--agent agent_name` limits cleanup to one agent and closes it even when it's marked; `harma keep agent_name --off` removes the mark. `--force` closes agents in the first three cases. `harma cleanup --workspace` also closes the herdr workspaces harma created, here and on each machine, once no harma agent is open in them.

When you close an agent's tab yourself, the next `status`, `wait` or `cleanup` notices it and records the agent as closed, with its session ID if harma knew it or still finds it in Codex's logs.

## Resume an agent

`resume` reopens a closed agent's session in a new tab or terminal, with the same model and effort:

```sh
harma resume planner --print-only
harma resume planner --yes
```

`--print-only` shows the native command, for example `claude --resume <session_id> --model claude-opus-5-5 --effort high`, `codex resume <session_id> -m gpt-6.2-sol -c model_reasoning_effort="high"` or `muse resume <session_id> --model muse-wonder-full-1.0 --reasoning-effort max`. Under the `confirm` policy, resuming needs `--yes`.

## Project files

harma keeps its state in `.harma/` at the project root:

| Path | Contents |
|---|---|
| `.harma/config.json` | Orchestrator, backend, herdr layout and workspaces (also per machine), trust policy, dispatch policy, budgets, thresholds, routing overrides and your model choices (`roster`) |
| `.harma/agents.jsonl` | Append-only events: `orchestrator`, `started`, `session`, `prompted`, `pending`, `undelivered`, `blocked`, `answered`, `answer_policy`, `trusted`, `trust_skipped`, `trust_policy`, `keep`, `closed`, `resumed`, `roster` |
| `.harma/runs/` | One folder per headless or media job: `prompt.md`, `job.json`, `output.md`, `stderr.log`, `result.json`, and `out/` with a media job's files; git ignores this folder |
| `.harma/prompts/` | Tasks kept aside because they didn't reach their agent; git ignores this folder |
| `.harma/cache/` | Last inventory, credits, ranking and selection status, each with its fetch time; git ignores this folder |

`config.json` and `agents.jsonl` are plain files you can read and commit. Edit `config.json` by hand only for `budgets`, `thresholds` and `routing`; use `harma init` and `harma select` for the rest.
