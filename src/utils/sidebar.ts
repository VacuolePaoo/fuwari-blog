import type { Swup } from "@swup/astro/client";

export function setupSidebarTransitions(swup: Swup) {
	const sidebar = document.getElementById("sidebar");
	const panel = document.getElementById("sidebar-panel");
	if (!sidebar || !panel) return;

	// 文章是否有目录取决于目标页的内容，离场动画开始前需要拿到目标文档。
	swup.hooks.on("visit:start", (visit) => {
		visit.animation.wait = true;
	});

	swup.hooks.before("animation:out:start", (visit) => {
		const next = visit.to.document?.getElementById("sidebar");
		panel.classList.toggle(
			"transition-swup-fade",
			!!next && next.dataset.sidebarVariant !== sidebar.dataset.sidebarVariant,
		);
	});

	swup.hooks.before("content:replace", (visit) => {
		const next = visit.to.document?.getElementById("sidebar");
		const variant = next?.dataset.sidebarVariant;
		if (!variant || !next) return;

		// 默认侧栏保持原节点。两篇都有目录时仍要刷新标题列表。
		if (variant === "default" && sidebar.dataset.sidebarVariant === variant) return;

		const incomingPanel = next.querySelector("#sidebar-panel");
		if (!incomingPanel) return;
		incomingPanel
			.querySelectorAll(".onload-animation")
			.forEach((element) => element.classList.remove("onload-animation"));

		panel.replaceChildren(...incomingPanel.childNodes);
		sidebar.dataset.sidebarVariant = variant;
	});
}
