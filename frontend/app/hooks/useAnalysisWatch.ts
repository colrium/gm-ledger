"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Socket } from "socket.io-client";
import { ensureSocket } from "@/app/utils/socket";

interface TerminalPayload {
	gameId?: string;
}

/**
 * Watch analysis runs over the socket and report when one ends.
 *
 * The backend broadcasts to an owner-only `game:{gameId}` room per run:
 * `analyze:queued`, per-ply `analyze:progress`, then one terminal event
 * (`analyze:complete`, `analyze:failed` or `analyze:cancelled`). This hook
 * subscribes to a caller-supplied set of pending game ids, resubscribes
 * after a reconnect (rooms do not survive one), and invokes `onTerminal`
 * once per ended run. Progress events are deliberately ignored: the caller
 * reloads from the stored row, which is the source of truth, and per-ply
 * reloads would be pure churn.
 *
 * `watch(ids)` pre-subscribes games a batch is about to queue, before the
 * queue request is sent. A fast run (all EvalCache hits) can finish inside
 * the caller's post-queue reload; without the early subscription its
 * terminal event would fire before anyone listened and the screen would
 * sit on "Queued" until a manual refresh.
 */
export function useAnalysisWatch(
	pendingIds: string[],
	onTerminal: (gameId: string) => void,
) {
	const onTerminalRef = useRef(onTerminal);
	useEffect(() => {
		onTerminalRef.current = onTerminal;
	}, [onTerminal]);

	const socketRef = useRef<Socket | null>(null);
	/** Games to stay subscribed to: page-pending ids plus pre-watched ones. */
	const watchedRef = useRef(new Set<string>());
	/** Games pre-watched for a batch that has not landed in the page yet. */
	const preWatchedRef = useRef(new Set<string>());
	/** Subscriptions already emitted on the current connection. */
	const joinedRef = useRef(new Set<string>());

	const subscribe = useCallback((id: string) => {
		const sock = socketRef.current;
		if (!sock?.connected) return;
		if (joinedRef.current.has(id)) return;
		joinedRef.current.add(id);
		sock.emit("analyze:subscribe", { gameId: id });
	}, []);

	const unsubscribe = useCallback((id: string) => {
		const sock = socketRef.current;
		if (sock?.connected && joinedRef.current.has(id)) {
			sock.emit("analyze:unsubscribe", { gameId: id });
		}
		joinedRef.current.delete(id);
	}, []);

	/** Subscribe ahead of a batch queue request for these games. */
	const watch = useCallback(
		(ids: string[]) => {
			socketRef.current = ensureSocket();
			for (const id of ids) {
				preWatchedRef.current.add(id);
				watchedRef.current.add(id);
				subscribe(id);
			}
		},
		[subscribe],
	);

	/** Drop a pre-watch, for a batch request that was refused. */
	const unwatch = useCallback(
		(ids: string[]) => {
			for (const id of ids) {
				if (!preWatchedRef.current.delete(id)) continue;
				watchedRef.current.delete(id);
				unsubscribe(id);
			}
		},
		[unsubscribe],
	);

	// One listener set for the life of the mount. Terminal events for games
	// nobody watches (another tab's page, a stale room) are ignored.
	useEffect(() => {
		const sock = ensureSocket();
		socketRef.current = sock;
		joinedRef.current = new Set();

		const onConnect = () => {
			joinedRef.current.clear();
			for (const id of watchedRef.current) subscribe(id);
		};
		const onTerminalEvent = (payload: TerminalPayload) => {
			const id = payload?.gameId;
			if (!id || !watchedRef.current.has(id)) return;
			// A pre-watched game is done being special once its run ends; the
			// caller's reload moves it to a stored status from here.
			if (preWatchedRef.current.delete(id)) {
				watchedRef.current.delete(id);
				unsubscribe(id);
			}
			onTerminalRef.current(id);
		};

		sock.on("connect", onConnect);
		sock.on("analyze:complete", onTerminalEvent);
		sock.on("analyze:failed", onTerminalEvent);
		sock.on("analyze:cancelled", onTerminalEvent);
		if (sock.connected) onConnect();

		return () => {
			sock.off("connect", onConnect);
			sock.off("analyze:complete", onTerminalEvent);
			sock.off("analyze:failed", onTerminalEvent);
			sock.off("analyze:cancelled", onTerminalEvent);
			for (const id of joinedRef.current) {
				sock.emit("analyze:unsubscribe", { gameId: id });
			}
			joinedRef.current.clear();
		};
	}, [subscribe, unsubscribe]);

	// Keep the watched set equal to the page's pending games plus anything
	// pre-watched. Runs whenever the pending ids change (page load, page
	// change, post-terminal reload).
	const pendingKey = pendingIds.join("\n");
	useEffect(() => {
		const desired = new Set([
			...pendingKey.split("\n").filter(Boolean),
			...preWatchedRef.current,
		]);
		for (const id of [...watchedRef.current]) {
			if (!desired.has(id)) {
				watchedRef.current.delete(id);
				unsubscribe(id);
			}
		}
		for (const id of desired) {
			if (!watchedRef.current.has(id)) {
				watchedRef.current.add(id);
				subscribe(id);
			}
		}
	}, [pendingKey, subscribe, unsubscribe]);

	return { watch, unwatch };
}
