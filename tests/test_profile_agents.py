"""Profile agent files must carry the same body as the shared agent (only frontmatter differs)."""
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AGENTS = ROOT / "agent" / "agents"
FRONTMATTER = re.compile(r"\A---\n.*?\n---\n", re.DOTALL)


def body(path):
    return FRONTMATTER.sub("", path.read_text(encoding="utf-8"), count=1)


class ProfileAgentBodies(unittest.TestCase):
    def test_bodies_match_shared_agents(self):
        files = sorted((ROOT / "agent" / "profiles").glob("*/agents/*.md"))
        self.assertTrue(files, "no profile agent files found")
        for path in files:
            profile = path.parent.parent.name
            with self.subTest(profile=profile, file=path.name):
                shared = AGENTS / path.name
                self.assertTrue(shared.exists(), f"{profile}/{path.name}: no shared agent")
                self.assertEqual(body(path), body(shared), f"{profile}/{path.name}: body differs from agent/agents/{path.name}")


class BalancedRouting(unittest.TestCase):
    def test_balanced_and_shared_roles_use_the_same_pins(self):
        balanced = ROOT / "agent/profiles/balanced/agents"
        groups = (
            ("anthropic/claude-haiku-5-5", "low", "Explore ops"),
            ("anthropic/claude-haiku-5-5", "medium", "scout slice-implementer"),
            ("anthropic/claude-sonnet-5-5", "low", "grunt prose-editor"),
            ("anthropic/claude-sonnet-5-5", "medium", "general-purpose careful-implementer doc-writer Plan"),
            ("anthropic/claude-opus-5-5", "high", "planner"),
            ("anthropic/claude-opus-5-5", "medium", "content-writer"),
            ("anthropic/claude-fable-5-2", "medium", "opus-implementer reviewer"),
            ("openai-codex/gpt-6.2-sol", "high", "implementer sol-reviewer"),
            ("openai-codex/gpt-6.2-sol", "medium", "cleanup-steward cratis-cli"),
            ("openai-codex/gpt-6.2-astra", "high", "second-opinion"),
        )
        for folder in (balanced, AGENTS):
            for model, thinking, names in groups:
                for name in names.split():
                    with self.subTest(folder=folder, agent=name):
                        text = (folder / f"{name}.md").read_text(encoding="utf-8")
                        header = FRONTMATTER.match(text)
                        self.assertIsNotNone(header)
                        fields = dict(re.findall(r"^(model|thinking): (.+)$", header[0], re.MULTILINE))
                        self.assertEqual((fields["model"], fields["thinking"]), (model, thinking))


class CodexFallbacks(unittest.TestCase):
    def test_every_routed_codex_model_has_a_claude_equivalent(self):
        agent = ROOT / "agent"
        files = sorted(AGENTS.glob("*.md")) + sorted((agent / "profiles").glob("*/agents/*.md"))
        routed = set()
        for path in files:
            header = FRONTMATTER.match(path.read_text(encoding="utf-8"))
            self.assertIsNotNone(header, path)
            routed.update(re.findall(r"^model:[ \t]*['\"]?(openai-codex/[\w.-]+)", header[0], re.MULTILINE))

        settings = json.loads((agent / "settings.json").read_text(encoding="utf-8"))
        routed.update(settings["enabledModels"])
        routed.update(settings.get("modelThinkingLevels", {}))
        routed.add(f"{settings['defaultProvider']}/{settings['defaultModel']}")

        registry = json.loads((agent / "models.json").read_text(encoding="utf-8"))["providers"]["openai-codex"]
        routed.update(f"openai-codex/{model['id']}" for model in registry.get("models", []))
        routed.update(f"openai-codex/{model}" for model in registry.get("modelOverrides", {}))

        review = json.loads((ROOT / "tools/review-profiles.json").read_text(encoding="utf-8"))
        for routing in [review["defaults"], *review["profiles"].values()]:
            routed.update(routing.get("models", {}).values())

        config = json.loads((agent / "provider-fallback.json").read_text(encoding="utf-8"))
        codex = {model for model in routed if model.startswith("openai-codex/")}
        self.assertTrue(codex, "no routed Codex models found")
        for model in sorted(codex):
            with self.subTest(model=model):
                equivalent = next((b if a == model else a for a, b in config["pairs"] if model in (a, b)), "")
                self.assertTrue(equivalent.startswith("anthropic/"), f"{model} has no Claude equivalent")


