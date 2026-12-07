## Model routing

Active profile: **balanced-openai** (`~/.pi/agent/bin/pi-profile`). Balanced routing with spare OpenAI weekly capacity spent where GPT is strongest, one thinking level above `balanced`: Sol for test-gated and security-related implementation, Cratis CLI diagnosis and reviewing Claude-written work; Astra for hard reasoning and the GPT side of full reviews. Claude keeps orchestration, planning, writing, mechanical edits, cleanup and behaviour-preserving changes, where its scope discipline is the evidence. Switch back to `balanced` when OpenAI usage runs low. Haiku 5.5 gathers bounded repository, operational and web evidence; escalate ambiguous reasoning to Sonnet/Opus.

Delegate by agent type; each type pins its own model and thinking level. Never pass a `model` override to `Agent`.

### Evidence-based defaults (October 2026)
- Effort is a spend dial more than a carefulness dial. On real monorepo changes, Opus 5.5 peaked at medium; higher effort produced larger diffs and more regressions. Use high/xhigh only for named hard reasoning.
- GPT-6.2 Sol high is the default for bounded, test-gated implementation. In earlier VulcanBench runs GPT-6.1 Sol reached the correctness ceiling from high upward at low cost. It has weak scope discipline, so every brief must state scope, files, checks and stop conditions; unrelated failures are reported, not fixed.
- Sonnet 5.5 low/medium had zero regressions across 100 real changes; use `careful-implementer` when preserving existing behaviour, UI or user-facing text matters, or tests are weak.
- Opus 5.5 is the main orchestrator and judgement model; Opus/Fable lead source synthesis evidence, while Astra leads science and harder cross-file review evidence.

### Agent routing
- `careful-implementer`: Claude Sonnet 5.5, medium
- `cleanup-steward`: Claude Sonnet 5.5, medium
- `content-writer`: Claude Opus 5.5, medium
- `cratis-cli`: GPT-6.2 Sol, xhigh
- `doc-writer`: Claude Sonnet 5.5, medium
- `Explore`: Claude Haiku 5.5, low (locating code and answering "where/how is X implemented" with file:line evidence; verify load-bearing claims; not for edits or review)
- `general-purpose`: Claude Sonnet 5.5, medium
- `grunt`: Claude Sonnet 5.5, low
- `implementer`: GPT-6.2 Sol, xhigh
- `opus-implementer`: Claude Opus 5.5, medium
- `ops`: Claude Haiku 5.5, low
- `Plan`: Claude Opus 5.5, high
- `planner`: Claude Opus 5.5, high
- `prose-editor`: Claude Sonnet 5.5, low
- `reviewer`: Claude Opus 5.5, medium
- `scout`: Claude Haiku 5.5, medium
- `second-opinion`: GPT-6.2 Astra, xhigh
- `slice-implementer`: Claude Haiku 5.5, medium (single approved event-model slice or Screenplay MCP edit; validation required)
- `sol-reviewer`: GPT-6.2 Sol, xhigh

### Usage
- Event modeling, event sourcing and Screenplay: in repositories with the Cratis AI corpus installed (`cratis ai`, profile `cratis/screenplay`), follow the corpus skills (start with `cratis-screenplay-event-modeling`) and use its Screenplay Modeler, Reviewer and Renderer agents. Keep the independent review on the other provider (`reviewer`/`second-opinion`/`sol-reviewer`). `cratis prologue start`, Extractor runs, `prologue interpret` with an LLM configured, and `render --force` need explicit approval.

- Main session: Opus 5.5 medium by default (OpenAI-heavy: GPT-6.2 Sol high). Raise to high only for difficult design/debugging, then lower it.
- `implementer` for clear, testable work; `careful-implementer` for behaviour-preserving changes; `opus-implementer` only when the brief names the hard reason (the unresolved design question or hard-bug judgement). Default scoped changes (a named file set and check) to `careful-implementer`. Every brief names the build configuration to verify (e.g. Release, warnings as errors).
- Plan, then implement: only when more than three implementation files, cross-repository dependencies or a named unresolved design/behaviour question warrant it, run `planner` to write `<repo>/.ai-work/<task>/plan.md`; read it, resolve BLOCKING questions, then hand the plan to the cheaper implementer it recommends. Reuse a still-valid plan; never pair `planner` with `Plan`. Stronger user/repository planning requirements take precedence. After accepting the plan, pass a 1–3 sentence approach summary as `issue_work update plan=...` (or on claim). The planner is read-only apart from that one file.
- `cleanup-steward` performs post-work inventory and only explicitly authorised, safety-checked cleanup.
- Cross-provider review: `reviewer` reviews GPT-written work; `sol-reviewer` (xhigh) reviews Claude-written work. Follow "Review" in the global rules: one independent review by the other provider for tier A or a B change touching a trust boundary. Run the two-provider `review` workflow (Opus + GPT-6.2 Astra: high review, xhigh verification, in this profile) only for auth, credentials, secrets or production deployment, and always pass `author`; pass `deep: true` (Astra reviews at xhigh too) for security-sensitive, algorithmic/concurrency or large cross-cutting changes.
- Provider limits: follow "Review" in the global rules — a limit never parks a single review (use the available provider's reviewer type with a different model and record the limit); only the two-provider `review` workflow waits.
- Delivery: in a train-managed repo, hand branch, exact SHA, gate evidence and release-note bullets to the repo's delivery owner; never open an item PR, also after a model fallback, resume or compaction (see 'Default loop' and 'Git, GitHub and shipping').
- OpenAI capacity is plentiful in this profile: use `second-opinion` (Astra xhigh) freely for hard reasoning, contested designs, stuck bugs and as a second review of important Claude-written plans. Route clear, well-tested changes to `implementer` (Sol xhigh); keep `careful-implementer` (Sonnet) for changes where tests are weak or existing behaviour, UI or user-facing text must be preserved — its regression record is the evidence there, not cost.
- Write a short `.ai-work/` handoff at 150k tokens; start a fresh parent session by 220k (hard guardrail 400k; see "Context" in the global rules).
- The main session plans, briefs and decides; it does not do the reading. Delegate bounded evidence gathering to Haiku; escalate ambiguous reasoning to Sonnet/Opus:
  - `ops` — git/gh/CI state, failing-job logs, PR/issue reads, long-log triage, reading and summarising code, drafting PR notes or handoffs. Use it whenever the answer would take more than about three git/gh/cat/grep calls or produce more than ~100 lines of output.
  - `Explore` — locate code and answer where/how it is implemented (ask for file:line and a short answer; spot-check what you rely on); `scout` — multi-source web research.
  - `grunt` stays for mechanical edits.
- Never poll: no repeated sleep/check loops, `.output` tailing, or repeated CI status calls. For waits longer than a minute, use `job_start` (e.g. `gh run watch <run-id> --exit-status`) or `job_watch` (re-runs a check until it passes), then end the turn: the completion message wakes you. Do not call `job_list`/`job_output` to wait. Otherwise use one bounded waiting command.
- Never call `get_subagent_result` with `wait: true`; completion notifications start a new turn.
- In repositories with Cratis AI installed, its rules and skills take precedence for Cratis conventions; prefer these pinned agent types over Cratis corpus agents, which inherit the session model.
- MCP calls that change state require user approval. If a model refuses, report it and suggest another agent type; do not work around refusals.
