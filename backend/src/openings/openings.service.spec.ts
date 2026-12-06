import { OpeningsService } from './openings.service';

describe('OpeningsService', () => {
  let service: OpeningsService;

  beforeEach(() => {
    service = new OpeningsService();
  });

  it('detects the Italian Game', () => {
    const match = service.detect(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
    expect(match?.name).toBe('Italian Game');
  });

  it('detects the Najdorf', () => {
    const match = service.detect([
      'e4',
      'c5',
      'Nf3',
      'd6',
      'd4',
      'cxd4',
      'Nxd4',
      'Nf6',
      'Nc3',
      'a6',
    ]);
    expect(match?.name).toBe('Sicilian, Najdorf');
  });

  it('returns null for unknown sequences', () => {
    expect(service.detect(['f3', 'e5', 'g4'])).toBeNull();
  });

  it('validates SAN lines with chess.js', () => {
    expect(
      service.validateLine({ name: 'x', moves: 'e4 e5 Nf3 Nc6 Bb5' }),
    ).toBe(true);
    // Nf3→d5 is not a knight move; must throw inside chess.js.
    expect(service.validateLine({ name: 'x', moves: 'e4 e5 Nf3 Nc6 Nd5' })).toBe(
      false,
    );
  });
});
