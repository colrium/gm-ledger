"use client";

import { Chess, type Square } from "chess.js";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Chessboard } from "@/app/components/Chessboard/Chessboard";
import {
	Badge,
	Button,
	LeaderRow,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
} from "@/app/components/ui";
import {
	insightsApi,
	type EndgameAttempt,
	type EndgameDrill,
	type EndgameKind,
	type EndgameStats,
} from "@/app/lib/insightsApi";
import { playMoveSound } from "@/app/lib/moveSound";

/**
 * Endgame lab: positions from your own games where a win had to be converted
 * or a draw held. The server scores the guess; the board only forms the UCI.
 */
export function EndgameLab() {
	const [kind, setKind] = useState<EndgameKind>("win");
	const [drill, setDrill] = useState<EndgameDrill | null>(null);
	const [result, setResult] = useState<EndgameAttempt | null>(null);
	const [stats, setStats] = useState<EndgameStats | null>(null);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback((nextKind: EndgameKind) => {
		setLoading(true);
		setError(null);
		setResult(null);
		insightsApi.endgame
			.next(nextKind)
			.then(setDrill)
			.catch((err: Error) => {
				setDrill(null);
				setError(err.message);
			})
			.finally(() => setLoading(false));
	}, []);

	useEffect(() => {
		load(kind);
	}, [kind, load]);

	useEffect(() => {
		insightsApi.endgame
			.stats()
			.then(setStats)
			.catch(() => {
				/* the strip simply has no numbers */
			});
	}, [result]);

	const attempt = useCallback(
		async (from: Square, to: Square) => {
			if (!drill || submitting || result) return false;
			const chess = new Chess(drill.fen);
			const legal = (
				chess.moves({ square: from, verbose: true }) as Array<{
					to: string;
					promotion?: string;
				}>
			).find((move) => move.to === to);
			if (!legal) return false;
			const uci = `${from}${to}${legal.promotion ? "q" : ""}`;
			setSubmitting(true);
			try {
				const answer = await insightsApi.endgame.attempt({
					gameId: drill.gameId,
					ply: drill.ply,
					kind: drill.kind,
					move: uci,
				});
				setResult(answer);
				playMoveSound(answer.converted ? "check" : "wrong_move");
			} catch (err) {
				setError((err as Error).message);
			} finally {
				setSubmitting(false);
			}
			return true;
		},
		[drill, submitting, result],
	);

	const winRate = stats?.byKind.find((row) => row.kind === kind)?.rate ?? null;

	return (
		<div className="grid w-full grid-cols-1 gap-6 xl:grid-cols-[minmax(0,720px)_minmax(0,1fr)] xl:items-start">
			<div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-20">
				{drill ? (
					<Chessboard
						position={drill.fen}
						orientation={drill.playerColor}
						mounted
						disabled={submitting || Boolean(result)}
						playableColor={drill.playerColor}
						playerDetails={{
							white: {
								name: drill.playerColor === "w" ? "You" : (drill.opponent ?? "Opponent"),
								label: drill.playerColor === "w" ? "White" : "Black",
								emphasis: drill.playerColor === "w",
							},
							black: {
								name: drill.playerColor === "b" ? "You" : (drill.opponent ?? "Opponent"),
								label: drill.playerColor === "b" ? "Black" : "White",
								emphasis: drill.playerColor === "b",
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
								<Spinner size="sm" label="Loading endgame" />
								Looking for an endgame in your games…
							</span>
						) : (
							<span className="max-w-[36ch] px-4 text-center text-xs leading-relaxed text-dim">
								{error ?? "No endgame is stored yet."}
							</span>
						)}
					</div>
				)}
				<div className="flex flex-wrap items-center gap-2">
					<Button
						size="sm"
						onClick={() => load(kind)}
						disabled={loading || submitting}
					>
						{loading ? "Loading…" : "Next endgame"}
					</Button>
					{drill && (
						<Link
							href={`/analyze?gameId=${encodeURIComponent(drill.gameId)}`}
							className="text-xs text-accent hover:underline"
						>
							Open the source game
						</Link>
					)}
				</div>
			</div>

			<div className="flex min-w-0 flex-col gap-4">
				<Panel>
					<PanelHeader action={<Badge tone="accent">{kind === "win" ? "Convert" : "Hold"}</Badge>}>
						Endgame drill
					</PanelHeader>
					<PanelBody className="flex flex-col gap-3">
						<div
							className="flex gap-1 rounded-[var(--radius-control)] border border-seam bg-inset p-1 shadow-[var(--lift-0)]"
							role="group"
							aria-label="Endgame goal"
						>
							{(
								[
									["win", "Win"],
									["draw", "Draw"],
								] as const
							).map(([value, label]) => (
								<button
									key={value}
									type="button"
									aria-pressed={kind === value}
									onClick={() => setKind(value)}
									className={`h-8 flex-1 rounded-[var(--radius-tight)] text-[13px] font-medium transition-colors duration-[var(--duration-fast)] ${
										kind === value
											? "bg-raised text-ink shadow-[var(--lift-1)]"
											: "text-muted hover:text-ink"
									}`}
								>
									{label}
								</button>
							))}
						</div>

						{drill ? (
							<>
								<p className="text-sm text-ink">
									{drill.kind === "win"
										? `You are ${drill.playerColor === "w" ? "White" : "Black"} with ${drill.evalBeforePawns.toFixed(1)}. Keep at least +0.8.`
										: `You are ${drill.playerColor === "w" ? "White" : "Black"} in a drawn position (${drill.evalBeforePawns.toFixed(1)}). Stay inside 0.8.`}
								</p>
								<p className="text-xs leading-relaxed text-muted">
									{drill.opening ?? "Unknown opening"}
									{drill.opponent ? ` · vs ${drill.opponent}` : ""}
									{drill.playedAt
										? ` · ${new Date(drill.playedAt).toLocaleDateString("en-GB")}`
										: ""}
									. Every move that keeps the goal counts, so the drill judges the
									result, not one exact move.
								</p>
							</>
						) : (
							<p className="text-xs text-dim">
								Analyse a game that reached an endgame to fill this lab.
							</p>
						)}

						{error && (
							<div className="flex flex-wrap items-center gap-2">
								<Message kind="err">{error}</Message>
								<Button size="sm" onClick={() => load(kind)}>
									Retry
								</Button>
							</div>
						)}

						<div aria-live="polite" className="flex flex-col gap-2">
							{result && (
								<Message kind={result.converted ? "info" : "err"}>
									{result.message}
									{result.converted ? "" : ` The game move was ${result.playedSan ?? "unknown"}.`}
									{result.bestSan ? ` The engine preferred ${result.bestSan}.` : ""}
								</Message>
							)}
							{result && (
								<Button size="sm" onClick={() => load(kind)}>
									Next endgame
								</Button>
							)}
						</div>

						{stats && (
							<div className="flex flex-col gap-2 border-t border-seam pt-3">
								<LeaderRow
									label="Your conversion"
									value={winRate === null ? "No attempts yet" : `${winRate}%`}
								/>
								<LeaderRow label="Attempts" value={stats.attempts} />
							</div>
						)}
					</PanelBody>
				</Panel>
			</div>
		</div>
	);
}

export default EndgameLab;
