/**
 * Client for the backend auth endpoints (email login → bearer token).
 *
 * The token is persisted in localStorage (`gml-auth`) so analysis and
 * library pages survive reloads. All state lives on the window — there is no
 * server-side session, so callers must treat `userId`/`token` as client-only.
 */

const STORAGE_KEY = "gml-auth";

export interface AuthUser {
	id: string;
	email: string;
	name?: string;
}

export interface AuthSession {
	user: AuthUser;
	token: string;
	expiresAt: string;
}

export function getStoredSession(): AuthSession | null {
	if (typeof window === "undefined") return null;
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return null;
		const session = JSON.parse(raw) as AuthSession;
		// Expired or expired-at-midnight garbage → clear it.
		if (!session?.token || new Date(session.expiresAt) <= new Date()) {
			window.localStorage.removeItem(STORAGE_KEY);
			return null;
		}
		return session;
	} catch {
		return null;
	}
}

export function clearStoredSession(): void {
	if (typeof window === "undefined") return;
	window.localStorage.removeItem(STORAGE_KEY);
}

/**
 * Login with the backend. Email-only — the backend provisions the user on
 * first login. Throws on invalid response shape or backend errors.
 */
export async function login(email: string): Promise<AuthSession> {
	const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";
	const res = await fetch(`${BASE}/api/auth/login`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ email }),
		signal: AbortSignal.timeout(10_000),
	});
	if (!res.ok) {
		const body = await res.text().catch(() => "");
		throw new Error(`Login failed (${res.status}): ${body.slice(0, 150)}`);
	}
	const data = (await res.json()) as {
		user: AuthUser;
		token: string;
		expiresAt: string;
	};
	if (!data?.token || !data?.user?.id || !data?.expiresAt) {
		throw new Error("Login response missing token/user payload");
	}
	const session: AuthSession = data;
	window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
	return session;
}

/** Bearer header for authenticated backend calls. */
export function authHeaders(): Record<string, string> {
	const session = getStoredSession();
	return session ? { Authorization: `Bearer ${session.token}` } : {};
}

/** `gml.<userId>.<expiry>.<sig>` — extract the userId from a token. */
export function userIdFromToken(token: string): string | null {
	const parts = token.split(".");
	return parts.length === 4 && parts[0] === "gml" ? (parts[1] ?? null) : null;
}

/** The signed-in user's id (from the stored session's token). */
export function getCurrentUserId(): string | null {
	const session = getStoredSession();
	if (!session) return null;
	return userIdFromToken(session.token);
}
