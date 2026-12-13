# How harma decides

This page explains where harma's numbers come from and how it turns them into proposals: the intelligence scores, the routing formula, the credit states, the cost estimates and the consent policy. Every value harma shows carries its source and date, and anything it can't measure is shown as unknown (`sconosciuto`) rather than guessed.

## Intelligence scores

Model intelligence comes from the [Artificial Analysis](https://artificialanalysis.ai/models) Intelligence Index and cost per task, measured separately for each effort level. Harma bundles the controller-models v5.0.2 snapshot in `data/catalog.json`. A cost measured at a named effort belongs to that effort.

`harma rank --refresh` downloads current scores and cost per task from the free Artificial Analysis API (`/api/v2/language/models/free`, every page). Harma stores those figures in `~/.config/harma/aa-benchmarks.json` and applies them to the bundled catalog they were fetched for. The bundled catalog supplies the model list, prices and CLI settings. Run the refresh again after a catalog update or when upgrading from the old `catalog.json` cache. The API key is read from `AA_API_KEY`, or from the delegation-kit key file `~/.local/share/delegation-kit/config/artificial-analysis.env` when it exists. A model or effort level without a score stays unknown, and routing leaves it out.

### Media scores

Images, video, speech, transcription and music have no Intelligence Index. Artificial Analysis ranks those models in blind comparisons instead, as an Elo score per leaderboard, and ranks transcription by word error rate. harma bundles those figures in `data/media.json`, its own file, since the registry behind `data/catalog.json` doesn't list media models. `harma rank --refresh` also reads the free media leaderboards (`/api/v2/media/<leaderboard>/models/free`, one request each), matching each model by its Artificial Analysis slug or, for music and transcription, by name. `harma rank --task-type immagini` shows one leaderboard.

## Routing

For each job, harma scores every installed model and effort pair:

```text
score = index − cost_weight × cost_per_task + credit_adjustment
```

Each job has its own minimum index and cost weight, so planning favours intelligence while research and development weigh cost more:

| Job | Minimum index | Cost weight | Rule |
|---|---|---|---|
| `pianificazione` | 45 | 0.5 | |
| `sviluppo` | 40 | 1.5 | |
| `review` | 42 | 1 | Excludes the author's vendor when you pass `--author` |
| `debugging` | 45 | 0.75 | |
| `ricerca` | 35 | 1.5 | |
| `estrazione` | 30 | | Cheapest model above the minimum; credits only break ties |

The credit adjustment is +2 for `ampio`, 0 for `ok`, −1 for `sconosciuto` and −8 for `scarso`. Models whose credits are `esaurito` are left out. When a cost per task is unknown, harma assumes the highest known cost, so an unmeasured model never looks cheap.

To change a profile for one project, set `routing.<job>` in `.harma/config.json`, for example `{"routing": {"sviluppo": {"min_index": 45, "cost_weight": 1}}}`.

A media job scores its models by their Artificial Analysis media score, the Elo, or 1000 × (1 − word error rate) for transcription, plus the same credit adjustment. A model with no score is left out of the proposals, but you can still choose it.

The proposal for each job is the top candidate plus the best candidate on a different CLI, as a backup. When you've saved your own models for a job, `dispatch --task-type` uses them instead; [Choose the models for each job](choosing-models.md#use-several-models-for-one-job) explains how it picks among them.

## Credits

harma reads remaining credit per provider from [CodexBar](https://github.com/steipete/CodexBar) (`codexbar usage --format json --provider all`), removes the account identity from the result, and caches it for 15 minutes.

When CodexBar doesn't report a provider, harma falls back to a budget you declare in `.harma/config.json`:

```json
{ "budgets": { "codex": { "limit": 100, "currency": "USD" } } }
```

It compares that budget with the cost estimated from the last 7 days of local session logs. With neither CodexBar nor a budget, the credit state is `sconosciuto`.

The remaining share maps to a state through `thresholds` in `.harma/config.json`:

| State | Remaining share (defaults) |
|---|---|
| `esaurito` | Below 5% |
| `scarso` | Below 20% |
| `ok` | From 20% to below 60% |
| `ampio` | 60% or more |
| `sconosciuto` | Not measured |

## Cost estimates

`harma costs` estimates what each agent has used from its local session log: `~/.claude/projects` for Claude Code and `~/.codex/sessions` for Codex. It multiplies the input, output and cached tokens by the API list prices in the catalog.

For a subscription, that figure is what the same usage would cost at API prices, not what you pay. OpenAI's cached input is counted at 10% of the input price, which is an assumption harma states in its output. `costs` also suggests delegating more to providers with `ampio` credits and less to those that are `scarso`.

## Consent

The dispatch policy decides when harma may start or instruct an agent:

- **`confirm`** (default): `dispatch`, `send` and `resume` refuse to run without `--yes` and exit with code 3, showing the plan. The orchestrator asks you, then reruns with `--yes`.
- **`auto-within-budget`**: harma starts an agent without asking only when that provider's credits are `ok` or `ampio`; otherwise it asks as under `confirm`.

Only you set `auto-within-budget`, with `harma init --policy auto-within-budget`. The skill tells the orchestrator never to change the policy, and a saved model choice is never consent to start an agent.
