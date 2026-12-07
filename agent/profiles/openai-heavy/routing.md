## Model routing

Active profile: **openai-heavy** (`~/.pi/agent/bin/pi-profile`). Burn ChatGPT Pro/Codex capacity first. Main sessions should usually be GPT-6.2 Sol high (`/model`), escalating to bounded Astra agents for hard work. Opus remains for cross-provider review.

Delegate by agent type; each type pins its own model and thinking level. Never pass a `model` override to `Agent`.

### Evidence-based defaults (October 2026)
- Effort is a spend dial more than a carefulness dial. On real monorepo changes, Opus 5.5 peaked at medium; higher effort produced larger diffs and more regressions. Use high/xhigh only for named hard reasoning.
- GPT-6.2 Sol high is the default for bounded, test-gated implementation. In earlier VulcanBench runs GPT-6.1 Sol reached the correctness ceiling from high upward at low cost. It has weak scope discipline, so every brief must state scope, files, checks and stop conditions; unrelated failures are reported, not fixed.
- Sonnet 5.5 low/medium had zero regressions across 100 real changes; use `careful-implementer` when preserving existing behaviour, UI or user-facing text matters, or tests are weak.
- Opus 5.5 is the main orchestrator and judgement model; Opus/Fable lead source synthesis evidence, while Astra leads science and harder cross-file review evidence.
- Kimi K3 vendor results are strong, but independent evidence is mixed and local Pi behaviour is unverified; use it as capacity, not final authority.
- GPT-6.1 Terra (released 2026-10-26) runs the bounded, high-volume roles (Explore, grunt, prose-editor, scout). On Artificial Analysis it scores 4–6 points below Sol (Coding Agent Index 48 vs 54) at about 44% lower cost per task. It cuts its hallucination rate from 88% to 38%, and the ChatGPT/Codex allowance covers substantially more Terra work than Sol work. OpenAI keeps Sol and Astra for the hardest coding, so implementers, reviewers and planners stay on Sol, Astra and Opus.

### Agent routing
- `careful-implementer`: GPT-6.2 Astra, medium
- `cleanup-steward`: GPT-6.2 Sol, medium
- `content-writer`: GPT-6.2 Astra, high
- `cratis-cli`: GPT-6.2 Sol, high
- `doc-writer`: GPT-6.2 Astra, medium
- `Explore`: GPT-6.1 Terra, low
- `general-purpose`: GPT-6.2 Sol, high
- `grunt`: GPT-6.1 Terra, low
- `implementer`: GPT-6.2 Sol, high
- `ops`: GPT-6.1 Terra, low
- `opus-implementer`: GPT-6.2 Astra, high
- `Plan`: GPT-6.2 Astra, high
- `planner`: GPT-6.2 Astra, high
- `prose-editor`: GPT-6.1 Terra, medium
- `reviewer`: Claude Opus 5.5, medium
- `scout`: GPT-6.1 Terra, medium
- `second-opinion`: GPT-6.2 Astra, xhigh
- `slice-implementer`: GPT-6.1 Terra, medium (single approved event-model slice or Screenplay MCP edit; validation required)
- `sol-reviewer`: GPT-6.2 Sol, high

### Usage
- Event modeling, event sourcing and Screenplay: in repositories with the Cratis AI corpus installed (`cratis ai`, profile `cratis/screenplay`), follow the corpus skills (start with `cratis-screenplay-event-modeling`) and use its Screenplay Modeler, Reviewer and Renderer agents. Keep the independent review on the other provider (`reviewer`/`second-opinion`/`sol-reviewer`). `cratis prologue start`, Extractor runs, `prologue interpret` with an LLM configured, and `render --force` need explicit approval.

- Main session: Opus 5.5 medium by default (OpenAI-heavy: GPT-6.2 Sol high). Raise to high only for difficult design/debugging, then lower it.
- `implementer` for clear, testable work; `careful-implementer` for behaviour-preserving changes; `opus-implementer` only when the brief names the hard reason (the unresolved design question or hard-bug judgement). Default scoped changes (a named file set and check) to `careful-implementer`. Every brief names the build configuration to verify (e.g. Release, warnings as errors).
- Plan, then implement: only when more than three implementation files, cross-repository dependencies or a named unresolved design/behaviour question warrant it, run `planner` to write `<repo>/.ai-work/<task>/plan.md`; read it, resolve BLOCKING questions, then hand the plan to the cheaper implementer it recommends. Reuse a still-valid plan; never pair `planner` with `Plan`. Stronger user/repository planning requirements take precedence. After accepting the plan, pass a 1–3 sentence approach summary as `issue_work update plan=...` (or on claim). The planner is read-only apart from that one file.
- `cleanup-steward` performs post-work inventory and only explicitly authorised, safety-checked cleanup.
- Cross-provider review: `reviewer` reviews GPT-written work; `sol-reviewer` or `second-opinion` reviews Claude-written work. Follow "Review" in the global rules: one independent review by the other provider for tier A or a B change touching a trust boundary. Run the two-provider `review` workflow only for auth, credentials, secrets or production deployment.
- Provider limits: follow "Review" in the global rules — a limit never parks a single review (use the available provider's reviewer type with a different model and record the limit); only the two-provider `review` workflow waits.
- Delivery: in a train-managed repo, hand branch, exact SHA, gate evidence and release-note bullets to the repo's delivery owner; never open an item PR, also after a model fallback, resume or compaction (see 'Default loop' and 'Git, GitHub and shipping').
- Start a fresh parent session from a short `.ai-work/` handoff around ~600k tokens (hard ceiling 800k; see "Context" in the global rules).
- Delegate searches needing more than about three grep/find/read calls to `Explore` (it can also answer "where/how is X implemented": ask for file:line and a short answer, spot-check what you rely on), extraction from long logs to `grunt`, and multi-source web research to `scout`.
- Never poll: no repeated sleep/check loops, `.output` tailing, or repeated CI status calls. For waits longer than a minute, use `job_start` (e.g. `gh run watch <run-id> --exit-status`) or `job_watch` (re-runs a check until it passes), then end the turn: the completion message wakes you. Do not call `job_list`/`job_output` to wait. Otherwise use one bounded waiting command.
- Never call `get_subagent_result` with `wait: true`; completion notifications start a new turn.
- In repositories with Cratis AI installed, its rules and skills take precedence for Cratis conventions; prefer these pinned agent types over Cratis corpus agents, which inherit the session model.
- MCP calls that change state require user approval. If a model refuses, report it and suggest another agent type; do not work around refusals.
