<script lang="ts">
	import { engineLineColor } from '$lib/engine/line-colors';
	import { engineStore } from '$lib/stores/engine';
	import { gameStore } from '$lib/stores/game';
	import { sessionStore } from '$lib/stores/session';

	const engine = $derived($engineStore);
	const game = $derived($gameStore);
	const session = $derived($sessionStore);

	function normalizeToWhitePov(value: number) {
		return game.status.turn === 'w' ? value : -value;
	}

	function topLineScore(line: { scoreMate: number | null; scoreCp: number | null }) {
		if (line.scoreMate !== null) {
			const normalized = normalizeToWhitePov(line.scoreMate);
			return `M${normalized > 0 ? '+' : ''}${normalized}`;
		}

		if (line.scoreCp !== null) {
			const normalized = normalizeToWhitePov(line.scoreCp);
			return (normalized / 100).toFixed(2);
		}

		return 'n/a';
	}

	function analyzeNow() {
		engineStore.analyzeNow(game.fen);
	}

	function playBestMove() {
		if (!session.started) {
			return;
		}

		const move = engine.analysis?.bestMove;
		if (!move) {
			return;
		}

		gameStore.moveUci(move);
	}
</script>

<section class="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/80 p-4 shadow-lg shadow-emerald-900/5">
	<div class="flex items-center justify-between">
		<h2 class="font-display text-lg text-zinc-900">Engine (Stockfish)</h2>
		<span class={`rounded-md px-2 py-1 text-xs font-medium text-zinc-100 ${
			engine.health.ok ? 'bg-emerald-700' : 'bg-zinc-900'
		}`}>
			{engine.status}
		</span>
	</div>
	<p class="mt-2 text-xs text-zinc-600">
		Engine health: <span class={engine.health.ok ? 'font-semibold text-emerald-700' : 'font-semibold text-zinc-700'}>{engine.health.message}</span>
	</p>
	<p class="mt-1 text-xs text-zinc-600">
		Settings: <span class={session.started ? 'font-semibold text-zinc-700' : 'font-semibold text-emerald-700'}>{session.started ? 'locked (game running)' : 'editable (pre-game)'}</span>
	</p>

	<div class="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-2">
		<button
			type="button"
			onclick={analyzeNow}
			class="rounded-md bg-zinc-900 px-3 py-2 font-semibold text-white transition hover:bg-zinc-800"
		>
			Analyze now
		</button>
		<button
			type="button"
			onclick={playBestMove}
			disabled={!session.started || !engine.analysis?.bestMove}
			class="rounded-md bg-cyan-700 px-3 py-2 font-semibold text-white transition hover:bg-cyan-600 disabled:cursor-not-allowed disabled:bg-cyan-400 disabled:opacity-65"
		>
			Play best
		</button>
	</div>

	{#if engine.status === 'error'}
		<p class="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
			{engine.error}
		</p>
		<p class="mt-2 text-xs text-red-700">Tip: run <code>direnv reload</code>, restart dev server, and check engine health.</p>
	{:else if engine.status === 'analyzing'}
		<p class="mt-3 text-sm text-zinc-700">Analyzing current position...</p>
	{/if}

	<div class="mt-3 rounded-lg border border-emerald-200/80 bg-white/70 px-3 py-2 text-sm">
		<div class="flex items-center justify-between gap-2">
			<p class="text-xs uppercase tracking-wide text-zinc-500">Top Lines</p>
			<p class="text-[11px] text-zinc-500">Scores shown from White POV</p>
		</div>
		{#if !session.showTopMoves}
			<p class="mt-2 text-xs text-zinc-500">Hidden during play. Enable "Show top move suggestions" in Settings.</p>
		{:else if engine.analysis?.lines?.length}
			<ol class="mt-2 space-y-2">
				{#each engine.analysis.lines as line, index (line.multipv)}
					<li class="rounded border border-zinc-200/80 bg-white px-2 py-2" style={`border-left: 4px solid ${engineLineColor(index)}`}>
						<p class="font-mono text-xs text-zinc-600">
							<span class="inline-block h-2 w-2 rounded-full align-middle" style={`background:${engineLineColor(index)}`}></span>
							 #{line.multipv} · d{line.depth} · {topLineScore(line)}
						</p>
						<p class="mt-1 font-mono text-xs text-zinc-700">{line.pv.join(' ') || '-'}</p>
					</li>
				{/each}
			</ol>
		{:else}
			<p class="mt-2 text-xs text-zinc-500">No lines yet.</p>
		{/if}
	</div>
</section>
