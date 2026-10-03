import { writable } from 'svelte/store';
import type { MoveReviewFacts } from '$lib/coach/context';

export type PlayerColorChoice = 'white' | 'black' | 'random';
/** `training` = play against the computer with coaching; `analysis` = free board, move both sides. */
export type AppMode = 'training' | 'analysis';
export type TrainingPhase = 'move' | 'look';

export interface PlyReview {
	/** 1-based ply index in the game history. */
	ply: number;
	mover: 'w' | 'b';
	facts: MoveReviewFacts;
}

export interface SessionState {
	started: boolean;
	appMode: AppMode;
	trainingPhase: TrainingPhase;
	playerColorChoice: PlayerColorChoice;
	playerColor: 'white' | 'black';
	showTopMoves: boolean;
	computerThinking: boolean;
	previewMove: {
		from: string;
		to: string;
	} | null;
	/** Reviews keyed by ply number. */
	reviews: Record<number, PlyReview>;
	lastReviewPly: number | null;
}

const initialState: SessionState = {
	started: false,
	appMode: 'training',
	trainingPhase: 'move',
	playerColorChoice: 'random',
	playerColor: 'white',
	showTopMoves: false,
	computerThinking: false,
	previewMove: null,
	reviews: {},
	lastReviewPly: null
};

const { subscribe, update, set } = writable<SessionState>(initialState);

function resolvePlayerColor(choice: PlayerColorChoice): 'white' | 'black' {
	if (choice === 'random') {
		return Math.random() < 0.5 ? 'white' : 'black';
	}

	return choice;
}

export const sessionStore = {
	subscribe,
	setPlayerColorChoice(choice: PlayerColorChoice) {
		update((state) => ({ ...state, playerColorChoice: choice }));
	},
	setAppMode(appMode: AppMode) {
		update((state) => ({ ...state, appMode }));
	},
	setTrainingPhase(trainingPhase: TrainingPhase) {
		update((state) => ({ ...state, trainingPhase, previewMove: null }));
	},
	setShowTopMoves(showTopMoves: boolean) {
		update((state) => ({ ...state, showTopMoves }));
	},
	setComputerThinking(computerThinking: boolean) {
		update((state) => ({ ...state, computerThinking }));
	},
	setPreviewMove(previewMove: SessionState['previewMove']) {
		update((state) => ({ ...state, previewMove }));
	},
	clearPreviewMove() {
		update((state) => ({ ...state, previewMove: null }));
	},
	addReview(review: PlyReview) {
		update((state) => ({
			...state,
			reviews: { ...state.reviews, [review.ply]: review },
			lastReviewPly: review.ply
		}));
	},
	/** Drop reviews for plies that no longer exist (after undo). */
	truncateReviews(plyCount: number) {
		update((state) => {
			const reviews = Object.fromEntries(
				Object.entries(state.reviews).filter(([ply]) => Number(ply) <= plyCount)
			) as Record<number, PlyReview>;
			const remaining = Object.keys(reviews).map(Number);
			return {
				...state,
				reviews,
				lastReviewPly: remaining.length ? Math.max(...remaining) : null
			};
		});
	},
	start() {
		let resolved = 'white' as 'white' | 'black';
		update((state) => {
			resolved = resolvePlayerColor(state.playerColorChoice);
			return {
				...state,
				started: true,
				playerColor: resolved,
				computerThinking: false,
				previewMove: null,
				reviews: {},
				lastReviewPly: null
			};
		});

		return resolved;
	},
	stop() {
		update((state) => ({
			...state,
			started: false,
			computerThinking: false,
			previewMove: null
		}));
	},
	reset() {
		set(initialState);
	}
};
