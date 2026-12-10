import { PageTitle } from "@/app/components/ui";
import { GuessYourMove } from "@/app/components/Guess/GuessYourMove";

export default function GuessPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Guess your move"
				description="Your game stops at your first real error. Find a better move before the engine answers, then compare it with what you played."
			/>
			<GuessYourMove />
		</div>
	);
}
