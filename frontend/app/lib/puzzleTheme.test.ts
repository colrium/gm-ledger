import { describe, expect, it } from "vitest";
import { puzzleThemeLabel } from "./puzzleTheme";

describe("puzzleThemeLabel (M57)", () => {
	it("gives length categories full display names, never the bare slug", () => {
		expect(puzzleThemeLabel("short")).toBe("Short puzzles");
		expect(puzzleThemeLabel("long")).toBe("Long puzzles");
		expect(puzzleThemeLabel("veryLong")).toBe("Very long puzzles");
	});

	it("splits camelCase and mate counts into words", () => {
		expect(puzzleThemeLabel("backRankMate")).toBe("Back rank mate");
		expect(puzzleThemeLabel("hangingPiece")).toBe("Hanging piece");
		expect(puzzleThemeLabel("mateIn1")).toBe("Mate in 1");
		expect(puzzleThemeLabel("mateIn3")).toBe("Mate in 3");
		expect(puzzleThemeLabel("oneMove")).toBe("One move");
	});

	it("capitalises single word themes", () => {
		expect(puzzleThemeLabel("fork")).toBe("Fork");
		expect(puzzleThemeLabel("endgame")).toBe("Endgame");
	});
});
