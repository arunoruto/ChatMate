<script lang="ts">
	import { QUALITY_LABEL } from '$lib/engine/eval';
	import { gameStore } from '$lib/stores/game';
	import { sessionStore } from '$lib/stores/session';

	const session = $derived($sessionStore);
	const game = $derived($gameStore);

	const lastReview = $derived(
		session.lastReviewPly !== null ? (session.reviews[session.lastReviewPly] ?? null) : null
	);

	const summary = $derived.by(() => {
		const plies = Object.values(session.reviews);
		if (plies.length === 0) {
			return null;
		}

		const counts = { good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
		for (const review of plies) {
			const quality = review.facts.judgement.quality;
			if (quality === 'inaccuracy' || quality === 'mistake' || quality === 'blunder') {
				counts[quality] += 1;
			} else {
				counts.good += 1;
			}
		}
		return counts;
	});

	const gameOverText = $derived.by(() => {
		if (game.status.isCheckmate) {
			const winner = game.status.turn === 'w' ? 'Black' : 'White';
			return `Checkmate. ${winner} wins.`;
		}
		if (game.status.isStalemate) {
			return 'Stalemate.';
		}
		if (game.status.isDraw) {
			return 'Draw.';
		}
		return null;
	});
</script>

<section
	class={`rounded-2xl border px-4 py-3 shadow-sm ${
		session.started
			? 'border-emerald-300/80 bg-gradient-to-r from-emerald-50 to-teal-50'
			: 'border-amber-300/80 bg-gradient-to-r from-amber-50 to-yellow-50'
	}`}
>
	<div class="flex items-center justify-between gap-3">
		<div class="min-w-0">
			<p class="font-display text-sm text-zinc-900">
				{#if !session.started}
					Setup
				{:else if gameOverText}
					{gameOverText}
				{:else if session.appMode === 'analysis'}
					Analysis board
				{:else}
					Playing as {session.playerColor}
				{/if}
			</p>
			<p class="text-xs text-zinc-700">
				{#if !session.started}
					Choose your colour, engine strength and coach model in Settings, then press Play.
				{:else if lastReview}
					Last move {lastReview.facts.playedSan}: {QUALITY_LABEL[lastReview.facts.judgement.quality].toLowerCase()}
					{#if summary}
						· {summary.good} good · {summary.inaccuracy} inaccuracies · {summary.mistake} mistakes · {summary.blunder} blunders
					{/if}
				{:else}
					Settings are locked while the game runs. Each of your moves is graded and explained.
				{/if}
			</p>
		</div>
		<span
			class={`shrink-0 rounded-md px-2 py-1 text-xs font-semibold ${
				session.started ? 'bg-emerald-700 text-white' : 'bg-amber-700 text-white'
			}`}
		>
			{session.started ? 'LIVE' : 'SETUP'}
		</span>
	</div>
</section>
