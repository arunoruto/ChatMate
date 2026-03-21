import { writable } from 'svelte/store';

export type PlayerColorChoice = 'white' | 'black' | 'random';
export type AppMode = 'training' | 'analysis';
export type TrainingPhase = 'move' | 'look';

export interface SessionState {
	started: boolean;
	appMode: AppMode;
	trainingPhase: TrainingPhase;
	playerColorChoice: PlayerColorChoice;
	playerColor: 'white' | 'black';
	showTopMoves: boolean;
	previewMove: {
		from: string;
		to: string;
	} | null;
	lastPlayerMoveReview: {
		playedMove: string | null;
		bestMove: string | null;
		playedRank: number | null;
		totalCandidates: number;
		evalLossCp: number | null;
		quality: 'best' | 'good' | 'inaccuracy' | 'mistake';
	} | null;
}

const initialState: SessionState = {
	started: false,
	appMode: 'training',
	trainingPhase: 'move',
	playerColorChoice: 'random',
	playerColor: 'white',
	showTopMoves: false,
	previewMove: null,
	lastPlayerMoveReview: null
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
	setPreviewMove(previewMove: SessionState['previewMove']) {
		update((state) => ({ ...state, previewMove }));
	},
	clearPreviewMove() {
		update((state) => ({ ...state, previewMove: null }));
	},
	setLastPlayerMoveReview(review: SessionState['lastPlayerMoveReview']) {
		update((state) => ({ ...state, lastPlayerMoveReview: review }));
	},
	start() {
		let resolved: 'white' | 'black' = 'white';
		update((state) => {
			resolved = resolvePlayerColor(state.playerColorChoice);
			return {
				...state,
				started: true,
				playerColor: resolved,
				previewMove: null,
				lastPlayerMoveReview: null
			};
		});

		return resolved;
	},
	stop() {
		update((state) => ({
			...state,
			started: false,
			previewMove: null,
			lastPlayerMoveReview: null
		}));
	},
	reset() {
		set(initialState);
	}
};
