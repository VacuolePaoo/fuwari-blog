const OG_LOCALES: Record<string, string> = {
	en: "en_US",
	zh: "zh_CN",
	zh_CN: "zh_CN",
	zh_TW: "zh_TW",
	ja: "ja_JP",
	ko: "ko_KR",
	es: "es_ES",
	th: "th_TH",
	vi: "vi_VN",
	tr: "tr_TR",
	id: "id_ID",
};

export function toHtmlLang(lang: string): string {
	return lang.trim().replace(/_/g, "-");
}

export function toOgLocale(lang: string): string {
	const normalized = lang.trim().replace(/-/g, "_");
	const exact = Object.entries(OG_LOCALES).find(
		([key]) => key.toLowerCase() === normalized.toLowerCase(),
	);
	if (exact) return exact[1];

	const [base, region] = normalized.split("_");
	const mapped = OG_LOCALES[base?.toLowerCase() ?? ""];
	if (mapped && !region) return mapped;
	if (base && region) return `${base.toLowerCase()}_${region.toUpperCase()}`;
	return mapped ?? normalized;
}

export function getOgImageUrl(
	url: URL,
	site: URL,
	format = "png",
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