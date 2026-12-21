import assert from "node:assert/strict";
import test from "node:test";
import remarkResponsiveImages from "../src/plugins/remark-responsive-images.mjs";
import { parseImageUrl } from "../src/utils/image-url.ts";

test("disabled article parallax strips the flag without fetching the image", async (t) => {
	const fetch = t.mock.method(globalThis, "fetch", () => {
		throw new Error("unexpected fetch");
	});
	const image = { type: "image", url: "https://cdn.test/a?parallax&size=1" };
	await remarkResponsiveImages({ parallax: false })(
		{ type: "root", children: [image] },
		{ path: "article.md" },
	);
	assert.equal(fetch.mock.callCount(), 0);
	assert.equal(image.url, "https://cdn.test/a?size=1");
});

test("parallax is opt-in and leaves unrelated URL bytes intact", () => {
	for (const src of [
		"./photo.jpg",
		"/img.jpg?x=parallax#?parallax",
		"//cdn.test/x?parallaxMode=1",
		"data:image/svg+xml,?parallax",
	]) {
		assert.deepEqual(parseImageUrl(src), { src, parallax: false });
	}
	assert.deepEqual(parseImageUrl("./photo.jpg?parallax#part"), {
		src: "./photo.jpg#part",
		parallax: true,
	});
	assert.deepEqual(parseImageUrl("./photo.jpg?parallax=false"), {
		src: "./photo.jpg",
		parallax: false,
	});
});

test("remote downloads and fallback URLs omit the flag, including reference images", async (t) => {
	const requests = [];
	t.mock.method(globalThis, "fetch", async (url) => {
		requests.push(url);
		return new Response(null, { status: 404 });
	});
	t.mock.method(console, "warn", () => {});
	const tree = {
		type: "root",
		children: [
			{
				type: "image",
				url: "https://cdn.test/a?size=1&parallax&sig=a%2Fb+c%20d#crop",
			},
			{ type: "image", url: "https://cdn.test/plain" },
			{ type: "imageReference", identifier: "ref" },
			{
				type: "definition",
				identifier: "ref",
				url: "//cdn.test/b?parallax&size=2",
			},
		],
	};
	await remarkResponsiveImages()(tree, { path: "article.md" });
	assert.deepEqual(requests, [
		"https://cdn.test/a?size=1&sig=a%2Fb+c%20d#crop",
		"https://cdn.test/b?size=2",
	]);
	assert.equal(tree.children[0].url, requests[0]);
	assert.equal(tree.children[2].url, "//cdn.test/b?size=2");
});
