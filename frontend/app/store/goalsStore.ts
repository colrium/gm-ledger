"use client";

import { create } from "zustand";
import { getCurrentUserId } from "@/app/lib/auth";
import {
	goalsApi,
	type CoachingGoal,
	type GoalOutcome,
	type GoalStatus,
} from "@/app/lib/progressApi";

export interface CoachingGoalItem {
	id: string;
	title: string;
	detail?: string;
	/** Suggestion id this goal was adopted from (backend `target`), if any. */
	suggestionId?: string;
	status: GoalStatus;
	createdAt: string;
}

interface GoalsState {
	goals: CoachingGoalItem[];
	loading: boolean;
	error: string | null;
	/** User the current list was loaded for (null = signed out). */
	loadedFor: string | null;
	/** Outcome read per goal id; absent until it has been fetched. */
	outcomes: Record<string, GoalOutcome | null>;
	load: (opts?: { force?: boolean }) => Promise<void>;
	loadOutcomes: (goals?: CoachingGoalItem[]) => Promise<void>;
	addGoal: (input: {
		title: string;
		detail?: string;
		suggestionId?: string;
	}) => Promise<boolean>;
	removeGoal: (id: string) => Promise<void>;
	completeGoal: (id: string) => Promise<void>;
	reset: () => void;
}

const toItem = (goal: CoachingGoal): CoachingGoalItem => ({
	id: goal.id,
	title: goal.title,
	detail: goal.description ?? undefined,
	suggestionId: goal.target ?? undefined,
	status: goal.status,
	createdAt: goal.createdAt,
});

/**
 * Goals live in the backend (`CoachingGoal`), scoped to the signed-in user's
 * token, so they survive a reload and follow the account across devices. When
 * signed out there is nothing to persist against: the list stays empty and
 * mutations report why.
 */
export const useGoalsStore = create<GoalsState>()((set, get) => ({
	goals: [],
	loading: false,
	error: null,
	loadedFor: null,
	outcomes: {},

	load: async (opts) => {
		const userId = getCurrentUserId();
		if (!userId) {
			set({ goals: [], loadedFor: null, loading: false, error: null, outcomes: {} });
			return;
		}
		if (!opts?.force && get().loadedFor === userId) return;
		set({ loading: true, error: null });
		try {
			const goals = await goalsApi.list(userId);
			const items = goals.map(toItem);
			set({ goals: items, loadedFor: userId, loading: false });
			void get().loadOutcomes(items);
		} catch (err) {
			// Keep whatever is already on screen; an offline backend should not
			// wipe the list, only say it could not be refreshed.
			set({
				loading: false,
				error: `Could not load goals: ${(err as Error).message}`,
			});
		}
	},

	/**
	 * Read every goal's before/after window. Only goals adopted from a
	 * suggestion carry a `target`, and a failure leaves that goal without an
	 * outcome rather than failing the list.
	 */
	loadOutcomes: async (goals) => {
		const userId = getCurrentUserId();
		if (!userId) return;
		const list = goals ?? get().goals;
		const tracked = list.filter((goal) => goal.suggestionId);
		if (tracked.length === 0) {
			set({ outcomes: {} });
			return;
		}
		const results = await Promise.all(
			tracked.map(async (goal) => {
				try {
					return [goal.id, await goalsApi.outcome(userId, goal.id)] as const;
				} catch {
					return [goal.id, null] as const;
				}
			}),
		);
		// A sign-out or account switch while the reads were in flight must not
		// attach one user's outcome to another user's list.
		if (getCurrentUserId() !== userId) return;
		set({ outcomes: Object.fromEntries(results) });
	},

	addGoal: async ({ title, detail, suggestionId }) => {
		const userId = getCurrentUserId();
		if (!userId) {
			set({ error: "Sign in to save goals to your account." });
			return false;
		}
		try {
			const goal = await goalsApi.create(userId, {
				title,
				description: detail,
				target: suggestionId,
			});
			const item = toItem(goal);
			set((state) => ({
				goals: state.goals.some((g) => g.id === item.id)
					? state.goals
					: [item, ...state.goals],
				error: null,
			}));
			return true;
		} catch (err) {
			set({ error: `Could not save goal: ${(err as Error).message}` });
			return false;
		}
	},

	removeGoal: async (id) => {
		const userId = getCurrentUserId();
		if (!userId) return;
		try {
			await goalsApi.remove(userId, id);
			set((state) => ({
				goals: state.goals.filter((g) => g.id !== id),
				error: null,
			}));
		} catch (err) {
			set({ error: `Could not remove goal: ${(err as Error).message}` });
		}
	},

	/** Mark a goal COMPLETED; the active list no longer shows it. */
	completeGoal: async (id) => {
		const userId = getCurrentUserId();
		if (!userId) return;
		try {
			await goalsApi.update(userId, id, { status: "COMPLETED" });
			set((state) => ({
				goals: state.goals.filter((g) => g.id !== id),
				error: null,
			}));
		} catch (err) {
			set({ error: `Could not complete goal: ${(err as Error).message}` });
		}
	},

	reset: () =>
		set({
			goals: [],
			loadedFor: null,
			error: null,
			loading: false,
			outcomes: {},
		}),
}));
