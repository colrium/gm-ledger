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
	/** Games imported through this account (server count, when known). */
	gameCount?: number;
	/** A private-import token is stored on the server (never the token). */
	hasToken?: boolean;
}

interface AccountState {
	/** Signed-in user id, or null when signed out. */
	userId: string | null;
	/** User the cached `accounts` list belongs to (kept through sign-out). */
	accountsOwner: string | null;
	accounts: LinkedAccount[];
	/** IANA timezone the backend confirmed for this device, or null. */
	timezone: string | null;
	setTimezone: (timezone: string | null) => void;
	/** Bind the cache to the signed-in user; another user's links are dropped. */
	setUser: (userId: string | null) => void;
	/** Replace the list with the server's, binding it to the signed-in user. */
	setAccounts: (accounts: LinkedAccount[]) => void;
	link: (account: LinkedAccount) => void;
	markSynced: (platform: PlatformName, username: string, accountId?: string) => void;
	remove: (platform: PlatformName, username: string) => void;
}

export const useAccountStore = create<AccountState>()(
	persist(
		(set, get) => ({
			userId: null,
			accountsOwner: null,
			accounts: [],
			timezone: null,
			setTimezone: (timezone) => set({ timezone }),
			setUser: (userId) => {
				const { accountsOwner } = get();
				// Only a *different* signed-in user invalidates the cache: signing
				// out keeps it so signing back in shows the same linked accounts.
				if (userId && accountsOwner && accountsOwner !== userId) {
					set({ userId, accountsOwner: userId, accounts: [] });
					return;
				}
				set({ userId, accountsOwner: accountsOwner ?? userId });
			},
			setAccounts: (accounts) =>
				set((state) => ({
					accounts,
					accountsOwner: state.userId ?? state.accountsOwner,
				})),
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

/** Stable empty list so the selector does not produce a new reference. */
const NO_ACCOUNTS: LinkedAccount[] = [];

/**
 * Linked accounts for the signed-in user only. The cached list is hidden
 * while signed out so one account's imports never appear under another.
 */
export const useLinkedAccounts = () =>
	useAccountStore((s) => (s.userId ? s.accounts : NO_ACCOUNTS));
