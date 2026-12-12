"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiChevronRight } from "@mdi/js";
import { Badge, ResultMark } from "@/app/components/ui";
import { endReasonLabel, resultLabel } from "@/app/lib/gameResult";
import type { GameSummary } from "@/app/lib/api";
import { GameEvalSparkline } from "./GameEvalSparkline";

/** The library's one analysis vocabulary, shared with the analysis panel. */
export function AnalysisCell({ game }: { game: GameSummary }) {
	// Status is never severity coloured: ink and outline carry it, and the
	// running state alone takes the accent.
	switch (game.analysisStatus) {
		case "COMPLETED":
			return <Badge>Analyzed</Badge>;
		case "RUNNING":
			return <Badge tone="accent">Running</Badge>;
		case "PENDING":
			return <Badge>Queued</Badge>;
		case "FAILED":
			return <Badge>Failed</Badge>;
		case "CANCELLED":
			return <Badge>Cancelled</Badge>;
		default:
			return <span className="text-xs text-dim">Not yet</span>;
	}
}

function playedDate(value: string | null | undefined): string {
	if (!value) return "Not available";
	return new Date(value).toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		year: "2-digit",
	});
}

/**
 * Column definitions for the game library. Layout lives here, not in
 * `DataTable`: the table stays domain-agnostic while every game-specific
 * renderer (result tone, analysis badge, platform name, open link) is typed
 * against `GameSummary`.
 *
 * Only `playedAt` is sortable: it is the one sort key the server implements,
 * so the arrow never promises a sort the page does not perform.
 */
export const gameColumns: ColumnDef<GameSummary, unknown>[] = [
	{
		id: "playedAt",
		accessorFn: (game) => game.playedAt ?? "",
		header: "Played",
		enableSorting: true,
		cell: ({ getValue }) => (
			<span className="whitespace-nowrap font-mono text-xs text-dim">
				{playedDate(getValue() as string)}
			</span>
		),
	},
	{
		id: "game",
		header: "Game",
		enableSorting: false,
		cell: ({ row }) => {
			const game = row.original;
			return (
				<div className="max-w-64">
					<span className="block truncate text-ink">
						{game.whiteUsername ?? "?"} vs {game.blackUsername ?? "?"}
					</span>
					<span className="text-xs text-dim">
						{game.platform === "CHESS_COM" ? "chess.com" : "Lichess"}
					</span>
				</div>
			);
		},
	},
	{
		id: "result",
		header: "Result",
		enableSorting: false,
		cell: ({ row }) => {
			const result = row.original.result;
			const mark =
				result === "WIN" ? (
					<ResultMark result="win" />
				) : result === "DRAW" ? (
					<ResultMark result="draw" />
				) : result === "LOSS" || result === "TIMEOUT" || result === "FORFEIT" ? (
					<ResultMark result="loss" />
				) : null;
			return (
				<span className="inline-flex items-center gap-2 whitespace-nowrap text-xs text-muted">
					{mark}
					{resultLabel(result) ?? "Not available"}
				</span>
			);
		},
	},
	{
		id: "detail",
		header: "Detail",
		enableSorting: false,
		cell: ({ row }) => (
			<span
				className="block max-w-40 truncate text-xs text-muted"
				title={endReasonLabel(row.original.endReason) ?? undefined}
			>
				{endReasonLabel(row.original.endReason) ?? "Not available"}
			</span>
		),
	},
	{
		id: "opening",
		header: "Opening",
		enableSorting: false,
		cell: ({ row }) => (
			<span
				className="block max-w-56 truncate text-muted"
				title={row.original.openingName ?? undefined}
			>
				{row.original.openingName ?? "Unclassified"}
			</span>
		),
	},
	{
		id: "timeClass",
		header: "Class",
		enableSorting: false,
		cell: ({ row }) => (
			<span className="whitespace-nowrap font-mono text-xs text-muted">
				{row.original.timeClass?.toLowerCase() ?? "Not available"}
			</span>
		),
	},
	{
		id: "analysis",
		header: "Analysis",
		enableSorting: false,
		cell: ({ row }) => <AnalysisCell game={row.original} />,
	},
	{
		id: "evaluation",
		header: "Evaluation",
		enableSorting: false,
		// Only a completed run carries a series; the sparkline itself renders
		// the honest dim text for anything else. No fabricated curve.
		cell: ({ row }) => (
			<GameEvalSparkline
				series={row.original.evalSeries}
				classifications={row.original.evalClassifications}
			/>
		),
	},
	{
		id: "open",
		header: () => <span className="sr-only">Open</span>,
		enableSorting: false,
		cell: ({ row }) => (
			<div className="text-right">
				<Link
					href={`/analyze?gameId=${row.original.id}`}
					className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
				>
					Open
					<Icon path={mdiChevronRight} size="0.75rem" className="shrink-0" />
				</Link>
			</div>
		),
	},
];
