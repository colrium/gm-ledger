"use client";

import Link from "next/link";
import { useState } from "react";
import {
	Badge,
	Button,
	Input,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
	Spinner,
} from "@/app/components/ui";
import { insightsApi, type ScoutingReport } from "@/app/lib/insightsApi";

/** Numbered SAN for a prep line, so it reads like a score. */
function numberedLine(sans: string[]): string {
	return sans
		.map((san, index) => {
			const move = Math.floor(index / 2) + 1;
			return index % 2 === 0 ? `${move}. ${san}` : san;
		})
		.join(" ");
}

/**
 * Opponent scouting: one username in, their measured repertoire and a prep
 * sheet out. The first scan imports a public sample; after that it reads the
 * stored games. Nothing here runs an engine.
 */
export function ScoutingPanel() {
	const [username, setUsername] = useState("");
	const [report, setReport] = useState<ScoutingReport | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const scan = async () => {
		const name = username.trim();
		if (!name || loading) return;
		setLoading(true);
		setError(null);
		try {
			setReport(await insightsApi.scout(name));
		} catch (err) {
			setReport(null);
			setError((err as Error).message);
		} finally {
			setLoading(false);
		}
	};

	return (
		<div className="flex w-full flex-col gap-4">
			<Panel>
				<PanelHeader>Scout a player</PanelHeader>
				<PanelBody className="flex flex-col gap-3">
					<form
						className="flex flex-wrap items-end gap-2"
						onSubmit={(event) => {
							event.preventDefault();
							void scan();
						}}
					>
						<label className="flex min-w-48 flex-1 flex-col gap-1.5">
							<span className="text-xs font-medium text-muted">Username</span>
							<Input
								value={username}
								onChange={(event) => setUsername(event.target.value)}
								placeholder="chess.com or Lichess username"
								maxLength={40}
								autoComplete="off"
							/>
						</label>
						<Button type="submit" variant="primary" disabled={loading || !username.trim()}>
							{loading ? "Scanning…" : "Scout"}
						</Button>
					</form>
					{loading && (
						<p className="flex items-center gap-2 text-xs text-dim">
							<Spinner size="sm" label="Scouting" />
							Reading their public games. A first scan imports them, so it can
							take a moment.
						</p>
					)}
					{error && <Message kind="err">{error}</Message>}
					<p className="text-[11px] leading-relaxed text-dim">
						Built from their public games: openings, results and the first moves
						they repeat. It is a prep sheet, not a prediction.
					</p>
				</PanelBody>
			</Panel>

			{report && (
				<>
					<Panel>
						<PanelHeader
							action={<Badge tone="accent">{report.games} games</Badge>}
						>
							{report.username} on {report.platform.replace("_", ".")}
						</PanelHeader>
						<PanelBody className="flex flex-col gap-3">
							<p className="text-sm text-ink">
								{report.notes.join(" · ")}
							</p>
							<div className="grid gap-3 sm:grid-cols-2">
								{report.colors.map((side) => (
									<div key={side.color} className="rounded-[var(--radius-control)] border border-seam bg-raised/40 p-3">
										<p className="panel-label">
											As {side.color === "w" ? "White" : "Black"}
										</p>
										<p className="mt-1 font-mono text-lg text-ink">
											{side.games}
										</p>
									</div>
								))}
							</div>
							{(report.strengths.length > 0 || report.weaknesses.length > 0) && (
								<div className="grid gap-3 sm:grid-cols-2">
									<div>
										<p className="panel-label">Scores best</p>
										<ul className="mt-1 space-y-1 text-xs text-muted">
											{report.strengths.length === 0 && (
												<li>Not enough repeat games yet.</li>
											)}
											{report.strengths.map((row) => (
												<li key={`${row.color}-${row.name}`}>
													{row.name} ({row.color === "w" ? "W" : "B"}) ·{" "}
													{row.winRate}% over {row.games}
												</li>
											))}
										</ul>
									</div>
									<div>
										<p className="panel-label">Scores worst</p>
										<ul className="mt-1 space-y-1 text-xs text-muted">
											{report.weaknesses.length === 0 && (
												<li>Not enough repeat games yet.</li>
											)}
											{report.weaknesses.map((row) => (
												<li key={`${row.color}-${row.name}`}>
													{row.name} ({row.color === "w" ? "W" : "B"}) ·{" "}
													{row.winRate}% over {row.games}
												</li>
											))}
										</ul>
									</div>
								</div>
							)}
						</PanelBody>
					</Panel>

					<Panel>
						<PanelHeader action={<Link href="/training" className="text-xs text-accent hover:underline">Train a reply</Link>}>
							Prep sheet
						</PanelHeader>
						<PanelBody className="flex flex-col gap-4">
							{report.prep.map((line) => (
								<div key={line.color} className="flex flex-col gap-1">
									<p className="text-xs font-medium text-muted">
										As {line.color === "w" ? "White" : "Black"}: {line.opening}{" "}
										<span className="text-dim">({line.games} games)</span>
									</p>
									<p className="font-mono text-[12px] leading-relaxed text-ink">
										{line.sans.length > 0 ? numberedLine(line.sans) : "No movetext stored."}
									</p>
									<p className="text-[11px] text-dim">{line.advice}</p>
								</div>
							))}
						</PanelBody>
					</Panel>

					<Panel>
						<PanelHeader>Their repertoire</PanelHeader>
						<PanelBody>
							<table className="w-full text-left text-xs">
								<thead className="text-dim">
									<tr>
										<th scope="col" className="py-1.5 pr-2">Opening</th>
										<th scope="col" className="py-1.5 pr-2">Side</th>
										<th scope="col" className="py-1.5 pr-2">Games</th>
										<th scope="col" className="py-1.5 pr-2">W/D/L</th>
										<th scope="col" className="py-1.5">Win rate</th>
									</tr>
								</thead>
								<tbody>
									{report.repertoire.map((row) => (
										<tr key={`${row.color}-${row.name}`} className="border-t border-seam">
											<td className="py-1.5 pr-2 text-ink">{row.name}</td>
											<td className="py-1.5 pr-2 text-muted">
												{row.color === "w" ? "White" : "Black"}
											</td>
											<td className="py-1.5 pr-2 font-mono tabular-nums text-muted">
												{row.games}
											</td>
											<td className="py-1.5 pr-2 font-mono tabular-nums text-muted">
												{row.wins}/{row.draws}/{row.losses}
											</td>
											<td className="py-1.5 font-mono tabular-nums text-ink">
												{row.winRate === null ? "n/a" : `${row.winRate}%`}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</PanelBody>
					</Panel>
				</>
			)}
		</div>
	);
}

export default ScoutingPanel;
