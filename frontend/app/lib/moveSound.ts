export type MoveSoundKind =
	| "move"
	| "capture"
	| "check"
	| "checkmate"
	| "illegal_move"
	| "wrong_move"
	| "game_start"
	| "game_end"
	| "resign"
	| "timedout"
	| "puzzle_start"
	| "puzzle_solved"
	| "puzzle_timedout";

export const MOVE_SOUND_STORAGE_KEY = "gml-move-sound";
export const MOVE_SOUND_EVENT = "gml-move-sound-change";

/** Sounds are on unless the player turned them off. */
export function moveSoundsEnabled(): boolean {
	if (typeof window === "undefined") return false;
	return window.localStorage.getItem(MOVE_SOUND_STORAGE_KEY) !== "off";
}

/** Play the WAV for an action, respecting the shared sound preference. */
export function playMoveSound(kind: MoveSoundKind = "move"): void {
	if (
		typeof window === "undefined" ||
		typeof Audio === "undefined" ||
		!moveSoundsEnabled()
	) {
		return;
	}

	try {
		const audio = new Audio(`/sounds/${kind}.wav`);
		const playback = audio.play();
		if (!playback) return;
		void playback.catch(() => {
			// Autoplay restrictions should not interrupt a chess action.
		});
	} catch {
		// Audio failures should not interrupt a chess action.
	}
}
