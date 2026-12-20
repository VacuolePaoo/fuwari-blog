import { isIP } from "node:net";
import { CHECKBOX_ITEMS, LIMITS } from "./constants.mjs";

function hasControlChars(value) {
	for (const char of value) {
		const code = char.codePointAt(0) ?? 0;
		if (code <= 0x1f || code === 0x7f) return true;
	}
	return false;
}

function stripComments(value) {
	return String(value ?? "").replace(/<!--[\s\S]*?-->/g, "");
}

export function normalizeLine(value) {
	return stripComments(value).replace(/\s+/g, " ").trim();
}

export function countChars(value) {
	return [...value].length;
}

export function parseIssueForm(body) {
	const lines = String(body ?? "")
		.replace(/\r\n?/g, "\n")
		.split("\n");
	const sections = new Map();
	let current = null;
	let buffer = [];

	const flush = () => {
		if (current) sections.set(current, buffer.join("\n").trim());
	};

	for (const line of lines) {
		const heading = line.match(/^###\s+(.+?)\s*$/);
		if (heading) {
			flush();
			current = heading[1].trim();
			buffer = [];
		} else if (current) {
			buffer.push(line);
		}
	}
	flush();

	const get = (...names) => {
		for (const name of names) {
			const value = stripComments(sections.get(name) ?? "").trim();
			if (!value) continue;
			return /^_no response_$/i.test(value) ? "" : value;
		}
		return "";
	};

	const declarationSection = get("确认事项");
	const checked = new Map();
	for (const line of declarationSection.split("\n")) {
		const item = line.match(/^\s*[-*]\s*\[([ xX])\]\s*(.+?)\s*$/);
		if (item) checked.set(item[2].trim(), item[1].toLowerCase() === "x");
	}
	const checkboxAliases = {
		"站点已添加本站（www.vacu.top）的友链": [
			"站点已添加本站（vacu.top）的友链",
		],
	};
	const declarations = {};
	for (const label of CHECKBOX_ITEMS) {
		const direct = checked.get(label);
		if (direct !== undefined) {
			declarations[label] = direct;
		} else {
			const aliases = checkboxAliases[label] ?? [];
			declarations[label] = aliases.some(
				(alias) => checked.get(alias) === true,
			);
		}
	}

	return {
		name: get("站点名称"),
		url: get("站点URL", "站点主页"),
		avatarUrl: get("头像直链", "头像地址"),
		description: get("简介", "一句话简介"),
		category: get("分类"),
		feedUrl: get("RSS / Atom 订阅地址"),
		backlinkUrl: get("友链页或回链地址"),
		declarations,
	};
}

function privateIpv4(address) {
	const parts = address.split(".").map(Number);
	if (parts.length !== 4 || parts.some((part) => Number.isNaN(part))) {
		return true;
	}
	const [a, b] = parts;
	return (
		a === 0 ||
		a === 10 ||
		a === 127 ||
		(a === 100 && b >= 64 && b <= 127) ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168) ||
		(a === 198 && (b === 18 || b === 19)) ||
		a >= 224
	);
}

