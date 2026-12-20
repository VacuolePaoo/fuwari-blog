const DELAY_BASE_MS = 80;
const DELAY_STEP_MS = 40;
const DELAY_MAX_INDEX = 12;

function randomInt(maxExclusive: number): number {
	if (maxExclusive <= 1) return 0;
	const cryptoObj = globalThis.crypto;
	if (cryptoObj?.getRandomValues) {
		const range = 0x100000000;
		const limit = Math.floor(range / maxExclusive) * maxExclusive;
		const buffer = new Uint32Array(1);
		let value = 0;
		do {
			cryptoObj.getRandomValues(buffer);
			value = buffer[0];
		} while (value >= limit);
		return value % maxExclusive;
	}
	return Math.floor(Math.random() * maxExclusive);
}

function shuffleCopy<T>(items: readonly T[]): T[] {
	const result = [...items];
	for (let i = result.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[result[i], result[j]] = [result[j], result[i]];
	}
	// 数量大于 1 时确保顺序确实发生了变化
	if (
		result.length > 1 &&
		result.every((item, index) => item === items[index])
	) {
		const swapIndex = 1 + randomInt(result.length - 1);
		[result[0], result[swapIndex]] = [result[swapIndex], result[0]];
	}
	return result;
}

function setCardDelay(card: HTMLElement, index: number): void {
	const delay =
		DELAY_BASE_MS + Math.min(index, DELAY_MAX_INDEX) * DELAY_STEP_MS;
	card.style.setProperty(
		"animation-delay",
		`calc(var(--content-delay) + ${delay}ms)`,
	);
}

/**
 * 对容器内所有友链分类网格分别做客户端洗牌，并按新顺序重写入场动画延迟。
 * 可传入 document（首屏加载）或 Swup 尚未插入页面的新文档（内容替换前）。
 */
export function shuffleFriendGrids(root: Document | Element): void {
	const grids = root.querySelectorAll<HTMLElement>("[data-friends-grid]");
	for (const grid of grids) {
		const cards = Array.from(
			grid.querySelectorAll<HTMLElement>(":scope > [data-friend-card]"),
		);
		if (cards.length === 0) continue;

		const ordered = cards.length > 1 ? shuffleCopy(cards) : cards;
		ordered.forEach((card, index) => {
			setCardDelay(card, index);
		});
		grid.replaceChildren(...ordered);
		grid.dataset.shuffled = "true";
	}
}
