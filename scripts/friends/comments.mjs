import { COMMENT_MARKERS } from "./constants.mjs";

function escapeCell(value) {
	return String(value ?? "")
		.replace(/\|/g, "\\|")
		.replace(/\r?\n/g, " ")
		.trim();
}

const LEVEL_TEXT = {
	pass: "✅ 通过",
	warn: "⚠️ 提醒",
	fail: "❌ 需要修正",
};

export function buildPrecheckComment({ checks, checkedAt }) {
	const failCount = checks.filter((check) => check.level === "fail").length;
	const warnCount = checks.filter((check) => check.level === "warn").length;
	let conclusion = "检查通过，等待站长审核。";
	if (failCount > 0) {
		conclusion = "请先修正标记为需要修正的项目，再等待站长审核。";
	} else if (warnCount > 0) {
		conclusion = "有需要站长确认的提醒项，等待审核。";
	}

	const rows = checks
		.map(
			(check) =>
				`| ${escapeCell(check.label)} | ${LEVEL_TEXT[check.level] ?? LEVEL_TEXT.warn} | ${escapeCell(check.detail)} |`,
		)
		.join("\n");

	return `${COMMENT_MARKERS.PRECHECK}
## 友链申请预检

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
${rows}

**结论：** ${conclusion}

<sub>${checkedAt} · 仅作预检，最终结果由站长决定；编辑申请后会更新本评论</sub>
`;
}

const OUTCOME_TEXT = {
	success: "✅ 处理成功",
	info: "ℹ️ 无需变更",
	error: "❌ 处理失败",
};

export function buildSyncComment({
	outcome,
	headline,
	details = [],
	commitUrl,
	processedAt,
}) {
	const lines = [
		COMMENT_MARKERS.SYNC,
		"## 友链审核处理结果",
		"",
		`**${OUTCOME_TEXT[outcome] ?? OUTCOME_TEXT.error}** ${headline}`,
	];
	if (details.length > 0) {
		lines.push("", ...details.map((item) => `- ${item}`));
	}
	if (commitUrl) {
		lines.push("", `本次提交：${commitUrl}`);
	}
	lines.push("", `<sub>${processedAt}</sub>`);
	return `${lines.join("\n")}\n`;
}

export function formatBeijingTime(date = new Date()) {
	return new Intl.DateTimeFormat("zh-CN", {
		timeZone: "Asia/Shanghai",
		dateStyle: "medium",
		timeStyle: "short",
		hour12: false,
	}).format(date);
}

export function getBeijingDate(date = new Date()) {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Shanghai",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(date);
	const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
	return `${map.year}-${map.month}-${map.day}`;
}
