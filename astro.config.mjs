import * as fs from "node:fs";
import { fileURLToPath } from "node:url";
import { unified } from "@astrojs/markdown-remark";
import sitemap from "@astrojs/sitemap";
import svelte from "@astrojs/svelte";
import yaml from "@rollup/plugin-yaml";
import { pluginCollapsibleSections } from "@expressive-code/plugin-collapsible-sections";
import { pluginLineNumbers } from "@expressive-code/plugin-line-numbers";
import swup from "@swup/astro";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import expressiveCode from "astro-expressive-code";
import icon from "astro-icon";
import astroTakumi from "astro-takumi";
import { h } from "hastscript";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeComponents from "rehype-components"; /* Render the custom directive content */
import rehypeKatex from "rehype-katex";
import rehypeSlug from "rehype-slug";
import remarkDirective from "remark-directive"; /* Handle directives */
import remarkGithubAdmonitionsToDirectives from "remark-github-admonitions-to-directives";
import remarkMath from "remark-math";
import remarkSectionize from "remark-sectionize";
import { visit } from "unist-util-visit";
import { bannerDepthIntegration } from "./scripts/banner-depth.mjs";
import { fontSubsetIntegration } from "./scripts/subset-fonts.mjs";
import { OG_FONT_FAMILIES } from "./src/components/takumi/theme.ts";
import { expressiveCodeConfig, parallaxConfig, siteConfig } from "./src/config.ts";
import {
	CONTENT_IMAGE_AVIF_QUALITY,
	CONTENT_IMAGE_SIZES,
	CONTENT_IMAGE_WEBP_QUALITY,
	CONTENT_IMAGE_WIDTHS,
} from "./src/constants/constants.ts";
import { createOgRenderer } from "./src/og/renderer.tsx";
import { pluginCustomCopyButton } from "./src/plugins/expressive-code/custom-copy-button.js";
import { AdmonitionComponent } from "./src/plugins/rehype-component-admonition.mjs";
import { GithubCardComponent } from "./src/plugins/rehype-component-github-card.mjs";
import { parseDirectiveNode } from "./src/plugins/remark-directive-rehype.js";
import { remarkExcerpt } from "./src/plugins/remark-excerpt.js";
import { remarkReadingTime } from "./src/plugins/remark-reading-time.mjs";
import remarkResponsiveImages from "./src/plugins/remark-responsive-images.mjs";

// 未启用公式的文章保留原始美元符号和文本。
function remarkMathOptIn() {
	return (tree, file) => {
		if (file.data.astro.frontmatter.katex === true) return;
		const source = String(file);
		visit(tree, ["inlineMath", "math"], (node, index, parent) => {
			const value = source.slice(
				node.position.start.offset,
				node.position.end.offset,
			);
			const text = { type: "text", value };
			parent.children[index] =
				node.type === "math" ? { type: "paragraph", children: [text] } : text;
		});
	};
}

const readFont = (path) => {
	let cache;
	return () => (cache ??= fs.readFileSync(path));
};

const ogFonts = [
	{
		name: OG_FONT_FAMILIES[0],
		data: readFont(
			fileURLToPath(
				import.meta.resolve(
					"@fontsource-variable/google-sans-flex/files/google-sans-flex-latin-wght-normal.woff2",
				),
			),
		),
	},
	{
		name: OG_FONT_FAMILIES[1],
		data: readFont(
			fileURLToPath(
				import.meta.resolve(
					"@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
				),
			),
		),
	},
	{
		name: OG_FONT_FAMILIES[2],
		data: readFont(
			fileURLToPath(
				new URL("./src/assets/fonts/MiSansVF.ttf", import.meta.url),
			),
		),
	},
	{
		name: OG_FONT_FAMILIES[3],
		data: readFont(
			fileURLToPath(
				import.meta.resolve(
					"@fontsource-variable/cascadia-code/files/cascadia-code-latin-wght-normal.woff2",
				),
			),
		),
	},
];

