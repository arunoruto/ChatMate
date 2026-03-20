import { writable } from 'svelte/store';
import type { Square } from 'chess.js';
import { ChessGameService } from '$lib/chess/game';
import type { GameState } from '$lib/chess/types';

const service = new ChessGameService();
const { subscribe, set } = writable<GameState>(service.getState());

function sync() {
	set(service.getState());
}

export const gameStore = {
	subscribe,
	selectSquare(square: Square) {
		set(service.selectSquare(square));
	},
	moveFromSelection(square: Square) {
		set(service.moveFromSelection(square));
	},
	moveUci(uciMove: string) {
		set(service.moveUci(uciMove));
	},
	undo() {
		set(service.undo());
	},
	reset() {
		set(service.reset());
	},
	flipOrientation() {
		set(service.flipOrientation());
	},
	setOrientation(orientation: 'white' | 'black') {
		set(service.setOrientation(orientation));
	},
	refresh() {
		sync();
	}
};

export function getPieceAt(square: Square) {
	return service.getPiece(square);
}
