# harma troubleshooting

## Exit code 4: the agent waits on a dialog

The agent waits on a question, and harma kept the task or message aside. At startup it's often "trust this folder?" in a new directory.

1. `harma read <name> --lines 40` to see the question
2. If it's the folder-trust dialog, it follows the trust policy: tell the user what it asks and ask them to answer it in the agent's tab or terminal. If they want harma to handle it in the project folder, they can run `harma trust on` (or ask you to); harma already answers it in the worktrees it creates, unless the user ran `harma trust off`
3. Any other question or permission request: answer it with `harma answer`, as SKILL.md's "Answer a waiting agent" says. Exit code 3 means it needs the user's yes; exit code 4 means the option you named isn't on screen (the hint lists the options)
4. Then `harma wait <name>`: it delivers the task kept aside as soon as the agent is free, and waits through a trust dialog until the user has answered it. `harma send <name> --pending` delivers it now. Neither needs a new yes

## Exit code 4: the task didn't start

The agent stayed idle even after harma sent the task twice ("COMPITO NON PARTITO"). Read the screen with `harma read <name> --lines 40`. When the agent is ready for input, `harma send <name> --pending`. `harma wait` tries a kept task only once, so after a failed try it stops with code 4 instead of sending again. If it keeps failing, tell the user what the screen shows. If harma says the task's file is gone, send the task again with `harma send <name> "…" --yes` after the user's yes.

## Exit code 1: a headless job exited at once

"NON PARTITO … uscito subito": the CLI refused the job within its first seconds; the lines after it are its stderr. harma closed the job and recorded no session. Tell the user what the CLI said, fix what it names (a flag, a folder, a login) and dispatch again only with the user's yes.

## A media job: "limit: 0 requests per day on Free Tier"

The Gemini API key's project has no billing, so Nano Banana 3 (and the other Gemini media models) can't run. Tell the user, and don't retry until they say it's fixed: they link the project to billing at https://aistudio.google.com/spend, or create a key in a project that already has billing and store it with `gemini-api auth login` in their own terminal. With Google AI Pro or Ultra they can claim monthly Google Cloud credits in Google AI Studio for this. Never ask them to paste the key into the chat. `gemini-api models get gemini-nano-banana-3` checks the key without generating anything.

## Exit code 5: harma wait ran out of time

The agents still work. Run `harma wait` again, or do other work and come back.

## No usable model for a job

`dispatch --task-type` fails when every model on the user's list for that job has a missing CLI or exhausted credits; the hint lists the reason for each. Tell the user and offer options: add a model with `harma select`, wait for the provider's reset, or use `--model` for this dispatch if they pick one. If the user chose "no model" for the job, dispatch refuses it on purpose; ask before working around it.

## Selection screen without a terminal

`harma select` with no options needs an interactive terminal, which you don't have. Use `harma select --open --wait --json`, or ask in chat and record with `--set`.

## Credits are `sconosciuto`

harma has no reliable figure. Say so; don't estimate, and give the reason in the row's `detail` (or in the top-level `codexbar` when CodexBar couldn't be read at all), not one of your own. When every row is unknown and `codexbar` is `"ok"`, your parsing is wrong: run `harma credits` without `--json` and read the table.

The fix depends on the reason:

- **CodexBar couldn't be read** (`codexbar` isn't `"ok"`): install or start CodexBar.
- **CodexBar reports an error for the provider** (`detail` starts with `codexbar:`): pass on CodexBar's message, which names the fix, such as allowing it into the Keychain or signing in to the provider in a browser.
- **CodexBar doesn't report the provider**: enable it in the CodexBar app.
- **CodexBar doesn't meter that CLI at all** (no `provider`, as for `gemini-api`): the user checks the spend on the provider's page, which `detail` names.

For a provider CodexBar can't read, the user can also declare a budget in `.harma/config.json`:

```json
{ "budgets": { "codex": { "limit": 100, "currency": "USD" } } }
```

## A model has no score

The bundled Artificial Analysis snapshot doesn't cover it. If `AA_API_KEY` is set, `harma rank --refresh` may fill it in. An unscored model never appears in proposals, but the user can still choose it.

## Cleanup keeps an agent

`working` or `blocked` agents, agents without a known session id, agents whose task wasn't delivered and agents marked with `harma keep` stay open; `cleanup --agent <name>` closes a marked one. Check with `harma status --json` and `harma read <name>`. Use `--force` only when the user asks, since it loses that agent's context.

## Anything else

`harma doctor` lists what's missing (backends, agent CLIs, CodexBar, AA key, installed skill) and how to install it. Don't start, stop or restart a herdr or hc server yourself.
