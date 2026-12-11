"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ProgressDashboard } from "@/app/components/progress/ProgressDashboard";
import {
	GoalList,
	PatternCards,
	SuggestionFeed,
} from "@/app/components/progress/CoachingGoals";
import { PuzzleDrillCard } from "@/app/components/progress/PuzzleDrillCard";
import { DashboardInsights } from "@/app/components/progress/DashboardInsights";
import { HeatmapPanel } from "@/app/components/progress/HeatmapPanel";
import { ForecastPanel } from "@/app/components/progress/ForecastPanel";
import { CalibrationPanel } from "@/app/components/progress/CalibrationPanel";
import { useGoalsStore } from "@/app/store/goalsStore";
import { useAccountStore } from "@/app/store/accountStore";
import { Button, Message, PageTitle, Spinner } from "@/app/components/ui";
import {
	toPatternCards,
	toSuggestions,
	toUncoveredSuggestions,
} from "@/app/lib/coaching";
import {
	progressApi,
	type ApiSuggestion,
	type PatternReport,
	type PatternCard,
	type Suggestion,
	type Weakness,
} from "@/app/lib/progressApi";
import { SAMPLE_PATTERNS } from "@/app/lib/sampleData";

/**
 * Coaching page: the numbers, then what they mean, then what to do about it.
 * Patterns and suggestions are read from the backend's stored-game report;
 * the samples only stand in for signed-out visitors and carry the Sample badge.
 */
export default function ProgressPage() {
	const goals = useGoalsStore((s) => s.goals);
	const outcomes = useGoalsStore((s) => s.outcomes);
	const loadGoals = useGoalsStore((s) => s.load);
	const goalsLoading = useGoalsStore((s) => s.loading);
	const goalsError = useGoalsStore((s) => s.error);
	const addGoal = useGoalsStore((s) => s.addGoal);
	const removeGoal = useGoalsStore((s) => s.removeGoal);
	const completeGoal = useGoalsStore((s) => s.completeGoal);
	const userId = useAccountStore((s) => s.userId);
	const signedIn = userId !== null;

	/**
	 * Coaching data is tagged with the user it belongs to, so a sign-out (or a
	 * different account) can never show the previous user's report: the reads
	 * below only use a payload whose tag matches the current id.
	 */
	const [loaded, setLoaded] = useState<{
		userId: string;
		report: PatternReport;
		weaknesses: Weakness[];
		suggestions: ApiSuggestion[];
	} | null>(null);
	const [failedFor, setFailedFor] = useState<string | null>(null);
	// The panel reads and the coaching read share one token, so Refresh
	// re-reads them together; goals are left alone.
	const [refreshToken, setRefreshToken] = useState(0);
	const [refreshing, setRefreshing] = useState(false);

	// Goals are server state: load them once per signed-in user.
	useEffect(() => {
		void loadGoals();
	}, [loadGoals, signedIn]);

	/**
	 * The coaching report covers the user's whole stored archive, so it is
	 * fetched per user rather than derived from the open workspace. Patterns
	 * and suggestions share one cached payload; it is read-only, and goals are
	 * seeded by the backend's write path instead of this request.
	 */
	useEffect(() => {
		if (!userId) return;
		let active = true;
		void progressApi.coaching(userId).then((payload) => {
			if (!active) return;
			setRefreshing(false);
			if (!payload) {
				setFailedFor(userId);
				return;
			}
			setLoaded({
				userId,
				report: payload.patterns,
				weaknesses: payload.weaknesses ?? [],
				suggestions: payload.suggestions,
			});
			setFailedFor(null);
		});
		return () => {
			active = false;
		};
	}, [userId, refreshToken]);

	/** Re-reads the coaching payload and every dashboard panel together. */
	const refresh = () => {
		if (!userId) return;
		setRefreshing(true);
		setRefreshToken((token) => token + 1);
	};

	const current = loaded && userId && loaded.userId === userId ? loaded : null;
	const coachError =
		userId !== null && failedFor === userId
			? "Coaching data could not be loaded: is the backend running?"
			: null;
	const coachLoading = signedIn && !current && !coachError;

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

	const adoptWeakness = (w: Weakness) => {
		void addGoal({ title: w.title, detail: w.detail, suggestionId: w.id });
	};

	/** Cards are the backend's weakness payload, not a second detection pass. */
	const patterns: PatternCard[] = userId
		? toPatternCards(current?.weaknesses ?? null)
		: SAMPLE_PATTERNS;
	const suggestions = toSuggestions(current?.suggestions ?? null);
	/** Weakness-backed suggestions are already cards; only extras get a feed. */
	const uncoveredSuggestions = toUncoveredSuggestions(
		suggestions,
		current?.weaknesses ?? null,
	);

	return (
		<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Progress"
				description="Where you are, what keeps costing you games, and the next thing to work on."
				action={
					<Button
						size="sm"
						onClick={refresh}
						disabled={!signedIn || refreshing || coachLoading}
						title="Re-read your coaching data and panels"
					>
						{refreshing ? "Refreshing…" : "Refresh"}
					</Button>
				}
			/>

			<ProgressDashboard refreshToken={refreshToken} />

			<div className="grid gap-4 lg:grid-cols-2">
				<ForecastPanel refreshToken={refreshToken} />
				<HeatmapPanel refreshToken={refreshToken} />
			</div>

			<DashboardInsights refreshToken={refreshToken} onRetry={refresh} />

			{coachLoading && (
				<p className="flex items-center gap-2 text-xs text-muted">
					<Spinner size="sm" label="Loading coaching data" />
					Reading your analyzed games…
				</p>
			)}
			{coachError && (
				<div className="flex flex-wrap items-center gap-2">
					<Message kind="err">{coachError}</Message>
					<Button size="sm" onClick={refresh} disabled={refreshing}>
						Retry
					</Button>
				</div>
			)}

			{(!signedIn || current) && (
				<PatternCards
					patterns={patterns}
					sample={!userId}
					onAdopt={adoptWeakness}
					adoptedIds={adopted}
					disabled={!signedIn}
				/>
			)}

			{signedIn && (
				<p className="text-sm text-muted">
					See what you actually play, and the first move each game slips on,
					in your{" "}
					<Link
						href="/repertoire"
						className="font-medium text-accent hover:underline"
					>
						repertoire
					</Link>
					.
				</p>
			)}

			<PuzzleDrillCard />

			<CalibrationPanel refreshToken={refreshToken} />

			{goalsLoading && (
				<p className="flex items-center gap-2 text-xs text-muted">
					<Spinner size="sm" label="Loading goals" />
					Reading your goals…
				</p>
			)}

			{goalsError && <Message kind="err">{goalsError}</Message>}

			{!signedIn && (
				<Message kind="info">
					Sign in from the top bar to save goals: they are
					stored against your account.
				</Message>
			)}

			{/* Signing out keeps the sample path (and its empty state) intact. */}
			{(!signedIn || uncoveredSuggestions.length > 0) && (
				<SuggestionFeed
					suggestions={uncoveredSuggestions}
					onAdopt={adopt}
					adoptedIds={adopted}
					disabled={!signedIn}
				/>
			)}

			<GoalList
				goals={goals}
				onRemove={removeGoal}
				onComplete={completeGoal}
				outcomes={outcomes}
			/>
		</div>
	);
}
