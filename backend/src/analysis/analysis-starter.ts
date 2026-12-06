/**
 * Narrow seam between the socket gateway and the analysis service.
 *
 * The gateway needs to start runs, and the service needs to emit progress, so a
 * direct class-to-class import would be a runtime cycle between the two files.
 * The gateway depends on this token instead; AnalysisModule binds it to the
 * real service with `useExisting` (one instance, no duplicate queue state).
 */
export const ANALYSIS_STARTER = Symbol('ANALYSIS_STARTER');

export interface AnalysisStarter {
	start(
		gameId: string,
		depth?: number,
		userId?: string,
	): Promise<{ status: string }>;
}
