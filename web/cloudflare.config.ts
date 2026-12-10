import { defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "igloo",
		compatibilityDate: "2026-12-01",
		assets: {
			notFoundHandling: "single-page-application",
		},
	},
});
