// QuickAdd user script. The vault root is src/content.
module.exports = async ({ app, quickAddApi }) => {
	const { vault, workspace, metadataCache } = app;
	const categories = new Set();
	const tags = new Set();
	for (const file of vault.getFiles()) {
		if (!/^posts\/.*\.mdx?$/i.test(file.path)) continue;
		const meta = metadataCache.getFileCache(file)?.frontmatter;
		if (meta?.category) categories.add(String(meta.category));
		if (Array.isArray(meta?.tags)) {
			for (const tag of meta.tags) tags.add(String(tag));
		}
	}
	const today = quickAddApi.date.now("YYYY-MM-DD");
	const warn = (message) => quickAddApi.infoDialog("未创建文章", message);
	const optional = (id, label, placeholder, type = "text", extra = {}) => ({
		id, label, placeholder, type, optional: true, ...extra,
	});
	const choice = (id, label, options) => ({
		id, label, type: "dropdown", options, defaultValue: options[0],
	});

	const template = vault.getFileByPath("templates/BlogPost.md");
	if (!template) return warn("找不到 templates/BlogPost.md。");
	const source = await vault.read(template);
	if (!source.includes('"{{title}}"') || !source.includes("{{date:YYYY-MM-DD}}")) {
		return warn("请检查 BlogPost.md 中的标题和日期占位符。");
	}

	// 第 1 步：标题与 slug，校验通过后再进入后面的步骤。
	let fields = await quickAddApi.requestInputs(
		[
			{ id: "postTitle", type: "text", label: "文章标题", placeholder: "博客中显示的标题" },
			{ id: "postSlug", type: "text", label: "文章文件夹名（slug）", placeholder: "例如 my-first-post" },
		],
		{ title: "新建博客文章 · 1/4 标题与链接", description: "将创建 posts/<slug>/index.md，默认保存为草稿。" },
	);
	if (!fields) return;
	const title = fields.postTitle?.trim();
	const slug = fields.postSlug?.trim();
	if (!title || !slug) return;

	if (!/^[a-z0-9\p{Script=Han}][a-z0-9\p{Script=Han}_-]*$/u.test(slug) ||
		/^(con|prn|aux|nul|com\d|lpt\d)$/.test(slug)) {
		return warn("文件夹名请使用小写英文、中文或数字开头，可包含连字符和下划线，不能使用系统保留名。");
	}

	const dir = `posts/${slug}`;
	for (const path of [dir, `${dir}.md`, `${dir}.mdx`]) {
		if (await vault.adapter.exists(path)) {
			return warn(`已存在 ${path}，请换一个 slug。原文件已保留。`);
		}
	}

	// 第 2 步：分类与标签，候选项来自 posts 下已有文章，也可自行输入。
	fields = await quickAddApi.requestInputs(
		[
			optional("category", "分类", "选择已有分类或输入新分类", "suggester", {
				options: [...categories].sort(),
				suggesterConfig: { allowCustomInput: true },
			}),
			optional("tags", "标签", "选择已有标签，或输入新标签后回车", "suggester", {
				options: [...tags].sort(),
				suggesterConfig: { allowCustomInput: true, multiSelect: true, returnArray: true },
			}),
		],
		{ title: "新建博客文章 · 2/4 分类与标签", description: "均可留空，稍后也可以在文章属性里补充。" },
	);
	if (!fields) return;
	const category = String(fields.category ?? "").trim();
	const rawTags = Array.isArray(fields.tags) ? fields.tags.join(",") : String(fields.tags ?? "");
	const postTags = rawTags.split(/[,，、]/).map((tag) => tag.trim().replace(/^#+/, "")).filter(Boolean);

	// 第 3 步：发布日期与时效提醒天数。
	fields = await quickAddApi.requestInputs(
		[
			{ ...optional("published", "发布日期", "YYYY-MM-DD"), defaultValue: today },
			optional("warnDays", "时效提醒天数", "留空跟随站点，0 关闭提醒"),
		],
		{ title: "新建博客文章 · 3/4 日期与时效", description: "发布日期留空则使用今天。" },
	);
	if (!fields) return;
	const published = String(fields.published ?? "").trim() || today;
	const parsed = new Date(published);
	if (!/^\d{4}-\d{2}-\d{2}$/.test(published) || Number.isNaN(parsed.getTime()) ||
		parsed.toISOString().slice(0, 10) !== published) {
		return warn("日期无效，请使用 YYYY-MM-DD 格式。");
	}
	const days = String(fields.warnDays ?? "").trim();
	if (days && (!/^\d+$/.test(days) || !Number.isSafeInteger(Number(days)))) {
		return warn("时效提醒天数应为非负整数。");
	}

	// 第 4 步：公式开关与附加信息。
	fields = await quickAddApi.requestInputs(
		[
			choice("katex", "KaTeX 公式", ["关闭", "开启"]),
			optional("extraNote", "额外说明", "支持多行", "textarea"),
			optional("lang", "语言", "留空跟随站点，例如 zh-CN、en"),
		],
		{ title: "新建博客文章 · 4/4 公式与附加信息", description: "完成后将立即创建文章。" },
	);
	if (!fields) return;
	const katex = fields.katex === "开启";
	const extraNote = String(fields.extraNote ?? "").trim();
	const lang = String(fields.lang ?? "").trim();

	const props = {
		title, category, tags: [...new Set(postTags)], katex, extraNote, lang,
	};
	// Keep dates unquoted for Astro. Only replace keys inside the template header.
	const dates = [`published: ${published}`];
	if (days) dates.push(`warnDays: ${Number(days)}`);
	const lines = source.trimEnd().split(/\r?\n/);
	const end = lines.indexOf("---", 1);
	if (lines[0] !== "---" || end < 1) return warn("模板缺少 YAML 属性区。");
	for (let i = 1; i < end; i++) {
		const key = lines[i].split(":")[0];
		if (key === "published") lines[i] = dates.join("\n");
		if (Object.hasOwn(props, key)) lines[i] = `${key}: ${JSON.stringify(props[key])}`;
	}
	const content = lines.join("\n");

	await vault.createFolder(`${dir}/images`);
	const post = await vault.create(`${dir}/index.md`, `${content}\n\n`);
	await workspace.getLeaf("tab").openFile(post);
};