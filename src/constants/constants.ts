export const PAGE_SIZE = 8;

export const LIGHT_MODE = "light",
	DARK_MODE = "dark",
	AUTO_MODE = "auto";
export const DEFAULT_THEME = AUTO_MODE;

// Banner height unit: vh
// 其他页面的 banner 高度固定为 35vh，不对外暴露配置；首页高度由 siteConfig.banner.homeHeight 单独设置
export const BANNER_HEIGHT = 35;
export const BANNER_HEIGHT_EXTEND = 30;
export const BANNER_HEIGHT_HOME = BANNER_HEIGHT + BANNER_HEIGHT_EXTEND;

export function resolveBannerHeights(homeHeight?: number) {
	const configuredHeight = homeHeight ?? BANNER_HEIGHT_HOME;
	const resolvedHomeHeight = Number.isFinite(configuredHeight)
		? Math.max(BANNER_HEIGHT, configuredHeight)
		: BANNER_HEIGHT_HOME;
	return {
		homeHeight: resolvedHomeHeight,
		extend: resolvedHomeHeight - BANNER_HEIGHT,
	};
}

// The height the main panel overlaps the banner, unit: rem
export const MAIN_PANEL_OVERLAPS_BANNER_HEIGHT = 3.5;

// Banner responsive image settings
export const BANNER_IMAGE_WIDTH = 1920;
export const BANNER_IMAGE_WIDTHS = [640, 960, 1280, 1360, 1440, 1600, 1760, 1920, 2560];
export const BANNER_IMAGE_SIZES = "100vw";
export const BANNER_IMAGE_QUALITY = 60;

// Article content image (cover & markdown inline) responsive settings
export const CONTENT_IMAGE_WIDTH = 1080;
export const CONTENT_IMAGE_WIDTHS = [480, 768, 1080, 1440, 1920];
export const CONTENT_IMAGE_SIZES = "(min-width: 75rem) 50rem, (min-width: 64rem) calc(100vw - 25rem), (min-width: 48rem) calc(100vw - 6.5rem), calc(100vw - 3rem)";
export const CONTENT_IMAGE_AVIF_QUALITY = 55;
export const CONTENT_IMAGE_WEBP_QUALITY = 75;

// Page width: rem
export const PAGE_WIDTH = 75;
