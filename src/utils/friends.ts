import { existsSync } from "node:fs";
import path from "node:path";
import rawFriends from "../data/friends.yaml";
import { url } from "./url-utils";

export type Friend = {
	name: string;
	url: string;
	avatar: string;
	description: string;
	feed?: string;
	date?: string;
	issue?: string;
};

export type FriendCategory = {
	category: string;
	icon: string;
	links: Friend[];
};

const AVATAR_PUBLIC_DIR = path.join(process.cwd(), "public", "friends");
const DEFAULT_CATEGORY_ICON = "tabler:folder";
const ICON_NAME_PATTERN = /^[a-z0-9-]+:[a-z0-9-]+$/;

function readText(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function readDate(value: unknown): string | undefined {
	if (value instanceof Date && !Number.isNaN(value.getTime())) {
		return value.toISOString().slice(0, 10);
	}
	const text = readText(value);
	if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return undefined;
	return text;
}

function parseHttpUrl(value: string): URL | undefined {
	try {
		const parsed = new URL(value);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			return undefined;
		}
		return parsed;
	} catch {
		return undefined;
	}
}

function resolveAvatar(avatar: string, name: string): string {
	// 同时兼容放在 public 下的本地头像与完整外链
	if (/^https?:\/\//i.test(avatar)) return avatar;
	const relative = avatar.replace(/^\/+/, "");
	const file = path.join(AVATAR_PUBLIC_DIR, relative);
	if (!existsSync(file)) {
		console.warn(
			`[friends] 找不到头像文件 public/friends/${relative}（${name}），将显示占位头像`,
		);
	}
	return url(`/friends/${relative}`);
}

function resolveCategoryIcon(raw: unknown, category: string): string {
	const icon = readText(raw);
	if (!icon) {
		console.warn(
			`[friends] 分类「${category}」缺少 icon，使用默认图标 ${DEFAULT_CATEGORY_ICON}`,
		);
		return DEFAULT_CATEGORY_ICON;
	}
	if (!ICON_NAME_PATTERN.test(icon)) {
		console.warn(
			`[friends] 分类「${category}」的图标名无效：${icon}，使用默认图标 ${DEFAULT_CATEGORY_ICON}`,
		);
		return DEFAULT_CATEGORY_ICON;
	}
	return icon;
}

function parseFriend(
	item: unknown,
	where: string,
	seenHosts: Set<string>,
): Friend | undefined {
	if (!item || typeof item !== "object") return undefined;
	const entry = item as Record<string, unknown>;
	if (entry.visible === false) return undefined;

	const name = readText(entry.name);
	const rawUrl = readText(entry.url);
	const avatar = readText(entry.avatar);
	const description = readText(entry.description);
	if (!name || !rawUrl || !avatar || !description) {
		console.warn(
			`[friends] ${where}缺少必填字段（name/url/avatar/description），已跳过`,
		);
		return undefined;
	}

	const parsedUrl = parseHttpUrl(rawUrl);
	if (!parsedUrl) {
		console.warn(`[friends] ${where}的网址无效，已跳过：${rawUrl}`);
		return undefined;
	}

	const host = parsedUrl.hostname.replace(/^www\./i, "").toLowerCase();
	if (seenHosts.has(host)) {
		console.warn(`[friends] 域名重复，已跳过：${host}（${where}：${name}）`);
		return undefined;
	}
	seenHosts.add(host);

	let feed: string | undefined;
	const rawFeed = readText(entry.feed);
	if (rawFeed) {
		const parsedFeed = parseHttpUrl(rawFeed);
		if (parsedFeed) {
			feed = parsedFeed.href;
		} else {
			console.warn(
				`[friends] ${where}「${name}」的订阅地址无效，已忽略：${rawFeed}`,
			);
		}
	}

	return {
		name,
		url: parsedUrl.href,
		avatar: resolveAvatar(avatar, name),
		description,
		feed,
		date: readDate(entry.date),
		issue: readText(entry.issue),
	};
}

export function getFriendCategories(
	raw: unknown = rawFriends,
): FriendCategory[] {
	if (!Array.isArray(raw)) {
		console.warn("[friends] 友链名单格式有误：顶层应该是一个分类列表");
		return [];
	}

	const seenHosts = new Set<string>();
	const categories: FriendCategory[] = [];

	raw.forEach((item, index) => {
		if (!item || typeof item !== "object") return;
		const entry = item as Record<string, unknown>;
		const title = readText(entry.category);
		if (!title) {
			console.warn(`[friends] 第 ${index + 1} 个分类缺少 category，已跳过`);
			return;
		}

		const icon = resolveCategoryIcon(entry.icon, title);
		if (!Array.isArray(entry.links)) {
			console.warn(`[friends] 分类「${title}」缺少 links 列表，已跳过`);
			return;
		}

		const links: Friend[] = [];
		entry.links.forEach((rawLink, linkIndex) => {
			const friend = parseFriend(
				rawLink,
				`分类「${title}」第 ${linkIndex + 1} 条`,
				seenHosts,
			);
			if (friend) links.push(friend);
		});

		// 没有任何可见友链的空分类不渲染
		if (links.length === 0) return;
		categories.push({ category: title, icon, links });
	});

	return categories;
}

export function getAllFriends(categories: FriendCategory[]): Friend[] {
	return categories.flatMap((category) => category.links);
}
