import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { visit } from "unist-util-visit";
import { writeDepthMap } from "../../scripts/image-depth.mjs";
import { parseImageUrl } from "../utils/image-url.ts";

const OUTPUT_URL = new URL("../../public/post-images/", import.meta.url);
const OUTPUT_DIR = fileURLToPath(OUTPUT_URL);
const URL_PREFIX = "/post-images";

// sharp 无法保留 gif 动图，svg 本身是矢量无需转码
const SKIP_FORMATS = new Set(["svg", "gif"]);
// 转码逻辑变化时递增，使旧缓存失效
const PIPELINE_VERSION = "v2";

const inflight = new Map();

async function downloadImage(src) {
	const response = await fetch(src, { signal: AbortSignal.timeout(15000) });
	if (!response.ok || !response.body)
		throw new Error(`HTTP ${response.status}`);
	const chunks = [];
	let bytes = 0;
	for await (const chunk of response.body) {
		bytes += chunk.length;
		if (bytes > 32 * 1024 * 1024) throw new Error("Image exceeds 32 MiB");
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

function escapeHtml(value) {
	return String(value)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

async function ensureVariant(buffer, format, width, quality, outFile) {
	if (fs.existsSync(outFile)) return;
	if (inflight.has(outFile)) return inflight.get(outFile);

	const task = (async () => {
		await fsp.mkdir(path.dirname(outFile), { recursive: true });
		let pipeline = sharp(buffer)
			.rotate()
			.resize({ width, withoutEnlargement: true });
		pipeline =
			format === "avif"
				? pipeline.avif({ quality })
				: pipeline.webp({ quality });
		const data = await pipeline.toBuffer();
		const tmpFile = `${outFile}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
		await fsp.writeFile(tmpFile, data);
		await fsp.rename(tmpFile, outFile);
	})().finally(() => inflight.delete(outFile));

	inflight.set(outFile, task);
	return task;
}

/**
 * 把 Markdown 正文里的本地图片转成 AVIF + WebP 双格式、多档宽度的 <picture>。
 * 图片体积小、分辨率不高时直接跳过，交由 Astro 默认管线处理。
 */
export default function remarkResponsiveImages(options = {}) {
	const widths = options.widths ?? [480, 768, 1080, 1440, 1920];
	const sizes =
		options.sizes ??
		"(min-width: 75rem) 50rem, (min-width: 64rem) calc(100vw - 25rem), (min-width: 48rem) calc(100vw - 6.5rem), calc(100vw - 3rem)";
	const avifQuality = options.avifQuality ?? 55;
	const webpQuality = options.webpQuality ?? 75;

	return async function transformer(tree, file) {
		if (!tree || !file?.path) return;
		const filePath =
			file.path instanceof URL ? fileURLToPath(file.path) : String(file.path);

		const images = [];
		const definitions = new Map();
		visit(tree, "definition", (node) => {
			if (!definitions.has(node.identifier))
				definitions.set(node.identifier, node);
		});
		visit(tree, "imageReference", (node, index, parent) => {
			const def = definitions.get(node.identifier);
			if (def && parseImageUrl(def.url).src !== def.url) {
				parent.children[index] = {
					type: "image",
					alt: node.alt,
					title: def.title,
					url: def.url,
				};
			}
		});
		visit(tree, "image", (node, index, parent) => {
			if (!parent || typeof index !== "number") return;
			if (!node.url) return;
			// Strip the authoring flag before any fetch, including static fallbacks.
			const { src, parallax: marked } = parseImageUrl(node.url);
			const parallax = marked && options.parallax !== false;
			node.url = src;
			if (/^(?:https?:)?\/\//i.test(src)) {
				if (parallax) {
					const remote = src.startsWith("//") ? `https:${src}` : src;
					images.push({
						node,
						index,
						parent,
						sourceFile: "remote",
						remote,
						parallax,
					});
				}
				return;
			}
			if (
				/^[a-z][a-z0-9+.-]*:/i.test(src) ||
				(!parallax && src.startsWith("/"))
			)
				return;

			const cleanSrc = src.split(/[?#]/)[0];
			let decodedSrc = cleanSrc;
			try {
				decodedSrc = decodeURIComponent(cleanSrc);
			} catch {}
			const sourceFile = src.startsWith("/")
				? path.resolve(OUTPUT_DIR, "..", `.${decodedSrc}`)
				: path.resolve(path.dirname(filePath), decodedSrc);
			if (!fs.existsSync(sourceFile) || !fs.statSync(sourceFile).isFile())
				return;

			images.push({ node, index, parent, sourceFile, parallax });
		});

		for (const {
			node,
			index,
			parent,
			sourceFile,
			remote,
			parallax,
		} of images) {
			try {
				const buffer = remote
					? await downloadImage(remote)
					: await fsp.readFile(sourceFile);
				const meta = await sharp(buffer).metadata();
				// 多帧动图（如动态 WebP）会被压成静态首帧，保持原样交给浏览器
				if (
					!meta.width ||
					!meta.height ||
					!meta.format ||
					SKIP_FORMATS.has(meta.format) ||
					(meta.pages ?? 1) > 1
				) {
					continue;
				}

				// EXIF 1–4 不交换宽高，5–8 需要顺时针/逆时针旋转 90°，宽高互换
				const swapped = (meta.orientation ?? 1) >= 5;
				const displayWidth = swapped ? meta.height : meta.width;
				const displayHeight = swapped ? meta.width : meta.height;
				const hashFor = (format) => {
					const quality = format === "avif" ? avifQuality : webpQuality;
					return crypto
						.createHash("sha1")
						.update(buffer)
						.update(`${format}:${quality}:${PIPELINE_VERSION}`)
						.digest("hex")
						.slice(0, 8);
				};
				const ext = path.extname(sourceFile);
				const baseName =
					path
						.basename(sourceFile, ext)
						.toLowerCase()
						.replace(/[^a-z0-9._-]+/g, "-")
						.replace(/^-+|-+$/g, "") || "image";

				let targetWidths = widths.filter((w) => w <= displayWidth);
				if (targetWidths.length === 0) targetWidths = [displayWidth];
				targetWidths = [...new Set(targetWidths)].sort((a, b) => a - b);

				const variantUrls = new Map();
				await Promise.all(
					targetWidths.flatMap((width) =>
						["avif", "webp"].map(async (format) => {
							const fileName = `${baseName}-${hashFor(format)}-${width}.${format}`;
							await ensureVariant(
								buffer,
								format,
								width,
								format === "avif" ? avifQuality : webpQuality,
								path.join(OUTPUT_DIR, fileName),
							);
							variantUrls.set(
								`${format}:${width}`,
								`${URL_PREFIX}/${fileName}`,
							);
						}),
					),
				);

				const srcsetFor = (format) =>
					targetWidths
						.map(
							(width) => `${variantUrls.get(`${format}:${width}`)} ${width}w`,
						)
						.join(", ");
				const fallbackSrc = variantUrls.get(
					`webp:${targetWidths[targetWidths.length - 1]}`,
				);
				const alt = escapeHtml(node.alt ?? "");
				const titleAttr = node.title
					? ` title="${escapeHtml(node.title)}"`
					: "";
				const sizesAttr = escapeHtml(sizes);

				const html =
					"<picture>" +
					`<source type="image/avif" srcset="${srcsetFor("avif")}" sizes="${sizesAttr}">` +
					`<img src="${fallbackSrc}" srcset="${srcsetFor("webp")}" sizes="${sizesAttr}" width="${displayWidth}" height="${displayHeight}" alt="${alt}"${titleAttr} loading="lazy" decoding="async">` +
					"</picture>";

				let value = html;
				if (parallax) {
					try {
						const depth = await writeDepthMap(buffer, OUTPUT_URL);
						value = `<post-parallax data-depth="${URL_PREFIX}/${depth}">${html}</post-parallax>`;
					} catch (error) {
						console.warn("[post-parallax] 使用静态图片", error.message);
					}
				}
				parent.children[index] = { type: "html", value };
			} catch (error) {
				if (remote) {
					console.warn(
						`[post-parallax] 远程图片处理失败，保留原图 (${error.message})`,
					);
					continue;
				}
				console.error(
					`[remark-responsive-images] 处理图片失败: ${sourceFile}`,
					error,
				);
			}
		}
	};
}
