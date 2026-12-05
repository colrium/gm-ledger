/**
 * Client for `/api/admin/invites`. Only an admin can list, create or
 * revoke; a player's request answers `403 Admins only.`. A code works
 * once and a used one is kept as the account's origin, so revoking it is
 * a `400`.
 */

import { authHeaders } from "@/app/lib/auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export interface AdminInvite {
	id: string;
	code: string;
	note: string | null;
	usedAt: string | null;
	createdAt: string;
	createdBy: string | null;
	usedBy: string | null;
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

/** The newest 100 invites, used and unused. */
export function listInvites(): Promise<{ data: AdminInvite[] }> {
	return request<{ data: AdminInvite[] }>("/api/admin/invites");
}

/** Create an invite for one account; `note` is optional. */
export function createInvite(note?: string): Promise<AdminInvite> {
	return request<AdminInvite>("/api/admin/invites", {
		method: "POST",
		body: JSON.stringify(note?.trim() ? { note: note.trim() } : {}),
	});
}

/** Revoke an unused code; a used one is a `400`. */
export function revokeInvite(id: string): Promise<{ deleted: true }> {
	return request<{ deleted: true }>(`/api/admin/invites/${id}`, {
		method: "DELETE",
	});
}
