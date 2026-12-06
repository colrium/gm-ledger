"use client";

import Icon from "@mdi/react";
import {
	mdiVolumeHigh,
	mdiVolumeOff,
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
import { PageTitle, Panel, PanelBody, PanelHeader } from "@/app/components/ui";

/**
 * Settings: what GML is connected to, what it is talking to, and how it looks.
 * Appearance is a real second theme here, not a hidden preference.
 */
export default function SettingsPage() {
	const [theme, setTheme] = useTheme();
	const [moveSounds, setMoveSounds] = useMoveSounds();
	const [autoResync, setAutoResync] = useAutoResync();
	const health = useBackendHealth();
	const accounts = useLinkedAccounts();

	return (
		<div className="mx-auto flex w-full max-w-[820px] flex-col gap-6 px-4 py-6 sm:px-6">
			<PageTitle
				title="Settings"
				description="Accounts, connection, sound and appearance."
			/>

			<AccountPanel />

			<PlatformConnect />

			<Panel>
				<PanelHeader>Library</PanelHeader>
				<PanelBody>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div>
							<p className="text-sm font-medium text-ink">Auto-resync</p>
							<p className="text-xs text-muted">
								Sync connected accounts when you open the library or press
								Refresh. Off by default; the first import of a large archive
								can take a while.
							</p>
						</div>
						<div
							role="group"
							aria-label="Auto-resync"
							className="flex overflow-hidden rounded-[3px] border border-seam"
						>
							{([true, false] as const).map((enabled, i) => (
								<button
									key={String(enabled)}
									type="button"
									aria-pressed={autoResync === enabled}
									onClick={() => setAutoResync(enabled)}
									className={`flex h-8 items-center gap-1.5 px-3 text-sm font-medium transition-colors ${
										i > 0 ? "border-l border-seam" : ""
									} ${
										autoResync === enabled
											? "bg-accent text-accent-ink"
											: "bg-raised text-muted hover:text-ink"
									}`}
								>
									{enabled ? "On" : "Off"}
								</button>
							))}
						</div>
					</div>
				</PanelBody>
			</Panel>

			<Panel>
				<PanelHeader>Sound</PanelHeader>
				<PanelBody>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div>
							<p className="text-sm font-medium text-ink">Move sounds</p>
							<p className="text-xs text-muted">
								WAV effects for moves, captures, checks, games and puzzles.
								Applies across play, bot games and puzzles.
							</p>
						</div>
						<div
							role="group"
							aria-label="Move sounds"
							className="flex overflow-hidden rounded-[3px] border border-seam"
						>
							{([true, false] as const).map((enabled, i) => (
								<button
									key={String(enabled)}
									type="button"
									aria-pressed={moveSounds === enabled}
									onClick={() => {
										setMoveSounds(enabled);
										// Turning it on previews the sound, so the toggle is audible.
										if (enabled) playMoveSound();
									}}
									className={`flex h-8 items-center gap-1.5 px-3 text-sm font-medium transition-colors ${
										i > 0 ? "border-l border-seam" : ""
									} ${
										moveSounds === enabled
											? "bg-accent text-accent-ink"
											: "bg-raised text-muted hover:text-ink"
									}`}
								>
									<Icon
										path={enabled ? mdiVolumeHigh : mdiVolumeOff}
										size="0.875rem"
										className="shrink-0"
									/>
									{enabled ? "On" : "Off"}
								</button>
							))}
						</div>
					</div>
				</PanelBody>
			</Panel>

			<Panel>
				<PanelHeader>Appearance</PanelHeader>
				<PanelBody>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div>
							<p className="text-sm font-medium text-ink">
								{theme === "dark" ? "Dark" : "Light"} theme
							</p>
							<p className="text-xs text-muted">
								Dark is the default. Light is a fully specified second theme,
								not an inversion.
							</p>
						</div>
						<div
							role="group"
							aria-label="Theme"
							className="flex overflow-hidden rounded-[3px] border border-seam"
						>
							{(["dark", "light"] as const).map((mode, i) => {
								const active = theme === mode;
								return (
									<button
										key={mode}
										type="button"
										aria-pressed={active}
										onClick={() => setTheme(mode)}
										className={`flex h-8 items-center gap-1.5 px-3 text-sm font-medium capitalize transition-colors ${
											i > 0 ? "border-l border-seam" : ""
										} ${
											active
												? "bg-accent text-accent-ink"
												: "bg-raised text-muted hover:text-ink"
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
					</div>
				</PanelBody>
			</Panel>

			<Panel>
				<PanelHeader>Backend</PanelHeader>
				<PanelBody>
					<dl className="divide-y divide-seam border-y border-seam">
						<div className="flex items-center justify-between py-2">
							<dt className="text-xs text-dim">Engine service</dt>
							<dd className="text-xs text-muted">
								{health === "online"
									? "Reachable: Stockfish analysis will run."
									: health === "checking"
										? "Checking…"
										: "Unreachable. Boards, PGN import and position loading all still work."}
							</dd>
						</div>
						<div className="flex items-center justify-between py-2">
							<dt className="text-xs text-dim">Linked accounts</dt>
							<dd className="font-mono text-xs text-muted">{accounts.length}</dd>
						</div>
					</dl>
				</PanelBody>
			</Panel>
		</div>
	);
}
