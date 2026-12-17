export const OG_FONT_FAMILIES = [
	"Google Sans Flex Variable",
	"Inter Variable",
	"MiSans VF",
	"Cascadia Code Variable",
] as const;

export const OG_FONT_STACK = {
	/** Latin glyphs use Google Sans Flex, CJK glyphs fall back to MiSans. */
	display: "Google Sans Flex Variable, MiSans VF",
} as const;

/** Mirrors the site's Tailwind font-weight tokens in global.css. */
export const OG_FONT_WEIGHT = {
	normal: 370,
	medium: 440,
	semibold: 500,
	bold: 550,
	extrabold: 600,
	black: 630,
} as const;

export function measureTitleWidth(text: string): number {
	return Array.from(text).reduce((total, char) => {
		if (char === " ") return total + 0.26;
		const isWide = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(char);
		return total + (isWide ? 1 : 0.5);
	}, 0);
}

export function fitTitleSize(
	visualWidth: number,
	sizes: readonly number[],
	maxWidth: number,
): number {
	return (
		sizes.find((size) => visualWidth * size <= maxWidth) ??
		sizes[sizes.length - 1]
	);
}