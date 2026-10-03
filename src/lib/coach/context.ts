/**
 * Builds the grounded, human-readable context that the coach LLM receives.
 *
 * Language models are bad at reading FEN strings and UCI move lists, so everything the coach sees
 * is translated into the vocabulary a human coach would use: SAN moves with move numbers, piece
 * placements in words, material counts, pawn evaluations from the student's point of view, and
 * concrete tactical facts (checks, captures, hanging pieces) that we compute with chess.js rather
 * than leaving the model to guess.
 */

import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import type { EngineAnalyzeResponse } from '$lib/engine/client';
import {
	describeScore,
	formatScore,
	fromPov,
	judgeMove,
	toWhitePov,
	type MoveJudgement,
	type Score
} from '$lib/engine/eval';

export const PIECE_NAMES: Record<PieceSymbol, string> = {
	p: 'pawn',
	n: 'knight',
	b: 'bishop',
	r: 'rook',
	q: 'queen',
	k: 'king'
};

export const PIECE_VALUES: Record<PieceSymbol, number> = {
	p: 1,
	n: 3,
	b: 3,
	r: 5,
	q: 9,
	k: 0
};

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export interface MaterialSummary {
	white: number;
	black: number;
	/** Positive = White is up material. */
	balance: number;
	text: string;
}

export interface HangingPiece {
	square: Square;
	piece: PieceSymbol;
	color: Color;
	attackers: Square[];
	/** "knight on f3", one per attacker, for prose. */
	attackerDescriptions: string[];
	defenders: Square[];
	reason: 'undefended' | 'attacked-by-lesser';
}

export interface EngineLineSummary {
	rank: number;
	firstMoveSan: string;
	san: string;
	score: Score;
	depth: number;
}

export interface PositionFacts {
	fen: string;
	turn: Color;
	moveNumber: number;
	phase: GamePhase;
	material: MaterialSummary;
	inCheck: boolean;
	castling: { white: string; black: string };
	pieces: { white: string; black: string };
	hanging: HangingPiece[];
	legalMoveCount: number;
	gameOver: string | null;
}

export interface MoveReviewFacts {
	playedSan: string;
	playedUci: string;
	bestSan: string | null;
	bestUci: string | null;
	/** White-POV evaluation before the move (with best play). */
	evalBefore: Score | null;
	/** White-POV evaluation after the move. */
	evalAfter: Score | null;
	judgement: MoveJudgement;
	/** What the engine recommends for the opponent now, in SAN. */
	opponentBestReplySan: string | null;
	/** Is the played move a capture, check, castling or promotion? */
	flags: string[];
}

export interface CoachContext {
	student: Color;
	position: PositionFacts;
	historySan: string;
	lastMoveSan: string | null;
	engine: {
		depth: number;
		eval: Score | null;
		lines: EngineLineSummary[];
	} | null;
	review: MoveReviewFacts | null;
}

export function pieceName(piece: PieceSymbol) {
	return PIECE_NAMES[piece];
}

export function colorName(color: Color) {
	return color === 'w' ? 'White' : 'Black';
}

function safeChess(fen: string): Chess | null {
	try {
		return new Chess(fen);
	} catch {
		return null;
	}
}

/** Convert one UCI move to SAN in the given position. Returns null when illegal. */
export function uciToSan(fen: string, uci: string): string | null {
	const chess = safeChess(fen);
	if (!chess) {
		return null;
	}

	const match = uci.trim().toLowerCase().match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
	if (!match) {
		return null;
	}

	try {
		const move = chess.move({ from: match[1], to: match[2], promotion: match[3] });
		return move?.san ?? null;
	} catch {
		return null;
	}
}

/**
 * Convert a principal variation in UCI into numbered SAN, e.g. "12...Nf6 13.Bg5 h6 14.Bh4".
 * Stops at the first illegal move (which can happen when a PV is truncated mid-parse).
 */
export function pvToSan(fen: string, pv: string[], maxPlies = 10): string {
	const chess = safeChess(fen);
	if (!chess) {
		return '';
	}

	const parts: string[] = [];
	for (const uci of pv.slice(0, maxPlies)) {
		const match = uci.trim().toLowerCase().match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
		if (!match) {
			break;
		}

		const moveNumber = chess.moveNumber();
		const turn = chess.turn();
		let san: string;
		try {
			const move = chess.move({ from: match[1], to: match[2], promotion: match[3] });
			if (!move) {
				break;
			}
			san = move.san;
		} catch {
			break;
		}

		if (turn === 'w') {
			parts.push(`${moveNumber}.${san}`);
		} else if (parts.length === 0) {
			parts.push(`${moveNumber}...${san}`);
		} else {
			parts.push(san);
		}
	}

	return parts.join(' ');
}

