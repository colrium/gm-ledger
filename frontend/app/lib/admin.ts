/**
 * Client for `/api/admin/*` (user management). Every call is
 * bearer-authenticated, and the backend answers `403 Admins only.` for a
 * player, so the page only calls this for a session whose role is `ADMIN`.
 */

import { authHeaders } from "@/app/lib/auth";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";

export type AdminRole = "USER" | "ADMIN";

export interface AdminUser {
	id: string;
	username: string | null;
	email: string | null;
	name: string | null;
	role: AdminRole;
	disabled: boolean;
	/** Games imported across the user's linked accounts. */
	gameCount: number;
	createdAt: string;
}

export interface AdminUsersPage {
	data: AdminUser[];
	nextCursor: string | null;
}

export type AdminStatus = "active" | "disabled" | "archived" | "all";

export interface AdminUserFilter {
	query?: string;
	cursor?: string;
	/** Omitted lists both roles. */
	role?: AdminRole;
	/** Omitted lists active and disabled; `all` includes archived. */
	status?: AdminStatus;
}

/** Overview counts; `archived` is the subset awaiting the purge. */
export interface AdminStats {
	total: number;
	active: number;
	disabled: number;
	archived: number;
	admins: number;
	signupsLast7Days: number;
	signupsLast30Days: number;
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
		// The backend error envelope carries a human-readable `message`
		// (a string, or an array from the validation pipe).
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

/** One page of users, newest first; `cursor` is the previous `nextCursor`. */
export function listUsers(filter: AdminUserFilter = {}): Promise<AdminUsersPage> {
	const params = new URLSearchParams();
	if (filter.query) params.set("query", filter.query);
	if (filter.cursor) params.set("cursor", filter.cursor);
	if (filter.role) params.set("role", filter.role);
	if (filter.status) params.set("status", filter.status);
	const suffix = params.toString() ? `?${params.toString()}` : "";
	return request<AdminUsersPage>(`/api/admin/users${suffix}`);
}

export interface AdminAccount {
	id: string;
	platform: "CHESS_COM" | "LICHESS";
	username: string;
	gameCount: number;
}

export interface AdminAuditEntry {
	id: string;
	actorId: string;
	actorUsername: string | null;
	action: string;
	targetId: string;
	targetUsername: string | null;
	details: Record<string, unknown> | null;
	createdAt: string;
}

/** One user, with the facts an admin needs before acting on them. */
export interface AdminUserDetail {
	id: string;
	username: string | null;
	email: string | null;
	name: string | null;
	role: AdminRole;
	disabled: boolean;
	disabledReason: string | null;
	disabledAt: string | null;
	deletedAt: string | null;
	createdAt: string;
	lastLoginAt: string | null;
	accounts: AdminAccount[];
	games: number;
	analyses: Record<string, number>;
	goals: { active: number; completed: number };
	audit: AdminAuditEntry[];
}

/** One user with last login, counts and the latest audit rows. */
export function getUser(id: string): Promise<AdminUserDetail> {
	return request<AdminUserDetail>(`/api/admin/users/${id}`);
}

/** Undo an archived delete; answers the restored row. */
export function restoreUser(id: string): Promise<AdminUser> {
	return request<AdminUser>(`/api/admin/users/${id}/restore`, {
		method: "POST",
	});
}

/** Overview counts; hidden by the page when this call fails. */
export function getStats(): Promise<AdminStats> {
	return request<AdminStats>("/api/admin/stats");
}

/** Change a role, disable or re-enable; answers the updated row. */
export function updateUser(
	id: string,
	input: { role?: AdminRole; disabled?: boolean },
): Promise<AdminUser> {
	return request<AdminUser>(`/api/admin/users/${id}`, {
		method: "PATCH",
		body: JSON.stringify(input),
	});
}

/** Delete a user; `confirm` must be their username or email (backend rule). */
export function deleteUser(id: string, confirm: string): Promise<{ deleted: true }> {
	return request<{ deleted: true }>(
		`/api/admin/users/${id}?confirm=${encodeURIComponent(confirm)}`,
		{ method: "DELETE" },
	);
}
