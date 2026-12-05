"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
	Button,
	Field,
	Input,
	Message,
	Panel,
	PanelBody,
	PanelHeader,
} from "@/app/components/ui";
import { useSession } from "@/app/hooks/useSession";
import { recover } from "@/app/lib/auth";

/**
 * Recover a forgotten password without email: a recovery code issued from
 * Settings, the new password, and the username it belongs to. A successful
 * recovery is a fresh sign-in, so it lands on the dashboard.
 */
export default function ForgotPasswordPage() {
	const router = useRouter();
	const session = useSession();
	const [username, setUsername] = useState("");
	const [code, setCode] = useState("");
	const [password, setPassword] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// Already signed in: the app is where this visitor belongs.
	useEffect(() => {
		if (session) router.replace("/");
	}, [session, router]);

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (submitting) return;
		if (!username.trim()) {
			setError("Enter your username.");
			return;
		}
		if (password.length < 8) {
			setError("Passwords need at least 8 characters.");
			return;
		}
		if (!code.trim()) {
			setError("Enter the recovery code.");
			return;
		}
		setSubmitting(true);
		setError(null);
		try {
			await recover({
				username: username.trim(),
				code: code.trim().toUpperCase(),
				newPassword: password,
			});
			router.replace("/");
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Could not recover the account.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<Panel>
			<PanelHeader>Recover your account</PanelHeader>
			<PanelBody className="flex flex-col gap-4">
				<p className="text-xs leading-relaxed text-muted">
					A recovery code from Settings, Account recovery, gets you a
					new password. It is 10 letters and digits, works once, and
					expires after 30 minutes.
				</p>

				<form onSubmit={(event) => void submit(event)} className="space-y-3">
					<Field label="Username" htmlFor="recover-username">
						<Input
							id="recover-username"
							value={username}
							autoComplete="username"
							placeholder="your-username"
							onChange={(e) => setUsername(e.target.value)}
							disabled={submitting}
						/>
					</Field>

					<Field
						label="New password"
						htmlFor="recover-password"
						hint="At least 8 characters."
					>
						<Input
							id="recover-password"
							type="password"
							value={password}
							autoComplete="new-password"
							placeholder="••••••••"
							onChange={(e) => setPassword(e.target.value)}
							disabled={submitting}
						/>
					</Field>

					<Field
						label="Recovery code"
						htmlFor="recover-code"
						hint="10 letters and digits, from Settings."
					>
						<Input
							id="recover-code"
							value={code}
							autoComplete="one-time-code"
							placeholder="K7M2QP4XZR"
							maxLength={10}
							onChange={(e) => setCode(e.target.value.toUpperCase())}
							disabled={submitting}
						/>
					</Field>

					{error && <Message kind="err">{error}</Message>}

					<Button
						type="submit"
						variant="primary"
						disabled={
							submitting || !username.trim() || !password || !code.trim()
						}
					>
						{submitting ? "Resetting…" : "Reset and sign in"}
					</Button>
				</form>

				<div className="border-t border-seam pt-3 text-xs">
					<Link
						href="/login"
						className="text-muted underline-offset-2 hover:text-ink hover:underline"
					>
						Back to sign in
					</Link>
				</div>
			</PanelBody>
		</Panel>
	);
}
