import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { create } from "fontkit";
import { buildFontShards } from "./subset-fonts.mjs";

test("MiSans covers nested pages, entities and client strings without overlapping ranges", async (t) => {
	const dir = await mkdtemp(path.join(tmpdir(), "misans-test-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	await mkdir(path.join(dir, "posts", "nested"), { recursive: true });
	const text = Array.from({ length: 260 }, (_, i) =>
		String.fromCodePoint(0x4e00 + i),
	).join("");
	const pages = ["index.html", "posts/nested/index.html"];
	await writeFile(path.join(dir, pages[0]), "<head></head>首页");
	await writeFile(
		path.join(dir, pages[1]),
		`<head></head>首页${text}&#x84dd;莓派`,
	);
	await writeFile(path.join(dir, "client.js"), String.raw`"\u641c索"`);
	const expected = new Set(`首页${text}蓝莓派搜索`);
	const result = await buildFontShards(dir, "/blog/");
	assert.deepEqual(result, { pages: 2, characters: expected.size, shards: 5 });
	const seen = new Set();
	for (const page of pages) {
		const html = await readFile(path.join(dir, page), "utf8");
		const href = html.match(/href="\/blog\/(fonts\/misans-[\da-f]+\.css)"/);
		assert.ok(href);
		if (page !== pages[0]) continue;
		const css = await readFile(path.join(dir, href[1]), "utf8");
		for (const [, file, ranges] of css.matchAll(
			/url\("\.\/(.+?)"\).*?unicode-range:([^}]+)/g,
		)) {
			const font = create(await readFile(path.join(dir, "fonts", file)));
			for (const range of ranges.split(",")) {
				const [first, last = first] = range
					.slice(2)
					.split("-")
					.map((x) => Number.parseInt(x, 16));
				for (let cp = first; cp <= last; cp++) {
					const char = String.fromCodePoint(cp);
					assert.ok(!seen.has(char) && font.hasGlyphForCodePoint(cp), char);
					seen.add(char);
				}
			}
		}
	}
	assert.deepEqual(seen, expected);
});

test("New article glyphs invalidate the manifest but reuse unchanged UI shards", async (t) => {
	const dir = await mkdtemp(path.join(tmpdir(), "misans-update-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const build = async (body, label = "跟随系统") => {
		await writeFile(
			path.join(dir, "index.html"),
			'<head></head><astro-island component-url="/theme.js"></astro-island>首页',
		);
		await writeFile(path.join(dir, "theme.js"), JSON.stringify(label));
		await writeFile(path.join(dir, "article.html"), "<head></head>页" + body);
		await buildFontShards(dir, "/");
		const html = await readFile(path.join(dir, "index.html"), "utf8");
		const manifest = html.match(/fonts\/misans-[\da-f]+\.css/)[0];
		const article = await readFile(path.join(dir, "article.html"), "utf8");
		assert.ok(article.includes(manifest));
		const css = await readFile(path.join(dir, manifest), "utf8");
		const files = new Map();
		for (const [, name] of css.matchAll(/url\("\.\/(.+?)"\)/g)) {
			const font = create(await readFile(path.join(dir, "fonts", name)));
			for (const cp of font.characterSet)
				files.set(String.fromCodePoint(cp), name);
		}
		for (const ch of "首页" + label + body) assert.ok(files.has(ch), ch);
		return { manifest, files };
	};
	const before = await build("博客");
	const after = await build("博客新增汉字");
	assert.notEqual(before.manifest, after.manifest);
	assert.equal(before.files.get("跟"), after.files.get("跟"));
	assert.equal(after.files.get("跟"), after.files.get("统"));
	assert.notEqual(before.files.get("博"), after.files.get("博"));
	const renamed = await build("博客新增汉字", "跟随系统偏好");
	assert.notEqual(renamed.manifest, after.manifest);
	assert.equal(renamed.files.get("偏"), renamed.files.get("跟"));
	assert.equal(renamed.files.get("博"), after.files.get("博"));
});

test("Client-only components on any page are grouped as UI", async (t) => {
	const dir = await mkdtemp(path.join(tmpdir(), "misans-archive-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	await writeFile(
		path.join(dir, "index.html"),
		'<head></head><astro-island component-url="/theme.js"></astro-island>首页',
	);
	await writeFile(path.join(dir, "theme.js"), JSON.stringify("跟随系统"));
	await writeFile(
		path.join(dir, "archive.html"),
		'<head></head><astro-island component-url="/archive-panel.js"></astro-island>归档页',
	);
	await writeFile(path.join(dir, "archive-panel.js"), JSON.stringify("归档面板"));
	await writeFile(path.join(dir, "chunk.js"), JSON.stringify("控制台"));
	await buildFontShards(dir, "/");
	const html = await readFile(path.join(dir, "index.html"), "utf8");
	const manifest = html.match(/fonts\/misans-[\da-f]+\.css/)[0];
	const css = await readFile(path.join(dir, manifest), "utf8");
	const files = new Map();
	for (const [, name] of css.matchAll(/url\("\.\/(.+?)"\)/g)) {
		const font = create(await readFile(path.join(dir, "fonts", name)));
		for (const cp of font.characterSet)
			files.set(String.fromCodePoint(cp), name);
	}
	assert.equal(files.get("归"), files.get("跟"));
	assert.notEqual(files.get("归"), files.get("控"));
});
