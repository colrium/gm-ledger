"use client";

import { AnalysisWorkspace } from "@/app/components/Analysis/AnalysisWorkspace";

export default function AnalyzePage() {
	return (
		<div className="mx-auto max-w-6xl">
			<h1 className="mb-4 text-2xl font-extrabold text-neutral-900 dark:text-neutral-50">
				Analysis Workspace
			</h1>
			<AnalysisWorkspace />
		</div>
	);
}
