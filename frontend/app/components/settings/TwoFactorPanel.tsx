"use client";

import { useState } from "react";
import { Button, Field, Input, Message } from "@/app/components/ui";
import {
	confirmTwoFactor,
	disableTwoFactor,
	startTwoFactor,
	type TwoFactorStart,
} from "@/app/lib/twoFactor";

/**
 * Two-factor for the account. Enrollment is a typed base32 secret (every
 * authenticator app accepts one; this app has no QR dependency), the
 * otpauth link as a fallback, and the ten recovery codes are shown once
 * after the first code. Disabling asks for the password plus a code.
 */
export function TwoFactorPanel({
	enabled,
	onEnabledChange,
}: {
	enabled: boolean | null;
	onEnabledChange: (enabled: boolean) => void;
}) {
	const [start, setStart] = useState<TwoFactorStart | null>(null);
	const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
	const [confirmCode, setConfirmCode] = useState("");
	const [password, setPassword] = useState("");
	const [disableCode, setDisableCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [copied, setCopied] = useState(false);
	const [note, setNote] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const begin = async () => {
		setBusy(true);
		setError(null);
		setNote(null);
		try {
			setStart(await startTwoFactor());
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not start.");
		} finally {
			setBusy(false);
		}
	};

	const confirm = async (event: React.FormEvent) => {
		event.preventDefault();
		if (busy || !start) return;
		setBusy(true);
		setError(null);
		try {
			const result = await confirmTwoFactor(confirmCode.trim());
			setRecoveryCodes(result.recoveryCodes);
			setStart(null);
			setConfirmCode("");
			setNote("Two-factor is on. Save the recovery codes now.");
			onEnabledChange(true);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not confirm.");
		} finally {
			setBusy(false);
		}
	};

	const disable = async (event: React.FormEvent) => {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError(null);
		setNote(null);
		try {
			await disableTwoFactor(password, disableCode.trim());
			setPassword("");
			setDisableCode("");
			setRecoveryCodes(null);
			setNote("Two-factor is off.");
			onEnabledChange(false);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not disable.");
		} finally {
			setBusy(false);
		}
	};

	const copyCodes = async () => {
		if (!recoveryCodes) return;
		try {
			await navigator.clipboard.writeText(recoveryCodes.join("\n"));
			setCopied(true);
		} catch {
			setCopied(false);
			setError("Copy failed: select the codes and copy them by hand.");
		}
	};

	return (
		<div className="space-y-2 border-t border-seam pt-4">
			<p className="text-sm font-medium text-ink">Two-factor authentication</p>

			{enabled === null && (
				<p className="text-xs text-muted">Checking the setting…</p>
			)}

			{enabled === true && (
				<>
					<p className="text-xs text-muted">
						On. A password alone no longer signs in to this admin account.
					</p>
					<form onSubmit={(event) => void disable(event)} className="space-y-2">
						<div className="grid gap-3 sm:grid-cols-2">
							<Field label="Password" htmlFor="two-factor-password">
								<Input
									id="two-factor-password"
									type="password"
									value={password}
									autoComplete="current-password"
									onChange={(e) => setPassword(e.target.value)}
									disabled={busy}
								/>
							</Field>
							<Field
								label="Authentication code"
								htmlFor="two-factor-disable-code"
								hint="A 6-digit code, or one recovery code."
							>
								<Input
									id="two-factor-disable-code"
									value={disableCode}
									autoComplete="one-time-code"
									onChange={(e) => setDisableCode(e.target.value)}
									disabled={busy}
								/>
							</Field>
						</div>
						<Button
							type="submit"
							size="sm"
							variant="danger"
							disabled={busy || !password || !disableCode.trim()}
						>
							{busy ? "Turning off…" : "Turn off two-factor"}
						</Button>
					</form>
				</>
			)}

			{enabled === false && start === null && recoveryCodes === null && (
				<>
					<p className="text-xs text-muted">
						Off. One password currently protects this account; add a
						30-second code from an authenticator app. Admins can be
						required to enroll, and this is where they do it.
					</p>
					<Button size="sm" onClick={() => void begin()} disabled={busy}>
						{busy ? "Starting…" : "Set up two-factor"}
					</Button>
				</>
			)}

			{start && (
				<form onSubmit={(event) => void confirm(event)} className="space-y-2">
					<p className="text-xs text-muted">
						Add this secret to your authenticator app, then enter the
						first 6-digit code. The secret is shown once.
					</p>
					<div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-tight)] border border-seam bg-inset px-3 py-2">
						<code className="font-mono text-sm tracking-[0.15em] text-ink">
							{start.secret}
						</code>
						<Button
							size="sm"
							type="button"
							variant="secondary"
							onClick={() => {
								void navigator.clipboard
									.writeText(start.secret)
									.then(() => setCopied(true))
									.catch(() => setCopied(false));
							}}
						>
							{copied ? "Copied" : "Copy"}
						</Button>
					</div>
					<p className="break-all text-[11px] text-dim">
						Or open{" "}
						<a
							href={start.otpauthUrl}
							className="text-accent underline-offset-2 hover:underline"
						>
							the otpauth link
						</a>{" "}
						in an authenticator app.
					</p>
					<Field
						label="First code"
						htmlFor="two-factor-confirm-code"
						hint="Six digits, from the app that now holds the secret."
					>
						<Input
							id="two-factor-confirm-code"
							value={confirmCode}
							inputMode="numeric"
							autoComplete="one-time-code"
							placeholder="123456"
							onChange={(e) => setConfirmCode(e.target.value)}
							disabled={busy}
						/>
					</Field>
					<Button
						type="submit"
						size="sm"
						disabled={busy || confirmCode.trim().length < 6}
					>
						{busy ? "Confirming…" : "Confirm two-factor"}
					</Button>
				</form>
			)}

			{recoveryCodes && (
				<div className="space-y-2">
					<p className="text-xs font-medium text-ink">
						Recovery codes, shown once
					</p>
					<p className="text-xs text-muted">
						Each works once in place of a code. Keep them somewhere
						offline; anyone with one can finish a sign-in.
					</p>
					<pre className="rounded-[var(--radius-tight)] border border-seam bg-inset p-3 font-mono text-xs leading-relaxed text-ink">
						{recoveryCodes.join("\n")}
					</pre>
					<Button size="sm" variant="secondary" onClick={() => void copyCodes()}>
						{copied ? "Copied" : "Copy codes"}
					</Button>
				</div>
			)}

			{note && <Message kind="ok">{note}</Message>}
			{error && <Message kind="err">{error}</Message>}
		</div>
	);
}

export default TwoFactorPanel;
