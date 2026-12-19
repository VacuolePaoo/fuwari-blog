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
	const pageOwner = new Map();
	const home = new Set();
	const ui = new Set();
	const components = new Set();
	const scripts = new Map();
	for (const file of await readdir(root, {
		recursive: true,
		withFileTypes: true,
	})) {
		if (!file.isFile() || !/\.(html|css|m?js|json)$/i.test(file.name)) continue;
		const filename = path.join(file.parentPath, file.name);
		const relative = path.relative(root, filename).split(path.sep).join("/");
		const html = file.name.endsWith(".html");
		const content = await readFile(filename, "utf8");
		const chars = characters(content);
		if (html) {
			pages.push(filename);
			// client:only 组件的界面文案只出现在对应的客户端入口中，
			// 任意页面（如归档页的 ArchivePanel）用到的组件都算公共 UI。
			for (const [, src] of content.matchAll(/\bcomponent-url="([^"]+)"/g)) {
				components.add(path.basename(src));
			}
		}
		if (/\.m?js$/i.test(file.name)) scripts.set(file.name, chars);
		if (filename === path.join(root, "index.html")) {
			// 排除结构化数据和内嵌脚本，完整内容仍由下面的全站扫描覆盖。
			const visible = content
				.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
				.replace(/<[^>]*>/g, "");
			for (const char of characters(visible)) home.add(char);
		}
		for (const char of chars) {
			if (html) pageOwner.set(char, relative);
			if (!firstSeen.has(char)) firstSeen.set(char, relative);
			frequency.set(char, (frequency.get(char) ?? 0) + Number(html));
		}
	}
	if (!pages.length)
		throw new Error("No generated HTML pages found for MiSans");
	for (const component of components) {
		for (const char of scripts.get(component) ?? []) ui.add(char);
	}
	const bytes = await readFile(source);
	const font = readFont(bytes);
	const groups = new Map();
	for (const [char, hits] of frequency) {
		if (!font.hasGlyphForCodePoint(char.codePointAt(0))) {
			if (han.test(char))
				throw new Error(`MiSans VF 缺少汉字 ${char} (${firstSeen.get(char)})`);
			continue;
		}
		// 首页只需公共 UI 和首页字库。单篇独有字按页面隔离，避免无关文章的分片跟着变化。
		let key;
		if (ui.has(char) || (home.has(char) && hits === pages.length)) key = "ui";
		else if (home.has(char)) key = "home";
		else if (hits > 1) key = "shared";
		else if (hits === 1) key = pageOwner.get(char);
		else key = "client";
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key).push(char);
	}
	const dir = path.join(root, "fonts");
	await mkdir(dir, { recursive: true });
	const rules = [];
	let total = 0;
	for (const [, group] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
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
