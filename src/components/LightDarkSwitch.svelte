<script lang="ts">
import { AUTO_MODE, DARK_MODE, LIGHT_MODE } from "@constants/constants.ts";
import {
	applyThemeToDocument,
	getStoredTheme,
	setTheme,
} from "@utils/setting-utils.ts";
import { onMount } from "svelte";
import type { LIGHT_DARK_MODE } from "@/types/config.ts";

const seq: LIGHT_DARK_MODE[] = [LIGHT_MODE, DARK_MODE, AUTO_MODE];
let mode: LIGHT_DARK_MODE = $state(AUTO_MODE);

onMount(() => {
	mode = getStoredTheme();
	const darkModePreference = window.matchMedia("(prefers-color-scheme: dark)");
	const changeThemeWhenSchemeChanged: Parameters<
		typeof darkModePreference.addEventListener<"change">
	>[1] = (_e) => {
		applyThemeToDocument(mode);
	};
	darkModePreference.addEventListener("change", changeThemeWhenSchemeChanged);
	return () => {
		darkModePreference.removeEventListener(
			"change",
			changeThemeWhenSchemeChanged,
		);
	};
});

function switchScheme(newMode: LIGHT_DARK_MODE) {
	mode = newMode;
	setTheme(newMode);
}

function toggleScheme() {
	let i = 0;
	for (; i < seq.length; i++) {
		if (seq[i] === mode) {
			break;
		}
	}
	switchScheme(seq[(i + 1) % seq.length]);
}

let open = $state(false);
let trigger: HTMLButtonElement;

function handleKeys(event: KeyboardEvent) {
	if (event.key === "Escape" && open) {
		open = false;
		trigger.focus();
		return;
	}
	if (!["ArrowDown", "ArrowUp"].includes(event.key) || !matchMedia("(min-width: 64rem)").matches) return;
	event.preventDefault();
	open = true;
	const options = document.querySelectorAll<HTMLButtonElement>("#light-dark-panel button");
	const i = Array.from(options).indexOf(document.activeElement as HTMLButtonElement);
	const next = event.key === "ArrowDown" ? i + 1 : i <= 0 ? options.length - 1 : i - 1;
	requestAnimationFrame(() => options[next % options.length]?.focus());
}
</script>

<!-- z-50 make the panel higher than other float panels -->
<div class="relative z-50" role="group" aria-label="主题模式"
    onmouseleave={(event) => { if (!event.currentTarget.querySelector(":focus-visible")) open = false; }}
    onfocusout={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) open = false; }}
    onkeydown={handleKeys}>
    <button aria-label="切换明暗模式" bind:this={trigger} aria-expanded={open} aria-controls="light-dark-panel" class="relative btn-plain scale-animation rounded-lg h-11 w-11 active:scale-90" id="scheme-switch" onclick={toggleScheme} onmouseenter={() => open = matchMedia("(min-width: 64rem)").matches}>
        <span aria-hidden="true" class="absolute icon-[tabler--sun-high] size-5" class:opacity-0={mode !== LIGHT_MODE}></span>
        <span aria-hidden="true" class="absolute icon-[tabler--moon] size-5" class:opacity-0={mode !== DARK_MODE}></span>
        <span aria-hidden="true" class="absolute icon-[tabler--brightness] size-5" class:opacity-0={mode !== AUTO_MODE}></span>
    </button>

    <div id="light-dark-panel" inert={!open} class:float-panel-closed={!open} class="hidden lg:block absolute transition top-11 -right-2 pt-5" >
        <div class="card-base float-panel p-2">
            <button class="flex transition whitespace-nowrap items-center !justify-start w-full btn-plain scale-animation rounded-lg h-9 px-3 font-medium active:scale-95 mb-0.5"
                    class:current-theme-btn={mode === LIGHT_MODE} aria-pressed={mode === LIGHT_MODE}
                    onclick={() => switchScheme(LIGHT_MODE)}
            >
                <span aria-hidden="true" class="icon-[tabler--sun-high] size-5 mr-3"></span>
                亮色
            </button>
            <button class="flex transition whitespace-nowrap items-center !justify-start w-full btn-plain scale-animation rounded-lg h-9 px-3 font-medium active:scale-95 mb-0.5"
                    class:current-theme-btn={mode === DARK_MODE} aria-pressed={mode === DARK_MODE}
                    onclick={() => switchScheme(DARK_MODE)}
            >
                <span aria-hidden="true" class="icon-[tabler--moon] size-5 mr-3"></span>
                暗色
            </button>
            <button class="flex transition whitespace-nowrap items-center !justify-start w-full btn-plain scale-animation rounded-lg h-9 px-3 font-medium active:scale-95"
                    class:current-theme-btn={mode === AUTO_MODE} aria-pressed={mode === AUTO_MODE}
                    onclick={() => switchScheme(AUTO_MODE)}
            >
                <span aria-hidden="true" class="icon-[tabler--brightness] size-5 mr-3"></span>
                跟随系统
            </button>
        </div>
    </div>
</div>
