import { getSortedPosts } from "@utils/content-utils";
import type { APIRoute } from "astro";

export async function getStaticPaths() {
	const posts = await getSortedPosts();
	return posts.map((post) => ({
		params: { slug: post.id },
		props: { body: post.body ?? "" },
	}));
}

export const GET: APIRoute = ({ props }) => {
	const { body } = props as { body: string };
	return new Response(body, {
		headers: {
			"Content-Type": "text/markdown; charset=utf-8",
			"X-Content-Type-Options": "nosniff",
		},
	});
};