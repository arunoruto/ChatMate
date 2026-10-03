import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { EngineAnalyzeResponse } from '$lib/engine/client';
import {
	analysePosition,
	buildCoachContext,
	buildMoveReview,
	computeMaterial,
	detectPhase,
	findHangingPieces,
	formatHistory,
	pvToSan,
	renderCompactContext,
	renderContext,
	summariseEngine,
	uciToSan
} from './context';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// After 1.e4 e5 2.Nf3 Nc6 3.Bb5 (Ruy Lopez), Black to move.
const RUY = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';

function analysis(fen: string, lines: Array<{ pv: string[]; cp: number }>, depth = 14): EngineAnalyzeResponse {
	return {
		fen,
		bestMove: lines[0]?.pv[0] ?? null,
		depth,
		scoreCp: lines[0]?.cp ?? null,
		scoreMate: null,
		pv: lines[0]?.pv ?? [],
		lines: lines.map((line, index) => ({
			multipv: index + 1,
			depth,
			scoreCp: line.cp,
			scoreMate: null,
			pv: line.pv
		})),
		raw: []
	};
}

describe('SAN conversion', () => {
	it('converts a single UCI move', () => {
		expect(uciToSan(START, 'g1f3')).toBe('Nf3');
		expect(uciToSan(START, 'e2e4')).toBe('e4');
		expect(uciToSan(START, 'e2e5')).toBeNull();
	});

	it('numbers a principal variation correctly for White and Black', () => {
		expect(pvToSan(START, ['e2e4', 'e7e5', 'g1f3'])).toBe('1.e4 e5 2.Nf3');
		expect(pvToSan(RUY, ['a7a6', 'b5a4', 'g8f6'])).toBe('3...a6 4.Ba4 Nf6');
	});

	it('stops at the first illegal move instead of throwing', () => {
		expect(pvToSan(START, ['e2e4', 'e7e5', 'zz99'])).toBe('1.e4 e5');
	});

	it('formats history with move numbers and truncation', () => {
		expect(formatHistory([])).toBe('(start position)');
		expect(formatHistory(['e4', 'e5', 'Nf3'])).toBe('1.e4 e5 2.Nf3');
		expect(formatHistory(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'], 1)).toBe('... 3.Bb5');
	});
});

describe('position facts', () => {
	it('computes material and phase', () => {
		const chess = new Chess(START);
		expect(computeMaterial(chess)).toMatchObject({ white: 39, black: 39, balance: 0 });
		expect(detectPhase(chess)).toBe('opening');

		const endgame = new Chess('8/8/4k3/8/8/4K3/4P3/8 w - - 0 1');
		expect(detectPhase(endgame)).toBe('endgame');
		expect(computeMaterial(endgame).text).toContain('White is up 1 point');
	});

	it('finds an undefended attacked piece', () => {
		// White knight on e5 attacked by the d6 pawn, nothing defends it.
		const chess = new Chess('4k3/8/3p4/4N3/8/8/8/4K3 w - - 0 1');
		const hanging = findHangingPieces(chess);
		expect(hanging).toHaveLength(1);
		expect(hanging[0]).toMatchObject({ square: 'e5', piece: 'n', color: 'w', reason: 'undefended' });
		expect(hanging[0].attackerDescriptions).toEqual(['pawn on d6']);
	});

	it('flags a defended piece attacked by something cheaper', () => {
		// Black queen on d5 defended by the king but attacked by the c4 pawn.
		const chess = new Chess('8/8/8/3q4/2P1k3/8/8/4K3 b - - 0 1');
		const hanging = findHangingPieces(chess);
		expect(hanging.some((piece) => piece.square === 'd5' && piece.reason === 'attacked-by-lesser')).toBe(true);
	});

	it('describes the full position', () => {
		const facts = analysePosition(RUY)!;
		expect(facts.turn).toBe('b');
		expect(facts.moveNumber).toBe(3);
		expect(facts.pieces.white).toContain('Bishops b5 c1');
		expect(facts.castling.white).toBe('both sides');
		expect(facts.gameOver).toBeNull();
	});
});

describe('engine summary and move review', () => {
	it('converts engine lines into SAN with White-POV scores', () => {
		const summary = summariseEngine(
			analysis(RUY, [
				{ pv: ['a7a6', 'b5a4'], cp: 20 },
				{ pv: ['g8f6', 'e1g1'], cp: 25 }
			])
		)!;
		// Black to move, so +20 for Black becomes -0.20 from White's side.
		expect(summary.lines[0]).toMatchObject({ rank: 1, firstMoveSan: 'a6', san: '3...a6 4.Ba4' });
		expect(summary.lines[0].score).toEqual({ cp: -20, mate: null });
	});

	it('marks the engine move as best', () => {
		const before = analysis(START, [
			{ pv: ['e2e4', 'e7e5'], cp: 30 },
			{ pv: ['d2d4', 'd7d5'], cp: 28 }
		]);
		const after = analysis('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', [
			{ pv: ['e7e5'], cp: -30 }
		]);
		const review = buildMoveReview({
			fenBefore: START,
			fenAfter: after.fen,
			playedUci: 'e2e4',
			analysisBefore: before,
			analysisAfter: after
		})!;
		expect(review.playedSan).toBe('e4');
		expect(review.bestSan).toBe('e4');
		expect(review.judgement.quality).toBe('best');
		expect(review.opponentBestReplySan).toBe('e5');
	});

	it('uses the engine line for a move that was among the candidates', () => {
		const before = analysis(START, [
			{ pv: ['e2e4'], cp: 30 },
			{ pv: ['a2a4'], cp: -40 }
		]);
		const review = buildMoveReview({
			fenBefore: START,
			fenAfter: 'rnbqkbnr/pppppppp/8/8/P7/8/1PPPPPPP/RNBQKBNR b KQkq - 0 1',
			playedUci: 'a2a4',
			analysisBefore: before,
			analysisAfter: null
		})!;
		expect(review.playedSan).toBe('a4');
		expect(review.evalAfter).toEqual({ cp: -40, mate: null });
		expect(review.judgement.cpLoss).toBe(70);
	});

	it('falls back to the post-move analysis for a move outside the candidate list', () => {
		const before = analysis(START, [{ pv: ['e2e4'], cp: 30 }]);
		// Position after 1.f3 (Black to move); Black is slightly better, so -0.50 White POV.
		const after = analysis('rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1', [
			{ pv: ['e7e5'], cp: 50 }
		]);
		const review = buildMoveReview({
			fenBefore: START,
			fenAfter: after.fen,
			playedUci: 'f2f3',
			analysisBefore: before,
			analysisAfter: after
		})!;
		expect(review.playedSan).toBe('f3');
		expect(review.evalAfter).toEqual({ cp: -50, mate: null });
		expect(review.judgement.cpLoss).toBe(80);
		expect(review.judgement.quality).not.toBe('best');
	});

	it('records capture and check flags', () => {
		// White queen takes f7 with check.
		const fen = 'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 0 3';
		const chess = new Chess(fen);
		chess.move({ from: 'c4', to: 'f7' });
		const review = buildMoveReview({
			fenBefore: fen,
			fenAfter: chess.fen(),
			playedUci: 'c4f7',
			analysisBefore: analysis(fen, [{ pv: ['g1f3'], cp: 40 }]),
			analysisAfter: null
		})!;
		expect(review.playedSan).toBe('Bxf7+');
		expect(review.flags).toEqual(['captures a pawn', 'gives check']);
	});
});

describe('renderContext', () => {
	it('produces a grounded, SAN-only description', () => {
		const ctx = buildCoachContext({
			student: 'b',
			fen: RUY,
			historySan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'],
			analysis: analysis(RUY, [
				{ pv: ['a7a6', 'b5a4', 'g8f6'], cp: 20 },
				{ pv: ['g8f6', 'e1g1'], cp: 25 }
			])
		})!;
		const text = renderContext(ctx);

		expect(text).toContain('Student plays Black');
		expect(text).toContain('White just played Bb5');
		expect(text).toContain('Moves so far: 1.e4 e5 2.Nf3 Nc6 3.Bb5');
		expect(text).toContain('1. a6 (-0.20): 3...a6 4.Ba4 Nf6');
		expect(text).toContain("From the student's (Black) point of view: +0.20");
		// No raw UCI should leak into the prose (the FEN line is explicitly labelled).
		const withoutFen = text.replace(/FEN \(for reference only\):.*$/m, '');
		expect(withoutFen).not.toMatch(/\b[a-h][1-8][a-h][1-8]\b/);
	});
});

describe('renderCompactContext', () => {
	it('is short, keeps the verdict and omits piece lists and FEN', () => {
		const ctx = buildCoachContext({
			student: 'w',
			fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
			historySan: ['e4'],
			analysis: analysis('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', [
				{ pv: ['e7e5', 'g1f3'], cp: -30 },
				{ pv: ['c7c5', 'g1f3'], cp: -25 },
				{ pv: ['e7e6', 'd2d4'], cp: -20 }
			]),
			review: {
				playedSan: 'e4',
				playedUci: 'e2e4',
				bestSan: 'e4',
				bestUci: 'e2e4',
				evalBefore: { cp: 30, mate: null },
				evalAfter: { cp: 30, mate: null },
				judgement: { quality: 'best', cpLoss: 0, winDrop: 0 },
				opponentBestReplySan: 'e5',
				flags: []
			}
		})!;
		const text = renderCompactContext(ctx);

		expect(text.length).toBeLessThan(600);
		expect(text).toContain("The student's last move e4 was BEST");
		expect(text).toContain('Candidate 1: e5');
		expect(text).not.toContain('Candidate 3');
		expect(text).not.toContain('FEN');
		expect(text).not.toContain('Pawns a2');
	});
});
