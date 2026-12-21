import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const modelPath = fileURLToPath(
	import.meta.resolve(
		"img-auto-parallax/models/depth-anything-v2-small-q4f16.onnx",
	),
);

async function estimateDepth(image) {
	// Load the Node runtime only on cache misses, outside Vite's config runner.
	const ort = createRequire(import.meta.url)("onnxruntime-web");
	ort.env.wasm.numThreads = 1;
	const source = sharp(image).autoOrient();
	const { width, height } = (await source.metadata()).autoOrient;
	// Depth Anything V2 uses 14-pixel patches and ImageNet-normalized RGB planes.
	const scale = 54 / Math.max(width, height);
	const w = 14 * Math.max(1, Math.round(width * scale));
	const h = 14 * Math.max(1, Math.round(height * scale));
	const rgb = await source
		.resize(w, h, { fit: "fill" })
		.toColourspace("srgb")
		.removeAlpha()
		.raw()
		.toBuffer();
	const pixels = new Float32Array(w * h * 3);
	const mean = [0.485, 0.456, 0.406];
	const std = [0.229, 0.224, 0.225];
	for (let c = 0; c < 3; c++) {
		for (let i = 0; i < w * h; i++) {
			pixels[c * w * h + i] = (rgb[3 * i + c] / 255 - mean[c]) / std[c];
		}
	}

	const session = await ort.InferenceSession.create(modelPath);
	try {
		const { predicted_depth } = await session.run({
			pixel_values: new ort.Tensor("float32", pixels, [1, 3, h, w]),
		});
		const values = predicted_depth.data;
		let min = Number.POSITIVE_INFINITY;
		let max = Number.NEGATIVE_INFINITY;
		for (const value of values) {
			min = Math.min(min, value);
			max = Math.max(max, value);
		}
		if (!(max > min)) throw new Error("Invalid depth range");
		const gray = Uint8Array.from(values, (v) =>
			Math.round((255 * (v - min)) / (max - min)),
		);
		return await sharp(gray, { raw: { width: w, height: h, channels: 1 } })
			.webp({ quality: 95 })
			.toBuffer();
	} finally {
		await session.release();
	}
}

// Serialize model runs across articles to bound WASM memory and reuse completed maps.
let queue = Promise.resolve();
let modelDigest;
export function writeDepthMap(image, directory) {
	const task = queue.then(async () => {
		modelDigest ??= createHash("sha256")
			.update(await readFile(modelPath))
			.digest();
		const key = createHash("sha256")
			.update("depth-v1")
			.update(image)
			.update(modelDigest)
			.digest("hex")
			.slice(0, 20);
		const name = `depth-${key}.webp`;
		const file = new URL(name, directory);
		if (!(await stat(file).catch(() => null))?.size) {
			const depth = await estimateDepth(image);
			await mkdir(directory, { recursive: true });
			const tmp = new URL(`${name}.${process.pid}.tmp`, directory);
			await writeFile(tmp, depth);
			await rename(tmp, file);
		}
		return name;
	});
	queue = task.catch(() => {});
	return task;
}
