/**
 * Format a server-measured duration for the puzzle panel. Values are
 * milliseconds; the display is minutes and seconds, with hours only once a
 * solve actually runs that long.
 */
export function formatDuration(ms: number): string {
	const totalSeconds = Math.max(0, Math.floor(ms / 1000));
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	if (hours > 0) {
		return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
	}
	return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Screen-reader wording for the same duration. */
export function durationLabel(ms: number): string {
	const totalSeconds = Math.max(0, Math.round(ms / 1000));
	if (totalSeconds < 60) {
		return `${totalSeconds} second${totalSeconds === 1 ? "" : "s"}`;
	}
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	const minutePart = `${minutes} minute${minutes === 1 ? "" : "s"}`;
	return seconds === 0
		? minutePart
		: `${minutePart} ${seconds} second${seconds === 1 ? "" : "s"}`;
}
