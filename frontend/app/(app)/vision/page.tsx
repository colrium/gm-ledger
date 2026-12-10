import { PageTitle } from "@/app/components/ui";
import { VisionDrills } from "@/app/components/Vision/VisionDrills";

export default function VisionPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Vision drills"
				description="Two short trainers: name a coordinate on a bare board, and walk a knight to a target. No clock trick, just squares."
			/>
			<VisionDrills />
		</div>
	);
}
