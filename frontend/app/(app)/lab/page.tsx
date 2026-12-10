import Link from "next/link";
import Icon from "@mdi/react";
import {
	mdiArrowRight,
	mdiBookOpenPageVariant,
	mdiCalendarCheckOutline,
	mdiChartTimelineVariant,
	mdiChessPawn,
	mdiEyeOutline,
	mdiFileImageOutline,
	mdiMagnifyExpand,
	mdiShieldSearch,
} from "@mdi/js";
import { PageTitle, Panel, PanelBody } from "@/app/components/ui";

const TOOLS = [
	{
		href: "/session",
		label: "Daily session",
		icon: mdiCalendarCheckOutline,
		detail: "A timed mix of review cards, a book line, a puzzle and an endgame, with the streak calendar.",
	},
	{
		href: "/endgames",
		label: "Endgame lab",
		icon: mdiChessPawn,
		detail: "Convert your winning endgames and hold your drawn ones. The engine judges the result.",
	},
	{
		href: "/scouting",
		label: "Opponent scouting",
		icon: mdiShieldSearch,
		detail: "A username in, their repertoire and prep sheet out.",
	},
	{
		href: "/guess",
		label: "Guess your move",
		icon: mdiMagnifyExpand,
		detail: "Stop at your first error and find a better move before the engine answers.",
	},
	{
		href: "/vision",
		label: "Vision drills",
		icon: mdiEyeOutline,
		detail: "Coordinate speed and knight-path practice on a bare board.",
	},
	{
		href: "/report",
		label: "Weekly report",
		icon: mdiFileImageOutline,
		detail: "Seven measured days, and a share image built from the same facts.",
	},
	{
		href: "/progress",
		label: "Heatmap, forecast, calibration",
		icon: mdiChartTimelineVariant,
		detail: "Blunder squares on the board, the road to your target rating, and your confidence curve.",
	},
	{
		href: "/training",
		label: "Book openings",
		icon: mdiBookOpenPageVariant,
		detail: "Drill the lines from the book and keep them on schedule.",
	},
];

export default function LabPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Lab"
				description="The training tools that do not need their own tab. Each one reads your stored games and training rows."
			/>
			<div className="grid gap-3 sm:grid-cols-2">
				{TOOLS.map((tool) => (
					<Panel key={tool.href} as="div">
						<PanelBody className="flex h-full flex-col gap-2">
							<div className="flex items-center gap-2">
								<Icon path={tool.icon} size="1.125rem" className="shrink-0 text-accent" />
								<h2 className="text-sm font-semibold text-ink">{tool.label}</h2>
							</div>
							<p className="text-xs leading-relaxed text-muted">{tool.detail}</p>
							<Link
								href={tool.href}
								className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
							>
								Open
								<Icon path={mdiArrowRight} size="0.875rem" className="shrink-0" />
							</Link>
						</PanelBody>
					</Panel>
				))}
			</div>
		</div>
	);
}
