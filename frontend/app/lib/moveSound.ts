/**
 * Move sounds, synthesized with the Web Audio API.
 *
 * There is no audio asset to fetch: each sound is a very short oscillator blip
 * with a pitch drop, which keeps the play/bot/puzzle boards responsive and the
 * bundle free of binaries. The preference lives in localStorage (see
 * `useMoveSounds`) and this module reads it on every play, so a toggle takes
 * effect immediately for every board on the page.
 */

export type MoveSoundKind = "move" | "capture";

export const MOVE_SOUND_STORAGE_KEY = "gml-move-sound";
export const MOVE_SOUND_EVENT = "gml-move-sound-change";

/** Sounds are on unless the player turned them off. */
export function moveSoundsEnabled(): boolean {
	if (typeof window === "undefined") return false;
	return window.localStorage.getItem(MOVE_SOUND_STORAGE_KEY) !== "off";
}

let context: AudioContext | null = null;

/**
 * Play a short click: a soft triangle for a quiet move, a lower square tone for
 * a capture. Silent when the preference is off, when audio is unsupported, or
 * when the browser blocks it before any user gesture.
 */
export function playMoveSound(kind: MoveSoundKind = "move"): void {
	if (typeof window === "undefined" || !moveSoundsEnabled()) return;
	try {
		context ??= new AudioContext();
		// A page that has not been interacted with yet starts suspended; the
		// resume is best-effort so a blocked context never throws.
		if (context.state === "suspended") void context.resume();

		const start = context.currentTime;
		const capture = kind === "capture";
		const tone = capture ? 190 : 320;
		const oscillator = context.createOscillator();
		const gain = context.createGain();

		oscillator.type = capture ? "square" : "triangle";
		oscillator.frequency.setValueAtTime(tone, start);
		oscillator.frequency.exponentialRampToValueAtTime(tone / 2, start + 0.07);

		// Tiny attack, short decay: a click, not a note.
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(capture ? 0.2 : 0.13, start + 0.005);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.1);

		oscillator.connect(gain).connect(context.destination);
		oscillator.start(start);
		oscillator.stop(start + 0.11);
	} catch {
		/* audio blocked or unsupported: silence is the correct fallback */
	}
}
