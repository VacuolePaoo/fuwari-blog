import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseDocument } from "yaml";
import { FRIENDS_YAML_PATH, LIMITS } from "./constants.mjs";
import { hostKeyFromUrl, normalizeSiteUrl } from "./issue-form.mjs";

const REPO_ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);
const ICON_PATTERN = /^[a-z0-9-]+:[a-z0-9-]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isNonEmptyString(value) {
	return typeof value === "string" && value.trim().length > 0;
}

function checkHttpUrl(value) {
	try {
		const url = new URL(value);
		return url.protocol === "http:" || url.protocol === "https:";
	} catch {
		return false;
	}
}

export function validateFriendsYaml(yamlText, { avatarExists } = {}) {
	const errors = [];
	const doc = parseDocument(yamlText);
	if (doc.errors.length > 0) {
		return [`YAML 解析失败：${doc.errors[0].message}`];
	}
	const data = doc.toJSON();
	if (!Array.isArray(data)) return ["顶层必须是分类列表"];
	if (data.length === 0) return [];

	const seenCategories = new Set();
	const seenHosts = new Map();
	data.forEach((category, categoryIndex) => {
		const where = `第 ${categoryIndex + 1} 个分类`;
		if (!category || typeof category !== "object") {
			errors.push(`${where} 必须是对象`);
			return;
		}
		if (!isNonEmptyString(category.category)) {
			errors.push(`${where} 缺少 category`);
		} else {
			if (seenCategories.has(category.category)) {
				errors.push(`分类名称重复：${category.category}`);
			}
			seenCategories.add(category.category);
		}
		if (!isNonEmptyString(category.icon) || !ICON_PATTERN.test(category.icon)) {
			errors.push(`${where} 的 icon 必须是 Iconify 图标名，如 tabler:coffee`);
		}
		if (!Array.isArray(category.links)) {
			errors.push(`${where} 的 links 必须是列表`);
			return;
		}
		category.links.forEach((entry, entryIndex) => {
			const label = `${where} links[${entryIndex}]`;
			if (!entry || typeof entry !== "object") {
				errors.push(`${label} 必须是对象`);
				return;
			}
			for (const field of ["name", "url", "avatar", "description"]) {
				if (!isNonEmptyString(entry[field])) {
					errors.push(`${label} 缺少 ${field}`);
				}
			}
			if (isNonEmptyString(entry.name)) {
				if ([...entry.name.trim()].length > LIMITS.NAME_MAX) {
					errors.push(`${label} 的 name 超过 ${LIMITS.NAME_MAX} 个字`);
				}
			}
			if (isNonEmptyString(entry.description)) {
				if ([...entry.description.trim()].length > LIMITS.DESCRIPTION_MAX) {
					errors.push(
						`${label} 的 description 超过 ${LIMITS.DESCRIPTION_MAX} 个字`,
					);
				}
			}
			if (isNonEmptyString(entry.url)) {
				if (!checkHttpUrl(entry.url)) {
					errors.push(`${label} 的 url 必须是 http(s) 地址`);
				} else {
					try {
						const normalized = normalizeSiteUrl(entry.url);
						if (normalized !== entry.url) {
							errors.push(
								`${label} 的 url 应规范为 ${normalized}（结尾不带斜杠）`,
							);
						}
					} catch (error) {
						errors.push(`${label} 的 url 无效：${error.message}`);
					}
					const host = hostKeyFromUrl(entry.url);
					if (host) {
						const previous = seenHosts.get(host);
						if (previous) {
							errors.push(`${label} 的域名 ${host} 与「${previous}」重复`);
						} else {
							seenHosts.set(host, entry.name || label);
						}
					}
				}
			}
			if (isNonEmptyString(entry.avatar)) {
				if (checkHttpUrl(entry.avatar)) {
					// 外链头像不检查本地文件
				} else if (entry.avatar.startsWith("/")) {
					errors.push(
						`${label} 的 avatar 请写相对 public/friends/ 的路径，如 avatars/xx.webp`,
					);
				} else if (typeof avatarExists === "function") {
					const relative = path.join("public/friends", entry.avatar);
					if (!avatarExists(relative)) {
						errors.push(`${label} 的头像文件不存在：${relative}`);
					}
				}
			}
			if (entry.feed !== undefined) {
				if (!isNonEmptyString(entry.feed) || !checkHttpUrl(entry.feed)) {
					errors.push(`${label} 的 feed 必须是有效的 http(s) 地址`);
				}
			}
			if (entry.date !== undefined) {
				if (!isNonEmptyString(entry.date) || !DATE_PATTERN.test(entry.date)) {
					errors.push(`${label} 的 date 必须是 YYYY-MM-DD`);
				}
			}
			if (entry.issue !== undefined) {
				if (!isNonEmptyString(entry.issue) || !checkHttpUrl(entry.issue)) {
					errors.push(`${label} 的 issue 必须是 http(s) 地址`);
				}
			}
			if (entry.visible !== undefined && typeof entry.visible !== "boolean") {
				errors.push(`${label} 的 visible 必须是布尔值`);
			}
		});
	});
	return errors;
}

function main() {
	const yamlPath = path.join(REPO_ROOT, FRIENDS_YAML_PATH);
	const yamlText = fs.readFileSync(yamlPath, "utf8");
	const errors = validateFriendsYaml(yamlText, {
		avatarExists: (relativePath) =>
			fs.existsSync(path.join(REPO_ROOT, relativePath)),
	});
	if (errors.length > 0) {
		console.error(`友链 YAML 校验失败（${errors.length} 项）：`);
		for (const error of errors) console.error(`- ${error}`);
		process.exitCode = 1;
		return;
	}
	console.log("友链 YAML 校验通过。");
}

const isEntrypoint =
	process.argv[1] &&
	pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) main();
