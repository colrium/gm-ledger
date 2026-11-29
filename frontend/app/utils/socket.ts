import { io, type Socket } from "socket.io-client";
import { getStoredSession } from "@/app/lib/auth";

const URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:3001";

/**
 * Analysis progress is scoped to the owner of a game, so the socket handshake
 * carries the same bearer token as the REST calls. Auto-connect is off: a
 * connection is opened by `ensureSocket()` once there is a session, and the
 * handshake is repeated when the stored token changes (sign-in, sign-out or a
 * fresh login). `auth` is a callback so reconnects pick up the current token.
 */
export const socket: Socket = io(URL, {
	autoConnect: false,
	reconnection: true,
	// A rejected handshake is not worth retrying forever.
	reconnectionAttempts: 5,
	auth: (cb) => cb({ token: getStoredSession()?.token ?? null }),
});

let handshookWith: string | null = null;

/** Connect with the current session, retiring a stale handshake if needed. */
export function ensureSocket(): Socket {
	const token = getStoredSession()?.token ?? null;
	if (!token) {
		handshookWith = null;
		if (socket.connected) socket.disconnect();
		return socket;
	}
	if (handshookWith !== token) {
		handshookWith = token;
		if (socket.connected) socket.disconnect();
		socket.connect();
	} else if (!socket.connected) {
		socket.connect();
	}
	return socket;
}
