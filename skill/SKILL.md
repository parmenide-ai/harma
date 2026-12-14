---
name: harma
description: Run a project as the orchestrator model over other coding agents with the harma CLI. It inventories the agent CLIs, models and effort levels on this machine, reads each provider's remaining credits, ranks models by Artificial Analysis intelligence per effort, lets the user choose one or more models per job, starts agents in herdr or herdr-core terminals after consent, monitors them, tracks cost, and closes finished agents after saving their session ids so they can be resumed. Use it whenever the user names an orchestrator or a model "responsible" for a project, asks which models or effort levels are available, how much credit is left, which model is best for planning, development, review, debugging, research or extraction, wants work delegated or split across models or agents, wants to check on, clean up or resume agents, or mentions harma or herdr, in any language (for example "orchestratore", "quali modelli ho", "crediti", "delega", "riprendi la sessione"). Do not use it for a task the user wants done by the current model alone.
---

# harma

You are, or are about to become, the **orchestrator** of this project: the model that decides which agent does which job, watches the agents, and keeps the workspace clean. The `harma` CLI does the mechanics (inventory, credits, scores, terminals, session ids). You do the judgement and talk to the user.

Run it as `harma <command>` when it's installed globally, otherwise as `npx -y harma-kit <command>`. Add `--json` whenever you read the output yourself; the plain output is in Italian and meant for people.

## Rules

These rules protect the user's money, their machine and their trust. They hold even when a shortcut looks harmless.

1. **No agent starts without the user's consent.** Every agent you start spends the user's credits and touches their files. `dispatch`, `send` and `resume` exit with code 3 and print a plan when consent is missing. Show that plan, ask, and rerun with `--yes` only after a yes for that specific call. A yes doesn't carry over to retries, reviewers, extra workers or later turns. The one exception is a task harma kept aside because it didn't reach its agent: `harma wait` and `harma send <name> --pending` deliver that same task under the yes already given. If the user's own instructions (CLAUDE.md, AGENTS.md) are stricter, follow them. Never set the `auto-within-budget` policy yourself: it exists for users who choose it.
2. **Never invent numbers.** Models, efforts, credits, prices and scores come from harma's output, with their source and date. When harma says `sconosciuto`, tell the user it's unknown, with the reason harma prints, never one you supply. A made-up score, balance or cause leads the user to spend money on a wrong premise.
3. **Close only what harma opened.** `cleanup` touches only the agents recorded in `.harma/agents.jsonl`. Other panes, tabs, workspaces and servers belong to the user.
4. **Stay the orchestrator.** Agents report to you. Read and check their work before telling the user something is done, because an agent that says "done" may not be.
5. **Answer a waiting agent only as far as the user allowed.** When an agent stops on a question or a permission request, answer it with `harma answer`, within the project's answer policy (`harma answers`, default `permissions`) and the judgment in [Answer a waiting agent](#answer-a-waiting-agent). Tell the user what you answered and why. The folder-trust dialog is not yours to answer: harma's trust policy covers it (by default `worktrees`: harma answers it in the worktrees it creates; `harma trust on` adds the project folder; `off` leaves it to the user). Never change either policy unless the user asks, and never pass `--yes` to `harma answer` without the user's yes for that answer.

## Workflow

### 1. Set the orchestrator

When the user names the model and effort responsible for the project:

```sh
harma init --orchestrator <harness>:<model> --effort <level>
```

The harness is the CLI that runs the model (`claude`, `codex`, `agy`, `kimi`, `grok`, `muse`, `qwen`, …). If the user names you, use your own harness and model id. `harma models --json` lists the valid pairs.

### 2. Know what is available

```sh
harma models --json
harma credits --json
harma rank --json
```

