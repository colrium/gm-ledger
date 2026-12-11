"use client";

import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import {
	mdiAccountCancelOutline,
	mdiAccountCheckOutline,
	mdiAccountOutline,
	mdiMagnify,
	mdiShieldAccountOutline,
	mdiTrashCanOutline,
} from "@mdi/js";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/app/hooks/useSession";
import {
	deleteUser,
	getStats,
	listUsers,
	updateUser,
	type AdminRole,
	type AdminStats,
	type AdminStatus,
	type AdminUser,
} from "@/app/lib/admin";
import { InvitePanel } from "@/app/components/admin/InvitePanel";
import { UserDrawer } from "@/app/components/admin/UserDrawer";
import {
	Badge,
	Button,
	ConfirmDialog,
	Input,
	PageTitle,
	Panel,
	PanelBody,
	PanelHeader,
} from "@/app/components/ui";

const joined = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

type PendingDelete = {
	ids: string[];
	/** The typed handle: one username, or "3 users". */
	expected: string;
	/** Per-row handle the backend checks: username, email, then id. */
	confirms: Record<string, string>;
	title: string;
	description: string;
};

/**
 * User administration. The role comes from the stored session, so a player
 * sees the refusal immediately and the page never asks the API (which would
 * answer 403 anyway). Filters are two selects beside the search, and every
 * search or filter change is a fresh first page, so a cursor cannot leak.
 * Selection is per page and clears on a search or filter change; bulk
 * actions keep one request per row so the server stays single-user.
 */
