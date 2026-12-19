const day = 86_400_000;

function chinaDate(date: Date) {
	return new Date(date.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
}

export function daysSince(date: string, now = new Date()) {
	return (Date.parse(chinaDate(now)) - Date.parse(date)) / day;
}

export function mondayOf(date: Date) {
	const midnight = new Date(chinaDate(date));
	return new Date(midnight.getTime() - ((midnight.getUTCDay() + 6) % 7) * day)
		.toISOString()
		.slice(0, 10);
}

export function weeklyActivity(
	weekly: Record<string, number>,
	now = new Date(),
) {
	const monday = Date.parse(mondayOf(now));
	return Array.from({ length: 45 }, (_, i) => {
		const start = monday - (44 - i) * 7 * day;
		const from = new Date(start).toISOString().slice(0, 10);
		const to = new Date(start + 6 * day).toISOString().slice(0, 10);
		const count = weekly[from] ?? 0;
		return {
			from,
			count,
			level: Math.min(count, 4),
			label: `${from} 至 ${to} · ${count} 篇`,
		};
	});
}

export function uptime(startDate: string, now = new Date()) {
	const start = new Date(startDate);
	if (
		!Number.isFinite(start.getTime()) ||
		start.toISOString().slice(0, 10) !== startDate
	)
		throw new Error("siteConfig.startDate 需要有效的 YYYY-MM-DD 日期");
	const today = new Date(chinaDate(now));
	let months =
		(today.getUTCFullYear() - start.getUTCFullYear()) * 12 +
		today.getUTCMonth() -
		start.getUTCMonth();
	const lastDay = new Date(
		Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0),
	).getUTCDate();
	if (today.getUTCDate() < Math.min(start.getUTCDate(), lastDay)) months--;
	if (months < 1)
		return `${Math.max(0, (today.getTime() - start.getTime()) / day)} 天`;
	return [
		months >= 12 && `${Math.floor(months / 12)} 年`,
		months % 12 && `${months % 12} 个月`,
	]
		.filter(Boolean)
		.join(" ");
}

export function formatWords(words: number) {
	if (words < 1000) return `${words} 字`;
	return words < 9950
		? `${(Math.round(words / 100) / 10).toFixed(1)} 千`
		: `${(Math.round(words / 1000) / 10).toFixed(1)} 万`;
}
