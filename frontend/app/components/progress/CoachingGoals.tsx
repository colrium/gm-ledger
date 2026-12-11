"use client";

import Link from "next/link";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import {
	mdiBookOpenVariant,
	mdiChartLine,
	mdiCheck,
	mdiCheckCircle,
	mdiChessKnight,
	mdiClockOutline,
	mdiMagnify,
	mdiTarget,
	mdiTrashCanOutline,
	mdiTrendingDown,
	mdiTrendingUp,
} from "@mdi/js";
import { Badge, Button, EmptyState, Panel, PanelBody, PanelHeader } from "@/app/components/ui";
import type {
	GoalOutcome,
	PatternCard,
	Suggestion,
	Weakness,
} from "@/app/lib/progressApi";
import { PATTERN_IMPACT, SEVERITY_VAR } from "@/app/lib/severity";
import { puzzleThemeLabel } from "@/app/lib/puzzleTheme";

/**
 * Weaknesses, suggestions and goals. These lists share one grammar: a severity
 * marker, a title, a sentence of explanation, and at most one action on the
 * right. They are rows separated by seams, never a wall of equal cards.
 */

const CATEGORY_ICON: Record<Suggestion["category"], string> = {
	openings: mdiBookOpenVariant,
	tactics: mdiTarget,
	time: mdiClockOutline,
	endgame: mdiChessKnight,
	general: mdiCheck,
};

const WEAKNESS_ICON: Record<string, string> = {
	"time-trouble": mdiClockOutline,
	"blunder-square": mdiTarget,
	phase: mdiChessKnight,
	opening: mdiBookOpenVariant,
	accuracy: mdiCheck,
};

/**
 * The coached layer: one row per backend-detected weakness, with the evidence
 * that triggered it, why it costs games, and the practice that addresses it.
 * A row links straight to a game that shows the habit and to themed puzzles.
 * Signed-out visitors get the clearly labelled sample cards instead.
 */
export function PatternCards({
	patterns,
	sample = false,
	onAdopt,
	adoptedIds = new Set<string>(),
	disabled = false,
}: {
	patterns: PatternCard[];
	sample?: boolean;
	/** Adopts a real weakness as a goal; sample cards have no action. */
	onAdopt?: (weakness: Weakness) => void;
	adoptedIds?: Set<string>;
	disabled?: boolean;
}) {
	if (patterns.length === 0) {
		return (
			<EmptyState
				title="No repeated weakness detected"
				body="GML only names a habit once the stored evaluations show it repeating across your analyzed games. Analyze a few more and it will appear here."
			/>
		);
	}

	return (
		<Panel>
			<PanelHeader
				action={sample ? <Badge tone="inaccuracy">Sample</Badge> : undefined}
			>
				{sample ? "Patterns" : "Weaknesses"}
			</PanelHeader>
			<PanelBody className="px-0 py-0">
				<ul className="divide-y divide-seam">
					{patterns.map((card) => {
						const weakness = card.weakness;
						const impact = PATTERN_IMPACT[card.severity];
						const color = SEVERITY_VAR[impact.severity];
						const adopted = adoptedIds.has(card.id);
						const sampleGameId = weakness?.evidence.sampleGameIds?.[0];
						return (
							<li key={card.id} className="flex flex-col gap-3 px-4 py-4">
								<div className="flex items-start gap-2.5">
									<Icon
										path={
											weakness
												? WEAKNESS_ICON[weakness.kind] ?? mdiCheck
												: mdiChartLine
										}
										size="1rem"
										className="mt-0.5 shrink-0 text-dim"
									/>
									<div className="min-w-0">
										<div className="flex flex-wrap items-baseline gap-2">
											<p className="text-sm font-medium text-ink">
												{card.title}
											</p>
											<span className="text-[11px]" style={{ color }}>
												{impact.label}
											</span>
										</div>
										<p className="mt-1 max-w-[68ch] text-sm text-muted">
											{card.detail}
										</p>
										{weakness && (
											<dl className="mt-2 grid gap-1.5 text-sm">
												<div className="flex gap-1.5">
													<dt className="shrink-0 text-xs text-dim">Why</dt>
													<dd className="text-muted">{weakness.coaching.why}</dd>
												</div>
												<div className="flex gap-1.5">
													<dt className="shrink-0 text-xs text-dim">
														Practice
													</dt>
													<dd className="text-muted">
														{weakness.coaching.practice}
													</dd>
												</div>
											</dl>
										)}
									</div>
								</div>
								{weakness && (
									<div className="flex flex-wrap items-center gap-2 pl-[26px]">
										{sampleGameId && (
											<Link
												href={`/analyze?gameId=${encodeURIComponent(sampleGameId)}`}
												className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-tight)] bg-raised px-3 text-xs font-medium text-ink transition-colors hover:bg-raised/70"
											>
												<Icon path={mdiMagnify} size="0.8125rem" className="shrink-0" />
												Review a game
											</Link>
										)}
										{weakness.coaching.drillTheme && (
											<Link
												href={`/puzzles?theme=${encodeURIComponent(weakness.coaching.drillTheme)}`}
												aria-label={`Drill ${puzzleThemeLabel(weakness.coaching.drillTheme)} in the puzzle trainer`}
												className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-tight)] bg-raised px-3 text-xs font-medium text-ink transition-colors hover:bg-raised/70"
											>
												<Icon path={mdiTarget} size="0.8125rem" className="shrink-0" />
												Drill this
											</Link>
										)}
										{onAdopt && (
											<Button
												size="sm"
												variant={adopted ? "ghost" : "primary"}
												disabled={adopted || disabled}
												onClick={() => onAdopt(weakness)}
											>
												{adopted ? (
													<>
														<Icon path={mdiCheck} size="0.8125rem" className="shrink-0" />
														Goal set
													</>
												) : (
													"Set as goal"
												)}
											</Button>
										)}
									</div>
								)}
							</li>
						);
					})}
				</ul>
			</PanelBody>
		</Panel>
	);
}

