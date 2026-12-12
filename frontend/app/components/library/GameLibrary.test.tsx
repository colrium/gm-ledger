import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GameSummary, PlatformAccountSummary } from "@/app/lib/api";
import { setAutoResyncPreference } from "@/app/lib/autoResync";
import {
	recordPathname,
	resetRouteTracking,
} from "@/app/lib/routeTracking";
import { useAccountStore } from "@/app/store/accountStore";
import { GameLibrary } from "./GameLibrary";

const mocks = vi.hoisted(() => ({
	listGamesPage: vi.fn(),
	listAccounts: vi.fn(),
	syncGames: vi.fn(),
	startBatchAnalysis: vi.fn().mockResolvedValue({ queued: 2 }),
}));

type SocketHandler = (payload: { gameId?: string }) => void;

const socketMocks = vi.hoisted(() => {
	const handlers = new Map<string, Set<SocketHandler>>();
	const socket = {
		connected: true,
		emit: vi.fn(),
		on: (event: string, handler: SocketHandler) => {
			if (!handlers.has(event)) handlers.set(event, new Set());
			handlers.get(event)!.add(handler);
			return socket;
		},
		off: (event: string, handler: SocketHandler) => {
			handlers.get(event)?.delete(handler);
			return socket;
		},
	};
	return {
		socket,
		handlers,
		fire: (event: string, payload: { gameId?: string }) =>
			handlers.get(event)?.forEach((handler) => handler(payload)),
	};
});

vi.mock("@/app/lib/api", () => ({
	api: {
		listGamesPage: mocks.listGamesPage,
		listAccounts: mocks.listAccounts,
		syncGames: mocks.syncGames,
	},
}));

vi.mock("@/app/lib/analysisApi", () => ({
	startBatchAnalysis: mocks.startBatchAnalysis,
}));

vi.mock("@/app/utils/socket", () => ({
	ensureSocket: () => socketMocks.socket,
	requestOverSocket: vi.fn().mockResolvedValue(null),
}));

const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
	useRouter: () => router,
}));

function games(count: number, prefix: string): GameSummary[] {
	return Array.from({ length: count }, (_, i) => ({
		id: `${prefix}-${i}`,
		platform: "LICHESS",
		externalId: `${prefix}-${i}`,
		timeClass: "BLITZ",
		whiteUsername: "anna",
		blackUsername: `opponent-${i}`,
		result: "WIN",
		endReason: "resignation",
		openingName: "Sicilian Defence",
		playedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
		hasAnalysis: false,
		analysisStatus: null,
	}));
}

const ACCOUNT_ROW: PlatformAccountSummary = {
	id: "acc-1",
	platform: "LICHESS",
	username: "anna",
	lastSyncAt: null,
	createdAt: "2026-01-01T00:00:00.000Z",
	gameCount: 25,
};

async function settle() {
	await waitFor(() => expect(mocks.listGamesPage).toHaveBeenCalled());
}

