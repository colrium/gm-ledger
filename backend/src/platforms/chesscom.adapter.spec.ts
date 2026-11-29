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

    await expect(new ChessComAdapter().fetchGames('nobody')).rejects.toThrow(
      'chess.com has no player "nobody"',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/player/nobody');
  });

  it('imports games from the monthly archives for a real player', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ username: 'bob' }))
      .mockResolvedValueOnce(
        jsonResponse({
          archives: ['https://api.chess.com/pub/player/bob/games/2026/11'],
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
      variant: 'Standard',
    });
  });
});
