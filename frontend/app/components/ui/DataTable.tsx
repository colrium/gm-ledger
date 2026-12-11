"use client";

import { useEffect, useState } from "react";
import {
	flexRender,
	getCoreRowModel,
	getFilteredRowModel,
	getPaginationRowModel,
	getSortedRowModel,
	useReactTable,
	type ColumnDef,
	type OnChangeFn,
	type PaginationState,
	type RowSelectionState,
	type SortingState,
} from "@tanstack/react-table";
import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import {
	mdiChevronLeft,
	mdiChevronRight,
	mdiSortAscending,
	mdiSortDescending,
} from "@mdi/js";
import { Input } from "./Input";
import { Checkbox } from "./Checkbox";
import { Spinner } from "./Spinner";

export type DataTableRowSelection = RowSelectionState;

/** Controlled global search (client-side over the loaded rows). */
export interface DataTableSearch {
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
	label?: string;
}

export interface DataTableClientPagination {
	mode?: "client";
	/** Page size choices; the first one is the default. */
	pageSizeOptions?: number[];
}

export interface DataTableManualPagination {
	mode: "manual";
	state: PaginationState;
	/**
	 * Server-declared page count. `null` when the server only exposes a
	 * "next page" cursor, in which case `canNext` decides the Next button.
	 */
	pageCount: number | null;
	onPaginationChange: OnChangeFn<PaginationState>;
	/** Server says another page exists. Used when `pageCount` is null. */
	canNext?: boolean;
}

export type DataTablePagination =
	| DataTableClientPagination
	| DataTableManualPagination;

export interface DataTableProps<TData> {
	columns: ColumnDef<TData, unknown>[];
	data: TData[];
	/** Accessible name for the table element. */
	label?: string;
	loading?: boolean;
	/** Shown in the body when there are no rows. */
	empty?: React.ReactNode;
	/** Caller-supplied controls rendered beside the search field. */
	toolbar?: React.ReactNode;
	/** Controlled search. Omit for no search; use `enableClientSearch` for local. */
	search?: DataTableSearch;
	/** Built-in search over the loaded rows. Ignored when `search` is set. */
	enableClientSearch?: boolean;
	searchPlaceholder?: string;
	/** Enable column sorting (client-side unless `manualSorting`). */
	enableSorting?: boolean;
	manualSorting?: boolean;
	sortingState?: SortingState;
	onSortingChange?: OnChangeFn<SortingState>;
	enableSelection?: boolean;
	rowSelection?: DataTableRowSelection;
	onRowSelectionChange?: OnChangeFn<DataTableRowSelection>;
	getRowId?: (row: TData, index: number) => string;
	pagination?: DataTablePagination;
	/** Short note under the toolbar, e.g. the sample-data banner. */
	notice?: React.ReactNode;
	/**
	 * Makes every row open its record. The row is focusable and answers Enter /
	 * Space; links, buttons and checkboxes inside a row keep their own click.
	 */
	onRowClick?: (row: TData) => void;
}

function isManual(
	pagination: DataTablePagination | undefined,
): pagination is DataTableManualPagination {
	return pagination?.mode === "manual";
}

/**
 * Reusable table: semantic markup, sorting, search, selection and pagination,
 * with no knowledge of games, puzzles or accounts. In manual mode it never
 * slices `data` and never invents a page: the caller owns the page window.
 */