/** Format a SAN history as numbered PGN-style movetext, optionally only the last N full moves. */
export function formatHistory(historySan: string[], lastFullMoves?: number): string {
	if (historySan.length === 0) {
		return '(start position)';
	}

	const pairs: string[] = [];
	for (let i = 0; i < historySan.length; i += 2) {
		const number = i / 2 + 1;
		const white = historySan[i];
		const black = historySan[i + 1];
		pairs.push(black ? `${number}.${white} ${black}` : `${number}.${white}`);
	}

	const kept = lastFullMoves ? pairs.slice(-lastFullMoves) : pairs;
	const prefix = lastFullMoves && pairs.length > lastFullMoves ? '... ' : '';
	return prefix + kept.join(' ');
}

export function computeMaterial(chess: Chess): MaterialSummary {
	let white = 0;
	let black = 0;
	for (const row of chess.board()) {
		for (const cell of row) {
			if (!cell) {
				continue;
			}

			if (cell.color === 'w') {
				white += PIECE_VALUES[cell.type];
			} else {
				black += PIECE_VALUES[cell.type];
			}
		}
	}

	const balance = white - black;
	let text: string;
	if (balance === 0) {
		text = `material is level (${white} vs ${black} points)`;
	} else {
		const side = balance > 0 ? 'White' : 'Black';
		text = `${side} is up ${Math.abs(balance)} point${Math.abs(balance) === 1 ? '' : 's'} of material (${white} vs ${black})`;
	}

	return { white, black, balance, text };
}

export function detectPhase(chess: Chess): GamePhase {
	let nonPawnMaterial = 0;
	let queens = 0;
	let minorsOnStartSquares = 0;
	const startMinors: Square[] = ['b1', 'g1', 'c1', 'f1', 'b8', 'g8', 'c8', 'f8'];

	for (const row of chess.board()) {
		for (const cell of row) {
			if (!cell || cell.type === 'p' || cell.type === 'k') {
				continue;
			}

			nonPawnMaterial += PIECE_VALUES[cell.type];
			if (cell.type === 'q') {
				queens += 1;
			}
		}
	}

	for (const square of startMinors) {
		const piece = chess.get(square);
		if (piece && (piece.type === 'n' || piece.type === 'b')) {
			minorsOnStartSquares += 1;
		}
	}

	if (nonPawnMaterial <= 14 || (queens === 0 && nonPawnMaterial <= 20)) {
		return 'endgame';
	}

	if (chess.moveNumber() <= 12 && minorsOnStartSquares >= 3) {
		return 'opening';
	}

	return 'middlegame';
}

/** "King g1, Queen d1, Rooks a1 f1, Bishops c1 e2, Knights f3, Pawns a2 b2 c2 d4 e4 f2 g2 h2". */
export function describePieces(chess: Chess, color: Color): string {
	const order: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];
	const grouped = new Map<PieceSymbol, string[]>();

	for (const row of chess.board()) {
		for (const cell of row) {
			if (!cell || cell.color !== color) {
				continue;
			}

			const list = grouped.get(cell.type) ?? [];
			list.push(cell.square);
			grouped.set(cell.type, list);
		}
	}

	return order
		.filter((type) => grouped.has(type))
		.map((type) => {
			const squares = grouped.get(type)!.sort();
			const name = PIECE_NAMES[type];
			const label = squares.length > 1 ? `${name}s` : name;
			return `${label[0].toUpperCase()}${label.slice(1)} ${squares.join(' ')}`;
		})
		.join(', ');
}

function castlingRights(fen: string, color: Color): string {
	const field = fen.split(' ')[2] ?? '-';
	const king = color === 'w' ? field.includes('K') : field.includes('k');
	const queen = color === 'w' ? field.includes('Q') : field.includes('q');
	if (king && queen) {
		return 'both sides';
	}

	if (king) {
		return 'kingside only';
	}

	if (queen) {
		return 'queenside only';
	}

	return 'none';
}

/**
 * Pieces that are attacked and either undefended or attacked by something cheaper. This is a
 * cheap static heuristic (no SEE) but it catches the "you left your bishop en prise" cases that
 * matter most at club level, and it gives the coach concrete squares to talk about.
 */
