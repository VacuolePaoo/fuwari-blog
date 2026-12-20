import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildPrecheckComment, formatBeijingTime } from "./comments.mjs";
import {
	COMMENT_MARKERS,
	FRIENDS_YAML_PATH,
	LABEL_APPLICATION,
	LABEL_PENDING,
	SITE_HOST,
	STATUS_LABELS,
} from "./constants.mjs";
import { GitHubClient } from "./github-api.mjs";
import {
	hostKeyFromUrl,
	normalizeHostKey,
	normalizeLine,
	parseIssueForm,
	validateApplication,
} from "./issue-form.mjs";
import {
	checkFeedUrl,
	fetchPage,
	formatError,
	inspectAvatarUrl,
} from "./remote.mjs";
import { labelNames } from "./sync-state.mjs";
import { findDuplicateDomain } from "./yaml-store.mjs";

const REPO_ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);

async function checkWebsite(url) {
	try {
		const page = await fetchPage(url);
		if (page.ok) {
			return {
				level: "pass",
				detail: `站点主页可访问（HTTP ${page.status}）`,
				page,
			};
		}
		if (page.status === 403 || page.status === 429) {
			return {
				level: "warn",
				detail: `站点返回 HTTP ${page.status}，可能有访问保护，请站长确认`,
				page,
			};
		}
		return {
			level: "fail",
			detail: `站点主页返回 HTTP ${page.status}`,
			page: null,
		};
	} catch (error) {
		return {
			level: "fail",
			detail: `无法访问站点主页：${formatError(error)}`,
			page: null,
		};
	}
}

function pageHasSiteLink(page) {
	return Boolean(
		page?.ok && page.text.toLowerCase().includes(SITE_HOST.toLowerCase()),
	);
}

async function checkBacklink({ sitePage, backlinkUrl }) {
	let found = pageHasSiteLink(sitePage);
	let source = "站点主页";
	let backlinkProblem = "";
	if (backlinkUrl) {
		try {
			const backlinkPage = await fetchPage(backlinkUrl);
			if (backlinkPage.ok) {
				if (pageHasSiteLink(backlinkPage)) {
					found = true;
					source = "友链页";
				} else {
					backlinkProblem = `回链地址可访问（HTTP ${backlinkPage.status}），但未找到 ${SITE_HOST}`;
				}
			} else {
				backlinkProblem = `回链地址返回 HTTP ${backlinkPage.status}`;
			}
		} catch (error) {
			backlinkProblem = `无法访问回链地址：${formatError(error)}`;
		}
	}
	if (found) {
		return {
			level: "pass",
			detail: `已在${source}找到 ${SITE_HOST} 链接`,
		};
	}
	if (!sitePage?.ok) {
		return {
			level: "warn",
			detail: "站点主页无法读取，请站长确认是否已加友链",
		};
	}
	if (backlinkUrl) {
		return {
			level: "warn",
			detail: `${backlinkProblem || "未找到本站链接"}，请站长确认`,
		};
	}
	return {
		level: "warn",
		detail: `源码中未找到 ${SITE_HOST}（可能由脚本渲染），请站长确认`,
	};
}