// https://astro.build/config
export default defineConfig({
	site: "https://www.vacu.top/",
	base: "/",
	trailingSlash: "always",
	// 保持 v6 的 HTML 空白行为
	compressHTML: true,
	integrations: [
		// 开发启动和构建时按本地 Banner 内容复用深度图。
		bannerDepthIntegration({
			src: siteConfig.banner.src,
			enable: siteConfig.banner.enable && parallaxConfig.enable && parallaxConfig.banner.enable,
		}),
		fontSubsetIntegration(),
		swup({
			theme: false,
			animationClass: "transition-swup-", // see https://swup.js.org/options/#animationselector
			// the default value `transition-` cause transition delay
			// when the Tailwind class `transition-all` is used
			containers: ["main"],
			smoothScrolling: {
				offset: (target) =>
					Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0,
			},
			cache: true,
			preload: true,
			accessibility: true,
			updateHead: true,
			updateBodyClass: false,
			globalInstance: true,
		}),
		icon(),
		expressiveCode({
			themes: [expressiveCodeConfig.theme, expressiveCodeConfig.theme],
			plugins: [
				pluginCollapsibleSections(),
				pluginLineNumbers(),
				pluginCustomCopyButton(),
			],
			defaultProps: {
				wrap: true,
				overridesByLang: {
					shellsession: {
						showLineNumbers: false,
					},
				},
			},
			styleOverrides: {
				codeBackground: "var(--codeblock-bg)",
				borderRadius: "0.75rem",
				borderColor: "none",
				codeFontSize: "0.875rem",
				codeFontFamily:
					"'Cascadia Code Variable', 'Cascadia Code', 'MiSans VF', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
				codeLineHeight: "1.5rem",
				frames: {
					editorBackground: "var(--codeblock-bg)",
					terminalBackground: "var(--codeblock-bg)",
					terminalTitlebarBackground: "var(--codeblock-topbar-bg)",
					editorTabBarBackground: "var(--codeblock-topbar-bg)",
					editorActiveTabBackground: "none",
					editorActiveTabIndicatorBottomColor: "var(--primary)",
					editorActiveTabIndicatorTopColor: "none",
					editorTabBarBorderBottomColor: "var(--codeblock-topbar-bg)",
					terminalTitlebarBorderBottomColor: "none",
				},
				textMarkers: {
					delHue: 0,
					insHue: 180,
					markHue: 250,
				},
			},
			frames: {
				showCopyToClipboardButton: false,
			},
		}),
		svelte(),
		astroTakumi({
			options: {
				fonts: ogFonts,
				fontFamilies: [...OG_FONT_FAMILIES],
				format: "jpeg",
				quality: 82,
				verbose: true,
			},
			render: createOgRenderer({
				siteSubtitle: siteConfig.subtitle,
				bannerImagePath: fileURLToPath(
					new URL("./src/assets/images/banner.webp", import.meta.url),
				),
			}),
		}),
		sitemap(),
	],
	markdown: {
		processor: unified({
			remarkRehype: {
				footnoteBackContent(_, occurrence) {
					const icon = h("span.footnote-back-icon", { ariaHidden: "true" });
					return occurrence > 1 ? [icon, h("sup", String(occurrence))] : icon;
				},
			},
			remarkPlugins: [
				remarkMath,
				remarkMathOptIn,
				remarkReadingTime,
				remarkExcerpt,
				// 正文图片默认静态，?parallax 仅在构建时用作景深标记。
				[
					remarkResponsiveImages,
					{
						parallax: parallaxConfig.enable && parallaxConfig.article.enable,
						widths: CONTENT_IMAGE_WIDTHS,
						sizes: CONTENT_IMAGE_SIZES,
						avifQuality: CONTENT_IMAGE_AVIF_QUALITY,
						webpQuality: CONTENT_IMAGE_WEBP_QUALITY,
					},
				],
				remarkGithubAdmonitionsToDirectives,
				remarkDirective,
				remarkSectionize,
				parseDirectiveNode,
			],
			rehypePlugins: [
				() => (tree, file) => {
					if (file.data.astro.frontmatter.katex === true)
						return rehypeKatex()(tree, file);
				},
				rehypeSlug,
				[
					rehypeComponents,
					{
						components: {
							github: GithubCardComponent,
							note: (x, y) => AdmonitionComponent(x, y, "note"),
							tip: (x, y) => AdmonitionComponent(x, y, "tip"),
							important: (x, y) => AdmonitionComponent(x, y, "important"),
							caution: (x, y) => AdmonitionComponent(x, y, "caution"),
							warning: (x, y) => AdmonitionComponent(x, y, "warning"),
						},
					},
				],
				[
					rehypeAutolinkHeadings,
					{
						behavior: "append",
						properties: {
							className: ["anchor", "no-styling"],
							ariaLabel: "跳转并复制此标题的链接",
							title: "跳转并复制此标题的链接",
						},
						content: {
							type: "element",
							tagName: "span",
							properties: {
								className: ["anchor-icon"],
								ariaHidden: "true",
							},
							children: [],
						},
					},
				],
			],
		}),
	},
	vite: {
		plugins: [tailwindcss(), yaml()],
		build: {
			// 保留必要的厂商前缀
			cssTarget: [
				"chrome111",
				"edge111",
				"firefox114",
				"safari16.4",
				"ios16.4",
			],
			rollupOptions: {
				onwarn(warning, warn) {
					// temporarily suppress this warning
					if (
						warning.message.includes("is dynamically imported by") &&
						warning.message.includes("but also statically imported by")
					) {
						return;
					}
					warn(warning);
				},
			},
		},
	},
});
