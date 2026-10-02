import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { ChessProvider } from "@/app/core/ChessGameContext";
import { Chessboard } from "./Chessboard";
import { PositionInfo } from "./PositionInfo";

function wrapper({ children }: { children: ReactNode }) {
	return <ChessProvider>{children}</ChessProvider>;
}

describe("Chessboard", () => {
	it("renders 64 squares with coordinates", () => {
		render(<Chessboard />, { wrapper });
		expect(screen.getByRole("button", { name: "e4" })).toBeInTheDocument();
		// 8*8 = 64 square buttons.
		expect(screen.getAllByRole("button")).toHaveLength(64);
	});

	it("performs click-to-move: select e2, move to e4", async () => {
		const user = userEvent.setup();
		render(<Chessboard />, { wrapper });

		await user.click(screen.getByRole("button", { name: "White pawn on e2" }));
		await user.click(screen.getByRole("button", { name: "e4" }));

		// The pawn is now on e4 and e2 is empty again.
		expect(screen.getByRole("button", { name: "White pawn on e4" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "e2" })).toBeInTheDocument();
	});

	it("deselects the selected square on Escape", async () => {
		const user = userEvent.setup();
		render(<Chessboard />, { wrapper });

		await user.click(screen.getByRole("button", { name: /white pawn on e2/i }));
		expect(
			screen.getByRole("button", { name: /white pawn on e2, selected/i }),
		).toBeInTheDocument();

		await user.keyboard("{Escape}");
		expect(
			screen.queryByRole("button", { name: /white pawn on e2, selected/i }),
		).not.toBeInTheDocument();
	});

	it("opens the promotion dialog and applies the chosen piece", async () => {
		const user = userEvent.setup();
		// White pawn on g7, black king stuck in the corner: g7-g8 promotes.
		const promotionFen = "7k/6P1/8/8/8/8/8/K7 w - - 0 1";

		render(<Chessboard />, {
			wrapper: ({ children }: { children: ReactNode }) => (
				<ChessProvider initialFen={promotionFen}>{children}</ChessProvider>
			),
		});

		await user.click(screen.getByRole("button", { name: "White pawn on g7" }));
		await user.click(screen.getByRole("button", { name: "g8" }));

		const dialog = screen.getByRole("dialog", { name: /choose promotion piece/i });
		expect(dialog).toBeInTheDocument();

		// The dialog must not have moved the pawn yet.
		expect(
			screen.getByRole("button", { name: /^white pawn on g7/i }),
		).toBeInTheDocument();

		await user.click(
			within(dialog).getByRole("button", { name: "Promote to n" }),
		);

		expect(screen.getByRole("button", { name: "White knight on g8" })).toBeInTheDocument();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("shows the checkmate banner in PositionInfo", () => {
		// Fool's mate: after 1.f3 e5 2.g4 Qh4# it is White to move, mated.
		const matedFen = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";

		render(<PositionInfo />, {
			wrapper: ({ children }: { children: ReactNode }) => (
				<ChessProvider initialFen={matedFen}>{children}</ChessProvider>
			),
		});

		expect(screen.getByText(/Checkmate — Black wins/i)).toBeInTheDocument();
	});
});
