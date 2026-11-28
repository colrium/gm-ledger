"use client";

import { Icon, type IconName } from "@/app/components/icons";
import { Badge, Button, EmptyState, Panel, PanelBody, PanelHeader } from "@/app/components/ui";
import type { PatternCard, Suggestion } from "@/app/lib/progressApi";
import { PATTERN_IMPACT, SEVERITY_VAR } from "@/app/lib/severity";

/**
 * Patterns, suggestions and goals. These three lists share one grammar: a
 * severity marker, a title, a sentence of explanation, and at most one action
 * on the right. They are rows separated by seams, never a wall of equal cards.
 */

const CATEGORY_ICON: Record<Suggestion["category"], IconName> = {
	openings: "book",
	tactics: "target",
	time: "clock",
	endgame: "play",
	general: "check",
};



export function PatternCards({
	patterns,
	sample = false,
}: {
	patterns: PatternCard[];
	sample?: boolean;
}) {
	if (patterns.length === 0) {
		return (
			<EmptyState
				title="No patterns detected yet"
				body="GML looks for repeated mistakes across your analyzed games. Analyze two or three and the first patterns show up here."
			/>
		);
	}

	return (
		<Panel>
			<PanelHeader
				action={sample ? <Badge tone="inaccuracy">Sample</Badge> : undefined}
			>
				Patterns
			</PanelHeader>
			<PanelBody className="px-0 py-0">
				<ul className="divide-y divide-seam">
					{patterns.map((p) => {
						const impact = PATTERN_IMPACT[p.severity];
						const color = SEVERITY_VAR[impact.severity];
						return (
							<li key={p.id} className="flex gap-3 px-4 py-3">
								<span
									aria-hidden="true"
									className="mt-1.5 h-2 w-2 shrink-0 rounded-[1px]"
									style={{ background: color }}
								/>
								<div className="min-w-0">
									<p className="text-sm font-medium text-ink">{p.title}</p>
									<p className="mt-1 max-w-[68ch] text-sm text-muted">
										{p.detail}
									</p>
									<p className="mt-1 text-[11px]" style={{ color }}>
										{impact.label}
									</p>
								</div>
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
				body="Suggestions come from the moves you analyzed in this session. Load a game and step through it."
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
										name={CATEGORY_ICON[s.category]}
										size={16}
										className="mt-0.5 text-dim"
									/>
									<div className="min-w-0">
										<p className="text-sm font-medium text-ink">{s.title}</p>
										<p className="mt-1 max-w-[64ch] text-sm text-muted">
											{s.detail}
										</p>
									</div>
								</div>
								<Button
									size="sm"
									variant={adopted ? "ghost" : "primary"}
									disabled={adopted || disabled}
									onClick={() => onAdopt(s)}
									className="shrink-0"
								>
									{adopted ? (
										<>
											<Icon name="check" size={13} />
											Goal set
										</>
									) : (
										"Set as goal"
									)}
								</Button>
							</li>
						);
					})}
				</ul>
			</PanelBody>
		</Panel>
	);
}

/** Active goals. Removal is the only action on a row, so it is the only target. */
export function GoalList({
	goals,
	onRemove,
}: {
	goals: { id: string; title: string }[];
	onRemove: (id: string) => void;
}) {
	if (goals.length === 0) {
		return (
			<EmptyState
				title="No active goals"
				body="Adopt a suggestion above and it becomes a goal you can tick off as you play."
			/>
		);
	}

	return (
		<Panel>
			<PanelHeader>Active goals</PanelHeader>
			<PanelBody className="px-0 py-0">
				<ul className="divide-y divide-seam">
					{goals.map((g) => (
						<li
							key={g.id}
							className="flex items-center justify-between gap-3 px-4 py-2.5"
						>
							<span className="min-w-0 text-sm text-ink">{g.title}</span>
							<Button
								size="sm"
								variant="ghost"
								onClick={() => onRemove(g.id)}
								aria-label={`Remove goal: ${g.title}`}
								className="shrink-0 text-dim hover:text-danger"
							>
								<Icon name="trash" size={14} />
							</Button>
						</li>
					))}
				</ul>
			</PanelBody>
		</Panel>
	);
}
