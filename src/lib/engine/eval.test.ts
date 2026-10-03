import { describe, expect, it } from 'vitest';
import {
	describeScore,
	formatScore,
	fromPov,
	judgeMove,
	scoreToNumber,
	toWhitePov,
	winProbability
} from './eval';

describe('toWhitePov', () => {
	it('keeps the sign when White is to move', () => {
		expect(toWhitePov({ scoreCp: 35, scoreMate: null }, 'w')).toEqual({ cp: 35, mate: null });
	});

	it('flips the sign when Black is to move', () => {
		expect(toWhitePov({ scoreCp: 35, scoreMate: null }, 'b')).toEqual({ cp: -35, mate: null });
		expect(toWhitePov({ scoreCp: null, scoreMate: 3 }, 'b')).toEqual({ cp: null, mate: -3 });
	});
});

describe('formatScore / describeScore', () => {
	it('formats centipawns in pawns with a sign', () => {
		expect(formatScore({ cp: 35, mate: null })).toBe('+0.35');
		expect(formatScore({ cp: -120, mate: null })).toBe('-1.20');
		expect(formatScore({ cp: 0, mate: null })).toBe('0.00');
	});

	it('formats mates', () => {
		expect(formatScore({ cp: null, mate: 3 })).toBe('M3');
		expect(formatScore({ cp: null, mate: -2 })).toBe('-M2');
	});

	it('describes positions in words', () => {
		expect(describeScore({ cp: 10, mate: null })).toBe('roughly equal');
		expect(describeScore({ cp: -250, mate: null })).toContain('Black is clearly better');
		expect(describeScore({ cp: null, mate: 4 })).toBe('White has a forced mate in 4');
	});
});

describe('scoreToNumber and fromPov', () => {
	it('ranks mates above any centipawn score, shorter mates higher', () => {
		const m1 = scoreToNumber({ cp: null, mate: 1 })!;
		const m5 = scoreToNumber({ cp: null, mate: 5 })!;
		const big = scoreToNumber({ cp: 5000, mate: null })!;
		expect(m1).toBeGreaterThan(m5);
		expect(m5).toBeGreaterThan(big);
		expect(scoreToNumber({ cp: null, mate: -1 })!).toBeLessThan(scoreToNumber({ cp: null, mate: -5 })!);
	});

	it('flips to the student perspective', () => {
		expect(fromPov({ cp: 80, mate: null }, 'b')).toEqual({ cp: -80, mate: null });
		expect(fromPov({ cp: 80, mate: null }, 'w')).toEqual({ cp: 80, mate: null });
	});
});

describe('winProbability', () => {
	it('is symmetric around 50%', () => {
		expect(winProbability({ cp: 0, mate: null })).toBeCloseTo(50);
		const up = winProbability({ cp: 200, mate: null });
		const down = winProbability({ cp: -200, mate: null });
		expect(up + down).toBeCloseTo(100);
		expect(up).toBeGreaterThan(60);
	});

	it('clamps mates to the extremes', () => {
		expect(winProbability({ cp: null, mate: 2 })).toBe(100);
		expect(winProbability({ cp: null, mate: -2 })).toBe(0);
	});
});

describe('judgeMove', () => {
	const equal = { cp: 0, mate: null };

	it('labels the engine move as best regardless of eval noise', () => {
		const result = judgeMove(equal, { cp: -15, mate: null }, 'w', { isEngineBest: true });
		expect(result.quality).toBe('best');
	});

	it('grades slips in an equal position like lichess', () => {
		expect(judgeMove(equal, { cp: -30, mate: null }, 'w').quality).toBe('good');
		const onePawn = judgeMove(equal, { cp: -100, mate: null }, 'w');
		expect(onePawn.quality).toBe('inaccuracy');
		expect(onePawn.cpLoss).toBe(100);
		expect(judgeMove(equal, { cp: -160, mate: null }, 'w').quality).toBe('mistake');
		expect(judgeMove(equal, { cp: -220, mate: null }, 'w').quality).toBe('blunder');
	});

	it('grades a three-pawn drop as a blunder', () => {
		expect(judgeMove(equal, { cp: -300, mate: null }, 'w').quality).toBe('blunder');
	});

	it('uses the mover perspective for Black', () => {
		// Black moves and the eval goes from 0 to +100 (good for White): Black slipped.
		const result = judgeMove(equal, { cp: 100, mate: null }, 'b');
		expect(result.quality).toBe('inaccuracy');
		expect(result.cpLoss).toBe(100);

		// Black moves and the eval goes from 0 to -100 (good for Black): nothing lost.
		expect(judgeMove(equal, { cp: -100, mate: null }, 'b').quality).toBe('excellent');
	});

	it('does not punish a small slip in a completely winning position', () => {
		const result = judgeMove({ cp: 900, mate: null }, { cp: 800, mate: null }, 'w');
		expect(['best', 'excellent', 'good']).toContain(result.quality);
	});

	it('treats throwing away a forced mate as a blunder', () => {
		const result = judgeMove({ cp: null, mate: 2 }, { cp: 50, mate: null }, 'w');
		expect(result.quality).toBe('blunder');
	});

	it('handles missing evaluations gracefully', () => {
		const result = judgeMove(null, null, 'w');
		expect(result.cpLoss).toBeNull();
		expect(result.quality).toBe('excellent');
	});
});
