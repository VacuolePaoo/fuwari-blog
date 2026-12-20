import { readFileSync } from "node:fs";
import type { Favicon } from "@/types/config.ts";

const icons: Favicon[] = [
	{
		src: "/favicon/favicon-light-32.png",
		theme: "light",
		sizes: "32x32",
	},
	{
		src: "/favicon/favicon-light-128.png",
		theme: "light",
		sizes: "128x128",
	},
	{
		src: "/favicon/favicon-light-180.png",
		theme: "light",
		sizes: "180x180",
	},
	{
		src: "/favicon/favicon-light-192.png",
		theme: "light",
		sizes: "192x192",
	},
	{
		src: "/favicon/favicon-dark-32.png",
		theme: "dark",
		sizes: "32x32",
	},
	{
		src: "/favicon/favicon-dark-128.png",
		theme: "dark",
		sizes: "128x128",
	},
	{
		src: "/favicon/favicon-dark-180.png",
		theme: "dark",
		sizes: "180x180",
	},
	{
		src: "/favicon/favicon-dark-192.png",
		theme: "dark",
		sizes: "192x192",
	},
];

// 开发时内嵌默认图标，避免预览工具跨站请求图标时被 Astro 拦截。
export const defaultFavicons = import.meta.env.DEV
	? icons.map((icon) => ({
			...icon,
			src: `data:image/png;base64,${readFileSync(`./public${icon.src}`, "base64")}`,
		}))
	: icons;
