/**
 * Client for the backend auth endpoints (username + password → bearer token).
 *
 * The token is persisted in localStorage (`gml-auth`) so analysis and
 * library pages survive reloads. All state lives on the window: there is no
 * server-side session, so callers must treat `userId`/`token` as client-only.
 */

const STORAGE_KEY = "gml-auth";

export interface AuthUser {
	id: string;
	username: string | null;
	email: string | null;
	name?: string;
	/** IANA timezone stored on the server, when the response carries it. */
	timezone?: string;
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

async function postAuth(
	path: "login" | "register",
	body: Record<string, unknown>,
): Promise<AuthSession> {
	const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";
	const res = await fetch(`${BASE}/api/auth/${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(10_000),
	});
	if (!res.ok) {
		// The backend error envelope carries a human-readable `message`
		// (a string, or an array from the validation pipe).
		const payload = (await res.json().catch(() => null)) as {
			message?: string | string[];
		} | null;
		const message = Array.isArray(payload?.message)
			? payload.message[0]
			: payload?.message;
		throw new Error(
			message ?? `Request failed (${res.status}). Is the backend running?`,
		);
	}
	const data = (await res.json()) as AuthSession;
	if (!data?.token || !data?.user?.id || !data?.expiresAt) {
		throw new Error("Login response missing token/user payload");
	}
	window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
	return data;
}

/** Sign in with an existing username + password. */
export function login(username: string, password: string): Promise<AuthSession> {
	return postAuth("login", { username, password });
}

/** Create an account; the backend provisions the user and returns a session. */
export function register(input: {
	username: string;
	password: string;
	email?: string;
}): Promise<AuthSession> {
	return postAuth("register", input);
}

/** Bearer header for authenticated backend calls. */
export function authHeaders(): Record<string, string> {
	const session = getStoredSession();
	return session ? { Authorization: `Bearer ${session.token}` } : {};
}

/** `gml.<userId>.<expiry>.<sig>`: extract the userId from a token. */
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
