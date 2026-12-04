import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { STORAGE_PREFIX } from '#lib/services/storagePrefix.ts';

const context = readFileSync(new URL('../PROJECT-CONTEXT.md', import.meta.url), 'utf8');

function registry(): Array<{ project: string; prefixes: string[] }> {
	return Array.from(
		context.matchAll(/^\|\s*([^|]+?)\s*\|\s*\x60([^\x60]+)\x60\s*\|\s*\x60([^\x60]+)\x60\s*\|/gm),
		(match) => {
			const [, project, prod, dev] = match;
			if (!project || !prod || !dev) return undefined;
			return { project: project.trim(), prefixes: [prod, dev] };
		}
	).filter((entry): entry is { project: string; prefixes: string[] } => entry !== undefined);
}

describe('storage namespace registry', () => {
	it('documents this app and has no overlapping origin prefixes', () => {
		const entries = registry();
		const prefixes = entries.flatMap((entry) => entry.prefixes);
		expect(entries.map((entry) => entry.project)).toContain('VetCrew');
		expect(prefixes).toContain('vetcrew_');
		expect(prefixes).toContain('vetcrew-dev_');
		expect(prefixes).toContain(STORAGE_PREFIX);
		expect(STORAGE_PREFIX).toMatch(/^vetcrew(-dev)?_$/);

		const overlaps = prefixes.flatMap((prefix, index) =>
			prefixes
				.filter((other, otherIndex) => index !== otherIndex && other.startsWith(prefix))
				.map((other) => `${prefix} → ${other}`)
		);
		expect(overlaps).toEqual([]);
	});

	it('first-frame theme reads only the prefix supplied by the rendered metadata', () => {
		const appHtml = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
		const layout = readFileSync(new URL('./routes/+layout.svelte', import.meta.url), 'utf8');
		expect(appHtml).toContain('meta[name="theme-first-frame"]');
		expect(appHtml).toContain("getAttribute('data-key')");
		expect(appHtml).not.toContain("localStorage.getItem('theme')");
		expect(appHtml).toContain('if (key)');
		expect(layout).toContain('themeFirstFrame(STORAGE_PREFIX)');
		expect(layout).toContain('data-key={firstFrame.key}');
	});

	it('uses the SSR-supplied dev key before paint and does nothing without metadata', () => {
		const appHtml = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
		const script = appHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1];
		expect(script).toBeTruthy();

		const attributes = new Map<string, string>();
		const keys: string[] = [];
		const meta = {
			getAttribute: (name: string) =>
				name === 'data-key' ? 'vetcrew-dev_theme' : name === 'data-scheme' ? 'light' : null
		};
		const document = {
			documentElement: {
				setAttribute: (name: string, value: string) => attributes.set(name, value),
				classList: { toggle: () => undefined }
			},
			querySelector: (selector: string) =>
				selector === 'meta[name="theme-first-frame"]' ? meta : { setAttribute: () => undefined }
		};
		runInNewContext(script!, {
			document,
			localStorage: {
				getItem: (key: string) => {
					keys.push(key);
					return key === 'vetcrew-dev_theme' ? 'dark' : null;
				}
			}
		});
		expect(keys).toEqual(['vetcrew-dev_theme']);
		expect(attributes.get('data-theme')).toBe('dark');

		keys.length = 0;
		runInNewContext(script!, {
			document: { documentElement: {}, querySelector: () => null },
			localStorage: { getItem: (key: string) => keys.push(key) }
		});
		expect(keys).toEqual([]);
	});
});
