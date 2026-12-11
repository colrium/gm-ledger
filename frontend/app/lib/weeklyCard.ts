/**
 * The weekly share card. The model is pure and testable; the renderer draws
 * exactly the model's lines on a canvas, so the image cannot contain a claim
 * the report did not measure.
 */

import type { WeeklyReport } from "./insightsApi";

export interface WeeklyCardLine {
	label: string;
	value: string;
}

export interface WeeklyCardModel {
	title: string;
	range: string;
	lines: WeeklyCardLine[];
	/** The report's own highlights, in order. */
	highlights: string[];
	footer: string;
}

function rangeLabel(from: string, to: string): string {
	const format = (value: string) =>
		new Date(`${value}T12:00:00Z`).toLocaleDateString("en-GB", {
			day: "numeric",
			month: "short",
		});
	return `${format(from)} to ${format(to)}`;
}

export function weeklyCardModel(report: WeeklyReport): WeeklyCardModel {
	const lines: WeeklyCardLine[] = [
		{
			label: "Games",
			value: `${report.games} (${report.wins}W ${report.draws}D ${report.losses}L)`,
		},
		{
			label: "Win rate",
			value: report.winRate === null ? "no decisive games" : `${report.winRate}%`,
		},
		{
			label: "Average accuracy",
			value: report.averageAccuracy === null ? "not measured" : `${report.averageAccuracy}%`,
		},
		{
			label: "Training reps",
			value: String(
				report.puzzlesSolved +
					report.reviewPasses +
					report.bookPasses +
					report.endgameAttempts,
			),
		},
		{
			label: "Rating",
			value:
				report.ratingDelta === null
					? "no reading"
					: `${report.ratingEnd} (${report.ratingDelta > 0 ? "+" : ""}${report.ratingDelta})`,
		},
	];

	return {
		title: "Your week",
		range: rangeLabel(report.from, report.to),
		lines,
		highlights: report.highlights,
		footer: "Grand Master Ledger · measured from stored games",
	};
}

/**
 * Draw the card at 1080x1350 and return it. Browser only: it needs a canvas.
 * The layout is fixed so the image is the same on every device.
 */
export function renderWeeklyCard(model: WeeklyCardModel): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = 1080;
	canvas.height = 1350;
	const context = canvas.getContext("2d");
	if (!context) return canvas;

	// Colours come from the live theme tokens at draw time (M61). Fonts stay
	// system fonts: the card imports no font.
	const styles = getComputedStyle(document.documentElement);
	const token = (name: string, fallback: string) =>
		styles.getPropertyValue(name).trim() || fallback;
	const canvasColor = token("--canvas", "#0b0d10");
	const accent = token("--accent", "#4c8dff");
	const ink = token("--ink", "#e7eaef");
	const muted = token("--muted", "#9ba5b2");
	const dim = token("--dim", "#848f9c");
	const seam = token("--seam", "#232a33");

	context.fillStyle = canvasColor;
	context.fillRect(0, 0, canvas.width, canvas.height);

	// Accent rule under the header.
	context.fillStyle = accent;
	context.fillRect(72, 176, 936, 2);

	context.fillStyle = ink;
	context.font = "600 64px ui-sans-serif, system-ui, sans-serif";
	context.fillText(model.title, 72, 136);

	context.fillStyle = muted;
	context.font = "400 30px ui-sans-serif, system-ui, sans-serif";
	context.fillText(model.range, 72, 220);

	let y = 320;
	for (const line of model.lines) {
		context.fillStyle = dim;
		context.font = "400 28px ui-sans-serif, system-ui, sans-serif";
		context.fillText(line.label.toUpperCase(), 72, y);
		context.fillStyle = ink;
		context.font = "500 40px ui-monospace, monospace";
		context.fillText(line.value, 420, y + 2);
		context.strokeStyle = seam;
		context.lineWidth = 2;
		context.beginPath();
		context.moveTo(72, y + 30);
		context.lineTo(1008, y + 30);
		context.stroke();
		y += 92;
	}

	y += 24;
	context.fillStyle = accent;
	context.font = "600 30px ui-sans-serif, system-ui, sans-serif";
	context.fillText("HIGHLIGHTS", 72, y);
	y += 48;
	context.fillStyle = ink;
	context.font = "400 32px ui-sans-serif, system-ui, sans-serif";
	for (const highlight of model.highlights) {
		context.fillText(`· ${highlight}`, 72, y);
		y += 46;
	}

	context.fillStyle = dim;
	context.font = "400 24px ui-sans-serif, system-ui, sans-serif";
	context.fillText(model.footer, 72, 1288);

	return canvas;
}
