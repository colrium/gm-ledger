"use client";

import { Card, CardBody, CardHeader } from "@/app/components/ui";
import type { PatternCard, Suggestion } from "@/app/lib/progressApi";

/**
 * Client-side suggestion engine v1 (frontend half of backend M4).
 * Derives suggestions from local patterns until the backend suggestion
 * endpoint exists; created goals persist to localStorage via the account store.
 */

const CATEGORY_ICONS: Record<Suggestion["category"], string> = {
	openings: "📖",
	tactics: "⚔️",
	time: "⏱️",
	endgame: "👑",
	general: "🎯",
};

const SEVERITY_STYLES: Record<PatternCard["severity"], string> = {
	high: "border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950",
	medium: "border-orange-300 bg-orange-50 dark:border-orange-800 dark:bg-orange-950",
	low: "border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800",
};

export function PatternCards({ patterns }: { patterns: PatternCard[] }) {
	if (patterns.length === 0) {
		return (
			<Card>
				<CardBody>
					<p className="text-sm text-neutral-500 dark:text-neutral-400">
						Pattern detection unlocks after a few analyzed games.
					</p>
				</CardBody>
			</Card>
		);
	}
	return (
		<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
			{patterns.map((p) => (
				<div
					key={p.id}
					className={`rounded-lg border p-4 ${SEVERITY_STYLES[p.severity]}`}
				>
					<h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
						{p.title}
					</h4>
					<p className="mt-1 text-xs text-neutral-600 dark:text-neutral-300">
						{p.detail}
					</p>
				</div>
			))}
		</div>
	);
}

export function SuggestionFeed({
	suggestions,
	onAdopt,
	adoptedIds,
}: {
	suggestions: Suggestion[];
	onAdopt: (s: Suggestion) => void;
	adoptedIds: Set<string>;
}) {
	if (suggestions.length === 0) {
		return (
			<Card>
				<CardBody>
					<p className="text-sm text-neutral-500 dark:text-neutral-400">
						No suggestions yet — analyze some games first.
					</p>
				</CardBody>
			</Card>
		);
	}
	return (
		<div className="space-y-3">
			{suggestions.map((s) => (
				<Card key={s.id}>
					<CardBody className="flex items-start justify-between gap-3">
						<div>
							<h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
								<span aria-hidden="true" className="mr-1.5">
									{CATEGORY_ICONS[s.category]}
								</span>
								{s.title}
							</h4>
							<p className="mt-1 text-xs text-neutral-600 dark:text-neutral-300">
								{s.detail}
							</p>
						</div>
						<button
							type="button"
							disabled={adoptedIds.has(s.id)}
							onClick={() => onAdopt(s)}
							className={`shrink-0 rounded px-3 py-1.5 text-xs font-bold ${
								adoptedIds.has(s.id)
									? "bg-neutral-200 text-neutral-400 dark:bg-neutral-700"
									: "bg-[#81b64c] text-white hover:bg-[#709943]"
							}`}
						>
							{adoptedIds.has(s.id) ? "Goal set ✓" : "Set as goal"}
						</button>
					</CardBody>
				</Card>
			))}
		</div>
	);
}

/** Simple local goal list (localStorage) pending backend CRUD. */
export function GoalList({
	goals,
	onRemove,
}: {
	goals: { id: string; title: string }[];
	onRemove: (id: string) => void;
}) {
	if (goals.length === 0) {
		return (
			<Card>
				<CardBody>
					<p className="text-sm text-neutral-500 dark:text-neutral-400">
						No active goals — adopt a suggestion to create one.
					</p>
				</CardBody>
			</Card>
		);
	}
	return (
		<Card>
			<CardHeader>Active goals</CardHeader>
			<CardBody className="space-y-2">
				{goals.map((g) => (
					<div
						key={g.id}
						className="flex items-center justify-between rounded border border-neutral-200 px-3 py-2 text-sm dark:border-neutral-700"
					>
						<span className="text-neutral-800 dark:text-neutral-100">{g.title}</span>
						<button
							type="button"
							onClick={() => onRemove(g.id)}
							className="text-xs font-bold text-neutral-400 hover:text-red-500"
						>
							Remove
						</button>
					</div>
				))}
			</CardBody>
		</Card>
	);
}