export function isPrivateIpv6(address) {
	const value = address.toLowerCase().split("%")[0];
	if (value === "::" || value === "::1") return true;
	if (value.startsWith("::ffff:")) {
		const mapped = value.slice("::ffff:".length);
		if (mapped.includes(".")) return privateIpv4(mapped);
		const groups = mapped.split(":");
		if (groups.length === 2) {
			const high = Number.parseInt(groups[0], 16);
			const low = Number.parseInt(groups[1], 16);
			if (Number.isNaN(high) || Number.isNaN(low)) return true;
			const ipv4 = `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
			return privateIpv4(ipv4);
		}
		return true;
	}
	const first = value.split(":")[0];
	const firstNumber = Number.parseInt(first || "0", 16);
	if (Number.isNaN(firstNumber)) return true;
	return (
		(firstNumber & 0xfe00) === 0xfc00 ||
		(firstNumber & 0xffc0) === 0xfe80 ||
		(firstNumber & 0xff00) === 0xff00
	);
}

export function isPrivateIp(address) {
	const version = isIP(address);
	if (version === 4) return privateIpv4(address);
	if (version === 6) return isPrivateIpv6(address);
	return true;
}

export function isPrivateHostname(hostname) {
	const host = hostname
		.toLowerCase()
		.replace(/^\[|\]$/g, "")
		.replace(/\.$/, "");
	if (!host) return true;
	if (
		host === "localhost" ||
		host.endsWith(".localhost") ||
		host.endsWith(".local") ||
		host.endsWith(".internal")
	) {
		return true;
	}
	if (isIP(host)) return isPrivateIp(host);
	return !host.includes(".");
}

export function normalizeHostKey(hostname) {
	return hostname
		.toLowerCase()
		.replace(/^\[|\]$/g, "")
		.replace(/\.$/, "")
		.replace(/^www\./, "");
}

function parsePublicUrl(
	raw,
	{ stripTrailingSlash = false, stripHash = true } = {},
) {
	const value = String(raw ?? "").trim();
	if (!value) return { error: "地址不能为空" };
	let parsed;
	try {
		parsed = new URL(value);
	} catch {
		return { error: "网址格式不正确" };
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		return { error: "只支持 http:// 或 https:// 地址" };
	}
	if (parsed.username || parsed.password) {
		return { error: "地址中不能包含用户名或密码" };
	}
	if (isPrivateHostname(parsed.hostname)) {
		return { error: "不能使用本地、内网或非公开地址" };
	}
	if (value.length > LIMITS.URL_MAX) {
		return { error: `地址不能超过 ${LIMITS.URL_MAX} 个字符` };
	}
	if (stripHash) parsed.hash = "";
	if (stripTrailingSlash) {
		const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
		const base = `${parsed.origin}${pathname === "/" ? "" : pathname}`;
		return { url: `${base}${parsed.search}` };
	}
	return { url: parsed.href };
}

export function normalizeSiteUrl(raw) {
	const result = parsePublicUrl(raw, { stripTrailingSlash: true });
	if (result.error) throw new Error(result.error);
	return result.url;
}

export function hostKeyFromUrl(raw) {
	try {
		const parsed = new URL(raw);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
			return null;
		return normalizeHostKey(parsed.hostname);
	} catch {
		return null;
	}
}

export function validateApplication(parsed) {
	const errors = [];
	const name = normalizeLine(parsed.name);
	const description = normalizeLine(parsed.description);

	if (!name) errors.push("站点名称不能为空");
	else if (countChars(name) > LIMITS.NAME_MAX) {
		errors.push(`站点名称不能超过 ${LIMITS.NAME_MAX} 个字`);
	}
	if (hasControlChars(name)) errors.push("站点名称包含不可见控制字符");

	if (!description) errors.push("简介不能为空");
	else if (countChars(description) > LIMITS.DESCRIPTION_MAX) {
		errors.push(`简介不能超过 ${LIMITS.DESCRIPTION_MAX} 个字`);
	}
	if (hasControlChars(description)) {
		errors.push("简介包含不可见控制字符");
	}

	const site = parsePublicUrl(parsed.url, { stripTrailingSlash: true });
	if (site.error) {
		errors.push(
			parsed.url?.trim() ? `站点 URL 无效：${site.error}` : "站点 URL 不能为空",
		);
	}

	const avatar = parsePublicUrl(parsed.avatarUrl);
	if (avatar.error) {
		errors.push(
			parsed.avatarUrl?.trim()
				? `头像直链无效：${avatar.error}`
				: "头像直链不能为空",
		);
	} else if (/\.svg$/i.test(new URL(avatar.url).pathname)) {
		errors.push("头像不支持 SVG，请换成 JPG、PNG、WebP 或 GIF");
	}

	let feedUrl = "";
	if (parsed.feedUrl?.trim()) {
		const feed = parsePublicUrl(parsed.feedUrl);
		if (feed.error) errors.push(`订阅地址无效：${feed.error}`);
		else feedUrl = feed.url;
	}

	let backlinkUrl = "";
	if (parsed.backlinkUrl?.trim()) {
		const backlink = parsePublicUrl(parsed.backlinkUrl);
		if (backlink.error) errors.push(`友链页或回链地址无效：${backlink.error}`);
		else backlinkUrl = backlink.url;
	}

	for (const label of CHECKBOX_ITEMS) {
		if (parsed.declarations?.[label] !== true) {
			errors.push(`请勾选确认：${label}`);
		}
	}

	return {
		valid: errors.length === 0,
		errors,
		normalized: {
			name,
			url: site.url ?? "",
			avatarUrl: avatar.url ?? "",
			description,
			feedUrl,
			backlinkUrl,
		},
	};
}
