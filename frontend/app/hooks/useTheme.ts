"use client";

import { useCallback, useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "gml-theme";

function subscribe(callback: () => void) {
	// Listen for cross-tab theme changes and our own writes.
	window.addEventListener("storage", callback);
	window.addEventListener("gml-theme-change", callback);
	return () => {
		window.removeEventListener("storage", callback);
		window.removeEventListener("gml-theme-change", callback);
	};
}

/** Dark is the default: light only when the player explicitly chose it. */
function getSnapshot(): ThemeMode {
	return window.localStorage.getItem(STORAGE_KEY) === "light" ? "light" : "dark";
}

function getServerSnapshot(): ThemeMode {
	return "dark";
}

/**
 * Theme state backed by localStorage via useSyncExternalStore.
 * The inline script in layout.tsx applies the class before first paint; this
 * hook keeps the toggle UI in sync with it.
 */
export function useTheme(): [ThemeMode, (mode: ThemeMode) => void] {
	const mode = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

	const apply = useCallback((next: ThemeMode) => {
		window.localStorage.setItem(STORAGE_KEY, next);
		document.documentElement.classList.toggle("dark", next === "dark");
		document.documentElement.classList.toggle("light", next === "light");
		window.dispatchEvent(new Event("gml-theme-change"));
	}, []);

	return [mode, apply];
}
