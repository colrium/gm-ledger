import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { MOVE_SOUND_STORAGE_KEY } from "@/app/lib/moveSound";
import { useMoveSounds } from "./useMoveSounds";

afterEach(() => {
	window.localStorage.clear();
});

describe("useMoveSounds", () => {
	it("defaults on and persists the player's choice", () => {
		const { result } = renderHook(() => useMoveSounds());
		expect(result.current[0]).toBe(true);

		act(() => result.current[1](false));
		expect(result.current[0]).toBe(false);
		expect(window.localStorage.getItem(MOVE_SOUND_STORAGE_KEY)).toBe("off");

		act(() => result.current[1](true));
		expect(result.current[0]).toBe(true);
		expect(window.localStorage.getItem(MOVE_SOUND_STORAGE_KEY)).toBe("on");
	});
});
