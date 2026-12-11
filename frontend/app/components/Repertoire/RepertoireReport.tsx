"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
	Button,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	SectionLabel,
	SeveritySpine,
	Spinner,
	type Severity as SpineSeverity,
} from "@/app/components/ui";
import { classifyLoss } from "@/app/lib/severity";
import {
	RepertoireApiError,
	repertoireApi,
	type RepertoireDeviation,
	type RepertoirePayload,
} from "@/app/lib/repertoireApi";

const colourLabel = (colour: "w" | "b") => (colour === "w" ? "White" : "Black");

function DeviationRow({ deviation }: { deviation: RepertoireDeviation }) {
	return (
		<div className="flex flex-col gap-1 px-1 py-1">
			<div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
				<div className="min-w-0">
					<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
						<span className="text-sm font-medium text-ink">
							{deviation.playedSan}
						</span>
						<span className="text-xs text-muted">
							as {colourLabel(deviation.color)}, in {deviation.games} games
						</span>
						<span className="font-mono text-xs text-dim">
							{deviation.avgCentipawnLoss}cp lost
						</span>
					</div>
				</div>
				<div className="shrink-0 text-right">
					{deviation.replacementSan ? (
						<>
							<p className="text-sm text-muted">
								Try{" "}
								<span className="font-mono text-ink">
									{deviation.replacementSan}
								</span>{" "}
								instead
							</p>
							<p className="text-[11px] text-dim">
								{deviation.source === "engine"
									? "Engine replacement"
									: "Your best-scoring move"}
							</p>
						</>
					) : (
						<p className="text-xs text-dim">
							No replacement move is stored yet.
						</p>
					)}
				</div>
			</div>
			<div className="flex flex-wrap gap-3 pt-1">
				{deviation.sampleGameIds[0] && (
					<Link
						href={`/analyze?gameId=${encodeURIComponent(deviation.sampleGameIds[0])}`}
						className="text-xs font-medium text-accent hover:underline"
					>
						Open a game that shows it →
					</Link>
				)}
				<Link
					href="/review"
					className="text-xs font-medium text-accent hover:underline"
				>
					Train it in review →
				</Link>
			</div>
		</div>
	);
}

/**
 * `/repertoire`: what the player actually plays, where they first lose ground,
 * and the replacement to train. The build is explicit because it replays the
 * newest 400 games; nothing here runs on a timer.
 */
