import { lookup } from "node:dns/promises";
import sharp from "sharp";
import { LIMITS } from "./constants.mjs";
import { isPrivateHostname, isPrivateIp } from "./issue-form.mjs";

const USER_AGENT = "VacuoleBlog-Friends-Check/1.0";
const ALLOWED_AVATAR_FORMATS = new Set(["jpeg", "png", "webp", "gif"]);

export function formatError(error) {
	if (error?.name === "TimeoutError" || error?.name === "AbortError") {
		return "请求超时";
	}
	const message = String(error?.message ?? error ?? "未知错误");
	return message.replace(/\s+/g, " ").slice(0, 180);
}

async function assertPublicTarget(url) {
	if (url.protocol !== "http:" && url.protocol !== "https:") {
		throw new Error("只允许访问 http:// 或 https:// 地址");
	}
	if (url.username || url.password) {
		throw new Error("地址中不能包含用户名或密码");
	}
	if (isPrivateHostname(url.hostname)) {
		throw new Error("拒绝访问本地或内网地址");
	}
	const hostname = url.hostname.replace(/^\[|\]$/g, "");
	let addresses;
	try {
		addresses = await lookup(hostname, { all: true, verbatim: true });
	} catch {
		throw new Error("域名解析失败");
	}
	if (
		addresses.length === 0 ||
		addresses.some((item) => isPrivateIp(item.address))
	) {
		throw new Error("域名指向本地或内网地址，已拒绝访问");
	}
}

export async function safeFetchBuffer(
	rawUrl,
	{
		maxBytes = LIMITS.PAGE_MAX_BYTES,
		timeoutMs = LIMITS.FETCH_TIMEOUT_MS,
		maxRedirects = LIMITS.MAX_REDIRECTS,
		headers = {},
		rejectOverflow = false,
	} = {},
) {
	let currentUrl;
	try {
		currentUrl = new URL(rawUrl);
	} catch {
		throw new Error("网址格式不正确");
	}

	for (let redirect = 0; redirect <= maxRedirects; redirect++) {
		await assertPublicTarget(currentUrl);
		const response = await fetch(currentUrl, {
			redirect: "manual",
			signal: AbortSignal.timeout(timeoutMs),
			headers: {
				"user-agent": USER_AGENT,
				accept: "*/*",
				...headers,
			},
		});

		if ([301, 302, 303, 307, 308].includes(response.status)) {
			const location = response.headers.get("location");
			await response.body?.cancel();
			if (!location) throw new Error("重定向缺少目标地址");
			if (redirect === maxRedirects) throw new Error("重定向次数过多");
			currentUrl = new URL(location, currentUrl);
			continue;
		}

		const declaredLength = Number(response.headers.get("content-length") ?? 0);
		if (rejectOverflow && declaredLength > maxBytes) {
			await response.body?.cancel();
			throw new Error("内容体积超过限制");
		}

		const chunks = [];
		let total = 0;
		if (response.body) {
			const reader = response.body.getReader();
			try {
				while (true) {
					const { done, value } = await reader.read();
					if (done) break;
					const previous = total;
					total += value.byteLength;
					if (total > maxBytes) {
						if (rejectOverflow) {
							await reader.cancel();
							throw new Error("内容体积超过限制");
						}
						const remaining = maxBytes - previous;
						if (remaining > 0) {
							chunks.push(Buffer.from(value.subarray(0, remaining)));
						}
						await reader.cancel();
						break;
					}
					chunks.push(Buffer.from(value));
				}
			} finally {
				reader.releaseLock();
			}
		}

		return {
			status: response.status,
			ok: response.ok,
			contentType: response.headers.get("content-type") ?? "",
			finalUrl: currentUrl.href,
			buffer: Buffer.concat(chunks),
		};
	}
	throw new Error("重定向次数过多");
}

export async function fetchPage(url) {
	const response = await safeFetchBuffer(url, {
		maxBytes: LIMITS.PAGE_MAX_BYTES,
		rejectOverflow: false,
		headers: {
			accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
		},
	});
	return {
		...response,
		text: response.buffer.toString("utf8"),
	};
}

