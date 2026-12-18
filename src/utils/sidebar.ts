import type { Swup } from "@swup/astro/client";
import { url } from "./url-utils";

type SidebarVariant = "default" | "toc";

function getSidebarVariant(urlString: string): SidebarVariant {
	const pathname = new URL(urlString, window.location.origin).pathname;
	return pathname.startsWith(url("/posts/")) ? "toc" : "default";
}

export function setupSidebarTransitions(swup: Swup) {
	const sidebar = document.getElementById("sidebar");
	const panel = document.getElementById("sidebar-panel");
	if (!sidebar || !panel) return;

	swup.hooks.on(
		"visit:start",
		(visit: { to: { url: string }; animation?: { animate?: boolean } }) => {
			const currentVariant = sidebar.dataset.sidebarVariant ?? "default";
			const nextVariant = getSidebarVariant(visit.to.url);
			panel.classList.toggle(
				"transition-swup-fade",
				visit.animation?.animate !== false &&
					currentVariant !== nextVariant,
			);
		},
	);

	swup.hooks.before(
		"content:replace",
		(visit: { to: { url: string; document?: Document } }) => {
			const currentVariant = sidebar.dataset.sidebarVariant ?? "default";
			const nextVariant = getSidebarVariant(visit.to.url);
			const switching = currentVariant !== nextVariant;

			// Independent pages keep the same sidebar DOM across visits.
			if (!switching && nextVariant !== "toc") return;

			const incomingSidebar =
				visit.to.document?.getElementById("sidebar");
			const incomingPanel = incomingSidebar?.querySelector<HTMLElement>(
				"#sidebar-panel",
			);
			if (!incomingSidebar || !incomingPanel) return;

			// Strip the initial-load animation so only the sidebar transition plays.
			incomingPanel
				.querySelectorAll(".onload-animation")
				.forEach((element) => element.classList.remove("onload-animation"));

			panel.innerHTML = incomingPanel.innerHTML;
			sidebar.dataset.sidebarVariant = nextVariant;
		},
	);
}