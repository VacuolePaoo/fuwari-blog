import type { Swup } from "@swup/astro/client";

export function setupHeadingScroll(swup: Swup) {
	let cancel: (() => void) | undefined;
	const stop = () => cancel?.();

	swup.hooks.on("visit:start", stop);
	swup.hooks.on("link:self", stop);
	swup.hooks.replace("scroll:anchor", (visit, args, fallback) => {
		stop();
		const target = swup.getAnchorElement(args.hash);
		if (!target?.matches(".custom-md :is(h1,h2,h3,h4,h5,h6)")) {
			return fallback?.(visit, args) ?? false;
		}

		const start = window.scrollY;
		const margin =
			Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
		const max = document.documentElement.scrollHeight - window.innerHeight;
		const end = Math.max(
			0,
			Math.min(max, start + target.getBoundingClientRect().top - margin),
		);
		const distance = end - start;
		if (
			Math.abs(distance) < 2 ||
			matchMedia("(prefers-reduced-motion: reduce)").matches
		) {
			window.scrollTo(0, end);
			return true;
		}

		// Time-based easing keeps the same pace on high-refresh displays.
		const duration = Math.min(1050, 580 + 14 * Math.sqrt(Math.abs(distance)));
		const controller = new AbortController();
		let frame: number;
		cancel = () => {
			cancelAnimationFrame(frame);
			controller.abort();
			cancel = undefined;
			swup.hooks.callSync("scroll:end", visit, undefined);
		};
		for (const event of [
			"wheel",
			"touchstart",
			"pointerdown",
			"keydown",
			"popstate",
		]) {
			window.addEventListener(event, stop, {
				passive: true,
				signal: controller.signal,
			});
		}

		swup.hooks.callSync("scroll:start", visit, undefined);
		const started = performance.now();
		function step(now: number) {
			const t = Math.min(1, Math.max(0, (now - started) / duration));
			const progress = (1 - Math.cos(Math.PI * t)) / 2;
			window.scrollTo(0, start + distance * progress);
			if (t < 1) frame = requestAnimationFrame(step);
			else stop();
		}
		frame = requestAnimationFrame(step);
		return true;
	});
}
