import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
	test: {
		environment: "jsdom",
		setupFiles: ["./vitest.setup.ts"],
		globals: true,
		include: ["app/**/*.test.{ts,tsx}"],
		coverage: {
			reporter: ["text", "lcov"],
			include: ["app/core/**", "app/store/**", "app/components/**", "app/hooks/**"],
		},
	},
	resolve: {
		alias: {
			"@": path.resolve(__dirname, "."),
		},
	},
});
