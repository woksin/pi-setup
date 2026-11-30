import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO } from "./helpers/home.ts";

const canonical = "- **Checks:** run the brief's check through `~/.pi/agent/bin/pi-phase run`, alone in its tool turn. Use the narrowest check that proves the change (affected project/specs); CI runs the full suite. Tier A: build + specs of the affected projects. Tier B: the named smoke check. Tier C: none. Run a passing check once per code state. Exit codes are the evidence, never filtered output. Diagnose before rerunning; stop after repeated failure without new evidence.";
const implementers = new Set(["implementer.md", "careful-implementer.md", "opus-implementer.md", "general-purpose.md"]);
const forbidden = /--priority|--queue-timeout|grant-priority|pi-phase run --kind/;

function agentDirectories(): string[] {
  const profiles = join(REPO, "agent/profiles");
  return [join(REPO, "agent/agents"), ...readdirSync(profiles, { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => join(profiles, entry.name, "agents"))];
}

test("agent execution policy has one canonical rule and no duplicated scheduler flags", () => {
  let checked = 0;
  for (const dir of agentDirectories()) {
    for (const name of readdirSync(dir).filter((name) => name.endsWith(".md"))) {
      const path = join(dir, name);
      const text = readFileSync(path, "utf8");
      assert.doesNotMatch(text, forbidden, path);
      assert.doesNotMatch(text, /never ask for.*priority|priority.*needs the user's approval/i, path);
      if (implementers.has(name)) {
        assert.equal(text.split(canonical).length - 1, 1, path);
        assert.equal(text.match(/pi-phase run/g)?.length, 1, path);
        checked++;
      }
    }
  }
  assert.equal(checked, 36);
  const shared = readFileSync(join(REPO, "agent/AGENTS.subagent.md"), "utf8");
  assert.doesNotMatch(shared, forbidden);
  assert.equal(shared.split(canonical).length - 1, 1);
});
