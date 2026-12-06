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
import {
	completeMfaLogin,
	isMfaChallenge,
	login,
} from "@/app/lib/auth";

/**
 * Sign in with the username and password the backend issued. The gate sends
 * visitors here with `?next=`, and only same-origin paths are followed, so
 * the page cannot be used as an open redirect.
 */
export default function LoginPage() {
	const router = useRouter();
	const session = useSession();
	const [next, setNext] = useState("/");
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [challengeToken, setChallengeToken] = useState<string | null>(null);
	const [code, setCode] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const target = new URLSearchParams(window.location.search).get("next");
		if (target?.startsWith("/") && !target.startsWith("//")) {
			setNext(target);
		}
	}, []);

	// Already signed in: the app is where this visitor belongs.
	useEffect(() => {
		if (session) router.replace(next);
	}, [session, next, router]);

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (submitting) return;
		if (challengeToken) {
			if (!code.trim()) {
				setError("Enter the code from your authenticator app.");
				return;
			}
			setSubmitting(true);
			setError(null);
			try {
				await completeMfaLogin(challengeToken, code.trim());
				router.replace(next);
			} catch (err) {
				setError(err instanceof Error ? err.message : "Sign-in failed.");
			} finally {
				setSubmitting(false);
			}
			return;
		}
		if (!username.trim()) {
			setError("Enter your username.");
			return;
		}
		if (!password) {
			setError("Enter your password.");
			return;
		}
		setSubmitting(true);
		setError(null);
		try {
			const result = await login(username.trim(), password);
			if (isMfaChallenge(result)) {
				// The password was right; ask for the second step and keep
				// the password out of state.
				setChallengeToken(result.challengeToken);
				setPassword("");
				setCode("");
				return;
			}
			router.replace(next);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Sign-in failed.");
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<Panel>
			<PanelHeader>Sign in</PanelHeader>
			<PanelBody className="flex flex-col gap-4">
				<p className="text-xs leading-relaxed text-muted">
					Signed-in players get live Stockfish evaluations, game
					import from chess.com and Lichess, and progress tracking.
				</p>

				<form onSubmit={(event) => void submit(event)} className="space-y-3">
					<Field label="Username" htmlFor="login-username">
						<Input
							id="login-username"
							value={username}
							autoComplete="username"
							placeholder="your-username"
							onChange={(e) => setUsername(e.target.value)}
							disabled={submitting}
						/>
					</Field>

					{!challengeToken && (
						<Field label="Password" htmlFor="login-password">
							<Input
								id="login-password"
								type="password"
								value={password}
								autoComplete="current-password"
								placeholder="••••••••"
								onChange={(e) => setPassword(e.target.value)}
								disabled={submitting}
							/>
						</Field>
					)}

					{challengeToken && (
						<>
							<p className="text-xs">
								Two-factor is on for this account. Enter the 6-digit
								code from your authenticator app, or one recovery code.
							</p>
							<Field label="Authentication code" htmlFor="login-code">
								<Input
									id="login-code"
									value={code}
									autoComplete="one-time-code"
									inputMode="numeric"
									placeholder="123456"
									onChange={(e) => setCode(e.target.value)}
									disabled={submitting}
								/>
							</Field>
						</>
					)}

					{error && <Message kind="err">{error}</Message>}

					<Button
						type="submit"
						variant="primary"
						disabled={
							submitting ||
							(challengeToken ? !code.trim() : !username.trim() || !password)
						}
					>
						{submitting
							? challengeToken
								? "Verifying…"
								: "Signing in…"
							: challengeToken
								? "Verify code"
								: "Sign in"}
					</Button>

					{challengeToken && (
						<button
							type="button"
							onClick={() => {
								setChallengeToken(null);
								setCode("");
								setError(null);
							}}
							className="self-start text-xs text-muted underline-offset-2 hover:text-ink hover:underline"
						>
							Use a different account
						</button>
					)}
				</form>

				<div className="flex flex-wrap items-center justify-between gap-2 border-t border-seam pt-3 text-xs">
					<Link
						href="/forgot-password"
						className="text-muted underline-offset-2 hover:text-ink hover:underline"
					>
						Forgot password?
					</Link>
					<Link
						href="/signup"
						className="font-medium text-accent underline-offset-2 hover:underline"
					>
						Create an account
					</Link>
				</div>
			</PanelBody>
		</Panel>
	);
}
