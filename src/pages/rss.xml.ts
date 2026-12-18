import rss from "@astrojs/rss";
import { getSortedPosts } from "@utils/content-utils";
import { renderFeedContent } from "@utils/feed-utils";
import { DEFAULT_LANG } from "@utils/seo-utils";
import { url } from "@utils/url-utils";
import type { APIContext } from "astro";
import { siteConfig } from "@/config";

export async function GET(context: APIContext) {
	const blog = await getSortedPosts();

	return rss({
		title: siteConfig.title,
		description: siteConfig.subtitle || "No description",
		site: context.site ?? "https://fuwari.vercel.app",
		items: blog.map((post) => ({
			title: post.data.title,
			pubDate: post.data.published,
			description: post.data.description || "",
			link: url(`/posts/${post.id}/`),
			content: renderFeedContent(post.body),
		})),
		customData: `<language>${DEFAULT_LANG}</language>`,
	});
}