export function SuggestionFeed({
	suggestions,
	onAdopt,
	adoptedIds,
	disabled = false,
}: {
	suggestions: Suggestion[];
	onAdopt: (s: Suggestion) => void;
	adoptedIds: Set<string>;
	/** Goals are saved server-side, so adopting needs a signed-in user. */
	disabled?: boolean;
}) {
	if (suggestions.length === 0) {
		return (
			<EmptyState
				title="Nothing to work on yet"
				body="Suggestions come from your analyzed games. Import a few and run analysis: yours will appear here."
			/>
		);
	}

	return (
		<Panel>
			<PanelHeader>Suggestions</PanelHeader>
			<PanelBody className="px-0 py-0">
				<ul className="divide-y divide-seam">
					{suggestions.map((s) => {
						const adopted = adoptedIds.has(s.id);
						return (
							<li
								key={s.id}
								className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
							>
								<div className="flex min-w-0 gap-2.5">
									<Icon
										path={CATEGORY_ICON[s.category]}
										size="1rem"
										className="mt-0.5 shrink-0 text-dim"
									/>
									<div className="min-w-0">
										<p className="text-sm font-medium text-ink">{s.title}</p>
										<p className="mt-1 max-w-[64ch] text-sm text-muted">
											{s.detail}
										</p>
									</div>
								</div>
								<div className="flex shrink-0 flex-wrap items-center gap-2">
									{s.puzzleTheme && (
										<Link
											href={`/puzzles?theme=${encodeURIComponent(s.puzzleTheme)}`}
											aria-label={`Drill ${puzzleThemeLabel(s.puzzleTheme)} in the puzzle trainer`}
											className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-tight)] bg-raised px-3 text-xs font-medium text-ink transition-colors hover:bg-raised/70"
										>
											<Icon path={mdiTarget} size="0.8125rem" className="shrink-0" />
											Drill this
										</Link>
									)}
									{s.actionable === false ? null : (
										<Button
											size="sm"
											variant={adopted ? "ghost" : "primary"}
											disabled={adopted || disabled}
											onClick={() => onAdopt(s)}
											className="shrink-0"
										>
											{adopted ? (
												<>
													<Icon path={mdiCheck} size="0.8125rem" className="shrink-0" />
													Goal set
												</>
											) : (
												"Set as goal"
											)}
										</Button>
									)}
								</div>
							</li>
						);
					})}
				</ul>
			</PanelBody>
		</Panel>
	);
}