export function DataTable<TData>({
	columns,
	data,
	label,
	loading = false,
	empty,
	toolbar,
	search,
	enableClientSearch = false,
	searchPlaceholder = "Search",
	enableSorting = false,
	manualSorting = false,
	sortingState,
	onSortingChange,
	enableSelection = false,
	rowSelection,
	onRowSelectionChange,
	getRowId,
	pagination,
	notice,
	onRowClick,
}: DataTableProps<TData>) {
	const manualPagination = isManual(pagination) ? pagination : null;
	const manual = manualPagination !== null;
	const pageSizes = !manual
		? ((pagination as DataTableClientPagination | undefined)
				?.pageSizeOptions ?? [10, 20, 50, 100])
		: [10, 20, 50, 100];

	const [internalSorting, setInternalSorting] = useState<SortingState>([]);
	const [internalSelection, setInternalSelection] = useState<DataTableRowSelection>(
		{},
	);
	const [internalSearch, setInternalSearch] = useState("");
	const [internalPagination, setInternalPagination] = useState<PaginationState>({
		pageIndex: 0,
		pageSize: 20,
	});

	const activeSorting = sortingState ?? internalSorting;
	const activeSelection = rowSelection ?? internalSelection;
	const activeSearch = search ? search.value : internalSearch;
	const activePagination = manualPagination
		? manualPagination.state
		: internalPagination;

	const table = useReactTable({
		data,
		columns,
		state: {
			sorting: activeSorting,
			rowSelection: activeSelection,
			globalFilter: activeSearch,
			pagination: activePagination,
		},
		enableSorting,
		// Client or server, a sortable header toggles asc <-> desc. A third
		// "unsorted" state would leave the server order unlabelled.
		enableSortingRemoval: false,
		manualSorting,
		enableRowSelection: enableSelection,
		getRowId,
		onSortingChange: onSortingChange ?? setInternalSorting,
		onRowSelectionChange: onRowSelectionChange ?? setInternalSelection,
		onGlobalFilterChange: (updater) => {
			const next =
				typeof updater === "function" ? updater(activeSearch) : updater;
			if (search) search.onChange(next);
			else setInternalSearch(next);
		},
		onPaginationChange:
			manualPagination?.onPaginationChange ?? setInternalPagination,
		globalFilterFn: "includesString",
		manualPagination: manual,
		pageCount: manualPagination ? (manualPagination.pageCount ?? undefined) : undefined,
		autoResetPageIndex: !manual,
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		getPaginationRowModel: manual ? undefined : getPaginationRowModel(),
	});

	const rows = table.getRowModel().rows;
	const pageIndex = activePagination.pageIndex;
	const pageSize = activePagination.pageSize;
	const pageCount = manualPagination ? manualPagination.pageCount : table.getPageCount();
	const canPrevious = pageIndex > 0;
	const canNext = manualPagination
		? (manualPagination.canNext ??
			(pageCount !== null && pageIndex + 1 < pageCount))
		: table.getCanNextPage();
	const selectedCount = Object.values(activeSelection).filter(Boolean).length;
	const searchValue = activeSearch;
	const onSearchChange = (value: string) => {
		if (search) search.onChange(value);
		else setInternalSearch(value);
	};

	// Announce page and filter changes without moving focus.
	const [announcement, setAnnouncement] = useState("");
	const [scrolled, setScrolled] = useState(false);
	useEffect(() => {
		if (loading) {
			setAnnouncement("Loading rows.");
			return;
		}
		setAnnouncement(
			`Page ${pageIndex + 1}${pageCount !== null ? ` of ${Math.max(pageCount, 1)}` : ""}, ${rows.length} row${rows.length === 1 ? "" : "s"}.`,
		);
	}, [loading, pageIndex, pageCount, rows.length]);

	const goToPage = (nextIndex: number) => {
		const clamped = Math.max(0, nextIndex);
		table.setPagination({ pageIndex: clamped, pageSize });
	};

	const columnCount = table.getVisibleLeafColumns().length + (enableSelection ? 1 : 0);

	const searchable = Boolean(search) || enableClientSearch;

	return (
		<div className="flex flex-col">
			{(searchable || toolbar || enableSelection) && (
				<div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-3 py-3">
					{searchable && (
						<Input
							type="search"
							value={searchValue}
							onChange={(e) => onSearchChange(e.target.value)}
							placeholder={search?.placeholder ?? searchPlaceholder}
							aria-label={search?.label ?? "Search table"}
							className="h-7 w-full max-w-64 text-xs"
						/>
					)}
					{toolbar}
				</div>
			)}

			{notice && <div className="px-3 pb-3">{notice}</div>}

			<div
				className={`max-h-[70vh] overflow-auto ${
					scrolled ? "shadow-[0_1px_0_var(--seam-strong)]" : ""
				}`}
				onScroll={(event) =>
					setScrolled(event.currentTarget.scrollTop > 4)
				}
			>
				<table
					className="w-full border-collapse text-sm"
					aria-label={label}
					aria-busy={loading || undefined}
				>
					<thead className="border-y border-seam bg-panel">
						{table.getHeaderGroups().map((headerGroup) => (
							<tr key={headerGroup.id} className="text-dim">
								{enableSelection && (
									<th
										scope="col"
										className="sticky top-0 z-10 w-8 bg-panel px-3 py-2"
									>
										<Checkbox
											type="checkbox"
											aria-label="Select all rows on this page"
											checked={table.getIsAllPageRowsSelected()}
											ref={(el) => {
												if (el) {
													el.indeterminate =
														table.getIsSomePageRowsSelected() &&
														!table.getIsAllPageRowsSelected();
												}
											}}
											onChange={table.getToggleAllPageRowsSelectedHandler()}
										/>
									</th>
								)}
								{headerGroup.headers.map((header) => {
									const sorted = header.column.getIsSorted();
									return (
										<th
											key={header.id}
											scope="col"
											aria-sort={
												sorted === "asc"
													? "ascending"
													: sorted === "desc"
														? "descending"
														: "none"
											}
											className="sticky top-0 z-10 px-3 py-2 text-left text-[11px] font-medium uppercase tracking-[0.08em]"
										>
											{header.isPlaceholder ? null : header.column.getCanSort() &&
												enableSorting ? (
												<button
													type="button"
													onClick={header.column.getToggleSortingHandler()}
													className={`inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.08em] transition-colors hover:text-ink ${
														sorted ? "text-ink" : "text-dim"
													}`}
												>
													{flexRender(
														header.column.columnDef.header,
														header.getContext(),
													)}
													<Icon
														path={
															sorted === "desc"
																? mdiSortDescending
																: mdiSortAscending
														}
														size="0.75rem"
														className={`shrink-0 ${sorted ? "text-accent" : "opacity-40"}`}
													/>
												</button>
											) : (
												flexRender(
													header.column.columnDef.header,
													header.getContext(),
												)
											)}
										</th>
									);
								})}
							</tr>
						))}
					</thead>
					<tbody className="divide-y divide-seam">
						{loading && rows.length === 0 ? (
							<tr>
								<td colSpan={columnCount} className="px-3 py-8">
									<span className="flex items-center justify-center gap-2 text-xs text-dim">
										<Spinner size="sm" label="Loading rows" />
										Loading…
									</span>
								</td>
							</tr>
						) : rows.length === 0 ? (
							<>
								<tr>
									<td colSpan={columnCount} className="px-3 py-6 text-xs text-dim">
										{empty ?? "No rows."}
									</td>
								</tr>
								{[0, 1, 2].map((i) => (
									<tr key={i} aria-hidden="true">
										<td colSpan={columnCount} className="px-3 py-2">
											<span className="skeleton-breath block h-4 rounded-[var(--radius-control)] bg-raised" />
										</td>
									</tr>
								))}
							</>
						) : (
							rows.map((row) => (
								<tr
									key={row.id}
									tabIndex={onRowClick ? 0 : undefined}
									onClick={
										onRowClick
											? (event) => {
												// A control inside the row owns its own click.
												const target = event.target as HTMLElement;
												if (
													target.closest(
														"a,button,input,select,textarea,label",
													)
												)
													return;
												onRowClick(row.original);
											}
											: undefined
									}
									onKeyDown={
										onRowClick
											? (event) => {
												// A key pressed on a control inside the row is that
												// control's, not the row's (Enter on Open must not
												// also open the row).
												if (event.target !== event.currentTarget) return;
												if (
													event.key !== "Enter" &&
													event.key !== " "
												)
													return;
												event.preventDefault();
												onRowClick(row.original);
											}
											: undefined
									}
									style={
										row.getIsSelected()
											? {
													boxShadow:
														"inset 2px 0 0 var(--accent)",
												}
											: undefined
									}
									className={`transition-colors duration-[var(--duration-fast)] hover:bg-raised ${
										onRowClick ? "cursor-pointer" : ""
									}`}
								>
									{enableSelection && (
										<td className="h-10 w-8 px-3 py-2">
											<Checkbox
												aria-label={`Select row ${row.index + 1}`}
												checked={row.getIsSelected()}
												disabled={!row.getCanSelect()}
												onChange={row.getToggleSelectedHandler()}
											/>
										</td>
									)}
									{row.getVisibleCells().map((cell) => (
										<td key={cell.id} className="h-10 px-3 py-2">
											{flexRender(
												cell.column.columnDef.cell,
												cell.getContext(),
											)}
										</td>
									))}
								</tr>
							))
						)}
					</tbody>
				</table>
			</div>

			<div className="flex flex-wrap items-center justify-between gap-3 border-t border-seam px-3 py-2">
				<p className="text-xs text-dim">
					<span>
						{pageCount !== null
							? `Page ${pageIndex + 1} of ${Math.max(pageCount, 1)}`
							: `Page ${pageIndex + 1}`}
					</span>
					<span className="ml-2 font-mono">
						{rows.length === 0
							? "0 rows"
							: `${(pageIndex * pageSize + 1).toLocaleString()}–${(
									pageIndex * pageSize + rows.length
								).toLocaleString()}`}
					</span>
				</p>
				<div className="flex flex-wrap items-center gap-2">
					<label className="flex items-center gap-1 text-xs text-dim">
						Rows
						<select
							aria-label="Rows per page"
							value={pageSize}
							onChange={(e) =>
								table.setPagination({
									pageIndex: 0,
									pageSize: Number(e.target.value),
								})
							}
							className="h-7 rounded-[var(--radius-control)] border border-seam bg-inset px-1 text-xs text-ink"
						>
							{pageSizes.map((size) => (
								<option key={size} value={size}>
									{size}
								</option>
							))}
						</select>
					</label>
					<button
						type="button"
						onClick={() => goToPage(pageIndex - 1)}
						disabled={!canPrevious || loading}
						className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] border border-seam px-2 text-xs text-muted transition-colors hover:text-ink disabled:opacity-40"
					>
						<Icon path={mdiChevronLeft} size="0.75rem" className="shrink-0" />
						Previous
					</button>
					<button
						type="button"
						onClick={() => goToPage(pageIndex + 1)}
						disabled={!canNext || loading}
						className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] border border-seam px-2 text-xs text-muted transition-colors hover:text-ink disabled:opacity-40"
					>
						Next
						<Icon path={mdiChevronRight} size="0.75rem" className="shrink-0" />
					</button>
				</div>
			</div>

			{enableSelection && selectedCount > 0 && (
				<div
					role="status"
					className="slide-up-in plate fixed inset-x-4 bottom-20 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[var(--radius-panel)] border-seam-strong bg-panel px-4 py-2.5 shadow-[var(--float)] md:bottom-4"
				>
					<span className="font-mono text-sm text-ink tabular-nums">
						{selectedCount} selected
					</span>
					<button
						type="button"
						onClick={() => table.resetRowSelection()}
						className="text-xs font-medium text-accent hover:underline"
					>
						Clear selection
					</button>
				</div>
			)}

			<p role="status" aria-live="polite" className="sr-only">
				{announcement}
			</p>
		</div>
	);
}

export default DataTable;
