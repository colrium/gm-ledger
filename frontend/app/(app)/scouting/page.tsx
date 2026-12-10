import { PageTitle } from "@/app/components/ui";
import { ScoutingPanel } from "@/app/components/Scouting/ScoutingPanel";

export default function ScoutingPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Opponent scouting"
				description="Enter a username and read the openings they repeat, how those lines score for them, and the moves to prepare."
			/>
			<ScoutingPanel />
		</div>
	);
}
