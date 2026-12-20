import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { parse } from "yaml";
import {
	buildPrecheckComment,
	buildSyncComment,
	getBeijingDate,
} from "./comments.mjs";
import {
	CHECKBOX_ITEMS,
	COMMENT_MARKERS,
	FRIENDS_YAML_PATH,
	LABEL_APPLICATION,
	LABEL_APPROVED,
	LABEL_HIDDEN,
	LABEL_PENDING,
	LABEL_REJECTED,
} from "./constants.mjs";
import {
	hostKeyFromUrl,
	isPrivateHostname,
	isPrivateIp,
	normalizeSiteUrl,
	parseIssueForm,
	validateApplication,
} from "./issue-form.mjs";
import { runPrecheck } from "./precheck.mjs";
import {
	convertAvatarBuffer,
	inspectAvatarBuffer,
	inspectAvatarUrl,
	safeFetchBuffer,
} from "./remote.mjs";
import { buildLabelDefinitions } from "./setup-labels.mjs";
import { applyMutationAndPush, runSync } from "./sync.mjs";
import { decideSyncAction, labelNames } from "./sync-state.mjs";
import {
	addFriendEntry,
	findDuplicateDomain,
	findEntryByIssue,
	getCategories,
	hideFriendEntry,
	moveFriendEntry,
	StoreError,
	showFriendEntry,
} from "./yaml-store.mjs";

const REPO_ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);

const HEADER = "# 友链分类名单\n# 这些注释必须保留\n";

const YAML_FIXTURE = `${HEADER}
- category: 常去的小站
  icon: tabler:coffee
  links:
    - name: 已有站点
      url: https://existing.example
      avatar: avatars/existing.webp
      description: 早就在这里了
      date: 2026-01-02
      issue: https://github.com/VacuolePaoo/fuwari-blog/issues/1

# 第二个分类前的注释
- category: 灵感与折腾
  icon: tabler:bulb
  links: []
`;

function makeIssueBody(overrides = {}) {
	const fields = {
		name: "新站点",
		url: "https://new.example/",
		avatarUrl: "https://new.example/avatar.png",
		description: "新的简介",
		feedUrl: "https://new.example/rss.xml",
		backlinkUrl: "https://new.example/friends",
		...overrides,
	};
	return [
		"### 站点名称",
		"",
		fields.name,
		"",
		"### 站点主页",
		"",
		fields.url,
		"",
		"### 头像地址",
		"",
		fields.avatarUrl,
		"",
		"### 一句话简介",
		"",
		fields.description,
		"",
		"### RSS / Atom 订阅地址",
		"",
		fields.feedUrl,
		"",
		"### 友链页或回链地址",
		"",
		fields.backlinkUrl,
		"",
		"### 确认事项",
		"",
		...CHECKBOX_ITEMS.map((label) => `- [X] ${label}`),
	].join("\n");
}

test("Issue 表单解析与校验", () => {
	const body = makeIssueBody({
		name: "  新站点  ",
		description: "新的\n简介",
		avatarUrl: "https://new.example/avatar.png <!-- 注释 -->",
	}).replace(/\n/g, "\r\n");
	const parsed = parseIssueForm(body);
	assert.equal(parsed.name, "新站点");
	assert.equal(parsed.feedUrl, "https://new.example/rss.xml");
	assert.ok(Object.values(parsed.declarations).every(Boolean));

	const validation = validateApplication(parsed);
	assert.equal(validation.valid, true);
	assert.equal(validation.normalized.name, "新站点");
	assert.equal(validation.normalized.description, "新的 简介");
	assert.equal(validation.normalized.url, "https://new.example");
	assert.equal(
		validation.normalized.avatarUrl,
		"https://new.example/avatar.png",
	);

	assert.equal(normalizeSiteUrl("https://example.com/"), "https://example.com");
	assert.equal(
		normalizeSiteUrl("https://example.com/blog///"),
		"https://example.com/blog",
	);
	assert.equal(hostKeyFromUrl("https://www.Example.com/a"), "example.com");
});

