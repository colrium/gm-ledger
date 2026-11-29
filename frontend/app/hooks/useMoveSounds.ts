"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
	MOVE_SOUND_EVENT,
	MOVE_SOUND_STORAGE_KEY,
} from "@/app/lib/moveSound";

function subscribe(callback: () => void) {
	// Cross-tab changes plus our own writes.
	window.addEventListener("storage", callback);
	window.addEventListener(MOVE_SOUND_EVENT, callback);
	return () => {
		window.removeEventListener("storage", callback);
		window.removeEventListener(MOVE_SOUND_EVENT, callback);
	};
}

/** On unless the player turned it off. */
function getSnapshot(): boolean {
	return window.localStorage.getItem(MOVE_SOUND_STORAGE_KEY) !== "off";
}

function getServerSnapshot(): boolean {
	return true;
}

/**
 * Move-sound preference backed by localStorage. The sound module reads the same
 * key at play time, so flipping this applies to every board immediately.
 */
export function useMoveSounds(): [boolean, (enabled: boolean) => void] {
	const enabled = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

	const setEnabled = useCallback((next: boolean) => {
		window.localStorage.setItem(MOVE_SOUND_STORAGE_KEY, next ? "on" : "off");
		window.dispatchEvent(new Event(MOVE_SOUND_EVENT));
	}, []);

	return [enabled, setEnabled];
}