class CodeHealthNeverStops(unittest.TestCase):
    """A Code Health miss is reported; it never stops an agent before the gate and commit (#190)."""

    STOP = re.compile(r"\b(and|then|must|should|always)\s+stop\b|[;:]\s*stop\b", re.IGNORECASE)

    def test_no_agent_makes_a_code_health_miss_a_stop(self):
        files = sorted(AGENTS.glob("*.md")) + sorted((ROOT / "agent" / "profiles").glob("*/agents/*.md"))
        self.assertTrue(files, "no agent files found")
        for path in files:
            for number, line in enumerate(body(path).splitlines(), 1):
                if "code health" not in line.lower() and "9.5" not in line:
                    continue
                with self.subTest(file=str(path.relative_to(ROOT)), line=number):
                    self.assertIsNone(self.STOP.search(line), f"Code Health line stops the work: {line}")


class AnthropicOnlyProfiles(unittest.TestCase):
    def test_anthropic_only_profiles_have_no_foreign_models(self):
        profiles = ROOT / "agent" / "profiles"
        checked = 0
        for pj in sorted(profiles.glob("*/profile.json")):
            if json.loads(pj.read_text(encoding="utf-8")).get("uses") != ["anthropic"]:
                continue
            checked += 1
            files = sorted((pj.parent / "agents").glob("*.md")) + [pj.parent / "routing.md"]
            for path in files:
                text = path.read_text(encoding="utf-8")
                if path.suffix == ".md" and path.parent.name == "agents":
                    text = "\n".join(l for l in text.splitlines() if l.startswith("model:"))
                for banned in ("kimi-coding", "openai-codex"):
                    with self.subTest(profile=pj.parent.name, file=path.name, banned=banned):
                        self.assertNotIn(banned, text)
        self.assertGreater(checked, 0, "no anthropic-only profile found")

    def test_every_profile_has_every_base_agent_and_nothing_else(self):
        expected = {p.name for p in AGENTS.glob("*.md")}
        profiles = sorted(p for p in (ROOT / "agent" / "profiles").iterdir() if p.is_dir())
        self.assertTrue(profiles, "no profiles found")
        for profile in profiles:
            with self.subTest(profile=profile.name):
                have = {p.name for p in (profile / "agents").glob("*.md")}
                self.assertEqual(expected - have, set(), f"{profile.name} lacks agents")
                self.assertEqual(have - expected, set(), f"{profile.name} has agents absent from base")


