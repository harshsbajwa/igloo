import { defineConfig } from "cf/config";

export default defineConfig({
	accountId: "0ba86883f3164b9e0e5bcce7368ea67f", // personal account, NOT Tally
  worker: {
		name: "igloo",
		compatibilityDate: "2026-12-01",
		assets: {
			notFoundHandling: "single-page-application",
		},
	},
});
