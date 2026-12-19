import type { Swup } from "@swup/astro/client";

const articleAnchor = ".custom-md :is(h1,h2,h3,h4,h5,h6,a[data-footnote-ref])";

function createFootnoteLine(target: Element) {
	const article = target.closest(".custom-md");
	const block = target.closest("p, li, td, th, blockquote") ?? article;
	const sup = target.closest("sup");
	if (!article || !block || !sup) return;

	// Undo the superscript offset to center the highlight on the text line.
	const origin = article.getBoundingClientRect();
	const bounds = block.getBoundingClientRect();
	const ref = sup.getBoundingClientRect();
	const offset = Number.parseFloat(getComputedStyle(sup).top) || 0;
	const line = document.createElement("span");
	line.className = "footnote-line";
	line.setAttribute("aria-hidden", "true");
	line.style.left = `${bounds.left - origin.left}px`;
	line.style.top = `${ref.top + ref.height / 2 - offset - origin.top}px`;
	line.style.width = `${bounds.width}px`;
	line.style.height = getComputedStyle(block).lineHeight;
	article.append(line);
	return line;
}

export function setupHeadingScroll(swup: Swup) {
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
	let highlight: Animation | undefined;
	function flash(target: Element) {
		highlight?.cancel();
		const color = "var(--btn-plain-bg-hover)";
		const line = target.matches("a[data-footnote-ref]")
			? createFootnoteLine(target)
			: undefined;
		highlight = (line ?? target).animate(
			{
				backgroundColor: reducedMotion.matches
					? [color, color, "transparent"]
					: [color, color, "transparent", color, color, "transparent"],
			},
			{ duration: 1800, easing: "ease-in-out" },
		);
		if (line) {
			highlight.onfinish = highlight.oncancel = () => line.remove();
		}
	}

	// Direct links use native fragment navigation during the article's entrance animation.
	async function highlightNativeAnchor() {
		const initial = document.querySelector(`${articleAnchor}:target`);
		if (!initial) return;
		const animations = initial.closest(".custom-md")?.getAnimations() ?? [];
		await Promise.allSettled(animations.map((animation) => animation.finished));
		if (!initial.isConnected || !initial.matches(":target")) return;
		const top = initial.getBoundingClientRect().top;
		if (top > -initial.clientHeight && top < window.innerHeight) {
			initial.scrollIntoView({ behavior: "instant" });
			flash(initial);
		}
	}
	if (location.hash) {
		if (document.readyState === "complete")
			requestAnimationFrame(highlightNativeAnchor);
		else
			window.addEventListener("pageshow", highlightNativeAnchor, {
				once: true,
			});
	}

	let cancel: (() => void) | undefined;
	const stop = () => cancel?.();
	window.addEventListener("hashchange", () => {
		if (!cancel) void highlightNativeAnchor();
	});

	swup.hooks.on("visit:start", stop);
	swup.hooks.on("link:self", stop);
	swup.hooks.replace("scroll:anchor", (visit, args, fallback) => {
		stop();
		const target = swup.getAnchorElement(args.hash);
		if (!target?.matches(articleAnchor)) {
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
		if (Math.abs(distance) < 2 || reducedMotion.matches) {
			window.scrollTo(0, end);
			flash(target);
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
		const step = (now: number) => {
			const t = Math.min(1, Math.max(0, (now - started) / duration));
			const progress = (1 - Math.cos(Math.PI * t)) / 2;
			window.scrollTo(0, start + distance * progress);
			if (t < 1) frame = requestAnimationFrame(step);
			else {
				stop();
				flash(target);
			}
		};
		frame = requestAnimationFrame(step);
		return true;
	});
}
