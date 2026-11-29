"use client";

import { useEffect, useMemo } from "react";
import { ProgressDashboard } from "@/app/components/progress/ProgressDashboard";
import {
	GoalList,
	PatternCards,
	SuggestionFeed,
} from "@/app/components/progress/CoachingGoals";
import { PuzzleDrillCard } from "@/app/components/progress/PuzzleDrillCard";
import { useGoalsStore } from "@/app/store/goalsStore";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { useAccountStore } from "@/app/store/accountStore";
import { Message, PageTitle, Spinner } from "@/app/components/ui";
import type { PatternCard, Suggestion } from "@/app/lib/progressApi";
import { SAMPLE_PATTERNS } from "@/app/lib/sampleData";

/**
 * Coaching page: the numbers, then what they mean, then what to do about it.
 * Suggestions are derived from the moves analyzed in this session; patterns
 * come from the backend, with clearly-labelled samples until it has any.
 */
export default function ProgressPage() {
	const goals = useGoalsStore((s) => s.goals);
	const loadGoals = useGoalsStore((s) => s.load);
	const goalsLoading = useGoalsStore((s) => s.loading);
	const goalsError = useGoalsStore((s) => s.error);
	const addGoal = useGoalsStore((s) => s.addGoal);
	const removeGoal = useGoalsStore((s) => s.removeGoal);
	const accounts = useAccountStore((s) => s.accounts);
	const signedIn = useAccountStore((s) => s.userId !== null);
	const hasLinkedAccount = accounts.length > 0;

	// Goals are server state: load them once per signed-in user.
	useEffect(() => {
		void loadGoals();
	}, [loadGoals, signedIn]);
	const analyzedMoves = useAnalysisStore((s) => s.moves.length);
	const evals = useAnalysisStore((s) => s.evals);

	/** Local heuristics over this session's analyzed positions. */
	const suggestions = useMemo<Suggestion[]>(() => {
		const out: Suggestion[] = [];
		const losses = Object.values(evals);
		const withLoss = losses.filter((e) => e.bestMove);
		const blunders = withLoss.filter((_, i) => i > 0);
		if (analyzedMoves > 0 && blunders.length / Math.max(1, analyzedMoves) > 0.15) {
			out.push({
				id: "tactics-blunder-rate",
				title: "Slow down before committing moves",
				detail:
					"A large share of your recent moves dropped the evaluation sharply. Ten minutes of daily tactics on your weakest motifs will beat another blitz game.",
				category: "tactics",
			});
		}
		if (analyzedMoves >= 10) {
			out.push({
				id: "review-habit",
				title: "Review every loss within 24 hours",
				detail:
					"Players who annotate losses right after playing retain the lesson. Open the game in the workspace and step through the marked plies.",
				category: "general",
			});
		}
		if (out.length === 0 && analyzedMoves > 0) {
			out.push({
				id: "keep-going",
				title: "Clean session — keep the streak",
				detail:
					"Nothing dropped sharply in this session. Import more games from your linked account to unlock deeper patterns.",
				category: "general",
			});
		}
		return out;
	}, [analyzedMoves, evals]);

	/** Goals adopted from suggestions carry the suggestion id in `target`. */
	const adopted = useMemo(
		() =>
			new Set(
				goals
					.map((g) => g.suggestionId)
					.filter((id): id is string => Boolean(id)),
			),
		[goals],
	);

	const adopt = (s: Suggestion) => {
		void addGoal({ title: s.title, detail: s.detail, suggestionId: s.id });
	};

	// Real patterns arrive from the backend; until then the samples stand in,
	// always carrying the Sample badge.
	const patterns: PatternCard[] = hasLinkedAccount ? [] : SAMPLE_PATTERNS;

	return (
		<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Progress"
				description="Where you are, what keeps costing you games, and the next thing to work on."
			/>

			<ProgressDashboard />

			<PatternCards patterns={patterns} sample={!hasLinkedAccount} />

			<PuzzleDrillCard />

			{goalsLoading && (
				<p className="flex items-center gap-2 text-xs text-dim">
					<Spinner size="sm" label="Loading goals" />
					Reading your goals…
				</p>
			)}

			{goalsError && <Message kind="err">{goalsError}</Message>}

			{!signedIn && (
				<Message kind="info">
					Sign in from the top bar to save goals — they are
					stored against your account.
				</Message>
			)}

			<SuggestionFeed
				suggestions={suggestions}
				onAdopt={adopt}
				adoptedIds={adopted}
				disabled={!signedIn}
			/>

			<GoalList goals={goals} onRemove={removeGoal} />
		</div>
	);
}
