import assert from "node:assert/strict";
import { test } from "node:test";
import { PUBLICATION_REASON, publicationGuard, publicationInput } from "./publish-guard.ts";
import publishGuard from "../extensions/publish-guard.ts";
import { setGuards } from "./guards.ts";

test("issue/comment edit commands are blocked with append-only guidance", () => {
	for (const command of [
		"gh issue edit 3 --body replacement", "gh issue edit 3 --body-file input.md", "gh issue edit 3 --title replacement",
		"gh issue comment 3 --edit-last --body replacement", "gh issue comment 3 --edit-last --editor",
		"gh api repos/o/r/issues/comments/3 -XPATCH -f body=replacement",
		"gh api --method PATCH repos/o/r/issues/3 --input input.json",
	]) assert.equal(publicationGuard(command), "gh-publication");
	assert.match(PUBLICATION_REASON, /append-only.*issue bodies\/titles.*existing comments/);
	assert.equal(publicationGuard("gh issue edit 3 --add-assignee @me"), undefined);
});
const writes = [
	"gh issue create", "gh pr comment 1 --body x", "gh issue reopen 1 --comment x", "gh pr reopen 1 -cmessage",
	"gh issue edit 1 -tTitle", "gh pr review 1 -abtext", "gh pr merge 1 --subject=Title", "gh issue close 1 -Ffile",
	"gh release create v1", "gh release edit v1", "gh gist create file", "gh gist edit abc", "gh alias import file", "gh alias set foo '!script'",
	"gh --repo o/r issue create", "gh -Ro/r pr create", "gh --hostname github.com api repos/o/r -XPOST",
	"gh api repos/o/r -XPOST", "gh api repos/o/r --method=patch", "gh api repos/o/r -fX=x", "gh api repos/o/r -Fkey=@file", "gh api repos/o/r --input file",
	"gh api graphql -XGET", "gh api /graphql", "gh --unknown issue create",
	"gh api graphql -f 'query=mutation { addComment(input: {}) { clientMutationId } }'",
	"gh api graphql -F 'query=@query.graphql'", 'gh api graphql -f "query=query $GRAPHQL_SELECTION"',
	"gh api graphql -f 'query=query { viewer { login } }'", "gh api /graphql --raw-field='query={ viewer { login } }'",
	"gh api graphql -F 'query=query($owner: String!) { repositoryOwner(login: $owner) { id } }' -f owner=o",
	"gh api repos/o/r/pulls/1/merge --method PUT -f merge_method=squash",
	"gh api repos/o/r/issues/1/labels -XPOST -f 'labels[]=bug'",
	"gh api repos/o/r/issues/1/assignees -XDELETE -f 'assignees[]=dev'",
	...["-fbody=x", "-F=body=x", "-f body=x", "--field=body=x", "--raw-field body=x", "--input=file", "'-''f'body=x"].flatMap(field =>
		["-q=", "--jq=", "-q.name"].map(jq => `gh api repos/x/y/issues/1/comments ${jq} ${field}`)),
	...["-btext", "--body=text", "--body-file=file", "--comment x", "--title title", "-mtext", "--message=text", "--notes=text"].map(option =>
		`gh api repos/o/r/pulls/1/merge -XPUT ${option}`),
	"gh api repos/o/r/pulls/1/merge -XPUT -f commit_message=replacement",
	"gh api repos/o/r/issues/1/labels -XPOST -f 'labels[]=bug' -f title=replacement",
	"gh api repos/o/r/issues/1/assignees -XPOST --input file", "gh pr merge 1 --body-file file",
	"gh release edit v1 --notes-file file", "gh gist edit gist-id file",
	"/usr/bin/gh issue comment 1", "command -- gh issue create", "exec -a gh /usr/bin/gh pr create", "nohup gh pr create", "rtk proxy gh issue create",
	"A='gh prose' gh issue create", "env -u HOME gh issue create", "env -uHOME gh issue create", "env --unset=HOME gh issue create",
	"env -C /tmp gh issue create", "env --chdir=/tmp gh issue create", "env -i X=y -- /usr/bin/gh issue create", "env -- command gh issue create",
	"if true; then gh issue comment 39 --repo o/r --body /Users/alice/private; fi", "if gh issue create; then :; fi", "if false; then :; elif true; then gh pr create; fi",
	"if false; then :; else gh pr create; fi", "while true; do gh issue comment 39 --repo o/r --body x; done", "until false; do gh issue create; break; done",
	"for n in 1 2; do gh issue create; done", "if ! gh issue create; then :; fi", "! gh issue create", "{ gh issue create; }", "time gh issue create", "if true; then A=1 env gh issue create; fi",
	"gh is\\\nsue create", "echo safe; gh issue create", "pi-publish --help; gh issue create", "echo $(gh issue create)",
];
for (const [index, command] of writes.entries()) test(`literal gh publication fixture ${index}`, () => assert.equal(publicationGuard(command), "gh-publication"));

