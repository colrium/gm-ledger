"use client";

import { RepertoireReport } from "@/app/components/Repertoire/RepertoireReport";
import { PageTitle } from "@/app/components/ui";

export default function RepertoirePage() {
	return (
		<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Repertoire"
				description="What you actually play, the first move where each game slips, and the replacement to train. Built from your own games; no opening explorer."
			/>
			<RepertoireReport />
		</div>
	);
}