export function findHangingPieces(chess: Chess): HangingPiece[] {
	const result: HangingPiece[] = [];

	for (const row of chess.board()) {
		for (const cell of row) {
			if (!cell || cell.type === 'k') {
				continue;
			}

			const enemy: Color = cell.color === 'w' ? 'b' : 'w';
			const attackers = chess.attackers(cell.square, enemy);
			if (attackers.length === 0) {
				continue;
			}

			const defenders = chess.attackers(cell.square, cell.color);
			const value = PIECE_VALUES[cell.type];
			const cheapestAttacker = Math.min(
				...attackers.map((square) => PIECE_VALUES[chess.get(square)?.type ?? 'q'])
			);
			const attackerDescriptions = attackers.map((square) => {
				const attacker = chess.get(square);
				return attacker ? `${pieceName(attacker.type)} on ${square}` : square;
			});

			const base = {
				square: cell.square,
				piece: cell.type,
				color: cell.color,
				attackers,
				attackerDescriptions,
				defenders
			};

			if (defenders.length === 0) {
				result.push({ ...base, reason: 'undefended' });
			} else if (cheapestAttacker < value) {
				result.push({ ...base, reason: 'attacked-by-lesser' });
			}
		}
	}

	return result.sort((a, b) => PIECE_VALUES[b.piece] - PIECE_VALUES[a.piece]);
}

export function describeHanging(piece: HangingPiece): string {
	const owner = colorName(piece.color);
	const name = pieceName(piece.piece);
	const by = piece.attackerDescriptions.join(', ');

	if (piece.reason === 'undefended') {
		return `${owner}'s ${name} on ${piece.square} is attacked (by ${by}) and not defended`;
	}

	return `${owner}'s ${name} on ${piece.square} is attacked by a cheaper piece (${by})`;
}

function gameOverReason(chess: Chess): string | null {
	if (chess.isCheckmate()) {
		return `${colorName(chess.turn() === 'w' ? 'b' : 'w')} delivered checkmate`;
	}

	if (chess.isStalemate()) {
		return 'stalemate';
	}

	if (chess.isThreefoldRepetition()) {
		return 'draw by threefold repetition';
	}

	if (chess.isInsufficientMaterial()) {
		return 'draw by insufficient material';
	}

	if (chess.isDraw()) {
		return 'draw';
	}

	return null;
}

export function analysePosition(fen: string): PositionFacts | null {
	const chess = safeChess(fen);
	if (!chess) {
		return null;
	}

	return {
		fen,
		turn: chess.turn(),
		moveNumber: chess.moveNumber(),
		phase: detectPhase(chess),
		material: computeMaterial(chess),
		inCheck: chess.inCheck(),
		castling: { white: castlingRights(fen, 'w'), black: castlingRights(fen, 'b') },
		pieces: { white: describePieces(chess, 'w'), black: describePieces(chess, 'b') },
		hanging: findHangingPieces(chess),
		legalMoveCount: chess.moves().length,
		gameOver: gameOverReason(chess)
	};
}

export function summariseEngine(analysis: EngineAnalyzeResponse | null | undefined) {
	if (!analysis) {
		return null;
	}

	const turn: Color = analysis.fen.split(' ')[1] === 'b' ? 'b' : 'w';
	const lines: EngineLineSummary[] = (analysis.lines ?? [])
		.filter((line) => line.pv.length > 0)
		.map((line, index) => ({
			rank: index + 1,
			firstMoveSan: uciToSan(analysis.fen, line.pv[0]) ?? line.pv[0],
			san: pvToSan(analysis.fen, line.pv),
			score: toWhitePov(line, turn),
			depth: line.depth
		}));

	return {
		depth: analysis.depth,
		eval: lines[0]?.score ?? toWhitePov(analysis, turn),
		lines
	};
}

export interface BuildReviewInput {
	fenBefore: string;
	fenAfter: string;
	playedUci: string;
	/** Full-strength analysis of the position before the move (the student's turn). */
	analysisBefore: EngineAnalyzeResponse | null;
	/** Full-strength analysis of the position after the move (the opponent's turn). */
	analysisAfter: EngineAnalyzeResponse | null;
}