export async function runPrecheck({
	client,
	issueNumber,
	yamlPath,
	clock = new Date(),
}) {
	const issue = await client.getIssue(issueNumber);
	if (issue.state !== "open") return { skipped: "closed" };

	const labels = labelNames(issue);
	const isFriendRequest =
		labels.includes(LABEL_APPLICATION) ||
		String(issue.title ?? "").startsWith("[友链申请]");
	if (!isFriendRequest) return { skipped: "not-friend-request" };

	const labelsToAdd = [];
	if (!labels.includes(LABEL_APPLICATION)) {
		labelsToAdd.push(LABEL_APPLICATION);
	}
	if (!labels.some((label) => STATUS_LABELS.includes(label))) {
		labelsToAdd.push(LABEL_PENDING);
	}
	if (labelsToAdd.length > 0) {
		await client.addLabels(issueNumber, labelsToAdd);
	}

	const parsed = parseIssueForm(issue.body ?? "");
	const validation = validateApplication(parsed);
	const normalized = validation.normalized;
	const checks = [];

	checks.push({
		label: "表单信息",
		level: validation.valid ? "pass" : "fail",
		detail: validation.valid
			? "必填字段、长度和格式校验通过"
			: validation.errors.join("；"),
	});

	const siteHost = hostKeyFromUrl(normalized.url);

	if (siteHost) {
		try {
			const yamlText = fs.readFileSync(yamlPath, "utf8");
			const duplicate = findDuplicateDomain(yamlText, normalized.url);
			checks.push({
				label: "域名重复",
				level: duplicate ? "fail" : "pass",
				detail: duplicate
					? `域名 ${normalizeHostKey(new URL(normalized.url).hostname)} 已被友链「${duplicate.name}」收录${duplicate.visible ? "" : "（当前处于隐藏状态）"}`
					: "未与现有友链名单中的域名重复（包括已隐藏条目）",
			});
		} catch (error) {
			checks.push({
				label: "域名重复",
				level: "fail",
				detail: `读取友链名单失败：${formatError(error)}`,
			});
		}

		try {
			const openIssues = await client.listOpenFriendIssues();
			let duplicateIssue = null;
			for (const other of openIssues) {
				if (other.number === issueNumber) continue;
				const otherForm = parseIssueForm(other.body ?? "");
				const otherHost = hostKeyFromUrl(normalizeLine(otherForm.url));
				if (otherHost && otherHost === siteHost) {
					duplicateIssue = other;
					break;
				}
			}
			checks.push({
				label: "待审核重复",
				level: duplicateIssue ? "fail" : "pass",
				detail: duplicateIssue
					? `与打开中的友链申请 #${duplicateIssue.number} 域名重复`
					: "未与其它打开中的友链申请域名重复",
			});
		} catch (error) {
			checks.push({
				label: "待审核重复",
				level: "warn",
				detail: `无法自动检查待审核申请：${formatError(error)}`,
			});
		}
	}

	if (normalized.url) {
		const [siteResult, avatarResult] = await Promise.all([
			checkWebsite(normalized.url),
			normalized.avatarUrl
				? inspectAvatarUrl(normalized.avatarUrl)
				: Promise.resolve(null),
		]);
		checks.push({
			label: "站点访问",
			level: siteResult.level,
			detail: siteResult.detail,
		});
		const backlinkResult = await checkBacklink({
			sitePage: siteResult.page,
			backlinkUrl: normalized.backlinkUrl,
		});
		checks.push({
			label: "友链回链",
			level: backlinkResult.level,
			detail: backlinkResult.detail,
		});
		if (avatarResult) {
			checks.push({
				label: "头像地址",
				level: avatarResult.level,
				detail: avatarResult.detail,
			});
		}
	}

	if (normalized.feedUrl) {
		const feedResult = await checkFeedUrl(normalized.feedUrl);
		checks.push({
			label: "订阅地址",
			level: feedResult.level,
			detail: feedResult.detail,
		});
	}

	const body = buildPrecheckComment({
		checks,
		checkedAt: formatBeijingTime(clock),
	});
	await client.upsertComment(issueNumber, COMMENT_MARKERS.PRECHECK, body);
	return { checks };
}

async function main() {
	const token = process.env.GITHUB_TOKEN;
	const repo = process.env.GITHUB_REPOSITORY;
	const issueNumber = Number(process.env.ISSUE_NUMBER);
	if (!token || !repo || !Number.isInteger(issueNumber) || issueNumber <= 0) {
		throw new Error("缺少 GITHUB_TOKEN、GITHUB_REPOSITORY 或 ISSUE_NUMBER");
	}
	const client = new GitHubClient({ token, repo });
	const result = await runPrecheck({
		client,
		issueNumber,
		yamlPath: path.join(REPO_ROOT, FRIENDS_YAML_PATH),
	});
	if (result.skipped) console.log(`预检跳过：${result.skipped}`);
	else console.log(`预检完成，共 ${result.checks.length} 项`);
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
