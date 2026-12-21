import type { AUTO_MODE, DARK_MODE, LIGHT_MODE } from "@constants/constants";

export type ParallaxOptions = {
	enable: boolean;
	strength: number;
	focusDepth: number;
	smoothing: number;
	trigger: "auto" | "hover" | "scroll" | "gyro";
	hoverTarget: "self" | "document";
	idle: "none" | "sway";
	zoom: "auto" | "fixed" | "none";
};

export type ParallaxConfig = {
	enable: boolean;
	banner: ParallaxOptions;
	article: ParallaxOptions;
};

export type SiteConfig = {
	title: string;
	subtitle: string;
	startDate: string;
	postWarningDays: number;

	themeColor: {
		hue: number;
		fixed: boolean;
	};
	banner: {
		enable: boolean;
		src: string;
		position?: "top" | "center" | "bottom";
		/** 首页 banner 高度（vh，桌面端生效），其他页面固定为 35vh */
		homeHeight?: number;
		/** 首页与其他页面切换时 banner 高度是否平滑过渡 */
		smoothHeightTransition?: boolean;
		credit: {
			enable: boolean;
			text: string;
			url?: string;
		};
	};
	toc: {
		enable: boolean;
		depth: 1 | 2 | 3;
	};

	favicon: Favicon[];
};

export type Favicon = {
	src: string;
	theme?: "light" | "dark";
	sizes?: string;
};

export type NavBarLink = {
	name: string;
	url: string;
	external?: boolean;
	icon?: string;
};

export type NavBarConfig = {
	brand: Pick<NavBarLink, "name" | "icon">;
	links: NavBarLink[];
	glass: boolean;
};

export type ProfileConfig = {
	avatar?: string;
	name: string;
	bio?: string;
	birthYear: number;
	links?: {
		name: string;
		url: string;
		icon: string;
	}[];
};

export type LicenseConfig = {
	enable: boolean;
	name: string;
	url: string;
};

export type FriendsConfig = {
	title: string;
};

export type LIGHT_DARK_MODE =
	| typeof LIGHT_MODE
	| typeof DARK_MODE
	| typeof AUTO_MODE;

export type BlogPostData = {
	body: string;
	title: string;
	published: Date;
	description: string;
	tags: string[];
	draft?: boolean;
	image?: string;
	category?: string;
	prevTitle?: string;
	prevSlug?: string;
	prevPublished?: Date;
	nextTitle?: string;
	nextSlug?: string;
	nextPublished?: Date;
};

export type ExpressiveCodeConfig = {
	theme: string;
};
