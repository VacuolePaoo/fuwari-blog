import { definePlugin } from "@expressive-code/core";
import type { Element } from "hast";

export function pluginCustomCopyButton() {
	return definePlugin({
		name: "Custom Copy Button",
		hooks: {
			postprocessRenderedBlock: (context) => {
				function traverse(node: Element) {
					if (node.type === "element" && node.tagName === "pre") {
						processCodeBlock(node);
						return;
					}
					if (node.children) {
						for (const child of node.children) {
							if (child.type === "element") traverse(child);
						}
					}
				}

				function processCodeBlock(node: Element) {
					const rawLanguage =
						typeof node.properties?.dataLanguage === "string"
							? node.properties.dataLanguage.trim()
							: "";
					const isPlainText =
						!rawLanguage || rawLanguage.toLowerCase() === "plaintext";

					const copyButton = {
						type: "element" as const,
						tagName: "button",
						properties: {
							className: ["copy-btn"],
							"aria-label": "Copy code",
						},
						children: [],
					} as Element;

					const children: Element[] = [];

					if (!isPlainText) {
						children.push({
							type: "element",
							tagName: "span",
							properties: { className: ["code-lang"] },
							children: [{ type: "text", value: rawLanguage }],
						} as Element);
					}

					children.push(
						{
							type: "element",
							tagName: "span",
							properties: {
								className: ["code-actions-divider"],
								"aria-hidden": "true",
							},
							children: [],
						} as Element,
						copyButton,
					);

					const actions = {
						type: "element" as const,
						tagName: "div",
						properties: {
							className: ["code-actions"],
							...(isPlainText ? { dataPlaintext: "true" } : {}),
						},
						children,
					} as Element;

					if (!node.children) {
						node.children = [];
					}
					node.children.push(actions);
				}

				traverse(context.renderData.blockAst);
			},
		},
	});
}