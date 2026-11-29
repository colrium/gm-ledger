import { afterEach, describe, expect, it } from "vitest";

import {
	MOVE_SOUND_STORAGE_KEY,
	moveSoundsEnabled,
	playMoveSound,
} from "./moveSound";

afterEach(() => {
	window.localStorage.clear();
});

describe("moveSound", () => {
	it("is on by default and off only when the player turned it off", () => {
		expect(moveSoundsEnabled()).toBe(true);
		window.localStorage.setItem(MOVE_SOUND_STORAGE_KEY, "off");
		expect(moveSoundsEnabled()).toBe(false);
	});

	it("does nothing while the preference is off", () => {
		window.localStorage.setItem(MOVE_SOUND_STORAGE_KEY, "off");
		expect(() => playMoveSound("capture")).not.toThrow();
	});

	it("stays silent (not throwing) where audio is unavailable", () => {
		// jsdom has no AudioContext: the play path must degrade to silence.
		expect(() => playMoveSound("move")).not.toThrow();
		expect(() => playMoveSound("capture")).not.toThrow();
	});
});
