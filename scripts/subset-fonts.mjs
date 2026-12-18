import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodeHTML } from "entities";
import { create as readFont } from "fontkit";
import subsetFont from "subset-font";

const source = new URL("../src/assets/fonts/MiSansVF.ttf", import.meta.url);
const chunkSize = 128;
const han = /\p{Script=Han}/u;
const chinese = /[\p{Script=Han}\u3000-\u303f\uff01-\uff60“”‘’—…·￥]/gu;
const hash = (data) =>
	createHash("sha256").update(data).digest("hex").slice(0, 12);

function characters(text) {
	// Client bundles may encode strings as JS escapes, HTML may use entities.
	const decoded = decodeHTML(
		text.replace(
			/\\u(?:\{([\da-f]{1,6})\}|([\da-f]{4}))/gi,
			(raw, wide, short) => {
				const code = Number.parseInt(wide ?? short, 16);
				return code <= 0x10ffff ? String.fromCodePoint(code) : raw;
			},
		),
	);
	return new Set(decoded.match(chinese));
}

function ranges(chars) {
	const result = [];
	let start;
	let end;
	for (const char of chars) {
		const point = char.codePointAt(0);
		if (point !== end + 1) {
			if (start !== undefined) result.push([start, end]);
			start = point;
		}
		end = point;
	}
	result.push([start, end]);
	return result
		.map(([a, b]) =>
			a === b ? `U+${a.toString(16)}` : `U+${a.toString(16)}-${b.toString(16)}`,
		)
		.join(",");
}

export async function buildFontShards(root, base) {
	const pages = [];
	const frequency = new Map();
	const firstSeen = new Map();
	for (const file of await readdir(root, {
		recursive: true,
		withFileTypes: true,
	})) {
		if (!file.isFile() || !/\.(html|css|m?js|json)$/i.test(file.name)) continue;
		const filename = path.join(file.parentPath, file.name);
		const html = file.name.endsWith(".html");
		if (html) pages.push(filename);
		for (const char of characters(await readFile(filename, "utf8"))) {
			if (!firstSeen.has(char))
				firstSeen.set(char, path.relative(root, filename));
			frequency.set(char, (frequency.get(char) ?? 0) + Number(html));
		}
	}
	if (!pages.length)
		throw new Error("No generated HTML pages found for MiSans");
	const bytes = await readFile(source);
	const font = readFont(bytes);
	const groups = [[], [], []];
	for (const [char, hits] of frequency) {
		if (!font.hasGlyphForCodePoint(char.codePointAt(0))) {
			if (han.test(char))
				throw new Error(`MiSans VF 缺少汉字 ${char} (${firstSeen.get(char)})`);
			continue;
		}
		// Shared UI, page-specific text and client-only strings load independently.
		groups[hits > 1 ? 0 : hits === 1 ? 1 : 2].push(char);
	}
	const dir = path.join(root, "fonts");
	await mkdir(dir, { recursive: true });
	const rules = [];
	let total = 0;
	for (const group of groups) {
		group.sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
		for (let i = 0; i < group.length; i += chunkSize) {
			const chars = group.slice(i, i + chunkSize);
			const data = await subsetFont(bytes, chars.join(""), {
				targetFormat: "woff2",
			});
			const shard = readFont(data);
			for (const char of chars) {
				if (!shard.hasGlyphForCodePoint(char.codePointAt(0)))
					throw new Error(`MiSans 分片缺字 ${char} (${firstSeen.get(char)})`);
			}
			const name = `misans-${hash(data)}.woff2`;
			await writeFile(path.join(dir, name), data);
			total += chars.length;
			rules.push(
				`@font-face{font-family:"MiSans VF";font-weight:150 700;font-display:swap;src:url("./${name}") format("woff2");unicode-range:${ranges(chars)}}`,
			);
		}
	}
	const css = rules.join("\n");
	const stylesheet = `misans-${hash(css)}.css`;
	await writeFile(path.join(dir, stylesheet), css);
	const link = `<link rel="stylesheet" href="${base.replace(/\/$/, "")}/fonts/${stylesheet}">`;
	for (const page of pages) {
		const html = await readFile(page, "utf8");
		if (!/<\/head>/i.test(html)) throw new Error(`Missing head in ${page}`);
		await writeFile(
			page,
			html.replace(/<\/head>/i, () => `${link}</head>`),
		);
	}
	return { pages: pages.length, characters: total, shards: rules.length };
}

export function fontSubsetIntegration() {
	let base;
	return {
		name: "mi-sans-subset",
		hooks: {
			"astro:config:done": ({ config }) => {
				base = config.base;
			},
			"astro:build:done": async ({ dir, logger }) => {
				const result = await buildFontShards(fileURLToPath(dir), base);
				logger.info(
					`Verified ${result.characters} characters in ${result.shards} shards across ${result.pages} pages`,
				);
			},
		},
	};
}
