# Tool reference

## Primary admission and parking

All `lanes start`/`resume` terminal commands converge on `lanes --dir ROOT run ID|coordinator`; printing reserves nothing until executed. Admission spans wrapper relaunch and confirmed child exit. Admission only refuses a second launch in a directory that already has a running lane or Pi; there is no worker or orchestration count cap, and `coordinator.maxRunning` is retained for compatibility but not enforced. SDK fan-out, prompts in existing sessions and arbitrary later manual launches are not intercepted; budget them cooperatively.

Handoff start/resume requests validate and print/open a launch command without restoring configuration. Its digest binds the handoff bytes, canonical paths, target ID and validated config. Only the admitted `run` revalidates HEAD/worktree and saves restoration before spawning; changed or foreign targets are refused. A child failure leaves that explicit restoration persisted for inspection/retry, not silently rolled back.

Private versioned leases and a bounded lock live under the shared agent directory's `lanes-admission/`. Unknown probes, malformed state and reused/uncertain identities refuse admission or retain cleanup state. Inspect crashed-controller locks and pending leases manually; age alone never proves death. Distinct agent directories do not share a registry.

`lane-status set ID parked "dependency / owner" --until +90m` suppresses indefinitely: `until` is coordinator assessment, not a wake. First write a compact owner/dependency/assessment handoff, cancel the inbox watch and obsolete waits, then settle without replacement. Explicit `lane-status set ID working` restores active behavior; closed also supersedes parked. Idle-check/nudge skip parked lanes and inbox recovery never manufactures their renewal turns. Active finite waiting-on/barred-by semantics are unchanged. Live parked primaries still occupy admission; never reap/close to create capacity.


Every command-line tool pi-setup ships, grouped by what you use it for. Run `<tool> --help` for the full options and examples; this page does not copy flag lists. Read-only means the tool changes nothing on its own.

New here? Start with [Getting started](getting-started.md) and [Daily workflow](daily-workflow.md).

Some tools act on your machine when run (marked **acts**). Do not run those just to look: use `--help` or read the source.

## Models and accounts

| Tool | Purpose | Help | Source |
|---|---|---|---|
| `pi-profile` | Show, list and switch model profiles; `routing` refreshes only the active profile's managed routing block. | `pi-profile --help` | [source](../agent/bin/pi-profile) |
| `pi-account` | Switch pi's Anthropic login between saved accounts. Always user-initiated. | `pi-account --help` | [source](../agent/bin/pi-account) |
| `pi-usage` | Read-only report of provider usage and limit hits from your session logs. | `pi-usage --help` | [source](../agent/bin/pi-usage) |
| `gpt-meter` | Read-only meter of GPT spend against a daily budget, from session logs. | `gpt-meter --help` | [source](../agent/bin/gpt-meter) |
| `provider-restore` | **Acts.** Clears recovered provider limit marks so running sessions switch back to that provider. | `provider-restore --help` | [source](../agent/bin/provider-restore) |

## Builds and queue

| Tool | Purpose | Help | Source |
|---|---|---|---|
| `pi-phase` | Runs one build, test or integration command through a shared queue with time limits and logs. Subcommands include `run`, `status`, `stats` and `report`. See the [pi-phase README](../agent/pi-phase/README.md). | `pi-phase --help` | [source](../agent/bin/pi-phase) |
| `cratis-local-run` | Wrapper that sends each step of a cross-repository check through `pi-phase`. | `cratis-local-run --help` | [source](../agent/bin/cratis-local-run) |
| `pi-setup-tests` | Runs the `lib/*.test.ts` tests of an agent directory. | `pi-setup-tests --help` | [source](../agent/bin/pi-setup-tests) |
| `ci-feedback` | Read-only GitHub Actions feedback times per PR head SHA, workflow/job p50/p90, queues and job-minutes/week by event. Writes only a local jobs cache. | `ci-feedback --help` | [source](../agent/bin/ci-feedback) |
| `pi-affected` | Picks the .NET projects to iterate on (pinned dotnet-affected plus fallback rules) and writes a solution filter. Iteration only, never a gate. | `pi-affected --help` | [source](../agent/bin/pi-affected) |

### Affected-project selection

