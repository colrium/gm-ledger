/**
 * Client for the backend auth endpoints (username + password → bearer token).
 *
 * The token is persisted in localStorage (`gml-auth`) so analysis and
 * library pages survive reloads. All state lives on the window: there is no
 * server-side session, so callers must treat `userId`/`token` as client-only.
 *
 * Tokens carry the user's token version (`gml.<user>.<version>.<exp>.<sig>`).
 * A password change or a recovery returns a session with a new version and
 * ends every older token, so anything that stores a session here must write
 * the one the backend just issued.
 */

const STORAGE_KEY = "gml-auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export interface AuthUser {
	id: string;
	username: string | null;
	email: string | null;
	name?: string | null;
	/** IANA timezone stored on the server, when the response carries it. */
	timezone?: string;
}

export interface AuthSession {
	user: AuthUser;
	token: string;
	expiresAt: string;
}

export interface RecoveryCode {
	code: string;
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

/** Validate and persist a session; every write path goes through this. */
function storeSession(session: AuthSession): AuthSession {
	if (!session?.token || !session?.user?.id || !session?.expiresAt) {
		throw new Error("Auth response missing token/user payload");
	}
	window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
	return session;
}

/**
 * One JSON call. `anonymous` skips the bearer header, which is what login,
 * register and recovery need; everything else is the caller's own account.
 */
async function request<T>(
	path: string,
	{ anonymous = false, ...init }: RequestInit & { anonymous?: boolean } = {},
	timeoutMs = 15_000,
): Promise<T> {
	const res = await fetch(`${BASE}${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...(anonymous ? {} : authHeaders()),
			...(init.headers ?? {}),
		},
		signal: AbortSignal.timeout(timeoutMs),
	}).catch(() => {
		throw new Error("Could not reach the backend: is it running?");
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
	return (await res.json()) as T;
}

async function postAuth(
	path: "login" | "register",
	body: Record<string, unknown>,
): Promise<AuthSession> {
	return storeSession(
		await request<AuthSession>(`/api/auth/${path}`, {
			method: "POST",
			body: JSON.stringify(body),
			anonymous: true,
		}),
	);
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

/**
 * Rename the account or change its email. The stored session's user is
 * updated in place so the header and every reader see the new values without
 * a reload; the token is unchanged.
 */
export async function updateProfile(input: {
	name?: string;
	email?: string;
}): Promise<AuthUser> {
	const user = await request<AuthUser>("/api/auth/profile", {
		method: "PATCH",
		body: JSON.stringify(input),
	});
	const session = getStoredSession();
	if (session) {
		window.localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({ ...session, user: { ...session.user, ...user } }),
		);
	}
	return user;
}

/**
 * Change the password and keep this device signed in: the backend bumps the
 * token version (ending other sessions) and returns a session for the new
 * one.
 */
export async function changePassword(
	currentPassword: string,
	newPassword: string,
): Promise<AuthSession> {
	return storeSession(
		await request<AuthSession>("/api/auth/password", {
			method: "PATCH",
			body: JSON.stringify({ currentPassword, newPassword }),
		}),
	);
}

/** Issue a recovery code. The backend returns the plaintext exactly once. */
export function issueRecoveryCode(): Promise<RecoveryCode> {
	return request<RecoveryCode>("/api/auth/recovery-code", { method: "POST" });
}

/** Redeem a recovery code for a new password; this is a fresh sign-in. */
export async function recover(input: {
	username: string;
	code: string;
	newPassword: string;
}): Promise<AuthSession> {
	return storeSession(
		await request<AuthSession>("/api/auth/recover", {
			method: "POST",
			body: JSON.stringify(input),
			anonymous: true,
		}),
	);
}

/** Bearer header for authenticated backend calls. */
export function authHeaders(): Record<string, string> {
	const session = getStoredSession();
	return session ? { Authorization: `Bearer ${session.token}` } : {};
}

/**
 * `gml.<userId>.<expiry>.<sig>` before M21 and
 * `gml.<userId>.<version>.<expiry>.<sig>` since, so both shapes are read.
 */
export function userIdFromToken(token: string): string | null {
	const parts = token.split(".");
	if (parts[0] !== "gml") return null;
	if (parts.length !== 4 && parts.length !== 5) return null;
	return parts[1] || null;
}

/** The signed-in user's id (from the stored session's token). */
export function getCurrentUserId(): string | null {
	const session = getStoredSession();
	if (!session) return null;
	return userIdFromToken(session.token);
}
