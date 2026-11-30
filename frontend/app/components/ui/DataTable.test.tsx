import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "./DataTable";

interface Row {
	id: string;
	name: string;
	score: number;
}

const COLUMNS: ColumnDef<Row, unknown>[] = [
	{ accessorKey: "name", header: "Name" },
	{ accessorKey: "score", header: "Score" },
];

function rows(count: number): Row[] {
	return Array.from({ length: count }, (_, i) => ({
		id: `row-${i}`,
		name: `Player ${String(i + 1).padStart(2, "0")}`,
		score: count - i,
	}));
}

function bodyRows(): HTMLElement[] {
	return [...document.querySelectorAll("tbody tr")] as HTMLElement[];
}

describe("DataTable", () => {
	it("paginates client-side at 20 rows by default", async () => {
		const user = userEvent.setup();
		render(
			<DataTable
				columns={COLUMNS}
				data={rows(45)}
				label="Players"
				enableSorting
			/>,
		);

		expect(bodyRows()).toHaveLength(20);
		expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
		expect(screen.getByText("Player 01")).toBeInTheDocument();
		expect(screen.queryByText("Player 21")).not.toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: /next/i }));

		expect(bodyRows()).toHaveLength(20);
		expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
		expect(screen.getByText("Player 21")).toBeInTheDocument();
		expect(screen.queryByText("Player 01")).not.toBeInTheDocument();
	});

	it("sorts by a sortable column and exposes aria-sort", async () => {
		const user = userEvent.setup();
		render(
			<DataTable
				columns={COLUMNS}
				data={rows(3)}
				label="Players"
				enableSorting
			/>,
		);

		await user.click(screen.getByRole("button", { name: "Name" }));

		expect(screen.getAllByRole("columnheader")[0]).toHaveAttribute(
			"aria-sort",
			"ascending",
		);
		expect(bodyRows()[0]).toHaveTextContent("Player 01");

		await user.click(screen.getByRole("button", { name: "Name" }));
		expect(screen.getAllByRole("columnheader")[0]).toHaveAttribute(
			"aria-sort",
			"descending",
		);
		expect(bodyRows()[0]).toHaveTextContent("Player 03");
	});

	it("selects rows and reports the count", async () => {
		const user = userEvent.setup();
		render(
			<DataTable
				columns={COLUMNS}
				data={rows(3)}
				label="Players"
				enableSelection
				getRowId={(row) => row.id}
			/>,
		);

		await user.click(screen.getByLabelText("Select row 1"));
		expect(screen.getByText("1 selected")).toBeInTheDocument();

		await user.click(screen.getByLabelText("Select all rows on this page"));
		expect(screen.getByText("3 selected")).toBeInTheDocument();
	});

	it("shows the loading state and the caller's empty state", () => {
		const { rerender } = render(
			<DataTable columns={COLUMNS} data={[]} label="Players" loading />,
		);

		expect(screen.getByText("Loading…")).toBeInTheDocument();
		expect(document.querySelector("table")).toHaveAttribute(
			"aria-busy",
			"true",
		);

		rerender(
			<DataTable
				columns={COLUMNS}
				data={[]}
				label="Players"
				empty={<span>Nothing imported yet.</span>}
			/>,
		);
		expect(screen.getByText("Nothing imported yet.")).toBeInTheDocument();
	});

	it("never slices manual-mode data and defers navigation to the caller", async () => {
		const user = userEvent.setup();
		let state = { pageIndex: 0, pageSize: 20 };
		const onChange = (updater: unknown) => {
			const next =
				typeof updater === "function"
					? (updater as (old: typeof state) => typeof state)(state)
					: (updater as typeof state);
			state = next;
			rerender(
				<DataTable
					columns={COLUMNS}
					data={rows(25)}
					label="Players"
					pagination={{
						mode: "manual",
						state,
						pageCount: null,
						canNext: true,
						onPaginationChange: onChange,
					}}
				/>,
			);
		};

		const { rerender } = render(
			<DataTable
				columns={COLUMNS}
				data={rows(25)}
				label="Players"
				pagination={{
					mode: "manual",
					state,
					pageCount: null,
					canNext: true,
					onPaginationChange: onChange,
				}}
			/>,
		);

		// All 25 supplied rows render: the table does not slice a server page.
		expect(bodyRows()).toHaveLength(25);
		expect(screen.getByText("Page 1")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: /next/i }));
		expect(state.pageIndex).toBe(1);
		expect(screen.getByText("Page 2")).toBeInTheDocument();
	});

	it("filters the loaded rows with the built-in search", async () => {
		const user = userEvent.setup();
		render(
			<DataTable
				columns={COLUMNS}
				data={rows(30)}
				label="Players"
				enableClientSearch
				searchPlaceholder="Search players"
			/>,
		);

		await user.type(screen.getByLabelText("Search table"), "Player 25");

		expect(bodyRows()).toHaveLength(1);
		expect(screen.getByText("Player 25")).toBeInTheDocument();
	});
});
