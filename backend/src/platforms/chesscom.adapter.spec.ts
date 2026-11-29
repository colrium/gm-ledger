import { ChessComAdapter } from './chesscom.adapter';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' },
	});
}

describe('ChessComAdapter', () => {
	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('throws a clear error for an unknown user instead of an empty sync', async () => {
		const fetchMock = jest
			.spyOn(globalThis, 'fetch')
			.mockResolvedValue(jsonResponse({}, 404));

		await expect(
			new ChessComAdapter().fetchGames('nobody'),
		).rejects.toThrow('chess.com has no player "nobody"');
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][0]).toContain('/player/nobody');
	});

	it('imports games from the monthly archives for a real player', async () => {
		jest.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(jsonResponse({ username: 'bob' }))
			.mockResolvedValueOnce(
				jsonResponse({
					archives: [
						'https://api.chess.com/pub/player/bob/games/2026/11',
					],
				}),
			)
			.mockResolvedValueOnce(
				jsonResponse({
					games: [
						{
							url: 'https://www.chess.com/game/live/1',
							pgn: '1. e4 *',
							time_control: '600',
							time_class: 'rapid',
							rated: true,
							rules: 'chess',
							white: { username: 'bob', result: 'win' },
							black: { username: 'ann', result: 'resigned' },
							end_time: 1790000000,
						},
					],
				}),
			);

		const games = await new ChessComAdapter().fetchGames('Bob');

		expect(games).toHaveLength(1);
		expect(games[0]).toMatchObject({
			platform: 'CHESS_COM',
			whiteUsername: 'bob',
			result: 'WIN',
			endReason: 'resigned',
			variant: 'Standard',
		});
	});

	it("keeps the losing side's termination code", async () => {
		jest.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(jsonResponse({ username: 'bob' }))
			.mockResolvedValueOnce(
				jsonResponse({
					archives: [
						'https://api.chess.com/pub/player/bob/games/2026/11',
					],
				}),
			)
			.mockResolvedValueOnce(
				jsonResponse({
					games: [
						{
							url: 'https://www.chess.com/game/live/2',
							pgn: '1. e4 *',
							time_class: 'rapid',
							rules: 'chess',
							white: { username: 'bob', result: 'checkmated' },
							black: { username: 'ann', result: 'win' },
							end_time: 1790000000,
						},
						{
							url: 'https://www.chess.com/game/live/3',
							pgn: '1. e4 *',
							time_class: 'rapid',
							rules: 'chess',
							white: { username: 'bob', result: 'win' },
							black: { username: 'ann', result: 'timeout' },
							end_time: 1790000001,
						},
					],
				}),
			);

		const games = await new ChessComAdapter().fetchGames('bob');

		expect(games.map((g) => g.endReason)).toEqual([
			'timeout',
			'checkmated',
		]);
	});

	const archiveGame = (url: string, endTime: number) => ({
		url,
		pgn: '1. e4 *',
		time_class: 'rapid',
		rules: 'chess',
		white: { username: 'bob', result: 'win' },
		black: { username: 'ann', result: 'resigned' },
		end_time: endTime,
	});

	it('walks every archive when no max is given (full first import)', async () => {
		jest.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(jsonResponse({ username: 'bob' }))
			.mockResolvedValueOnce(
				jsonResponse({
					archives: [
						'https://api.chess.com/pub/player/bob/games/2026/10',
						'https://api.chess.com/pub/player/bob/games/2026/11',
					],
				}),
			)
			.mockResolvedValueOnce(
				jsonResponse({
					games: [
						archiveGame(
							'https://www.chess.com/game/live/1',
							1790000000,
						),
					],
				}),
			)
			.mockResolvedValueOnce(
				jsonResponse({
					games: [
						archiveGame(
							'https://www.chess.com/game/live/2',
							1792000000,
						),
					],
				}),
			);

		const games = await new ChessComAdapter().fetchGames('bob');

		// Both months are read, newest first: a first import is the whole archive.
		expect(games.map((g) => g.externalId)).toEqual([
			'https://www.chess.com/game/live/2',
			'https://www.chess.com/game/live/1',
		]);
	});

	it('stops early only when a caller explicitly caps the request', async () => {
		const fetchMock = jest
			.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(jsonResponse({ username: 'bob' }))
			.mockResolvedValueOnce(
				jsonResponse({
					archives: [
						'https://api.chess.com/pub/player/bob/games/2026/10',
						'https://api.chess.com/pub/player/bob/games/2026/11',
					],
				}),
			)
			.mockResolvedValueOnce(
				jsonResponse({
					games: [
						archiveGame(
							'https://www.chess.com/game/live/1',
							1790000000,
						),
						archiveGame(
							'https://www.chess.com/game/live/2',
							1792000000,
						),
					],
				}),
			);

		const games = await new ChessComAdapter().fetchGames('bob', { max: 1 });

		expect(games).toHaveLength(1);
		// The second archive was never requested.
		expect(fetchMock).toHaveBeenCalledTimes(3);
	});
});
