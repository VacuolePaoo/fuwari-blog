import { isMap, isSeq, parseDocument } from "yaml";
import { hostKeyFromUrl, normalizeHostKey } from "./issue-form.mjs";

export class StoreError extends Error {
	constructor(code, message) {
		super(message);
		this.name = "StoreError";
		this.code = code;
	}
}

function parseFriendsDocument(yamlText) {
	const doc = parseDocument(yamlText);
	if (doc.errors.length > 0) {
		throw new StoreError(
			"invalid-yaml",
			`友链 YAML 解析失败：${doc.errors[0].message}`,
		);
	}
	if (!doc.contents) {
		doc.contents = doc.createNode([]);
	}
	if (!isSeq(doc.contents)) {
		throw new StoreError("invalid-yaml", "友链 YAML 顶层必须是列表");
	}
	return doc;
}

function iterateEntries(doc) {
	const entries = [];
	for (const categoryNode of doc.contents.items) {
		if (!isMap(categoryNode)) continue;
		const categoryName = String(categoryNode.get("category") ?? "");
		const linksNode = categoryNode.get("links", true);
		if (!isSeq(linksNode)) continue;
		linksNode.items.forEach((linkNode, index) => {
			if (!isMap(linkNode)) return;
			entries.push({
				categoryName,
				categoryNode,
				linksNode,
				linkNode,
				index,
				data: linkNode.toJSON(),
			});
		});
	}
	return entries;
}

function normalizeIssueUrl(issueUrl) {
	return String(issueUrl ?? "").replace(/\/+$/, "");
}

function findEntryRecord(doc, issueUrl) {
	const target = normalizeIssueUrl(issueUrl);
	return (
		iterateEntries(doc).find(
			(entry) => normalizeIssueUrl(entry.data.issue) === target,
		) ?? null
	);
}

function getCategoryRecord(doc, categoryName, { required = true } = {}) {
	for (const categoryNode of doc.contents.items) {
		if (!isMap(categoryNode)) continue;
		if (String(categoryNode.get("category") ?? "") === categoryName) {
			const linksNode = categoryNode.get("links", true);
			if (!isSeq(linksNode)) {
				throw new StoreError(
					"invalid-yaml",
					`分类「${categoryName}」的 links 必须是列表`,
				);
			}
			return { categoryNode, linksNode };
		}
	}
	if (required) {
		throw new StoreError(
			"missing-category",
			`友链 YAML 中没有分类「${categoryName}」，请先在 YAML 中创建分类和图标`,
		);
	}
	return null;
}

export function getCategories(yamlText) {
	const doc = parseFriendsDocument(yamlText);
	const categories = [];
	for (const categoryNode of doc.contents.items) {
		if (!isMap(categoryNode)) continue;
		const linksNode = categoryNode.get("links", true);
		categories.push({
			category: String(categoryNode.get("category") ?? ""),
			icon: String(categoryNode.get("icon") ?? ""),
			hasLinks: isSeq(linksNode),
		});
	}
	return categories;
}

export function findEntryByIssue(yamlText, issueUrl) {
	const doc = parseFriendsDocument(yamlText);
	const record = findEntryRecord(doc, issueUrl);
	if (!record) return null;
	return {
		categoryName: record.categoryName,
		data: record.data,
		visible: record.data.visible !== false,
	};
}

export function findDuplicateDomain(yamlText, url, { excludeIssueUrl } = {}) {
	const doc = parseFriendsDocument(yamlText);
	const host = hostKeyFromUrl(url);
	if (!host) return null;
	const excluded = normalizeIssueUrl(excludeIssueUrl);
	for (const entry of iterateEntries(doc)) {
		if (excluded && normalizeIssueUrl(entry.data.issue) === excluded) continue;
		const entryHost = hostKeyFromUrl(String(entry.data.url ?? ""));
		if (entryHost === host) {
			return {
				categoryName: entry.categoryName,
				name: String(entry.data.name ?? ""),
				url: String(entry.data.url ?? ""),
				issue: String(entry.data.issue ?? ""),
				visible: entry.data.visible !== false,
			};
		}
	}
	return null;
}

export function addFriendEntry(
	yamlText,
	{ categoryName, friend, avatarPath, date, issueUrl },
) {
	const doc = parseFriendsDocument(yamlText);
	if (findEntryRecord(doc, issueUrl)) {
		throw new StoreError(
			"already-exists",
			"友链 YAML 中已经存在这个 Issue 的收录记录",
		);
	}
	const { categoryNode, linksNode } = getCategoryRecord(doc, categoryName);
	const block = categoryNode.toJSON();
	if (!block.category || !block.icon) {
		throw new StoreError(
			"invalid-yaml",
			`分类「${categoryName}」缺少 category 或 icon 字段`,
		);
	}

	const host = hostKeyFromUrl(friend.url);
	for (const entry of iterateEntries(doc)) {
		const entryHost = hostKeyFromUrl(String(entry.data.url ?? ""));
		if (host && entryHost === host) {
			throw new StoreError(
				"duplicate-domain",
				`域名 ${normalizeHostKey(new URL(friend.url).hostname)} 已被「${entry.data.name}」收录（${entry.data.issue || "无 Issue 记录"}）`,
			);
		}
	}

	const entry = {
		name: friend.name,
		url: friend.url,
		avatar: avatarPath,
		description: friend.description,
	};
	if (friend.feedUrl) entry.feed = friend.feedUrl;
	entry.date = date;
	entry.issue = issueUrl;

	if (doc.contents.flow) doc.contents.flow = false;
	if (linksNode.flow) linksNode.flow = false;
	linksNode.items.push(doc.createNode(entry));

	return {
		yamlText: doc.toString(),
		changed: true,
		action: "added",
		entry: { ...entry, categoryName },
	};
}

