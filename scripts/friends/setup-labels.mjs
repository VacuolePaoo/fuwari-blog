import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
	CATEGORY_LABEL_PREFIX,
	FRIENDS_YAML_PATH,
	LABEL_APPLICATION,
	LABEL_APPROVED,
	LABEL_HIDDEN,
	LABEL_PENDING,
	LABEL_REJECTED,
} from "./constants.mjs";
import { getCategories } from "./yaml-store.mjs";

const REPO_ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);

const FIXED_LABELS = [
	{
		name: LABEL_APPLICATION,
		color: "1d76db",
		description: "友链申请标记",
	},
	{
		name: LABEL_PENDING,
		color: "fbca04",
		description: "等待站长审核",
	},
	{
		name: LABEL_APPROVED,
		color: "0e8a16",
		description: "通过并收录；已隐藏时恢复显示",
	},
	{
		name: LABEL_HIDDEN,
		color: "6e7781",
		description: "隐藏，不删除记录",
	},
	{
		name: LABEL_REJECTED,
		color: "d93f0b",
		description: "未通过并关闭",
	},
];

export function buildLabelDefinitions(yamlText) {
	const definitions = [...FIXED_LABELS];
	const seen = new Set(definitions.map((item) => item.name));
	for (const category of getCategories(yamlText)) {
		const name = `${CATEGORY_LABEL_PREFIX}${category.category}`;
		if (!category.category || seen.has(name)) continue;
		seen.add(name);
		definitions.push({
			name,
			color: "8250df",
			description: `收录到分类「${category.category}」`,
		});
	}
	return definitions;
}

async function api(token, method, pathname, body) {
	const response = await fetch(`https://api.github.com${pathname}`, {
		method,
		headers: {
			accept: "application/vnd.github+json",
			"x-github-api-version": "2022-11-28",
			"user-agent": "VacuoleBlog-Friends-Automation/1.0",
			authorization: `Bearer ${token}`,
			...(body ? { "content-type": "application/json" } : {}),
		},
		body: body ? JSON.stringify(body) : undefined,
	});
	if (!response.ok) {
		const text = await response.text();
		throw new Error(
			`GitHub API ${method} ${pathname} (${response.status}): ${text.slice(0, 300)}`,
		);
	}
	return response.status === 204 ? null : response.json();
}

async function main() {
	const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
	const repo =
		process.env.GITHUB_REPOSITORY ||
		process.argv.slice(2).find((arg) => !arg.startsWith("-"));
	if (!token || !repo) {
		throw new Error(
			"请设置 GITHUB_TOKEN（或 GH_TOKEN）与 GITHUB_REPOSITORY=owner/repo",
		);
	}
	const yamlPath = path.join(REPO_ROOT, FRIENDS_YAML_PATH);
	const definitions = buildLabelDefinitions(fs.readFileSync(yamlPath, "utf8"));

	const existing = [];
	for (let page = 1; page <= 10; page++) {
		const items = await api(
			token,
			"GET",
			`/repos/${repo}/labels?per_page=100&page=${page}`,
		);
		existing.push(...items);
		if (items.length < 100) break;
	}
	const existingNames = new Set(existing.map((item) => item.name));

	for (const label of definitions) {
		if (existingNames.has(label.name)) {
			await api(
				token,
				"PATCH",
				`/repos/${repo}/labels/${encodeURIComponent(label.name)}`,
				{ color: label.color, description: label.description },
			);
			console.log(`更新标签：${label.name}`);
		} else {
			await api(token, "POST", `/repos/${repo}/labels`, label);
			console.log(`创建标签：${label.name}`);
		}
	}
	console.log(`完成，共处理 ${definitions.length} 个标签。`);
}

const isEntrypoint =
	process.argv[1] &&
	pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
	main().catch((error) => {
		console.error(error);
		process.exitCode = 1;
	});
}
