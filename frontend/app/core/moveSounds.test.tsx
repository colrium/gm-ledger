import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ChessProvider, useChessGame } from "./ChessGameContext";

vi.mock("@/app/lib/moveSound", () => ({ playMoveSound: vi.fn() }));

import { playMoveSound } from "@/app/lib/moveSound";

const sound = vi.mocked(playMoveSound);

const wrapper = ({ children }: { children: ReactNode }) => (
	<ChessProvider>{children}</ChessProvider>
);

beforeEach(() => {
	sound.mockClear();
});

describe("move sounds on the game context", () => {
	it("plays a quiet move, then a capture", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });

		act(() => {
			result.current.makeMove("e2", "e4");
		});
		expect(sound).toHaveBeenLastCalledWith("move");

		act(() => {
			result.current.makeMove("d7", "d5");
		});
		act(() => {
			result.current.makeMove("e4", "d5");
		});
		expect(sound).toHaveBeenLastCalledWith("capture");
		expect(sound).toHaveBeenCalledTimes(3);
	});

	it("sounds an engine reply applied as SAN", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });

		act(() => {
			result.current.makeMoveSan("e4");
		});
		expect(sound).toHaveBeenLastCalledWith("move");
	});

	it("uses the check sound for check and the checkmate sound for mate", () => {
		const { result } = renderHook(() => useChessGame(), {
			wrapper: ({ children }: { children: ReactNode }) => (
				<ChessProvider initialFen="k7/8/8/8/8/8/4K3/7R w - - 0 1">
					{children}
				</ChessProvider>
			),
		});

		act(() => {
			result.current.makeMove("h1", "h8");
		});
		expect(sound).toHaveBeenLastCalledWith("check");

		const mateGame = renderHook(() => useChessGame(), { wrapper });
		act(() => {
			mateGame.result.current.makeMoveSan("f3");
			mateGame.result.current.makeMoveSan("e5");
			mateGame.result.current.makeMoveSan("g4");
			mateGame.result.current.makeMoveSan("Qh4#");
		});
		expect(sound).toHaveBeenLastCalledWith("checkmate");
	});

	it("does not sound an illegal move", () => {
		const { result } = renderHook(() => useChessGame(), { wrapper });

		act(() => {
			expect(result.current.makeMove("e2", "e5")).toBeNull();
		});
		act(() => {
			expect(result.current.makeMoveSan("Qd8")).toBeNull();
		});
		expect(sound).not.toHaveBeenCalled();
	});
});
