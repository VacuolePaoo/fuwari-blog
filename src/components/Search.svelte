<script lang="ts">
import type { findPosts } from "@utils/search";
import { onDestroy } from "svelte";

let keyword = "";
let result: Awaited<ReturnType<typeof findPosts>> = [];
let status = "";
let timer: ReturnType<typeof setTimeout>;
let revision = 0;

let open = false;
let trigger: HTMLButtonElement;
let desktopInput: HTMLInputElement;

function closeOutside(event: Event) {
	if (!open || !(event.target instanceof Element)) return;
	if (!event.target.closest("#search-bar, #search-switch, #search-panel")) open = false;
}

function handleKey(event: KeyboardEvent) {
	if (!open || event.key !== "Escape" || event.isComposing) return;
	const target = trigger.offsetWidth ? trigger : desktopInput;
	if (target !== document.activeElement) target.focus({ preventScroll: true });
	open = false;
}

function queueSearch(value: string, desktop: boolean) {
	const current = ++revision;
	clearTimeout(timer);
	const term = value.trim();
	if (desktop) open = Boolean(term);
	result = [];
	status = term ? "搜索中…" : "";
	if (!term) return;
	timer = setTimeout(async () => {
		try {
			const { findPosts } = await import("@utils/search");
			const matches = await findPosts(term);
			if (current !== revision) return;
			result = matches;
			status = matches.length ? "" : "未找到相关内容";
		} catch (error) {
			if (current !== revision) return;
			console.error("Search failed", error);
			status = "搜索加载失败，请重新输入重试";
		}
	}, 150);
}

onDestroy(() => {
	clearTimeout(timer);
	revision++;
});
</script>

<svelte:window on:click={closeOutside} on:focusin={closeOutside} on:keydown={handleKey} />

<!-- search bar for desktop view -->
<div id="search-bar" class="hidden lg:flex transition-all items-center h-11 mr-2 rounded-lg
      bg-black/[0.04] hover:bg-black/[0.06] focus-within:bg-black/[0.06]
      dark:bg-white/5 dark:hover:bg-white/10 dark:focus-within:bg-white/10
">
    <span aria-hidden="true" class="icon-[tabler--search] absolute size-5 pointer-events-none ml-3 transition my-auto text-black/30 dark:text-white/30"></span>
    <input bind:this={desktopInput} aria-controls="search-panel" aria-label="搜索" placeholder="搜索" bind:value={keyword} on:focus={() => queueSearch(keyword, true)} on:click={() => { if (keyword.trim()) open = true; }} on:input={(event) => queueSearch(event.currentTarget.value, true)}
           class="transition-all pl-10 text-sm bg-transparent outline-0
         h-full w-40 active:w-60 focus:w-60 text-black/65 dark:text-white/70"
    >
</div>

<!-- toggle btn for phone/tablet view -->
<button bind:this={trigger} aria-controls="search-panel" aria-expanded={open} on:click={() => open = !open} aria-label="搜索" id="search-switch"
        class="btn-plain scale-animation lg:!hidden rounded-lg w-11 h-11 active:scale-90">
    <span aria-hidden="true" class="icon-[tabler--search] size-5"></span>
</button>

<!-- search panel -->
<div id="search-panel" inert={!open} class:float-panel-closed={!open} class="float-panel search-panel absolute md:w-[30rem]
top-20 left-4 md:left-[unset] right-4 shadow-2xl rounded-2xl p-2">

    <!-- search bar inside panel for phone/tablet -->
    <div id="search-bar-inside" class="flex relative lg:hidden transition-all items-center h-11 rounded-xl
      bg-black/[0.04] hover:bg-black/[0.06] focus-within:bg-black/[0.06]
      dark:bg-white/5 dark:hover:bg-white/10 dark:focus-within:bg-white/10
  ">
        <span aria-hidden="true" class="icon-[tabler--search] absolute size-5 pointer-events-none ml-3 transition my-auto text-black/30 dark:text-white/30"></span>
        <input aria-label="搜索" placeholder="搜索" bind:value={keyword} on:input={(event) => queueSearch(event.currentTarget.value, false)}
               class="pl-10 absolute inset-0 text-sm bg-transparent outline-0
               focus:w-60 text-black/65 dark:text-white/70"
        >
    </div>

    <!-- search results -->
    <span class="sr-only" role="status">{result.length ? `找到 ${result.length} 条结果` : ""}</span>
    {#if status}
        <p role="status" class="px-3 py-2 text-sm text-50">{status}</p>
    {/if}
    {#each result as item}
        <a href={item.url} on:click={() => open = false}
           class="transition first-of-type:mt-2 lg:first-of-type:mt-0 group block
       rounded-xl text-lg px-3 py-2 hover:bg-[var(--btn-plain-bg-hover)] active:bg-[var(--btn-plain-bg-active)]">
            <div class="transition text-90 inline-flex font-heading font-bold group-hover:text-[var(--primary)]">
                {item.title}<span aria-hidden="true" class="icon-[tabler--chevron-right] transition size-4 translate-x-1 my-auto text-[var(--primary)]"></span>
            </div>
            <div class="transition text-sm text-50">
                {#each item.parts as part, i}{#if i % 2}<mark>{part}</mark>{:else}{part}{/if}{/each}
            </div>
        </a>
    {/each}
</div>

<style>
  input:focus-visible {
    outline: 2px solid var(--primary-text);
    outline-offset: -2px;
    border-radius: inherit;
  }
  .search-panel {
    max-height: calc(100vh - 100px);
    overflow-y: auto;
  }
</style>
