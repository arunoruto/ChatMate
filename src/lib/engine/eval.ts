/**
 * Score helpers shared by the engine, the move-quality review and the coach context.
 *
 * Stockfish reports scores from the side-to-move's point of view. Almost everything in the UI
 * (and everything we tell the LLM) is expressed from White's point of view, so the first thing we
 * do with a raw score is normalise it.
 */

export type Color = 'w' | 'b';

export interface RawScore {
	/** Centipawns from the side to move's point of view. */
	scoreCp: number | null;
	/** Moves to mate from the side to move's point of view (negative = getting mated). */
	scoreMate: number | null;
}

export interface Score {
	/** Centipawns from White's point of view (null when the position is a forced mate). */
	cp: number | null;
	/** Mate distance from White's point of view (positive = White mates). */
	mate: number | null;
}

/** Large sentinel so that mate scores sort above any centipawn score. */
const MATE_SCORE = 100_000;

export function toWhitePov(raw: RawScore, turn: Color): Score {
	const sign = turn === 'w' ? 1 : -1;
	if (raw.scoreMate !== null) {
		return { cp: null, mate: raw.scoreMate * sign };
	}

	if (raw.scoreCp !== null) {
		return { cp: raw.scoreCp * sign, mate: null };
	}

	return { cp: null, mate: null };
}

/** Collapse a score into a single comparable number (White POV). */
export function scoreToNumber(score: Score | null | undefined): number | null {
	if (!score) {
		return null;
	}

	if (score.mate !== null) {
		// Mate in 1 should beat mate in 5, and any mate beats any centipawn score.
		return score.mate > 0 ? MATE_SCORE - score.mate : -MATE_SCORE - score.mate;
	}

	return score.cp;
}

/** Flip a White-POV score to the given colour's point of view. */
export function fromPov(score: Score, color: Color): Score {
	if (color === 'w') {
		return score;
	}

	return {
		cp: score.cp === null ? null : -score.cp,
		mate: score.mate === null ? null : -score.mate
	};
}

/** Format as "+0.35", "-1.20", "M3" or "-M2". */
export function formatScore(score: Score | null | undefined): string {
	if (!score) {
		return '—';
	}

	if (score.mate !== null) {
		if (score.mate === 0) {
			return '#';
		}

		return score.mate > 0 ? `M${score.mate}` : `-M${Math.abs(score.mate)}`;
	}

	if (score.cp === null) {
		return '—';
	}

	const pawns = score.cp / 100;
	const sign = pawns > 0 ? '+' : '';
	return `${sign}${pawns.toFixed(2)}`;
}

/** Same as {@link formatScore} but spelled out for prose ("White is up 0.8 pawns"). */
export function describeScore(score: Score | null | undefined): string {
	if (!score) {
		return 'unknown';
	}

	if (score.mate !== null) {
		if (score.mate === 0) {
			return 'checkmate on the board';
		}

		const side = score.mate > 0 ? 'White' : 'Black';
		return `${side} has a forced mate in ${Math.abs(score.mate)}`;
	}

	if (score.cp === null) {
		return 'unknown';
	}

	const pawns = Math.abs(score.cp) / 100;
	if (pawns < 0.3) {
		return 'roughly equal';
	}

	const side = score.cp > 0 ? 'White' : 'Black';
	if (pawns < 1) {
		return `${side} is slightly better (${pawns.toFixed(1)} pawns)`;
	}

	if (pawns < 3) {
		return `${side} is clearly better (${pawns.toFixed(1)} pawns)`;
	}

	return `${side} is winning (${pawns.toFixed(1)} pawns)`;
}

/**
 * Expected score for White in percent, using the same logistic curve lichess uses for its
 * accuracy metric. Mate scores are clamped to the extremes.
 */
export function winProbability(score: Score | null | undefined): number {
	if (!score) {
		return 50;
	}

	if (score.mate !== null) {
		if (score.mate === 0) {
			return 50;
		}

		return score.mate > 0 ? 100 : 0;
	}

	if (score.cp === null) {
		return 50;
	}

	const cp = Math.max(-1000, Math.min(1000, score.cp));
	return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export type MoveQuality = 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface MoveJudgement {
	quality: MoveQuality;
	/** Centipawn loss from the mover's point of view, capped for mates. */
	cpLoss: number | null;
	/** Drop in the mover's expected score, in percentage points. */
	winDrop: number;
}

export const QUALITY_LABEL: Record<MoveQuality, string> = {
	best: 'Best move',
	excellent: 'Excellent',
	good: 'Good',
	inaccuracy: 'Inaccuracy',
	mistake: 'Mistake',
	blunder: 'Blunder'
};

export const QUALITY_GLYPH: Record<MoveQuality, string> = {
	best: '★',
	excellent: '!',
	good: '',
	inaccuracy: '?!',
	mistake: '?',
	blunder: '??'
};

/**
 * Judge a move by comparing the evaluation before it (best play) with the evaluation after it.
 *
 * Both scores are White-POV. `mover` is the colour that made the move. Thresholds follow lichess:
 * a drop in winning chances of 0.1 / 0.2 / 0.3 on its -1..1 scale, which is 5 / 10 / 15 points on
 * the 0..100 scale used here. In an equal position that makes a 1-pawn slip an inaccuracy, a
 * 1.5-pawn slip a mistake and a 2-pawn slip a blunder, while the same slip when already +8 is
 * irrelevant.
 */
export function judgeMove(
	before: Score | null,
	after: Score | null,
	mover: Color,
	options: { isEngineBest?: boolean } = {}
): MoveJudgement {
	const sign = mover === 'w' ? 1 : -1;
	const winBefore = mover === 'w' ? winProbability(before) : 100 - winProbability(before);
	const winAfter = mover === 'w' ? winProbability(after) : 100 - winProbability(after);
	const winDrop = Math.max(0, winBefore - winAfter);

	let cpLoss: number | null = null;
	const beforeNum = scoreToNumber(before);
	const afterNum = scoreToNumber(after);
	if (beforeNum !== null && afterNum !== null) {
		cpLoss = Math.max(0, Math.min(2000, (beforeNum - afterNum) * sign));
	}

	if (options.isEngineBest || winDrop < 0.5) {
		return { quality: options.isEngineBest ? 'best' : 'excellent', cpLoss, winDrop };
	}

	if (winDrop < 1.5) {
		return { quality: 'excellent', cpLoss, winDrop };
	}

	if (winDrop < 5) {
		return { quality: 'good', cpLoss, winDrop };
	}

	if (winDrop < 10) {
		return { quality: 'inaccuracy', cpLoss, winDrop };
	}

	if (winDrop < 15) {
		return { quality: 'mistake', cpLoss, winDrop };
	}

	return { quality: 'blunder', cpLoss, winDrop };
}
