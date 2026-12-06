import { describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { ChessProvider, useChessGame } from "./ChessGameContext";

vi.mock("@/app/lib/moveSound", () => ({ playMoveSound: vi.fn() }));

function wrapper({ children }: { children: ReactNode }) {
	return <ChessProvider>{children}</ChessProvider>;
}

describe("ChessGameContext", () => {
	it("starts at the initial position", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		expect(result.current.fen).toContain("rnbqkbnr/pppppppp");
		expect(result.current.history).toHaveLength(0);
	});

	it("validates and applies legal moves", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		let move: unknown;
		act(() => {
			move = result.current.makeMove("e2", "e4");
		});
		expect(move).not.toBeNull();
		expect(result.current.fen).toContain("4P3");
		expect(result.current.history).toHaveLength(1);
	});

	it("rejects illegal moves without changing state", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		let move: unknown;
		act(() => {
			move = result.current.makeMove("e2", "e5");
		});
		expect(move).toBeNull();
		expect(result.current.history).toHaveLength(0);
	});

	it("queues promotion instead of auto-queening", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		// Load a position one move before promotion.
		act(() => {
			result.current.loadFen("k7/6P1/8/8/8/8/8/K7 w - - 0 1");
		});
		let move: unknown;
		act(() => {
			move = result.current.makeMove("g7", "g8");
		});
		expect(move).toBeNull();
		expect(result.current.pendingPromotion).toEqual({ from: "g7", to: "g8" });

		act(() => {
			move = result.current.completePromotion("q");
		});
		expect(move).not.toBeNull();
		expect(result.current.fen).toContain("Q");
		expect(result.current.pendingPromotion).toBeNull();
	});

	it("can cancel a queued promotion", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		act(() => {
			result.current.loadFen("k7/6P1/8/8/8/8/8/K7 w - - 0 1");
		});
		act(() => {
			result.current.makeMove("g7", "g8");
		});
		act(() => {
			result.current.cancelPromotion();
		});
		expect(result.current.pendingPromotion).toBeNull();
		expect(result.current.fen).toContain("6P1");
	});

	it("undoes a full move pair", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		act(() => {
			result.current.makeMove("e2", "e4");
			result.current.makeMove("e7", "e5");
		});
		expect(result.current.history).toHaveLength(2);
		act(() => {
			result.current.undo();
		});
		expect(result.current.history).toHaveLength(0);
	});

	it("resets to the starting position", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		act(() => {
			result.current.makeMove("d2", "d4");
		});
		act(() => {
			result.current.reset();
		});
		expect(result.current.history).toHaveLength(0);
		expect(result.current.fen).toContain("rnbqkbnr/pppppppp");
	});

	it("loads an arbitrary FEN", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		act(() => {
			result.current.loadFen("k7/6P1/8/8/8/8/8/K7 w - - 0 1");
		});
		expect(result.current.fen).toContain("k7/6P1");
	});

	it("applies a SAN reply through chess.js and ignores an illegal one", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		let applied: unknown;
		act(() => {
			applied = result.current.makeMoveSan("e4");
		});
		expect(applied).not.toBeNull();
		expect(result.current.fen).toContain("4P3");

		// The bot's reply, as SAN, is applied the same way.
		act(() => {
			applied = result.current.makeMoveSan("e5");
		});
		expect(applied).not.toBeNull();
		expect(result.current.history.map((m) => m.san)).toEqual(["e4", "e5"]);

		// An illegal SAN is ignored, not thrown.
		let illegal: unknown;
		act(() => {
			illegal = result.current.makeMoveSan("Qd8");
		});
		expect(illegal).toBeNull();
		expect(result.current.history).toHaveLength(2);
	});

	it("returns the game PGN", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		act(() => {
			result.current.makeMove("e2", "e4");
			result.current.makeMove("e7", "e5");
		});
		expect(result.current.getPgn()).toContain("1. e4 e5");
	});

	it("flips orientation", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });
		expect(result.current.orientation).toBe("w");
		act(() => {
			result.current.flipOrientation();
		});
		expect(result.current.orientation).toBe("b");
	});
});
