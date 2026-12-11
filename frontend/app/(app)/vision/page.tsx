import { PageTitle } from "@/app/components/ui";
import { VisionLab } from "@/app/components/Vision/VisionLab";

export default function VisionPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Vision drills"
				description="Board vision with levels the server decides: coordinates, knight paths, square colour, diagonals, attack maps and blindfold recall from your own games."
			/>
			<VisionLab />
		</div>
	);
}