Each command's JSON has a fixed shape, listed in [JSON output](references/commands.md#json-output); take the keys from there, don't guess them. `credits --json` is `{fetched_at, codexbar, rows}`: one row per CLI with `harness`, `provider`, `remaining_pct`, `status`, `windows`, `source` and `detail`; `codexbar` is `"ok"` or the reason CodexBar couldn't be read. If your parsing of an output finds nothing, run the same command without `--json` and read its table before you tell the user anything: an empty result from your own script is not missing data.

When you report these, mention where the numbers come from:

- **Credits**: CodexBar when it's installed, otherwise a budget the user declared in `.harma/config.json` → `budgets.<provider>`, otherwise unknown. For an unknown row, the reason is its `detail` (CodexBar's own error, or a CLI CodexBar doesn't meter, such as `gemini-api`, whose spend shows only at https://aistudio.google.com/spend); pass it on with the fix it names.
- **Estimates**: the "stima 7g" figure is local tokens × API list price. For a subscription it's not what the user pays; say so when you quote it.
- **Scores**: they come from a bundled Artificial Analysis snapshot unless `harma rank --refresh` ran with `AA_API_KEY`. Mention the snapshot date when you rely on it.

For images, video, speech, transcription or music, `harma rank --task-type <immagini|modifica-immagini|video|voce|trascrizione|musica> --json` shows the models that do that job, ranked by Artificial Analysis's media leaderboard (Elo, or word error rate for transcription).

### 3. Propose models and let the user choose

```sh
harma route <job> --json
harma route review --author <harness>:<model> --json
```

Jobs are `pianificazione`, `sviluppo`, `review`, `debugging`, `ricerca` and `estrazione`; English aliases such as `planning` or `development` also work. Present the top candidates with their reasons (index, cost per task, credit state) and your recommendation. Planning and hard debugging usually go to the strongest model, development to a strong model at reasonable cost, review to a different vendor from the author, and extraction to the cheapest model above the floor.

Before the first dispatch, let the user decide which models each job gets. A job can hold several models in order of preference: at dispatch harma takes the first one that's usable, so a second model protects the job when one provider runs out of credits. Pick one way to ask:

- **Selection screen**: `harma select --open --wait --json` opens it in a focused herdr tab and returns the saved choices. Tell the user a tab opened, and the keys: ↑↓ move, Enter open a job, `a` accept the proposal, `A` accept all, `+` add a model, `s` save.
- **In this chat**: ask with your structured-question tool (`AskUserQuestion` in Claude Code), offering the proposal and alternatives from `harma rank`. Then record exactly what they chose:

  ```sh
  harma select --set "sviluppo=codex:gpt-6.2-sol@high|claude:claude-sonnet-5-5@high,review=none" --json
  ```

  Use `harma select --accept --json` only when the user said to accept all proposals.

Never record a choice the user didn't make. A saved choice isn't consent to start an agent: each dispatch still needs its own yes.

### 4. Dispatch

After the user agrees to a specific dispatch:

```sh
harma dispatch --name <agent-name> --task-type <job> --prompt-file <brief.md> --yes --json
```

With `--task-type` and no `--model`, harma uses the user's list for that job, otherwise the top route candidate. The plan's `why` says which model on the list it took and which it skipped (for example "n.1 … saltato: crediti scarso"). Tell the user when it isn't their first choice. Use `--model <harness>:<model> --effort <level>` only when the user asked for that model.

Where the agent opens: when you run inside herdr, harma opens it in a pane beside yours while both stay usable, then as a tab in your own workspace, so the user sees it next to you; outside herdr, in the project workspace `harma:<project>`. `--layout tab` or `--layout split` force one or the other. For agents that write code in parallel, add `--worktree`: the agent gets its own git checkout on branch `harma/<name>`, so builders don't overwrite each other. Don't use a plain worktree for reviews or research: it starts from the last commit, so it can't see uncommitted work, and it lacks untracked files such as `.env` and `node_modules`. To review a pull request whose branch is pushed, `git fetch origin <branch>` and dispatch the reviewer with `--worktree --base origin/<branch>`: harma creates that checkout and answers its folder-trust dialog when the code is already in a branch of the project. For a fork's pull request it leaves that dialog to the user, and the plan says so: tell the user before they approve. The plan says what will be missing; pass that on to the user. If the agent needs files such as `.env`, the user can list them once with `harma worktree --copy ".env"` and harma copies them into each new worktree. Review and merge that branch yourself; harma never deletes a worktree that holds work.

