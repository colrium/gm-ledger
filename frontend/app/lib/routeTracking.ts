/**
 * The App Router has no route-change callback, so the shell records each
 * rendered pathname here. `recordPathname` is idempotent: repeated renders of
 * the same route (and React's double render in development) do not count as
 * entries. A direct load starts with no previous route, so it is not a change.
 */
let currentPath: string | null = null;
let previousPath: string | null = null;
let libraryEntries = 0;

export function recordPathname(pathname: string): void {
	if (pathname === currentPath) return;
	previousPath = currentPath;
	currentPath = pathname;
	if (
		pathname === "/library" &&
		previousPath !== null &&
		previousPath !== "/library"
	) {
		libraryEntries += 1;
	}
}

/** How many client-side navigations into the library have happened. */
export function libraryEntryCount(): number {
	return libraryEntries;
}

/** Test-only reset so each test starts without route history. */
export function resetRouteTracking(): void {
	currentPath = null;
	previousPath = null;
	libraryEntries = 0;
}
