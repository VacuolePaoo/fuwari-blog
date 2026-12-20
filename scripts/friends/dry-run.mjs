import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getBeijingDate } from "./comments.mjs";
import {
	AVATARS_PUBLIC_DIR,
	AVATARS_YAML_DIR,
	FRIENDS_YAML_PATH,
} from "./constants.mjs";
import { parseIssueForm, validateApplication } from "./issue-form.mjs";
import {
	convertAvatarBuffer,
	downloadAvatarWebp,
	formatError,
} from "./remote.mjs";
import {
	addFriendEntry,
	findDuplicateDomain,
	findEntryByIssue,
	getCategories,
	hideFriendEntry,
	showFriendEntry,
} from "./yaml-store.mjs";

const REPO_ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);

function parseArgs(argv) {
	const options = {};
	for (let index = 0; index < argv.length; index++) {
		const arg = argv[index];
		if (!arg.startsWith("--")) throw new Error(`无法识别的参数：${arg}`);
		const key = arg.slice(2);
		const value = argv[index + 1];
		if (value === undefined || value.startsWith("--")) {
			throw new Error(`参数 ${arg} 缺少取值`);
		}
		options[key] = value;
		index++;
	}
	return options;
}

function printDiff(before, after) {
	if (before === after) {
		console.log("友链 YAML 没有变化。");
		return;
	}
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "friends-dry-run-"));
	const oldFile = path.join(dir, "before.yaml");
	const newFile = path.join(dir, "after.yaml");
	fs.writeFileSync(oldFile, before);
	fs.writeFileSync(newFile, after);
	const diff = spawnSync(
		"git",
		["diff", "--no-index", "--no-color", "--unified=3", oldFile, newFile],
		{ encoding: "utf8" },
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const lines = (diff.stdout ?? "").split("\n");
	const hunkStart = lines.findIndex((line) => line.startsWith("@@"));
	const output =
		hunkStart >= 0 ? lines.slice(hunkStart).join("\n").trimEnd() : "";
	console.log("--- 当前友链 YAML");
	console.log("+++ 模拟修改后的友链 YAML");
	if (output) console.log(output);
}

async function main() {
	const options = parseArgs(process.argv.slice(2));
	if (!options.issue || !options.status) {
		throw new Error(
			"用法：node scripts/friends/dry-run.mjs --issue <issue.json|正文.md> --status approved|hidden|rejected [--category 分类名] [--number 123] [--avatar 本地图片] [--yaml 路径] [--repo owner/repo]",
		);
	}
	const rawIssue = fs.readFileSync(options.issue, "utf8");
	let issue;
	try {
		const parsed = JSON.parse(rawIssue);
		issue = {
			number: Number(parsed.number ?? options.number ?? 0),
			title: parsed.title ?? "",
			body: parsed.body ?? "",
			labels: parsed.labels ?? [],
			state: parsed.state ?? "open",
		};
	} catch {
		issue = {
			number: Number(options.number ?? 0),
			title: "[友链申请]",
			body: rawIssue,
			labels: [],
			state: "open",
		};
	}
	const repo =
		options.repo || process.env.GITHUB_REPOSITORY || "VacuolePaoo/fuwari-blog";
	const issueUrl = `https://github.com/${repo}/issues/${issue.number}`;
	const yamlPath = options.yaml || path.join(REPO_ROOT, FRIENDS_YAML_PATH);
	const yamlText = fs.readFileSync(yamlPath, "utf8");

	if (options.status === "approved") {
		const existing = findEntryByIssue(yamlText, issueUrl);
		if (existing) {
			const categoryName = options.category || existing.categoryName;
			const result = showFriendEntry(yamlText, { issueUrl, categoryName });
			console.log(
				`动作：${result.action}（已有条目，不会重新下载头像或改动 date）`,
			);
			printDiff(yamlText, result.yamlText);
			return;
		}
		const validation = validateApplication(parseIssueForm(issue.body));
		if (!validation.valid) {
			throw new Error(`表单校验失败：${validation.errors.join("；")}`);
		}
		if (!options.category) {
			throw new Error("本地模拟新增友链时必须传入 --category 分类名");
		}
		const categories = getCategories(yamlText);
		if (!categories.some((item) => item.category === options.category)) {
			throw new Error(`YAML 中没有分类「${options.category}」`);
		}
		const friend = validation.normalized;
		const duplicate = findDuplicateDomain(yamlText, friend.url);
		if (duplicate) {
			throw new Error(`域名重复：已被「${duplicate.name}」收录`);
		}
		let avatar;
		if (options.avatar) {
			avatar = await convertAvatarBuffer(fs.readFileSync(options.avatar));
		} else {
			avatar = await downloadAvatarWebp(friend.avatarUrl);
		}
		const avatarFile = `friend-${issue.number}.webp`;
		const result = addFriendEntry(yamlText, {
			categoryName: options.category,
			friend,
			avatarPath: `${AVATARS_YAML_DIR}/${avatarFile}`,
			date: getBeijingDate(new Date()),
			issueUrl,
		});
		console.log(
			`头像将写入 ${AVATARS_PUBLIC_DIR}/${avatarFile}（256×256 WebP，${avatar.buffer.byteLength} 字节）`,
		);
		printDiff(yamlText, result.yamlText);
		return;
	}

	if (options.status === "hidden") {
		const result = hideFriendEntry(yamlText, { issueUrl });
		console.log(
			`动作：${result.action}${result.changed ? "" : "（无需变更）"}`,
		);
		printDiff(yamlText, result.yamlText);
		return;
	}

	if (options.status === "rejected") {
		const existing = findEntryByIssue(yamlText, issueUrl);
		if (existing) {
			throw new Error(
				"该 Issue 已有收录记录，不会自动删除；如需下架请使用 hidden（隐藏）。",
			);
		}
		console.log("动作：拒绝申请（不修改友链 YAML，不关闭本地模拟的 Issue）");
		return;
	}

	throw new Error(`不支持的状态：${options.status}`);
}

const isEntrypoint =
	process.argv[1] &&
	pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
	main().catch((error) => {
		console.error(`dry-run 失败：${formatError(error)}`);
		process.exitCode = 1;
	});
}
