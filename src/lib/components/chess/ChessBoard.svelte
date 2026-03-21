<script lang="ts">
	import type { PieceSymbol, Square } from 'chess.js';
	import { BOARD_SQUARES } from '$lib/chess/game';
	import { getPieceGlyph } from '$lib/chess/pieces';
	import { engineLineColor } from '$lib/engine/line-colors';
	import { gameStore } from '$lib/stores/game';
	import { engineStore } from '$lib/stores/engine';
	import { sessionStore } from '$lib/stores/session';

	const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
 
	type BoardPiece = {
		color: 'w' | 'b';
		type: PieceSymbol;
	};

	type RecommendedMove = {
		from: Square;
		to: Square;
		color: ReturnType<typeof engineLineColor>;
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

	const orderedSquares = $derived.by(() => {
		if (game.orientation === 'white') {
			return BOARD_SQUARES;
		}

		return [...BOARD_SQUARES].reverse() as Square[];
	});

	const fileLabels = $derived.by(() => {
		if (game.orientation === 'white') {
			return files;
		}

		return [...files].reverse();
	});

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

			const square = `${file}${rank}` as Square;
			board[square] = {
				color: token === token.toUpperCase() ? 'w' : 'b',
				type: token.toLowerCase() as PieceSymbol
			};

			fileIndex += 1;
		}

		return board;
	});

	const visiblePiecesBySquare = $derived.by(() => {
		if (
			!session.started ||
			session.appMode !== 'training' ||
			session.trainingPhase !== 'look' ||
			!session.previewMove
		) {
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

	function isLightSquare(square: Square) {
		const fileIndex = square.charCodeAt(0) - 97;
		const rank = Number(square[1]);
		return (fileIndex + rank) % 2 === 1;
	}

	function onSquareClick(square: Square) {
		if (!session.started) {
			return;
		}

		const playerTurnCode = session.playerColor === 'white' ? 'w' : 'b';
		if (game.status.turn !== playerTurnCode) {
			return;
		}

		if (game.selectedSquare) {
			if (session.appMode === 'training' && session.trainingPhase === 'look') {
				if (game.legalTargets.includes(square)) {
					sessionStore.setPreviewMove({ from: game.selectedSquare, to: square });
				} else {
					sessionStore.clearPreviewMove();
				}
				gameStore.selectSquare(square);
				return;
			}

			gameStore.moveFromSelection(square);
			return;
		}

		if (session.appMode === 'training' && session.trainingPhase === 'look') {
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
		if (!game.lastMove) {
			return false;
		}

		return game.lastMove.from === square || game.lastMove.to === square;
	}

	const recommendedMoves = $derived.by(() => {
		if (!session.showTopMoves) {
			return [] as RecommendedMove[];
		}

		const lineMoves =
			engine.analysis?.lines
				.map((line) => line.pv[0]?.trim().toLowerCase() ?? '')
				.filter((move) => move.length > 0) ?? [];

		const fallback = engine.analysis?.bestMove?.trim().toLowerCase();
		const candidates = lineMoves.length > 0 ? lineMoves : fallback ? [fallback] : [];

		return candidates.reduce<RecommendedMove[]>((acc, move, index) => {
				const match = move.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
				if (!match) {
					return acc;
				}

				acc.push({
					from: match[1] as Square,
					to: match[2] as Square,
					color: engineLineColor(index),
					index
				});

				return acc;
			}, []);
	});

	function squareCenter(square: Square) {
		const file = square.charCodeAt(0) - 97;
		const rank = Number(square[1]);

		const x = game.orientation === 'white' ? file + 0.5 : 7 - file + 0.5;
		const y = game.orientation === 'white' ? 8 - rank + 0.5 : rank - 1 + 0.5;

		return { x, y };
	}

	const engineArrows = $derived.by(() =>
		recommendedMoves.map((move) => {
			const from = squareCenter(move.from);
			const to = squareCenter(move.to);
			return {
				x1: from.x,
				y1: from.y,
				x2: to.x,
				y2: to.y,
				color: move.color,
				index: move.index
			};
		})
	);

	const previewArrows = $derived.by(() =>
		lookArrows.reduce<
			{
				x1: number;
				y1: number;
				x2: number;
				y2: number;
				color: string;
				index: number;
			}[]
		>((acc, move) => {
			const fromMatch = move.from.match(/^[a-h][1-8]$/);
			const toMatch = move.to.match(/^[a-h][1-8]$/);
			if (!fromMatch || !toMatch) {
				return acc;
			}

			const from = squareCenter(move.from as Square);
			const to = squareCenter(move.to as Square);
			acc.push({
				x1: from.x,
				y1: from.y,
				x2: to.x,
				y2: to.y,
				color: move.color,
				index: move.index
			});
			return acc;
		}, [])
	);

	const activeArrows = $derived.by(() => {
		const inLookPreview =
			session.started &&
			session.appMode === 'training' &&
			session.trainingPhase === 'look' &&
			Boolean(session.previewMove);

		if (inLookPreview) {
			if (highlightedLookArrowIndex !== null) {
				const highlighted = previewArrows.find((arrow) => arrow.index === highlightedLookArrowIndex);
				return highlighted ? [highlighted] : previewArrows;
			}

			return previewArrows;
		}

		return engineArrows;
	});

	function rankLabel(square: Square) {
		const rank = square[1];
		if (game.orientation === 'white') {
			return square[0] === 'a' ? rank : '';
		}

		return square[0] === 'h' ? rank : '';
	}

	function fileLabel(square: Square) {
		const file = square[0];
		if (game.orientation === 'white') {
			return square[1] === '1' ? file : '';
		}

		return square[1] === '8' ? file : '';
	}
</script>

<section class="w-full max-w-[44rem] rounded-2xl border border-zinc-300/70 bg-white/80 p-3 shadow-xl shadow-zinc-900/5 backdrop-blur">
	<div class="mb-3 flex items-center justify-between gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-zinc-100">
		<div>
			<p class="font-display text-base">Live Board</p>
			<p class="text-xs text-zinc-300">Turn: {game.status.turn === 'w' ? 'White' : 'Black'}</p>
		</div>
		<div class="text-right text-xs">
			{#if game.status.isCheckmate}
				<p class="font-semibold text-red-300">Checkmate</p>
			{:else if game.status.isDraw}
				<p class="font-semibold text-amber-200">Draw</p>
			{:else if game.status.inCheck}
				<p class="font-semibold text-orange-300">Check</p>
			{/if}
		</div>
	</div>

	<div class="relative grid grid-cols-8 overflow-hidden rounded-xl border border-zinc-700 shadow-inner shadow-zinc-900/20">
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

		{#each orderedSquares as square (square)}
			{@const lightSquare = isLightSquare(square)}
			{@const piece = visiblePiecesBySquare[square]}
			{@const playerTurnCode = session.playerColor === 'white' ? 'w' : 'b'}
			{@const boardLocked = !session.started || game.status.turn !== playerTurnCode}
			<button
				type="button"
				disabled={boardLocked}
				class={`group relative aspect-square w-full select-none border border-zinc-900/5 transition ${
					lightSquare ? 'bg-board-light' : 'bg-board-dark'
				} ${isSelected(square) ? 'ring-2 ring-inset ring-amber-400' : ''} ${
					isLastMoveSquare(square) ? 'shadow-[inset_0_0_0_3px_rgba(245,158,11,0.45)]' : ''
				} ${boardLocked ? 'cursor-not-allowed opacity-90' : ''}`}
				onclick={() => onSquareClick(square)}
				aria-label={`Square ${square}`}
			>
				{#if rankLabel(square)}
					<span class={`pointer-events-none absolute left-1 top-0.5 text-[10px] font-semibold ${
						lightSquare ? 'text-zinc-900/55' : 'text-amber-100/80'
					}`}>
						{rankLabel(square)}
					</span>
				{/if}

				{#if fileLabel(square)}
					<span class={`pointer-events-none absolute bottom-0.5 right-1 text-[10px] font-semibold ${
						lightSquare ? 'text-zinc-900/55' : 'text-amber-100/80'
					}`}>
						{fileLabel(square)}
					</span>
				{/if}

				{#if isLegalTarget(square)}
					<span class="pointer-events-none absolute inset-0 grid place-items-center">
						<span class={`h-3.5 w-3.5 rounded-full ${piece ? 'bg-red-500/65' : 'bg-amber-500/60'}`}></span>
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

	<div class="mt-3 flex items-center justify-between px-1 text-xs text-zinc-500">
		<span>Files: {fileLabels.join(' ')}</span>
		<span>{game.history.length} half-moves</span>
	</div>
	{#if previewOpponentLoading && session.started && session.appMode === 'training' && session.trainingPhase === 'look' && session.previewMove}
		<p class="mt-2 px-1 text-[11px] text-zinc-500">Analyzing preview opponent arrows...</p>
	{/if}
</section>
