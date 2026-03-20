import { writable } from 'svelte/store';

export type PlayerColorChoice = 'white' | 'black' | 'random';

export interface SessionState {
	started: boolean;
	playerColorChoice: PlayerColorChoice;
	playerColor: 'white' | 'black';
	showTopMoves: boolean;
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
	playerColorChoice: 'random',
	playerColor: 'white',
	showTopMoves: false,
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
	setShowTopMoves(showTopMoves: boolean) {
		update((state) => ({ ...state, showTopMoves }));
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
				lastPlayerMoveReview: null
			};
		});

		return resolved;
	},
	stop() {
		update((state) => ({
			...state,
			started: false,
			lastPlayerMoveReview: null
		}));
	},
	reset() {
		set(initialState);
	}
};
