<script lang="ts">
	import { engineLineColor } from '$lib/engine/line-colors';
	import { formatScore, QUALITY_GLYPH, QUALITY_LABEL, type MoveQuality } from '$lib/engine/eval';
	import type { PreviewLine, PreviewReview } from '$lib/engine/preview';
	import { qualityTone } from '$lib/engine/quality-ui';
	import { sessionStore } from '$lib/stores/session';

	let {
		previewReview = null,
		previewLines = [],
		previewLoading = false,
		pinnedLookArrowIndex = null,
		highlightedLookArrowIndex = null,
		onHoverPreviewLine = (_index: number | null) => {},
		onTogglePinnedPreviewLine = (_index: number) => {}
	}: {
		previewReview?: PreviewReview | null;
		previewLines?: PreviewLine[];
		previewLoading?: boolean;
		pinnedLookArrowIndex?: number | null;
		highlightedLookArrowIndex?: number | null;
		onHoverPreviewLine?: (index: number | null) => void;
		onTogglePinnedPreviewLine?: (index: number) => void;
	} = $props();

	const session = $derived($sessionStore);
	const inLookMode = $derived(session.appMode === 'training' && session.trainingPhase === 'look');
	const lastReview = $derived(
		session.lastReviewPly !== null ? (session.reviews[session.lastReviewPly] ?? null) : null
	);

	function cpLossText(cpLoss: number | null) {
		if (cpLoss === null) {
			return null;
		}

		return `${(cpLoss / 100).toFixed(2)} pawns lost`;
	}
</script>

<section class="rounded-2xl border border-zinc-300/70 bg-white/80 p-4 shadow-lg shadow-zinc-900/5 backdrop-blur">
	<h2 class="font-display text-lg text-zinc-900">Move Quality</h2>

	{#if !session.started}
		<p class="mt-2 text-sm text-zinc-600">Start a game to grade your moves against Stockfish.</p>
	{:else if inLookMode}
		{#if previewReview}
			<div class={`mt-3 rounded-lg border px-3 py-3 text-sm ${qualityTone(previewReview.judgement.quality)}`}>
				<p class="text-xs uppercase tracking-wide">
					Preview · {QUALITY_LABEL[previewReview.judgement.quality]} {QUALITY_GLYPH[previewReview.judgement.quality]}
				</p>
				<p class="mt-1">
					If you play <span class="font-mono font-semibold">{previewReview.candidateSan}</span>
					{#if previewReview.bestSan && previewReview.judgement.quality !== 'best'}
						(engine prefers <span class="font-mono font-semibold">{previewReview.bestSan}</span>)
					{/if}
				</p>
				<p class="mt-1 font-mono text-xs">
					{formatScore(previewReview.evalBefore)} → {formatScore(previewReview.evalAfter)}
					{#if cpLossText(previewReview.judgement.cpLoss)}
						· {cpLossText(previewReview.judgement.cpLoss)}
					{/if}
				</p>

				<div class="mt-3 rounded-md border border-zinc-200/80 bg-white/70 px-2 py-2">
					<div class="flex items-center justify-between gap-2">
						<p class="text-[11px] uppercase tracking-wide text-zinc-500">Opponent's likely replies</p>
						{#if pinnedLookArrowIndex !== null}
							<p class="text-[10px] font-medium text-zinc-700">Pinned #{pinnedLookArrowIndex + 1}</p>
						{/if}
					</div>
					{#if previewLines.length}
						<ol class="mt-2 space-y-1.5">
							{#each previewLines as line, index (`${line.moveUci}-${index}`)}
								<li>
									<button
										type="button"
										class={`w-full rounded border px-2 py-1.5 text-left transition ${
											highlightedLookArrowIndex === index
												? 'border-zinc-900 bg-zinc-900/5 ring-1 ring-zinc-900/20'
												: 'border-zinc-200/80 bg-white hover:border-zinc-500/80'
										}`}
										style={`border-left: 4px solid ${engineLineColor(index)}`}
										onmouseenter={() => onHoverPreviewLine(index)}
										onfocus={() => onHoverPreviewLine(index)}
										onmouseleave={() => onHoverPreviewLine(null)}
										onblur={() => onHoverPreviewLine(null)}
										onclick={() => onTogglePinnedPreviewLine(index)}
									>
										<p class="font-mono text-[11px] text-zinc-700">
											<span class="inline-block h-2 w-2 rounded-full align-middle" style={`background:${engineLineColor(index)}`}></span>
											<span class="font-semibold">{line.moveSan}</span> · {formatScore(line.score)} · d{line.depth}
											{#if pinnedLookArrowIndex === index}
												<span class="ml-1 text-[10px] text-zinc-500">pinned</span>
											{/if}
										</p>
										<p class="mt-0.5 break-words font-mono text-[11px] text-zinc-600">{line.pvSan || '-'}</p>
									</button>
								</li>
							{/each}
						</ol>
					{:else if previewLoading}
						<p class="mt-2 text-xs text-zinc-600">Analysing replies…</p>
					{:else}
						<p class="mt-2 text-xs text-zinc-600">No replies yet.</p>
					{/if}
				</div>
			</div>
		{:else}
			<p class="mt-2 text-sm text-zinc-600">Select a piece and a destination to preview the move before committing it.</p>
		{/if}
	{:else if !lastReview}
		<p class="mt-2 text-sm text-zinc-600">Make a move to see how it compares with the engine's choice.</p>
	{:else}
		{@const facts = lastReview.facts}
		<div class={`mt-3 rounded-lg border px-3 py-3 text-sm ${qualityTone(facts.judgement.quality)}`}>
			<div class="flex items-baseline justify-between gap-2">
				<p class="text-xs uppercase tracking-wide">{QUALITY_LABEL[facts.judgement.quality]}</p>
				<p class="font-display text-lg leading-none">{QUALITY_GLYPH[facts.judgement.quality]}</p>
			</div>
			<p class="mt-1">
				You played <span class="font-mono font-semibold">{facts.playedSan}</span>
				{#if facts.bestSan && facts.judgement.quality !== 'best'}
					· best was <span class="font-mono font-semibold">{facts.bestSan}</span>
				{/if}
			</p>
			<p class="mt-1 font-mono text-xs">
				{formatScore(facts.evalBefore)} → {formatScore(facts.evalAfter)}
				{#if cpLossText(facts.judgement.cpLoss)}
					· {cpLossText(facts.judgement.cpLoss)}
				{/if}
			</p>
			{#if facts.opponentBestReplySan}
				<p class="mt-1 text-xs">Expect <span class="font-mono font-semibold">{facts.opponentBestReplySan}</span> in reply.</p>
			{/if}
		</div>
	{/if}
</section>
