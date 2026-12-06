"use client";

import { useEffect, useState } from "react";
import { progressApi, type DashboardReport } from "@/app/lib/progressApi";
import { useAccountStore } from "@/app/store/accountStore";

/**
 * The signed-in user's dashboard payload. It is tagged with the id it belongs
 * to, so a sign-out or an account switch can never show the previous player's
 * numbers. The home plan and the progress panels read the same cached endpoint,
 * one request each on their own page.
 */
export function useDashboardReport(refreshToken = 0) {
	const userId = useAccountStore((s) => s.userId);
	const [loaded, setLoaded] = useState<{
		userId: string;
		report: DashboardReport;
	} | null>(null);
	const [failedFor, setFailedFor] = useState<string | null>(null);

	useEffect(() => {
		if (!userId) return;
		let active = true;
		void progressApi.dashboard(userId).then((report) => {
			if (!active) return;
			if (!report) {
				setFailedFor(userId);
				return;
			}
			setLoaded({ userId, report });
			setFailedFor(null);
		});
		return () => {
			active = false;
		};
	}, [userId, refreshToken]);

	const report = loaded && loaded.userId === userId ? loaded.report : null;
	return {
		userId,
		report,
		failed: userId !== null && failedFor === userId && !report,
	};
}
