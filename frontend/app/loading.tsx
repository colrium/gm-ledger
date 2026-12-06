import { Skeleton } from "@/app/components/ui";

export default function Loading() {
	return (
		<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6 px-4 py-6 sm:px-6">
			<Skeleton className="h-7 w-48" />
			<div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
				<div className="flex flex-col gap-4">
					<Skeleton className="h-32" />
					<Skeleton className="h-48" />
				</div>
				<Skeleton className="h-64" />
			</div>
		</div>
	);
}
