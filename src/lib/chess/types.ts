import type { Color, PieceSymbol, Square } from 'chess.js';

export interface LastMove {
	from: Square;
	to: Square;
}

export interface GameStatus {
	inCheck: boolean;
	isCheckmate: boolean;
	isDraw: boolean;
	isStalemate: boolean;
	isThreefoldRepetition: boolean;
	isInsufficientMaterial: boolean;
	turn: Color;
}

export interface GameState {
	fen: string;
	history: string[];
	selectedSquare: Square | null;
	legalTargets: Square[];
	lastMove: LastMove | null;
	orientation: 'white' | 'black';
	status: GameStatus;
}

export interface MoveRequest {
	from: Square;
	to: Square;
	promotion?: PieceSymbol;
}
