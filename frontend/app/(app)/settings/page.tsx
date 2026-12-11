"use client";

import { UiIcon as Icon } from "@/app/components/ui/UiIcon";
import {
	mdiWeatherNight,
	mdiWeatherSunny,
} from "@mdi/js";
import { AccountPanel } from "@/app/components/settings/AccountPanel";
import { PlatformConnect } from "@/app/components/settings/PlatformConnect";
import { useAutoResync } from "@/app/hooks/useAutoResync";
import { useBackendHealth } from "@/app/hooks/useBackendHealth";
import { useMoveSounds } from "@/app/hooks/useMoveSounds";
import { useTheme } from "@/app/hooks/useTheme";
import { playMoveSound } from "@/app/lib/moveSound";
import { useLinkedAccounts } from "@/app/store/accountStore";
import {
	PageTitle,
	Panel,
	PanelBody,
	SectionLabel,
	Switch,
} from "@/app/components/ui";

const SECTIONS = [
	{ id: "account", label: "Account" },
	{ id: "connections", label: "Connections" },
	{ id: "preferences", label: "Preferences" },
	{ id: "backend", label: "Backend" },
];

/** One setting as a ruled row: label and detail left, control right. */
function SettingRow({
	title,
	detail,
	children,
}: {
	title: string;
	detail: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
			<div className="min-w-0 max-w-[52ch]">
				<p className="text-sm font-medium text-ink">{title}</p>
				<p className="mt-0.5 text-xs leading-relaxed text-muted">{detail}</p>
			</div>
			{children}
		</div>
	);
}

/**
 * Settings: a left sub-nav and one ruled sheet of preference sections (M62).
 * The account and connection forms keep their own plates because they carry
 * multi-row forms; every preference is a leader style row with its control
 * on the right.
 */
export default function SettingsPage() {
	const [theme, setTheme] = useTheme();
	const [moveSounds, setMoveSounds] = useMoveSounds();
	const [autoResync, setAutoResync] = useAutoResync();
	const health = useBackendHealth();
	const accounts = useLinkedAccounts();

	return (
		<div className="mx-auto w-full max-w-[1040px] px-4 py-6 sm:px-6">
			<PageTitle
				title="Settings"
				description="Accounts, connection, sound and appearance."
			/>

			<div className="mt-8 grid gap-8 lg:grid-cols-[180px_minmax(0,1fr)] lg:items-start">
				<nav
					aria-label="Settings sections"
					className="sticky top-20 hidden flex-col gap-1 lg:flex"
				>
					{SECTIONS.map((section) => (
						<a
							key={section.id}
							href={`#${section.id}`}
							className="rounded-[var(--radius-control)] px-3 py-2 text-sm text-muted transition-colors hover:bg-raised hover:text-ink"
						>
							{section.label}
						</a>
					))}
				</nav>

				<div className="flex min-w-0 flex-col gap-8">
					<div id="account">
						<AccountPanel />
					</div>

					<div id="connections">
						<PlatformConnect />
					</div>

					<Panel>
						<PanelBody className="flex flex-col gap-6">
							<section id="preferences" className="flex flex-col gap-4">
								<SectionLabel>Library</SectionLabel>
								<SettingRow
									title="Auto-resync"
									detail="Sync connected accounts when you open the library or press Refresh. Off by default; the first import of a large archive can take a while."
								>
									<Switch
										checked={autoResync}
										onCheckedChange={setAutoResync}
										label="Auto-resync"
									/>
								</SettingRow>
							</section>

							<div className="border-t border-seam" aria-hidden="true" />

							<section className="flex flex-col gap-4">
								<SectionLabel>Sound</SectionLabel>
								<SettingRow
									title="Move sounds"
									detail="WAV effects for moves, captures, checks, games and puzzles. Applies across play, bot games and puzzles."
								>
									<Switch
										checked={moveSounds}
										onCheckedChange={(enabled) => {
											setMoveSounds(enabled);
											// Turning it on previews the sound, so the toggle is audible.
											if (enabled) playMoveSound();
										}}
										label="Move sounds"
									/>
								</SettingRow>
							</section>

							<div className="border-t border-seam" aria-hidden="true" />

							<section className="flex flex-col gap-4">
								<SectionLabel>Appearance</SectionLabel>
								<SettingRow
									title={`${theme === "dark" ? "Dark" : "Light"} theme`}
									detail="Dark is the default. Light is a fully specified second theme, not an inversion."
								>
									<div
										role="group"
										aria-label="Theme"
										className="flex gap-1 rounded-[var(--radius-control)] border border-seam bg-inset p-1 shadow-[var(--lift-0)]"
									>
										{(["dark", "light"] as const).map((mode) => {
											const active = theme === mode;
											return (
												<button
													key={mode}
													type="button"
													aria-pressed={active}
													onClick={() => setTheme(mode)}
													className={`flex h-8 items-center gap-1.5 rounded-[var(--radius-tight)] px-3 text-[13px] font-medium capitalize transition-colors duration-[var(--duration-fast)] ${
														active
															? "bg-raised text-ink shadow-[var(--lift-1)]"
															: "text-muted hover:text-ink"
													}`}
												>
													<Icon
														path={mode === "dark" ? mdiWeatherNight : mdiWeatherSunny}
														size="0.875rem"
														className="shrink-0"
													/>
													{mode}
												</button>
											);
										})}
									</div>
								</SettingRow>
							</section>

							<div className="border-t border-seam" aria-hidden="true" />

							<section id="backend" className="flex flex-col gap-4">
								<SectionLabel>Backend</SectionLabel>
								<SettingRow
									title="Engine service"
									detail={
										health === "online"
											? "Reachable: Stockfish analysis will run."
											: health === "checking"
												? "Checking…"
												: "Unreachable. Boards, PGN import and position loading all still work."
									}
								>
									<span className="font-mono text-sm text-ink tabular-nums">
										{health === "online"
											? "Online"
											: health === "checking"
												? "Checking"
												: "Offline"}
									</span>
								</SettingRow>
								<SettingRow
									title="Linked accounts"
									detail="Accounts connected for game import."
								>
									<span className="font-mono text-sm text-ink tabular-nums">
										{accounts.length}
									</span>
								</SettingRow>
							</section>
						</PanelBody>
					</Panel>
				</div>
			</div>
		</div>
	);
}
