<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Chess } from 'chess.js';
	import ChessBoard from '$lib/components/chess/ChessBoard.svelte';
	import GameControls from '$lib/components/chess/GameControls.svelte';
	import MoveQualityCard from '$lib/components/chess/MoveQualityCard.svelte';
	import MoveHistory from '$lib/components/chess/MoveHistory.svelte';
	import SessionBanner from '$lib/components/chess/SessionBanner.svelte';
	import CoachPanel from '$lib/components/coach/CoachPanel.svelte';
	import EnginePanel from '$lib/components/engine/EnginePanel.svelte';
	import SettingsModal from '$lib/components/settings/SettingsModal.svelte';
	import type { Square } from 'chess.js';
	import { engineLineColor } from '$lib/engine/line-colors';
	import { gameStore } from '$lib/stores/game';
	import { engineStore } from '$lib/stores/engine';
	import { coachStore } from '$lib/stores/coach';
	import { sessionStore } from '$lib/stores/session';
	import { analyzeWithStockfish } from '$lib/engine/client';

	const game = $derived($gameStore);
	const engine = $derived($engineStore);
	const session = $derived($sessionStore);

	type PlayerTurnSnapshot = {
		fen: string;
		bestMove: string | null;
		candidates: string[];
		scoreByMove: Record<string, number | null>;
		opponentReplyByMove: Record<string, string | null>;
	};

	type PreviewReview = {
		candidateMove: string;
		evalLossCp: number | null;
		quality: 'best' | 'good' | 'inaccuracy' | 'mistake';
		opponentTopMoves: string[];
	};

	type PreviewOpponentLine = {
		moveUci: string;
		pv: string[];
		depth: number;
		scoreCp: number | null;
		scoreMate: number | null;
	};

	type LookArrow = {
		from: Square;
		to: Square;
		color: string;
		index: number;
	};

	function buildPreviewFen(fen: string, move: { from: string; to: string }) {
		try {
			const chess = new Chess(fen);
			chess.move({ from: move.from, to: move.to, promotion: 'q' });
			return chess.fen();
		} catch {
			return null;
		}
	}

	function normalizeToWhitePov(value: number, turnCode: 'w' | 'b') {
		return turnCode === 'w' ? value : -value;
	}

	function lineScoreCp(scoreCp: number | null, scoreMate: number | null, turnCode: 'w' | 'b') {
		if (scoreMate !== null) {
			const normalized = normalizeToWhitePov(scoreMate, turnCode);
			return normalized > 0 ? 100000 - normalized : -100000 - normalized;
		}

		if (scoreCp !== null) {
			return normalizeToWhitePov(scoreCp, turnCode);
		}

		return null;
	}

	function qualityFromEvalLoss(evalLossCp: number | null): 'best' | 'good' | 'inaccuracy' | 'mistake' {
		if (evalLossCp === null || evalLossCp <= 20) {
			return 'best';
		}

		if (evalLossCp <= 80) {
			return 'good';
		}

		if (evalLossCp <= 180) {
			return 'inaccuracy';
		}

		return 'mistake';
	}

	function computePreviewReview(
		move: { from: string; to: string },
		snapshot: PlayerTurnSnapshot | null
	): PreviewReview | null {
		if (!snapshot) {
			return null;
		}

		const candidateMove = `${move.from}${move.to}`;
		const bestMove = snapshot.bestMove?.slice(0, 4) ?? null;
		const bestScore = bestMove ? snapshot.scoreByMove[bestMove] ?? null : null;
		const candidateScore = snapshot.scoreByMove[candidateMove] ?? null;
		const evalLossCp =
			bestScore !== null && candidateScore !== null ? Math.max(0, bestScore - candidateScore) : null;

		return {
			candidateMove,
			evalLossCp,
			quality: qualityFromEvalLoss(evalLossCp),
			opponentTopMoves: snapshot.opponentReplyByMove[candidateMove]
				? [snapshot.opponentReplyByMove[candidateMove] as string]
				: []
		};
	}

	let lastAnalyzedFen = '';
	let healthChecked = false;
	let coachConfigured = false;
	let settingsOpen = $state(false);
	let previousFen = '';
	let previousHistoryLength = 0;
	let lastAiMoveFen = '';
	let lastReviewMoveIndex = -1;
	let aiMoveInFlight = false;
	let latestPlayerTurnSnapshot: PlayerTurnSnapshot | null = null;
	let previewOpponentLines = $state<PreviewOpponentLine[]>([]);
	let previewOpponentLoading = $state(false);
	let previewOpponentRequestId = 0;
	let previewOpponentTimer: ReturnType<typeof setTimeout> | null = null;
	let hoveredLookArrowIndex = $state<number | null>(null);
	let pinnedLookArrowIndex = $state<number | null>(null);
	const highlightedLookArrowIndex = $derived.by(() => hoveredLookArrowIndex ?? pinnedLookArrowIndex);

	const previewFen = $derived.by(() => {
		if (!session.started || session.appMode !== 'training' || session.trainingPhase !== 'look') {
			return null;
		}

		if (!session.previewMove) {
			return null;
		}

		return buildPreviewFen(game.fen, session.previewMove);
	});

	const previewReview = $derived.by(() => {
		if (!session.started || session.appMode !== 'training' || session.trainingPhase !== 'look') {
			return null;
		}

		if (!session.previewMove) {
			return null;
		}

		const baseReview = computePreviewReview(session.previewMove, latestPlayerTurnSnapshot);
		if (!baseReview) {
			return null;
		}

		if (previewOpponentLines.length > 0) {
			return {
				...baseReview,
				opponentTopMoves: previewOpponentLines
					.map((line) => line.moveUci)
					.filter((move, index, all) => move.length >= 4 && all.indexOf(move) === index)
			};
		}

		return baseReview;
	});

	const previewTurnCode = $derived.by<'w' | 'b'>(() => {
		if (!previewFen) {
			return game.status.turn;
		}

		const fenTurn = previewFen.split(' ')[1];
		return fenTurn === 'b' ? 'b' : 'w';
	});

	$effect(() => {
		if (healthChecked) {
			return;
		}

		healthChecked = true;
		void engineStore.checkHealth();
	});

	$effect(() => {
		if (coachConfigured) {
			return;
		}

		coachConfigured = true;
		void coachStore.refreshModels();
	});

	$effect(() => {
		if (!session.started) {
			lastAnalyzedFen = '';
			lastCoachKey = '';
			lastAiMoveFen = '';
			lastReviewMoveIndex = -1;
			aiMoveInFlight = false;
			previousFen = game.fen;
			previousHistoryLength = game.history.length;
			latestPlayerTurnSnapshot = null;
			previewOpponentLines = [];
			previewOpponentLoading = false;
			hoveredLookArrowIndex = null;
			pinnedLookArrowIndex = null;
			previewOpponentRequestId += 1;
			if (previewOpponentTimer) {
				clearTimeout(previewOpponentTimer);
				previewOpponentTimer = null;
			}
			return;
		}

		if (!session.started) {
			return;
		}

		const fen = game.fen;
		if (!fen || fen === lastAnalyzedFen) {
			return;
		}

		lastAnalyzedFen = fen;
		engineStore.analyzePosition(fen);
	});

	$effect(() => {
		if (!previewFen) {
			previewOpponentLines = [];
			previewOpponentLoading = false;
			hoveredLookArrowIndex = null;
			pinnedLookArrowIndex = null;
			if (previewOpponentTimer) {
				clearTimeout(previewOpponentTimer);
				previewOpponentTimer = null;
			}
			return;
		}

		const requestId = ++previewOpponentRequestId;
		previewOpponentLines = [];
		previewOpponentLoading = true;
		hoveredLookArrowIndex = null;
		pinnedLookArrowIndex = null;
		if (previewOpponentTimer) {
			clearTimeout(previewOpponentTimer);
		}

		previewOpponentTimer = setTimeout(() => {
			void analyzeWithStockfish({
				fen: previewFen,
				depth: engine.depth,
				movetimeMs: engine.movetimeMs,
				multiPv: engine.multiPv,
				limitStrength: engine.limitStrength,
				elo: engine.elo
			})
				.then((analysis) => {
					if (requestId !== previewOpponentRequestId) {
						return;
					}

					previewOpponentLines = (analysis.lines ?? [])
						.map((line) => {
							const moveUci = line.pv[0]?.trim().toLowerCase() ?? '';
							return {
								moveUci,
								pv: line.pv,
								depth: line.depth,
								scoreCp: line.scoreCp,
								scoreMate: line.scoreMate
							};
						})
						.filter(
							(line, index, all) =>
								line.moveUci.length >= 4 && all.findIndex((other) => other.moveUci === line.moveUci) === index
						);
					previewOpponentLoading = false;
				})
				.catch(() => {
					if (requestId !== previewOpponentRequestId) {
						return;
					}

					previewOpponentLines = [];
					previewOpponentLoading = false;
				});
		}, 180);
	});

	const lookArrows = $derived.by(() => {
		return previewOpponentLines.reduce<LookArrow[]>((acc, line, index) => {
			const match = line.moveUci.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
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

	$effect(() => {
		if (!session.started || engine.status !== 'ready' || !engine.analysis) {
			return;
		}

		const playerTurnCode = session.playerColor === 'white' ? 'w' : 'b';
		if (game.status.turn !== playerTurnCode) {
			return;
		}

		latestPlayerTurnSnapshot = {
			fen: game.fen,
			bestMove: engine.analysis.bestMove,
			candidates: (engine.analysis.lines ?? []).map((line) => line.pv[0] ?? '').filter((move) => move.length > 0),
			scoreByMove: Object.fromEntries(
				(engine.analysis.lines ?? []).map((line) => {
					const move = line.pv[0] ?? '';
					return [move.slice(0, 4), lineScoreCp(line.scoreCp, line.scoreMate, game.status.turn)];
				})
			),
			opponentReplyByMove: Object.fromEntries(
				(engine.analysis.lines ?? []).map((line) => {
					const move = (line.pv[0] ?? '').slice(0, 4);
					const reply = line.pv[1] ?? null;
					return [move, reply];
				})
			)
		};
	});

	$effect(() => {
		if (!session.started || !engine.analysis?.bestMove) {
			return;
		}

		const playerTurnCode = session.playerColor === 'white' ? 'w' : 'b';
		const aiTurnCode = playerTurnCode === 'w' ? 'b' : 'w';

		if (game.status.turn !== aiTurnCode) {
			return;
		}

		if (engine.status !== 'ready') {
			return;
		}

		if (engine.fen !== game.fen) {
			return;
		}

		if (aiMoveInFlight) {
			return;
		}

		if (lastAiMoveFen === game.fen) {
			return;
		}

		aiMoveInFlight = true;
		lastAiMoveFen = game.fen;
		gameStore.moveUci(engine.analysis.bestMove);
		queueMicrotask(() => {
			aiMoveInFlight = false;
		});
	});

	$effect(() => {
		if (!session.started) {
			return;
		}

		const historyLength = game.history.length;
		if (historyLength <= previousHistoryLength) {
			previousHistoryLength = historyLength;
			previousFen = game.fen;
			return;
		}

		sessionStore.clearPreviewMove();

		const lastMove = game.lastMove;
		const moveIndex = historyLength;
		if (!lastMove || moveIndex === lastReviewMoveIndex) {
			previousHistoryLength = historyLength;
			previousFen = game.fen;
			return;
		}

		const moverTurn = game.status.turn === 'w' ? 'black' : 'white';
		if (moverTurn !== session.playerColor) {
			previousHistoryLength = historyLength;
			previousFen = game.fen;
			return;
		}

		const playedMove = `${lastMove.from}${lastMove.to}`;
		let playedRank: number | null = null;
		let bestMove: string | null = null;
		let totalCandidates = 0;
		let evalLossCp: number | null = null;

		if (latestPlayerTurnSnapshot && latestPlayerTurnSnapshot.fen === previousFen) {
			const candidates = latestPlayerTurnSnapshot.candidates;
			totalCandidates = candidates.length;
			bestMove = latestPlayerTurnSnapshot.bestMove;
			const rankIndex = candidates.findIndex((move) => move.startsWith(playedMove));
			playedRank = rankIndex === -1 ? null : rankIndex + 1;

			const bestScore = bestMove ? latestPlayerTurnSnapshot.scoreByMove[bestMove.slice(0, 4)] ?? null : null;
			const playedScore = latestPlayerTurnSnapshot.scoreByMove[playedMove] ?? null;
			if (bestScore !== null && playedScore !== null) {
				evalLossCp = Math.max(0, bestScore - playedScore);
			}
		}

		const quality = qualityFromEvalLoss(evalLossCp);

		sessionStore.setLastPlayerMoveReview({
			playedMove,
			bestMove,
			playedRank,
			totalCandidates,
			evalLossCp,
			quality
		});
		lastReviewMoveIndex = moveIndex;
		previousHistoryLength = historyLength;
		previousFen = game.fen;
	});

	let lastCoachKey = '';
	$effect(() => {
		if (!session.started) {
			return;
		}

		if (engine.status !== 'ready' || !engine.analysis || !game.fen) {
			return;
		}

		const key = `${game.fen}__${engine.analysis.bestMove ?? ''}__${engine.analysis.depth}`;
		if (key === lastCoachKey) {
			return;
		}

		lastCoachKey = key;
		coachStore.analyze(game.fen, game.history, engine.analysis);
	});

	onDestroy(() => {
		if (previewOpponentTimer) {
			clearTimeout(previewOpponentTimer);
			previewOpponentTimer = null;
		}
		previewOpponentRequestId += 1;
		engineStore.clear();
		coachStore.clear();
	});
</script>

<main class="mx-auto min-h-screen w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
	<section class="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
		<div class="space-y-4">
			<ChessBoard {lookArrows} {previewOpponentLoading} {highlightedLookArrowIndex} />
			<GameControls />
			<MoveHistory />
			<SessionBanner />
		</div>

		<div class="space-y-4">
			<div class="rounded-2xl border border-zinc-300/70 bg-white/75 p-3 shadow-sm shadow-zinc-900/5 backdrop-blur">
				<div class="flex items-center justify-between gap-3">
					<div>
						<p class="font-mono text-[10px] uppercase tracking-[0.24em] text-zinc-500">ChatMate</p>
						<h1 class="font-display text-lg font-semibold text-zinc-900">Chess Training Desk</h1>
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
				</div>
			</div>
			<MoveQualityCard
				{previewReview}
				{previewOpponentLines}
				{previewTurnCode}
				{previewOpponentLoading}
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
			<CoachPanel />
		</div>
	</section>

	<SettingsModal bind:open={settingsOpen} />
</main>
