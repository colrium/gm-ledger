import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * M50 design gate. Colour tokens in both themes are locked to DESIGN.md.
 * This snapshot fails on any change to a locked value. The extra tokens at
 * the end predate M40 (GREAT and BRILLIANT verdicts, board and eval helpers)
 * and are frozen here so they cannot drift silently either. The owner
 * confirmed on 2026-12-11 that great and brilliant stay as functional
 * extras outside the DESIGN.md front matter list.
 */
const LOCKED_DARK: Record<string, string> = {
	canvas: "#0b0d10",
	panel: "#12151a",
	raised: "#191d25",
	inset: "#08090c",
	seam: "#232a33",
	"seam-strong": "#303845",
	ink: "#e7eaef",
	muted: "#9ba5b2",
	dim: "#848f9c",
	accent: "#4c8dff",
	"accent-strong": "#6ba1ff",
	best: "#3fb27f",
	excellent: "#7cb342",
	good: "#b9a73b",
	inaccuracy: "#d99a2b",
	mistake: "#e2712e",
	blunder: "#dc4b41",
	"board-light": "#c3c8d0",
	"board-dark": "#8a93a1",
};

const LOCKED_LIGHT: Record<string, string> = {
	canvas: "#eff1f4",
	panel: "#ffffff",
	raised: "#f6f7f9",
	inset: "#e7eaee",
	seam: "#d9dde3",
	"seam-strong": "#c2c8d0",
	ink: "#14181d",
	muted: "#56606d",
	dim: "#6b7683",
	accent: "#1f63d6",
	best: "#1f7a55",
	excellent: "#4c7a1e",
	good: "#8a7a12",
	inaccuracy: "#a96708",
	mistake: "#b4521b",
	blunder: "#b32d26",
};

const FROZEN_EXTRAS_DARK: Record<string, string> = {
	text: "#e7eaef",
	"accent-ink": "#08090c",
	"board-edge": "#2f3542",
	great: "#2fb3c4",
	brilliant: "#a679f0",
	"board-mark": "#4c8dff",
	"board-coord": "#2f3542",
	"eval-white": "#e7eaef",
	"eval-black": "#39414e",
};

const FROZEN_EXTRAS_LIGHT: Record<string, string> = {
	text: "#14181d",
	"accent-ink": "#ffffff",
	"board-edge": "#2f3542",
	great: "#0f6f7c",
	brilliant: "#6d3fbd",
	"board-light": "#edeff2",
	"board-dark": "#9aa3af",
	"board-mark": "#1f63d6",
	"board-coord": "#2f3542",
	"eval-white": "#ffffff",
	"eval-black": "#6b7683",
};

function tokenBlock(css: string, selector: string): string {
	const start = css.indexOf(selector);
	if (start < 0) throw new Error(`selector not found: ${selector}`);
	const open = css.indexOf("{", start);
	const close = css.indexOf("\n}", open);
	if (close < 0) throw new Error(`unterminated block: ${selector}`);
	return css.slice(open, close);
}

function hexTokens(block: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const match of block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]+)/g)) {
		out[match[1].slice(2)] = match[2].toLowerCase();
	}
	return out;
}

describe("design tokens (M50 snapshot)", () => {
	const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
	const dark = hexTokens(tokenBlock(css, ":root,"));
	const light = hexTokens(tokenBlock(css, ":root.light"));

	it("keeps every locked dark token at its DESIGN.md value", () => {
		for (const [name, value] of Object.entries(LOCKED_DARK)) {
			expect(dark[name], `dark --${name}`).toBe(value);
		}
	});

	it("keeps every locked light token at its DESIGN.md value", () => {
		for (const [name, value] of Object.entries(LOCKED_LIGHT)) {
			expect(light[name], `light --${name}`).toBe(value);
		}
	});

	it("keeps frozen extras unchanged", () => {
		for (const [name, value] of Object.entries(FROZEN_EXTRAS_DARK)) {
			expect(dark[name], `dark extra --${name}`).toBe(value);
		}
		for (const [name, value] of Object.entries(FROZEN_EXTRAS_LIGHT)) {
			expect(light[name], `light extra --${name}`).toBe(value);
		}
	});

	it("uses the concentric radius scale, not the M40 scale", () => {
		expect(css).toContain("--radius-tight: 3px");
		expect(css).toContain("--radius-control: 6px");
		expect(css).toContain("--radius-panel: 10px");
		expect(css).toContain("--radius-surface: 14px");
		expect(css).toContain("--radius-board: 0px");
		expect(css).not.toMatch(/--radius-(card|panel|control):\s*(20|16|12)px/);
	});
});

function walk(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) out.push(...walk(full));
		else if (/\.(ts|tsx|css)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) {
			out.push(full);
		}
	}
	return out;
}

describe("hex literals (M50 check)", () => {
	it("has none in components and app pages outside the board stylesheet", () => {
		const roots = [join(process.cwd(), "app/components"), join(process.cwd(), "app/(app)")];
		const offenders: string[] = [];
		for (const root of roots) {
			for (const file of walk(root)) {
				// The board stylesheet holds piece and square tones that predate
				// the token system and are owned by the board, not components.
				if (file.endsWith("Chessboard.css")) continue;
				const text = readFileSync(file, "utf8");
				if (/#[0-9a-fA-F]{3,8}\b/.test(text)) offenders.push(file);
			}
		}
		expect(offenders).toEqual([]);
	});
});
