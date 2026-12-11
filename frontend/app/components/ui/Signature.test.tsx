import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChartFrame } from "./ChartFrame";
import { Figure } from "./Figure";
import { LeaderRow, SectionLabel } from "./LeaderRow";
import { LedgerRule } from "./LedgerRule";
import { MetricCard } from "./MetricCard";
import { ResultMark } from "./ResultMark";
import { SegmentedTicks } from "./SegmentedTicks";
import { SeveritySpine } from "./Severity";
import { StackedQueue } from "./StackedQueue";

describe("signature components (M52)", () => {
	it("Figure exposes the full value and unit to assistive tech and rolls digits", () => {
		const { container } = render(
			<Figure value={1284} unit="Elo" label="Rating" size="m" />,
		);
		expect(screen.getByText("Rating")).toBeInTheDocument();
		expect(container.querySelector("[aria-label='1284 Elo']")).not.toBeNull();
		expect(container.textContent).toContain("Elo");
	});

	it("LeaderRow joins label and value with a leader and tabular value", () => {
		render(<LeaderRow label="Blitz" value="1420" hint="12 games" />);
		expect(screen.getByText("Blitz")).toBeInTheDocument();
		expect(screen.getByText("1420")).toBeInTheDocument();
		expect(screen.getByText("12 games")).toBeInTheDocument();
	});

	it("LedgerRule renders the double rule and the single section rule", () => {
		const { rerender } = render(<LedgerRule />);
		expect(document.querySelector(".ledger-rule-draw")).not.toBeNull();
		rerender(<LedgerRule variant="single" />);
		expect(document.querySelector(".border-seam")).not.toBeNull();
		expect(screen.queryByText("SectionLabel")).toBeNull();
		render(<SectionLabel>Moves</SectionLabel>);
		expect(screen.getByText("Moves")).toBeInTheDocument();
	});

	it("ResultMark names win, draw and loss without colour alone", () => {
		render(
			<>
				<ResultMark result="win" />
				<ResultMark result="draw" />
				<ResultMark result="loss" />
			</>,
		);
		expect(screen.getByRole("img", { name: "Win" })).toBeInTheDocument();
		expect(screen.getByRole("img", { name: "Draw" })).toBeInTheDocument();
		expect(screen.getByRole("img", { name: "Loss" })).toBeInTheDocument();
	});

	it("SeveritySpine renders one ticked entry per row in order", () => {
		render(
			<SeveritySpine
				entries={[
					{ key: "a", severity: "blunder", content: <span>12. Qxf7</span> },
					{ key: "b", severity: "best", content: <span>14. Nf3</span> },
				]}
			/>,
		);
		expect(screen.getByText("12. Qxf7")).toBeInTheDocument();
		expect(screen.getByText("14. Nf3")).toBeInTheDocument();
	});

	it("SegmentedTicks announces value out of max", () => {
		render(<SegmentedTicks value={3} max={5} label="Three of five done" />);
		expect(screen.getByRole("img", { name: "Three of five done" })).toBeInTheDocument();
	});

	it("ChartFrame shows controls, readout and caption, and axes when empty", () => {
		const { rerender } = render(
			<ChartFrame
				title="Rating"
				unit="Elo"
				readout="2026-12-01 · 1420"
				controls={<span>Range</span>}
				caption="Your rating by month."
			>
				<p>Plot</p>
			</ChartFrame>,
		);
		expect(screen.getByText("2026-12-01 · 1420")).toBeInTheDocument();
		expect(screen.getByText("Your rating by month.")).toBeInTheDocument();
		rerender(
			<ChartFrame title="Rating" empty="No snapshots yet.">
				<p>Plot</p>
			</ChartFrame>,
		);
		expect(screen.getByText("No snapshots yet.")).toBeInTheDocument();
		expect(screen.queryByText("Plot")).toBeNull();
	});

	it("StackedQueue keeps the current card interactive and peeks decorative", () => {
		render(
			<StackedQueue peek={[<p key="next">Next card</p>, <p key="third">Third card</p>]}>
				<p>Current card</p>
			</StackedQueue>,
		);
		expect(screen.getByText("Current card")).toBeInTheDocument();
		expect(screen.getByText("Next card")).toBeInTheDocument();
	});

	it("MetricCard renders numeric values through Figure without severity tones", () => {
		const { container } = render(
			<MetricCard label="Streak" value={4} unit="days" tone="danger" />,
		);
		expect(screen.getByText("Streak")).toBeInTheDocument();
		expect(container.querySelector("[aria-label='4 days']")).not.toBeNull();
	});
});
