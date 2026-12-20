import type {
	ExpressiveCodeConfig,
	FriendsConfig,
	LicenseConfig,
	NavBarConfig,
	ProfileConfig,
	SiteConfig,
} from "./types/config";

export const siteConfig: SiteConfig = {
	title: "液泡",
	subtitle: "记录所思所想，渴望与你共鸣。",
	startDate: "2025-08-01", // 站点开始运营的日期（YYYY-MM-DD）
	postWarningDays: 180, // 距上次更新（未更新则按发布日期）满多少天显示时效性提示，设为 0 关闭
	themeColor: {
		hue: 70, // Default hue for the theme color, from 0 to 360. e.g. red: 0, teal: 200, cyan: 250, pink: 345
		fixed: true, // Hide the theme color picker for visitors
	},
	banner: {
		enable: true,
		src: "assets/images/banner.webp", // Relative to the /src directory. Relative to the /public directory if it starts with '/'
		position: "center", // Equivalent to object-position, only supports 'top', 'center', 'bottom'. 'center' by default
		homeHeight: 65, // 首页 banner 高度（vh，桌面端生效），其他页面固定为 35vh，不可配置
		smoothHeightTransition: false, // 首页与其他页面切换时是否平滑过渡 banner 高度；false 为直接切换
		credit: {
			enable: false, // Display the credit text of the banner image
			text: "", // Credit text to be displayed
			url: "", // (Optional) URL link to the original artwork or artist's page
		},
	},
	toc: {
		enable: true, // Display the table of contents card in the post sidebar
		depth: 2, // Maximum heading depth to show in the table, from 1 to 3
	},
	favicon: [
		// Leave this array empty to use the default favicon
		// {
		//   src: '/favicon/icon.png',    // Path of the favicon, relative to the /public directory
		//   theme: 'light',              // (Optional) Either 'light' or 'dark', set only if you have different favicons for light and dark mode
		//   sizes: '32x32',              // (Optional) Size of the favicon, set only if you have favicons of different sizes
		// }
	],
};

export const navBarConfig: NavBarConfig = {
	brand: {
		name: "液泡部落格", // 导航栏左侧名称，独立于站点标题
		// icon: "tabler:mood-sing",
	},
	links: [
		{
			name: "归档",
			url: "/archive/",
			icon: "tabler:archive",
		},
		{
			name: "友链",
			url: "/friends/",
			icon: "tabler:friends",
		},
		{
			name: "关于",
			url: "/about/",
			icon: "tabler:lego",
		},
	],
	glass: false, // 导航栏毛玻璃样式
};

export const profileConfig: ProfileConfig = {
	avatar: "assets/images/avatar.jpg", // Relative to the /src directory. Relative to the /public directory if it starts with '/'
	name: "VacuolePao",
	bio: "一介书生，三尺微命。",
	birthYear: 2009,
	links: [
		{
			name: "GitHub",
			icon: "fa7-brands:github",
			url: "https://github.com/vacuolepaoo",
		},
		{
			name: "BiliBili",
			icon: "fa7-brands:bilibili",
			url: "https://store.steampowered.com",
		},
		{
			name: "Discord",
			icon: "fa7-brands:discord",
			url: "https://dc.vacu.top/",
		},
	],
};

export const licenseConfig: LicenseConfig = {
	enable: true,
	name: "CC BY-NC-SA 4.0",
	url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
};

export const friendsConfig: FriendsConfig = {
	title: "友链",
};

export const expressiveCodeConfig: ExpressiveCodeConfig = {
	// Note: Some styles (such as background color) are being overridden, see the astro.config.mjs file.
	// Please select a dark theme, as this blog theme currently only supports dark background color
	theme: "github-dark",
};
