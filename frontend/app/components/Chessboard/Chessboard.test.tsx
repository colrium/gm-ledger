import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { ChessProvider } from "@/app/core/ChessGameContext";
import { STARTING_FEN } from "@/app/core/types";
import { Chessboard } from "./Chessboard";
import { PositionInfo } from "./PositionInfo";
import { BestMoveArrow } from "../Analysis/BestMoveArrow";

vi.mock("@/app/lib/moveSound", () => ({ playMoveSound: vi.fn() }));

import { playMoveSound } from "@/app/lib/moveSound";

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

	it("mounts on a flat plate with coordinates inside the board and keeps heat and pieces-off working", () => {
		const { container } = render(
			<Chessboard
				position={STARTING_FEN}
				mounted
				hidePieces
				heat={{ e4: 0.8 }}
			/>,
			{ wrapper },
		);
		const mount = screen.getByTestId("board-mount");
		expect(mount).toBeInTheDocument();
		// Flat plate: no shadow of its own (jsdom reports none as empty).
		expect(["", "none"]).toContain(getComputedStyle(mount).boxShadow);
		expect(container.querySelector(".square-heat-layer")).not.toBeNull();
		expect(container.querySelector(".piece-icon")).toBeNull();
		// Rank and file labels sit inside the squares themselves.
		expect(screen.getByText("8")).toBeInTheDocument();
		expect(screen.getByText("h")).toBeInTheDocument();
	});

	it("renders a big clock that only turns to the danger colour under ten seconds", () => {
		render(
			<Chessboard
				position="7k/8/8/8/8/8/8/K7 w - - 0 1"
				playerDetails={{
					white: { name: "You", clockSeconds: 7 },
					black: { name: "Bot", clockSeconds: 42 },
				}}
			/>,
			{ wrapper },
		);
		const low = screen.getByLabelText("Clock 0:07");
		expect(low.style.color).toContain("blunder");
		const calm = screen.getByLabelText("Clock 0:42");
		expect(calm.style.color).toContain("ink");
	});

	it("anchors the best-move arrow to the board, not the player panels", () => {
		const { container } = render(
			<Chessboard
				boardOverlay={
					<BestMoveArrow bestMoveUci="e2e4" bestMoveSan="e4" />
				}
				playerDetails={{
					white: { name: "White player" },
					black: { name: "Black player" },
				}}
			/>,
			{ wrapper },
		);

		const arrow = screen.getByRole("img", { name: "Engine's best move: e4" });
		expect(arrow.parentElement).toBe(
			container.querySelector(".chessboard"),
		);
	});

	it("shows only the positive material advantage for each player", () => {
		const playerDetails = {
			white: { name: "White player" },
			black: { name: "Black player" },
		};
		const whiteAdvantageFen = "7k/8/8/8/8/8/8/KQ6 w - - 0 1";

		render(
			<Chessboard position={whiteAdvantageFen} playerDetails={playerDetails} />,
			{ wrapper },
		);

		const whitePanel = screen.getByRole("region", {
			name: "White player details",
		});
		const blackPanel = screen.getByRole("region", {
			name: "Black player details",
		});

		expect(within(whitePanel).getByText("+9 pts")).toBeInTheDocument();
		expect(within(blackPanel).queryByText(/pts/)).not.toBeInTheDocument();
	});

	it("shows no material points when neither player has an advantage", () => {
		const playerDetails = {
			white: { name: "White player" },
			black: { name: "Black player" },
		};
		const equalMaterialFen = "7k/8/8/8/8/8/8/K7 w - - 0 1";

		render(
			<Chessboard position={equalMaterialFen} playerDetails={playerDetails} />,
			{ wrapper },
		);

		expect(screen.queryByText(/pts/)).not.toBeInTheDocument();
	});

	it("shows the positive advantage for Black when Black is ahead", () => {
		const playerDetails = {
			white: { name: "White player" },
			black: { name: "Black player" },
		};
		const blackAdvantageFen = "kq6/8/8/8/8/8/8/K7 w - - 0 1";

		render(
			<Chessboard position={blackAdvantageFen} playerDetails={playerDetails} />,
			{ wrapper },
		);

		const blackPanel = screen.getByRole("region", {
			name: "Black player details",
		});
		const whitePanel = screen.getByRole("region", {
			name: "White player details",
		});

		expect(within(blackPanel).getByText("+9 pts")).toBeInTheDocument();
		expect(within(whitePanel).queryByText(/pts/)).not.toBeInTheDocument();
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

	it("plays the illegal-move sound for an invalid board attempt", async () => {
		const user = userEvent.setup();
		vi.mocked(playMoveSound).mockClear();
		render(<Chessboard />, { wrapper });

		await user.click(screen.getByRole("button", { name: "White pawn on e2" }));
		await user.click(screen.getByRole("button", { name: "e5" }));

		expect(playMoveSound).toHaveBeenCalledWith("illegal_move");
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

	it("lays the checkmated king down and marks its square", () => {
		// Fool's mate: 1.f3 e5 2.g4 Qh4# leaves White to move and mated.
		const matedFen =
			"rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";
		const { container } = render(<Chessboard position={matedFen} />);

		const kingSquare = screen.getByRole("button", {
			name: /White king on e1, checkmated/,
		});
		expect(kingSquare.querySelector(".piece-fallen")).not.toBeNull();
		expect(kingSquare.querySelector(".square-mate-mark")).not.toBeNull();
		expect(container.querySelectorAll(".square-mate-mark")).toHaveLength(1);
	});

	it("shows the check ring without a mate mark when the king is only in check", () => {
		// A rook on e2 checks the white king on e1; the king can step to d1.
		const checkedFen = "4k3/8/8/8/8/8/4r3/4K3 w - - 0 1";
		const { container } = render(<Chessboard position={checkedFen} />);

		const kingSquare = screen.getByRole("button", {
			name: /White king on e1/,
		});
		expect(kingSquare.className).toContain("square-in-check");
		expect(kingSquare.querySelector(".square-mate-mark")).toBeNull();
		expect(container.querySelector(".piece-fallen")).toBeNull();
	});

	it("renders player badges and rings only the emphasised side", () => {
		render(
			<Chessboard
				position={STARTING_FEN}
				playerDetails={{
					white: {
						name: "You",
						badges: ["Fork", "Mate in 1"],
						emphasis: true,
					},
					black: { name: "Puzzle" },
				}}
			/>,
		);

		const white = screen.getByRole("region", {
			name: "White player details",
		});
		const black = screen.getByRole("region", {
			name: "Black player details",
		});

		expect(within(white).getByText("Fork")).toBeInTheDocument();
		expect(within(white).getByText("Mate in 1")).toBeInTheDocument();
		expect(white.className).toContain("board-player-panel--emphasis");
		expect(within(black).queryByText("Fork")).toBeNull();
		expect(black.className).not.toContain("board-player-panel--emphasis");
	});

	it("shows the checkmate banner in PositionInfo", () => {
		// Fool's mate: after 1.f3 e5 2.g4 Qh4# it is White to move, mated.
		const matedFen = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";

		render(<PositionInfo />, {
			wrapper: ({ children }: { children: ReactNode }) => (
				<ChessProvider initialFen={matedFen}>{children}</ChessProvider>
			),
		});

		expect(screen.getByText(/Checkmate: Black wins/i)).toBeInTheDocument();
	});
});
