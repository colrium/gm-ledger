"use client";

import { useSyncExternalStore } from "react";
import {
	getStoredSessionRaw,
	parseSession,
	subscribeSession,
	type AuthSession,
} from "@/app/lib/auth";

/**
 * The stored session is an external store, not component state: it lives in
 * localStorage and changes from login, profile and password writes. Reading it
 * through `useSyncExternalStore` keeps every reader (the gate, the header, the
 * account panel) in step without a copy in `useState`.
 *
 * The snapshot is cached by the raw string so repeated reads return the same
 * object, which `useSyncExternalStore` requires to avoid a render loop.
 */
let cachedRaw: string | null | undefined;
let cachedSession: AuthSession | null = null;

function getSnapshot(): AuthSession | null {
	const raw = getStoredSessionRaw();
	if (raw !== cachedRaw) {
		cachedRaw = raw;
		cachedSession = parseSession(raw);
	}
	return cachedSession;
}

const getServerSnapshot = (): AuthSession | null => null;

export function useSession(): AuthSession | null {
	return useSyncExternalStore(
		subscribeSession,
		getSnapshot,
		getServerSnapshot,
	);
}

export default useSession;