describe("GameLibrary", () => {
	beforeEach(() => {
		mocks.listGamesPage.mockReset();
		mocks.listAccounts.mockReset();
		mocks.syncGames.mockReset();
		mocks.startBatchAnalysis.mockReset();
		mocks.startBatchAnalysis.mockResolvedValue({ queued: 2 });
		socketMocks.handlers.clear();
		socketMocks.socket.emit.mockClear();
		socketMocks.socket.connected = true;
		mocks.listAccounts.mockResolvedValue([ACCOUNT_ROW]);
		setAutoResyncPreference(false);
		router.push.mockReset();
		resetRouteTracking();
		useAccountStore.setState({
			userId: "user-1",
			accountsOwner: "user-1",
			accounts: [
				{ platform: "LICHESS", username: "anna", accountId: "acc-1" },
			],
		});
	});

	it("loads exactly one 20-row page on mount", async () => {
		mocks.listGamesPage.mockResolvedValue({
			data: games(20, "g"),
			nextCursor: "cursor-2",
		});

		render(<GameLibrary />);
		await settle();

		expect(mocks.listGamesPage).toHaveBeenCalledTimes(1);
		expect(mocks.listGamesPage).toHaveBeenCalledWith(
			expect.objectContaining({ take: 20, cursor: null }),
		);
		expect(await screen.findByText("Page 1")).toBeInTheDocument();
		// The archive is not walked: one request, not one per cursor page.
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(mocks.listGamesPage).toHaveBeenCalledTimes(1);
	}, 15000);

	it("sends one cursor request when the page changes", async () => {
		const user = userEvent.setup();
		mocks.listGamesPage
			.mockResolvedValueOnce({ data: games(20, "a"), nextCursor: "cursor-2" })
			.mockResolvedValueOnce({ data: games(5, "b"), nextCursor: null });

		render(<GameLibrary />);
		await settle();
		await screen.findByText("Page 1");

		await user.click(screen.getByRole("button", { name: /next/i }));

		await waitFor(() =>
			expect(mocks.listGamesPage).toHaveBeenCalledTimes(2),
		);
		expect(mocks.listGamesPage).toHaveBeenLastCalledWith(
			expect.objectContaining({ cursor: "cursor-2", take: 20 }),
		);
		expect(await screen.findByText("Page 2")).toBeInTheDocument();
	}, 15000);

	it("resets to page one when a server-side filter changes", async () => {
		const user = userEvent.setup();
		mocks.listGamesPage
			.mockResolvedValueOnce({ data: games(20, "a"), nextCursor: "cursor-2" })
			.mockResolvedValueOnce({ data: games(20, "b"), nextCursor: "cursor-3" })
			.mockResolvedValueOnce({ data: games(2, "c"), nextCursor: null });

		render(<GameLibrary />);
		await settle();
		await screen.findByText("Page 1");
		await user.click(screen.getByRole("button", { name: /next/i }));
		await screen.findByText("Page 2");

		await user.selectOptions(
			screen.getByLabelText("Filter by platform"),
			"CHESS_COM",
		);

		await waitFor(() =>
			expect(mocks.listGamesPage).toHaveBeenCalledTimes(3),
		);
		expect(mocks.listGamesPage).toHaveBeenLastCalledWith(
			expect.objectContaining({
				cursor: null,
				platform: "CHESS_COM",
			}),
		);
		expect(await screen.findByText("Page 1")).toBeInTheDocument();
	}, 15000);

	it("keeps Refresh local when auto-resync is off", async () => {
		const user = userEvent.setup();
		mocks.listGamesPage.mockResolvedValue({
			data: games(20, "a"),
			nextCursor: "cursor-2",
		});

		render(<GameLibrary />);
		await settle();
		await screen.findByText("Page 1");
		mocks.listGamesPage.mockClear();

		await user.click(screen.getByRole("button", { name: /refresh/i }));

		await waitFor(() => expect(mocks.listGamesPage).toHaveBeenCalledTimes(1));
		expect(mocks.syncGames).not.toHaveBeenCalled();
	}, 15000);

	it("resyncs before loading the page when Refresh is pressed", async () => {
		const user = userEvent.setup();
		setAutoResyncPreference(true);
		mocks.syncGames.mockResolvedValue({ imported: 2, skipped: 18 });
		mocks.listGamesPage.mockResolvedValue({
			data: games(20, "a"),
			nextCursor: "cursor-2",
		});

		render(<GameLibrary />);
		await settle();
		await screen.findByText("Page 1");
		mocks.listGamesPage.mockClear();

		await user.click(screen.getByRole("button", { name: /refresh/i }));

		await waitFor(() => expect(mocks.listGamesPage).toHaveBeenCalledTimes(1));
		expect(mocks.syncGames).toHaveBeenCalledWith("user-1", "LICHESS", "anna");
		expect(mocks.syncGames.mock.invocationCallOrder[0]).toBeLessThan(
			mocks.listGamesPage.mock.invocationCallOrder[0],
		);
		expect(
			await screen.findByText(/Resynced 1 of 1 account/),
		).toBeInTheDocument();
	}, 15000);

	it("resyncs once when the route enters the library", async () => {
		setAutoResyncPreference(true);
		recordPathname("/settings");
		recordPathname("/library");
		mocks.syncGames.mockResolvedValue({ imported: 2, skipped: 18 });
		mocks.listGamesPage.mockResolvedValue({
			data: games(20, "a"),
			nextCursor: "cursor-2",
		});

		render(<GameLibrary />);

		await waitFor(() => expect(mocks.syncGames).toHaveBeenCalledTimes(1));
		expect(
			await screen.findByText(/Resynced 1 of 1 account/),
		).toBeInTheDocument();
		// The initial page plus one reload after the import.
		await waitFor(() => expect(mocks.listGamesPage).toHaveBeenCalledTimes(2));
	}, 15000);

	it("clears the Syncing state and reloads after a StrictMode remount", async () => {
		setAutoResyncPreference(true);
		recordPathname("/settings");
		recordPathname("/library");
		mocks.syncGames.mockResolvedValue({ imported: 2, skipped: 18 });
		mocks.listGamesPage.mockResolvedValue({
			data: games(20, "a"),
			nextCursor: null,
		});

		render(
			<StrictMode>
				<GameLibrary />
			</StrictMode>,
		);

		await waitFor(() => expect(mocks.syncGames).toHaveBeenCalledTimes(1));
		const syncOrder = mocks.syncGames.mock.invocationCallOrder[0];
		const lastLoad = () => {
			const order = mocks.listGamesPage.mock.invocationCallOrder;
			return order[order.length - 1];
		};

		// The import reloads the page even though the mount was torn down and
		// recreated, and the button is handed back instead of staying disabled.
		await waitFor(() => expect(lastLoad()).toBeGreaterThan(syncOrder));
		expect(
			await screen.findByRole("button", { name: /refresh/i }),
		).toBeEnabled();
	}, 15000);

	it("does not resync on library entry when auto-resync is off", async () => {
		recordPathname("/settings");
		recordPathname("/library");
		mocks.listGamesPage.mockResolvedValue({
			data: games(20, "a"),
			nextCursor: "cursor-2",
		});

		render(<GameLibrary />);
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(mocks.syncGames).not.toHaveBeenCalled();
		expect(mocks.listGamesPage).toHaveBeenCalledTimes(1);
	}, 15000);

	it("opens a game in the analysis workspace when its row is clicked", async () => {
		const user = userEvent.setup();
		mocks.listGamesPage.mockResolvedValue({
			data: games(2, "row"),
			nextCursor: null,
		});

		render(<GameLibrary />);
		await settle();

		await user.click(await screen.findByText("anna vs opponent-0"));
		expect(router.push).toHaveBeenCalledWith("/analyze?gameId=row-0");
	}, 15000);

	it("updates a queued row live when its analysis completes over the socket", async () => {
		const user = userEvent.setup();
		const pending = games(2, "row").map((game) => ({
			...game,
			analysisStatus: "PENDING" as const,
		}));
		const completed = games(2, "row").map((game) => ({
			...game,
			analysisStatus: "COMPLETED" as const,
			hasAnalysis: true,
			accuracyWhite: 88,
			accuracyBlack: 81,
			evalSeries: [0.2, -0.4],
			evalClassifications: ["BEST", "BLUNDER"],
		}));
		mocks.listGamesPage
			.mockResolvedValueOnce({ data: games(2, "row"), nextCursor: null })
			.mockResolvedValueOnce({ data: pending, nextCursor: null })
			.mockResolvedValue({ data: completed, nextCursor: null });

		render(<GameLibrary />);
		await settle();
		await screen.findByText("Page 1");

		await user.click(screen.getByRole("button", { name: /analyse 2/i }));

		// Subscribed before the batch went out, badges flipped by the
		// post-queue reload, and the copy promises live updates.
		expect(socketMocks.socket.emit).toHaveBeenCalledWith(
			"analyze:subscribe",
			{ gameId: "row-0" },
		);
		expect(mocks.startBatchAnalysis).toHaveBeenCalledWith(["row-0", "row-1"]);
		expect(await screen.findAllByText("Queued")).toHaveLength(2);
		expect(screen.getByText(/update here as/)).toBeInTheDocument();
		await waitFor(() => expect(mocks.listGamesPage).toHaveBeenCalledTimes(2));

		// Per-ply progress alone reloads nothing.
		act(() => socketMocks.fire("analyze:progress", { gameId: "row-0" }));
		await new Promise((resolve) => setTimeout(resolve, 450));
		expect(mocks.listGamesPage).toHaveBeenCalledTimes(2);

		// Completion arrives over the socket: the page reloads itself, badges
		// and graphs included, with no Refresh click.
		act(() => socketMocks.fire("analyze:complete", { gameId: "row-0" }));
		await waitFor(() => expect(mocks.listGamesPage).toHaveBeenCalledTimes(3), {
			timeout: 5000,
		});
		expect(await screen.findAllByText("Analyzed")).toHaveLength(2);
		expect(
			screen.getAllByRole("img", { name: /Evaluation graph over 2 moves/ }),
		).toHaveLength(2);
	}, 15000);

	it("keeps the signed-out library on labelled sample data", async () => {
		useAccountStore.setState({
			userId: null,
			accountsOwner: null,
			accounts: [],
		});

		render(<GameLibrary />);

		expect(
			screen.getByText("Sign in to see your games"),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Synthetic games shown for layout only/),
		).toBeInTheDocument();
		expect(mocks.listGamesPage).not.toHaveBeenCalled();
	});
});