test("非法表单、内网地址与超长字段会被拒绝", () => {
	const body = makeIssueBody({
		name: "名".repeat(25),
		description: "简".repeat(61),
		url: "http://127.0.0.1/",
		avatarUrl: "https://new.example/avatar.svg",
		feedUrl: "ftp://new.example/rss.xml",
	});
	const parsed = parseIssueForm(body);
	for (const label of Object.keys(parsed.declarations)) {
		parsed.declarations[label] = false;
	}
	const validation = validateApplication(parsed);
	assert.equal(validation.valid, false);
	const joined = validation.errors.join("\n");
	assert.match(joined, /不能超过 24 个字/);
	assert.match(joined, /不能超过 60 个字/);
	assert.match(joined, /站点主页无效/);
	assert.match(joined, /头像不支持 SVG/);
	assert.match(joined, /订阅地址无效/);
	assert.match(joined, /请勾选确认/);
	assert.equal(validation.normalized.url, "");

	assert.equal(isPrivateHostname("localhost"), true);
	assert.equal(isPrivateHostname("127.0.0.1"), true);
	assert.equal(isPrivateHostname("[::1]"), true);
	assert.equal(isPrivateHostname("example.com"), false);
	assert.equal(isPrivateIp("::ffff:127.0.0.1"), true);
	assert.equal(isPrivateIp("::ffff:7f00:1"), true);
	assert.equal(isPrivateIp("8.8.8.8"), false);

	const missing = validateApplication({
		name: "",
		url: "",
		avatarUrl: "",
		description: "",
		declarations: {},
	});
	assert.equal(missing.valid, false);
});