export function buildMoveReview(input: BuildReviewInput): MoveReviewFacts | null {
	const before = safeChess(input.fenBefore);
	if (!before) {
		return null;
	}

	const match = input.playedUci.toLowerCase().match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
	if (!match) {
		return null;
	}

	let played;
	try {
		played = before.move({ from: match[1], to: match[2], promotion: match[3] });
	} catch {
		return null;
	}

	if (!played) {
		return null;
	}

	const mover = played.color;
	const turnBefore: Color = mover;
	const beforeSummary = summariseEngine(input.analysisBefore);
	const afterSummary = summariseEngine(input.analysisAfter);

	const bestUci = input.analysisBefore?.bestMove ?? input.analysisBefore?.lines?.[0]?.pv?.[0] ?? null;
	const bestSan = bestUci ? uciToSan(input.fenBefore, bestUci) : null;
	const isEngineBest = Boolean(bestUci && bestUci.slice(0, 4) === input.playedUci.slice(0, 4));

	// Prefer the eval of the specific line the student played if the engine listed it; otherwise
	// fall back to the analysis of the resulting position.
	const playedLine = input.analysisBefore?.lines?.find(
		(line) => line.pv[0]?.slice(0, 4) === input.playedUci.slice(0, 4)
	);
	const evalBefore = beforeSummary?.eval ?? null;
	const evalAfter: Score | null = playedLine
		? toWhitePov(playedLine, turnBefore)
		: afterSummary
			? afterSummary.eval
			: null;

	const judgement = judgeMove(evalBefore, evalAfter, mover, { isEngineBest });
	const opponentBestUci =
		input.analysisAfter?.bestMove ?? input.analysisAfter?.lines?.[0]?.pv?.[0] ?? null;

	const flags: string[] = [];
	if (played.captured) {
		flags.push(`captures a ${pieceName(played.captured)}`);
	}
	if (played.san.includes('+')) {
		flags.push('gives check');
	}
	if (played.san.includes('#')) {
		flags.push('checkmate');
	}
	if (played.san.startsWith('O-O')) {
		flags.push('castles');
	}
	if (played.promotion) {
		flags.push(`promotes to a ${pieceName(played.promotion)}`);
	}

	return {
		playedSan: played.san,
		playedUci: input.playedUci,
		bestSan,
		bestUci,
		evalBefore,
		evalAfter,
		judgement,
		opponentBestReplySan: opponentBestUci ? uciToSan(input.fenAfter, opponentBestUci) : null,
		flags
	};
}

export interface BuildContextInput {
	student: Color;
	fen: string;
	historySan: string[];
	analysis: EngineAnalyzeResponse | null;
	review?: MoveReviewFacts | null;
}

export function buildCoachContext(input: BuildContextInput): CoachContext | null {
	const position = analysePosition(input.fen);
	if (!position) {
		return null;
	}

	return {
		student: input.student,
		position,
		historySan: formatHistory(input.historySan, 12),
		lastMoveSan: input.historySan.at(-1) ?? null,
		engine: summariseEngine(input.analysis),
		review: input.review ?? null
	};
}

/**
 * Render the context as the text block the LLM sees. Kept deterministic and compact: every fact
 * is something we computed, nothing is left for the model to infer from coordinates.
 */
