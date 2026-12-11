"use client";

import React from "react";
import type { PieceSymbol, Square } from "chess.js";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiClose } from "@mdi/js";
import { PieceComponent } from "@/app/components/Chessboard/PieceComponent";
import "@/app/components/Chessboard/Chessboard.css";
import { FILES, RANKS } from "@/app/lib/vision/drills";
import type { BlindfoldPlacement } from "@/app/lib/visionApi";

export type SquareMark = "correct" | "missing" | "extra" | "tapped" | "target";

export interface BoardGlyph {
	color: "w" | "b";
	type: PieceSymbol;
}

/**
 * The bare drill board for vision lab v2: squares only, GLM piece glyphs
 * where a drill shows a piece, marks that never rely on colour alone
 * (tapped squares carry a label, blindfold diffs carry an MDI mark).
 * Square colours follow the shared board parity through the board tokens.
 */
export function VisionBoard({
	orientation = "w",
	showLabels = true,
	onPick,
	disabled = false,
	label,
	marks = {},
	glyphs = {},
	pieceSquare,
}: {
	orientation?: "w" | "b";
	showLabels?: boolean;
	onPick?: (square: Square) => void;
	disabled?: boolean;
	label: string;
	marks?: Partial<Record<Square, SquareMark>>;
	glyphs?: Partial<Record<Square, BoardGlyph>>;
	/** Square holding the drill piece (knight, bishop, attacker). */
	pieceSquare?: Square | null;
}) {
	const files = orientation === "w" ? FILES : [...FILES].reverse();
	const ranks = orientation === "w" ? RANKS : [...RANKS].reverse();
	return (
		<div
			className="@container grid w-full max-w-[560px] grid-cols-8 overflow-hidden rounded-[var(--radius-board)] border border-seam-strong"
			role="group"
			aria-label={label}
		>
			{ranks.map((rank) =>
				files.map((file) => {
					const square = `${file}${rank}` as Square;
					const dark = (FILES.indexOf(file) + rank) % 2 === 0;
					const mark = marks[square];
					const glyph = glyphs[square];
					const isPieceSquare = pieceSquare === square;
					// Coordinates sit inside the squares (rank on the first
					// file, file on the bottom rank), and the accessible name
					// starts with the visible label for voice control.
					const showRank = showLabels && file === files[0];
					const showFile = showLabels && rank === ranks[ranks.length - 1];
					const visibleLabel = `${showRank ? rank : ""}${showFile ? file : ""}`;
					return (
						<button
							key={square}
							type="button"
							disabled={disabled || !onPick}
							onClick={() => onPick?.(square)}
							aria-label={`${visibleLabel ? `${visibleLabel} ` : ""}Square ${square}${glyph ? `, ${glyph.color === "w" ? "white" : "black"} ${glyph.type}` : ""}${mark ? `, ${mark}` : ""}`}
							className={[
								"relative flex aspect-square items-center justify-center font-mono text-[10px] transition-colors duration-[var(--duration-fast)]",
								dark
									? "bg-board-dark text-board-light"
									: "bg-board-light text-board-edge",
								mark === "tapped" ? "outline-2 -outline-offset-2 outline-accent" : "",
								mark === "target" ? "outline-2 -outline-offset-2 outline-ink" : "",
								mark === "correct"
									? "bg-[color-mix(in_oklab,var(--ink)_45%,transparent)] outline-2 -outline-offset-2 outline-ink"
									: "",
								mark === "missing"
									? "outline-2 -outline-offset-2 outline-dashed outline-ink"
									: "",
								mark === "extra" ? "outline-2 -outline-offset-2 outline-danger" : "",
								isPieceSquare ? "outline-2 -outline-offset-2 outline-accent" : "",
							]
								.filter(Boolean)
								.join(" ")}
						>
							{showRank && (
								<span
									aria-hidden="true"
									className="absolute top-[0.3em] left-[0.4em] leading-none"
								>
									{rank}
								</span>
							)}
							{showFile && (
								<span
									aria-hidden="true"
									className="absolute right-[0.4em] bottom-[0.3em] leading-none"
								>
									{file}
								</span>
							)}
							{glyph && (
								<PieceComponent type={glyph.type} color={glyph.color} />
							)}
							{mark === "extra" && (
								<Icon
									path={mdiClose}
									size="0.875rem"
									className="absolute top-0.5 right-0.5 text-danger"
								/>
							)}
							{mark === "tapped" && (
								<span className="sr-only">tapped</span>
							)}
						</button>
					);
				}),
			)}
		</div>
	);
}

export type { BlindfoldPlacement };
