import { parallaxConfig } from "../config";
import { createParallaxLayer, waitForParallaxIdle } from "./parallax";

// The wrapper follows Swup's DOM lifecycle and keeps the original picture for PhotoSwipe.
if (
	parallaxConfig.enable &&
	parallaxConfig.article.enable &&
	window.isSecureContext &&
	!customElements.get("post-parallax")
) {
	const motion = matchMedia("(prefers-reduced-motion: reduce)");

	class PostParallax extends HTMLElement {
		private visible = false;
		private layer?: HTMLElement;
		private observer = new IntersectionObserver(([entry]) => {
			this.visible = entry.isIntersecting;
			void this.update();
		});

		connectedCallback() {
			this.observer.observe(this);
			this.addEventListener("load", this.update, true);
			motion.addEventListener("change", this.update);
		}

		disconnectedCallback() {
			this.observer.disconnect();
			this.removeEventListener("load", this.update, true);
			motion.removeEventListener("change", this.update);
			this.visible = false;
			this.layer?.remove();
		}

		private update = async () => {
			const image = this.querySelector("img");
			const depth = this.dataset.depth;
			if (!this.visible || motion.matches || !image?.naturalWidth || !depth) {
				this.layer?.remove();
				return;
			}
			try {
				await waitForParallaxIdle();
				if (!this.isConnected || !this.visible || motion.matches) return;
				const { defineImgAutoParallax } = await import("img-auto-parallax");
				if (!this.isConnected || !this.visible || motion.matches) return;
				defineImgAutoParallax();
				if (!this.layer) {
					this.layer = createParallaxLayer(parallaxConfig.article);
					this.layer.setAttribute("src-depth", depth);
					// Cached Markdown may predate the hint. Attach it once per image.
					if (!this.querySelector(":scope > .parallax-hint")) {
						const hint = document.createElement("span");
						hint.className = "parallax-hint";
						hint.setAttribute("aria-hidden", "true");
						this.append(hint);
					}
				}
				if (this.layer.getAttribute("src") !== image.currentSrc) {
					this.layer.setAttribute("src", image.currentSrc);
				}
				if (!this.layer.isConnected) this.append(this.layer);
			} catch (error) {
				console.warn("Post parallax unavailable", error);
			}
		};
	}

	customElements.define("post-parallax", PostParallax);
}
