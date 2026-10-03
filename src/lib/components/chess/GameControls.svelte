<script lang="ts">
	import type { Square } from 'chess.js';
	import { gameStore } from '$lib/stores/game';
	import { sessionStore } from '$lib/stores/session';
	import { trainer } from '$lib/stores/trainer';

	const game = $derived($gameStore);
	const session = $derived($sessionStore);

	const inLookMode = $derived(
		session.started && session.appMode === 'training' && session.trainingPhase === 'look'
	);

	function resetGame() {
		if (session.started && game.history.length > 0) {
			const confirmed = window.confirm('Reset the current game? Settings will be unlocked.');
			if (!confirmed) {
				return;
			}
		}

		trainer.reset();
	}

	function stopGame() {
		if (game.history.length > 0) {
			const confirmed = window.confirm('Stop the current game and unlock settings? The position stays on the board.');
			if (!confirmed) {
				return;
			}
		}

		trainer.stop();
	}

	function commitPreviewMove() {
		if (!session.previewMove) {
			return;
		}

		const { from, to } = session.previewMove;
		void trainer.playerMove(from as Square, to as Square);
	}
</script>

<section class="rounded-2xl border border-zinc-300/70 bg-white/80 p-4 shadow-lg shadow-zinc-900/5 backdrop-blur">
	<div class="flex items-center justify-between gap-2">
		<h2 class="font-display text-lg text-zinc-900">Game</h2>
		<p class="text-xs text-zinc-500">
			{session.appMode === 'training' ? 'Training vs computer' : 'Analysis board'}
		</p>
	</div>

	{#if session.appMode === 'training'}
		<div class="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2">
			<button
				type="button"
				onclick={() => sessionStore.setTrainingPhase('move')}
				class={`rounded-md px-3 py-1.5 text-sm font-semibold transition ${
					session.trainingPhase === 'move'
						? 'bg-emerald-700 text-white'
						: 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
				}`}
				title="Click a piece, then a square, to move immediately"
			>
				Move
			</button>
			<button
				type="button"
				onclick={() => sessionStore.setTrainingPhase('look')}
				class={`rounded-md px-3 py-1.5 text-sm font-semibold transition ${
					session.trainingPhase === 'look'
						? 'bg-cyan-700 text-white'
						: 'border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
				}`}
				title="Preview a move and the opponent's replies before committing"
			>
				Look
			</button>
		</div>
	{/if}

	<div class="mt-3 grid grid-cols-3 gap-2">
		{#if !session.started}
			<button
				type="button"
				onclick={() => void trainer.start()}
				class="col-span-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-600"
			>
				{session.appMode === 'training' ? 'Play' : 'Start analysis'}
			</button>
		{:else}
			<button
				type="button"
				onclick={stopGame}
				class="col-span-3 rounded-lg bg-zinc-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-700"
			>
				Stop (unlock settings)
			</button>
		{/if}

		<button
			type="button"
			class="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
			onclick={() => void trainer.undo()}
			disabled={!session.started || game.history.length === 0 || session.computerThinking}
		>
			Undo
		</button>
		<button
			type="button"
			class="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-500"
			onclick={() => gameStore.flipOrientation()}
		>
			Flip
		</button>
		<button
			type="button"
			class="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500"
			onclick={resetGame}
		>
			Reset
		</button>

		{#if inLookMode}
			<button
				type="button"
				onclick={commitPreviewMove}
				disabled={!session.previewMove || session.computerThinking}
				class="col-span-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-zinc-400"
			>
				Play previewed move
			</button>
			<button
				type="button"
				onclick={() => sessionStore.clearPreviewMove()}
				disabled={!session.previewMove}
				class="rounded-lg bg-zinc-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-600 disabled:cursor-not-allowed disabled:bg-zinc-400"
			>
				Cancel
			</button>
		{/if}
	</div>
</section>