Run `pi-affected --json` in the worktree and feed its `target` to iteration `dotnet build`/`dotnet test`; selection is never gate or delivery evidence.
1. Build inputs (SDK, packages, props/targets, solution, analyzer config, CI/build scripts or `fullOnPaths`) force the whole solution before evaluation.
2. A non-C# change outside all selected project directories forces the whole solution, except docs and `ignorePaths`.
3. An empty selection is none only for docs/ignored changes; otherwise use the whole solution.
4. Add transitive hidden edges, skipping absent solution projects with a note.
5. Tool/install/parse errors fall back to the whole solution.
Config: shipped `agent/lib/pi-affected-defaults.json`, overridden per repo by `~/.pi/agent/pi-affected.json` (`PI_AFFECTED_CONFIG`); schema `{ "schema": 1, "repos": { "owner/repo": { "note": "...", "edges": { "A.csproj": ["B.csproj"] }, "fullOnPaths": [], "ignorePaths": [] } } }`.
Pinned dotnet-affected 7.0.1 installs lazily into `~/.cache/pi-affected/dotnet-affected-7.0.1` (`PI_AFFECTED_CACHE`), or explicitly with `pi-affected install`; `PI_AFFECTED_TOOL` selects an existing executable.
Re-validate the rules when a repo's csproj conventions change (new generator, new cross-project Include). Tier 1 and delivery gates always build the whole solution.

### CI feedback

Run `ci-feedback Cratis/cli --days 7 --limit 40` for readable tables, or add `--json` for individual job timings and full metrics. Requires authenticated `gh`; uses Node stdlib only. `--workflow dotnet-build.yml` (repeatable; file name or numeric id) restricts the sample to those workflows via the per-workflow runs endpoint; `--limit` then applies per workflow, results are merged and deduplicated by run id, and the JSON report's `workflowFilter` field lists the filter (`null` when absent). Transient GitHub errors (HTTP 5xx, 429, secondary rate limit) are retried up to 3 attempts in total with 2s/5s backoff. `--signal-pattern 'compile|unit'` overrides the case-insensitive build/spec/test job-name heuristic (only executed completed jobs count).

For a before/after trial: `ci-feedback Cratis/cli --since 2026-10-01 --until 2026-11-01 --compare 2026-10-15`. Deltas are after minus before; each side's job-minutes/week is normalized by its own length. PR runs for the same SHA stay together on the side of their first observed creation; non-PR runs split by creation date. Percentiles use nearest rank and ignore unavailable timings; empty samples and unmatched comparison groups show `-`/JSON `null`, not zero.

Push time is approximated by the earliest observed Actions run creation for a PR SHA, not the actual push timestamp. First failure includes timed-out and action-required jobs; signal is the first completed matching executed job; all-green requires every observed run's latest attempt and jobs to be completed successful or skipped. All attempts contribute execution job-minutes (no billing multipliers); queue time is job start minus the original run's creation, including rerun delay. Pending job duration is unknown, not extrapolated. Workflow duration is creation to last observed latest-attempt job completion for completed runs; job duration is start to completion. JSON `jobDetails` includes per-execution queue times across all events.

