<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Chess, type Square } from 'chess.js';
	import ChessBoard from '$lib/components/chess/ChessBoard.svelte';
	import GameControls from '$lib/components/chess/GameControls.svelte';
	import MoveQualityCard from '$lib/components/chess/MoveQualityCard.svelte';
	import MoveHistory from '$lib/components/chess/MoveHistory.svelte';
	import SessionBanner from '$lib/components/chess/SessionBanner.svelte';
	import CoachPanel from '$lib/components/coach/CoachPanel.svelte';
	import EnginePanel from '$lib/components/engine/EnginePanel.svelte';
	import SettingsModal from '$lib/components/settings/SettingsModal.svelte';
	import { engineLineColor } from '$lib/engine/line-colors';
	import { judgeMove, toWhitePov } from '$lib/engine/eval';
	import type { PreviewLine, PreviewReview } from '$lib/engine/preview';
	import { pvToSan, uciToSan } from '$lib/coach/context';
	import { gameStore } from '$lib/stores/game';
	import { engineStore } from '$lib/stores/engine';
	import { coachStore } from '$lib/stores/coach';
	import { sessionStore } from '$lib/stores/session';
	import { trainer } from '$lib/stores/trainer';

	const game = $derived($gameStore);
	const engine = $derived($engineStore);
	const session = $derived($sessionStore);

	type LookArrow = {
		from: Square;
		to: Square;
		color: string;
		index: number;
	};

	let settingsOpen = $state(false);
	let previewLines = $state<PreviewLine[]>([]);
	let previewLoading = $state(false);
	let previewRequestId = 0;
	let previewTimer: ReturnType<typeof setTimeout> | null = null;
	let hoveredLookArrowIndex = $state<number | null>(null);
	let pinnedLookArrowIndex = $state<number | null>(null);
	const highlightedLookArrowIndex = $derived(hoveredLookArrowIndex ?? pinnedLookArrowIndex);

	const inLookMode = $derived(
		session.started && session.appMode === 'training' && session.trainingPhase === 'look'
	);

	function buildPreviewFen(fen: string, move: { from: string; to: string }) {
		try {
			const chess = new Chess(fen);
			chess.move({ from: move.from, to: move.to, promotion: 'q' });
			return chess.fen();
		} catch {
			return null;
		}
	}

	const previewFen = $derived.by(() => {
		if (!inLookMode || !session.previewMove) {
			return null;
		}

		return buildPreviewFen(game.fen, session.previewMove);
	});

	/** Compare the previewed move with the engine's evaluation of the current position. */
	const previewReview = $derived.by<PreviewReview | null>(() => {
		if (!previewFen || !session.previewMove) {
			return null;
		}

		const candidateUci = `${session.previewMove.from}${session.previewMove.to}`;
		const candidateSan = uciToSan(game.fen, candidateUci) ?? candidateUci;
		const current = engine.fen === game.fen ? engine.analysis : null;
		const bestUci = current?.bestMove ?? null;
		const bestSan = bestUci ? uciToSan(game.fen, bestUci) : null;
		const evalBefore = current?.lines[0] ? toWhitePov(current.lines[0], game.status.turn) : null;

		const playedLine = current?.lines.find((line) => line.pv[0]?.slice(0, 4) === candidateUci);
		const evalAfter = playedLine
			? toWhitePov(playedLine, game.status.turn)
			: previewLines[0]
				? previewLines[0].score
				: null;

		const isEngineBest = Boolean(bestUci && bestUci.slice(0, 4) === candidateUci);
		return {
			candidateSan,
			bestSan,
			evalBefore,
			evalAfter,
			judgement: judgeMove(evalBefore, evalAfter, game.status.turn, { isEngineBest })
		};
	});

	$effect(() => {
		void engineStore.checkHealth();
		void coachStore.refreshModels();
	});

	// Look mode: analyse the position after the previewed move to show the opponent's best replies.
	$effect(() => {
		const fen = previewFen;
		if (!fen) {
			previewLines = [];
			previewLoading = false;
			hoveredLookArrowIndex = null;
			pinnedLookArrowIndex = null;
			if (previewTimer) {
				clearTimeout(previewTimer);
				previewTimer = null;
			}
			return;
		}

		const requestId = ++previewRequestId;
		previewLines = [];
		previewLoading = true;
		hoveredLookArrowIndex = null;
		pinnedLookArrowIndex = null;
		if (previewTimer) {
			clearTimeout(previewTimer);
		}

		previewTimer = setTimeout(() => {
			engineStore
				.peek(fen)
				.then((analysis) => {
					if (requestId !== previewRequestId) {
						return;
					}

					const turn: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';
					const seen = new Set<string>();
					previewLines = (analysis.lines ?? []).flatMap((line) => {
						const moveUci = line.pv[0]?.trim().toLowerCase() ?? '';
						if (moveUci.length < 4 || seen.has(moveUci)) {
							return [];
						}
						seen.add(moveUci);
						return [
							{
								moveUci,
								moveSan: uciToSan(fen, moveUci) ?? moveUci,
								pv: line.pv,
								pvSan: pvToSan(fen, line.pv, 8),
								depth: line.depth,
								score: toWhitePov(line, turn)
							}
						];
					});
					previewLoading = false;
				})
				.catch(() => {
					if (requestId !== previewRequestId) {
						return;
					}

					previewLines = [];
					previewLoading = false;
				});
		}, 150);
	});

	const lookArrows = $derived.by(() =>
		previewLines.reduce<LookArrow[]>((acc, line, index) => {
			const match = line.moveUci.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
			if (match) {
				acc.push({ from: match[1] as Square, to: match[2] as Square, color: engineLineColor(index), index });
			}
			return acc;
		}, [])
	);

	onDestroy(() => {
		if (previewTimer) {
			clearTimeout(previewTimer);
			previewTimer = null;
		}
		previewRequestId += 1;
		trainer.stop();
		engineStore.clear();
		coachStore.clear();
	});
