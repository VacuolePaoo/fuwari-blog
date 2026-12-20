import {
	CATEGORY_LABEL_PREFIX,
	isCategoryLabel,
	isStatusLabel,
	LABEL_APPLICATION,
	LABEL_TO_STATUS,
	STATUS_KEYS,
} from "./constants.mjs";

export function labelNames(issue) {
	return (issue?.labels ?? [])
		.map((label) => (typeof label === "string" ? label : label?.name))
		.filter(Boolean);
}

export function decideSyncAction({ eventLabel, issueLabels }) {
	const labels = [...new Set(issueLabels ?? [])];
	if (!labels.includes(LABEL_APPLICATION)) {
		return { type: "ignore", reason: "not-friend-request" };
	}

	const statusLabels = labels.filter(isStatusLabel);
	const categoryLabels = labels.filter(isCategoryLabel);

	if (isStatusLabel(eventLabel)) {
		const targetStatusKey = LABEL_TO_STATUS[eventLabel];
		const removeStatusLabels = statusLabels.filter(
			(label) => label !== eventLabel,
		);
		const targetCategory =
			categoryLabels.length === 1
				? categoryLabels[0].slice(CATEGORY_LABEL_PREFIX.length)
				: null;
		return {
			type: targetStatusKey === STATUS_KEYS.PENDING ? "pending" : "status",
			targetStatusKey,
			targetStatusLabel: eventLabel,
			targetCategory,
			categoryCount: categoryLabels.length,
			removeStatusLabels,
			removeCategoryLabels: [],
		};
	}

	if (isCategoryLabel(eventLabel)) {
		const targetCategory = eventLabel.slice(CATEGORY_LABEL_PREFIX.length);
		const removeCategoryLabels = categoryLabels.filter(
			(label) => label !== eventLabel,
		);
		if (statusLabels.length === 0) {
			return {
				type: "category-pending",
				targetStatusKey: null,
				targetStatusLabel: null,
				targetCategory,
				targetCategoryLabel: eventLabel,
				removeStatusLabels: [],
				removeCategoryLabels,
			};
		}
		if (statusLabels.length > 1) {
			return {
				type: "ambiguous-status",
				statusLabels,
				targetCategory,
				targetCategoryLabel: eventLabel,
				removeStatusLabels: [],
				removeCategoryLabels,
			};
		}
		const targetStatusLabel = statusLabels[0];
		const targetStatusKey = LABEL_TO_STATUS[targetStatusLabel];
		return {
			type:
				targetStatusKey === STATUS_KEYS.PENDING
					? "category-pending"
					: "category",
			targetStatusKey,
			targetStatusLabel,
			targetCategory,
			targetCategoryLabel: eventLabel,
			removeStatusLabels: [],
			removeCategoryLabels,
		};
	}

	return { type: "ignore", reason: "not-managed-label" };
}
