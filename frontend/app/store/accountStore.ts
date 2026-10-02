"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { PlatformName } from "@/app/lib/api";

export interface LinkedAccount {
	platform: PlatformName;
	username: string;
	/** Backend account id (set after first link/sync). */
	accountId?: string;
	lastSyncedAt?: string;
}

interface AccountState {
	/** Demo/dev user id until auth lands (backend M5). */
	userId: string;
	accounts: LinkedAccount[];
	link: (account: LinkedAccount) => void;
	markSynced: (platform: PlatformName, username: string, accountId?: string) => void;
	remove: (platform: PlatformName, username: string) => void;
}

export const useAccountStore = create<AccountState>()(
	persist(
		(set) => ({
			userId: "dev-user",
			accounts: [],
			link: (account) =>
				set((state) => ({
					accounts: [
						...state.accounts.filter(
							(a) =>
								!(
									a.platform === account.platform &&
									a.username === account.username
								),
						),
						account,
					],
				})),
			markSynced: (platform, username, accountId) =>
				set((state) => ({
					accounts: state.accounts.map((a) =>
						a.platform === platform && a.username === username
							? {
									...a,
									accountId: accountId ?? a.accountId,
									lastSyncedAt: new Date().toISOString(),
								}
							: a,
					),
				})),
			remove: (platform, username) =>
				set((state) => ({
					accounts: state.accounts.filter(
						(a) => !(a.platform === platform && a.username === username),
					),
				})),
		}),
		{ name: "gml-accounts" },
	),
);
