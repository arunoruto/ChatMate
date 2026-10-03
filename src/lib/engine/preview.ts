import type { MoveJudgement, Score } from './eval';

/** One of the opponent's candidate replies to a previewed move (Look mode). */
export interface PreviewLine {
	moveUci: string;
	moveSan: string;
	pv: string[];
	pvSan: string;
	depth: number;
	/** White-POV score. */
	score: Score;
}

/** Verdict on a move the student is considering but has not played yet. */
export interface PreviewReview {
	candidateSan: string;
	bestSan: string | null;
	evalBefore: Score | null;
	evalAfter: Score | null;
	judgement: MoveJudgement;
}