test("commands allowed by main still pass even when option words resemble payload flags", () => {
	for (const command of [
		"gh run list -b main", "gh pr list && git commit -m wip", "gh pr view 1; git log -m",
		"gh issue list | sort -t, -k1", "gh pr list --json title -t '{{.title}}'",
		"gh api repos/o/r/pulls -t '{{.title}}'", "gh workflow run ci -f x=1",
		"gh pr checkout 1 -b feat", "gh issue develop 1 -b main", "gh pr revert 1 -t title -b body", "gh pr revert 1 -b x -t y",
		"gh api repos/o/r -XGET -fX=x", "gh api repos/o/r --method=get --input file",
	]) assert.equal(publicationGuard(command), undefined, command);
});

const safe = [
	"gh issue view 1", "gh issue close 1", "gh pr merge 1", "gh pr reopen 1", "gh issue edit 1 --add-label triaged", "gh api repos/o/r",
	"gh --help", "env --help", "command -v gh",
	"gh issue list", "gh status", "gh pr status", "gh pr checks 1", "gh pr diff 1", "gh issue view 1 --jq .title",
	"gh run view 1", "gh run watch 1", "gh run list", "gh api repos/o/r -X GET", "gh api repos/o/r --method=get -q .name",
	"gh api repos/o/r -q= -X GET", "gh api repos/o/r -q=", "gh api repos/o/r --jq=",
	"gh issue edit 1 --remove-label bug --add-assignee @me", "gh pr edit 1 --add-reviewer dev --remove-reviewer bot",
	"gh pr update-branch 1", "gh pr merge 1 --squash --delete-branch", "gh pr review 1 --approve",
	"gh api repos/o/r/pulls/1/merge -XPUT", "gh api repos/o/r/issues/1/labels/bug -XDELETE",
	"gh api repos/o/r/pulls/1/merge -XPUT -t '{{.merged}}' && git commit -m wip",
	"gh api repos/o/r/pulls/1/merge -XPUT -t='{{.merged}}' | sort -t, -k1",
	"gh api repos/o/r/issues/1/labels -XDELETE",
	"git commit -m 'Document node spawning gh issue comment'", "rg 'gh issue create' .", "env NOTE='gh issue comment' git status",
	"if true; then echo 'gh issue create'; fi", "for word in gh issue create; do echo $word; done", "while read x; do printf '%s' $x; done", "if gh issue view 1; then :; fi",
	"curl -sXGET https://api.github.com/repos/o/r", "curl -sH 'X-A: -d' https://api.github.com/repos/o/r", "curl -sd x https://example.invalid/api", "wget -qO out https://api.github.com/repos/o/r",
	"cat > payload <<'EOF'\ngh issue create\nEOF", "printf '%s' 'curl -XPOST https://api.github.com'", "echo 'env -S gh issue create'",
	"node -e 'spawn(\"gh\", [\"issue\", \"create\"])'", "bash -c 'gh issue create'", "eval 'gh issue create'", "xargs gh issue create", "./publish-script",
	"printf '%s' `gh issue create`", "pi-publish check --file file", "pi-publish issue-comment --repo o/r --number 1 --body-file file",
	"curl -d https://api.github.com https://example.invalid", "curl -XGET https://api.github.com/repos/o/r", "wget --method=HEAD https://api.github.com/repos/o/r",
	"curl -d x https://api.github.com.evil.invalid", "curl -d x https://example.invalid/api.github.com", "curl -d x https://api.github.com@evil.invalid",
];
for (const [index, command] of safe.entries()) test(`data/read/explicit non-goal fixture ${index}`, () => assert.equal(publicationGuard(command), undefined));
const http = [
	"curl -sX POST -sd '{}' https://api.github.com/repos/o/r", "curl -sXPOST https://api.github.com/repos/o/r", "curl -sd'{}' https://api.github.com/repos/o/r",
	"curl -sSd x https://api.github.com/repos/o/r", "curl -sFfile=@path https://uploads.github.com/x", "curl -sT file https://uploads.github.com/x", "curl -sH 'A: b' -d x https://api.github.com/x",
	"curl -XPOST https://api.github.com/repos/o/r", "curl --request=PATCH https://api.github.com/repos/o/r", "curl -ddata https://api.github.com:443/repos/o/r",
	"curl --json '{}' --url=https://api.github.com/repos/o/r", "curl -Ffile=@path https://uploads.github.com/repos/o/r/releases/1/assets",
	"curl -Tfile https://uploads.github.com/path", "curl --data-binary=@file https://api.github.com/path", "curl -X$METHOD https://api.github.com/path",
	"wget --post-data=x https://api.github.com/path", "wget --post-file file https://api.github.com/path", "wget --body-data=x https://api.github.com/path",
	"wget --body-file=file --method=PATCH https://api.github.com/path", "wget --method POST https://api.github.com/path",
];
for (const [index, command] of http.entries()) test(`literal direct HTTP publication fixture ${index}`, () => assert.equal(publicationGuard(command), "http-publication"));
for (const command of ["env -S 'gh issue create'", "env --split-string='git status'", "env --unknown git status", "env -u"]) test("unsupported env execution is fixed and conservative", () => assert.equal(publicationGuard(command), "unsupported-env"));

