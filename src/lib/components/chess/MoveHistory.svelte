<script lang="ts">
	import { gameStore } from '$lib/stores/game';

	const game = $derived($gameStore);

	const pairedMoves = $derived.by(() => {
		const result: Array<{ turn: number; white: string; black: string | null }> = [];
		for (let i = 0; i < game.history.length; i += 2) {
			result.push({
				turn: i / 2 + 1,
				white: game.history[i],
				black: game.history[i + 1] ?? null
			});
		}
		return result.reverse();
	});
</script>

<section class="rounded-2xl border border-zinc-300/70 bg-white/80 p-4 shadow-lg shadow-zinc-900/5 backdrop-blur">
	<div class="flex items-center justify-between">
		<h2 class="font-display text-lg text-zinc-900">Move History</h2>
		<span class="rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-100">{game.history.length} ply</span>
	</div>

	<div class="mt-3 max-h-64 overflow-y-auto rounded-lg border border-zinc-200/80 bg-white/70">
		{#if pairedMoves.length === 0}
			<p class="px-3 py-4 text-sm text-zinc-500">No moves yet. Play a move to start tracking the game.</p>
		{:else}
			<ol class="divide-y divide-zinc-200/70 text-sm">
				{#each pairedMoves as move}
					<li class="grid grid-cols-[3rem_1fr_1fr] items-center px-3 py-2">
						<span class="font-mono text-xs text-zinc-500">{move.turn}.</span>
						<span class="font-mono text-zinc-900">{move.white}</span>
						<span class="font-mono text-zinc-700">{move.black ?? '-'}</span>
					</li>
				{/each}
			</ol>
		{/if}
	</div>
</section>
