import { getSortedPosts } from "@utils/content-utils";
import { escapeXml, renderFeedContent } from "@utils/feed-utils";
import { DEFAULT_LANG } from "@utils/seo-utils";
import { url } from "@utils/url-utils";
import type { APIContext } from "astro";
import { profileConfig, siteConfig } from "@/config";

export async function GET(context: APIContext) {
	const site = context.site ?? new URL("https://fuwari.vercel.app/");
	const posts = await getSortedPosts();
	const absoluteUrl = (path: string) => new URL(url(path), site).href;
	const feedUrl = absoluteUrl("/atom.xml");
	const siteUrl = absoluteUrl("/");
	const latestDate =
		posts.length > 0
			? new Date(
					Math.max(
						...posts.map((post) =>
							(post.data.updated ?? post.data.published).getTime(),
						),
					),
				)
			: new Date();

	const entries = posts
		.map((post) => {
			const postUrl = absoluteUrl(`/posts/${post.id}/`);
			const markdownUrl = absoluteUrl(`/posts/${post.id}.md`);
			const published = post.data.published.toISOString();
			const updated = (post.data.updated ?? post.data.published).toISOString();
			const tags = post.data.tags
				.map((tag) => `    <category term="${escapeXml(tag)}" />`)
				.join("\n");

			return [
				"  <entry>",
				`    <title>${escapeXml(post.data.title)}</title>`,
				`    <link rel="alternate" type="text/html" href="${escapeXml(postUrl)}" />`,
				`    <link rel="alternate" type="text/markdown" href="${escapeXml(markdownUrl)}" />`,
				`    <id>${escapeXml(postUrl)}</id>`,
				`    <published>${published}</published>`,
				`    <updated>${updated}</updated>`,
				post.data.description
					? `    <summary type="text">${escapeXml(post.data.description)}</summary>`
					: "",
				`    <content type="html">${escapeXml(renderFeedContent(post.body))}</content>`,
				`    <author><name>${escapeXml(profileConfig.name)}</name></author>`,
				tags,
				"  </entry>",
			]
				.filter(Boolean)
				.join("\n");
		})
		.join("\n");

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${DEFAULT_LANG}">
  <title>${escapeXml(siteConfig.title)}</title>
  <subtitle>${escapeXml(siteConfig.subtitle || "")}</subtitle>
  <link rel="self" type="application/atom+xml" href="${escapeXml(feedUrl)}" />
  <link rel="alternate" type="text/html" href="${escapeXml(siteUrl)}" />
  <id>${escapeXml(siteUrl)}</id>
  <updated>${latestDate.toISOString()}</updated>
  <author>
    <name>${escapeXml(profileConfig.name)}</name>
    <uri>${escapeXml(siteUrl)}</uri>
  </author>
  <rights>${escapeXml(siteConfig.title)}</rights>
${entries}
</feed>
`;

	return new Response(xml, {
		headers: {
			"Content-Type": "application/atom+xml; charset=utf-8",
		},
	});
}