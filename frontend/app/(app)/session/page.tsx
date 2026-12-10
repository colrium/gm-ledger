import { PageTitle } from "@/app/components/ui";
import { DailySessionRunner } from "@/app/components/Session/DailySession";

export default function SessionPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Daily session"
				description="One timed session: the review cards that are due, a book line, a puzzle and an endgame. Finish what you can and keep the streak."
			/>
			<DailySessionRunner />
		</div>
	);
}
