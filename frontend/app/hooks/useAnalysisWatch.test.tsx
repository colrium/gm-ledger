import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAnalysisWatch } from "./useAnalysisWatch";

type Handler = (payload: { gameId?: string }) => void;

const socketMocks = vi.hoisted(() => {
	const handlers = new Map<string, Set<Handler>>();
	const socket = {
		connected: true,
		emit: vi.fn(),
		on: (event: string, handler: Handler) => {
			if (!handlers.has(event)) handlers.set(event, new Set());
			handlers.get(event)!.add(handler);
			return socket;
		},
		off: (event: string, handler: Handler) => {
			handlers.get(event)?.delete(handler);
			return socket;
		},
	};
	return {
		socket,
		handlers,
		fire: (event: string, payload: { gameId?: string }) =>
			handlers.get(event)?.forEach((handler) => handler(payload)),
	};
});

vi.mock("@/app/utils/socket", () => ({
	ensureSocket: () => socketMocks.socket,
}));

beforeEach(() => {
	socketMocks.handlers.clear();
	socketMocks.socket.emit.mockClear();
	socketMocks.socket.connected = true;
});

describe("useAnalysisWatch", () => {
	it("subscribes to the pending games and unsubscribes when they leave", () => {
		const onTerminal = vi.fn();
		const { rerender } = renderHook(
			({ ids }: { ids: string[] }) => useAnalysisWatch(ids, onTerminal),
			{ initialProps: { ids: ["g1", "g2"] } },
		);

		expect(socketMocks.socket.emit).toHaveBeenCalledWith(
			"analyze:subscribe",
			{ gameId: "g1" },
		);
		expect(socketMocks.socket.emit).toHaveBeenCalledWith(
			"analyze:subscribe",
			{ gameId: "g2" },
		);

		socketMocks.socket.emit.mockClear();
		rerender({ ids: ["g2"] });

		expect(socketMocks.socket.emit).toHaveBeenCalledWith(
			"analyze:unsubscribe",
			{ gameId: "g1" },
		);
		expect(socketMocks.socket.emit).not.toHaveBeenCalledWith(
			"analyze:subscribe",
			{ gameId: "g1" },
		);
	});

	it("reports terminal events only for watched games", () => {
		const onTerminal = vi.fn();
		renderHook(
			({ ids }: { ids: string[] }) => useAnalysisWatch(ids, onTerminal),
			{ initialProps: { ids: ["g1"] } },
		);

		act(() => socketMocks.fire("analyze:complete", { gameId: "g1" }));
		act(() => socketMocks.fire("analyze:complete", { gameId: "other" }));
		act(() => socketMocks.fire("analyze:failed", { gameId: "g1" }));
		act(() => socketMocks.fire("analyze:progress", { gameId: "g1" }));

		expect(onTerminal.mock.calls).toEqual([["g1"], ["g1"]]);
	});

	it("pre-watches batch games and releases them on completion", () => {
		const onTerminal = vi.fn();
		const { result } = renderHook(
			({ ids }: { ids: string[] }) => useAnalysisWatch(ids, onTerminal),
			{ initialProps: { ids: [] as string[] } },
		);

		act(() => result.current.watch(["g3"]));
		expect(socketMocks.socket.emit).toHaveBeenCalledWith(
			"analyze:subscribe",
			{ gameId: "g3" },
		);

		act(() => socketMocks.fire("analyze:complete", { gameId: "g3" }));

		expect(onTerminal).toHaveBeenCalledWith("g3");
		expect(socketMocks.socket.emit).toHaveBeenCalledWith(
			"analyze:unsubscribe",
			{ gameId: "g3" },
		);
	});

	it("resubscribes after a reconnect", () => {
		const onTerminal = vi.fn();
		renderHook(() => useAnalysisWatch(["g1"], onTerminal));

		socketMocks.socket.emit.mockClear();
		act(() => socketMocks.fire("connect", {}));

		expect(socketMocks.socket.emit).toHaveBeenCalledWith(
			"analyze:subscribe",
			{ gameId: "g1" },
		);
	});
});
