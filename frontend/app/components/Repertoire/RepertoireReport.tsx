"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
	Button,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
} from "@/app/components/ui";
import {
	RepertoireApiError,
	repertoireApi,
	type RepertoireDeviation,
	type RepertoirePayload,
} from "@/app/lib/repertoireApi";

const colourLabel = (colour: "w" | "b") => (colour === "w" ? "White" : "Black");

function DeviationRow({ deviation }: { deviation: RepertoireDeviation }) {
	return (
		<li className="flex flex-col gap-1 px-4 py-3">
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
			<p className="text-sm text-muted">
				{deviation.replacementSan ? (
					<>
						Try <span className="font-mono text-ink">{deviation.replacementSan}</span>{" "}
						instead
						<span className="text-dim">
							{" "}
							({deviation.source === "engine" ? "engine" : "your best-scoring move"})
						</span>
						.
					</>
				) : (
					"No replacement move is stored for this position yet."
				)}
			</p>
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
		</li>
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
							<ul className="divide-y divide-seam">
								{report.deviations.map((deviation) => (
									<DeviationRow
										key={`${deviation.color}:${deviation.fen}`}
										deviation={deviation}
									/>
								))}
							</ul>
						)}
					</PanelBody>
				</Panel>
			)}

			{report && report.nodes.length > 0 && (
				<Panel>
					<PanelHeader>Opening nodes</PanelHeader>
					<PanelBody className="px-0 py-0">
						<div className="overflow-x-auto">
							<table className="w-full text-left text-sm">
								<thead>
									<tr className="border-b border-seam text-[11px] uppercase tracking-wide text-dim">
										<th scope="col" className="px-4 py-2 font-medium">
											Move
										</th>
										<th scope="col" className="px-4 py-2 font-medium">
											Colour
										</th>
										<th scope="col" className="px-4 py-2 font-medium">
											Games
										</th>
										<th scope="col" className="px-4 py-2 font-medium">
											Win rate
										</th>
										<th scope="col" className="px-4 py-2 font-medium">
											Eval at ply 12
										</th>
									</tr>
								</thead>
								<tbody>
									{report.nodes.slice(0, 15).map((node) => (
										<tr
											key={`${node.color}:${node.fen}`}
											className="border-b border-seam last:border-0"
										>
											<td className="px-4 py-2 font-mono text-xs text-ink">
												{node.san ?? "–"}
											</td>
											<td className="px-4 py-2 text-xs text-muted">
												{colourLabel(node.color)}
											</td>
											<td className="px-4 py-2 text-xs text-muted">
												{node.games}
											</td>
											<td className="px-4 py-2 text-xs text-muted">
												{node.winRate === null ? "–" : `${node.winRate}%`}
											</td>
											<td className="px-4 py-2 font-mono text-xs text-muted">
												{node.avgEvalAtPly12 === null
													? "–"
													: node.avgEvalAtPly12 > 0
														? `+${node.avgEvalAtPly12.toFixed(2)}`
														: node.avgEvalAtPly12.toFixed(2)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</PanelBody>
				</Panel>
			)}
		</div>
	);
}

export default RepertoireReport;
