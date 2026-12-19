export const DEFAULT_LANG = "zh-CN";

export const OG_IMAGE_FORMAT = "jpeg";
export const OG_IMAGE_MIME = "image/jpeg";

export function toHtmlLang(lang?: string): string {
	return lang?.trim().replace(/_/g, "-") || DEFAULT_LANG;
}

export function toOgLocale(lang: string): string {
	const { language, region } = new Intl.Locale(lang).maximize();
	return region ? `${language}_${region}` : language;
}

export function getOgImageUrl(
	url: URL,
	site: URL,
	format = OG_IMAGE_FORMAT,
): string {
	let target = url.pathname;
	target = target.endsWith("/")
		? `${target}index.${format}`
		: `${target}.${format}`;

	if (target === `/404/index.${format}`) {
		return `${site.toString()}404.${format}`;
	}
	if (target === `/500/index.${format}`) {
		return `${site.toString()}500.${format}`;
	}

	return `${site.toString()}${target.slice(1)}`;
}