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
import { getAuthConfig, register } from "@/app/lib/auth";

/**
 * Create an account: a username and a password, with an optional email. The
 * backend provisions the user and returns the session, so a successful form
 * lands on the dashboard already signed in.
 */
export default function SignupPage() {
	const router = useRouter();
	const session = useSession();
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [email, setEmail] = useState("");
	const [invite, setInvite] = useState("");
	const [inviteOnly, setInviteOnly] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// Already signed in: the app is where this visitor belongs.
	useEffect(() => {
		if (session) router.replace("/");
	}, [session, router]);

	// The server decides whether a code is needed; invite mode is policy,
	// not a fact the client can guess from a failed submit.
	useEffect(() => {
		let cancelled = false;
		getAuthConfig()
			.then((config) => {
				if (!cancelled) setInviteOnly(config.registrationMode === "invite");
			})
			.catch(() => {
				if (!cancelled) setInviteOnly(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (submitting) return;
		if (!username.trim()) {
			setError("Choose a username.");
			return;
		}
		if (inviteOnly && !invite.trim()) {
			setError("Enter your invite code.");
			return;
		}
		if (password.length < 8) {
			setError("Passwords need at least 8 characters.");
			return;
		}
		setSubmitting(true);
		setError(null);
		try {
			await register({
				username: username.trim(),
				password,
				...(email.trim() ? { email: email.trim() } : {}),
				...(inviteOnly ? { invite: invite.trim() } : {}),
			});
			router.replace("/");
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Could not create the account.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<Panel>
			<PanelHeader>Create an account</PanelHeader>
			<PanelBody className="flex flex-col gap-4">
				<p className="text-xs leading-relaxed text-muted">
					The username is the sign-in handle and cannot be changed
					later. The email is optional and is not a recovery address.
				</p>

				<form onSubmit={(event) => void submit(event)} className="space-y-3">
					<Field label="Username" htmlFor="signup-username">
						<Input
							id="signup-username"
							value={username}
							autoComplete="username"
							placeholder="your-username"
							onChange={(e) => setUsername(e.target.value)}
							disabled={submitting}
						/>
					</Field>

					<Field
						label="Password"
						htmlFor="signup-password"
						hint="At least 8 characters."
					>
						<Input
							id="signup-password"
							type="password"
							value={password}
							autoComplete="new-password"
							placeholder="••••••••"
							onChange={(e) => setPassword(e.target.value)}
							disabled={submitting}
						/>
					</Field>

					{inviteOnly && (
						<Field
							label="Invite code"
							htmlFor="signup-invite"
							hint="Ask an admin for a code; each one creates one account."
						>
							<Input
								id="signup-invite"
								value={invite}
								maxLength={64}
								autoComplete="off"
								placeholder="ABC234DEF567"
								onChange={(e) => setInvite(e.target.value)}
								disabled={submitting}
								className="font-mono uppercase"
							/>
						</Field>
					)}

					<Field label="Email (optional)" htmlFor="signup-email">
						<Input
							id="signup-email"
							type="email"
							value={email}
							autoComplete="email"
							placeholder="you@example.com"
							onChange={(e) => setEmail(e.target.value)}
							disabled={submitting}
						/>
					</Field>

					{error && <Message kind="err">{error}</Message>}

					<Button
						type="submit"
						variant="primary"
						disabled={submitting || !username.trim() || !password}
					>
						{submitting ? "Creating…" : "Create account"}
					</Button>
				</form>

				<div className="border-t border-seam pt-3 text-xs">
					<Link
						href="/login"
						className="font-medium text-accent underline-offset-2 hover:underline"
					>
						Already have an account? Sign in
					</Link>
				</div>
			</PanelBody>
		</Panel>
	);
}
