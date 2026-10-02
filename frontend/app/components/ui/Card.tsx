import React from "react";

export function Card({
	className = "",
	children,
}: {
	className?: string;
	children: React.ReactNode;
}) {
	return (
		<div
			className={`rounded-lg border border-neutral-200 bg-white shadow-sm dark:border-neutral-700 dark:bg-neutral-800 ${className}`}
		>
			{children}
		</div>
	);
}

export function CardHeader({ children }: { children: React.ReactNode }) {
	return (
		<div className="border-b border-neutral-200 px-4 py-3 dark:border-neutral-700">
			<h3 className="text-xs font-bold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
				{children}
			</h3>
		</div>
	);
}

export function CardBody({
	className = "",
	children,
}: {
	className?: string;
	children: React.ReactNode;
}) {
	return <div className={`p-4 ${className}`}>{children}</div>;
}
