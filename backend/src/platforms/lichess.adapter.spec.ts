import { InvalidLichessTokenError, LichessAdapter } from './lichess.adapter';
import { UnknownPlatformUserError } from './platforms.types';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('LichessAdapter.validateToken', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('resolves the token owner id for a valid token', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ id: 'bob', username: 'Bob' }));

    await expect(new LichessAdapter().validateToken('good-token')).resolves.toBe(
      'bob',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://lichess.org/api/account',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer good-token',
        }) as unknown,
      }),
    );
  });

  it('rejects a token Lichess refuses', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, 401));

    await expect(
      new LichessAdapter().validateToken('bad-token'),
    ).rejects.toBeInstanceOf(InvalidLichessTokenError);
  });

  it('reports an unknown Lichess user as an unknown player', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, 404));

    await expect(new LichessAdapter().fetchGames('nobody')).rejects.toBeInstanceOf(
      UnknownPlatformUserError,
    );
  });

  it('surfaces a Lichess outage as a plain error, not a rejected token', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, 503));

    await expect(
      new LichessAdapter().validateToken('some-token'),
    ).rejects.toThrow('Lichess account check failed (503)');
  });
});