How the agent runs:

- **Interactive** (default): a session you can send more work to, read and resume.
- **`--headless`**: one task, one answer, in the CLI's print mode. Use it for extraction, research, or a review whose answer you only need to read. `--wait` prints the answer; otherwise read it with `harma read <name>`. It can't receive more messages. Nobody answers permission requests, so don't use it for work that must write files or run commands. Add `--read-only` for research and reviews with Codex or Claude Code: the CLI then can't change files, whatever its own configuration allows. CLIs herdr doesn't drive (`mmx`, `vibe`) always run this way. If the CLI refuses the job at once, `dispatch` exits with code 1 and shows its stderr: report it to the user instead of running the CLI yourself.
- **`--machine <name> --cwd <folder>`**: the agent runs on another machine's herdr (one listed by `herdr machine list`). Use it only when the user asks for that machine. harma can't check the CLIs there, and the user answers any trust dialog.

harma checks that the agent took the task and sends it once more when the agent lost it (Muse, for one, can restart after updating itself). If the task still doesn't arrive, or a dialog stopped the agent first, `dispatch` exits with code 4 and harma keeps the task aside: `harma wait <name>` delivers it as soon as the agent is free, with no new `--yes`. `wait` tries it once; if it fails again, read the screen and use `harma send <name> --pending` when the agent is ready. When the output says a delivery isn't verified (herdr can't read that agent's state), read the screen before relying on it. Add `--keep` for an agent you'll need again, such as a builder that will get review fixes or a reviewer for more rounds: `cleanup` then leaves it open until you name it.

**Images, video, speech, transcription and music** go through harma too, as media jobs, never by calling `gemini-api` or `mmx` yourself:

```sh
harma dispatch --name hero --task-type immagini --prompt "<description>" --out assets/hero.png
harma dispatch --name edit --task-type modifica-immagini --input assets/hero.png --prompt "<the change>" --out assets/hero-v2.png
harma dispatch --name intro --task-type voce --prompt-file script.md --out audio/
harma dispatch --name notes --task-type trascrizione --input interview.mp3
```

Every generation is billed by the provider: show the plan and get the user's yes for each one, as for any agent, and never generate "to try". Write the description yourself from what the user asked, concretely: subject, style, framing, text that must appear. `--out` puts the file where the project needs it (a file with its extension, or a folder ending with `/`); without it, the file stays in `.harma/runs/`. Add `--wait` to get the path back, or read it later with `harma read <name>`; then tell the user where the file is, and look at an image before you describe it. If the provider refuses (no billing on the key, a quota), `dispatch` exits 1 with its message: pass it on, and for "limit: 0 requests per day on Free Tier" follow `references/troubleshooting.md`.

Name agents in lowercase, unique among open agents (`planner`, `builder`, `review-1`). Write a self-contained brief: the goal, the files, the constraints, what "done" means, and how to report back, for example "write your result to `.harma/out/<name>.md`". The agent starts with none of your context, so anything you leave out of the brief it will guess.

### 5. Monitor

```sh
harma wait <agent-name> [<agent-name>…] --timeout 540 --json
harma status --json
harma read <agent-name> --lines 120
harma send <agent-name> "<follow-up>" --yes
```

