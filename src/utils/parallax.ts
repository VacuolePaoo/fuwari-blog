import type { ParallaxOptions } from "../types/config";

let initialIdle: Promise<void> | undefined;

// 首次加载让出首屏资源和主线程。后续图片及 Swup 切页复用同一次等待。
export function waitForParallaxIdle() {
	initialIdle ??= new Promise<void>((resolve) => {
		function schedule() {
			if (typeof window.requestIdleCallback === "function") {
				window.requestIdleCallback(() => resolve(), { timeout: 1200 });
			} else {
				window.setTimeout(resolve, 100);
			}
		}
		if (document.readyState === "complete") schedule();
		else window.addEventListener("load", schedule, { once: true });
	});
	return initialIdle;
}

export function createParallaxLayer(options: ParallaxOptions) {
	const layer = document.createElement("img-auto-parallax");
	layer.setAttribute("aria-hidden", "true");
	layer.setAttribute("alt", "");
	layer.setAttribute("strength", String(options.strength));
	layer.setAttribute("focus-depth", String(options.focusDepth));
	layer.setAttribute("smoothing", String(options.smoothing));
	layer.setAttribute("trigger", options.trigger);
	layer.setAttribute("trigger-hover-target", options.hoverTarget);
	layer.setAttribute("idle", options.idle);
	layer.setAttribute("zoom", options.zoom);
	return layer;
}
