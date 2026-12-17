import { getCollection } from "astro:content";
import { getSortedPosts } from "@utils/content-utils";
import { url } from "@utils/url-utils";
import type { APIContext } from "astro";
import { siteConfig } from "@/config";

export async function GET(context: APIContext) {
	const site = context.site ?? new URL("https://fuwari.vercel.app/");
	const absoluteUrl = (path: string) => new URL(url(path), site).href;
	const posts = await getSortedPosts();
	const specs = (await getCollection("spec")).sort((a, b) =>
		a.id.localeCompare(b.id),
	);

	const lines = [
		`# ${siteConfig.title}`,
		"",
		`> ${siteConfig.subtitle}`,
		"",
		"## Posts",
		"",
		...posts.flatMap((post) => [
			`- [${post.data.title}](${absoluteUrl(`/posts/${post.id}/`)})${post.data.description ? `: ${post.data.description}` : ""}`,
			`  - Markdown: ${absoluteUrl(`/posts/${post.id}.md`)}`,
		]),
		"",
		"## Pages",
		"",
		...specs.map((entry) => absoluteUrl(`/${entry.id}/`)),
		"",
	];

	return new Response(lines.join("\n"), {
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
		},
	});
}