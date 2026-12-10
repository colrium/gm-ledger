"use client";

import { Chess, type Square } from "chess.js";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Chessboard } from "@/app/components/Chessboard/Chessboard";
import {
	Badge,
	Button,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
} from "@/app/components/ui";
import {
	insightsApi,
	type GuessGame,
	type GuessPosition,
	type GuessResult,
} from "@/app/lib/insightsApi";

/**
 * Replay one of your games to your first error, then find a better move
 * before the engine answers. The server scores the guess against both the
 * move you played and the engine's choice.
 */
export function GuessYourMove() {
	const [games, setGames] = useState<GuessGame[] | null>(null);
	const [gameId, setGameId] = useState<string | null>(null);
	// Loaded rows carry the game they belong to, so switching games cannot
	// show the previous position or answer for a moment.
	const [loaded, setLoaded] = useState<{ gameId: string; position: GuessPosition } | null>(null);
	const [answer, setAnswer] = useState<{ gameId: string; result: GuessResult } | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const position = loaded && loaded.gameId === gameId ? loaded.position : null;
	const result = answer && answer.gameId === gameId ? answer.result : null;

	useEffect(() => {
		insightsApi.guess
			.games()
			.then((rows) => {
				setGames(rows);
				setGameId((current) => current ?? rows[0]?.id ?? null);
			})
			.catch((err: Error) => setError(err.message))
			.finally(() => setLoading(false));
	}, []);

	useEffect(() => {
		if (!gameId) return;
		let active = true;
		insightsApi.guess
			.position(gameId)
			.then((payload) => {
				if (!active) return;
				setLoaded({ gameId, position: payload });
				setError(null);
			})
			.catch((err: Error) => {
				if (active) setError(err.message);
			});
		return () => {
			active = false;
		};
	}, [gameId]);

	const attempt = useCallback(
		async (from: Square, to: Square) => {
			if (!position || result) return false;
			const chess = new Chess(position.fen);
			const legal = (
				chess.moves({ square: from, verbose: true }) as Array<{
					to: string;
					promotion?: string;
				}>
			).find((move) => move.to === to);
			if (!legal) return false;
			const uci = `${from}${to}${legal.promotion ? "q" : ""}`;
			try {
				const judged = await insightsApi.guess.attempt(
					position.gameId,
					position.ply,
					uci,
				);
				setAnswer({ gameId: position.gameId, result: judged });
			} catch (err) {
				setError((err as Error).message);
			}
			return true;
		},
		[position, result],
	);

	return (
		<div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-[minmax(0,720px)_minmax(0,1fr)] lg:items-start">
			<div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-20">
				{position ? (
					<Chessboard
						position={position.fen}
						orientation={position.playerColor}
						disabled={Boolean(result)}
						playableColor={position.playerColor}
						playerDetails={{
							white: {
								name: position.playerColor === "w" ? "You" : "Your opponent",
								label: position.playerColor === "w" ? "White" : "Black",
								emphasis: position.playerColor === "w",
							},
							black: {
								name: position.playerColor === "b" ? "You" : "Your opponent",
								label: position.playerColor === "b" ? "Black" : "White",
								emphasis: position.playerColor === "b",
							},
						}}
						onMoveAttempt={(from, to) => {
							void attempt(from, to);
							return true;
						}}
					/>
				) : (
					<div className="flex aspect-square w-full max-w-[640px] items-center justify-center rounded-[var(--radius-panel)] border border-seam bg-panel">
						{loading ? (
							<span className="flex items-center gap-2 text-xs text-dim">
								<Spinner size="sm" label="Loading game" />
								Finding your first error…
							</span>
						) : (
							<span className="max-w-[36ch] px-4 text-center text-xs leading-relaxed text-dim">
								{error ?? "Pick an analysed game to start."}
							</span>
						)}
					</div>
				)}
				{games && games.length > 0 && (
					<label className="flex flex-col gap-1.5">
						<span className="text-xs font-medium text-muted">Game</span>
						<select
							value={gameId ?? ""}
							onChange={(event) => setGameId(event.target.value)}
							className="h-9 w-full rounded-[var(--radius-control)] border border-seam bg-inset px-2 text-sm text-ink"
						>
							{games.map((game) => (
								<option key={game.id} value={game.id}>
									{game.whiteUsername ?? "White"} vs {game.blackUsername ?? "Black"}
									{game.openingName ? ` · ${game.openingName}` : ""}
								</option>
							))}
						</select>
					</label>
				)}
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				<Panel>
					<PanelHeader
						action={
							position ? (
								<Badge tone="neutral">{position.classification.toLowerCase()}</Badge>
							) : undefined
						}
					>
						Guess your move
					</PanelHeader>
					<PanelBody className="flex flex-col gap-3">
						{error && <Message kind="err">{error}</Message>}
						{!position && !loading && !error && (
							<p className="text-xs leading-relaxed text-muted">
								No analysed game with a stored mistake yet. Run an analysis in
								the workspace first.
							</p>
						)}
						{position && (
							<>
								<p className="text-sm text-ink">
									You played <span className="font-mono">{position.playedSan}</span>{" "}
									here. What would you play now?
								</p>
								<p className="text-xs leading-relaxed text-muted">
									{position.opening ?? "Unknown opening"}. The engine answers only
									after your guess, so the position is yours first.
								</p>
							</>
						)}
						<div aria-live="polite" className="flex flex-col gap-2">
							{result && (
								<>
									<Message kind={result.better ? "info" : "err"}>
										{result.message}
									</Message>
									<dl className="grid grid-cols-3 gap-3 border-t border-seam pt-3 text-sm">
										<div>
											<dt className="text-[11px] text-dim">Your guess</dt>
											<dd className="font-mono text-ink">
												{result.guessSan ?? "?"} ({result.guessPawns ?? "?"})
											</dd>
										</div>
										<div>
											<dt className="text-[11px] text-dim">You played</dt>
											<dd className="font-mono text-ink">
												{result.playedSan} ({result.playedPawns ?? "?"})
											</dd>
										</div>
										<div>
											<dt className="text-[11px] text-dim">Engine</dt>
											<dd className="font-mono text-ink">
												{result.bestSan ?? "?"} ({result.bestPawns ?? "?"})
											</dd>
										</div>
									</dl>
									<div className="flex flex-wrap gap-2">
										{games && games.length > 1 && (
											<Button
												size="sm"
												onClick={() => {
													const next = games.find((game) => game.id !== gameId);
													if (next) setGameId(next.id);
												}}
											>
												Another game
											</Button>
										)}
										<Link
											href={`/analyze?gameId=${encodeURIComponent(position?.gameId ?? "")}`}
											className="self-center text-xs text-accent hover:underline"
										>
											Open the full review
										</Link>
									</div>
								</>
							)}
						</div>
					</PanelBody>
				</Panel>
			</div>
		</div>
	);
}

export default GuessYourMove;
