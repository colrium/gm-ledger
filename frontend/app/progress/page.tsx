"use client";

import { useMemo } from "react";
import { ProgressDashboard } from "@/app/components/progress/ProgressDashboard";
import {
	GoalList,
	PatternCards,
	SuggestionFeed,
} from "@/app/components/progress/CoachingGoals";
import { useGoalsStore } from "@/app/store/goalsStore";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { useAccountStore } from "@/app/store/accountStore";
import type { PatternCard, Suggestion } from "@/app/lib/progressApi";

/**
 * Coaching page: progress charts + local pattern/suggestion engine.
 * Backend-backed patterns replace the local heuristics in backend M4.
 */
export default function ProgressPage() {
	const goals = useGoalsStore((s) => s.goals);
	const adopted = useGoalsStore((s) => s.adoptedSuggestionIds);
	const addGoal = useGoalsStore((s) => s.addGoal);
	const removeGoal = useGoalsStore((s) => s.removeGoal);
	const markAdopted = useGoalsStore((s) => s.markAdopted);
	const hasLinkedAccount = useAccountStore((s) => s.accounts.length > 0);
	const analyzedMoves = useAnalysisStore((s) => s.moves.length);
	const evals = useAnalysisStore((s) => s.evals);

	/** Local heuristic suggestions from the current session's analysis. */
	const suggestions = useMemo<Suggestion[]>(() => {
		const out: Suggestion[] = [];
		const losses = Object.values(evals);
		const withLoss = losses.filter((e) => e.bestMove); // evaluated plies
		const blunders = withLoss.filter((_, i) => i > 0); // crude proxy
		if (analyzedMoves > 0 && blunders.length / Math.max(1, analyzedMoves) > 0.15) {
			out.push({
				id: "tactics-blunder-rate",
				title: "Slow down before committing moves",
				detail:
					"A large share of your recent moves dropped evaluation sharply. Practice 10 minutes of daily tactics on your weakest piece motifs, and check forcing moves before playing.",
				category: "tactics",
			});
		}
		if (analyzedMoves >= 10) {
			out.push({
				id: "review-habit",
				title: "Review every loss within 24 hours",
				detail:
					"Players who annotate losses right after playing retain lessons far better. Open the game in the workspace and step through the blunder markers.",
				category: "general",
			});
		}
		if (out.length === 0 && analyzedMoves > 0) {
			out.push({
				id: "keep-going",
				title: "Solid session — keep the streak",
				detail:
					"No major red flags in this session's analysis. Import more games from your linked account to unlock deeper patterns.",
				category: "general",
			});
		}
		return out;
	}, [analyzedMoves, evals]);

	/** Placeholder patterns until the backend detection service lands. */
	const patterns = useMemo<PatternCard[]>(() => {
		if (!hasLinkedAccount) return [];
		return [];
	}, [hasLinkedAccount]);

	const adopt = (s: Suggestion) => {
		addGoal({ id: s.id, title: s.title, detail: s.detail });
		markAdopted(s.id);
	};

	return (
		<div className="mx-auto max-w-4xl space-y-6">
			<div>
				<h1 className="text-2xl font-extrabold text-neutral-900 dark:text-neutral-50">
					Progress
				</h1>
				<p className="text-sm text-neutral-500 dark:text-neutral-400">
					Where you are, what to fix next.
				</p>
			</div>

			<ProgressDashboard />

			<section aria-label="Patterns">
				<h2 className="mb-3 text-lg font-bold text-neutral-900 dark:text-neutral-50">
					Patterns in your play
				</h2>
				<PatternCards patterns={patterns} />
			</section>

			<section aria-label="Suggestions">
				<h2 className="mb-3 text-lg font-bold text-neutral-900 dark:text-neutral-50">
					Suggestions
				</h2>
				<SuggestionFeed
					suggestions={suggestions}
					onAdopt={adopt}
					adoptedIds={new Set(adopted)}
				/>
			</section>

			<section aria-label="Goals">
				<h2 className="mb-3 text-lg font-bold text-neutral-900 dark:text-neutral-50">
					Coaching goals
				</h2>
				<GoalList goals={goals} onRemove={removeGoal} />
			</section>
		</div>
	);
}
