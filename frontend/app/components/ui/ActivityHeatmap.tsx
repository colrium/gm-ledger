"use client";

import { useMemo } from "react";

export interface ActivityCell {
	date: string;
	total: number;
}

/**
 * A GitHub-style calendar: one column per week, one cell per day. Intensity
 * climbs in five accent steps. Every cell carries its date and count in the
 * accessible name, so the grid is readable without colour.
 */
export function ActivityHeatmap({
	days,
	label = "Training activity",
	className = "",
}: {
	days: ActivityCell[];
	label?: string;
	className?: string;
}) {
	const { columns, max } = useMemo(() => {
		const max = Math.max(1, ...days.map((day) => day.total));
		// Pad the first week so the row labels line up with weekdays.
		const firstDay = days[0] ? new Date(`${days[0].date}T00:00:00Z`).getUTCDay() : 0;
		const padded: (ActivityCell | null)[] = [
			...Array.from({ length: firstDay }, () => null),
			...days,
		];
		const columns: (ActivityCell | null)[][] = [];
		for (let index = 0; index < padded.length; index += 7) {
			columns.push(padded.slice(index, index + 7));
		}
		return { columns, max };
	}, [days]);

	const step = (total: number): number => {
		if (total <= 0) return 0;
		return Math.min(4, 1 + Math.floor((total / max) * 3));
	};

	return (
		<div className={className}>
			<div className="flex gap-[3px] overflow-x-auto pb-1" aria-hidden="true">
				{columns.map((week, index) => (
					<div key={index} className="flex flex-col gap-[3px]">
						{Array.from({ length: 7 }, (_, day) => {
							const cell = week[day] ?? null;
							const level = cell ? step(cell.total) : 0;
							return (
								<span
									key={day}
									className="h-[10px] w-[10px] rounded-[var(--radius-tight)]"
									style={{
										background:
											level === 0 ? "var(--raised)" : "var(--accent)",
										opacity: level === 0 ? 1 : 0.25 + level * 0.18,
									}}
								/>
							);
						})}
					</div>
				))}
			</div>
			<table className="sr-only">
				<caption>{label}</caption>
				<tbody>
					{days.map((day) => (
						<tr key={day.date}>
							<th scope="row">{day.date}</th>
							<td>{day.total} actions</td>
						</tr>
					))}
				</tbody>
			</table>
			<p className="mt-1 text-[10px] text-dim">
				{label} · last {days.length} days
			</p>
		</div>
	);
}

export default ActivityHeatmap;