export async function checkFeedUrl(url) {
	try {
		const response = await safeFetchBuffer(url, {
			maxBytes: LIMITS.FEED_MAX_BYTES,
			rejectOverflow: false,
			headers: {
				accept:
					"application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
			},
		});
		if (!response.ok) {
			const level =
				response.status === 403 || response.status === 429 ? "warn" : "fail";
			return {
				level,
				detail: `订阅地址返回 HTTP ${response.status}`,
			};
		}
		const head = response.buffer
			.toString("utf8")
			.trimStart()
			.slice(0, 4000)
			.toLowerCase();
		const looksLikeFeed =
			/<(rss|feed|rdf:rdf)[\s>]/.test(head) ||
			/(rss|atom|xml)/.test(response.contentType.toLowerCase());
		return looksLikeFeed
			? {
					level: "pass",
					detail: `订阅地址可访问（HTTP ${response.status}）`,
				}
			: {
					level: "warn",
					detail: "内容不像 RSS / Atom，请站长确认",
				};
	} catch (error) {
		return {
			level: "warn",
			detail: `无法检查订阅地址：${formatError(error)}`,
		};
	}
}

export async function inspectAvatarBuffer(buffer) {
	let metadata;
	try {
		metadata = await sharp(buffer, {
			failOn: "error",
			limitInputPixels: 40_000_000,
		}).metadata();
	} catch {
		throw new Error("文件不是可解析的图片");
	}
	const format = metadata.format;
	if (!format || !ALLOWED_AVATAR_FORMATS.has(format)) {
		throw new Error("头像仅支持 JPG、PNG、WebP 或 GIF，不支持 SVG 等格式");
	}
	const width = metadata.width ?? 0;
	const height = metadata.height ?? 0;
	if (
		width < LIMITS.AVATAR_MIN_SIDE ||
		height < LIMITS.AVATAR_MIN_SIDE ||
		width > LIMITS.AVATAR_MAX_SIDE ||
		height > LIMITS.AVATAR_MAX_SIDE
	) {
		throw new Error(
			`头像尺寸需在 ${LIMITS.AVATAR_MIN_SIDE}–${LIMITS.AVATAR_MAX_SIDE} 像素之间`,
		);
	}
	return { format, width, height, square: width === height };
}

export async function inspectAvatarUrl(url) {
	try {
		const response = await safeFetchBuffer(url, {
			maxBytes: LIMITS.AVATAR_MAX_BYTES,
			rejectOverflow: true,
			headers: {
				accept:
					"image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
			},
		});
		if (!response.ok) {
			return {
				level: "fail",
				detail: `头像地址返回 HTTP ${response.status}`,
			};
		}
		const contentType = response.contentType.split(";")[0].trim().toLowerCase();
		if (contentType === "image/svg+xml") {
			return { level: "fail", detail: "头像不支持 SVG" };
		}
		const info = await inspectAvatarBuffer(response.buffer);
		if (!info.square) {
			return {
				level: "warn",
				detail: `头像可访问（${info.width}×${info.height}），收录时会居中裁切`,
			};
		}
		return {
			level: "pass",
			detail: `头像可访问（${info.width}×${info.height}，${info.format.toUpperCase()}）`,
		};
	} catch (error) {
		return {
			level: "fail",
			detail: `头像检查失败：${formatError(error)}`,
		};
	}
}

export async function convertAvatarBuffer(buffer) {
	const info = await inspectAvatarBuffer(buffer);
	const output = await sharp(buffer, {
		failOn: "error",
		limitInputPixels: 40_000_000,
	})
		.rotate()
		.resize(256, 256, { fit: "cover", position: "center" })
		.webp({ quality: 85 })
		.toBuffer();
	return { buffer: output, sourceFormat: info.format };
}

export async function downloadAvatarWebp(url) {
	let response;
	try {
		response = await safeFetchBuffer(url, {
			maxBytes: LIMITS.AVATAR_MAX_BYTES,
			rejectOverflow: true,
			headers: {
				accept:
					"image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
			},
		});
	} catch (error) {
		throw new Error(`无法下载头像：${formatError(error)}`);
	}
	if (!response.ok) {
		throw new Error(`头像地址返回 HTTP ${response.status}`);
	}
	const contentType = response.contentType.split(";")[0].trim().toLowerCase();
	if (contentType === "image/svg+xml") {
		throw new Error("头像不支持 SVG");
	}
	if (contentType && !contentType.startsWith("image/")) {
		throw new Error("头像地址返回的不是图片");
	}
	return convertAvatarBuffer(response.buffer);
}
