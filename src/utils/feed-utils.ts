import MarkdownIt from "markdown-it";
import sanitizeHtml from "sanitize-html";
import { parseImageUrl } from "./image-url";

const parser = new MarkdownIt();

export function stripInvalidXmlChars(str: string): string {
	return str.replace(
		// biome-ignore lint/suspicious/noControlCharactersInRegex: https://www.w3.org/TR/xml/#charsets
		/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFDD0-\uFDEF\uFFFE\uFFFF]/g,
		"",
	);
}

export function renderFeedContent(body: string | undefined): string {
	const content = typeof body === "string" ? body : String(body || "");
	return sanitizeHtml(parser.render(stripInvalidXmlChars(content)), {
		allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img"]),
		transformTags: {
			img(tagName, attribs) {
				if (attribs.src) attribs.src = parseImageUrl(attribs.src).src;
				return { tagName, attribs };
			},
		},
	});
}

export function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}