/** One-line reading of a goal's before/after windows, or null when untracked. */
function outcomeReading(outcome: GoalOutcome): {
	text: string;
	tone: "good" | "flat" | "muted";
} | null {
	if (!outcome.metric) return null;
	if (outcome.delta === null) {
		return {
			text:
				outcome.after.games === 0
					? `${outcome.label}: no analysed games since you set this yet.`
					: `${outcome.label}: not enough comparable games yet.`,
			tone: "muted",
		};
	}
	const unit =
		outcome.unit === "percent" ? "%" : outcome.unit === "centipawns" ? " cp" : "";
	const before = `${outcome.before.value}${unit}`;
	const after = `${outcome.after.value}${unit}`;
	if (outcome.improved) {
		return {
			text: `${outcome.label}: ${before} to ${after} since you set this.`,
			tone: "good",
		};
	}
	if (outcome.delta === 0) {
		return { text: `${outcome.label}: holding at ${after}.`, tone: "flat" };
	}
	return {
		text: `${outcome.label}: ${before} to ${after}, no improvement yet.`,
		tone: "flat",
	};
}

/** Active goals. Complete and remove are the only actions on a row. */
export function GoalList({
	goals,
	onRemove,
	onComplete,
	outcomes,
}: {
	goals: { id: string; title: string; detail?: string }[];
	onRemove: (id: string) => void;
	onComplete: (id: string) => void;
	/** Before/after reading keyed by goal id; absent while it loads. */
	outcomes?: Record<string, GoalOutcome | null>;
}) {
	if (goals.length === 0) {
		return (
			<EmptyState
				title="No active goals"
				body="Set a weakness or suggestion as a goal and it becomes something you can tick off as you play."
			/>
		);
	}

	return (
		<Panel>
			<PanelHeader>Active goals</PanelHeader>
			<PanelBody className="px-0 py-0">
				<ul className="divide-y divide-seam">
					{goals.map((g) => {
						const outcome = outcomes?.[g.id];
						const reading = outcome ? outcomeReading(outcome) : null;
						const icon =
							reading?.tone === "good"
								? mdiCheckCircle
								: outcome?.delta === 0
									? mdiChartLine
									: outcome && outcome.delta !== null
										? outcome.delta > 0
											? mdiTrendingUp
											: mdiTrendingDown
										: mdiChartLine;
						return (
							<li
								key={g.id}
								className="flex items-center justify-between gap-3 px-4 py-2.5"
							>
								<div className="min-w-0">
									<span className="text-sm text-ink">{g.title}</span>
									{g.detail && (
										<p className="mt-0.5 text-xs text-muted">{g.detail}</p>
									)}
									{reading && (
										<p
											className={`mt-0.5 flex items-center gap-1 text-xs ${
												reading.tone === "good"
													? "text-best"
													: reading.tone === "muted"
														? "text-dim"
														: "text-muted"
											}`}
										>
											<Icon path={icon} size="0.75rem" className="shrink-0" />
											<span>{reading.text}</span>
										</p>
									)}
								</div>
								<div className="flex shrink-0 items-center gap-1">
									<Button
										size="sm"
										variant="ghost"
										onClick={() => onComplete(g.id)}
										aria-label={`Mark goal complete: ${g.title}`}
										className="shrink-0 text-dim hover:text-best"
									>
										<Icon path={mdiCheck} size="0.875rem" className="shrink-0" />
									</Button>
									<Button
										size="sm"
										variant="ghost"
										onClick={() => onRemove(g.id)}
										aria-label={`Remove goal: ${g.title}`}
										className="shrink-0 text-dim hover:text-danger"
									>
										<Icon path={mdiTrashCanOutline} size="0.875rem" className="shrink-0" />
									</Button>
								</div>
							</li>
						);
					})}
				</ul>
			</PanelBody>
		</Panel>
	);
}
