import { Spinner } from "@/app/components/ui";

export default function Loading() {
	return (
		<div className="flex min-h-[50vh] items-center justify-center">
			<Spinner size="lg" label="Loading page" />
		</div>
	);
}