export function renderContext(ctx: CoachContext, options: { compact?: boolean } = {}): string {
	if (options.compact) {
		return renderCompactContext(ctx);
	}

	const { position, student } = ctx;
	const studentName = colorName(student);
	const opponent = colorName(student === 'w' ? 'b' : 'w');
	const lines: string[] = [];

	lines.push(`# Position`);
	lines.push(`- Student plays ${studentName}; opponent is ${opponent}.`);
	lines.push(`- Move ${position.moveNumber}, ${colorName(position.turn)} to move. Phase: ${position.phase}.`);
	lines.push(`- Moves so far: ${ctx.historySan}`);
	if (ctx.lastMoveSan && position.turn === student) {
		lines.push(`- ${opponent} just played ${ctx.lastMoveSan}; it is now the student's turn.`);
	} else if (ctx.lastMoveSan) {
		lines.push(`- The student just played ${ctx.lastMoveSan}; it is now ${opponent}'s turn.`);
	}
	if (position.gameOver) {
		lines.push(`- Game over: ${position.gameOver}.`);
	} else if (position.inCheck) {
		lines.push(`- ${colorName(position.turn)} is in check.`);
	}
	lines.push(`- Material: ${position.material.text}.`);
	lines.push(`- Castling rights: White ${position.castling.white}; Black ${position.castling.black}.`);
	lines.push(`- White pieces: ${position.pieces.white}.`);
	lines.push(`- Black pieces: ${position.pieces.black}.`);
	if (position.hanging.length > 0) {
		lines.push(`- Loose pieces right now: ${position.hanging.slice(0, 4).map(describeHanging).join('; ')}.`);
	} else {
		lines.push('- No pieces are hanging right now.');
	}
	lines.push(`- FEN (for reference only): ${position.fen}`);

	if (ctx.engine) {
		lines.push('');
		lines.push(`# Stockfish (depth ${ctx.engine.depth}, evaluations from White's point of view, + favours White)`);
		lines.push(`- Current evaluation: ${formatScore(ctx.engine.eval)} (${describeScore(ctx.engine.eval)}).`);
		const studentEval = ctx.engine.eval ? fromPov(ctx.engine.eval, student) : null;
		if (studentEval) {
			lines.push(`- From the student's (${studentName}) point of view: ${formatScore(studentEval)}.`);
		}
		if (ctx.engine.lines.length > 0) {
			lines.push('- Candidate lines, best first:');
			for (const line of ctx.engine.lines) {
				lines.push(`  ${line.rank}. ${line.firstMoveSan} (${formatScore(line.score)}): ${line.san}`);
			}
		}
	}

	if (ctx.review) {
		const r = ctx.review;
		lines.push('');
		lines.push(`# The student's last move`);
		lines.push(
			`- Played: ${r.playedSan}${r.flags.length ? ` (${r.flags.join(', ')})` : ''}.`
		);
		lines.push(`- Engine's best move was: ${r.bestSan ?? 'unknown'}.`);
		lines.push(`- Verdict: ${r.judgement.quality.toUpperCase()}.`);
		lines.push(
			`- Evaluation before the move: ${formatScore(r.evalBefore)}; after the move: ${formatScore(r.evalAfter)}` +
				(r.judgement.cpLoss !== null
					? ` (the move cost about ${(r.judgement.cpLoss / 100).toFixed(2)} pawns, a ${r.judgement.winDrop.toFixed(0)}% drop in winning chances).`
					: '.')
		);
		if (r.opponentBestReplySan) {
			lines.push(`- Opponent's strongest reply now: ${r.opponentBestReplySan}.`);
		}
	}

	return lines.join('\n');
}

/**
 * A much shorter version of the context for small in-browser models: no piece lists, no FEN,
 * only two candidate lines, and the evaluation from the student's point of view only.
 */
export function renderCompactContext(ctx: CoachContext): string {
	const { position, student } = ctx;
	const studentName = colorName(student);
	const opponent = colorName(student === 'w' ? 'b' : 'w');
	const lines: string[] = [];

	lines.push(`Facts:`);
	lines.push(`- The student plays ${studentName}. Moves so far: ${ctx.historySan}.`);
	lines.push(`- ${colorName(position.turn)} to move, ${position.phase}. ${capitalise(position.material.text)}.`);
	if (position.gameOver) {
		lines.push(`- Game over: ${position.gameOver}.`);
	} else if (position.inCheck) {
		lines.push(`- ${colorName(position.turn)} is in check.`);
	}
	if (position.hanging.length > 0) {
		lines.push(`- Loose pieces: ${position.hanging.slice(0, 2).map(describeHanging).join('; ')}.`);
	}

	if (ctx.engine) {
		const studentEval = ctx.engine.eval ? fromPov(ctx.engine.eval, student) : null;
		lines.push(
			`- Stockfish evaluation for the student: ${formatScore(studentEval)} (${describeScore(ctx.engine.eval)}).`
		);
		for (const line of ctx.engine.lines.slice(0, 2)) {
			lines.push(`- Candidate ${line.rank}: ${line.firstMoveSan}, line ${pvTrim(line.san, 6)}.`);
		}
	}

	if (ctx.review) {
		const r = ctx.review;
		lines.push(
			`- The student's last move ${r.playedSan} was ${r.judgement.quality.toUpperCase()}. Best was ${r.bestSan ?? 'unknown'}.` +
				(r.judgement.cpLoss !== null && r.judgement.cpLoss > 0
					? ` It cost about ${(r.judgement.cpLoss / 100).toFixed(1)} pawns.`
					: '')
		);
		if (r.opponentBestReplySan) {
			lines.push(`- ${opponent}'s best reply now: ${r.opponentBestReplySan}.`);
		}
	}

	return lines.join('\n');
}

function capitalise(text: string) {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Keep only the first `plies` moves of a SAN line. */
function pvTrim(san: string, plies: number) {
	return san.split(' ').slice(0, plies).join(' ');
}
