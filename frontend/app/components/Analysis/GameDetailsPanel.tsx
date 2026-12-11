"use client";

import type { GameDetail, GameResult, PlatformName } from "@/app/lib/api";
import { Badge, Panel, PanelBody, PanelHeader } from "@/app/components/ui";
import { SAMPLE_GAME_META } from "@/app/lib/sampleData";

const PLATFORM_LABEL: Record<PlatformName, string> = {
	CHESS_COM: "chess.com",
	LICHESS: "Lichess",
};

const RESULT_LABEL: Record<GameResult, string> = {
	WIN: "Win",
	LOSS: "Loss",
	DRAW: "Draw",
	ABANDONED: "Abandoned",
	TIMEOUT: "Lost on time",
	FORFEIT: "Forfeit",
	UNKNOWN: "Unknown",
};

const SOURCE_LABEL: Record<GameDetail["source"], string> = {
	IMPORTED: "Imported from platform",
	MANUAL: "Played in GML",
	LIVE: "Live game",
};

function playerName(name: string | null | undefined): string {
	return name?.trim() || "Unknown player";
}

/** Which colour the linked account had, when its username is in the PGN. */
function accountColour(game: GameDetail): "w" | "b" | null {
	const user = game.account?.username?.trim().toLowerCase();
	if (!user) return null;
	if (game.whiteUsername?.trim().toLowerCase() === user) return "w";
	if (game.blackUsername?.trim().toLowerCase() === user) return "b";
	return null;
}

/** Full date and time; the library list only has room for the date. */
function formatPlayedAt(iso: string | null | undefined): string | null {
	if (!iso) return null;
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return null;
	return date.toLocaleString(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

/**
 * Original game on the platform. chess.com stores the full URL in
 * `externalId`; Lichess stores the game id, so the URL is built here.
 */
function gameUrl(game: GameDetail): string | null {
	const id = game.externalId?.trim();
	if (!id) return null;
	if (/^https?:\/\//i.test(id)) return id;
	if (game.platform === "LICHESS") return `https://lichess.org/${id}`;
	return null;
}

function timeControlLabel(game: GameDetail): string | null {
	const parts = [
		game.timeControl?.trim() || null,
		game.timeClass ? game.timeClass.toLowerCase() : null,
		game.rated === null || game.rated === undefined
			? null
			: game.rated
				? "rated"
				: "casual",
	].filter(Boolean);
	return parts.length > 0 ? parts.join(" · ") : null;
}

function PlayerRow({
	colour,
	name,
	rating,
	isYou = false,
}: {
	colour: "White" | "Black";
	name: string;
	rating?: number | null;
	isYou?: boolean;
}) {
	return (
		<div className="flex items-center justify-between gap-3 py-2">
			<dt className="flex items-center gap-2 text-xs text-dim">
				<span
					aria-hidden="true"
					className="h-2.5 w-2.5 rounded-full border border-seam"
					style={{
						background:
							colour === "White" ? "var(--eval-white)" : "var(--ink)",
					}}
				/>
				{colour}
			</dt>
			<dd className="min-w-0 text-right text-sm text-ink">
				<span className="block truncate">
					{name}
					{isYou && (
						<span className="ml-1.5 text-[10px] font-semibold tracking-[0.06em] text-accent uppercase">
							you
						</span>
					)}
				</span>
				{typeof rating === "number" && (
					<span className="font-mono text-xs text-dim">({rating})</span>
				)}
			</dd>
		</div>
	);
}

function DetailRow({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex items-start justify-between gap-3 py-1.5">
			<dt className="shrink-0 text-xs text-dim">{label}</dt>
			<dd className="min-w-0 text-right text-xs text-ink">{value}</dd>
		</div>
	);
}

/**
 * Everything the archive knows about the game on the board: who had which
 * colour, where it was played, and the result/time control/opening/date.
 *
 * Data comes from `GET /api/games/:id`; PGN headers are not parsed here, so
 * the platform's copy remains the single source of truth. The study game has
 * no backend row and renders its own labelled metadata instead.
 */
export function GameDetailsPanel({
	game,
	isSample,
}: {
	game: GameDetail | null;
	isSample: boolean;
}) {
	if (!game && !isSample) return null;

	const url = game ? gameUrl(game) : null;
	const colour = game ? accountColour(game) : null;

	return (
		<Panel>
			<PanelHeader
				action={
					game ? (
						<Badge>{PLATFORM_LABEL[game.platform]}</Badge>
					) : (
						<Badge tone="inaccuracy">Sample</Badge>
					)
				}
			>
				Game
			</PanelHeader>
			<PanelBody className="flex flex-col gap-3">
				<dl className="divide-y divide-seam border-y border-seam">
					<PlayerRow
						colour="White"
						name={
							game
								? playerName(game.whiteUsername)
								: SAMPLE_GAME_META.white
						}
						rating={game?.whiteRating}
						isYou={colour === "w"}
					/>
					<PlayerRow
						colour="Black"
						name={
							game
								? playerName(game.blackUsername)
								: SAMPLE_GAME_META.black
						}
						rating={game?.blackRating}
						isYou={colour === "b"}
					/>
				</dl>

				{game ? (
					<dl className="divide-y divide-seam border-b border-seam">
						<DetailRow
							label="Platform"
							value={
								game.account?.username
									? `${PLATFORM_LABEL[game.platform]} · ${game.account.username}`
									: PLATFORM_LABEL[game.platform]
							}
						/>
						<DetailRow
							label="Your result"
							value={game.result ? RESULT_LABEL[game.result] : "Not recorded"}
						/>
						<DetailRow
							label="Time control"
							value={timeControlLabel(game) ?? "Not recorded"}
						/>
						<DetailRow
							label="Opening"
							value={game.openingName?.trim() || "Unclassified"}
						/>
						<DetailRow
							label="Played"
							value={formatPlayedAt(game.playedAt) ?? "Not recorded"}
						/>
						<DetailRow label="Origin" value={SOURCE_LABEL[game.source]} />
						{game.endReason?.trim() && (
							<DetailRow label="Ended by" value={game.endReason.trim()} />
						)}
					</dl>
				) : (
					<dl className="divide-y divide-seam border-b border-seam">
						<DetailRow label="Opening" value={SAMPLE_GAME_META.opening} />
						<DetailRow label="Played" value={SAMPLE_GAME_META.detail} />
					</dl>
				)}

				{url && game && (
					<a
						href={url}
						target="_blank"
						rel="noreferrer"
						className="text-xs font-medium text-accent hover:underline"
					>
						View the original game on {PLATFORM_LABEL[game.platform]}
					</a>
				)}
			</PanelBody>
		</Panel>
	);
}

export default GameDetailsPanel;
