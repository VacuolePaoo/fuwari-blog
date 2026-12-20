/// <reference types="astro/client" />
/// <reference path="../.astro/types.d.ts" />

declare module "*.yaml" {
	const data: unknown;
	export default data;
}

declare module "virtual:banner-depth" {
	const url: string | undefined;
	export default url;
}
