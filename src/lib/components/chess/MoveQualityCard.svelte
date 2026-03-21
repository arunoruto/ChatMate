<script lang="ts">
	import { engineLineColor } from '$lib/engine/line-colors';
	import { sessionStore } from '$lib/stores/session';

	type PreviewReview = {
		candidateMove: string;
		evalLossCp: number | null;
		quality: 'best' | 'good' | 'inaccuracy' | 'mistake';
		opponentTopMoves: string[];
	};

	type PreviewOpponentLine = {
		moveUci: string;
		pv: string[];
		depth: number;
		scoreCp: number | null;
		scoreMate: number | null;
	};

	let {
		previewReview = null,
		previewOpponentLines = [],
		previewTurnCode = 'w',
		previewOpponentLoading = false,
		pinnedLookArrowIndex = null,
		highlightedLookArrowIndex = null,
		onHoverPreviewLine = (_index: number | null) => {},
		onTogglePinnedPreviewLine = (_index: number) => {}
	}: {
		previewReview?: PreviewReview | null;
		previewOpponentLines?: PreviewOpponentLine[];
		previewTurnCode?: 'w' | 'b';
		previewOpponentLoading?: boolean;
		pinnedLookArrowIndex?: number | null;
		highlightedLookArrowIndex?: number | null;
		onHoverPreviewLine?: (index: number | null) => void;
		onTogglePinnedPreviewLine?: (index: number) => void;
	} = $props();

	const session = $derived($sessionStore);

	const qualityTone = $derived.by(() => {
		const quality =
			session.appMode === 'training' && session.trainingPhase === 'look'
				? previewReview?.quality
				: session.lastPlayerMoveReview?.quality;

		switch (quality) {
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

	function normalizeToWhitePov(value: number, turnCode: 'w' | 'b') {
		return turnCode === 'w' ? value : -value;
	}

	function previewLineScore(line: PreviewOpponentLine) {
		if (line.scoreMate !== null) {
			const normalized = normalizeToWhitePov(line.scoreMate, previewTurnCode);
			return `M${normalized > 0 ? '+' : ''}${normalized}`;
		}

		if (line.scoreCp !== null) {
			const normalized = normalizeToWhitePov(line.scoreCp, previewTurnCode);
			return (normalized / 100).toFixed(2);
		}

		return 'n/a';
	}

	function lineColor(index: number) {
		return engineLineColor(index);
	}

	function isHighlighted(index: number) {
		return highlightedLookArrowIndex === index;
	}

	function isPinned(index: number) {
		return pinnedLookArrowIndex === index;
	}
</script>

<section class="rounded-2xl border border-zinc-300/70 bg-white/80 p-4 shadow-lg shadow-zinc-900/5 backdrop-blur">
	<h2 class="font-display text-lg text-zinc-900">Your Move Quality</h2>

	{#if !session.started}
		<p class="mt-2 text-sm text-zinc-600">Start a game to evaluate your moves against Stockfish candidates.</p>
	{:else if session.appMode === 'training' && session.trainingPhase === 'look'}
		{#if previewReview}
			<div class={`mt-3 rounded-lg border px-3 py-3 text-sm ${qualityTone}`}>
				<p class="text-xs uppercase tracking-wide">Look preview · {previewReview.quality}</p>
				<p class="mt-1">
					Candidate move <span class="font-mono">{previewReview.candidateMove}</span>
				</p>
				{#if previewReview.evalLossCp !== null}
					<p class="mt-1 text-xs">Estimated loss vs best: {previewReview.evalLossCp} cp</p>
				{/if}
				{#if previewReview.opponentTopMoves.length}
					<p class="mt-2 text-xs">Likely opponent replies:</p>
					<p class="mt-1 font-mono text-xs">{previewReview.opponentTopMoves.join(' · ')}</p>
				{:else if previewOpponentLoading}
					<p class="mt-2 text-xs text-zinc-600">Analyzing opponent replies...</p>
				{/if}

				<div class="mt-3 rounded-md border border-zinc-200/80 bg-white/70 px-2 py-2">
					<div class="flex items-center justify-between gap-2">
						<p class="text-[11px] uppercase tracking-wide text-zinc-500">Preview top lines</p>
						<p class="text-[10px] text-zinc-500">White POV</p>
					</div>
					{#if previewOpponentLines.length}
						<div class="mt-2 rounded border border-zinc-200/80 bg-zinc-50/90 px-2 py-1.5">
							<div class="flex items-center justify-between gap-2">
								<p class="text-[10px] uppercase tracking-wide text-zinc-500">Line legend</p>
								{#if pinnedLookArrowIndex !== null}
									<p class="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-700">
										<svg viewBox="0 0 16 16" class="h-3 w-3" aria-hidden="true">
											<path d="M5 2h6v2l-1 1v3l2 2v1H4v-1l2-2V5L5 4V2zm2 10h2v2H7v-2z" fill="currentColor"></path>
										</svg>
										Pinned: #{pinnedLookArrowIndex + 1}
									</p>
								{/if}
							</div>
							<div class="mt-1 flex flex-wrap gap-1.5">
								{#each previewOpponentLines as _line, index (`legend-${index}`)}
									<button
										type="button"
										onmouseenter={() => onHoverPreviewLine(index)}
										onfocus={() => onHoverPreviewLine(index)}
										onmouseleave={() => onHoverPreviewLine(null)}
										onblur={() => onHoverPreviewLine(null)}
										onclick={() => onTogglePinnedPreviewLine(index)}
										class={`rounded-full border px-2 py-0.5 text-[10px] font-mono transition ${
											isHighlighted(index)
												? 'border-zinc-900 bg-zinc-900 text-white'
												: 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500'
										}`}
									>
										<span class="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={`background:${lineColor(index)}`}></span>
										#{index + 1}
										{#if isPinned(index)}
											<svg viewBox="0 0 16 16" class="ml-1 inline h-2.5 w-2.5 align-text-top" aria-hidden="true">
												<path d="M5 2h6v2l-1 1v3l2 2v1H4v-1l2-2V5L5 4V2zm2 10h2v2H7v-2z" fill="currentColor"></path>
											</svg>
										{/if}
									</button>
								{/each}
							</div>
						</div>
						<ol class="mt-2 space-y-1.5">
							{#each previewOpponentLines as line, index (`${line.moveUci}-${index}`)}
								<li>
									<button
										type="button"
										class={`w-full rounded border px-2 py-1.5 text-left transition ${
											isHighlighted(index)
												? 'border-zinc-900 bg-zinc-900/5 ring-1 ring-zinc-900/20'
												: 'border-zinc-200/80 bg-white hover:border-zinc-500/80'
										}`}
										style={`border-left: 4px solid ${lineColor(index)}`}
										onmouseenter={() => onHoverPreviewLine(index)}
										onfocus={() => onHoverPreviewLine(index)}
										onmouseleave={() => onHoverPreviewLine(null)}
										onblur={() => onHoverPreviewLine(null)}
										onclick={() => onTogglePinnedPreviewLine(index)}
									>
										<p class="font-mono text-[11px] text-zinc-600">
											<span class="inline-block h-2 w-2 rounded-full align-middle" style={`background:${lineColor(index)}`}></span>
											 #{index + 1} · d{line.depth} · {previewLineScore(line)}
										</p>
										<p class="mt-0.5 break-words font-mono text-[11px] text-zinc-700">{line.pv.join(' ') || '-'}</p>
									</button>
								</li>
							{/each}
						</ol>
					{:else if previewOpponentLoading}
						<p class="mt-2 text-xs text-zinc-600">Loading preview lines...</p>
					{:else}
						<p class="mt-2 text-xs text-zinc-600">No preview lines yet.</p>
					{/if}
				</div>
			</div>
		{:else}
			<p class="mt-2 text-sm text-zinc-600">Select a legal destination to preview move quality immediately.</p>
		{/if}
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
