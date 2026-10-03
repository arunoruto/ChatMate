/**
 * The game loop. Components call into `trainer`; it sequences the engine, the move review and the
 * coach so that the rest of the app does not need a web of effects to keep them in step.
 *
 * Training mode:  student moves → full-strength analysis of the new position → review + coach →
 *                 computer replies (optionally strength-limited) → analysis of the new position →
 *                 coach context refreshed for hints/questions.
 * Analysis mode:  every move (either colour) is treated as the student's move; no computer reply.
 */

import { get } from 'svelte/store';
import type { PieceSymbol, Square } from 'chess.js';
import type { EngineAnalyzeResponse } from '$lib/engine/client';
import { buildCoachContext, buildMoveReview } from '$lib/coach/context';
import { coachStore } from './coach';
import { engineStore } from './engine';
import { gameStore } from './game';
import { sessionStore } from './session';

/** Bumped whenever the flow must abandon in-flight continuations (undo, stop, reset). */
let generation = 0;

const COMPUTER_MIN_THINK_MS = 350;

type Color = 'w' | 'b';

function playerTurnCode(): Color {
	return get(sessionStore).playerColor === 'white' ? 'w' : 'b';
}

function isTraining() {
	return get(sessionStore).appMode === 'training';
}

/** Whose perspective the coach should take right now. */
function studentColor(): Color {
	if (isTraining()) {
		return playerTurnCode();
	}

	return get(gameStore).status.turn;
}

/** Thread key: the student's latest move, so the review survives the computer's reply. */
function threadKey(): string {
	const game = get(gameStore);
	const length = game.history.length;
	if (isTraining() && game.status.turn === playerTurnCode()) {
		return String(Math.max(0, length - 1));
	}

	return String(length);
}

function gameIsOver() {
	const status = get(gameStore).status;
	return status.isCheckmate || status.isDraw || status.isStalemate;
}

function isStale(gen: number) {
	return gen !== generation || !get(sessionStore).started;
}

/** Analyse the current position, then (re)build the coach context for the side to move. */
async function settleTurn(gen: number, analysisHint?: EngineAnalyzeResponse | null) {
	const game = get(gameStore);
	const analysis =
		analysisHint && analysisHint.fen === game.fen ? analysisHint : await engineStore.analyze(game.fen);
	if (isStale(gen)) {
		return;
	}

	const session = get(sessionStore);
	const lastReview = session.lastReviewPly ? session.reviews[session.lastReviewPly] : null;
	const keepReview =
		lastReview &&
		isTraining() &&
		lastReview.mover === playerTurnCode() &&
		lastReview.ply >= game.history.length - 1;

	const ctx = buildCoachContext({
		student: studentColor(),
		fen: game.fen,
		historySan: game.history,
		analysis,
		review: keepReview ? lastReview.facts : null
	});
	coachStore.setContext(ctx, threadKey(), game.history.length);
}

async function computerTurn(gen: number) {
	if (gameIsOver()) {
		return;
	}

	sessionStore.setComputerThinking(true);
	try {
		const fen = get(gameStore).fen;
		const [move] = await Promise.all([
			engineStore.chooseOpponentMove(fen),
			new Promise((resolve) => setTimeout(resolve, COMPUTER_MIN_THINK_MS))
		]);
		if (isStale(gen) || !move) {
			return;
		}

		gameStore.moveUci(move);
	} catch (error) {
		console.error('Computer move failed', error);
		return;
	} finally {
		if (!isStale(gen)) {
			sessionStore.setComputerThinking(false);
		}
	}

	await settleTurn(gen);
}

async function afterStudentMove(
	gen: number,
	fenBefore: string,
	analysisBefore: Promise<EngineAnalyzeResponse | null>,
	playedUci: string
) {
	const game = get(gameStore);
	const fenAfter = game.fen;
	const ply = game.history.length;
	const mover: Color = game.status.turn === 'w' ? 'b' : 'w';

	const [before, after] = await Promise.all([analysisBefore, engineStore.analyze(fenAfter)]);
	if (isStale(gen)) {
		return;
	}

	const review = buildMoveReview({
		fenBefore,
		fenAfter,
		playedUci,
		analysisBefore: before,
		analysisAfter: after
	});

	if (review) {
		sessionStore.addReview({ ply, mover, facts: review });
	}

	const ctx = buildCoachContext({
		student: mover,
		fen: fenAfter,
		historySan: game.history,
		analysis: after,
		review
	});
	coachStore.setContext(ctx, String(ply), ply);

	const coach = get(coachStore);
	if (coach.autoReview && coach.model && review) {
		void coachStore.run('review');
	}

	if (isTraining()) {
		await computerTurn(gen);
	}
}

export const trainer = {
	/** Begin a session with the current settings. Returns the colour the student plays. */
	async start() {
		generation += 1;
		const gen = generation;
		const color = sessionStore.start();
		gameStore.reset();
		gameStore.setOrientation(color);
		engineStore.newGame();
		coachStore.resetConversation();

		if (isTraining() && color === 'black') {
			await computerTurn(gen);
			return color;
		}

		await settleTurn(gen);
		return color;
	},

	stop() {
		generation += 1;
		coachStore.abort();
		sessionStore.stop();
	},

	reset() {
		generation += 1;
		coachStore.resetConversation();
		gameStore.reset();
		engineStore.newGame();
		sessionStore.stop();
	},

	/**
	 * Make a move for the student. Returns false when the move is not allowed right now (not the
	 * student's turn, computer thinking, illegal move).
	 */
	async playerMove(from: Square, to: Square, promotion?: PieceSymbol) {
		const session = get(sessionStore);
		const game = get(gameStore);
		if (!session.started || session.computerThinking) {
			return false;
		}

		if (isTraining() && game.status.turn !== playerTurnCode()) {
			return false;
		}

		const gen = generation;
		const fenBefore = game.fen;
		const plyBefore = game.history.length;
		// Usually cached: the position was analysed when it became the student's turn.
		const analysisBefore = engineStore.peek(fenBefore).catch(() => null);

		const uci = `${from}${to}${promotion ?? ''}`;
		gameStore.moveUci(uci);
		if (get(gameStore).history.length === plyBefore) {
			return false;
		}

		sessionStore.clearPreviewMove();
		await afterStudentMove(gen, fenBefore, analysisBefore, uci);
		return true;
	},

	/** Take back the student's last move (and the computer's reply in training mode). */
	async undo() {
		const session = get(sessionStore);
		const game = get(gameStore);
		if (!session.started || game.history.length === 0) {
			return;
		}

		generation += 1;
		const gen = generation;
		coachStore.abort();
		sessionStore.setComputerThinking(false);
		sessionStore.clearPreviewMove();

		let plies = 1;
		if (isTraining()) {
			plies = game.status.turn === playerTurnCode() ? 2 : 1;
		}

		gameStore.undoPlies(Math.min(plies, game.history.length));
		sessionStore.truncateReviews(get(gameStore).history.length);
		await settleTurn(gen);
	},

	/** Re-run analysis for the current position (e.g. after changing nothing but wanting fresh lines). */
	async refresh() {
		const gen = generation;
		await settleTurn(gen);
	}
};