test("time -p resolves through nested control prefixes without treating quoted prose as execution", () => {
	for (const command of [
		"time -p gh issue create",
		"if true; then time -p gh issue create; fi",
		"if true; then if true; then time -p gh issue create; fi; fi",
		"while true; do ! time -p env gh issue create; done",
		"if true; then time -p command gh issue create; fi",
	]) assert.equal(publicationGuard(command), "gh-publication", command);
	for (const command of [
		"git commit -m 'if true; then time -p gh issue create; fi'",
		"if true; then printf '%s' 'time -p gh issue create'; fi",
		"if true; then time -p gh issue view 39; fi",
	]) assert.equal(publicationGuard(command), undefined, command);
});

test("heredoc terminators are exact: premature terminator false positives and swallowed trailing publications", () => {
	const publication = "gh issue comment 39 --repo o/r --body /Users/alice/private";
	assert.equal(publicationGuard(`cat <<'EOF'\n  EOF\ncat <<'INNER'\nEOF\n${publication}`), "gh-publication");
	assert.equal(publicationGuard(`cat <<'EOF'\n  EOF\n${publication}\nEOF`), undefined);
	assert.equal(publicationGuard(`cat <<EOF\nEOF \n${publication}\nEOF`), undefined);
	assert.equal(publicationGuard(`cat <<-EOF\n\tbody\n\tEOF\n${publication}`), "gh-publication");
	assert.equal(publicationGuard(`cat <<EOF\n\tEOF\n${publication}\nEOF`), undefined);
	assert.equal(publicationGuard(`cat <<'EOF'\nbody\nEOF\n${publication}`), "gh-publication");
});

test("job and nested tool shapes inspect only explicit command/check fields", () => {
	assert.equal(publicationInput("job_watch", { check: "gh issue create" }), "gh-publication");
	assert.equal(publicationInput("job_start", { command: "gh issue create" }), "gh-publication");
	assert.equal(publicationInput("multi_tool_use.parallel", { tool_uses: [{ recipient_name: "functions.bash", parameters: { command: "gh issue create" } }] }), "gh-publication");
	assert.equal(publicationInput("write", { content: "gh issue create" }), undefined);
	assert.equal(publicationInput("publish", { body: "gh issue create" }), undefined);
});

test("extension respects the explicit publish switch and never includes command text in refusal", async () => {
	let handler: any;
	publishGuard({ on: (_name: string, callback: unknown) => { handler = callback; } } as any);
	setGuards("publish", false);
	try {
		const event = { toolName: "bash", input: { command: "gh issue comment 1 --body private-value" } };
		assert.deepEqual(await handler(event), { block: true, reason: PUBLICATION_REASON });
		setGuards("publish", true);
		assert.equal(await handler(event), undefined);
	} finally { setGuards("publish", false); }
});

test("refusal hint names the GHE host path truthfully and keeps the user-only switch", () => {
	assert.match(PUBLICATION_REASON, /^publish guard: use the publish tool for GitHub text/);
	assert.match(PUBLICATION_REASON, /GitHub Enterprise: set its host field/);
	assert.match(PUBLICATION_REASON, /gh auth login --hostname/);
	assert.match(PUBLICATION_REASON, /Only the user may disable this guard with \/guards off publish\.$/);
});
test("raw GHE gh writes stay refused, including a GH_HOST prefix", () => {
	for (const command of ["gh issue comment 1 -R ghe.example.com/o/r --body x", "gh --repo ghe.example.com/o/r pr create", "gh api repos/o/r -XPOST --hostname ghe.example.com",
		"GH_HOST=ghe.example.com gh issue comment 1 --body x", "env GH_HOST=ghe.example.com gh issue comment 1 --body x"])
		assert.equal(publicationGuard(command), "gh-publication", command);
	assert.equal(publicationGuard("pi-publish issue-comment --repo o/r --host ghe.example.com --number 1 --body-file file"), undefined);
});
