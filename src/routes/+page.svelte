<script lang="ts">
	import { onDestroy } from 'svelte';
	import ChessBoard from '$lib/components/chess/ChessBoard.svelte';
	import GameControls from '$lib/components/chess/GameControls.svelte';
	import MoveQualityCard from '$lib/components/chess/MoveQualityCard.svelte';
	import MoveHistory from '$lib/components/chess/MoveHistory.svelte';
	import SessionBanner from '$lib/components/chess/SessionBanner.svelte';
	import CoachPanel from '$lib/components/coach/CoachPanel.svelte';
	import EnginePanel from '$lib/components/engine/EnginePanel.svelte';
	import SettingsModal from '$lib/components/settings/SettingsModal.svelte';
	import { gameStore } from '$lib/stores/game';
	import { engineStore } from '$lib/stores/engine';
	import { coachStore } from '$lib/stores/coach';
	import { sessionStore } from '$lib/stores/session';

	const game = $derived($gameStore);
	const engine = $derived($engineStore);
	const session = $derived($sessionStore);

	type PlayerTurnSnapshot = {
		fen: string;
		bestMove: string | null;
		candidates: string[];
		scoreByMove: Record<string, number | null>;
	};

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

	let lastAnalyzedFen = '';
	let healthChecked = false;
	let coachConfigured = false;
	let settingsOpen = $state(false);
	let previousFen = '';
	let previousHistoryLength = 0;
	let lastAiMoveFen = '';
	let lastReviewMoveIndex = -1;
	let latestPlayerTurnSnapshot: PlayerTurnSnapshot | null = null;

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
			previousFen = game.fen;
			previousHistoryLength = game.history.length;
			latestPlayerTurnSnapshot = null;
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

		if (lastAiMoveFen === game.fen) {
			return;
		}

		lastAiMoveFen = game.fen;
		gameStore.moveUci(engine.analysis.bestMove);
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
		engineStore.clear();
		coachStore.clear();
	});
</script>

<main class="mx-auto min-h-screen w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
	<section class="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
		<div class="space-y-4">
			<ChessBoard />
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
					<button
						type="button"
						onclick={() => (settingsOpen = true)}
						class="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-800"
					>
						Settings
					</button>
				</div>
			</div>
			<MoveQualityCard />
			<EnginePanel />
			<CoachPanel />
		</div>
	</section>

	<SettingsModal bind:open={settingsOpen} />
</main>