Skipped jobs are counted separately from cancelled, failed, pending and other conclusions, but their routing reason cannot be inferred. Runs with empty job lists are flagged; workflows that never triggered, third-party checks and required-check coverage are unknown. All-green means only the observed Actions jobs, not proof that all required checks ran. The default limit is 300 runs (maximum 1000, matching GitHub's filtered-run cap); a truncated sample is labelled and weekly rates are sampled lower bounds. Runs are selected by creation in the half-open window, not by completion. Jobs are paginated for every attempt and cached only when the parent run is completed, under `~/.cache/ci-feedback/OWNER/REPO/RUN-ATTEMPT.json`; active runs are always fetched live. Cache entries can be removed to refresh completed results.

### pi-phase options added by #81 (all off by default)

- `hang_timeout` config key and `pi-phase run --no-hang-timeout`: fail-fast `--blame-hang-timeout` for direct VSTest `dotnet test` iteration runs. Details in the [pi-phase README](../agent/pi-phase/README.md).
- `pi-phase run --profile iterate|full` (default `full`): `iterate` adds `-p:RunAnalyzers=false -p:EnforceCodeStyleInBuild=false` to direct `dotnet build`/`test`; recorded in the ledger and rejected as `pi-train ship` evidence. See the [pi-phase README](../agent/pi-phase/README.md#iteration-profile---profile-iteratefull).
- `skip_cross_worktree` config key (default `false`): skip a build/test whose identical gate already passed in another worktree of the repository; never integration, `--rerun` forces a run.
- `reap_build_servers` config key (default `{"mode": "off"}`): enables `reap-build-servers`. With `PI_PHASE_SHARED_COMPILATION=1` each phase gets its own `SharedCompilationId` and stops only that server when it ends.

## Pull requests and trains

Train shipping reads `.pi/trains/config.json`. Configure `gateComponents` by exact repository name to require every component for the current train HEAD:

```json
{
  "gateComponents": {
    "Cratis/Chronicle": [
      { "id": "release", "kind": "build", "label": "tier1 release" },
      { "id": "specs", "kind": "test", "label": "tier1 spec" }
    ]
  }
}
```

Each component needs a unique nonempty `id`, `kind` (`build` or `test`) and a case-insensitive regex `label`. Only passed, verified, clean records for the exact HEAD count. Integration is never Tier 1. Missing or incomplete Tier 1 evidence always blocks shipping (fail closed; the former `requireGate` key is an accepted no-op, "always on"). Iterate-profile records never count. `Cratis/Chronicle` has a built-in component set (`agent/lib/train-gate-defaults.json`, from Chronicle's CI: a Release build and the non-integration specs; label the Release build phase `<train>-t1-build` (or `tier1 release`) and the spec phases `<train>-t1-<project>` (or `tier1 specs`), as Chronicle trains already do), which a `gateComponents` entry in the config replaces. Without any component list for the repository, shipping fails closed; `pi-train ship --allow-unconfigured-gate` overrides that, logs a warning and accepts any verified clean build/test. Ledger records need no new fields. Gate estimates prefer the median of at least three measured clean passing chains, otherwise the sum of per-kind build/test p90s; integration is excluded.

To opt in to path-scoped Tier 1, add `gatePathPolicies` to the user train config (`${PI_TRAIN_DIR:-~/.pi/trains}/config.json`). Policies are keyed by repository (case-insensitive) and are not supplied by the built-in defaults. Policy ids use letters, digits, `_`, `.` and `-`:

```json
{
  "gateComponents": { "acme/widget": [ { "id": "full", "kind": "test", "label": "tier1" } ] },
  "gatePathPolicies": {
    "acme/widget": [
      { "id": "docs", "paths": ["docs/**", "*.md"],
        "components": [ { "id": "docs-lint", "kind": "test", "label": "tier1 docs" } ] }
    ]
  }
}
```

Patterns are case-sensitive POSIX paths relative to the repository root. `*` matches zero or more characters (including a leading dot) and `?` matches one; neither crosses `/`. A whole-segment `**/` matches zero or more directories, and a trailing `/**` matches one or more segments (`docs/**` matches `docs/a` but not `docs`). Other characters are literal. Patterns must contain at least one literal character, so `*`, `**` and `**/*` are invalid. Leading or trailing `/`, empty segments, `.` and `..` segments, backslashes, control characters, and `[ ] { } !` are not allowed.

Ship resolves the fetched remote-tracking base to a commit, verifies it is an ancestor, and lists changed paths with `git diff --name-only --no-renames --no-relative --ignore-submodules=none -z <base-sha> <manifest-head> --`. Both sides of a move count; a submodule bump counts as its gitlink path. A path policy is selected only when the diff is nonempty and every changed path matches exactly that one policy. A path matching multiple policies, malformed policy configuration (for any repository in the file, since the whole map is validated), an unverified or behind base (even with `--allow-behind`), or an unavailable or unreadable diff blocks shipping.

An empty diff, paths outside the allowlists, or paths spread across policies fall back only to the explicitly configured repository-wide `gateComponents` set (built-in or user). Without that set, ship blocks. `--allow-unconfigured-gate` does not apply when the repository has path policies. The evidence rules are unchanged for the selected component set, and reviewer notes include a `Tier 1 policy:` line naming the selection. The status ETA still uses the repository-wide set.

| Tool | Purpose | Help | Source |
|---|---|---|---|
| `pi-train` | Manages a release train: fold several PRs into one branch, check status and ship it. See [Release trains](../README.md#release-trains). | `pi-train --help` | [source](../agent/bin/pi-train) |
| `pi-publish` | Posts issue, PR and comment text through a secret scan, on github.com or a GitHub Enterprise host (`--host`). Normally used from inside pi. | `pi-publish --help` | [source](../agent/bin/pi-publish) |

## Lanes and messaging (opt-in)

Lanes are several coordinated sessions. See [Lanes](../README.md#parallel-sessions-lanes).

| Tool | Purpose | Help | Source |
|---|---|---|---|
| `lanes` | Creates and starts lanes and sends messages between them. Installed with `./install.sh --with lanes`. | `lanes --help` | [Lanes](../README.md#parallel-sessions-lanes) |
| `inbox-watch` | Prints new message files addressed to a lane; used by `inbox-wake`. | `inbox-watch --help` | [source](../agent/bin/inbox-watch) |
| `review-watch` | Prints open pull requests that ask you by name for a review, once per request for the whole machine, with the head commit to review. Read-only on GitHub; needs an allow list. | `review-watch --help` | [source](../agent/bin/review-watch) |
| `holds` | Registers protective changes and asks the owner or coordinator to review them. | `holds --help` | [source](../agent/bin/holds) |
| `lane-status` | Records whether a lane is working, waiting or closed. | `lane-status --help` | [source](../agent/bin/lane-status) |
| `session-watchdog` | Notify-only detector for stuck pi sessions. Never kills anything. | `session-watchdog --help` | [source](../agent/bin/session-watchdog) |

`inbox-watch` first arms silently: its existing `<lane>-inbox.marker` stores JSON stat fingerprints of files already present, while its mtime remains the scan watermark. Unchanged initial files stay silent even inside the two-second overlap; later edits and old-mtime renames remain eligible. Files changed during first-arm scanning are not baselined. The snapshot does not grow on later polls, and legacy empty markers still work. The overlap can report a later message twice to avoid losing same-second concurrent writes. Aliases, cc recipients and active watch re-arming are unchanged; do not edit marker contents or timestamps manually.

The `inbox-wake` extension runs `inbox-watch` in lane main sessions, consuming the same marker so a separate `job_watch` is optional. Set `INBOX_WAKE_SECONDS` to change the 120-second interval or set it to `0` to disable automatic wake. When the lane has no marker yet, it passes `INBOX_FIRST_RUN_SINCE` so the first run reports inbound messages changed since the earlier of the session's last assistant turn and 6 hours ago (`INBOX_WAKE_FIRST_RUN_HOURS`, at most 24 hours back) instead of baselining them silently.

On macOS, opt in with `./install.sh --with lanes --with holds` to install and load the five-minute LaunchAgent. Before making a protective change, provision the check and run `holds add --owner L7 --what 'Publish disabled' --lift server-upgraded` from the lanes workspace (or with `LANES_DIR` set). `add` refuses if the sweep is not loaded. `holds list`, `lane-status list` and the session board show active holds and their last check. The sweep can run only while the host and LaunchAgent are available; it notifies at readiness or 24 h, but never removes the protection. After authorized removal, run `holds lift ID`.

Provision named checks in `~/.pi/agent/holds/checks/` (`mkdir -m 700` for both `holds/` and `checks/`, mode `700` or `500` for the executable). Use scripts you trust and keep them read-only in behavior: for example, query the **deployed** server version, not whether a release PR merged. A check runs without a shell wrapper, with `holds/checks/` as its working directory, no interactive input, and a ten-second timeout. Exit `0` means ready, `1` not yet, and any other result or a missing/unsafe check means unknown. Output is discarded. Never install a check from issue text or put credentials in the hold description.

## Machine health and cleanup

| Tool | Purpose | Help | Source |
|---|---|---|---|
| `dev-doctor` | Read-only diagnostics for slow gates, queues, swap and Docker memory. | `dev-doctor --help` | [source](../agent/bin/dev-doctor) |
| `pi-cleanup` | Disk cleanup for checkouts, worktrees and Docker. Dry run by default; `--apply` executes. | `pi-cleanup --help` | [source](../agent/bin/pi-cleanup) |
| `pi-holders` | Read-only: which processes hold a path (cwd or open file), hard-link aware; exit 3 means inspection failed. | `pi-holders --help` | [source](../agent/bin/pi-holders) |
| `pi-retain` | Owner-scoped, expiring protection for cleanup roots, so scheduled cleanup skips active verification chains. | `pi-retain --help` | [source](../agent/bin/pi-retain) |
| `disk-growth` | Samples free disk space and alerts on a fast drop. Runs on a schedule. | `disk-growth --help` | [source](../agent/bin/disk-growth) |
| `docker-guardian` | **Acts.** Keeps Docker Desktop usable: restarts it when unresponsive and removes stale containers and images. Runs on a schedule. | `docker-guardian --help` | [source](../agent/bin/docker-guardian) |
| `renice-builders` | **Acts.** Lowers the CPU priority of shared .NET build servers. Run by `docker-guardian`. | `renice-builders --help` | [source](../agent/bin/renice-builders) |
| `reap-build-servers` | **Acts only in `enforce` mode** (config key `reap_build_servers`, default off). Stops idle orphaned Roslyn/MSBuild servers with SIGTERM. Run by `docker-guardian`. | `reap-build-servers --help` | [source](../agent/bin/reap-build-servers) |
| `secret-sweep` | Daily read-only gitleaks sweep. Reports contain metadata, never the matched values. | `secret-sweep --help` | [source](../agent/bin/secret-sweep) |
| `ai-work-lifecycle` | Creates, tracks and cleans temporary task outputs under `.ai-work/`. See the [README](../tools/ai-work-lifecycle/README.md) and [REFERENCE](../tools/ai-work-lifecycle/REFERENCE.md). | `ai-work-lifecycle --help` | [source](../tools/ai-work-lifecycle/ai-work-lifecycle.py) |
| `sweep-known-roots` | Sweeps registered `ai-work-lifecycle` tasks across known repositories (dry run by default). Installed as a script, not on PATH; pi-setup does not schedule it, so run it yourself. | `python3 ~/.local/share/ai-work-lifecycle/sweep-known-roots.py --help` | [source](../tools/ai-work-lifecycle/sweep-known-roots.py) |

## Prompt floor

The `prompt-floor` extension measures the fixed prompt each turn starts from (system prompt sections, context files, tool schemas), shows `floor ~NNk` in the status bar (`!` above `warnTokens`) and compacts the project-skill listing. `/floor` prints the sections, context files and the ten largest tools. Token figures are estimates (`12700 + 0.338 × bytes`, a regression over real first turns).

- **Log:** one JSON line per session start and per change in `~/.pi/agent/logs/prompt-floor.jsonl` (`PI_FLOOR_LOG` overrides): sizes in bytes per section, context file and top tools, skill counts. No prompt text.
- **Skill compaction:** skills from the project scope (for example a `.pi/skills` symlink to a large corpus) are listed once in a `repo_skills` section as `name | hint | path` instead of Pi's full per-skill XML. The path is relative to the cwd when it resolves to the same file, otherwise absolute, and can be passed to `read`; `/skill:<name>` is unaffected. Global, agent and package skills keep Pi's normal listing. In a Cratis worktree with 150 skills the listing drops from about 67 KB to 23 KB.
- **Config:** optional `~/.pi/agent/prompt-floor.json` (`PI_FLOOR_FILE` overrides); a missing file means the defaults shown. Not installed by pi-setup.

```json
{ "warnTokens": 100000, "skills": { "projectMode": "compact", "keepFull": [], "descChars": 80, "maxBytes": 24000 } }
```

### Browser gate

The `browser-gate` extension starts pi-browser-use only when the model calls `browser_enable` or a resumed transcript shows browser tool use. The `browser_*` tools appear on the next model request and stay enabled for the session. Enabling mid-conversation changes the tool set, which can cost one prompt-cache miss on some models. Subagents without `browser-gate` do not load the browser tools.

In `~/.pi/agent/settings.json`, use `{ "source": "npm:pi-browser-use", "extensions": [] }` in `packages` to prevent Pi from loading the extension directly while keeping the package's skills. The installer writes this entry and upgrades unfiltered entries when the web component is on. If updating settings by hand, replace the old string entry rather than adding a duplicate, then restart Pi.

- **Opt out:** `PI_BROWSER_GATE=off`, or `~/.pi/agent/browser-gate.json` containing `{ "mode": "eager" }` (`PI_BROWSER_GATE_FILE` overrides the path). The env var (`on`/`off`) beats the file; default is gated.

- `skills.keepFull`: name globs that keep the full listing (also `PI_FLOOR_FULL_SKILLS=a,b-*`). `skills.maxBytes`: when exceeded, hints shrink step by step; a skill is never dropped.
- **Off switch:** `PI_FLOOR=off` or `skills.projectMode: "full"` restores Pi's listing; the meter keeps running.

## Installer

| Entry point | Purpose | Help |
|---|---|---|
| `install.sh` | Guided installer with `update`, `uninstall`, `doctor` and `lanes` commands. See [Install](../README.md#install). | `./install.sh --help` |

## Release and maintainer tools

For people who publish pi-setup itself. Not needed for normal use.

| Tool | Purpose | Help | Source |
|---|---|---|---|
| `release-check.sh` | **Acts.** Runs the full release gate: every test suite and a scan of the git history. | `release-check.sh --help` | [source](../tools/release-check.sh) |
| `publish-check.py` | Checks a staged copy of the published tree for disallowed files and secrets. | `publish-check.py --help` | [source](../tools/publish-check.py) |
| `release-asset.sh` | Builds the checksummed archive, `SHA256SUMS` and the pinned `bootstrap.sh` uploaded to each release. | `release-asset.sh --help` | [source](../tools/release-asset.sh) |

Per-tool pages, extension depth and scenario guides are planned for later parts of [#34](https://github.com/woksin/pi-setup/issues/34).
