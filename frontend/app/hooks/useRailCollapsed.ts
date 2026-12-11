"use client";

import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "gml-rail-collapsed";

function subscribe(callback: () => void) {
	window.addEventListener("storage", callback);
	window.addEventListener("gml-rail-change", callback);
	return () => {
		window.removeEventListener("storage", callback);
		window.removeEventListener("gml-rail-change", callback);
	};
}

function getSnapshot(): boolean {
	try {
		return window.localStorage.getItem(STORAGE_KEY) === "1";
	} catch {
		return false;
	}
}

function getServerSnapshot(): boolean {
	return false;
}

/**
 * Collapsed rail preference backed by localStorage via
 * useSyncExternalStore, the same pattern as the theme hook. The server
 * snapshot is expanded so prerendering never reads storage.
 */
export function useRailCollapsed(): [boolean, () => void] {
	const collapsed = useSyncExternalStore(
		subscribe,
		getSnapshot,
		getServerSnapshot,
	);
	const toggle = useCallback(() => {
		try {
			const next = window.localStorage.getItem(STORAGE_KEY) !== "1";
			window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
		} catch {
			// Persistence is best effort in private mode.
		}
		window.dispatchEvent(new Event("gml-rail-change"));
	}, []);
	return [collapsed, toggle];
}
