import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { ExtensionAPI, ExtensionFactory, ExtensionHandler, SessionStartEvent, SessionShutdownEvent } from "@earendil-works/pi-coding-agent";

export type LoadBrowserUse = () => Promise<ExtensionFactory>;

/** Only take over when Pi's native browser extension is filtered out and its skills remain enabled. */
export function filteredBrowserUse(agentDir: string): LoadBrowserUse | undefined {
	try {
		const { packages } = JSON.parse(readFileSync(join(agentDir, "settings.json"), "utf8"));
		if (!Array.isArray(packages)) return;
		const pkg = packages.find((value) => value?.source === "npm:pi-browser-use");
		if (!pkg || pkg.autoload === false) return;
		if (!Array.isArray(pkg.extensions) || pkg.extensions.length !== 0) return;
		return async () => {
			const require = createRequire(join(agentDir, "npm", "package.json"));
			return (await import(pathToFileURL(require.resolve("pi-browser-use")).href)).default;
		};
	} catch { /* no managed browser package */ }
}

function lifecycleProxy(
	pi: ExtensionAPI, starts: Set<ExtensionHandler<SessionStartEvent>>, shutdowns: Set<ExtensionHandler<SessionShutdownEvent>>,
): ExtensionAPI {
	const on = new Proxy(pi.on, {
		apply(target, _thisArg, [event, handler]) {
			const hooks = event === "session_start" ? starts : event === "session_shutdown" ? shutdowns : undefined;
			if (!hooks) return Reflect.apply(target, pi, [event, handler]);
			hooks.add(handler);
			return () => { hooks.delete(handler); };
		},
	});
	return new Proxy(pi, {
		get(target, property, receiver) {
			return property === "on" ? on : Reflect.get(target, property, receiver);
		},
	});
}

/** Replay only the deferred lifecycle hooks; leave tool registration and other events with Pi. */
export function deferBrowserUse(pi: ExtensionAPI, load: LoadBrowserUse) {
	const starts = new Set<ExtensionHandler<SessionStartEvent>>();
	const shutdowns = new Set<ExtensionHandler<SessionShutdownEvent>>();
	let loaded: Promise<void> | undefined;
	let starting: Promise<void> | undefined;

	const proxy = lifecycleProxy(pi, starts, shutdowns);

	const start: ExtensionHandler<SessionStartEvent> = (event, ctx) => starting ??= (async () => {
		await (loaded ??= load().then((factory) => factory(proxy)));
		for (const handler of starts) await handler(event, ctx);
	})();
	pi.on("session_shutdown", async (event, ctx) => {
		if (!starting) return;
		try {
			await starting.catch(() => {}); // a failed startup may still have acquired resources
			for (const handler of shutdowns) await handler(event, ctx);
		} finally {
			starting = undefined;
		}
	});
	return start;
}