export default function AdminPage() {
	const session = useSession();
	const isAdmin = session?.user.role === "ADMIN";
	const selfId = session?.user.id;
	const [query, setQuery] = useState("");
	const [role, setRole] = useState<"" | AdminRole>("");
	const [status, setStatus] = useState<AdminStatus>("all");
	const [users, setUsers] = useState<AdminUser[]>([]);
	const [stats, setStats] = useState<AdminStats | null>(null);
	const [nextCursor, setNextCursor] = useState<string | null>(null);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(
		null,
	);
	const [loading, setLoading] = useState(false);
	const [bulkBusy, setBulkBusy] = useState(false);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [detailId, setDetailId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	// One debounced read: every query or filter change is a fresh first
	// page and clears the selection, so neither leaks into the next read.
	useEffect(() => {
		if (!isAdmin) return;
		let cancelled = false;
		const handle = window.setTimeout(() => {
			setLoading(true);
			setError(null);
			listUsers({
				query: query.trim() || undefined,
				role: role || undefined,
				status,
			})
				.then((page) => {
					if (cancelled) return;
					setUsers(page.data);
					setNextCursor(page.nextCursor);
					setSelected(new Set());
				})
				.catch((err: Error) => {
					if (!cancelled) setError(err.message);
				})
				.finally(() => {
					if (!cancelled) setLoading(false);
				});
		}, 250);
		return () => {
			cancelled = true;
			window.clearTimeout(handle);
		};
	}, [isAdmin, query, role, status]);

	// Counts are an extra: a failed call hides the header, never zeros.
	useEffect(() => {
		if (!isAdmin) return;
		let cancelled = false;
		getStats()
			.then((next) => {
				if (!cancelled) setStats(next);
			})
			.catch(() => {
				if (!cancelled) setStats(null);
			});
		return () => {
			cancelled = true;
		};
	}, [isAdmin]);

	const loadMore = useCallback(async () => {
		if (!nextCursor) return;
		setLoading(true);
		setError(null);
		try {
			const page = await listUsers({
				query: query.trim() || undefined,
				role: role || undefined,
				status,
				cursor: nextCursor,
			});
			setUsers((rows) => [...rows, ...page.data]);
			setNextCursor(page.nextCursor);
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setLoading(false);
		}
	}, [nextCursor, query, role, status]);

	const apply = useCallback(
		async (
			id: string,
			input: { role?: AdminRole; disabled?: boolean },
		) => {
			setBusyId(id);
			setError(null);
			try {
				const updated = await updateUser(id, input);
				setUsers((rows) =>
					rows.map((row) => (row.id === id ? updated : row)),
				);
			} catch (err) {
				setError((err as Error).message);
			} finally {
				setBusyId(null);
			}
		},
		[],
	);

	// Bulk actions keep the single-row endpoint: one request per row, and
	// one failure is reported for that row while the rest continue.
	const bulkApply = useCallback(
		async (disabled: boolean) => {
			const ids = [...selected];
			if (ids.length === 0) return;
			setBulkBusy(true);
			setError(null);
			const updates = new Map<string, AdminUser>();
			let failed = 0;
			let firstError: string | null = null;
			for (const id of ids) {
				try {
					updates.set(id, await updateUser(id, { disabled }));
				} catch (err) {
					failed += 1;
					firstError ??= (err as Error).message;
				}
			}
			setUsers((rows) =>
				rows.map((row) => updates.get(row.id) ?? row),
			);
			setSelected(new Set());
			if (failed > 0) {
				setError(
					`${failed} of ${ids.length} could not be updated: ` +
						`${firstError ?? "the server refused the change."}`,
				);
			}
			setBulkBusy(false);
		},
		[selected],
	);

	const confirmDelete = useCallback(async () => {
		if (!pendingDelete) return;
		const { ids, confirms } = pendingDelete;
		setPendingDelete(null);
		setBulkBusy(true);
		setError(null);
		const removed = new Set<string>();
		let failed = 0;
		let firstError: string | null = null;
		for (const id of ids) {
			try {
				await deleteUser(id, confirms[id] ?? pendingDelete.expected);
				removed.add(id);
			} catch (err) {
				failed += 1;
				firstError ??= (err as Error).message;
			}
		}
		setUsers((rows) => rows.filter((row) => !removed.has(row.id)));
		setSelected(new Set());
		if (failed > 0) {
			setError(
				`${failed} of ${ids.length} could not be deleted: ` +
					`${firstError ?? "the server refused the change."}`,
			);
		}
		setBulkBusy(false);
	}, [pendingDelete]);

	const selectable = users.filter((user) => user.id !== selfId);
	const allSelected =
		selectable.length > 0 &&
		selectable.every((user) => selected.has(user.id));

	const toggle = (id: string) => {
		setSelected((current) => {
			const next = new Set(current);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	};

	const toggleAll = () => {
		setSelected(
			allSelected ? new Set() : new Set(selectable.map((row) => row.id)),
		);
	};

	const remove = (user: AdminUser) => {
		const name = user.username ?? user.email ?? user.id;
		setPendingDelete({
			ids: [user.id],
			expected: name,
			confirms: { [user.id]: name },
			title: `Delete ${name}?`,
			description:
				"The account is archived, with every game, analysis and card " +
				"it owns, and purged after 30 days. Restore is available " +
				"until then.",
		});
	};

	const removeSelected = () => {
		const ids = [...selected];
		const label = `${ids.length} ${ids.length === 1 ? "user" : "users"}`;
		const confirms = Object.fromEntries(
			users
				.filter((row) => selected.has(row.id))
				.map((row) => [row.id, row.username ?? row.email ?? row.id]),
		);
		setPendingDelete({
			ids,
			expected: label,
			confirms,
			title: `Delete ${label}?`,
			description:
				`${label} will be archived, with every game, analysis and ` +
				"card they own, and purged after 30 days. Restore is " +
				"available until then.",
		});
	};

	if (!isAdmin) {
		return (
			<div className="mx-auto flex w-full max-w-[820px] flex-col gap-6 px-4 py-6 sm:px-6">
				<PageTitle title="Admin" description="Users, roles and access." />
				<Panel>
					<PanelHeader>Admins only</PanelHeader>
					<PanelBody>
						<p className="text-sm text-muted">
							This page manages every user, so it is limited to admins.
							An admin can give your account the role.
						</p>
						<Link
							href="/"
							className="mt-3 inline-block text-sm font-medium text-accent hover:underline"
						>
							Back to the dashboard
						</Link>
					</PanelBody>
				</Panel>
			</div>
		);
	}

	return (
		<div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle title="Admin" description="Users, roles and access." />

			{stats && (
				<dl
					aria-label="User counts"
					className="grid grid-cols-2 gap-3 sm:grid-cols-4"
				>
					{(
						[
							["Total", stats.total],
							["Active", stats.active],
							["Disabled", stats.disabled],
							["Admins", stats.admins],
						] as const
					).map(([label, value]) => (
						<div
							key={label}
							className="rounded-[var(--radius-tight)] border border-seam bg-panel px-3 py-2"
						>
							<dt className="text-[11px] uppercase tracking-[0.06em] text-dim">
								{label}
							</dt>
							<dd className="mt-0.5 font-mono text-lg text-ink">
								{value}
							</dd>
						</div>
					))}
				</dl>
			)}

			<InvitePanel />

			<Panel>
				<PanelHeader>Users</PanelHeader>
				<PanelBody>
					<div className="flex flex-wrap items-center gap-3">
						<label
							htmlFor="admin-search"
							className="relative min-w-[220px] flex-1"
						>
							<span className="sr-only">Search users</span>
							<Icon
								path={mdiMagnify}
								size="1rem"
								className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-dim"
							/>
							<Input
								id="admin-search"
								value={query}
								onChange={(event) => setQuery(event.target.value)}
								placeholder="Search username, email or name"
								className="pl-8"
								autoComplete="off"
							/>
						</label>
						<label htmlFor="admin-role" className="sr-only">
							Filter by role
						</label>
						<select
							id="admin-role"
							aria-label="Filter by role"
							value={role}
							onChange={(event) =>
								setRole(event.target.value as "" | AdminRole)
							}
							className="h-9 rounded-[var(--radius-tight)] border border-seam bg-inset px-2 text-sm text-ink transition-colors hover:border-seam-strong focus:border-accent focus:outline-none"
						>
							<option value="">All roles</option>
							<option value="ADMIN">Admins</option>
							<option value="USER">Players</option>
						</select>
						<label htmlFor="admin-status" className="sr-only">
							Filter by status
						</label>
						<select
							id="admin-status"
							aria-label="Filter by status"
							value={status}
							onChange={(event) =>
								setStatus(event.target.value as AdminStatus)
							}
							className="h-9 rounded-[var(--radius-tight)] border border-seam bg-inset px-2 text-sm text-ink transition-colors hover:border-seam-strong focus:border-accent focus:outline-none"
						>
							<option value="all">All statuses</option>
							<option value="active">Active</option>
							<option value="disabled">Disabled</option>
							<option value="archived">Archived</option>
						</select>
						{loading && <span className="text-xs text-dim">Loading…</span>}
					</div>

					{error === "Set up two-factor authentication first." ? (
						<div className="mt-3 border-y border-seam bg-raised px-3 py-2 text-sm">
							<p className="font-medium text-ink">
								This server requires two-factor for admins.
							</p>
							<p className="mt-0.5 text-xs text-muted">
								Enroll an authenticator app before the user table opens.{" "}
								<Link
									href="/settings"
									className="font-medium text-accent hover:underline"
								>
									Open Account settings
								</Link>
							</p>
						</div>
					) : (
						error && (
							<p className="mt-3 text-sm text-danger" role="alert">
								{error}
							</p>
						)
					)}

					{selected.size > 0 && (
						<div
							data-testid="admin-bulk-bar"
							className="mt-3 flex flex-wrap items-center gap-2 border-y border-seam bg-raised px-3 py-2"
						>
							<p className="mr-1 text-sm font-medium text-ink">
								{selected.size} selected
							</p>
							<Button
								size="sm"
								variant="secondary"
								disabled={bulkBusy}
								onClick={() => void bulkApply(true)}
							>
								Disable
							</Button>
							<Button
								size="sm"
								variant="secondary"
								disabled={bulkBusy}
								onClick={() => void bulkApply(false)}
							>
								Enable
							</Button>
							<Button
								size="sm"
								variant="danger"
								disabled={bulkBusy}
								onClick={removeSelected}
							>
								Delete
							</Button>
							<Button
								size="sm"
								variant="ghost"
								disabled={bulkBusy}
								onClick={() => setSelected(new Set())}
							>
								Clear
							</Button>
						</div>
					)}

					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-[860px] border-collapse text-left text-sm">
							<thead>
								<tr className="border-y border-seam text-[11px] uppercase tracking-[0.06em] text-dim">
									<th className="w-8 py-2 pr-2 font-medium">
										<input
											type="checkbox"
											aria-label="Select every listed user"
											checked={allSelected}
											disabled={selectable.length === 0 || bulkBusy}
											onChange={toggleAll}
											className="h-3.5 w-3.5"
										/>
									</th>
									<th className="py-2 pr-3 font-medium">User</th>
									<th className="py-2 pr-3 font-medium">Role</th>
									<th className="py-2 pr-3 font-medium">Status</th>
									<th className="py-2 pr-3 font-medium">Games</th>
									<th className="py-2 pr-3 font-medium">Joined</th>
									<th className="py-2 pl-3 text-right font-medium">
										Actions
									</th>
								</tr>
							</thead>
							<tbody>
								{users.map((user) => {
									const own = user.id === selfId;
									const busy = busyId === user.id || bulkBusy;
									const name = user.username ?? user.email ?? user.id;
									return (
										<tr
											key={user.id}
											data-testid={`admin-user-${user.id}`}
											className="border-b border-seam align-middle"
										>
											<td className="py-2.5 pr-2">
												<input
													type="checkbox"
													aria-label={`Select ${name}`}
													checked={selected.has(user.id)}
													disabled={own || bulkBusy}
													onChange={() => toggle(user.id)}
													className="h-3.5 w-3.5"
												/>
											</td>
											<td className="py-2.5 pr-3">
												<p className="font-medium text-ink">
													{user.username ?? "No username"}
												</p>
												<p className="text-xs text-dim">
													{user.name ?? user.email ?? "No profile details"}
												</p>
											</td>
											<td className="py-2.5 pr-3">
												<Badge
													tone={user.role === "ADMIN" ? "accent" : "neutral"}
												>
													<Icon
														path={
															user.role === "ADMIN"
																? mdiShieldAccountOutline
																: mdiAccountOutline
														}
														size="0.75rem"
														className="shrink-0"
													/>
													{user.role}
												</Badge>
											</td>
											<td className="py-2.5 pr-3">
												<Badge tone="neutral">
													{user.disabled ? "Disabled" : "Active"}
												</Badge>
											</td>
											<td className="py-2.5 pr-3 font-mono text-xs text-muted">
												{user.gameCount}
											</td>
											<td className="py-2.5 pr-3 text-xs text-muted">
												{joined.format(new Date(user.createdAt))}
											</td>
											<td className="py-2.5 pl-3">
												<div className="flex justify-end gap-1.5">
																										<Button
														size="sm"
														variant="ghost"
														disabled={busy}
														onClick={() => setDetailId(user.id)}
													>
														Details
													</Button>
													<Button
														size="sm"
														variant="secondary"
														disabled={own || busy}
														title={
															own ? "You cannot change your own role" : undefined
														}
														onClick={() =>
															void apply(user.id, {
																role:
																	user.role === "ADMIN" ? "USER" : "ADMIN",
															})
														}
													>
														<Icon
															path={mdiAccountCheckOutline}
															size="0.75rem"
															className="shrink-0"
														/>
														{user.role === "ADMIN" ? "Make player" : "Make admin"}
													</Button>
													<Button
														size="sm"
														variant="ghost"
														disabled={own || busy}
														title={
															own
																? "You cannot disable your own account"
																: undefined
														}
														onClick={() =>
															void apply(user.id, {
																disabled: !user.disabled,
															})
														}
													>
														<Icon
															path={mdiAccountCancelOutline}
															size="0.75rem"
															className="shrink-0"
														/>
														{user.disabled ? "Enable" : "Disable"}
													</Button>
													<Button
														size="sm"
														variant="danger"
														disabled={own || busy}
														title={
															own
																? "You cannot delete your own account"
																: undefined
														}
														onClick={() => remove(user)}
													>
														<Icon
															path={mdiTrashCanOutline}
															size="0.75rem"
															className="shrink-0"
														/>
														Delete
													</Button>
												</div>
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
						{users.length === 0 && !loading && (
							<p className="py-6 text-center text-sm text-muted">
								{query.trim() || role || status !== "all"
									? "No users match those filters."
									: "No users yet."}
							</p>
						)}
					</div>

					{nextCursor && (
						<Button
							size="sm"
							variant="secondary"
							className="mt-3"
							disabled={loading || bulkBusy}
							onClick={() => void loadMore()}
						>
							Load more
						</Button>
					)}
				</PanelBody>
			</Panel>

			<ConfirmDialog
				open={pendingDelete !== null}
				title={pendingDelete?.title ?? "Delete users?"}
				description={pendingDelete?.description ?? ""}
				expected={pendingDelete?.expected ?? ""}
				confirmLabel="Delete"
				onClose={() => setPendingDelete(null)}
				onConfirm={() => void confirmDelete()}
			/>

			{detailId && (
				<UserDrawer
					userId={detailId}
					onClose={() => setDetailId(null)}
					onRestored={(restored) => {
						setUsers((rows) =>
							rows.map((row) =>
								row.id === restored.id ? restored : row,
							),
						);
					}}
				/>
			)}
		</div>
	);
}
