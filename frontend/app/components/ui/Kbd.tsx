/** One key cap, for a shortcut hint. Never a button. */
export function Kbd({ children }: { children: React.ReactNode }) {
	return (
		<kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-[var(--radius-tight)] border border-seam-strong bg-raised px-1 font-mono text-[10px] font-medium text-muted">
			{children}
		</kbd>
	);
}

export default Kbd;
