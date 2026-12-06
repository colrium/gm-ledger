/**
 * Client for the TOTP two-factor endpoints. Enrollment shows the secret
 * and later the ten recovery codes exactly once, so the caller must keep
 * them on screen until the admin has written them down.
 */

import { authHeaders } from "@/app/lib/auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export interface TwoFactorStart {
	secret: string;
	otpauthUrl: string;
}

export interface TwoFactorConfirm {
	recoveryCodes: string[];
}

export interface TwoFactorDisabled {
	enabled: false;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const res = await fetch(`${BASE}${path}`, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...authHeaders(),
			...(init?.headers ?? {}),
		},
		signal: AbortSignal.timeout(15_000),
	}).catch(() => {
		throw new Error("Could not reach the backend: is it running?");
	});
	if (!res.ok) {
		const payload = (await res.json().catch(() => null)) as {
			message?: string | string[];
		} | null;
		const message = Array.isArray(payload?.message)
			? payload.message[0]
			: payload?.message;
		throw new Error(message ?? `Request failed (${res.status}).`);
	}
	return (await res.json()) as T;
}

/** Start enrollment: the secret and otpauth URL are returned once. */
export function startTwoFactor(): Promise<TwoFactorStart> {
	return request<TwoFactorStart>("/api/auth/2fa/start", {
		method: "POST",
	});
}

/** Confirm the first code; the ten recovery codes are returned once. */
export function confirmTwoFactor(code: string): Promise<TwoFactorConfirm> {
	return request<TwoFactorConfirm>("/api/auth/2fa/confirm", {
		method: "POST",
		body: JSON.stringify({ code }),
	});
}

/** Turn 2FA off with the password plus a TOTP or recovery code. */
export function disableTwoFactor(
	password: string,
	code: string,
): Promise<TwoFactorDisabled> {
	return request<TwoFactorDisabled>("/api/auth/2fa/disable", {
		method: "POST",
		body: JSON.stringify({ password, code }),
	});
}
