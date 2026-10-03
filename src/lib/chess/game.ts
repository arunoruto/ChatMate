import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { GameState, LastMove, MoveRequest } from './types';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export const BOARD_SQUARES = RANKS.flatMap((rank) =>
	FILES.map((file) => `${file}${rank}` as Square)
);

export class ChessGameService {
	private readonly game = new Chess();
	private selectedSquare: Square | null = null;
	private legalTargets: Square[] = [];
	private lastMove: LastMove | null = null;
	private orientation: 'white' | 'black' = 'white';

	getState(): GameState {
		return {
			fen: this.game.fen(),
			history: this.game.history(),
			selectedSquare: this.selectedSquare,
			legalTargets: this.legalTargets,
			lastMove: this.lastMove,
			orientation: this.orientation,
			status: {
				inCheck: this.game.inCheck(),
				isCheckmate: this.game.isCheckmate(),
				isDraw: this.game.isDraw(),
				isStalemate: this.game.isStalemate(),
				isThreefoldRepetition: this.game.isThreefoldRepetition(),
				isInsufficientMaterial: this.game.isInsufficientMaterial(),
				turn: this.game.turn()
			}
		};
	}

	getPiece(square: Square) {
		return this.game.get(square) ?? null;
	}

	/** True when moving from→to is a legal pawn promotion (so the UI must ask which piece). */
	isPromotion(from: Square, to: Square) {
		return this.game
			.moves({ square: from, verbose: true })
			.some((move) => move.to === to && Boolean(move.promotion));
	}

	/** Load an arbitrary position (used by the analysis board). Returns false when the FEN is invalid. */
	loadFen(fen: string): boolean {
		try {
			this.game.load(fen);
		} catch {
			return false;
		}

		this.lastMove = null;
		this.clearSelection();
		return true;
	}

	/** Undo `count` plies in one go. */
	undoPlies(count: number): GameState {
		let state = this.getState();
		for (let i = 0; i < count; i += 1) {
			state = this.undo();
		}
		return state;
	}

	selectSquare(square: Square): GameState {
		const piece = this.getPiece(square);

		if (!piece || piece.color !== this.game.turn()) {
			this.clearSelection();
			return this.getState();
		}

		this.selectedSquare = square;
		this.legalTargets = this.game
			.moves({ square, verbose: true })
			.map((move) => move.to as Square);

		return this.getState();
	}

	move(payload: MoveRequest): GameState {
		let result;
		try {
			result = this.game.move(payload);
		} catch {
			return this.getState();
		}

		if (!result) {
			return this.getState();
		}

		this.lastMove = {
			from: result.from,
			to: result.to
		};

		this.clearSelection();
		return this.getState();
	}

	moveUci(uciMove: string): GameState {
		const normalized = uciMove.trim().toLowerCase();
		const match = normalized.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);

		if (!match) {
			return this.getState();
		}

		const [, from, to, promotion] = match;
		return this.move({
			from: from as Square,
			to: to as Square,
			promotion: promotion as 'q' | 'r' | 'b' | 'n' | undefined
		});
	}

	moveFromSelection(targetSquare: Square, promotion: PieceSymbol = 'q'): GameState {
		if (!this.selectedSquare) {
			return this.getState();
		}

		if (!this.legalTargets.includes(targetSquare)) {
			this.clearSelection();
			return this.getState();
		}

		return this.move({
			from: this.selectedSquare,
			to: targetSquare,
			promotion
		});
	}

	undo(): GameState {
		const undone = this.game.undo();
		if (undone) {
			const history = this.game.history({ verbose: true });
			const previous = history.at(-1);
			this.lastMove = previous
				? { from: previous.from as Square, to: previous.to as Square }
				: null;
		}

		this.clearSelection();
		return this.getState();
	}

	reset(): GameState {
		this.game.reset();
		this.lastMove = null;
		this.clearSelection();
		return this.getState();
	}

	flipOrientation(): GameState {
		this.orientation = this.orientation === 'white' ? 'black' : 'white';
		return this.getState();
	}

	setOrientation(orientation: 'white' | 'black'): GameState {
		this.orientation = orientation;
		return this.getState();
	}

	deselect(): GameState {
		this.clearSelection();
		return this.getState();
	}

	private clearSelection() {
		this.selectedSquare = null;
		this.legalTargets = [];
	}
}
