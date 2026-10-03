<script lang="ts">
	import type { PieceSymbol, Square } from 'chess.js';
	import { BOARD_SQUARES } from '$lib/chess/game';
	import { getPieceGlyph } from '$lib/chess/pieces';
	import { engineLineColor } from '$lib/engine/line-colors';
	import { formatScore, toWhitePov, winProbability, type Score } from '$lib/engine/eval';
	import { gameStore, isPromotionMove } from '$lib/stores/game';
	import { engineStore } from '$lib/stores/engine';
	import { sessionStore } from '$lib/stores/session';
	import { trainer } from '$lib/stores/trainer';

	const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

	type BoardPiece = {
		color: 'w' | 'b';
		type: PieceSymbol;
	};

	type Arrow = {
		x1: number;
		y1: number;
		x2: number;
		y2: number;
		color: string;
		index: number;
	};

	type LookArrow = {
		from: string;
		to: string;
		color: string;
		index: number;
	};

	let {
		lookArrows = [],
		previewOpponentLoading = false,
		highlightedLookArrowIndex = null
	}: {
		lookArrows?: LookArrow[];
		previewOpponentLoading?: boolean;
		highlightedLookArrowIndex?: number | null;
	} = $props();

	const game = $derived($gameStore);
	const engine = $derived($engineStore);
	const session = $derived($sessionStore);

	let pendingPromotion = $state<{ from: Square; to: Square } | null>(null);

	const playerTurnCode = $derived(session.playerColor === 'white' ? 'w' : 'b');
	const inLookMode = $derived(
		session.started && session.appMode === 'training' && session.trainingPhase === 'look'
	);
	const boardLocked = $derived(
		!session.started ||
			session.computerThinking ||
			(session.appMode === 'training' && game.status.turn !== playerTurnCode)
	);

	const orderedSquares = $derived(
		game.orientation === 'white' ? BOARD_SQUARES : ([...BOARD_SQUARES].reverse() as Square[])
	);

	const piecesBySquare = $derived.by(() => {
		const board: Record<Square, BoardPiece | null> = Object.fromEntries(
			BOARD_SQUARES.map((square) => [square, null])
		) as Record<Square, BoardPiece | null>;

		const [placement = ''] = game.fen.split(' ');
		let rank = 8;
		let fileIndex = 0;

		for (const token of placement) {
			if (token === '/') {
				rank -= 1;
				fileIndex = 0;
				continue;
			}

			const skip = Number(token);
			if (!Number.isNaN(skip)) {
				fileIndex += skip;
				continue;
			}

			const file = files[fileIndex];
			if (!file) {
				continue;
			}

			board[`${file}${rank}` as Square] = {
				color: token === token.toUpperCase() ? 'w' : 'b',
				type: token.toLowerCase() as PieceSymbol
			};
			fileIndex += 1;
		}

		return board;
	});

	const visiblePiecesBySquare = $derived.by(() => {
		if (!inLookMode || !session.previewMove) {
			return piecesBySquare;
		}

		const from = session.previewMove.from as Square;
		const to = session.previewMove.to as Square;
		const movingPiece = piecesBySquare[from];
		if (!movingPiece) {
			return piecesBySquare;
		}

		const previewBoard = { ...piecesBySquare };
		previewBoard[from] = null;
		previewBoard[to] = movingPiece;
		return previewBoard;
	});

	/** White-POV score of the position on the board (only when the analysis matches it). */
	const boardScore = $derived.by<Score | null>(() => {
		if (!engine.analysis || engine.fen !== game.fen) {
			return null;
		}

		const top = engine.analysis.lines[0] ?? engine.analysis;
		return toWhitePov(top, game.status.turn);
	});
	const whiteShare = $derived(winProbability(boardScore));

	function isLightSquare(square: Square) {
		const fileIndex = square.charCodeAt(0) - 97;
		const rank = Number(square[1]);
		return (fileIndex + rank) % 2 === 1;
	}

	function commitMove(from: Square, to: Square, promotion?: PieceSymbol) {
		pendingPromotion = null;
		void trainer.playerMove(from, to, promotion);
	}

	function onSquareClick(square: Square) {
		if (boardLocked) {
			return;
		}

		pendingPromotion = null;

		if (game.selectedSquare) {
			const from = game.selectedSquare;
			if (game.legalTargets.includes(square)) {
				if (inLookMode) {
					sessionStore.setPreviewMove({ from, to: square });
					gameStore.selectSquare(square);
					return;
				}

				if (isPromotionMove(from, square)) {
					pendingPromotion = { from, to: square };
					return;
				}

				commitMove(from, square);
				return;
			}

			if (inLookMode) {
				sessionStore.clearPreviewMove();
			}
			gameStore.selectSquare(square);
			return;
		}

		if (inLookMode) {
			sessionStore.clearPreviewMove();
		}
		gameStore.selectSquare(square);
	}

	function isSelected(square: Square) {
		return game.selectedSquare === square;
	}

	function isLegalTarget(square: Square) {
		return game.legalTargets.includes(square);
	}

	function isLastMoveSquare(square: Square) {
		return game.lastMove?.from === square || game.lastMove?.to === square;
	}

	function squareCenter(square: Square) {
		const file = square.charCodeAt(0) - 97;
		const rank = Number(square[1]);
		const x = game.orientation === 'white' ? file + 0.5 : 7 - file + 0.5;
		const y = game.orientation === 'white' ? 8 - rank + 0.5 : rank - 1 + 0.5;
		return { x, y };
	}

	function toArrow(from: Square, to: Square, color: string, index: number): Arrow {
		const a = squareCenter(from);
		const b = squareCenter(to);
		return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, color, index };
	}

	const engineArrows = $derived.by<Arrow[]>(() => {
		if (!session.showTopMoves || !engine.analysis || engine.fen !== game.fen) {
			return [];
		}

		const moves = engine.analysis.lines
			.map((line) => line.pv[0]?.trim().toLowerCase() ?? '')
			.filter((move) => move.length >= 4);
		const candidates = moves.length ? moves : engine.analysis.bestMove ? [engine.analysis.bestMove] : [];

		return candidates.flatMap((move, index) => {
			const match = move.match(/^([a-h][1-8])([a-h][1-8])/);
			return match ? [toArrow(match[1] as Square, match[2] as Square, engineLineColor(index), index)] : [];
		});
	});

	const previewArrows = $derived.by<Arrow[]>(() =>
		lookArrows.flatMap((move) =>
			/^[a-h][1-8]$/.test(move.from) && /^[a-h][1-8]$/.test(move.to)
				? [toArrow(move.from as Square, move.to as Square, move.color, move.index)]
				: []
		)
	);

	const activeArrows = $derived.by(() => {
		if (inLookMode && session.previewMove) {
			if (highlightedLookArrowIndex !== null) {
				const highlighted = previewArrows.find((arrow) => arrow.index === highlightedLookArrowIndex);
				return highlighted ? [highlighted] : previewArrows;
			}
			return previewArrows;
		}

		return engineArrows;
	});

	function rankLabel(square: Square) {
		const edgeFile = game.orientation === 'white' ? 'a' : 'h';
		return square[0] === edgeFile ? square[1] : '';
	}

	function fileLabel(square: Square) {
		const edgeRank = game.orientation === 'white' ? '1' : '8';
		return square[1] === edgeRank ? square[0] : '';
	}

	const statusText = $derived.by(() => {
		if (game.status.isCheckmate) {
			return { text: 'Checkmate', tone: 'text-red-300' };
		}
		if (game.status.isStalemate) {
			return { text: 'Stalemate', tone: 'text-amber-200' };
		}
		if (game.status.isDraw) {
			return { text: 'Draw', tone: 'text-amber-200' };
		}
		if (game.status.inCheck) {
			return { text: 'Check', tone: 'text-orange-300' };
		}
		if (session.computerThinking) {
			return { text: 'Computer is thinking…', tone: 'text-zinc-300' };
		}
		return null;
	});

	const promotionPieces: PieceSymbol[] = ['q', 'r', 'b', 'n'];
