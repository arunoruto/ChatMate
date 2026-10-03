import { writable } from 'svelte/store';
import type { PieceSymbol, Square } from 'chess.js';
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
	moveFromSelection(square: Square, promotion?: PieceSymbol) {
		set(service.moveFromSelection(square, promotion));
	},
	moveUci(uciMove: string) {
		set(service.moveUci(uciMove));
	},
	undo() {
		set(service.undo());
	},
	undoPlies(count: number) {
		set(service.undoPlies(count));
	},
	loadFen(fen: string) {
		const ok = service.loadFen(fen);
		sync();
		return ok;
	},
	clearSelection() {
		set(service.deselect());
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

export function isPromotionMove(from: Square, to: Square) {
	return service.isPromotion(from, to);
}
