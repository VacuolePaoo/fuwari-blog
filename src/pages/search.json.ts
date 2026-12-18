import { getEntry, render } from "astro:content";
import { insertMultiple, save } from "@orama/orama";
import { getSortedPosts } from "@utils/content-utils";
import { createSearchIndex } from "@utils/search";
import { getPostUrlBySlug, url } from "@utils/url-utils";
import type { APIRoute } from "astro";

export const GET: APIRoute = async () => {
	const posts = await getSortedPosts();
	const documents = await Promise.all(
		posts.map(async (post) => {
			const { title, description, tags, category } = post.data;
			const { remarkPluginFrontmatter } = await render(post);
			return {
				id: getPostUrlBySlug(post.id),
				title,
				description,
				keywords: [...tags, category].join(" "),
				body: String(remarkPluginFrontmatter.searchText ?? ""),
			};
		}),
	);
	const about = await getEntry("spec", "about");
	if (about) {
		const { remarkPluginFrontmatter } = await render(about);
		documents.push({
			id: url("/about/"),
			title: "关于",
			keywords: "",
			description: "",
			body: String(remarkPluginFrontmatter.searchText ?? ""),
		});
	}
	const db = createSearchIndex();
	await insertMultiple(db, documents);
	return Response.json(save(db));
};
