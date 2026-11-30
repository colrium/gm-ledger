"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
	AUTO_RESYNC_EVENT,
	autoResyncEnabled,
	setAutoResyncPreference,
} from "@/app/lib/autoResync";

function subscribe(callback: () => void) {
	// Cross-tab changes plus our own writes.
	window.addEventListener("storage", callback);
	window.addEventListener(AUTO_RESYNC_EVENT, callback);
	return () => {
		window.removeEventListener("storage", callback);
		window.removeEventListener(AUTO_RESYNC_EVENT, callback);
	};
}

function getSnapshot(): boolean {
	return autoResyncEnabled();
}

function getServerSnapshot(): boolean {
	return false;
}

/**
 * Auto-resync preference backed by localStorage. Off is the product default:
 * a sync imports from an external platform, so the player opts in.
 */
export function useAutoResync(): [boolean, (enabled: boolean) => void] {
	const enabled = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

	const apply = useCallback((next: boolean) => {
		setAutoResyncPreference(next);
	}, []);

	return [enabled, apply];
}
