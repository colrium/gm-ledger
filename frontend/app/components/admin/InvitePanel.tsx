"use client";

import { useCallback, useEffect, useState } from "react";
import {
	Button,
	Input,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
} from "@/app/components/ui";
import {
	createInvite,
	listInvites,
	revokeInvite,
	type AdminInvite,
} from "@/app/lib/invites";

const created = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

/**
 * Registration invites. There is no mailer, so an admin creates a code,
 * copies it, and hands it to one new player; the code works once and a
 * used code cannot be revoked (it is the account's origin).
 */
export function InvitePanel() {
	const [invites, setInvites] = useState<AdminInvite[]>([]);
	const [note, setNote] = useState("");
	const [busy, setBusy] = useState(false);
	const [loading, setLoading] = useState(true);
	const [copiedId, setCopiedId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const page = await listInvites();
			setInvites(page.data);
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	const create = async (event: React.FormEvent) => {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			const invite = await createInvite(note);
			setInvites((rows) => [invite, ...rows]);
			setNote("");
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setBusy(false);
		}
	};

	const revoke = async (invite: AdminInvite) => {
		setBusy(true);
		setError(null);
		try {
			await revokeInvite(invite.id);
			setInvites((rows) => rows.filter((row) => row.id !== invite.id));
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setBusy(false);
		}
	};

	const copy = async (invite: AdminInvite) => {
		try {
			await navigator.clipboard.writeText(invite.code);
			setCopiedId(invite.id);
		} catch {
			setCopiedId(null);
			setError("Copy failed: select the code and copy it by hand.");
		}
	};

	return (
		<Panel>
			<PanelHeader>Registration invites</PanelHeader>
			<PanelBody className="space-y-3">
				<p className="text-xs text-muted">
					One code creates one account. It is shown once, works once,
					and the signup form asks for it only when the server runs in
					invite mode.
				</p>

				<form
					onSubmit={(event) => void create(event)}
					className="flex flex-wrap items-center gap-2"
				>
					<label htmlFor="invite-note" className="sr-only">
						Invite note
					</label>
					<Input
						id="invite-note"
						value={note}
						maxLength={200}
						placeholder="Note (optional), e.g. for Alex"
						className="max-w-sm"
						onChange={(event) => setNote(event.target.value)}
						disabled={busy}
					/>
					<Button type="submit" size="sm" disabled={busy}>
						{busy ? "Creating…" : "Create invite"}
					</Button>
				</form>

				{error && <Message kind="err">{error}</Message>}

				{loading && <p className="text-xs text-dim">Loading invites…</p>}
				{!loading && invites.length === 0 && (
					<p className="text-xs text-muted">No invites yet.</p>
				)}
				{invites.length > 0 && (
					<ul className="divide-y divide-seam">
						{invites.map((invite) => (
							<li
								key={invite.id}
								className="flex flex-wrap items-center gap-3 py-2"
							>
								<code className="font-mono text-sm tracking-[0.15em] text-ink">
									{invite.code}
								</code>
								<span className="min-w-0 flex-1 text-xs text-muted">
									{invite.note ?? "No note"}
									<span className="text-dim">
										{" "}
										· created {created.format(new Date(invite.createdAt))}
									</span>
								</span>
								{invite.usedAt ? (
									<span className="text-xs text-dim">
										Used by {invite.usedBy ?? "an account"}
									</span>
								) : (
									<>
										<Button
											size="sm"
											variant="secondary"
											onClick={() => void copy(invite)}
										>
											{copiedId === invite.id ? "Copied" : "Copy"}
										</Button>
										<Button
											size="sm"
											variant="danger"
											disabled={busy}
											onClick={() => void revoke(invite)}
										>
											Revoke
										</Button>
									</>
								)}
							</li>
						))}
					</ul>
				)}
			</PanelBody>
		</Panel>
	);
}

export default InvitePanel;
