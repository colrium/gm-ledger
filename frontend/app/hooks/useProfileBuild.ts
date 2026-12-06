"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
	BotApiError,
	getProfileBuild,
	startProfileBuild,
	type BotBuildJob,
} from "@/app/lib/botsApi";
import { ensureSocket, requestOverSocket } from "@/app/utils/socket";

/** How often the by-username route is polled when the socket is unusable. */
const POLL_MS = 3_000;

/**
 * Starts a "play like a player" build and follows its progress.
 *
 * The socket is the fast path: `bot:subscribe` joins the job room and
 * `bot:progress` / `bot:complete` / `bot:failed` arrive with each stage. If
 * the socket is not connected, or the subscribe ack never arrives, the hook
 * polls `GET /api/bots/profile/:username/build` instead, so a build is never
 * stuck at its first stage. `onFinished` runs once per finished job.
 */
export function useProfileBuild(onFinished: (job: BotBuildJob) => void) {
	const [job, setJob] = useState<BotBuildJob | null>(null);
	const [starting, setStarting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const finishedFor = useRef<string | null>(null);
	const poll = useRef<ReturnType<typeof setInterval> | null>(null);
	const unsubscribe = useRef<(() => void) | null>(null);

	const stop = useCallback(() => {
		if (poll.current) clearInterval(poll.current);
		poll.current = null;
		unsubscribe.current?.();
		unsubscribe.current = null;
	}, []);

	// Leaving the page (or starting another build) must not leave a socket
	// listener or a timer behind.
	useEffect(() => stop, [stop]);

	const apply = useCallback(
		(next: BotBuildJob) => {
			setJob(next);
			if (!next.done) return;
			if (poll.current) {
				clearInterval(poll.current);
				poll.current = null;
			}
			if (finishedFor.current === next.jobId) return;
			finishedFor.current = next.jobId;
			onFinished(next);
		},
		[onFinished],
	);

	const follow = useCallback(
		async (created: BotBuildJob) => {
			const sock = ensureSocket();
			const handler = (next: BotBuildJob) => {
				if (next?.jobId === created.jobId) apply(next);
			};
			sock.on("bot:progress", handler);
			sock.on("bot:complete", handler);
			sock.on("bot:failed", handler);
			unsubscribe.current = () => {
				sock.off("bot:progress", handler);
				sock.off("bot:complete", handler);
				sock.off("bot:failed", handler);
			};

			const ack = sock.connected
				? await requestOverSocket<{ subscribed: string | null }>(
						"bot:subscribe",
						{ jobId: created.jobId },
						3_000,
					)
				: null;
			if (ack?.subscribed === created.jobId) return;

			// No socket, or a lost ack: poll the same job from the REST route.
			poll.current = setInterval(() => {
				void getProfileBuild(created.username)
					.then((next) => {
						if (next) apply(next);
					})
					.catch(() => {
						/* a blip here is not a failed build: keep polling */
					});
			}, POLL_MS);
		},
		[apply],
	);

	const start = useCallback(
		async (username: string): Promise<boolean> => {
			stop();
			setStarting(true);
			setError(null);
			try {
				const created = await startProfileBuild(username);
				setJob(created);
				await follow(created);
				return true;
			} catch (err) {
				setError(
					err instanceof BotApiError
						? err.message
						: "Could not start the build.",
				);
				return false;
			} finally {
				setStarting(false);
			}
		},
		[follow, stop],
	);

	return { job, starting, error, start };
}
