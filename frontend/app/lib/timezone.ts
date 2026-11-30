/**
 * The player's IANA timezone, sent once per signed-in session so the backend
 * buckets snapshots by their local day and the tilt detector uses local hours.
 * A browser that cannot report a zone leaves the server on UTC: it is never
 * replaced with a guessed offset.
 */

import { authHeaders } from "./auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export const FALLBACK_TIMEZONE = "UTC";

export function browserTimezone(): string {
	const resolved = (() => {
		try {
			return Intl.DateTimeFormat().resolvedOptions().timeZone;
		} catch {
			return "";
		}
	})();
	return resolved || FALLBACK_TIMEZONE;
}

/** True when the server's stored zone already matches this browser. */
export function timezoneMatches(
	stored: string | null | undefined,
	local: string,
): boolean {
	return Boolean(stored) && stored === local;
}

/** The user whose timezone this tab has already sent. */
let syncedFor: string | null = null;

/**
 * Send the browser zone at most once per signed-in session. Returns the zone
 * the server holds (or the local one when it already matched), or null when
 * this session was already synced.
 */
export async function syncTimezoneOnce(
	userId: string,
	stored: string | null | undefined,
): Promise<string | null> {
	if (syncedFor === userId) return null;
	syncedFor = userId;
	const zone = browserTimezone();
	if (timezoneMatches(stored, zone)) return zone;
	return syncTimezone(zone);
}

/** Test seam: forget which user this tab has synced. */
export function resetTimezoneSync(): void {
	syncedFor = null;
}

export async function syncTimezone(timezone: string): Promise<string> {
	const res = await fetch(`${BASE}/api/auth/timezone`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json", ...authHeaders() },
		body: JSON.stringify({ timezone }),
		signal: AbortSignal.timeout(10_000),
	});
	if (!res.ok) {
		const payload = (await res.json().catch(() => null)) as {
			message?: string | string[];
		} | null;
		const message = Array.isArray(payload?.message)
			? payload.message[0]
			: payload?.message;
		throw new Error(message ?? `Timezone update failed (${res.status}).`);
	}
	const data = (await res.json()) as { timezone?: string };
	return data.timezone || FALLBACK_TIMEZONE;
}
