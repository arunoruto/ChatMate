<script lang="ts">
	import { sessionStore } from '$lib/stores/session';

	const session = $derived($sessionStore);
</script>

<section class={`rounded-2xl border px-4 py-3 shadow-sm ${
	session.started
		? 'border-emerald-300/80 bg-gradient-to-r from-emerald-50 to-teal-50'
		: 'border-amber-300/80 bg-gradient-to-r from-amber-50 to-yellow-50'
}`}>
	<div class="flex items-center justify-between gap-3">
		<div>
			<p class="font-display text-sm text-zinc-900">
				{session.started ? 'Playing Mode' : 'Setup Mode'}
			</p>
			<p class="text-xs text-zinc-700">
				{session.started
					? `Board is active. You play ${session.playerColor}. Engine and coach settings are locked until you stop the game.`
					: 'Configure engine and coach settings, then press Play to lock setup and start.'}
			</p>
			{#if session.started && session.lastPlayerMoveReview}
				<p class="mt-1 text-xs text-zinc-700">
					You played <span class="font-mono">{session.lastPlayerMoveReview.playedMove}</span>
					{#if session.lastPlayerMoveReview.playedRank}
						(rank #{session.lastPlayerMoveReview.playedRank} of {session.lastPlayerMoveReview.totalCandidates})
					{:else}
						(not in top {session.lastPlayerMoveReview.totalCandidates || 0})
					{/if}
					{#if session.lastPlayerMoveReview.bestMove}
						 · best was <span class="font-mono">{session.lastPlayerMoveReview.bestMove}</span>
					{/if}
				</p>
			{/if}
		</div>
		<span class={`rounded-md px-2 py-1 text-xs font-semibold ${
			session.started ? 'bg-emerald-700 text-white' : 'bg-amber-700 text-white'
		}`}>
			{session.started ? 'LIVE' : 'CONFIG'}
		</span>
	</div>
</section>