class ProfileSync(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "node is not on PATH; cannot run the sync --check scripts")
    def test_generated_profile_files_are_current(self):
        for script in ("sync-profile-agents.mjs", "sync-review-workflow.mjs"):
            with self.subTest(script=script):
                result = subprocess.run(["node", str(ROOT / "tools" / script), "--check"],
                                        cwd=ROOT, capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


class CrossProviderReviewers(unittest.TestCase):
    def test_reviewer_and_sol_reviewer_pin_different_providers(self):
        def provider(profile, agent):
            text = (profile / "agents" / f"{agent}.md").read_text(encoding="utf-8")
            return re.search(r"^model: *([^/\s]+)/", text, re.MULTILINE).group(1)

        checked = 0
        for pj in sorted((ROOT / "agent" / "profiles").glob("*/profile.json")):
            uses = json.loads(pj.read_text(encoding="utf-8")).get("uses", [])
            if "anthropic" not in uses or "openai-codex" not in uses:
                continue
            checked += 1
            with self.subTest(profile=pj.parent.name):
                self.assertNotEqual(provider(pj.parent, "reviewer"), provider(pj.parent, "sol-reviewer"))
        self.assertGreater(checked, 0, "no two-provider profile found")


class LeanProfile(unittest.TestCase):
    def test_lean_is_complete_opt_in_and_kimi_free(self):
        profiles = ROOT / "agent/profiles"
        balanced = json.loads((profiles / "balanced/profile.json").read_text())
        lean = json.loads((profiles / "lean/profile.json").read_text())
        self.assertLess(lean["rank"], balanced["rank"])
        self.assertEqual(lean["requires"], balanced["requires"])
        self.assertEqual(lean["uses"], ["anthropic", "openai-codex"])
        for area, pattern in (("agents", "*.md"), ("workflows", "*.js")):
            self.assertEqual(
                {p.name for p in (profiles / "lean" / area).glob(pattern)},
                {p.name for p in (profiles / "balanced" / area).glob(pattern)})
        for path in (profiles / "lean").rglob("*"):
            if path.is_file():
                with self.subTest(file=path.name):
                    self.assertNotIn("kimi-coding", path.read_text())
        generated = re.compile(r"^[ \t]*(?://|\*) profile:begin (\w+)\n.*?^[ \t]*(?://|\*) profile:end \1\n", re.DOTALL | re.MULTILINE)
        self.assertEqual(generated.sub("", (profiles / "lean/workflows/review.js").read_text()),
                         generated.sub("", (ROOT / "agent/workflows/review.js").read_text()))

    def test_roles_and_independent_review_are_pinned(self):
        expected = {
            "planner": ("anthropic/claude-sonnet-5-5", "medium"),
            "Plan": ("anthropic/claude-sonnet-5-5", "medium"),
            "general-purpose": ("anthropic/claude-sonnet-5-5", "medium"),
            "ops": ("anthropic/claude-haiku-5-5", "low"),
            "scout": ("anthropic/claude-haiku-5-5", "medium"),
            "Explore": ("anthropic/claude-haiku-5-5", "low"),
            "implementer": ("openai-codex/gpt-6.2-sol", "high"),
            "reviewer": ("anthropic/claude-fable-5-2", "medium"),
        }
        for name, (model, thinking) in expected.items():
            with self.subTest(agent=name):
                text = (ROOT / f"agent/profiles/lean/agents/{name}.md").read_text()
                self.assertIn(f"\nmodel: {model}\n", text)
                self.assertIn(f"\nthinking: {thinking}\n", text)
        for prefix in ("agent/profiles/balanced/agents", "agent/profiles/balanced-openai/agents"):
            for name in ("ops", "scout"):
                text = (ROOT / prefix / f"{name}.md").read_text()
                self.assertIn("\nmodel: anthropic/claude-haiku-5-5\n", text)
                self.assertNotIn("kimi-coding", text)

    def test_context_and_fallback_config(self):
        config = json.loads((ROOT / "agent/context-budget.json").read_text())
        self.assertEqual(config["mode"], "enforce")
        main = config["main"]
        self.assertLess(main["soft"], main["handoff"])
        self.assertLess(main["handoff"], main["hard"])
        fallback = json.loads((ROOT / "agent/provider-fallback.json").read_text())
        pairs = fallback["pairs"]
        self.assertTrue(pairs)
        for source, target in pairs:
            self.assertNotIn("kimi", source)
            self.assertNotIn("kimi", target)
            self.assertTrue(source.startswith("anthropic/") and target.startswith("openai-codex/"), (source, target))

        chains = fallback["chains"]
        for targets in chains.values():
            self.assertFalse(any(target.startswith("kimi-coding/") for target in targets), targets)
        ordered_targets = ["anthropic/claude-sonnet-5-5", "openai-codex/gpt-6.2-sol"]
        for model in ("kimi-coding/k3-256k", "kimi-coding/kimi-for-coding"):
            self.assertEqual(chains.get(model), ordered_targets, model)
        kimi_models = set()
        for path in sorted((ROOT / "agent/profiles").glob("*/agents/*.md")):
            header = FRONTMATTER.match(path.read_text(encoding="utf-8"))
            self.assertIsNotNone(header, path)
            kimi_models.update(re.findall(r"^model:[ \t]*['\"]?(kimi-coding/[\w.-]+)", header[0], re.MULTILINE))
        for model in sorted(kimi_models):
            targets = chains.get(model)
            self.assertTrue(targets, model)
            self.assertTrue(all(target.startswith(("anthropic/", "openai-codex/")) for target in targets), (model, targets))
        self.assertIn("kimi-coding", fallback["limitPatterns"])


if __name__ == "__main__":
    unittest.main()
