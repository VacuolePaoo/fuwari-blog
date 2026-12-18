<script lang="ts">
import { onMount } from "svelte";
import { getPostUrlBySlug } from "../utils/url-utils";

export let tags: string[] = [];
export let categories: string[] = [];
export let sortedPosts: Post[] = [];
export let birthYear: number;

const params = new URLSearchParams(window.location.search);
tags = params.has("tag") ? params.getAll("tag") : [];
categories = params.has("category") ? params.getAll("category") : [];
const uncategorized = params.get("uncategorized");

interface Post {
	id: string;
	data: {
		title: string;
		tags: string[];
		category?: string;
		published: Date;
	};
}

interface Group {
	year: number;
	posts: Post[];
}

let groups: Group[] = [];

function formatDate(date: Date) {
	return `${date.getMonth() + 1}月${date.getDate()}日`;
}

const maxVisibleTags = 3;

onMount(async () => {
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

	groups = groupedPostsArray;
});
</script>

<div class="card-base px-8 py-6">
    {#each groups as group}
        <div>
            <div class="flex flex-row w-full items-center h-[3.75rem]">
                <div class="w-[24%] md:w-[14%] text-right text-xl md:text-2xl font-bold text-75 transition">
                    {group.year}
                </div>
                <div class="w-[12%] md:w-[10%]">
                    <div
                            class="h-3 w-3 bg-none rounded-full outline outline-[var(--primary)] mx-auto
                  -outline-offset-[2px] z-50 outline-3"
                    ></div>
                </div>
                <div class="inline-flex items-center gap-2 rounded-full bg-[var(--btn-regular-bg)] px-3 py-1 text-xs md:text-sm font-medium text-75 whitespace-nowrap transition">
                    <span>{group.year - birthYear} 岁</span>
                    <span aria-hidden="true" class="h-3 w-px bg-[var(--line-divider)]"></span>
                    <span>{group.posts.length} 篇文章</span>
                </div>
            </div>

            {#each group.posts as post}
                <a
                        href={getPostUrlBySlug(post.id)}
                        aria-label={post.data.title}
                        class="group btn-plain !block h-10 w-full rounded-lg hover:text-[initial]"
                >
                    <div class="flex flex-row justify-start items-center h-full">
                        <!-- date -->
                        <div class="w-[24%] md:w-[14%] transition text-sm text-right text-50 whitespace-nowrap">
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
                     group-hover:translate-x-1 transition-all group-hover:text-[var(--primary)]
                     text-75 pr-8 md:pr-3 truncate"
                        >
                            {post.data.title}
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
