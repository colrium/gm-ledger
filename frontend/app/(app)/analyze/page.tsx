import { AnalyzeView } from "./AnalyzeView";

/**
 * The game id is read on the server, so `/analyze?gameId=...` works on a hard
 * load, a reload, and a shared link. The view itself is a client component
 * because it drives the store and the engine.
 */
export default async function AnalyzePage({
	searchParams,
}: {
	searchParams: Promise<{ gameId?: string | string[] }>;
}) {
	const params = await searchParams;
	const gameId =
		typeof params.gameId === "string" ? params.gameId : null;

	return (
		<div className="mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6">
			<h1 className="sr-only">Analyze</h1>
			<AnalyzeView gameId={gameId} />
		</div>
	);
}
