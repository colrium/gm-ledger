"use client";

import { useState } from "react";
import { notFound } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { mdiAccount, mdiChevronRight, mdiMagnify } from "@mdi/js";
import {
	Badge,
	Button,
	ChartFrame,
	Checkbox,
	DataTable,
	Drawer,
	DropdownMenu,
	EmptyState,
	Field,
	Figure,
	Input,
	Kbd,
	LeaderRow,
	LedgerRule,
	Modal,
	Panel,
	PanelBody,
	PanelHeader,
	ResultMark,
	SegmentedTicks,
	Select,
	SeveritySpine,
	Skeleton,
	StackedQueue,
	Switch,
	Tabs,
	TextArea,
	Tooltip,
	UiIcon,
	useToast,
} from "@/app/components/ui";

/**
 * Dev only component kit (M51). It exists to eyeball every primitive in both
 * themes. Production builds answer 404, and the route stays inside `(app)`,
 * so it is never public.
 */
interface KitRow {
	id: string;
	name: string;
	score: number;
}

const COLUMNS: ColumnDef<KitRow, unknown>[] = [
	{ accessorKey: "name", header: "Name" },
	{ accessorKey: "score", header: "Score" },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<Panel>
			<PanelHeader>{title}</PanelHeader>
			<PanelBody>{children}</PanelBody>
		</Panel>
	);
}

export default function KitPage() {
	const [tab, setTab] = useState("moves");
	const [on, setOn] = useState(true);
	const [checked, setChecked] = useState(true);
	const [modal, setModal] = useState(false);
	const [drawer, setDrawer] = useState(false);
	const toast = useToast();

	if (process.env.NODE_ENV === "production") {
		notFound();
	}

	return (
		<div className="mx-auto max-w-5xl space-y-8 px-4 py-8 md:px-6">
			<div>
				<h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
					Component kit
				</h1>
				<p className="mt-1 text-sm text-muted">
					Every primitive in the current theme. Toggle the theme from the
					rail to check the other one. Press <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd>{" "}
					for the command palette.
				</p>
			</div>

			<Section title="Buttons and icons">
				<div className="flex flex-wrap items-center gap-2">
					<Button variant="primary">Primary action</Button>
					<Button>Secondary</Button>
					<Button variant="ghost">Ghost</Button>
					<Button variant="danger">Danger</Button>
					<Button variant="primary" loading>
						Loading label stays
					</Button>
					<Button size="sm">Small</Button>
					<Tooltip label="Account settings">
						<UiIcon path={mdiAccount} size="1.25rem" className="text-accent" />
					</Tooltip>
					<DropdownMenu
						label="Menu"
						items={[
							{ label: "Search pages", icon: mdiMagnify, onSelect: () => toast("Search") },
							{ label: "Next", icon: mdiChevronRight, onSelect: () => toast("Next") },
						]}
					/>
				</div>
			</Section>

			<Section title="Inputs">
				<div className="grid gap-4 sm:grid-cols-2">
					<Field label="Text input" hint="Inset well, lift 0, accent ring on focus.">
						<Input placeholder="e4" className="font-mono" />
					</Field>
					<Field label="Select">
						<Select defaultValue="w">
							<option value="w">White</option>
							<option value="b">Black</option>
						</Select>
					</Field>
					<Field label="Text area (PGN)">
						<TextArea rows={2} placeholder="1. e4 e5" />
					</Field>
					<div className="space-y-3 pt-6">
						<label className="flex items-center gap-2 text-sm text-muted">
							<Checkbox
								checked={checked}
								onChange={(event) => setChecked(event.target.checked)}
							/>
							Checkbox row
						</label>
						<div className="flex items-center gap-3">
							<Switch checked={on} onCheckedChange={setOn} label="Sound" />
							<span className="text-sm text-muted">
								Switch {on ? "on" : "off"}
							</span>
						</div>
					</div>
				</div>
			</Section>

			<Section title="Badges, skeleton and empty state">
				<div className="space-y-4">
					<div className="flex flex-wrap gap-2">
						<Badge tone="neutral">Neutral</Badge>
						<Badge tone="accent">Accent</Badge>
						<Badge tone="best">Best</Badge>
						<Badge tone="inaccuracy">Sample</Badge>
						<Badge tone="blunder">Blunder</Badge>
					</div>
					<Skeleton className="h-4 w-2/3" />
					<EmptyState
						title="Nothing here yet"
						body="The empty state names the state, the cause and the one action."
						action={<Button size="sm">One action</Button>}
					/>
				</div>
			</Section>

			<Section title="Tabs">
				<Tabs
					activeId={tab}
					onChange={setTab}
					tabs={[
						{ id: "moves", label: "Moves", content: <p className="text-sm text-muted">Moves panel.</p> },
						{ id: "engine", label: "Engine", content: <p className="text-sm text-muted">Engine panel.</p> },
						{ id: "notes", label: "Notes", content: <p className="text-sm text-muted">Notes panel.</p> },
					]}
				/>
			</Section>

			<Section title="Table (kit sample rows, not player data)">
				<DataTable
					columns={COLUMNS}
					data={[
						{ id: "1", name: "Kit row one", score: 12 },
						{ id: "2", name: "Kit row two", score: 9 },
					]}
					label="Kit rows"
				/>
			</Section>

			<Section title="Signature components">
				<div className="space-y-6">
					<div>
						<LedgerRule />
						<p className="mt-2 flex items-baseline gap-3 text-sm text-muted">
							<ResultMark result="win" /> Win
							<ResultMark result="draw" /> Draw
							<ResultMark result="loss" /> Loss
						</p>
					</div>
					<div className="grid gap-6 sm:grid-cols-2">
						<Figure value={1284} unit="Elo" label="Rating" size="m" caption="One loud number per region." />
						<div className="space-y-2">
							<LeaderRow label="Blitz" value="1420" />
							<LeaderRow label="Rapid" value="1355" />
							<SegmentedTicks value={3} max={5} label="Three of five goals" />
						</div>
					</div>
					<ChartFrame
						title="Rating"
						unit="Elo"
						readout="2026-12-01 · 1420"
						caption="Direct labels live at the right end of a line."
					>
						<p className="text-sm text-muted">Plot area.</p>
					</ChartFrame>
					<SeveritySpine
						entries={[
							{ key: "a", severity: "blunder", content: <p className="text-sm">12. Qxf7 loses the thread.</p> },
							{ key: "b", severity: "best", content: <p className="text-sm">14. Nf3 keeps the position.</p> },
						]}
					/>
					<StackedQueue peek={[<p key="peek" className="p-5 text-sm text-muted">Next due card</p>]}>
						<div className="plate rounded-[var(--radius-panel)] p-5 text-sm">
							Current review card
						</div>
					</StackedQueue>
				</div>
			</Section>

			<Section title="Overlays">
				<div className="flex flex-wrap gap-2">
					<Button onClick={() => setModal(true)}>Open dialog</Button>
					<Button onClick={() => setDrawer(true)}>Open drawer</Button>
					<Button
						onClick={() => toast("Saved locally. This fact came from the kit.", "success")}
					>
						Push a toast
					</Button>
				</div>
			</Section>

			<Modal open={modal} title="Kit dialog" onClose={() => setModal(false)}>
				<p>Dialogs sit on the float elevation with a surface radius.</p>
			</Modal>
			<Drawer open={drawer} title="Kit drawer" onClose={() => setDrawer(false)}>
				<p className="text-sm text-muted">Drawer body copy.</p>
			</Drawer>
		</div>
	);
}
