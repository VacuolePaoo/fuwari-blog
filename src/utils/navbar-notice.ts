export interface NavbarNoticeOptions {
	message: string;
	/** 正文停留时间（毫秒），不含导航栏和覆盖层的进出动画。 */
	duration?: number;
	/** 通知结束后在新标签页打开的地址。 */
	url?: string;
	/** 仅在用户点击时打开，与自动跳转 url 独立。 */
	linkTitle?: string;
	linkUrl?: string;
	rainbow?: boolean;
}

export function shouldHideNavbar(navbar: HTMLElement): boolean {
	const grid = document.getElementById("main-grid");
	return (
		!!grid &&
		window.scrollY > 0 &&
		grid.getBoundingClientRect().top <= navbar.offsetHeight
	);
}

const wait = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

async function moveNavbar(navbar: HTMLElement, phase: "enter" | "exit") {
	navbar.dataset.notifying = phase;
	await Promise.allSettled(navbar.getAnimations().map((a) => a.finished));
}

// 普通反馈顺序播放，自动跳转不排队，避免操作结束后意外打开新页面。
let pending: Promise<void> | undefined;
export function showNavbarNotice(options: NavbarNoticeOptions) {
	if (pending && options.url) return Promise.resolve("busy" as const);
	const result = pending
		? pending.then(() => playNotice(options))
		: playNotice(options);
	const done = result.then(
		() => {},
		() => {},
	);
	pending = done;
	void done.then(() => {
		if (pending === done) pending = undefined;
	});
	return result;
}

async function playNotice({
	message,
	duration = 2000,
	url,
	linkTitle,
	linkUrl,
	rainbow = false,
}: NavbarNoticeOptions): Promise<"done" | "busy" | "blocked" | "unavailable"> {
	const navbar = document.getElementById("navbar-wrapper");
	const controls = document.getElementById("navbar-controls");
	const notice = document.getElementById("navbar-notice");
	const progress = document.getElementById("navbar-notice-progress");
	const text = document.getElementById("navbar-notice-text");
	const status = document.getElementById("navbar-status");
	if (!navbar || !controls || !notice || !progress || !text || !status) {
		return "unavailable";
	}
	if (navbar.hasAttribute("data-notifying")) return "busy";

	const hidden =
		navbar.classList.contains("navbar-hidden") || shouldHideNavbar(navbar);
	const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
	const wipe = (direction: "normal" | "reverse") => {
		const timing = {
			duration: 280,
			easing: "cubic-bezier(0.45, 0, 0.55, 1)",
			direction,
		};
		// 边缘接近文字时再开始渐显，反向播放时文字会先淡出。
		return Promise.all([
			notice.animate(
				[{ clipPath: "inset(0 0 100%)" }, { clipPath: "inset(0)" }],
				timing,
			).finished,
			text.animate(
				[{ opacity: 0 }, { opacity: 0, offset: 0.38 }, { opacity: 1 }],
				timing,
			).finished,
		]);
	};
	const hold = Number.isFinite(duration) ? Math.max(0, duration) : 2000;
	navbar.dataset.notifying = "active";
	navbar.classList.remove("navbar-hidden");
	controls.inert = true;
	try {
		if (hidden) {
			await moveNavbar(navbar, "enter");
			navbar.dataset.notifying = "active";
			if (!reduced) await wait(120);
		}
		notice.toggleAttribute("data-rainbow", rainbow);
		text.textContent = status.textContent = message;
		if (linkTitle && linkUrl) {
			const link = document.createElement("a");
			link.href = linkUrl;
			link.target = "_blank";
			link.rel = "noopener noreferrer";
			link.textContent = linkTitle;
			text.append(" ", link);
		}
		notice.hidden = false;
		if (reduced) {
			await wait(hold);
		} else {
			await wipe("normal");
			await progress.animate(
				[{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
				{ duration: hold, fill: "forwards" },
			).finished;
			await wipe("reverse");
		}
		notice.hidden = true;
		if (shouldHideNavbar(navbar)) await moveNavbar(navbar, "exit");
	} finally {
		notice.hidden = true;
		notice.removeAttribute("data-rainbow");
		for (const animation of progress.getAnimations()) animation.cancel();
		text.textContent = status.textContent = "";
		controls.inert = false;
		navbar.classList.toggle("navbar-hidden", shouldHideNavbar(navbar));
		delete navbar.dataset.notifying;
	}

	if (url) {
		// 先检查弹窗是否被拦截，再断开 opener 并导航，避免预先切走当前页面。
		const tab = window.open("about:blank", "_blank");
		if (!tab) return "blocked";
		tab.opener = null;
		const link = tab.document.createElement("a");
		link.rel = "noreferrer";
		link.href = url;
		link.click();
	}
	return "done";
}
