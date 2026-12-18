import path from "node:path";
import type { ImageMetadata } from "astro";

// 仅匹配图片资源文件
const localImages = import.meta.glob<ImageMetadata>(
	"../**/*.{png,jpg,jpeg,webp,gif,svg,avif,PNG,JPG,JPEG,WEBP,GIF,SVG,AVIF}",
	{
		import: "default",
	},
);

/**
 * Resolve an image located under src/ to its imported metadata.
 * `src` is relative to `src/`, or to `basePath` (relative to `src/`) when provided.
 */
export async function resolveLocalImage(
	src: string,
	basePath = "/",
): Promise<ImageMetadata | undefined> {
	// TODO temporary workaround for images dynamic import
	// https://github.com/withastro/astro/issues/3373
	const normalizedPath = path
		.normalize(path.join("../", basePath, src))
		.replace(/\\/g, "/");
	const loader = localImages[normalizedPath];
	if (!loader) {
		console.error(
			`\n[ERROR] Image file not found: ${normalizedPath.replace("../", "src/")}`,
		);
		return undefined;
	}
	return await loader();
}