Wait with `harma wait`, not with loops of your own. It returns with exit code 0 when the agents stop (`idle` or `done` at two checks in a row), 4 as soon as one waits on a question or a permission (answer it, then wait again), and 5 when the time runs out while they still work (run it again). `--any` returns at the first agent that stops. It waits through a folder-trust dialog, which is the user's, and delivers a task kept aside as soon as its agent is free. Your shell tool has a time limit: keep `--timeout` under it (540 s fits a 10-minute limit), or run `harma wait` in the background where your harness allows and carry on when it ends.

`blocked` means the agent waits on a question or a permission request: answer it as below. When the trust policy covers the folder (a worktree harma created, or the project with `trust on`), a folder-trust dialog at startup is answered by harma; the dispatch output says so (`Fiducia nella cartella: data`). `idle` or `done` only means the agent's turn ended: read the output and check the work before you call the task finished. A file the agent writes when it's done is not enough on its own, since an agent can write it before its last step; wait until the agent has stopped too. In `harma status`, the `compito` column says whether the task reached the agent: `NON consegnato` means harma still keeps it aside.

#### Answer a waiting agent

```sh
harma read <agent-name> --lines 40
harma answer <agent-name> --kind question --option "<option text or number>" --reason "<why>"
harma answer <agent-name> --kind permission --option "<option text>" --reason "<why>"
```

Read the screen first, every time: answer the dialog that is there now, not the one you expect. Name the option by its text as shown (or its number when the options are numbered); harma moves to it, checks the selection on screen and only then presses Enter. If the text fits more than one option, or none, nothing is sent and harma lists the options. `--text "…"` types a free answer (after `--option` when an option such as "Other" asks for it); `--keys "down,enter"` is a last resort with no check.

- **A question about the work** (`--kind question`): choose as the person responsible for the project, from the brief, the project's rules and what the user decided. Ask the user instead when the choice changes the scope, the cost or a decision the user made, or when you can't tell which option is right.
- **A permission request** (`--kind permission`: run a command, write a file, use the network): approve it once only when the action belongs to the agent's task and stays inside its folder or worktree, such as running the tests, a build, installing the project's dependencies or editing its files. Ask the user for a push, a deploy or a publish, deleting or overwriting outside the agent's folder, payments, credentials, sending data to an outside service, anything irreversible, and any option that keeps a permission ("don't ask again", "allow always"); harma refuses those with exit code 3 unless the user approves and you rerun with `--yes`.
- **After answering**, tell the user in one line what you answered and why. If harma says the agent still waits, read the new question and answer it the same way.

The user sets how far you may go: `harma answers off` (they answer everything), `questions` (permissions stay with them), `permissions` (the default, as above), `all` (also options that keep a permission). `harma send` can't reach a waiting agent: answer first.

### 6. Watch cost

```sh
harma costs --json
```

Use `advice` to rebalance: delegate more to providers with `ampio` credits, less to `scarso`, nothing to `esaurito` until it resets. Tell the user when you shift work and why.

### 7. Keep the workspace clean

At each step boundary, and before ending your turn on a finished task:

```sh
harma cleanup --dry-run --json
harma cleanup --json
```

harma saves each session id, then closes finished agents. It keeps agents that are `working` or `blocked`, agents whose session id it can't find, and agents whose task wasn't delivered, because closing them would lose work or context. Use `--force` only when the user asks. It also keeps agents marked with `harma keep <name>` (or dispatched with `--keep`): mark an agent you still need, and close it with `harma cleanup --agent <name>` when its work is over. A tab the user closed is recorded as closed at the next `status`, `wait` or `cleanup`. When the project's work is over, `harma cleanup --workspace` also closes the herdr workspace harma created.

To continue a closed agent's work with its full context, after consent:

```sh
harma resume <agent-name> --yes
```

## References

Read these only when you need them:

- [references/commands.md](references/commands.md): every command and option, exit codes, files and backends
- [references/troubleshooting.md](references/troubleshooting.md): exit code 4 (dialogs, a task that didn't start), exit code 5, no usable model, unknown credits or scores, cleanup that keeps an agent
