"use client";

import { create } from "zustand";
import { getCurrentUserId } from "@/app/lib/auth";
import {
	goalsApi,
	type CoachingGoal,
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
	load: (opts?: { force?: boolean }) => Promise<void>;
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
 * signed out there is nothing to persist against — the list stays empty and
 * mutations report why.
 */
export const useGoalsStore = create<GoalsState>()((set, get) => ({
	goals: [],
	loading: false,
	error: null,
	loadedFor: null,

	load: async (opts) => {
		const userId = getCurrentUserId();
		if (!userId) {
			set({ goals: [], loadedFor: null, loading: false, error: null });
			return;
		}
		if (!opts?.force && get().loadedFor === userId) return;
		set({ loading: true, error: null });
		try {
			const goals = await goalsApi.list(userId);
			set({ goals: goals.map(toItem), loadedFor: userId, loading: false });
		} catch (err) {
			// Keep whatever is already on screen; an offline backend should not
			// wipe the list, only say it could not be refreshed.
			set({
				loading: false,
				error: `Could not load goals: ${(err as Error).message}`,
			});
		}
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

	reset: () => set({ goals: [], loadedFor: null, error: null, loading: false }),
}));
