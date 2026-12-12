import Link from "next/link";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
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
		detail: "Coordinates, knight paths, square colour, diagonals, attack maps and blindfold recall, at server decided levels.",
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
		href: "/openings",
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
			<Panel>
				<PanelBody className="px-0 py-0">
					<ul className="divide-y divide-seam">
						{TOOLS.map((tool) => (
							<li key={tool.href}>
								<Link
									href={tool.href}
									className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-raised/60"
								>
									<Icon path={tool.icon} size="1.25rem" className="shrink-0 text-accent" />
									<span className="min-w-0 flex-1">
										<span className="block text-sm font-medium text-ink">
											{tool.label}
										</span>
										<span className="mt-0.5 block text-xs leading-relaxed text-muted">
											{tool.detail}
										</span>
									</span>
									<Icon path={mdiArrowRight} size="1rem" className="shrink-0 text-dim" />
								</Link>
							</li>
						))}
					</ul>
				</PanelBody>
			</Panel>
		</div>
	);
}
