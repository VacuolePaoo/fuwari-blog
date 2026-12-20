import type { Swup } from "@swup/astro/client";

const TRANSFORM_TRANSITION_FALLBACK_MS = 800;

export function waitForLayoutTransition(): Promise<void> {
	const grid = document.getElementById("main-grid");
	if (!grid) return Promise.resolve();

	const transitions = grid
		.getAnimations()
		.filter(
			(animation): animation is CSSTransition =>
				animation instanceof CSSTransition &&
				(animation.transitionProperty === "transform" ||
					animation.transitionProperty === "translate") &&
				animation.playState === "running",
		);
	if (transitions.length === 0) return Promise.resolve();

	const timeout = new Promise<void>((resolve) => {
		window.setTimeout(resolve, TRANSFORM_TRANSITION_FALLBACK_MS);
	});
	return Promise.race([
		Promise.allSettled(
			transitions.map((transition) => transition.finished),
		).then(() => {}),
		timeout,
	]);
}

/**
 * 页面切换时先隐藏 footer，等主网格（banner / 内容区的整体高度变化）
 * 的位移动画结束后，再在目标位置播放一次入场动画。
 */
export function setupFooterTransitions(swup: Swup) {
	const footer = document.querySelector<HTMLElement>(".footer");
	if (!footer) return;

	let visitToken = 0;

	const hideFooter = () => {
		footer.classList.remove("footer-reveal", "onload-animation");
		footer.classList.add("footer-switching");
	};

	const showFooter = () => {
		footer.classList.remove("footer-switching", "footer-reveal");
		// 强制回流，确保连续的页面切换也能重新播放入场动画
		void footer.offsetWidth;
		footer.classList.add("footer-reveal");
	};

	swup.hooks.on("visit:start", () => {
		visitToken++;
		hideFooter();
	});

	swup.hooks.on("page:view", () => {
		if (visitToken === 0) return;
		const token = visitToken;
		void waitForLayoutTransition().then(() => {
			if (token !== visitToken || !footer.isConnected) return;
			showFooter();
		});
	});

	swup.hooks.on("visit:abort", () => {
		visitToken++;
		footer.classList.remove("footer-switching");
	});

	footer.addEventListener("animationend", (event) => {
		if (
			event.animationName === "fade-in-up" &&
			footer.classList.contains("footer-reveal")
		) {
			footer.classList.remove("footer-reveal");
		}
	});
}
