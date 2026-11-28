"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/app/components/ui/Modal";
import { Button } from "@/app/components/ui/Button";
import { Field, Input } from "@/app/components/ui/Input";
import {
	clearStoredSession,
	getStoredSession,
	login,
	type AuthSession,
} from "@/app/lib/auth";

export interface LoginModalProps {
	open: boolean;
	onClose: () => void;
	/** Receives the fresh session on success (null on sign-out). */
	onSession: (session: AuthSession | null) => void;
}

/**
 * Email login against the backend (`POST /api/auth/login`). The backend
 * provisions the user on first login — no signup flow needed. Storing the
 * session is handled here so the header chip and API clients share one
 * source of truth.
 */
export function LoginModal({ open, onClose, onSession }: LoginModalProps) {
	const [email, setEmail] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (open) {
			setError(null);
			setEmail(getStoredSession()?.user.email ?? "");
		}
	}, [open]);

	const submit = async () => {
		const trimmed = email.trim();
		if (!trimmed || !trimmed.includes("@")) {
			setError("Enter a valid email address.");
			return;
		}
		setSubmitting(true);
		setError(null);
		try {
			const session = await login(trimmed);
			onSession(session);
			onClose();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Login failed.");
		} finally {
			setSubmitting(false);
		}
	};

	const signOut = () => {
		clearStoredSession();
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
					<Button variant="ghost" size="sm" onClick={signOut}>
						Sign out
					</Button>
					<Button
						variant="primary"
						size="sm"
						onClick={() => void submit()}
						disabled={submitting || !email.trim()}
					>
						{submitting ? "Signing in…" : "Sign in"}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<p className="text-xs leading-relaxed">
					Signed-in users get live Stockfish evaluations, game import from
					chess.com/Lichess, and progress tracking. The backend creates your
					account on first sign-in — just use your email.
				</p>
				<Field label="Email" htmlFor="login-email">
					<Input
						id="login-email"
						type="email"
						value={email}
						autoComplete="email"
						placeholder="you@example.com"
						onChange={(e) => setEmail(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter" && !submitting) void submit();
						}}
						disabled={submitting}
					/>
				</Field>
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
