import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeDepthMap } from "./image-depth.mjs";

async function prepareDepth(src, config, logger) {
	const base = src.startsWith("/") ? config.publicDir : config.srcDir;
	const image = await readFile(
		resolve(fileURLToPath(base), src.replace(/^\//, "")),
	);
	const directory = new URL(".astro/banner-depth/", config.root);
	const name = await writeDepthMap(image, directory);
	logger.info(`Banner depth map: ${name}`);
	return `/.astro/banner-depth/${name}`;
}

export function bannerDepthIntegration(banner) {
	return {
		name: "banner-depth",
		hooks: {
			async "astro:config:setup"({ command, config, updateConfig, logger }) {
				const id = "virtual:banner-depth";
				let code = "export default undefined";
				const src = banner.src;
				if (
					["dev", "build"].includes(command) &&
					banner.enable &&
					src &&
					!/^(?:[a-z]+:|\/\/)/i.test(src)
				) {
					try {
						const path = await prepareDepth(src, config, logger);
						code = `export { default } from "${path}?url"`;
					} catch (error) {
						logger.warn(`Using static banner: ${error.message}`);
					}
				}
				updateConfig({
					vite: {
						plugins: [
							{
								name: id,
								resolveId: (name) => (name === id ? `\0${id}` : null),
								load: (name) => (name === `\0${id}` ? code : null),
							},
						],
					},
				});
			},
		},
	};
}