export function showFriendEntry(yamlText, { issueUrl, categoryName }) {
	const doc = parseFriendsDocument(yamlText);
	const record = findEntryRecord(doc, issueUrl);
	if (!record) {
		throw new StoreError(
			"not-found",
			"友链 YAML 中没有找到这个 Issue 对应的收录记录",
		);
	}
	const target = getCategoryRecord(doc, categoryName);
	const wasHidden = record.data.visible === false;
	const moved = record.categoryName !== categoryName;
	let changed = false;

	if (moved) {
		record.linksNode.items.splice(record.index, 1);
		if (target.linksNode.flow) target.linksNode.flow = false;
		target.linksNode.items.push(record.linkNode);
		changed = true;
	}
	if (record.linkNode.has("visible")) {
		record.linkNode.delete("visible");
		changed = true;
	}

	return {
		yamlText: changed ? doc.toString() : yamlText,
		changed,
		action:
			wasHidden && moved
				? "restored"
				: moved
					? "moved"
					: wasHidden
						? "restored"
						: "unchanged",
		wasHidden,
		moved,
		entry: { ...record.data, categoryName, visible: true },
	};
}

export function updateFriendEntry(
	yamlText,
	{ issueUrl, categoryName, friend, avatarPath },
) {
	const doc = parseFriendsDocument(yamlText);
	const record = findEntryRecord(doc, issueUrl);
	if (!record) {
		throw new StoreError(
			"not-found",
			"友链 YAML 中没有找到这个 Issue 对应的收录记录",
		);
	}
	const target = getCategoryRecord(doc, categoryName);
	const node = record.linkNode;
	const before = record.data;
	node.set("name", friend.name);
	node.set("url", friend.url);
	node.set("avatar", avatarPath);
	node.set("description", friend.description);
	if (friend.feedUrl) node.set("feed", friend.feedUrl);
	else if (node.has("feed")) node.delete("feed");
	if (node.has("visible")) node.delete("visible");

	let moved = false;
	if (record.categoryName !== categoryName) {
		record.linksNode.items.splice(record.index, 1);
		if (target.linksNode.flow) target.linksNode.flow = false;
		target.linksNode.items.push(node);
		moved = true;
	}
	const nextYaml = doc.toString();
	const changed = moved || nextYaml !== yamlText;
	const after = node.toJSON();
	return {
		yamlText: changed ? nextYaml : yamlText,
		changed,
		action: changed ? (moved ? "updated-moved" : "updated") : "unchanged",
		moved,
		entry: {
			...before,
			...after,
			categoryName,
			visible: true,
		},
	};
}

export function hideFriendEntry(yamlText, { issueUrl }) {
	const doc = parseFriendsDocument(yamlText);
	const record = findEntryRecord(doc, issueUrl);
	if (!record) {
		throw new StoreError(
			"not-found",
			"友链 YAML 中没有找到这个 Issue 对应的收录记录",
		);
	}
	if (record.data.visible === false) {
		return {
			yamlText,
			changed: false,
			action: "unchanged",
			entry: { ...record.data, categoryName: record.categoryName },
		};
	}
	record.linkNode.set("visible", false);
	return {
		yamlText: doc.toString(),
		changed: true,
		action: "hidden",
		entry: {
			...record.data,
			categoryName: record.categoryName,
			visible: false,
		},
	};
}

export function moveFriendEntry(yamlText, { issueUrl, categoryName }) {
	const doc = parseFriendsDocument(yamlText);
	const record = findEntryRecord(doc, issueUrl);
	if (!record) {
		throw new StoreError(
			"not-found",
			"友链 YAML 中没有找到这个 Issue 对应的收录记录",
		);
	}
	if (record.categoryName === categoryName) {
		return {
			yamlText,
			changed: false,
			action: "unchanged",
			moved: false,
			entry: { ...record.data, categoryName: record.categoryName },
		};
	}
	const target = getCategoryRecord(doc, categoryName);
	record.linksNode.items.splice(record.index, 1);
	if (target.linksNode.flow) target.linksNode.flow = false;
	target.linksNode.items.push(record.linkNode);
	return {
		yamlText: doc.toString(),
		changed: true,
		action: "moved",
		moved: true,
		entry: { ...record.data, categoryName },
	};
}