export function RepertoireReport() {
	const [report, setReport] = useState<RepertoirePayload | null>(null);
	const [loading, setLoading] = useState(true);
	const [building, setBuilding] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);

	const load = useCallback(() => {
		let cancelled = false;
		setLoading(true);
		setError(null);
		repertoireApi
			.report()
			.then((payload) => {
				if (!cancelled) setReport(payload);
			})
			.catch((err) => {
				if (cancelled) return;
				setError(
					err instanceof RepertoireApiError
						? err.message
						: "Could not load your repertoire. Is the backend running?",
				);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => load(), [load]);

	const build = async () => {
		if (building) return;
		setBuilding(true);
		setMessage(null);
		try {
			const result = await repertoireApi.build();
			setMessage(
				`Read ${result.games} games (${result.analyzed} analysed). ` +
					`${result.deviations} repeated deviation(s), ${result.nodes} node(s), ` +
					`${result.cards} new review card(s).`,
			);
			repertoireApi
				.report()
				.then(setReport)
				.catch(() => {
					/* the build result is enough for this screen */
				});
		} catch (err) {
			setMessage(
				err instanceof RepertoireApiError
					? err.message
					: "The build did not finish. Try again.",
			);
		} finally {
			setBuilding(false);
		}
	};

	if (loading && !report) {
		return (
			<p className="flex items-center gap-2 text-xs text-dim">
				<Spinner size="sm" label="Loading repertoire" />
				Reading your games…
			</p>
		);
	}

	if (error) {
		return (
			<div className="flex flex-wrap items-center gap-2">
				<Message kind="err">{error}</Message>
				<Button size="sm" onClick={load}>
					Retry
				</Button>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-4">
			<Panel>
				<PanelHeader>Build</PanelHeader>
				<PanelBody className="flex flex-col gap-3">
					<p className="max-w-[80ch] text-sm text-muted">
						Build replays your recent games, groups the openings you actually
						play, and finds the first move in each game that lost more than
						50 centipawns. A move repeated in at least three games becomes a
						repertoire node with a replacement to train in the review queue.
					</p>
					<div className="flex flex-wrap items-center gap-3">
						<Button size="sm" variant="primary" onClick={build} disabled={building}>
							{building ? "Building…" : "Build repertoire"}
						</Button>
						{report && (
							<span className="text-xs text-dim">
								{report.games} games read, {report.analyzed} analysed
								{report.trained.length > 0
									? `, ${report.trained.length} node(s) trained`
									: ""}
								.
							</span>
						)}
					</div>
					{message && <Message kind="info">{message}</Message>}
				</PanelBody>
			</Panel>

			{report && report.games === 0 ? (
				<Panel>
					<PanelHeader>No games yet</PanelHeader>
					<PanelBody className="flex flex-col items-start gap-3">
						<p className="text-sm text-muted">
							The repertoire is built from your recent games. Connect an account
							and import a few games first.
						</p>
						<Link href="/settings">
							<Button size="sm" variant="secondary">
								Connect an account
							</Button>
						</Link>
					</PanelBody>
				</Panel>
			) : null}

			{report && report.games > 0 && (
				<Panel>
					<PanelHeader>
						Repeated deviations ({report.deviations.length})
					</PanelHeader>
					<PanelBody className="px-0 py-0">
						{report.deviations.length === 0 ? (
							<div className="p-4">
								<p className="text-sm text-muted">
									No repeated costly deviation yet. This needs three games with
									the same opening move losing more than 50 centipawns
									{report.analyzed === 0
										? ", and no game has stored analysis so far. Run an analysis first."
										: "."}
								</p>
							</div>
						) : (
							<SeveritySpine
								className="px-5 py-3"
								entries={report.deviations.map((deviation) => ({
									key: `${deviation.color}:${deviation.fen}`,
									severity: classifyLoss(
										deviation.avgCentipawnLoss,
									).toLowerCase() as SpineSeverity,
									content: <DeviationRow deviation={deviation} />,
								}))}
							/>
						)}
					</PanelBody>
				</Panel>
			)}

			{report && report.nodes.length > 0 && (
				<Panel>
					<PanelHeader>Opening nodes</PanelHeader>
					<PanelBody>
						<div className="flex flex-col gap-5">
							{(["w", "b"] as const).map((colour) => {
								const nodes = report.nodes.filter(
									(node) => node.color === colour,
								);
								if (nodes.length === 0) return null;
								return (
									<div key={colour}>
										<SectionLabel className="mb-1">
											{colourLabel(colour)} ({nodes.length})
										</SectionLabel>
										<ul className="divide-y divide-seam">
											{nodes.slice(0, 15).map((node) => (
												<li
													key={`${node.color}:${node.fen}`}
													className="flex items-center gap-3 py-2 pl-4"
												>
													<span className="w-16 shrink-0 font-mono text-xs text-ink">
														{node.san ?? "–"}
													</span>
													<span className="hidden shrink-0 text-xs text-dim sm:inline">
														{node.games} games
													</span>
													<span
														aria-hidden="true"
														className="h-1.5 min-w-10 flex-1 overflow-hidden rounded-[var(--radius-tight)] bg-seam/50"
													>
														<span
															className="block h-full bg-accent"
															style={{
																width: `${node.winRate ?? 0}%`,
															}}
														/>
													</span>
													<span className="w-12 shrink-0 text-right font-mono text-xs text-ink tabular-nums">
														{node.winRate === null ? "–" : `${node.winRate}%`}
													</span>
													<span className="hidden w-28 shrink-0 text-right font-mono text-[11px] text-dim tabular-nums md:inline">
														eval{" "}
														{node.avgEvalAtPly12 === null
															? "–"
															: node.avgEvalAtPly12 > 0
																? `+${node.avgEvalAtPly12.toFixed(2)}`
																: node.avgEvalAtPly12.toFixed(2)}
													</span>
												</li>
											))}
										</ul>
									</div>
								);
							})}
						</div>
					</PanelBody>
				</Panel>
			)}
		</div>
	);
}

export default RepertoireReport;
