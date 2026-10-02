"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface CoachingGoalItem {
	id: string;
	title: string;
	detail?: string;
	createdAt: string;
}

interface GoalsState {
	goals: CoachingGoalItem[];
	adoptedSuggestionIds: string[];
	addGoal: (goal: Omit<CoachingGoalItem, "createdAt">) => void;
	removeGoal: (id: string) => void;
	markAdopted: (suggestionId: string) => void;
}

export const useGoalsStore = create<GoalsState>()(
	persist(
		(set) => ({
			goals: [],
			adoptedSuggestionIds: [],
			addGoal: (goal) =>
				set((state) => ({
					goals: [
						...state.goals,
						{ ...goal, createdAt: new Date().toISOString() },
					],
				})),
			removeGoal: (id) =>
				set((state) => ({ goals: state.goals.filter((g) => g.id !== id) })),
			markAdopted: (suggestionId) =>
				set((state) => ({
					adoptedSuggestionIds: [...state.adoptedSuggestionIds, suggestionId],
				})),
		}),
		{ name: "gml-goals" },
	),
);
