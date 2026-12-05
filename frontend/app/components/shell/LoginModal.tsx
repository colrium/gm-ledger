"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/app/components/ui/Modal";
import { Button } from "@/app/components/ui/Button";
import { Field, Input } from "@/app/components/ui/Input";
import {
	clearStoredSession,
	getStoredSession,
	login,
	recover,
	register,
	type AuthSession,
} from "@/app/lib/auth";

export interface LoginModalProps {
	open: boolean;
	onClose: () => void;
	/** Receives the fresh session on success (null on sign-out). */
	onSession: (session: AuthSession | null) => void;
}

type Mode = "login" | "register" | "recover";

/**
 * Account access against the backend: sign in or create an account with a
 * username and password (`POST /api/auth/login` / `register`). Storing the
 * session is handled in `lib/auth`, so the header chip and API clients share
 * one source of truth.
 */
export function LoginModal({ open, onClose, onSession }: LoginModalProps) {
	const [mode, setMode] = useState<Mode>("login");
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [email, setEmail] = useState("");
	const [code, setCode] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [session, setSession] = useState<AuthSession | null>(null);

	useEffect(() => {
		if (!open) return;
		setError(null);
		setPassword("");
		setCode("");
		const stored = getStoredSession();
		setSession(stored);
		setUsername(stored?.user.username ?? "");
		setMode("login");
	}, [open]);

	const submit = async () => {
		const user = username.trim();
		if (!user) {
			setError("Enter your username.");
			return;
		}
		if (mode === "recover") {
			if (!code.trim()) {
				setError("Enter the recovery code.");
				return;
			}
			if (password.length < 8) {
				setError("Passwords need at least 8 characters.");
				return;
			}
		} else {
			if (!password) {
				setError("Enter your password.");
				return;
			}
			if (mode === "register" && password.length < 8) {
				setError("Passwords need at least 8 characters.");
				return;
			}
		}
		setSubmitting(true);
		setError(null);
		try {
			const next =
				mode === "recover"
					? await recover({
							username: user,
							code: code.trim().toUpperCase(),
							newPassword: password,
						})
					: mode === "login"
						? await login(user, password)
						: await register({
								username: user,
								password,
								...(email.trim() ? { email: email.trim() } : {}),
							});
			setSession(next);
			onSession(next);
			onClose();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Sign-in failed.");
		} finally {
			setSubmitting(false);
		}
	};

	const signOut = () => {
		clearStoredSession();
		setSession(null);
		setPassword("");
		onSession(null);
		onClose();
	};

	return (
		<Modal
			open={open}
			title="Account"
			onClose={onClose}
			footer={
				<div className="flex w-full items-center justify-between">
					{session ? (
						<Button variant="ghost" size="sm" onClick={signOut}>
							Sign out
						</Button>
					) : (
						<span />
					)}
					<Button
						variant="primary"
						size="sm"
						onClick={() => void submit()}
						disabled={
							submitting ||
							!username.trim() ||
							!password ||
							(mode === "recover" && !code.trim())
						}
					>
						{submitting
							? mode === "login"
								? "Signing in…"
								: mode === "recover"
									? "Resetting…"
									: "Creating…"
							: mode === "login"
								? "Sign in"
								: mode === "recover"
									? "Reset and sign in"
									: "Create account"}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<p className="text-xs leading-relaxed">
					Signed-in users get live Stockfish evaluations, game import from
					chess.com/Lichess, and progress tracking.
				</p>

				{mode !== "recover" && (
					<div
						role="group"
						aria-label="Account action"
						className="flex overflow-hidden rounded-[3px] border border-seam"
					>
					{(
						[
							// Tabs describe the account; the footer button performs the action.
							{ id: "login", label: "Existing account" },
							{ id: "register", label: "New account" },
						] as const
					).map((option, i) => {
						const active = mode === option.id;
						return (
							<button
								key={option.id}
								type="button"
								aria-pressed={active}
								onClick={() => {
									setMode(option.id);
									setError(null);
								}}
								className={`h-8 flex-1 text-xs font-medium transition-colors ${
									i > 0 ? "border-l border-seam" : ""
								} ${active ? "bg-accent text-accent-ink" : "bg-raised text-muted hover:text-ink"}`}
							>
								{option.label}
							</button>
						);
					})}
					</div>
				)}

				<Field label="Username" htmlFor="login-username">
					<Input
						id="login-username"
						value={username}
						autoComplete="username"
						placeholder="your-username"
						onChange={(e) => setUsername(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter" && !submitting) void submit();
						}}
						disabled={submitting}
					/>
				</Field>

				<Field
					label={mode === "recover" ? "New password" : "Password"}
					htmlFor="login-password"
					hint={
						mode === "login" ? undefined : "At least 8 characters."
					}
				>
					<Input
						id="login-password"
						type="password"
						value={password}
						autoComplete={
							mode === "login" ? "current-password" : "new-password"
						}
						placeholder="••••••••"
						onChange={(e) => setPassword(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter" && !submitting) void submit();
						}}
						disabled={submitting}
					/>
				</Field>

				{mode === "recover" && (
					<Field
						label="Recovery code"
						htmlFor="login-code"
						hint="From Settings, Account recovery: 10 letters and digits."
					>
						<Input
							id="login-code"
							value={code}
							autoComplete="one-time-code"
							placeholder="K7M2QP4XZR"
							maxLength={10}
							onChange={(e) => setCode(e.target.value.toUpperCase())}
							disabled={submitting}
						/>
					</Field>
				)}

				{mode === "login" && (
					<button
						type="button"
						onClick={() => {
							setMode("recover");
							setError(null);
							setPassword("");
						}}
						className="self-start text-xs text-muted underline-offset-2 hover:text-ink hover:underline"
					>
						Forgot password?
					</button>
				)}

				{mode === "recover" && (
					<button
						type="button"
						onClick={() => {
							setMode("login");
							setError(null);
							setPassword("");
						}}
						className="self-start text-xs text-muted underline-offset-2 hover:text-ink hover:underline"
					>
						Back to sign in
					</button>
				)}

				{mode === "register" && (
					<Field
						label="Email (optional)"
						htmlFor="login-email"
					>
						<Input
							id="login-email"
							type="email"
							value={email}
							autoComplete="email"
							placeholder="you@example.com"
							onChange={(e) => setEmail(e.target.value)}
							disabled={submitting}
						/>
					</Field>
				)}

				{error && (
					<p role="alert" className="text-xs text-danger">
						{error}
					</p>
				)}
			</div>
		</Modal>
	);
}

export default LoginModal;
