"use client";

import Icon from "@mdi/react";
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
	listUsers,
	updateUser,
	type AdminUser,
} from "@/app/lib/admin";
import {
	Badge,
	Button,
	Input,
	PageTitle,
	Panel,
	PanelBody,
	PanelHeader,
} from "@/app/components/ui";

const joined = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

/**
 * User administration. The role comes from the stored session, so a player
 * sees the refusal immediately and the page never asks the API (which would
 * answer 403 anyway). After an action the row is replaced by the backend's
 * own response, so the table follows the server rather than guessing.
 */
export default function AdminPage() {
	const session = useSession();
	const isAdmin = session?.user.role === "ADMIN";
	const selfId = session?.user.id;
	const [query, setQuery] = useState("");
	const [users, setUsers] = useState<AdminUser[]>([]);
	const [nextCursor, setNextCursor] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	// One debounced search: every query is a fresh first page, so the old
	// cursor never leaks into a different search.
	useEffect(() => {
		if (!isAdmin) return;
		let cancelled = false;
		const handle = window.setTimeout(() => {
			setLoading(true);
			setError(null);
			listUsers({ query: query.trim() })
				.then((page) => {
					if (cancelled) return;
					setUsers(page.data);
					setNextCursor(page.nextCursor);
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
	}, [isAdmin, query]);

	const loadMore = useCallback(async () => {
		if (!nextCursor) return;
		setLoading(true);
		setError(null);
		try {
			const page = await listUsers({
				query: query.trim(),
				cursor: nextCursor,
			});
			setUsers((rows) => [...rows, ...page.data]);
			setNextCursor(page.nextCursor);
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setLoading(false);
		}
	}, [nextCursor, query]);

	const apply = useCallback(
		async (
			id: string,
			input: { role?: "USER" | "ADMIN"; disabled?: boolean },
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

	const remove = useCallback(async (user: AdminUser) => {
		const name = user.username ?? user.email ?? user.id;
		if (
			!window.confirm(
				`Delete ${name} and every game, analysis and card they own?`,
			)
		) {
			return;
		}
		setBusyId(user.id);
		setError(null);
		try {
			await deleteUser(user.id);
			setUsers((rows) => rows.filter((row) => row.id !== user.id));
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setBusyId(null);
		}
	}, []);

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
		<div className="mx-auto flex w-full max-w-[980px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle title="Admin" description="Users, roles and access." />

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
						{loading && <span className="text-xs text-dim">Loading…</span>}
					</div>

					{error && (
						<p className="mt-3 text-sm text-danger" role="alert">
							{error}
						</p>
					)}

					<div className="mt-4 overflow-x-auto">
						<table className="w-full min-w-[760px] border-collapse text-left text-sm">
							<thead>
								<tr className="border-y border-seam text-[11px] uppercase tracking-[0.06em] text-dim">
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
									const busy = busyId === user.id;
									return (
										<tr
											key={user.id}
											data-testid={`admin-user-${user.id}`}
											className="border-b border-seam align-middle"
										>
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
												<Badge tone={user.disabled ? "blunder" : "best"}>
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
														variant="secondary"
														disabled={own || busy}
														title={
															own ? "You cannot change your own role" : undefined
														}
														onClick={() =>
															void apply(user.id, {
																role: user.role === "ADMIN" ? "USER" : "ADMIN",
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
														onClick={() => void remove(user)}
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
								{query.trim()
									? "No users match that search."
									: "No users yet."}
							</p>
						)}
					</div>

					{nextCursor && (
						<Button
							size="sm"
							variant="secondary"
							className="mt-3"
							disabled={loading}
							onClick={() => void loadMore()}
						>
							Load more
						</Button>
					)}
				</PanelBody>
			</Panel>
		</div>
	);
}