test("新增友链保留原有 YAML 注释、分类、顺序和条目", () => {
	const friend = {
		name: "新站点",
		url: "https://new.example",
		avatarUrl: "https://new.example/avatar.png",
		description: "新的简介",
		feedUrl: "https://new.example/rss.xml",
	};
	const result = addFriendEntry(YAML_FIXTURE, {
		categoryName: "灵感与折腾",
		friend,
		avatarPath: "avatars/friend-2.webp",
		date: "2026-12-20",
		issueUrl: "https://github.com/VacuolePaoo/fuwari-blog/issues/2",
	});
	assert.equal(result.action, "added");
	assert.match(result.yamlText, /# 友链分类名单/);
	assert.match(result.yamlText, /# 这些注释必须保留/);
	assert.match(result.yamlText, /# 第二个分类前的注释/);
	assert.match(result.yamlText, /name: 已有站点/);
	const categories = getCategories(result.yamlText);
	assert.deepEqual(
		categories.map((item) => item.category),
		["常去的小站", "灵感与折腾"],
	);
	const entries = parse(result.yamlText);
	assert.equal(entries[0].links.length, 1);
	assert.equal(entries[1].links.length, 1);
	assert.deepEqual(entries[1].links[0], {
		name: "新站点",
		url: "https://new.example",
		avatar: "avatars/friend-2.webp",
		description: "新的简介",
		feed: "https://new.example/rss.xml",
		date: "2026-12-20",
		issue: "https://github.com/VacuolePaoo/fuwari-blog/issues/2",
	});
	const saved = findEntryByIssue(
		result.yamlText,
		"https://github.com/VacuolePaoo/fuwari-blog/issues/2",
	);
	assert.equal(saved.visible, true);
	assert.equal(saved.categoryName, "灵感与折腾");
});

test("新增友链会拦截重复域名、重复 Issue 与缺失分类", () => {
	const issueUrl = "https://github.com/VacuolePaoo/fuwari-blog/issues/2";
	const friend = {
		name: "新站点",
		url: "https://www.new.example/",
		description: "新的简介",
	};
	const first = addFriendEntry(YAML_FIXTURE, {
		categoryName: "常去的小站",
		friend,
		avatarPath: "avatars/friend-2.webp",
		date: "2026-12-20",
		issueUrl,
	});
	assert.ok(first.yamlText);
	assert.equal(
		findDuplicateDomain(first.yamlText, "https://new.example/").name,
		"新站点",
	);
	assert.equal(
		findDuplicateDomain(YAML_FIXTURE, "https://existing.example/").name,
		"已有站点",
	);
	assert.throws(
		() =>
			addFriendEntry(YAML_FIXTURE, {
				categoryName: "常去的小站",
				friend: { ...friend, url: "https://existing.example/" },
				avatarPath: "avatars/friend-3.webp",
				date: "2026-12-20",
				issueUrl: "https://github.com/VacuolePaoo/fuwari-blog/issues/3",
			}),
		(error) => error instanceof StoreError && error.code === "duplicate-domain",
	);
	assert.throws(
		() =>
			addFriendEntry(first.yamlText, {
				categoryName: "常去的小站",
				friend: { ...friend, url: "https://other.example" },
				avatarPath: "avatars/friend-4.webp",
				date: "2026-12-20",
				issueUrl,
			}),
		(error) => error instanceof StoreError && error.code === "already-exists",
	);
	assert.throws(
		() =>
			addFriendEntry(YAML_FIXTURE, {
				categoryName: "不存在的分类",
				friend: { ...friend, url: "https://other.example" },
				avatarPath: "avatars/friend-5.webp",
				date: "2026-12-20",
				issueUrl: "https://github.com/VacuolePaoo/fuwari-blog/issues/5",
			}),
		(error) => error instanceof StoreError && error.code === "missing-category",
	);
});

test("隐藏与恢复不重复、不改 date/issue，并可同时调整分类", () => {
	const issueUrl = "https://github.com/VacuolePaoo/fuwari-blog/issues/1";
	const hidden = hideFriendEntry(YAML_FIXTURE, { issueUrl });
	assert.equal(hidden.action, "hidden");
	assert.match(hidden.yamlText, /visible: false/);
	const hiddenEntry = findEntryByIssue(hidden.yamlText, issueUrl);
	assert.equal(hiddenEntry.visible, false);
	assert.equal(hiddenEntry.data.date, "2026-01-02");
	assert.equal(hiddenEntry.categoryName, "常去的小站");

	const hiddenAgain = hideFriendEntry(hidden.yamlText, { issueUrl });
	assert.equal(hiddenAgain.changed, false);

	const movedHidden = moveFriendEntry(hidden.yamlText, {
		issueUrl,
		categoryName: "灵感与折腾",
	});
	assert.equal(movedHidden.changed, true);
	assert.equal(movedHidden.entry.visible, false);
	assert.equal(movedHidden.entry.categoryName, "灵感与折腾");
	assert.match(movedHidden.yamlText, /visible: false/);

	const shown = showFriendEntry(movedHidden.yamlText, {
		issueUrl,
		categoryName: "常去的小站",
	});
	assert.equal(shown.changed, true);
	assert.equal(shown.action, "restored");
	assert.doesNotMatch(shown.yamlText, /visible:/);
	const shownEntry = findEntryByIssue(shown.yamlText, issueUrl);
	assert.equal(shownEntry.visible, true);
	assert.equal(shownEntry.categoryName, "常去的小站");
	assert.equal(shownEntry.data.date, "2026-01-02");
	assert.equal(shownEntry.data.issue, issueUrl);
	const parsed = parse(shown.yamlText);
	const allLinks = parsed.flatMap((item) => item.links ?? []);
	assert.equal(allLinks.filter((item) => item.issue === issueUrl).length, 1);
	assert.match(shown.yamlText, /# 这些注释必须保留/);
	const shownAgain = showFriendEntry(shown.yamlText, {
		issueUrl,
		categoryName: "常去的小站",
	});
	assert.equal(shownAgain.changed, false);
});

test("再次通过已收录条目只恢复显示/移动分类，不新增条目", () => {
	const issueUrl = "https://github.com/VacuolePaoo/fuwari-blog/issues/1";
	const shown = showFriendEntry(YAML_FIXTURE, {
		issueUrl,
		categoryName: "灵感与折腾",
	});
	assert.equal(shown.action, "moved");
	assert.equal(shown.entry.categoryName, "灵感与折腾");
	const parsed = parse(shown.yamlText);
	assert.equal(parsed[0].links.length, 0);
	assert.equal(parsed[1].links.length, 1);
	assert.equal(parsed[1].links[0].date, "2026-01-02");
	assert.equal(parsed[1].links[0].issue, issueUrl);
});

test("头像会转成 256×256 WebP，并拒绝非图片与内网抓取", async () => {
	const png = await sharp({
		create: {
			width: 320,
			height: 180,
			channels: 3,
			background: { r: 200, g: 80, b: 40 },
		},
	})
		.png()
		.toBuffer();
	const info = await inspectAvatarBuffer(png);
	assert.equal(info.width, 320);
	assert.equal(info.height, 180);
	assert.equal(info.square, false);

	const converted = await convertAvatarBuffer(png);
	const meta = await sharp(converted.buffer).metadata();
	assert.equal(meta.format, "webp");
	assert.equal(meta.width, 256);
	assert.equal(meta.height, 256);
	assert.equal(meta.exif, undefined);

	await assert.rejects(
		() =>
			inspectAvatarBuffer(
				Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"),
			),
		/不是可解析的图片|不支持 SVG/,
	);
	const svgCheck = await inspectAvatarUrl("file:///etc/passwd");
	assert.equal(svgCheck.level, "fail");
	await assert.rejects(
		() => safeFetchBuffer("http://127.0.0.1:9/"),
		/拒绝访问本地或内网地址/,
	);
	await assert.rejects(
		() => safeFetchBuffer("http://localhost:9/"),
		/拒绝访问本地或内网地址/,
	);
});

test("标签状态机：切换状态归一、补分类自动继续、多标签报错", () => {
	assert.deepEqual(
		labelNames({ labels: ["友链申请", { name: "友链：待审核" }] }),
		["友链申请", "友链：待审核"],
	);

	const approvedWithoutCategory = decideSyncAction({
		eventLabel: LABEL_APPROVED,
		issueLabels: [LABEL_APPLICATION, LABEL_PENDING, LABEL_APPROVED],
	});
	assert.equal(approvedWithoutCategory.type, "status");
	assert.equal(approvedWithoutCategory.targetStatusKey, "approved");
	assert.equal(approvedWithoutCategory.targetCategory, null);
	assert.deepEqual(approvedWithoutCategory.removeStatusLabels, [LABEL_PENDING]);

	const categoryWhilePending = decideSyncAction({
		eventLabel: "友链分类：常去的小站",
		issueLabels: [
			LABEL_APPLICATION,
			LABEL_PENDING,
			"友链分类：常去的小站",
			"友链分类：灵感与折腾",
		],
	});
	assert.equal(categoryWhilePending.type, "category-pending");
	assert.equal(categoryWhilePending.targetStatusKey, "pending");
	assert.deepEqual(categoryWhilePending.removeCategoryLabels, [
		"友链分类：灵感与折腾",
	]);

	const categoryWithApproved = decideSyncAction({
		eventLabel: "友链分类：常去的小站",
		issueLabels: [LABEL_APPLICATION, LABEL_APPROVED, "友链分类：常去的小站"],
	});
	assert.equal(categoryWithApproved.type, "category");
	assert.equal(categoryWithApproved.targetStatusKey, "approved");
	assert.equal(categoryWithApproved.targetCategory, "常去的小站");

	const hiddenTransition = decideSyncAction({
		eventLabel: LABEL_HIDDEN,
		issueLabels: [
			LABEL_APPLICATION,
			LABEL_APPROVED,
			LABEL_HIDDEN,
			"友链分类：常去的小站",
		],
	});
	assert.equal(hiddenTransition.targetStatusKey, "hidden");
	assert.equal(hiddenTransition.targetCategory, "常去的小站");
	assert.deepEqual(hiddenTransition.removeStatusLabels, [LABEL_APPROVED]);

	const ambiguous = decideSyncAction({
		eventLabel: "友链分类：常去的小站",
		issueLabels: [
			LABEL_APPLICATION,
			LABEL_APPROVED,
			LABEL_PENDING,
			"友链分类：常去的小站",
		],
	});
	assert.equal(ambiguous.type, "ambiguous-status");

	assert.equal(
		decideSyncAction({
			eventLabel: LABEL_REJECTED,
			issueLabels: [LABEL_PENDING],
		}).type,
		"ignore",
	);
});

test("评论格式与北京时间日期", () => {
	const precheck = buildPrecheckComment({
		checkedAt: "2026-12-20 12:00",
		checks: [
			{ label: "表单信息", level: "pass", detail: "ok" },
			{ label: "备注", level: "fail", detail: "a|b\nc" },
		],
	});
	assert.ok(precheck.startsWith(COMMENT_MARKERS.PRECHECK));
	assert.match(precheck, /需要修正/);
	assert.match(precheck, /a\\\|b c/);

	const syncComment = buildSyncComment({
		outcome: "success",
		headline: "已收录",
		details: ["分类：测试"],
		commitUrl: "https://github.com/owner/repo/commit/abc",
		processedAt: "2026-12-20 12:00",
	});
	assert.ok(syncComment.startsWith(COMMENT_MARKERS.SYNC));
	assert.match(syncComment, /commit\/abc/);
	assert.equal(getBeijingDate(new Date("2026-12-20T16:30:00Z")), "2026-12-21");
	assert.equal(getBeijingDate(new Date("2026-12-20T15:59:59Z")), "2026-12-20");
});

test("标签初始化定义包含固定标签和 YAML 中的分类标签", () => {
	const definitions = buildLabelDefinitions(YAML_FIXTURE);
	const names = definitions.map((item) => item.name);
	for (const expected of [
		LABEL_APPLICATION,
		LABEL_PENDING,
		LABEL_APPROVED,
		LABEL_HIDDEN,
		LABEL_REJECTED,
		"友链分类：常去的小站",
		"友链分类：灵感与折腾",
	]) {
		assert.ok(names.includes(expected), expected);
	}
	assert.ok(definitions.every((item) => /^[0-9a-f]{6}$/i.test(item.color)));
});

test("仓库里的 Issue 表单与工作流配置完整且串行", async () => {
	const templateText = await readFile(
		path.join(REPO_ROOT, ".github/ISSUE_TEMPLATE/04-friend-link.yml"),
		"utf8",
	);
	const template = parse(templateText);
	assert.equal(template.name, "友链申请");
	assert.deepEqual(template.labels, [LABEL_APPLICATION, LABEL_PENDING]);
	assert.ok(template.body.some((item) => item.id === "site-name"));
	assert.ok(template.body.some((item) => item.id === "declarations"));

	const checkWorkflow = await readFile(
		path.join(REPO_ROOT, ".github/workflows/friends-check.yml"),
		"utf8",
	);
	assert.match(checkWorkflow, /types: \[opened, edited\]/);
	assert.match(checkWorkflow, /issues: write/);
	assert.match(checkWorkflow, /node scripts\/friends\/precheck\.mjs/);

	const syncWorkflow = await readFile(
		path.join(REPO_ROOT, ".github/workflows/friends-sync.yml"),
		"utf8",
	);
	assert.match(syncWorkflow, /types: \[labeled, unlabeled\]/);
	assert.match(syncWorkflow, /github\.event\.action == 'labeled'/);
	assert.match(syncWorkflow, /cancel-in-progress: false/);
	assert.match(syncWorkflow, /contents: write/);
	assert.match(syncWorkflow, /issues: write/);
	assert.match(syncWorkflow, /node scripts\/friends\/sync\.mjs/);
});

async function setupTempRemote(t) {
	const dir = await mkdtemp(path.join(tmpdir(), "friends-sync-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const origin = path.join(dir, "origin.git");
	const work = path.join(dir, "work");
	const git = (args, cwd) =>
		execFileSync("git", args, { cwd, encoding: "utf8" });
	git(["init", "--bare", "--initial-branch=main", origin], dir);
	git(["clone", origin, work], dir);
	git(["config", "user.name", "Test"], work);
	git(["config", "user.email", "test@example.com"], work);
	fs.mkdirSync(path.join(work, "src/data"), { recursive: true });
	fs.mkdirSync(path.join(work, "public/friends/avatars"), { recursive: true });
	fs.writeFileSync(path.join(work, FRIENDS_YAML_PATH), YAML_FIXTURE);
	fs.writeFileSync(
		path.join(work, "public/friends/avatars/existing.webp"),
		Buffer.from("existing-avatar"),
	);
	git(["add", "."], work);
	git(["commit", "-m", "initial"], work);
	git(["push", "origin", "HEAD:main"], work);
	return { origin, work, git };
}

class FakeGitHubClient {
	constructor({ repo, issue, permission = true, openIssues = [] }) {
		this.repo = repo;
		this.issue = {
			...issue,
			labels: [...(issue.labels ?? [])],
		};
		this.permission = permission;
		this.openIssues = openIssues;
		this.comments = [];
		this.nextCommentId = 1;
		this.removedLabels = [];
	}

	async getIssue() {
		return {
			...this.issue,
			labels: this.issue.labels.map((name) => ({ name })),
		};
	}

	async getPermission() {
		return this.permission;
	}

	async addLabels(_number, labels) {
		for (const label of labels) {
			if (!this.issue.labels.includes(label)) this.issue.labels.push(label);
		}
	}

	async removeLabel(_number, label) {
		this.removedLabels.push(label);
		this.issue.labels = this.issue.labels.filter((item) => item !== label);
	}

	async upsertComment(_number, marker, body) {
		const index = this.comments.findIndex((comment) =>
			comment.body.startsWith(marker),
		);
		if (index >= 0) this.comments[index] = { ...this.comments[index], body };
		else this.comments.push({ id: this.nextCommentId++, body });
	}

	async closeIssue() {
		this.issue.state = "closed";
	}

	async listOpenFriendIssues() {
		return this.openIssues;
	}

	get lastComment() {
		return this.comments.at(-1)?.body ?? "";
	}
}

test("同步流程模拟：缺分类等待 → 补分类收录 → 隐藏 → 恢复", async (t) => {
	const repo = await setupTempRemote(t);
	const issueUrl = "https://github.com/VacuolePaoo/fuwari-blog/issues/9";
	const client = new FakeGitHubClient({
		repo: "VacuolePaoo/fuwari-blog",
		issue: {
			number: 9,
			title: "[友链申请] 新站点",
			body: makeIssueBody(),
			state: "open",
			labels: [LABEL_APPLICATION, LABEL_PENDING, LABEL_APPROVED],
		},
	});
	const avatarBuffer = Buffer.from("fake-webp");
	const downloadAvatar = async () => ({ buffer: avatarBuffer });
	const clock = new Date("2026-12-20T04:00:00Z");

	const waiting = await runSync({
		client,
		issueNumber: 9,
		eventLabel: LABEL_APPROVED,
		actor: "owner",
		rootDir: repo.work,
		runBuild: false,
		clock,
		downloadAvatar,
	});
	assert.equal(waiting.action, "waiting-category");
	assert.deepEqual(client.issue.labels, [LABEL_APPLICATION, LABEL_APPROVED]);
	assert.match(client.lastComment, /尚未选择分类/);

	client.issue.labels.push("友链分类：灵感与折腾");
	const added = await runSync({
		client,
		issueNumber: 9,
		eventLabel: "友链分类：灵感与折腾",
		actor: "owner",
		rootDir: repo.work,
		runBuild: false,
		clock,
		downloadAvatar,
	});
	assert.equal(added.action, "added");
	assert.equal(client.issue.state, "closed");
	assert.deepEqual(client.issue.labels, [
		LABEL_APPLICATION,
		LABEL_APPROVED,
		"友链分类：灵感与折腾",
	]);
	let remoteYaml = repo.git(
		["show", "refs/heads/main:src/data/friends.yaml"],
		repo.origin,
	);
	let entry = findEntryByIssue(remoteYaml, issueUrl);
	assert.equal(entry.categoryName, "灵感与折腾");
	assert.equal(entry.data.date, "2026-12-20");
	assert.equal(entry.data.avatar, "avatars/friend-9.webp");
	assert.equal(entry.data.feed, "https://new.example/rss.xml");
	assert.match(remoteYaml, /# 这些注释必须保留/);
	assert.equal(
		parse(remoteYaml)
			.flatMap((category) => category.links ?? [])
			.filter((item) => item.issue === issueUrl).length,
		1,
	);
	const avatarFile = repo.git(
		["show", "refs/heads/main:public/friends/avatars/friend-9.webp"],
		repo.origin,
	);
	assert.equal(avatarFile, avatarBuffer.toString());

	client.issue.labels.push(LABEL_HIDDEN);
	const hidden = await runSync({
		client,
		issueNumber: 9,
		eventLabel: LABEL_HIDDEN,
		actor: "owner",
		rootDir: repo.work,
		runBuild: false,
		clock: new Date("2026-12-20T05:00:00Z"),
	});
	assert.equal(hidden.action, "hidden");
	assert.ok(!client.issue.labels.includes(LABEL_APPROVED));
	assert.ok(client.issue.labels.includes(LABEL_HIDDEN));
	remoteYaml = repo.git(
		["show", "refs/heads/main:src/data/friends.yaml"],
		repo.origin,
	);
	entry = findEntryByIssue(remoteYaml, issueUrl);
	assert.equal(entry.visible, false);
	assert.equal(entry.data.date, "2026-12-20");

	client.issue.labels.push(LABEL_APPROVED);
	const restored = await runSync({
		client,
		issueNumber: 9,
		eventLabel: LABEL_APPROVED,
		actor: "owner",
		rootDir: repo.work,
		runBuild: false,
		clock: new Date("2026-12-21T05:00:00Z"),
	});
	assert.equal(restored.action, "restored");
	assert.ok(!client.issue.labels.includes(LABEL_HIDDEN));
	remoteYaml = repo.git(
		["show", "refs/heads/main:src/data/friends.yaml"],
		repo.origin,
	);
	entry = findEntryByIssue(remoteYaml, issueUrl);
	assert.equal(entry.visible, true);
	assert.equal(entry.data.date, "2026-12-20");
	assert.equal(
		parse(remoteYaml)
			.flatMap((category) => category.links ?? [])
			.filter((item) => item.issue === issueUrl).length,
		1,
	);
	assert.equal(client.issue.state, "closed");
	assert.match(client.lastComment, /已恢复/);

	client.issue.labels = client.issue.labels.filter(
		(label) => label !== LABEL_APPROVED,
	);
	client.issue.body = makeIssueBody({
		name: "新站点改名",
		description: "更新后的简介",
		feedUrl: "",
	});
	client.issue.labels.push(LABEL_APPROVED);
	const updated = await runSync({
		client,
		issueNumber: 9,
		eventLabel: LABEL_APPROVED,
		actor: "owner",
		rootDir: repo.work,
		runBuild: false,
		clock: new Date("2026-12-22T05:00:00Z"),
		downloadAvatar: async () => ({ buffer: Buffer.from("new-avatar") }),
	});
	assert.equal(updated.action, "updated");
	remoteYaml = repo.git(
		["show", "refs/heads/main:src/data/friends.yaml"],
		repo.origin,
	);
	entry = findEntryByIssue(remoteYaml, issueUrl);
	assert.equal(entry.data.name, "新站点改名");
	assert.equal(entry.data.description, "更新后的简介");
	assert.equal(entry.data.feed, undefined);
	assert.equal(entry.data.date, "2026-12-20");
	assert.equal(entry.data.issue, issueUrl);
	assert.equal(
		repo.git(
			["show", "refs/heads/main:public/friends/avatars/friend-9.webp"],
			repo.origin,
		),
		"new-avatar",
	);
	assert.match(client.lastComment, /已更新/);
});

test("同步流程模拟：重复域名、已有条目拒绝、未收录隐藏与权限守卫", async (t) => {
	const repo = await setupTempRemote(t);
	const baseSha = repo
		.git(["rev-parse", "refs/heads/main"], repo.origin)
		.trim();
	const duplicateClient = new FakeGitHubClient({
		repo: "VacuolePaoo/fuwari-blog",
		issue: {
			number: 10,
			title: "[友链申请] 重复域名",
			body: makeIssueBody({ url: "https://existing.example/" }),
			state: "open",
			labels: [LABEL_APPLICATION, LABEL_APPROVED, "友链分类：常去的小站"],
		},
	});
	let avatarCalled = false;
	const duplicate = await runSync({
		client: duplicateClient,
		issueNumber: 10,
		eventLabel: LABEL_APPROVED,
		actor: "owner",
		rootDir: repo.work,
		runBuild: false,
		downloadAvatar: async () => {
			avatarCalled = true;
			return { buffer: Buffer.alloc(0) };
		},
	});
	assert.equal(duplicate.action, "duplicate");
	assert.equal(avatarCalled, false);
	assert.match(duplicateClient.lastComment, /已被友链「已有站点」收录/);
	assert.equal(
		repo.git(["rev-parse", "refs/heads/main"], repo.origin).trim(),
		baseSha,
	);

	const rejectClient = new FakeGitHubClient({
		repo: "VacuolePaoo/fuwari-blog",
		issue: {
			number: 1,
			title: "[友链申请] 已有站点",
			body: "",
			state: "closed",
			labels: [LABEL_APPLICATION, LABEL_APPROVED, LABEL_REJECTED],
		},
	});
	const rejected = await runSync({
		client: rejectClient,
		issueNumber: 1,
		eventLabel: LABEL_REJECTED,
		actor: "owner",
		rootDir: repo.work,
		runBuild: false,
	});
	assert.equal(rejected.action, "error");
	assert.ok(!rejectClient.issue.labels.includes(LABEL_REJECTED));
	assert.match(rejectClient.lastComment, /已隐藏/);
	assert.equal(
		repo.git(["rev-parse", "refs/heads/main"], repo.origin).trim(),
		baseSha,
	);

	const hiddenMissingClient = new FakeGitHubClient({
		repo: "VacuolePaoo/fuwari-blog",
		issue: {
			number: 12,
			title: "[友链申请] 还没收录",
			body: "",
			state: "open",
			labels: [LABEL_APPLICATION, LABEL_PENDING, LABEL_HIDDEN],
		},
	});
	const hiddenMissing = await runSync({
		client: hiddenMissingClient,
		issueNumber: 12,
		eventLabel: LABEL_HIDDEN,
		actor: "owner",
		rootDir: repo.work,
		runBuild: false,
	});
	assert.equal(hiddenMissing.action, "error");
	assert.deepEqual(hiddenMissingClient.issue.labels, [
		LABEL_APPLICATION,
		LABEL_PENDING,
	]);
	assert.match(hiddenMissingClient.lastComment, /尚未收录/);

	const avatarFailClient = new FakeGitHubClient({
		repo: "VacuolePaoo/fuwari-blog",
		issue: {
			number: 14,
			title: "[友链申请] 头像失败",
			body: makeIssueBody({ url: "https://avatar-fail.example/" }),
			state: "open",
			labels: [LABEL_APPLICATION, LABEL_APPROVED, "友链分类：常去的小站"],
		},
	});
	const avatarFailed = await runSync({
		client: avatarFailClient,
		issueNumber: 14,
		eventLabel: LABEL_APPROVED,
		actor: "owner",
		rootDir: repo.work,
		runBuild: false,
		downloadAvatar: async () => {
			throw new Error("文件不是可解析的图片");
		},
	});
	assert.equal(avatarFailed.action, "error");
	assert.match(avatarFailClient.lastComment, /头像处理失败/);
	assert.equal(
		repo.git(["rev-parse", "refs/heads/main"], repo.origin).trim(),
		baseSha,
	);

	const deniedClient = new FakeGitHubClient({
		repo: "VacuolePaoo/fuwari-blog",
		permission: false,
		issue: {
			number: 13,
			title: "[友链申请] 无权限",
			body: "",
			state: "open",
			labels: [LABEL_APPLICATION, LABEL_APPROVED],
		},
	});
	const denied = await runSync({
		client: deniedClient,
		issueNumber: 13,
		eventLabel: LABEL_APPROVED,
		actor: "stranger",
		rootDir: repo.work,
		runBuild: false,
	});
	assert.equal(denied.skipped, "no-permission");
	assert.deepEqual(deniedClient.issue.labels, [
		LABEL_APPLICATION,
		LABEL_APPROVED,
	]);
	assert.equal(deniedClient.comments.length, 0);
});

test("预检流程模拟：补标签并写入带标记的预检评论", async (t) => {
	const repo = await setupTempRemote(t);
	const client = new FakeGitHubClient({
		repo: "VacuolePaoo/fuwari-blog",
		issue: {
			number: 11,
			title: "[友链申请] 未填完",
			body: "### 站点名称\n\n\n",
			state: "open",
			labels: [],
		},
	});
	const result = await runPrecheck({
		client,
		issueNumber: 11,
		yamlPath: path.join(repo.work, FRIENDS_YAML_PATH),
		clock: new Date("2026-12-20T04:00:00Z"),
	});
	assert.ok(result.checks.length >= 1);
	assert.deepEqual(client.issue.labels, [LABEL_APPLICATION, LABEL_PENDING]);
	assert.ok(client.lastComment.startsWith(COMMENT_MARKERS.PRECHECK));
	assert.match(client.lastComment, /表单信息/);
	assert.match(client.lastComment, /需要修正/);
	assert.match(client.lastComment, /最终结果由站长决定/);
});

test("applyMutationAndPush 会提交 YAML 与头像并推送到 origin/main", async (t) => {
	const repo = await setupTempRemote(t);
	const issueUrl = "https://github.com/VacuolePaoo/fuwari-blog/issues/9";
	const avatarFile = {
		path: "public/friends/avatars/friend-9.webp",
		buffer: Buffer.from("fake-webp"),
	};
	const result = await applyMutationAndPush({
		rootDir: repo.work,
		runBuild: false,
		avatarFile,
		mutate: (freshYaml) => {
			const mutated = addFriendEntry(freshYaml, {
				categoryName: "灵感与折腾",
				friend: {
					name: "推送测试",
					url: "https://push.example",
					description: "测试推送",
				},
				avatarPath: "avatars/friend-9.webp",
				date: "2026-12-20",
				issueUrl,
			});
			return { ...mutated, message: "feat: 测试收录友链（#9）" };
		},
	});
	assert.equal(result.changed, true);
	assert.match(result.sha, /^[0-9a-f]{40}$/);
	const remoteMain = repo
		.git(["rev-parse", "refs/heads/main"], repo.origin)
		.trim();
	assert.equal(remoteMain, result.sha);
	const files = repo.git(
		["ls-tree", "-r", "--name-only", "refs/heads/main"],
		repo.origin,
	);
	assert.match(files, /src\/data\/friends\.yaml/);
	assert.match(files, /public\/friends\/avatars\/friend-9\.webp/);
	const remoteYaml = repo.git(
		["show", "refs/heads/main:src/data/friends.yaml"],
		repo.origin,
	);
	assert.match(remoteYaml, /name: 推送测试/);
	assert.match(remoteYaml, /# 这些注释必须保留/);
	const log = repo
		.git(["log", "-1", "--pretty=%s", "refs/heads/main"], repo.origin)
		.trim();
	assert.equal(log, "feat: 测试收录友链（#9）");
});
