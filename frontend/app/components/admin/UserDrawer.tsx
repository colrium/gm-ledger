"use client";

import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiClose, mdiRestore } from "@mdi/js";
import { useCallback, useEffect, useState } from "react";
import {
	Badge,
	Button,
	Spinner,
} from "@/app/components/ui";
import {
	getUser,
	restoreUser,
	type AdminUser,
	type AdminUserDetail,
} from "@/app/lib/admin";

const timestamp = new Intl.DateTimeFormat("en-GB", {
	dateStyle: "medium",
	timeStyle: "short",
});

function format(value: string | null): string {
	return value ? timestamp.format(new Date(value)) : "Never";
}

/**
 * The details behind one row: profile, last login, counts and the latest
 * audit rows, fetched when the drawer opens. An archived row can be
 * restored from here until the nightly purge hard-deletes it.
 */
export function UserDrawer({
	userId,
	onClose,
	onRestored,
}: {
	userId: string;
	onClose: () => void;
	onRestored: (user: AdminUser) => void;
}) {
	const [detail, setDetail] = useState<AdminUserDetail | null>(null);
	const [loading, setLoading] = useState(true);
	const [restoring, setRestoring] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		setError(null);
		getUser(userId)
			.then((row) => {
				if (!cancelled) setDetail(row);
			})
			.catch((err: Error) => {
				if (!cancelled) setError(err.message);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [userId]);

	const restore = useCallback(async () => {
		setRestoring(true);
		setError(null);
		try {
			const restored = await restoreUser(userId);
			onRestored(restored);
			onClose();
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setRestoring(false);
		}
	}, [onClose, onRestored, userId]);

	const status = detail?.deletedAt
		? "Archived"
		: detail?.disabled
			? "Disabled"
			: "Active";

	return (
		<div
			className="fixed inset-0 z-50 flex justify-end"
			style={{
				background: "rgb(0 0 0 / 0.6)",
			}}
			onClick={onClose}
			role="presentation"
		>
			<aside
				role="dialog"
				aria-modal="true"
				aria-label="User details"
				className="plate flex h-full w-full max-w-md flex-col border-l border-seam-strong bg-panel shadow-[var(--float)]"
				onClick={(event) => event.stopPropagation()}
			>
				<div className="flex items-center justify-between border-b border-seam px-4 py-3">
					<h2 className="text-sm font-semibold text-ink">
						{detail?.username ?? "User details"}
					</h2>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close details"
						className="-mr-1 rounded-[var(--radius-tight)] p-1 text-dim transition-colors hover:bg-raised hover:text-ink"
					>
						<Icon path={mdiClose} size="1.125rem" className="shrink-0" />
					</button>
				</div>

				<div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm">
					{loading && (
						<p className="flex items-center gap-2 text-muted">
							<Spinner /> Loading the user…
						</p>
					)}
					{error && (
						<p className="text-sm text-danger" role="alert">
							{error}
						</p>
					)}

					{detail && (
						<>
							<div className="flex flex-wrap items-center gap-2">
								<Badge tone={detail.role === "ADMIN" ? "accent" : "neutral"}>
									{detail.role}
								</Badge>
								<Badge
									tone={
										status === "Active"
											? "best"
											: status === "Disabled"
												? "blunder"
												: "neutral"
									}
								>
									{status}
								</Badge>
							</div>

							<dl className="grid grid-cols-2 gap-3">
								<div>
									<dt className="text-[11px] uppercase tracking-[0.06em] text-dim">
										Email
									</dt>
									<dd className="mt-0.5 break-all text-ink">
										{detail.email ?? "Not set"}
									</dd>
								</div>
								<div>
									<dt className="text-[11px] uppercase tracking-[0.06em] text-dim">
										Name
									</dt>
									<dd className="mt-0.5 text-ink">
										{detail.name ?? "Not set"}
									</dd>
								</div>
								<div>
									<dt className="text-[11px] uppercase tracking-[0.06em] text-dim">
										Joined
									</dt>
									<dd className="mt-0.5 text-ink">
										{format(detail.createdAt)}
									</dd>
								</div>
								<div>
									<dt className="text-[11px] uppercase tracking-[0.06em] text-dim">
										Last login
									</dt>
									<dd className="mt-0.5 text-ink">
										{format(detail.lastLoginAt)}
									</dd>
								</div>
							</dl>

							{detail.disabledReason && (
								<p className="text-xs text-muted">
									Disabled: {detail.disabledReason}
									{detail.disabledAt
										? ` (${format(detail.disabledAt)})`
										: ""}
								</p>
							)}

							<section className="border-t border-seam pt-3">
								<h3 className="text-xs font-medium uppercase tracking-[0.06em] text-dim">
									Data
								</h3>
								<p className="mt-1 text-ink">
									{detail.games} games · {detail.analyses.total ?? 0}{" "}
									analyses · {detail.goals.active} active goals ·{" "}
									{detail.goals.completed} completed
								</p>
								{detail.accounts.length === 0 ? (
									<p className="mt-1 text-xs text-muted">
										No linked platform accounts.
									</p>
								) : (
									<ul className="mt-1 space-y-0.5 text-xs text-muted">
										{detail.accounts.map((account) => (
											<li key={account.id}>
												{account.platform} ·{" "}
												<span className="font-mono">{account.username}</span> ·{" "}
												{account.gameCount} games
											</li>
										))}
									</ul>
								)}
							</section>

							<section className="border-t border-seam pt-3">
								<h3 className="text-xs font-medium uppercase tracking-[0.06em] text-dim">
									Audit trail
								</h3>
								{detail.audit.length === 0 ? (
									<p className="mt-1 text-xs text-muted">
										No admin actions on this user.
									</p>
								) : (
									<ul className="mt-1 space-y-1.5">
										{detail.audit.map((entry) => (
											<li key={entry.id} className="text-xs text-muted">
												<span className="font-medium text-ink">
													{entry.action}
												</span>{" "}
												by {entry.actorUsername ?? entry.actorId} ·{" "}
												{format(entry.createdAt)}
											</li>
										))}
									</ul>
								)}
							</section>
						</>
					)}
				</div>

				{detail?.deletedAt && (
					<div className="border-t border-seam px-4 py-3">
						<Button
							variant="secondary"
							size="sm"
							disabled={restoring}
							onClick={() => void restore()}
						>
							<Icon path={mdiRestore} size="0.75rem" className="shrink-0" />
							{restoring ? "Restoring…" : "Restore user"}
						</Button>
						<p className="mt-1.5 text-[11px] text-dim">
							Undo the archive before the nightly purge deletes the row.
						</p>
					</div>
				)}
			</aside>
		</div>
	);
}

export default UserDrawer;
