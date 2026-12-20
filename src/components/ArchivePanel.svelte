<script lang="ts">
import { onMount } from "svelte";
import { getPostUrlBySlug } from "../utils/url-utils";

export let tags: string[] = [];
export let categories: string[] = [];
export let sortedPosts: Post[] = [];
export let birthYear: number;

let filterTitle = "";

interface Post {
	id: string;
	data: {
		title: string;
		tags: string[];
		category?: string;
		published: Date;
		draft?: boolean;
	};
	words: number;
}

interface Group {
	year: number;
	posts: Post[];
}

// Render the complete archive into the static HTML before applying URL filters.
let groups = groupPosts(sortedPosts);

function formatDate(date: Date) {
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${month}/${day}`;
}

function formatWords(words: number) {
	const rounded = Math.round(words);
	if (rounded >= 10000) {
		return `${(rounded / 10000).toFixed(2).replace(/\.?0+$/, "")}万字`;
	}
	return `${rounded}字`;
}

const maxVisibleTags = 3;

onMount(() => {
	const params = new URLSearchParams(window.location.search);
	tags = params.getAll("tag");
	categories = params.getAll("category");
	const uncategorized = params.get("uncategorized");
	filterTitle = uncategorized ? "未分类" : [...categories, ...tags].join("、");
	let filteredPosts: Post[] = sortedPosts;

	if (tags.length > 0) {
		filteredPosts = filteredPosts.filter(
			(post) =>
				Array.isArray(post.data.tags) &&
				post.data.tags.some((tag) => tags.includes(tag)),
		);
	}

	if (categories.length > 0) {
		filteredPosts = filteredPosts.filter(
			(post) => post.data.category && categories.includes(post.data.category),
		);
	}

	if (uncategorized) {
		filteredPosts = filteredPosts.filter((post) => !post.data.category);
	}

	groups = groupPosts(filteredPosts);
});

function groupPosts(filteredPosts: Post[]): Group[] {
	const grouped = filteredPosts.reduce(
		(acc, post) => {
			const year = post.data.published.getFullYear();
			if (!acc[year]) {
				acc[year] = [];
			}
			acc[year].push(post);
			return acc;
		},
		{} as Record<number, Post[]>,
	);

	const groupedPostsArray = Object.keys(grouped).map((yearStr) => ({
		year: Number.parseInt(yearStr, 10),
		posts: grouped[Number.parseInt(yearStr, 10)],
	}));

	groupedPostsArray.sort((a, b) => b.year - a.year);

	return groupedPostsArray;
}
</script>

<div class="card-base px-8 py-6">
    {#if filterTitle}
        <div class="relative mb-2">
            <h2
                    class="transition w-full block font-heading font-bold mb-3
                    text-3xl md:text-[2.25rem]/[2.75rem]
                    text-black/90 dark:text-white/90
                    md:before:w-1 before:h-5 before:rounded-md before:bg-[var(--primary)]
                    before:absolute before:top-[0.75rem] before:left-[-1.125rem]
            ">
                {filterTitle}
            </h2>
        </div>
    {/if}
    {#each groups as group}
        {@const age = group.year - birthYear}
        {@const totalWords = group.posts.reduce((sum, post) => sum + (Number(post.words) || 0), 0)}
        <div class="group/year relative isolate">
            <div class="relative z-10 flex flex-row w-full items-center h-[3.75rem]">
                <div class="w-[24%] md:w-[14%] text-right text-xl md:text-2xl font-bold text-75 transition">
                    {group.year}
                </div>
                <div class="w-[12%] md:w-[10%]">
                    <div
                            class="h-3 w-3 bg-none rounded-full outline outline-[var(--primary)] mx-auto
                  -outline-offset-[2px] z-50 outline-3"
                    ></div>
                </div>
            </div>

            <!-- age, swaps to word / post count on hover -->
            <div class="absolute right-0 top-[19px] md:top-[15.5px] z-20 cursor-default select-none" role="group" aria-label={`${age} 岁，${formatWords(totalWords)}，${group.posts.length} 篇`}>
                <div class="grid">
                    <div
                            aria-hidden="true"
                            class="archive-age col-start-1 row-start-1 justify-self-end self-start pointer-events-none text-transparent transition-opacity duration-300 ease-out group-hover/year:opacity-0"
                    >
                        <div class="archive-age-outline">
                            <span class="text-[3.25rem] md:text-[4.5rem]">{age}</span>
                            <span class="ml-1 mt-[5px] text-[1.625rem] md:mt-[6px] md:text-[2rem]">岁</span>
                        </div>
                        <div class="archive-age-fill">
                            <span class="text-[3.25rem] md:text-[4.5rem]">{age}</span>
                            <span class="ml-1 mt-[5px] text-[1.625rem] md:mt-[6px] md:text-[2rem]">岁</span>
                        </div>
                    </div>
                    <div
                            aria-hidden="true"
                            class="archive-stats col-start-1 row-start-1 justify-self-end self-start pointer-events-none flex items-baseline gap-2 md:gap-2.5 whitespace-nowrap pt-[3px] md:pt-[5px] font-mono font-light tabular-nums text-lg md:text-2xl leading-none text-50 opacity-0 transition-opacity duration-300 ease-out group-hover/year:opacity-100"
                    >
                        <span>{formatWords(totalWords)}</span>
                        <span>{group.posts.length}篇</span>
                    </div>
                </div>
            </div>

            {#each group.posts as post}
                <a
                        href={getPostUrlBySlug(post.id)}
                        class="group btn-plain relative z-30 !block h-10 w-full rounded-lg hover:text-[initial]"
                >
                    <div class="flex flex-row justify-start items-center h-full">
                        <!-- date -->
                        <div class="w-[24%] md:w-[14%] transition font-mono tabular-nums text-base text-right text-50 whitespace-nowrap">
                            {formatDate(post.data.published)}
                        </div>

                        <!-- dot and line -->
                        <div class="w-[12%] md:w-[10%] relative dash-line h-full flex items-center">
                            <div
                                    class="transition-all mx-auto w-1 h-1 rounded group-hover:h-5
                       bg-[oklch(0.5_0.05_var(--hue))] group-hover:bg-[var(--primary)]
                       outline outline-4 z-50
                       outline-[var(--card-bg)]
                       group-hover:outline-[var(--btn-plain-bg-hover)]
                       group-active:outline-[var(--btn-plain-bg-active)]"
                            ></div>
                        </div>

                        <!-- post title -->
                        <div
                                class="min-w-0 flex-1 text-left font-heading font-bold
                     transition-all group-hover:text-[var(--primary)]
                     text-75 pr-8 md:pr-3 truncate"
                        >
                            {#if post.data.draft}<span role="img" aria-label="草稿" title="草稿" class="icon-[tabler--eye-closed] inline-block size-4 align-[-0.15em] mr-1.5 text-[var(--primary)]"></span>{/if}{post.data.title}
                        </div>

                        <!-- tag list -->
                        <div class="hidden md:flex max-w-[46%] items-center gap-1.5 pr-2 text-xs font-medium text-75">
                            {#each post.data.tags.slice(0, maxVisibleTags) as tag}
                                <span class="inline-flex min-w-0 items-center gap-0.5 rounded-md bg-[var(--btn-regular-bg)] px-1.5 py-1 transition" title={tag}>
                                    <span aria-hidden="true" class="icon-[tabler--hash] size-3.5 shrink-0 text-[var(--primary)]"></span>
                                    <span class="truncate">{tag}</span>
                                </span>
                            {/each}
                            {#if post.data.tags.length > maxVisibleTags}
                                <span class="shrink-0" title={post.data.tags.slice(maxVisibleTags).join("、")}>…</span>
                            {/if}
                        </div>
                    </div>
                </a>
            {/each}
        </div>
    {/each}
</div>

<style>
    .archive-age {
        display: grid;
        font-family: "MiSans Age", var(--font-heading);
        font-weight: 550;
        line-height: 1;
        -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 46%, rgba(0, 0, 0, 0.4) 76%, transparent 100%);
        mask-image: linear-gradient(to bottom, #000 0%, #000 46%, rgba(0, 0, 0, 0.4) 76%, transparent 100%);
    }

    .archive-age-outline,
    .archive-age-fill {
        grid-area: 1 / 1;
        display: inline-flex;
        align-items: flex-start;
        white-space: nowrap;
    }

    .archive-age-outline {
        --age-stroke: rgba(0, 0, 0, 0.24);
        color: var(--age-stroke);
        -webkit-text-stroke: 3px var(--age-stroke);
    }

    :global(.dark) .archive-age-outline {
        --age-stroke: rgba(255, 255, 255, 0.26);
    }

    .archive-age-fill {
        color: var(--card-bg);
    }
</style>
