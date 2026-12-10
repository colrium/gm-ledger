import { PageTitle } from "@/app/components/ui";
import { WeeklyReportCard } from "@/app/components/Report/WeeklyReportCard";

export default function ReportPage() {
	return (
		<div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Weekly report"
				description="Your last seven days, measured from stored games and training rows. Download the same facts as an image."
			/>
			<WeeklyReportCard />
		</div>
	);
}
