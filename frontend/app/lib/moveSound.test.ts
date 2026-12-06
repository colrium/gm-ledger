import { afterEach, describe, expect, it, vi } from "vitest";

import {
	MOVE_SOUND_STORAGE_KEY,
	moveSoundsEnabled,
	playMoveSound,
} from "./moveSound";

afterEach(() => {
	window.localStorage.clear();
	vi.unstubAllGlobals();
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

	it("plays the WAV matching the action", () => {
		const play = vi.fn().mockResolvedValue(undefined);
		const AudioMock = vi.fn(function mockAudio() {
			return { play };
		});
		vi.stubGlobal("Audio", AudioMock);

		playMoveSound("capture");

		expect(AudioMock).toHaveBeenCalledWith("/sounds/capture.wav");
		expect(play).toHaveBeenCalledOnce();
	});

	it("stays silent where audio is unavailable", () => {
		vi.stubGlobal("Audio", undefined);
		expect(() => playMoveSound("move")).not.toThrow();
		expect(() => playMoveSound("capture")).not.toThrow();
	});

	it("does not interrupt the action when play has no promise", () => {
		vi.stubGlobal(
			"Audio",
			vi.fn(function mockAudio() {
				return { play: vi.fn() };
			}),
		);
		expect(() => playMoveSound("move")).not.toThrow();
	});
});
