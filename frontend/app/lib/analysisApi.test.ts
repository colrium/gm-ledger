import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchStoredAnalysis } from "./analysisApi";

function response(status: number, body?: unknown) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: async () => body,
	};
}

describe("fetchStoredAnalysis", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("returns a stored row with its moves", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				response(200, {
					id: "an_1",
					gameId: "game_1",
					status: "COMPLETED",
					depth: 16,
					moves: [],
				}),
			),
		);

		const result = await fetchStoredAnalysis("game_1");

		expect(result.kind).toBe("found");
		if (result.kind === "found") expect(result.analysis.id).toBe("an_1");
	});

	it("reports a never-analysed game as none, not as an error", async () => {
		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(404)));

		await expect(fetchStoredAnalysis("game_1")).resolves.toEqual({
			kind: "none",
		});
	});

	it("reports auth and server failures as errors", async () => {
		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(401)));
		const unauthorized = await fetchStoredAnalysis("game_1");
		expect(unauthorized.kind).toBe("error");

		vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(500)));
		const outage = await fetchStoredAnalysis("game_1");
		expect(outage.kind).toBe("error");
		if (outage.kind === "error") {
			expect(outage.message).toContain("HTTP 500");
		}
	});

	it("reports an unreachable backend as an error", async () => {
		vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

		const result = await fetchStoredAnalysis("game_1");

		expect(result.kind).toBe("error");
		if (result.kind === "error") {
			expect(result.message).toContain("Could not reach the backend");
		}
	});
});
