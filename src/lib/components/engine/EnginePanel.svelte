<script lang="ts">
	import type { PieceSymbol, Square } from 'chess.js';
	import { pvToSan, uciToSan } from '$lib/coach/context';
	import { formatScore, toWhitePov } from '$lib/engine/eval';
	import { engineLineColor } from '$lib/engine/line-colors';
	import { engineStore } from '$lib/stores/engine';
	import { gameStore } from '$lib/stores/game';
	import { sessionStore } from '$lib/stores/session';
	import { trainer } from '$lib/stores/trainer';

	const engine = $derived($engineStore);
	const game = $derived($gameStore);
	const session = $derived($sessionStore);

	const current = $derived(engine.analysis && engine.fen === game.fen ? engine.analysis : null);

	const lines = $derived.by(() => {
		if (!current) {
			return [];
		}

		return current.lines.map((line, index) => ({
			index,
			rank: line.multipv,
			depth: line.depth,
			score: formatScore(toWhitePov(line, game.status.turn)),
			firstMove: uciToSan(current.fen, line.pv[0] ?? '') ?? line.pv[0] ?? '-',
			san: pvToSan(current.fen, line.pv, 10) || '-'
		}));
	});

	const studentToMove = $derived(
		session.started &&
			!session.computerThinking &&
			(session.appMode === 'analysis' || game.status.turn === (session.playerColor === 'white' ? 'w' : 'b'))
	);

	function playBestMove() {
		const move = current?.bestMove?.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
		if (!move || !studentToMove) {
			return;
		}

		void trainer.playerMove(move[1] as Square, move[2] as Square, move[3] as PieceSymbol | undefined);
	}
</script>

<section class="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/80 p-4 shadow-lg shadow-emerald-900/5">
	<div class="flex items-center justify-between gap-2">
		<div>
			<h2 class="font-display text-lg text-zinc-900">Engine</h2>
			<p class="text-xs text-zinc-600">
				Stockfish 18 (WASM) ·
				<span class={engine.health.ok ? 'font-semibold text-emerald-700' : 'font-semibold text-zinc-700'}>{engine.health.message}</span>
				{#if engine.limitStrength}
					· opponent limited to ~{engine.elo} Elo
				{/if}
			</p>
		</div>
		<span class={`rounded-md px-2 py-1 text-xs font-medium text-zinc-100 ${engine.status === 'analyzing' ? 'bg-emerald-600' : engine.status === 'error' ? 'bg-red-700' : 'bg-zinc-900'}`}>
			{engine.status}
		</span>
	</div>

	{#if engine.status === 'error'}
		<p class="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{engine.error}</p>
	{/if}

	<div class="mt-3 grid grid-cols-2 gap-2 text-xs">
		<button
			type="button"
			onclick={() => void trainer.refresh()}
			disabled={!session.started}
			class="rounded-md bg-zinc-900 px-3 py-2 font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
		>
			Re-analyse
		</button>
		<button
			type="button"
			onclick={playBestMove}
			disabled={!studentToMove || !current?.bestMove}
			class="rounded-md bg-cyan-700 px-3 py-2 font-semibold text-white transition hover:bg-cyan-600 disabled:cursor-not-allowed disabled:bg-cyan-400 disabled:opacity-65"
		>
			Play engine move
		</button>
	</div>

	<div class="mt-3 rounded-lg border border-emerald-200/80 bg-white/70 px-3 py-2 text-sm">
		<div class="flex items-center justify-between gap-2">
			<p class="text-xs uppercase tracking-wide text-zinc-500">Candidate lines</p>
			<p class="text-[11px] text-zinc-500">
				{current ? `depth ${current.depth}` : ''} · White POV
			</p>
		</div>
		{#if !session.showTopMoves}
			<p class="mt-2 text-xs text-zinc-500">
				Hidden so you think for yourself. Enable "Show engine lines" in Settings to see them.
			</p>
		{:else if lines.length}
			<ol class="mt-2 space-y-1.5">
				{#each lines as line (line.rank)}
					<li class="rounded border border-zinc-200/80 bg-white px-2 py-1.5" style={`border-left: 4px solid ${engineLineColor(line.index)}`}>
						<p class="font-mono text-xs text-zinc-700">
							<span class="inline-block h-2 w-2 rounded-full align-middle" style={`background:${engineLineColor(line.index)}`}></span>
							<span class="font-semibold">{line.firstMove}</span> · {line.score} · d{line.depth}
						</p>
						<p class="mt-0.5 break-words font-mono text-[11px] text-zinc-600">{line.san}</p>
					</li>
				{/each}
			</ol>
		{:else if engine.status === 'analyzing'}
			<p class="mt-2 text-xs text-zinc-500">Analysing…</p>
		{:else}
			<p class="mt-2 text-xs text-zinc-500">No lines yet.</p>
		{/if}
	</div>
</section>
