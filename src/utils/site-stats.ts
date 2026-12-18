import { getCollection, render } from "astro:content";
import { mondayOf } from "./site-status";

async function collectStats() {
	const posts = await getCollection("posts", ({ data }) => !data.draft);
	const weekly: Record<string, number> = {};
	let words = 0;
	for (const post of posts) {
		const week = mondayOf(post.data.published);
		weekly[week] = (weekly[week] ?? 0) + 1;
		const { remarkPluginFrontmatter } = await render(post);
		words += Number(remarkPluginFrontmatter.words ?? 0);
	}
	return { count: posts.length, words, weekly };
}

// All statically rendered pages share the same article collection.
let cached: ReturnType<typeof collectStats> | undefined;
export function getSiteStats() {
	if (import.meta.env.DEV) return collectStats();
	cached ??= collectStats();
	return cached;
}
