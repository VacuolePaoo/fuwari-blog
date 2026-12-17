import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import type { RenderFunction, RenderFunctionInput } from "astro-takumi";
import BlogPostTemplate from "../components/takumi/image/blog-post";
import SiteCard from "../components/takumi/image/site-card";

const SITE_WORDMARK = "VacuoleBlog";
const OG_WIDTH = 1200;
const OG_HEIGHT = 630;

interface OgRendererOptions {
	siteSubtitle: string;
	bannerImagePath: string;
}

async function toDataUri(source: Buffer): Promise<string> {
	const jpeg = await sharp(source, { animated: false })
		.resize(OG_WIDTH, OG_HEIGHT, { fit: "cover" })
		.jpeg({ quality: 90, mozjpeg: true })
		.toBuffer();
	return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}

export function createOgRenderer({
	siteSubtitle,
	bannerImagePath,
}: OgRendererOptions): RenderFunction {
	const tagline =
		siteSubtitle.replace(/[。．.!！]+$/u, "").trim() || siteSubtitle.trim();

	let bannerPromise: Promise<string> | undefined;
	const getBanner = () => {
		bannerPromise ??= fs.readFile(bannerImagePath).then(toDataUri);
		return bannerPromise;
	};

	const coverCache = new Map<string, Promise<string>>();
	const loadCover = (src: string, dir: URL): Promise<string> => {
		const cached = coverCache.get(src);
		if (cached) return cached;

		const promise = (async () => {
			if (src.startsWith("data:")) return src;

			let bytes: Buffer;
			if (/^https?:\/\//i.test(src)) {
				const response = await fetch(src);
				if (!response.ok) {
					throw new Error(`HTTP ${response.status} while fetching cover`);
				}
				bytes = Buffer.from(await response.arrayBuffer());
			} else {
				const relativePath = decodeURIComponent(src.replace(/^\/+/, ""));
				const filePath = fileURLToPath(new URL(relativePath, dir));
				bytes = await fs.readFile(filePath);
			}

			return toDataUri(bytes);
		})();

		coverCache.set(src, promise);
		return promise;
	};

	return async ({
		title,
		pathname,
		type,
		document,
		dir,
	}: RenderFunctionInput) => {
		const normalizedPath = pathname.replace(/\/+$/, "") || "/";
		const isArticle =
			type === "article" || normalizedPath.startsWith("/posts/");

		if (isArticle) {
			const coverSrc =
				document
					.querySelector("#post-cover img")
					?.getAttribute("src")
					?.trim() ?? "";

			let background: string;
			try {
				background = coverSrc ? await loadCover(coverSrc, dir) : await getBanner();
			} catch (error) {
				console.warn(
					`[og] Failed to load cover for ${pathname}, falling back to default banner:`,
					error,
				);
				background = await getBanner();
			}

			return <BlogPostTemplate title={title} background={background} />;
		}

		return (
			<SiteCard
				brand={SITE_WORDMARK}
				tagline={tagline}
				background={await getBanner()}
			/>
		);
	};
}