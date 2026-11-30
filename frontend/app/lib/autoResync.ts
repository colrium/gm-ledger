export const AUTO_RESYNC_STORAGE_KEY = "gml-auto-resync";
export const AUTO_RESYNC_EVENT = "gml-auto-resync-change";

/** Off unless the player explicitly turned it on. */
export function autoResyncEnabled(): boolean {
	if (typeof window === "undefined") return false;
	return window.localStorage.getItem(AUTO_RESYNC_STORAGE_KEY) === "on";
}

/** Persist the choice and notify the other readers in this tab. */
export function setAutoResyncPreference(enabled: boolean): void {
	if (typeof window === "undefined") return;
	window.localStorage.setItem(AUTO_RESYNC_STORAGE_KEY, enabled ? "on" : "off");
	window.dispatchEvent(new Event(AUTO_RESYNC_EVENT));
}
