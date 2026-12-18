import { getCollection } from "astro:content";
import { getSortedPosts } from "@utils/content-utils";
import { formatDateToYYYYMMDD } from "@utils/date-utils";
import { DEFAULT_LANG } from "@utils/seo-utils";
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

	const sections: string[] = [
		`# ${siteConfig.title}`,
		"",
		`> ${siteConfig.subtitle}`,
		"",
		`- Site: ${absoluteUrl("/")}`,
		`- Language: ${DEFAULT_LANG}`,
		`- Index: ${absoluteUrl("/llms.txt")}`,
		"",
		"---",
		"",
	];

	for (const post of posts) {
		const meta = [
			`- URL: ${absoluteUrl(`/posts/${post.id}/`)}`,
			`- Markdown: ${absoluteUrl(`/posts/${post.id}.md`)}`,
			`- Published: ${formatDateToYYYYMMDD(post.data.published)}`,
		];
		if (post.data.updated) {
			meta.push(`- Updated: ${formatDateToYYYYMMDD(post.data.updated)}`);
		}
		if (post.data.category) {
			meta.push(`- Category: ${post.data.category}`);
		}
		if (post.data.tags.length > 0) {
			meta.push(`- Tags: ${post.data.tags.join(", ")}`);
		}
		if (post.data.description) {
			meta.push(`- Summary: ${post.data.description}`);
		}

		sections.push(
			`## ${post.data.title}`,
			"",
			...meta,
			"",
			(post.body ?? "").trim(),
			"",
			"---",
			"",
		);
	}

	if (specs.length > 0) {
		sections.push("## Pages", "");
		for (const entry of specs) {
			sections.push(
				`- URL: ${absoluteUrl(`/${entry.id}/`)}`,
				"",
				(entry.body ?? "").trim(),
				"",
				"---",
				"",
			);
		}
	}

	return new Response(sections.join("\n"), {
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
		},
	});
}