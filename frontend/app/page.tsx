"use client";

import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/app/components/ui";

export default function DashboardPage() {
	return (
		<div className="mx-auto max-w-4xl space-y-6">
			<div>
				<h1 className="text-2xl font-extrabold text-neutral-900 dark:text-neutral-50">
					Dashboard
				</h1>
				<p className="text-sm text-neutral-500 dark:text-neutral-400">
					Your chess improvement at a glance.
				</p>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
				<Card>
					<CardHeader>Play &amp; practice</CardHeader>
					<CardBody>
						<p className="mb-3 text-sm text-neutral-600 dark:text-neutral-300">
							Play on a full-rules board powered by chess.js.
						</p>
						<Link
							href="/play"
							className="text-sm font-semibold text-[#5d8c33] hover:underline dark:text-[#a3d977]"
						>
							Open the board →
						</Link>
					</CardBody>
				</Card>

				<Card>
					<CardHeader>Analyze</CardHeader>
					<CardBody>
						<p className="mb-3 text-sm text-neutral-600 dark:text-neutral-300">
							Import a PGN and step through engine insights.
						</p>
						<Link
							href="/analyze"
							className="text-sm font-semibold text-[#5d8c33] hover:underline dark:text-[#a3d977]"
						>
							Start analyzing →
						</Link>
					</CardBody>
				</Card>

				<Card>
					<CardHeader>Progress</CardHeader>
					<CardBody>
						<p className="mb-3 text-sm text-neutral-600 dark:text-neutral-300">
							Track rating, accuracy and patterns over time.
						</p>
						<Link
							href="/progress"
							className="text-sm font-semibold text-[#5d8c33] hover:underline dark:text-[#a3d977]"
						>
							View progress →
						</Link>
					</CardBody>
				</Card>
			</div>

			<Card>
				<CardHeader>Getting started</CardHeader>
				<CardBody>
					<ol className="list-inside list-decimal space-y-1 text-sm text-neutral-600 dark:text-neutral-300">
						<li>Connect your chess.com or Lichess account in Settings.</li>
						<li>Import recent games.</li>
						<li>Run analysis and review blunders in the workspace.</li>
						<li>Watch your progress trends update.</li>
					</ol>
				</CardBody>
			</Card>
		</div>
	);
}
