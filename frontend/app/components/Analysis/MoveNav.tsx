"use client";

import { useEffect } from "react";
import { useAnalysisStore } from "@/app/store/analysisStore";
import { Button } from "@/app/components/ui";

/** Move list with clickable SAN pairs + playback controls + keyboard bindings. */
export function MoveNav() {
	const { moves, currentPly, goToPly, next, prev, first, last, flipOrientation } =
		useAnalysisStore();

	// Keyboard: ←/→ step, Home/End jump.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement;
			if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
			if (e.key === "ArrowLeft") {
				e.preventDefault();
				prev();
			} else if (e.key === "ArrowRight") {
				e.preventDefault();
				next();
			} else if (e.key === "Home") {
				e.preventDefault();
				first();
			} else if (e.key === "End") {
				e.preventDefault();
				last();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [prev, next, first, last]);

	const rows: { number: number; white?: string; black?: string }[] = [];
	moves.forEach((san, i) => {
		if (i % 2 === 0) rows.push({ number: i / 2 + 1, white: san });
		else rows[rows.length - 1].black = san;
	});

	const cell = (san: string | undefined, ply: number) => {
		if (!san) return <span className="w-14" />;
		const active = currentPly === ply + 1;
		return (
			<button
				type="button"
				onClick={() => goToPly(ply + 1)}
				className={`w-14 rounded px-1 py-0.5 text-left font-mono text-xs ${
					active
						? "bg-[#81b64c]/20 font-bold text-[#5d8c33] dark:text-[#a3d977]"
						: "text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-700"
				}`}
			>
				{san}
			</button>
		);
	};

	return (
		<div className="space-y-2">
			<div className="flex items-center justify-center gap-1">
				<Button variant="secondary" size="sm" onClick={first} aria-label="First move">
					⏮
				</Button>
				<Button variant="secondary" size="sm" onClick={prev} aria-label="Previous move">
					◀
				</Button>
				<Button variant="secondary" size="sm" onClick={next} aria-label="Next move">
					▶
				</Button>
				<Button variant="secondary" size="sm" onClick={last} aria-label="Last move">
					⏭
				</Button>
				<Button variant="ghost" size="sm" onClick={flipOrientation} aria-label="Flip board">
					🔄
				</Button>
			</div>

			<div className="max-h-72 overflow-y-auto rounded border border-neutral-200 p-2 dark:border-neutral-700">
				{rows.length === 0 ? (
					<p className="p-4 text-center text-xs text-neutral-400">
						No moves loaded
					</p>
				) : (
					<div className="grid grid-cols-[2rem_1fr_1fr] items-center gap-x-1 gap-y-0.5">
						{rows.map((row) => (
							<div key={row.number} className="col-span-3 grid grid-cols-subgrid">
								<span className="text-xs text-neutral-400">{row.number}.</span>
								{cell(row.white, (row.number - 1) * 2)}
								{cell(row.black, (row.number - 1) * 2 + 1)}
							</div>
						))}
					</div>
				)}
			</div>
		</div>
	);
}

export default MoveNav;
