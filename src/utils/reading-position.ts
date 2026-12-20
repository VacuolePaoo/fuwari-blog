import type { Swup } from "@swup/astro/client";
import { waitForLayoutTransition } from "./footer";
import { showNavbarNotice } from "./navbar-notice";

export function setupReadingPosition(swup: Swup) {
	let article: HTMLElement | null = null;
	let key = "";
	let timer = 0;
	let revision = 0;

	function save() {
		clearTimeout(timer);
		if (!article?.isConnected) return;
		const { top, bottom, height } = article.getBoundingClientRect();
		try {
			if (top >= -64 || bottom <= window.innerHeight + 16) {
				localStorage.removeItem(key);
			} else {
				// 相对正文保存，适应不同屏宽和封面高度。
				localStorage.setItem(key, String(-top / height));
			}
		} catch {
			// 禁用本地存储时仍可正常阅读。
		}
	}

	function leave() {
		revision++;
		save();
		article = null;
	}

	async function enter() {
		const token = ++revision;
		const content = document.querySelector<HTMLElement>(
			"#post-container .markdown-content",
		);
		if (!content) return;
		const initialY = window.scrollY;
		// 等字体及入场位移稳定，避免把动画中的偏移量算进阅读位置。
		await Promise.allSettled([
			document.fonts.ready,
			waitForLayoutTransition(),
			...content.getAnimations().map((a) => a.finished),
		]);
		if (token !== revision || !content.isConnected) return;
		article = content;
		key = `reading:${location.pathname}`;
		if (location.hash || Math.abs(window.scrollY - initialY) > 8) return;
		let position: number;
		try {
			position = Number(localStorage.getItem(key));
		} catch {
			return;
		}
		if (!(position > 0 && position < 1)) return;
		const { top, height } = content.getBoundingClientRect();
		if (height * (1 - position) <= window.innerHeight) return;
		window.scrollTo({
			top: window.scrollY + top + height * position,
			behavior: "instant",
		});
		// 让导航栏先同步滚动状态。
		requestAnimationFrame(() => {
			if (token === revision && !location.hash) {
				void showNavbarNotice({ message: "已恢复上次阅读位置" });
			}
		});
	}

	window.addEventListener(
		"scroll",
		() => {
			if (!article) return;
			clearTimeout(timer);
			timer = window.setTimeout(save, 200);
		},
		{ passive: true },
	);
	window.addEventListener("pagehide", leave);
	window.addEventListener("pageshow", () => void enter());
	if (document.readyState === "complete") void enter();
	swup.hooks.on("visit:start", leave);
	swup.hooks.on("visit:end", () => {
		void enter();
	});
	swup.hooks.on("visit:abort", () => {
		void enter();
	});
}
