<script lang="ts">
	import { gameStore } from '$lib/stores/game';
	import { sessionStore } from '$lib/stores/session';

	const game = $derived($gameStore);
	const session = $derived($sessionStore);

	function resetGame() {
		if (session.started) {
			const confirmed = window.confirm('Reset current game and unlock settings?');
			if (!confirmed) {
				return;
			}
		}

		gameStore.reset();
		sessionStore.stop();
	}

	function undoMove() {
		if (!session.started) {
			return;
		}
		gameStore.undo();
	}

	function flipBoard() {
		if (!session.started) {
			return;
		}
		gameStore.flipOrientation();
	}

	function startGame() {
		const playerColor = sessionStore.start();
		gameStore.setOrientation(playerColor);
	}

	function stopGame() {
		const confirmed = window.confirm('Stop the current game and unlock settings?');
		if (!confirmed) {
			return;
		}

		sessionStore.stop();
	}

	function commitPreviewMove() {
		if (!session.previewMove) {
			return;
		}

		gameStore.moveUci(`${session.previewMove.from}${session.previewMove.to}`);
		sessionStore.clearPreviewMove();
	}

	function cancelPreviewMove() {
		sessionStore.clearPreviewMove();
	}

	function switchTrainingPhase(phase: 'move' | 'look') {
		sessionStore.setTrainingPhase(phase);
	}
</script>

<section class="rounded-2xl border border-zinc-300/70 bg-white/80 p-4 shadow-lg shadow-zinc-900/5 backdrop-blur">
	<h2 class="font-display text-lg text-zinc-900">Game Controls</h2>
	<p class="mt-1 text-sm text-zinc-600">Manage board state while engine and coach integrations are added.</p>
	{#if session.started}
		<p class="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
			You are playing as <span class="font-semibold">{session.playerColor}</span>.
			{game.status.turn === (session.playerColor === 'white' ? 'w' : 'b') ? 'Your turn.' : "Computer is thinking..."}
		</p>
	{/if}

	{#if session.appMode === 'training'}
		<div class="mt-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2">
			<p class="text-[11px] uppercase tracking-wide text-zinc-500">Training Phase</p>
			<div class="mt-2 grid grid-cols-2 gap-2">
				<button
					type="button"
					onclick={() => switchTrainingPhase('move')}
					class={`rounded-md px-3 py-2 text-sm font-semibold transition ${
						session.trainingPhase === 'move'
							? 'bg-emerald-700 text-white'
							: 'bg-white text-zinc-700 border border-zinc-300 hover:bg-zinc-100'
					}`}
				>
					Move
				</button>
				<button
					type="button"
					onclick={() => switchTrainingPhase('look')}
					class={`rounded-md px-3 py-2 text-sm font-semibold transition ${
						session.trainingPhase === 'look'
							? 'bg-cyan-700 text-white'
							: 'bg-white text-zinc-700 border border-zinc-300 hover:bg-zinc-100'
					}`}
				>
					Look
				</button>
			</div>
		</div>
	{/if}

	<div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
		{#if !session.started}
			<button
				type="button"
				onclick={startGame}
				class="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-600 sm:col-span-3"
			>
				Play (Lock Settings)
			</button>
		{:else}
			<button
				type="button"
				onclick={stopGame}
				class="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-700 sm:col-span-3"
			>
				Stop (Unlock Settings)
			</button>
		{/if}

		<button
			type="button"
			class="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800"
			onclick={undoMove}
			disabled={!session.started || game.history.length === 0}
		>
			Undo
		</button>
		<button
			type="button"
			class="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-500"
			onclick={flipBoard}
			disabled={!session.started}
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

		{#if session.started && session.appMode === 'training' && session.trainingPhase === 'look'}
			<button
				type="button"
				onclick={commitPreviewMove}
				disabled={!session.previewMove}
				class="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-zinc-400 sm:col-span-2"
			>
				Commit preview move
			</button>
			<button
				type="button"
				onclick={cancelPreviewMove}
				disabled={!session.previewMove}
				class="rounded-lg bg-zinc-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-600 disabled:cursor-not-allowed disabled:bg-zinc-400 sm:col-span-1"
			>
				Cancel preview
			</button>
		{/if}
	</div>
</section>
