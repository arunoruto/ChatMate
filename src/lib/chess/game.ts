import { Chess, type Square } from 'chess.js';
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

	moveFromSelection(targetSquare: Square): GameState {
		if (!this.selectedSquare) {
			return this.getState();
		}

		if (!this.legalTargets.includes(targetSquare)) {
			this.clearSelection();
			return this.getState();
		}

		const nextState = this.move({
			from: this.selectedSquare,
			to: targetSquare,
			promotion: 'q'
		});

		return nextState;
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

	private clearSelection() {
		this.selectedSquare = null;
		this.legalTargets = [];
	}
}
