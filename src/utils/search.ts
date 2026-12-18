import { count, create, load, search } from "@orama/orama";
import { createTokenizer } from "@orama/tokenizers/mandarin";
import { url } from "./url-utils";

const mandarin = createTokenizer();

export function createSearchIndex() {
	return create({
		schema: {
			title: "string",
			keywords: "string",
			description: "string",
			body: "string",
		} as const,
		components: {
			tokenizer: {
				...mandarin,
				tokenize(input: string, language?: string, property?: string) {
					const text = input.toLowerCase();
					const words = mandarin.tokenize(text, language);
					// Index adjacent Han pairs across word boundaries, keeping queries word-based.
					if (!property) return words;
					const tokens = new Set(words);
					for (const char of text.match(/\p{Script=Han}/gu) ?? [])
						tokens.add(char);
					for (const pair of text.matchAll(/(?=(\p{Script=Han}{2}))/gu))
						tokens.add(pair[1]);
					return [...tokens];
				},
			},
		},
	});
}

async function fetchIndex() {
	const response = await fetch(url("/search.json"));
	if (!response.ok) throw new Error(`Search index HTTP ${response.status}`);
	const db = createSearchIndex();
	load(db, await response.json());
	return db;
}

let pending: ReturnType<typeof fetchIndex> | undefined;

export async function findPosts(term: string) {
	const words = mandarin.tokenize(term.toLowerCase());
	if (!words.length) return [];
	pending ??= fetchIndex().catch((error) => {
		pending = undefined;
		throw error;
	});
	const db = await pending;
	const { hits } = await search(db, {
		term,
		boost: { title: 10, keywords: 5, description: 3 },
		limit: words.length === 1 ? 20 : count(db),
	});
	const pattern = new RegExp(
		words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"),
		"iu",
	);
	// Orama's strict mode can count multiple prefix hits for a single word.
	// Verify distinct query words across fields before limiting results.
	return hits
		.filter(({ document }) => {
			if (words.length === 1) return true;
			const text = [
				document.title,
				document.keywords,
				document.description,
				document.body,
			]
				.join(" ")
				.toLowerCase();
			return words.every((word) => text.includes(word));
		})
		.slice(0, 20)
		.map(({ id, document }) => {
			const { title, body, description, keywords } = document;
			const source =
				[description, body, keywords].find((text) => pattern.test(text)) ||
				description ||
				body;
			const start = Math.max(0, source.search(pattern) - 32);
			const excerpt =
				(start ? "…" : "") +
				source.slice(start, start + 100) +
				(source.length > start + 100 ? "…" : "");
			return {
				url: id,
				title,
				parts: excerpt.split(new RegExp(`(${pattern.source})`, "iu")),
			};
		});
}
