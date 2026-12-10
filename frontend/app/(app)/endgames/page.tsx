import { PageTitle } from "@/app/components/ui";
import { EndgameLab } from "@/app/components/Endgames/EndgameLab";

export default function EndgamesPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Endgame lab"
				description="Positions from your own games where a win had to be converted or a draw held. Find a move that keeps the goal; the engine judges the result."
			/>
			<EndgameLab />
		</div>
	);
}
