import { getAllFriends, getFriendCategories } from "@utils/friends";
import type { APIRoute } from "astro";
import { siteConfig } from "../../config";

function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

export const GET: APIRoute = () => {
	const feeds = getAllFriends(getFriendCategories()).filter((friend) =>
		Boolean(friend.feed),
	);
	const outlines = feeds
		.map(
			(friend) =>
				`      <outline type="rss" text="${escapeXml(friend.name)}" title="${escapeXml(friend.name)}" xmlUrl="${escapeXml(friend.feed ?? "")}" htmlUrl="${escapeXml(friend.url)}" />`,
		)
		.join("\n");

	const lines = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<opml version="2.0">',
		"  <head>",
		`    <title>${escapeXml(siteConfig.title)} · 友链订阅</title>`,
		"  </head>",
		"  <body>",
	];
	if (outlines) {
		lines.push(
			'    <outline text="友链" title="友链">',
			outlines,
			"    </outline>",
		);
	}
	lines.push("  </body>", "</opml>", "");

	return new Response(lines.join("\n"), {
		headers: {
			"Content-Type": "text/x-opml; charset=utf-8",
		},
	});
};
