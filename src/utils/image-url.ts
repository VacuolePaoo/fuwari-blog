/** Preserve the original encoding and order of signed CDN parameters. */
export function parseImageUrl(src: string) {
	const hash = src.indexOf("#");
	const beforeHash = hash < 0 ? src : src.slice(0, hash);
	const query = beforeHash.indexOf("?");
	if (query < 0 || /^data:/i.test(src)) return { src, parallax: false };

	let parallax = false;
	const params = beforeHash
		.slice(query + 1)
		.split("&")
		.filter((part) => {
			const [key, value = ""] = part.split("=");
			if (key !== "parallax") return true;
			parallax = value === "" || value === "true" || value === "1";
			return false;
		});
	return {
		src:
			beforeHash.slice(0, query) +
			(params.length ? `?${params.join("&")}` : "") +
			src.slice(beforeHash.length),
		parallax,
	};
}