</script>

<section class="w-full rounded-2xl border border-zinc-300/70 bg-white/80 p-3 shadow-xl shadow-zinc-900/5 backdrop-blur">
	<div class="mb-3 flex items-center justify-between gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-zinc-100">
		<div>
			<p class="font-display text-base">
				{game.status.turn === 'w' ? 'White' : 'Black'} to move
			</p>
			<p class="text-xs text-zinc-300">
				{#if session.started}
					{session.appMode === 'training' ? `You play ${session.playerColor}` : 'Analysis board · move either side'}
				{:else}
					Press Play to start
				{/if}
			</p>
		</div>
		<div class="text-right">
			{#if statusText}
				<p class={`text-xs font-semibold ${statusText.tone}`}>{statusText.text}</p>
			{/if}
			<p class="font-mono text-sm text-zinc-200" title="Stockfish evaluation, White's point of view">
				{boardScore ? formatScore(boardScore) : engine.status === 'analyzing' ? '…' : ''}
			</p>
		</div>
	</div>

	<div class="flex gap-2">
		<!-- Eval bar -->
		<div
			class="relative hidden w-3 shrink-0 overflow-hidden rounded-md border border-zinc-700 bg-zinc-800 sm:block"
			role="img"
			aria-label={`Evaluation ${boardScore ? formatScore(boardScore) : 'unknown'}`}
		>
			<div
				class="absolute inset-x-0 bg-zinc-50 transition-[height] duration-500"
				style={`height:${whiteShare}%; ${game.orientation === 'white' ? 'bottom:0' : 'top:0'}`}
			></div>
			<div class="absolute inset-x-0 top-1/2 h-px bg-amber-500/70"></div>
		</div>

		<div class="relative grid min-w-0 flex-1 grid-cols-8 overflow-hidden rounded-xl border border-zinc-700 shadow-inner shadow-zinc-900/20">
			{#if activeArrows.length > 0}
				<svg class="pointer-events-none absolute inset-0 z-20 h-full w-full" viewBox="0 0 8 8" preserveAspectRatio="none" aria-hidden="true">
					<defs>
						{#each activeArrows as arrow, markerIndex (`${arrow.index}-${markerIndex}`)}
							<marker id={`board-arrow-head-${markerIndex}`} markerWidth="0.45" markerHeight="0.45" refX="0.34" refY="0.22" orient="auto">
								<path d="M0,0 L0.44,0.22 L0,0.44 Z" fill={arrow.color} />
							</marker>
						{/each}
					</defs>
					{#each activeArrows as arrow, markerIndex (`${arrow.index}-${markerIndex}`)}
						<line
							x1={arrow.x1}
							y1={arrow.y1}
							x2={arrow.x2}
							y2={arrow.y2}
							stroke={arrow.color}
							stroke-width="0.14"
							stroke-linecap="round"
							marker-end={`url(#board-arrow-head-${markerIndex})`}
							opacity={arrow.index === 0 ? '0.92' : '0.72'}
						/>
						<circle cx={arrow.x1} cy={arrow.y1} r="0.17" fill={arrow.color} opacity={arrow.index === 0 ? '0.85' : '0.6'} />
					{/each}
				</svg>
			{/if}

			{#if pendingPromotion}
				<div class="absolute inset-0 z-30 grid place-items-center bg-zinc-900/55 backdrop-blur-[1px]">
					<div class="rounded-xl border border-zinc-300 bg-white p-3 shadow-xl">
						<p class="mb-2 text-center text-xs font-semibold uppercase tracking-wide text-zinc-600">Promote to</p>
						<div class="flex gap-2">
							{#each promotionPieces as piece (piece)}
								<button
									type="button"
									class="grid h-12 w-12 place-items-center rounded-lg border border-zinc-300 bg-board-light text-3xl leading-none transition hover:border-amber-500 hover:bg-amber-100"
									onclick={() => commitMove(pendingPromotion!.from, pendingPromotion!.to, piece)}
									aria-label={`Promote to ${piece}`}
								>
									{getPieceGlyph(game.status.turn, piece)}
								</button>
							{/each}
						</div>
						<button
							type="button"
							class="mt-2 w-full text-center text-xs text-zinc-500 hover:text-zinc-800"
							onclick={() => (pendingPromotion = null)}
						>
							Cancel
						</button>
					</div>
				</div>
			{/if}

			{#each orderedSquares as square (square)}
				{@const lightSquare = isLightSquare(square)}
				{@const piece = visiblePiecesBySquare[square]}
				<button
					type="button"
					disabled={boardLocked}
					class={`group relative aspect-square w-full select-none border border-zinc-900/5 transition ${
						lightSquare ? 'bg-board-light' : 'bg-board-dark'
					} ${isSelected(square) ? 'ring-2 ring-inset ring-amber-400' : ''} ${
						isLastMoveSquare(square) ? 'shadow-[inset_0_0_0_3px_rgba(245,158,11,0.45)]' : ''
					} ${boardLocked ? 'cursor-not-allowed' : 'cursor-pointer'}`}
					onclick={() => onSquareClick(square)}
					aria-label={`Square ${square}`}
				>
					{#if rankLabel(square)}
						<span class={`pointer-events-none absolute left-1 top-0.5 text-[10px] font-semibold ${lightSquare ? 'text-zinc-900/55' : 'text-amber-100/80'}`}>
							{rankLabel(square)}
						</span>
					{/if}

					{#if fileLabel(square)}
						<span class={`pointer-events-none absolute bottom-0.5 right-1 text-[10px] font-semibold ${lightSquare ? 'text-zinc-900/55' : 'text-amber-100/80'}`}>
							{fileLabel(square)}
						</span>
					{/if}

					{#if isLegalTarget(square)}
						<span class="pointer-events-none absolute inset-0 grid place-items-center">
							<span class={`rounded-full ${piece ? 'h-full w-full border-4 border-red-500/55 bg-transparent' : 'h-3.5 w-3.5 bg-amber-500/60'}`}></span>
						</span>
					{/if}

					{#if piece}
						<span
							class={`pointer-events-none grid h-full place-items-center text-[2.15rem] leading-none transition sm:text-[2.7rem] group-active:scale-95 ${
								piece.color === 'w'
									? 'text-zinc-50 [text-shadow:0_1px_0_rgba(0,0,0,1),0_0_2px_rgba(0,0,0,0.98),0_0_7px_rgba(0,0,0,0.58)]'
									: 'text-zinc-950 [text-shadow:0_1px_0_rgba(255,255,255,0.8),0_0_2px_rgba(255,255,255,0.72),0_0_8px_rgba(255,255,255,0.48)]'
							}`}
						>
							{getPieceGlyph(piece.color, piece.type)}
						</span>
					{/if}
				</button>
			{/each}
		</div>
	</div>

	<div class="mt-2 flex items-center justify-between px-1 text-xs text-zinc-500">
		<span>
			{#if inLookMode && session.previewMove}
				Previewing {session.previewMove.from}→{session.previewMove.to}{previewOpponentLoading ? ' · analysing replies…' : ''}
			{:else if inLookMode}
				Look mode: pick a move to preview the opponent's replies before committing
			{:else}
				&nbsp;
			{/if}
		</span>
		<span>{game.history.length} half-moves</span>
	</div>
</section>
