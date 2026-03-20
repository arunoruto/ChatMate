<script lang="ts">
	import { sessionStore } from '$lib/stores/session';

	const session = $derived($sessionStore);

	const qualityTone = $derived.by(() => {
		switch (session.lastPlayerMoveReview?.quality) {
			case 'best':
				return 'border-emerald-300 bg-emerald-50 text-emerald-800';
			case 'good':
				return 'border-sky-300 bg-sky-50 text-sky-800';
			case 'inaccuracy':
				return 'border-amber-300 bg-amber-50 text-amber-800';
			case 'mistake':
				return 'border-rose-300 bg-rose-50 text-rose-800';
			default:
				return 'border-zinc-300 bg-zinc-50 text-zinc-700';
		}
	});
</script>

<section class="rounded-2xl border border-zinc-300/70 bg-white/80 p-4 shadow-lg shadow-zinc-900/5 backdrop-blur">
	<h2 class="font-display text-lg text-zinc-900">Your Move Quality</h2>

	{#if !session.started}
		<p class="mt-2 text-sm text-zinc-600">Start a game to evaluate your moves against Stockfish candidates.</p>
	{:else if !session.lastPlayerMoveReview}
		<p class="mt-2 text-sm text-zinc-600">Make your first move to receive quality feedback.</p>
	{:else}
		<div class={`mt-3 rounded-lg border px-3 py-3 text-sm ${qualityTone}`}>
			<p class="text-xs uppercase tracking-wide">{session.lastPlayerMoveReview.quality}</p>
			<p class="mt-1">
				Move <span class="font-mono">{session.lastPlayerMoveReview.playedMove}</span>
				{#if session.lastPlayerMoveReview.playedRank}
					was rank #{session.lastPlayerMoveReview.playedRank} of {session.lastPlayerMoveReview.totalCandidates}
				{/if}
			</p>
			{#if session.lastPlayerMoveReview.evalLossCp !== null}
				<p class="mt-1 text-xs">Estimated loss: {session.lastPlayerMoveReview.evalLossCp} cp</p>
			{/if}
			{#if session.lastPlayerMoveReview.bestMove}
				<p class="mt-1 text-xs">
					Best move: <span class="font-mono">{session.lastPlayerMoveReview.bestMove}</span>
				</p>
			{/if}
		</div>
	{/if}
</section>
