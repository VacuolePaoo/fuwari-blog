import { getCollection } from "astro:content";
import { getSortedPosts } from "@utils/content-utils";
import { url } from "@utils/url-utils";
import type { APIContext } from "astro";
import { friendsConfig, siteConfig } from "@/config";

export async function GET(context: APIContext) {
	const site = context.site ?? new URL("https://www.vacu.top/");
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
		`- [归档](${absoluteUrl("/archive/")})`,
		...specs.map((entry) => {
			const name =
				entry.id === "friends"
					? friendsConfig.title
					: entry.id === "about"
						? "关于"
						: entry.id;
			return `- [${name}](${absoluteUrl(`/${entry.id}/`)})`;
		}),
		"",
	];

	return new Response(lines.join("\n"), {
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
		},
	});
}