</script>

<svelte:head>
	<title>ChatMate · Chess coach</title>
	<meta name="description" content="Play or analyse chess with Stockfish and an LLM coach that explains the why behind every move." />
</svelte:head>

<main class="mx-auto min-h-screen w-full max-w-7xl px-4 py-4 sm:px-6 lg:px-8 lg:py-6">
	<header class="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-zinc-300/70 bg-white/75 px-4 py-3 shadow-sm shadow-zinc-900/5 backdrop-blur">
		<div>
			<p class="font-mono text-[10px] uppercase tracking-[0.24em] text-zinc-500">ChatMate</p>
			<h1 class="font-display text-lg font-semibold leading-tight text-zinc-900">Chess coach that explains the why</h1>
		</div>
		<div class="flex items-center gap-2">
			<a
				href="https://github.com/arunoruto/ChatMate"
				target="_blank"
				rel="noreferrer"
				class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-700 transition hover:border-zinc-400 hover:text-zinc-900"
				aria-label="Open ChatMate repository on GitHub"
			>
				<svg viewBox="0 0 24 24" class="h-4 w-4" aria-hidden="true">
					<path
						d="M12 2C6.48 2 2 6.59 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.09.68-.22.68-.49 0-.24-.01-1.04-.01-1.88-2.78.62-3.37-1.21-3.37-1.21-.45-1.19-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .08 1.53 1.06 1.53 1.06.9 1.58 2.35 1.13 2.92.86.09-.67.35-1.13.64-1.39-2.22-.26-4.56-1.15-4.56-5.11 0-1.13.39-2.06 1.03-2.79-.11-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.07A9.3 9.3 0 0 1 12 6.48c.85 0 1.71.12 2.51.36 1.9-1.35 2.74-1.07 2.74-1.07.55 1.41.21 2.45.1 2.71.64.73 1.03 1.66 1.03 2.79 0 3.97-2.34 4.85-4.57 5.11.36.32.68.94.68 1.89 0 1.36-.01 2.45-.01 2.78 0 .27.18.59.69.49A10.26 10.26 0 0 0 22 12.25C22 6.59 17.52 2 12 2z"
						fill="currentColor"
					></path>
				</svg>
			</a>
			<button
				type="button"
				onclick={() => (settingsOpen = true)}
				class="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-800"
			>
				Settings
			</button>
		</div>
	</header>

	<section class="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:gap-6">
		<div class="space-y-4">
			<SessionBanner />
			<ChessBoard {lookArrows} previewOpponentLoading={previewLoading} {highlightedLookArrowIndex} />
			<GameControls />
			<MoveHistory />
		</div>

		<div class="space-y-4">
			<CoachPanel />
			<MoveQualityCard
				{previewReview}
				{previewLines}
				{previewLoading}
				{pinnedLookArrowIndex}
				{highlightedLookArrowIndex}
				onHoverPreviewLine={(index) => {
					hoveredLookArrowIndex = index;
				}}
				onTogglePinnedPreviewLine={(index) => {
					pinnedLookArrowIndex = pinnedLookArrowIndex === index ? null : index;
				}}
			/>
			<EnginePanel />
		</div>
	</section>

	<SettingsModal bind:open={settingsOpen} />
</main>
