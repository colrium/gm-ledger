"use client";

import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import { mdiLogout } from "@mdi/js";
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
import { TwoFactorPanel } from "@/app/components/settings/TwoFactorPanel";
import {
	changePassword,
	clearStoredSession,
	getMe,
	issueRecoveryCode,
	updateProfile,
	type AuthUser,
	type RecoveryCode,
} from "@/app/lib/auth";

/**
 * The account itself: display name and email, the password, and a recovery
 * code for the day the password is gone. The username is the login handle and
 * the recovery lookup, so it is shown but not editable here.
 */
export function AccountPanel() {
	const router = useRouter();
	const session = useSession();

	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [savingProfile, setSavingProfile] = useState(false);
	const [profileNote, setProfileNote] = useState<string | null>(null);
	const [profileError, setProfileError] = useState<string | null>(null);

	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [changing, setChanging] = useState(false);
	const [passwordNote, setPasswordNote] = useState<string | null>(null);
	const [passwordError, setPasswordError] = useState<string | null>(null);

	const [recovery, setRecovery] = useState<RecoveryCode | null>(null);
	const [issuing, setIssuing] = useState(false);
	const [copied, setCopied] = useState(false);
	const [recoveryError, setRecoveryError] = useState<string | null>(null);
	const [accountState, setAccountState] = useState<string | null>(null);
	const [me, setMe] = useState<AuthUser | null>(null);

	// The server decides whether this account is still usable: a disabled
	// or archived one answers 403 with the reason, which is shown here.
	useEffect(() => {
		if (!session) {
			setAccountState(null);
			setMe(null);
			return;
		}
		let cancelled = false;
		getMe()
			.then((user) => {
				if (cancelled) return;
				setAccountState(null);
				setMe(user);
			})
			.catch((err: Error) => {
				if (!cancelled) setAccountState(err.message);
			});
		return () => {
			cancelled = true;
		};
	}, [session]);

	// Seed the form from the account, and re-seed it once a profile write
	// lands so the fields show what the server stored.
	useEffect(() => {
		if (!session) return;
		setName(session.user.name ?? "");
		setEmail(session.user.email ?? "");
	}, [session]);

	const saveProfile = async (event: React.FormEvent) => {
		event.preventDefault();
		if (savingProfile) return;
		setSavingProfile(true);
		setProfileError(null);
		setProfileNote(null);
		try {
			const trimmedEmail = email.trim();
			const user = await updateProfile({
				name: name.trim(),
				// An empty email is left as it is: the field is optional, and
				// the backend refuses a blank address rather than clearing it.
				...(trimmedEmail ? { email: trimmedEmail } : {}),
			});
			setName(user.name ?? "");
			setEmail(user.email ?? "");
			setProfileNote("Profile saved.");
		} catch (err) {
			setProfileError(
				err instanceof Error ? err.message : "Could not save the profile.",
			);
		} finally {
			setSavingProfile(false);
		}
	};

	const savePassword = async (event: React.FormEvent) => {
		event.preventDefault();
		if (changing) return;
		if (!currentPassword) {
			setPasswordError("Enter your current password.");
			return;
		}
		if (newPassword.length < 8) {
			setPasswordError("The new password needs at least 8 characters.");
			return;
		}
		setChanging(true);
		setPasswordError(null);
		setPasswordNote(null);
					try {
			await changePassword(currentPassword, newPassword);
			setCurrentPassword("");
			setNewPassword("");
			setPasswordNote(
				"Password changed. Other devices were signed out; this one stays in.",
			);
		} catch (err) {
			setPasswordError(
				err instanceof Error ? err.message : "Could not change the password.",
			);
		} finally {
			setChanging(false);
		}
	};

	const requestCode = async () => {
		if (issuing) return;
		setIssuing(true);
		setRecoveryError(null);
		setCopied(false);
		try {
			setRecovery(await issueRecoveryCode());
		} catch (err) {
			setRecoveryError(
				err instanceof Error
					? err.message
					: "Could not issue a recovery code.",
			);
		} finally {
			setIssuing(false);
		}
	};

	const copyCode = async () => {
		if (!recovery) return;
		try {
			await navigator.clipboard.writeText(recovery.code);
			setCopied(true);
		} catch {
			setCopied(false);
			setRecoveryError("Copy failed: select the code and copy it by hand.");
		}
	};

	const signOut = () => {
		clearStoredSession();
		router.replace("/login");
	};

	if (!session) {
		return (
			<Panel>
				<PanelHeader>Account</PanelHeader>
				<PanelBody>
					<p className="text-xs text-muted">
						You are signed out.{" "}
						<Link
							href="/login"
							className="font-medium text-accent hover:underline"
						>
							Sign in
						</Link>{" "}
						to edit your profile, change your password, or get a
						recovery code.
					</p>
				</PanelBody>
			</Panel>
		);
	}

	return (
		<Panel>
			<PanelHeader>Account</PanelHeader>
			<PanelBody className="flex flex-col gap-5">
				{accountState && (
					<Message kind="err">{accountState}</Message>
				)}
				<p className="text-xs text-dim">
					Username{" "}
					<span className="font-mono text-ink">
						{session.user.username ?? "not set"}
					</span>{" "}
					is the sign-in handle and is not editable.
				</p>

				<form onSubmit={(event) => void saveProfile(event)} className="space-y-2">
					<div className="grid gap-3 sm:grid-cols-2">
						<Field label="Display name" htmlFor="account-name">
							<Input
								id="account-name"
								value={name}
								maxLength={80}
								placeholder="Your name"
								onChange={(e) => setName(e.target.value)}
								disabled={savingProfile}
							/>
						</Field>
						<Field
							label="Email"
							htmlFor="account-email"
							hint="Used for nothing yet; it is not a recovery address."
						>
							<Input
								id="account-email"
								type="email"
								value={email}
								maxLength={160}
								placeholder="you@example.com"
								onChange={(e) => setEmail(e.target.value)}
								disabled={savingProfile}
							/>
						</Field>
					</div>
					{profileError && <Message kind="err">{profileError}</Message>}
					{profileNote && <Message kind="ok">{profileNote}</Message>}
					<Button type="submit" size="sm" disabled={savingProfile}>
						{savingProfile ? "Saving…" : "Save profile"}
					</Button>
				</form>

				<form
					onSubmit={(event) => void savePassword(event)}
					className="space-y-2 border-t border-seam pt-4"
				>
					<p className="text-sm font-medium text-ink">Password</p>
					<div className="grid gap-3 sm:grid-cols-2">
						<Field label="Current password" htmlFor="account-current">
							<Input
								id="account-current"
								type="password"
								value={currentPassword}
								autoComplete="current-password"
								onChange={(e) => setCurrentPassword(e.target.value)}
								disabled={changing}
							/>
						</Field>
						<Field
							label="New password"
							htmlFor="account-new"
							hint="At least 8 characters."
						>
							<Input
								id="account-new"
								type="password"
								value={newPassword}
								autoComplete="new-password"
								onChange={(e) => setNewPassword(e.target.value)}
								disabled={changing}
							/>
						</Field>
					</div>
					{passwordError && <Message kind="err">{passwordError}</Message>}
					{passwordNote && <Message kind="ok">{passwordNote}</Message>}
					<Button type="submit" size="sm" disabled={changing}>
						{changing ? "Changing…" : "Change password"}
					</Button>
				</form>

				<div className="space-y-2 border-t border-seam pt-4">
					<p className="text-sm font-medium text-ink">Account recovery</p>
					<p className="text-xs text-muted">
						A recovery code gets you back in if the password is lost. It is
						shown once, works once, and expires after 30 minutes. A new code
						cancels any earlier one.
					</p>
					{recovery ? (
						<div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-tight)] border border-seam bg-inset px-3 py-2">
							<code className="font-mono text-sm tracking-[0.2em] text-ink">
								{recovery.code}
							</code>
							<Button size="sm" variant="secondary" onClick={() => void copyCode()}>
								{copied ? "Copied" : "Copy"}
							</Button>
							<span className="text-[10px] text-dim">
								Expires{" "}
								{new Date(recovery.expiresAt).toLocaleTimeString(undefined, {
									hour: "2-digit",
									minute: "2-digit",
								})}
							</span>
						</div>
					) : (
						<Button size="sm" onClick={() => void requestCode()} disabled={issuing}>
							{issuing ? "Issuing…" : "Get a recovery code"}
						</Button>
					)}
					{recoveryError && <Message kind="err">{recoveryError}</Message>}
				</div>

				<TwoFactorPanel
					enabled={me?.totpEnabled ?? null}
					onEnabledChange={(totpEnabled) =>
						setMe((current) =>
							current ? { ...current, totpEnabled } : current,
						)
					}
				/>

				<div className="flex flex-wrap items-center justify-between gap-3 border-t border-seam pt-4">
					<p className="text-xs text-muted">
						Signing out clears the session on this device and asks you
						to sign in again.
					</p>
					<Button size="sm" variant="danger" onClick={signOut}>
						<Icon path={mdiLogout} size="0.875rem" className="shrink-0" />
						Sign out
					</Button>
				</div>
			</PanelBody>
		</Panel>
	);
}

export default AccountPanel;
