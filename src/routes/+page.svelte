<script lang="ts">
	import { onDestroy } from 'svelte';
	import ChessBoard from '$lib/components/chess/ChessBoard.svelte';
	import GameControls from '$lib/components/chess/GameControls.svelte';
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

	let lastAnalyzedFen = '';
	let healthChecked = false;
	let coachConfigured = false;
	let settingsOpen = $state(false);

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
			return;
		}

		const fen = game.fen;
		if (!fen || fen === lastAnalyzedFen) {
			return;
		}

		lastAnalyzedFen = fen;
		engineStore.analyzePosition(fen);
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
			<EnginePanel />
			<CoachPanel />
		</div>
	</section>

	<SettingsModal bind:open={settingsOpen} />
</main>
