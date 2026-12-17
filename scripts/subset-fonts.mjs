import crypto from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceFont = path.join(root, "src/assets/fonts/MiSansVF.ttf");
const generatedDir = path.join(root, "public/fonts");
const subsetFile = path.join(generatedDir, "MiSansVF-subset.woff2");
const stampFile = path.join(root, ".astro/font-subset.json");
const subsetOptions = {
	targetFormat: "woff2",
	keepFeatures: ["kern", "liga", "locl", "ccmp", "mark", "mkmk"],
};
const scanRoot = path.join(root, "src");
const fontDir = path.join(root, "src/assets/fonts");
const extensions = new Set([
	".astro",
	".ts",
	".tsx",
	".js",
	".mjs",
	".jsx",
	".md",
	".mdx",
	".svelte",
	".css",
	".json",
	".yml",
	".yaml",
	".txt",
]);

async function collectFiles(dir) {
	const entries = await fs.readdir(dir, { withFileTypes: true });
	const files = [];
	for (const entry of entries) {
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (path.resolve(fullPath) === fontDir) continue;
			files.push(...(await collectFiles(fullPath)));
		} else if (extensions.has(path.extname(entry.name))) {
			files.push(fullPath);
		}
	}
	return files;
}

export async function collectCharacters() {
	const chars = new Set();
	for (let code = 0x20; code <= 0x7e; code++) {
		chars.add(String.fromCodePoint(code));
	}
	for (const char of "，。！？：；、“”‘’（）《》【】〔〕—…·「」『』〈〉￥％℃×÷≤≥→←↑↓•\u00a0") {
		chars.add(char);
	}
	const files = await collectFiles(scanRoot);
	for (const file of files) {
		const stat = await fs.stat(file);
		if (stat.size > 2 * 1024 * 1024) continue;
		const text = await fs.readFile(file, "utf8");
		for (const char of text) {
			if (char >= " " && char !== "\uFEFF") chars.add(char);
		}
	}
	return [...chars].sort().join("");
}

export async function ensureMiSansSubset() {
	const text = await collectCharacters();
	const sourceStat = await fs.stat(sourceFont);
	const hash = crypto
		.createHash("sha256")
		.update(text)
		.update(String(sourceStat.size))
		.update(String(sourceStat.mtimeMs))
		.update(JSON.stringify(subsetOptions))
		.digest("hex");

	try {
		const stamp = JSON.parse(await fs.readFile(stampFile, "utf8"));
		if (stamp.hash === hash && existsSync(subsetFile)) {
			const stat = await fs.stat(subsetFile);
			return { cached: true, chars: [...text].length, size: stat.size };
		}
	} catch {
		// 缓存不存在时重新构建
	}

	const sourceBuffer = await fs.readFile(sourceFont);
	const subset = await subsetFont(sourceBuffer, text, subsetOptions);
	await fs.mkdir(generatedDir, { recursive: true });
	const tempFile = `${subsetFile}.tmp`;
	await fs.writeFile(tempFile, subset);
	await fs.rename(tempFile, subsetFile);
	await fs.mkdir(path.dirname(stampFile), { recursive: true });
	await fs.writeFile(stampFile, JSON.stringify({ hash }));
	return { cached: false, chars: [...text].length, size: subset.length };
}

export function fontSubsetIntegration() {
	return {
		name: "mi-sans-subset",
		hooks: {
			"astro:config:setup": async ({ logger }) => {
				const result = await ensureMiSansSubset();
				const size = (result.size / 1024).toFixed(1);
				logger.info(
					`MiSans subset ${result.cached ? "cached" : "generated"}: ${result.chars} chars, ${size} KB`,
				);
			},
		},
	};
}