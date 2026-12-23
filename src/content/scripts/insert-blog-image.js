// Keep signed URL parameters in their original order and encoding.
function imageUrl(link, enabled) {
	const [base, query, hash] = link.match(/^([^?#]*)(?:\?([^#]*))?(#.*)?$/).slice(1);
	const params = query ? query.split("&").filter((part) => !/^parallax(?:=|$)/.test(part)) : [];
	if (enabled) params.push("parallax");
	const url = base + (params.length ? "?" + params.join("&") : "") + (hash || "");
	const escaped = url.replace(/[<>\s]/gu, encodeURIComponent);
	return /[()]/.test(escaped) ? "<" + escaped + ">" : escaped;
}

module.exports = async ({ app, quickAddApi }) => {
	const { workspace } = app;
	const { editor, file } = workspace.activeEditor ?? {};
	if (!editor || !file) {
		return quickAddApi.infoDialog("添加图片", "请先打开文章并将光标放在要插入图片的位置。");
	}
	const link = (await quickAddApi.inputPrompt("图片链接", "https://… 或 images/photo.webp"))?.trim();
	if (!link) return;
	if (/^[?#]|[\r\n]|^(?!https?:\/\/)[a-z][\w+.-]*:/i.test(link)) {
		return quickAddApi.infoDialog("添加图片", "请输入图片网址或站内图片路径。");
	}
	const text = await quickAddApi.inputPrompt("图片文本", "图片的替代文本，可留空");
	if (text == null) return;
	const effect = await quickAddApi.suggester(
		["开启空间效果", "不开启空间效果"], ["on", "off"], "是否开启空间效果？",
	);
	if (!effect) return;
	if (workspace.activeEditor?.editor !== editor || workspace.activeEditor.file !== file) {
		return quickAddApi.infoDialog("未插入图片", "编辑位置已切换，请回到原文章后重试。");
	}
	const alt = text.trim().replace(/[\\[\]*_`~<>]/g, "\\$&");
	editor.replaceSelection("![" + alt + "](" + imageUrl(link, effect === "on") + ")");
	editor.focus();
};
