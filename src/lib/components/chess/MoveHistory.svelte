<script lang="ts">
	import { QUALITY_GLYPH, QUALITY_LABEL } from '$lib/engine/eval';
	import { qualityTextTone } from '$lib/engine/quality-ui';
	import { gameStore } from '$lib/stores/game';
	import { sessionStore } from '$lib/stores/session';

	const game = $derived($gameStore);
	const session = $derived($sessionStore);

	type HalfMove = { ply: number; san: string };

	const pairedMoves = $derived.by(() => {
		const result: Array<{ turn: number; white: HalfMove; black: HalfMove | null }> = [];
		for (let i = 0; i < game.history.length; i += 2) {
			result.push({
				turn: i / 2 + 1,
				white: { ply: i + 1, san: game.history[i] },
				black: game.history[i + 1] ? { ply: i + 2, san: game.history[i + 1] } : null
			});
		}
		return result.reverse();
	});

	function review(ply: number) {
		return session.reviews[ply] ?? null;
	}
</script>

<section class="rounded-2xl border border-zinc-300/70 bg-white/80 p-4 shadow-lg shadow-zinc-900/5 backdrop-blur">
	<div class="flex items-center justify-between">
		<h2 class="font-display text-lg text-zinc-900">Moves</h2>
		<span class="rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-100">{game.history.length} ply</span>
	</div>

	<div class="mt-3 max-h-64 overflow-y-auto rounded-lg border border-zinc-200/80 bg-white/70">
		{#if pairedMoves.length === 0}
			<p class="px-3 py-4 text-sm text-zinc-500">No moves yet.</p>
		{:else}
			<ol class="divide-y divide-zinc-200/70 text-sm">
				{#each pairedMoves as move (move.turn)}
					<li class="grid grid-cols-[2.5rem_1fr_1fr] items-center px-3 py-1.5">
						<span class="font-mono text-xs text-zinc-500">{move.turn}.</span>
						{#each [move.white, move.black] as half, index (index)}
							{#if half}
								{@const r = review(half.ply)}
								<span class={`font-mono ${index === 0 ? 'text-zinc-900' : 'text-zinc-700'}`} title={r ? `${QUALITY_LABEL[r.facts.judgement.quality]}${r.facts.bestSan && r.facts.judgement.quality !== 'best' ? ` · best ${r.facts.bestSan}` : ''}` : undefined}>
									{half.san}
									{#if r && QUALITY_GLYPH[r.facts.judgement.quality]}
										<span class={`text-xs font-bold ${qualityTextTone(r.facts.judgement.quality)}`}>{QUALITY_GLYPH[r.facts.judgement.quality]}</span>
									{/if}
								</span>
							{:else}
								<span class="font-mono text-zinc-400">…</span>
							{/if}
						{/each}
					</li>
				{/each}
			</ol>
		{/if}
	</div>
</section>
