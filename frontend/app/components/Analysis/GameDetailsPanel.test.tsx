import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { GameDetail } from "@/app/lib/api";
import { GameDetailsPanel } from "./GameDetailsPanel";

const game: GameDetail = {
	id: "game-1",
	platform: "CHESS_COM",
	externalId: "https://www.chess.com/game/live/123",
	source: "IMPORTED",
	pgn: "1. e4 e5 *",
	whiteUsername: "alice",
	blackUsername: "bob",
	whiteRating: 1500,
	blackRating: 1600,
	result: "WIN",
	timeControl: "600+5",
	timeClass: "RAPID",
	rated: true,
	openingName: "Italian Game",
	playedAt: "2026-11-20T18:30:00.000Z",
	account: { id: "acc-1", username: "alice", platform: "CHESS_COM" },
};

describe("GameDetailsPanel", () => {
	it("shows which player had which colour and the full game record", () => {
		render(<GameDetailsPanel game={game} isSample={false} />);

		expect(screen.getByText("White")).toBeInTheDocument();
		expect(screen.getByText("Black")).toBeInTheDocument();
		expect(screen.getByText("alice")).toBeInTheDocument();
		expect(screen.getByText("bob")).toBeInTheDocument();
		expect(screen.getByText("(1500)")).toBeInTheDocument();
		expect(screen.getByText("(1600)")).toBeInTheDocument();
		expect(screen.getByText("you")).toBeInTheDocument();

		expect(screen.getByText("chess.com · alice")).toBeInTheDocument();
		expect(screen.getByText("Win")).toBeInTheDocument();
		expect(screen.getByText("600+5 · rapid · rated")).toBeInTheDocument();
		expect(screen.getByText("Italian Game")).toBeInTheDocument();
		expect(screen.getByText("Imported from platform")).toBeInTheDocument();
		expect(screen.getByText(/2026/)).toBeInTheDocument();

		const original = screen.getByRole("link", {
			name: /view the original game on chess\.com/i,
		});
		expect(original).toHaveAttribute(
			"href",
			"https://www.chess.com/game/live/123",
		);
	});

	it("shows the stored account-relative result and marks the account's player", () => {
		render(
			<GameDetailsPanel
				game={{
					...game,
					whiteUsername: "bob",
					blackUsername: "alice",
					result: "WIN",
				}}
				isSample={false}
			/>,
		);

		expect(screen.getByText("Your result")).toBeInTheDocument();
		expect(screen.getByText("Win")).toBeInTheDocument();
		expect(screen.getByText("you")).toBeInTheDocument();
	});

	it("shows the result without a you marker when the account is not a player", () => {
		render(
			<GameDetailsPanel
				game={{ ...game, account: { ...game.account!, username: "carol" } }}
				isSample={false}
			/>,
		);

		expect(screen.getByText("Your result")).toBeInTheDocument();
		expect(screen.getByText("Win")).toBeInTheDocument();
		expect(screen.queryByText("you")).toBeNull();
	});

	it("builds a Lichess URL from the stored game id", () => {
		render(
			<GameDetailsPanel
				game={{
					...game,
					platform: "LICHESS",
					externalId: "abcd1234",
					account: { id: "acc-2", username: "alice", platform: "LICHESS" },
				}}
				isSample={false}
			/>,
		);

		expect(
			screen.getByRole("link", { name: /view the original game on lichess/i }),
		).toHaveAttribute("href", "https://lichess.org/abcd1234");
	});

	it("degrades gracefully when optional metadata is missing", () => {
		render(
			<GameDetailsPanel
				game={{
					id: "game-2",
					platform: "CHESS_COM",
					externalId: "",
					source: "MANUAL",
					pgn: "1. e4 *",
					whiteUsername: null,
					blackUsername: null,
				}}
				isSample={false}
			/>,
		);

		expect(screen.getAllByText("Unknown player")).toHaveLength(2);
		expect(screen.getAllByText("Not recorded")).toHaveLength(3);
		expect(screen.getByText("Unclassified")).toBeInTheDocument();
		expect(screen.getByText("Played in GML")).toBeInTheDocument();
		expect(screen.queryByRole("link")).toBeNull();
	});

	it("labels the study game and its historical players", () => {
		render(<GameDetailsPanel game={null} isSample />);

		expect(screen.getByText("Sample")).toBeInTheDocument();
		expect(screen.getByText("Adolf Anderssen")).toBeInTheDocument();
		expect(screen.getByText("Lionel Kieseritzky")).toBeInTheDocument();
		expect(screen.getByText(/King's Gambit/)).toBeInTheDocument();
		expect(screen.queryByRole("link")).toBeNull();
	});

	it("renders nothing for a pasted PGN with no stored game", () => {
		const { container } = render(
			<GameDetailsPanel game={null} isSample={false} />,
		);
		expect(container).toBeEmptyDOMElement();
	});
});
