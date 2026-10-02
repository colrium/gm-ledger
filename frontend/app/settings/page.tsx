"use client";

import { PlatformConnect } from "@/app/components/settings/PlatformConnect";

export default function SettingsPage() {
	return (
		<div className="mx-auto max-w-2xl">
			<h1 className="mb-4 text-2xl font-extrabold text-neutral-900 dark:text-neutral-50">
				Settings
			</h1>
			<PlatformConnect />
		</div>
	);
}
