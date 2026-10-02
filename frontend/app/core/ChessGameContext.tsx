"use client";

import {
	type ReactNode,
	createContext,
	useCallback,
	useContext,
	useMemo,
	useState,
} from "react";
import { Chess, type Move, type Square } from "chess.js";
import { STARTING_FEN, toMoveSummary, type MoveSummary } from "./types";

interface ChessGameState {
	/** Current position as FEN. */
	fen: string;
	/** SAN move history (paired into full-move rows by consumers). */
	history: MoveSummary[];
	/** True while a promotion choice is pending. */
	pendingPromotion: { from: Square; to: Square } | null;
	/** Board orientation ("w" = white at bottom). */
	orientation: "w" | "b";
	lastMove: { from: Square; to: Square } | null;

	/** Attempt a move; validates via chess.js and queues promotion choice. */
	makeMove: (from: Square, to: Square, promotion?: string) => Move | null;
	/** Resolve a queued promotion (returns the completed move). */
	completePromotion: (promotion: string) => Move | null;
	/** Cancel a queued promotion. */
	cancelPromotion: () => void;
	/** Undo the last full move (white + black). */
	undo: () => void;
	/** Reset to the starting position. */
	reset: () => void;
	/** Load an arbitrary FEN (throws on invalid input). */
	loadFen: (fen: string) => void;
	/** Flip board orientation. */
	flipOrientation: () => void;
	setOrientation: (orientation: "w" | "b") => void;
}

const ChessGameContext = createContext<ChessGameState | null>(null);

/** Low-level context access (may be null outside a provider). */
export { ChessGameContext };

export function ChessProvider({
	children,
	initialFen = STARTING_FEN,
}: {
	children: ReactNode;
	initialFen?: string;
}) {
	// The chess.js instance owns the real position; keep it in sync with the
	// requested initial FEN so moves are legal from the first click.
	const chess = useMemo(() => new Chess(initialFen), [initialFen]);
	const [fen, setFen] = useState(initialFen);
	const [history, setHistory] = useState<MoveSummary[]>([]);
	const [pendingPromotion, setPendingPromotion] = useState<{
		from: Square;
		to: Square;
	} | null>(null);
	const [orientation, setOrientationState] = useState<"w" | "b">("w");
	const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(
		null,
	);

	const sync = useCallback(() => {
		setFen(chess.fen());
		setHistory(chess.history({ verbose: true }).map(toMoveSummary));
	}, [chess]);

	const makeMove = useCallback(
		(from: Square, to: Square, promotion?: string): Move | null => {
			try {
				// Queue a promotion choice instead of auto-queening.
				const moves = chess.moves({ verbose: true, square: from }) as Move[];
				const isPromotion = moves.some(
					(m) => m.to === to && m.promotion !== undefined,
				);
				if (isPromotion && !promotion) {
					setPendingPromotion({ from, to });
					return null;
				}

				const move = chess.move({ from, to, promotion });
				sync();
				setLastMove({ from: move.from, to: move.to });
				return move;
			} catch {
				return null;
			}
		},
		[chess, sync],
	);

	const completePromotion = useCallback(
		(promotion: string): Move | null => {
			if (!pendingPromotion) return null;
			try {
				const move = chess.move({
					from: pendingPromotion.from,
					to: pendingPromotion.to,
					promotion,
				});
				setPendingPromotion(null);
				sync();
				setLastMove({ from: move.from, to: move.to });
				return move;
			} catch {
				setPendingPromotion(null);
				return null;
			}
		},
		[chess, pendingPromotion, sync],
	);

	const cancelPromotion = useCallback(
		() => setPendingPromotion(null),
		[],
	);

	const undo = useCallback(() => {
		chess.undo();
		chess.undo();
		setPendingPromotion(null);
		setLastMove(null);
		sync();
	}, [chess, sync]);

	const reset = useCallback(() => {
		chess.reset();
		setPendingPromotion(null);
		setLastMove(null);
		sync();
	}, [chess, sync]);

	const loadFen = useCallback(
		(nextFen: string) => {
			chess.load(nextFen);
			setPendingPromotion(null);
			setLastMove(null);
			sync();
		},
		[chess, sync],
	);

	const flipOrientation = useCallback(
		() => setOrientationState((o) => (o === "w" ? "b" : "w")),
		[],
	);

	const value = useMemo<ChessGameState>(
		() => ({
			fen,
			history,
			pendingPromotion,
			orientation,
			lastMove,
			makeMove,
			completePromotion,
			cancelPromotion,
			undo,
			reset,
			loadFen,
			flipOrientation,
			setOrientation: setOrientationState,
		}),
		[
			fen,
			history,
			pendingPromotion,
			orientation,
			lastMove,
			makeMove,
			completePromotion,
			cancelPromotion,
			undo,
			reset,
			loadFen,
			flipOrientation,
		],
	);

	return (
		<ChessGameContext.Provider value={value}>
			{children}
		</ChessGameContext.Provider>
	);
}

export function useChessGame(): ChessGameState {
	const ctx = useContext(ChessGameContext);
	if (!ctx) {
		throw new Error("useChessGame must be used within a <ChessProvider>");
	}
	return ctx;
}
