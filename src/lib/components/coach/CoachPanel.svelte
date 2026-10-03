<script lang="ts">
	import { tick } from 'svelte';
	import { suggestedQuestions } from '$lib/coach/prompts';
	import { coachStore } from '$lib/stores/coach';
	import { gameStore } from '$lib/stores/game';
	import { sessionStore } from '$lib/stores/session';
	import { renderMarkdown } from '$lib/utils/markdown';

	const coach = $derived($coachStore);
	const session = $derived($sessionStore);
	const game = $derived($gameStore);

	let question = $state('');
	let threadElement = $state<HTMLDivElement | null>(null);

	const visibleMessages = $derived(coach.messages.filter((message) => !message.hidden));
	const streaming = $derived(coach.status === 'streaming');
	const configured = $derived(Boolean(coach.model));
	const browserLoading = $derived(coach.provider === 'browser' && coach.browserLoad.status === 'loading');
	const canAsk = $derived(configured && Boolean(coach.context) && !streaming);
	const suggestions = $derived(suggestedQuestions(coach.context));

	const studentToMove = $derived.by(() => {
		if (!session.started) {
			return false;
		}

		if (session.appMode === 'analysis') {
			return true;
		}

		return game.status.turn === (session.playerColor === 'white' ? 'w' : 'b');
	});

	const hasReviewForCurrentThread = $derived(
		coach.messages.some((message) => message.label?.startsWith('Review of'))
	);

	// Keep the newest text in view while the coach streams.
	$effect(() => {
		void coach.messages;
		void tick().then(() => {
			if (threadElement) {
				threadElement.scrollTop = threadElement.scrollHeight;
			}
		});
	});

	function submit(event?: Event) {
		event?.preventDefault();
		const text = question.trim();
		if (!text || !canAsk) {
			return;
		}

		question = '';
		void coachStore.ask(text);
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey) {
			submit(event);
		}
	}
</script>

<section class="rounded-2xl border border-blue-200/70 bg-gradient-to-br from-blue-50/90 via-white to-cyan-50/80 p-4 shadow-lg shadow-blue-900/5">
	<div class="flex items-center justify-between gap-2">
		<div>
			<h2 class="font-display text-lg text-zinc-900">Coach</h2>
			<p class="text-xs text-zinc-600">
				{#if coach.lastModel || coach.model}
					<span class="font-mono">{coach.lastModel ?? coach.model}</span>
				{:else}
					No model selected
				{/if}
			</p>
		</div>
		<span
			class={`rounded-md px-2 py-1 text-xs font-medium text-zinc-100 ${
				streaming ? 'bg-sky-700' : coach.status === 'ready' ? 'bg-blue-700' : coach.status === 'error' ? 'bg-red-700' : 'bg-zinc-900'
			}`}
		>
			{browserLoading ? 'loading model' : streaming ? 'thinking' : coach.status}
		</span>
	</div>

	{#if browserLoading || (coach.provider === 'browser' && coach.browserLoad.status === 'error')}
		<div class="mt-3 rounded-lg border border-blue-200 bg-white/80 px-3 py-2 text-xs text-zinc-600">
			<div class="h-1.5 w-full overflow-hidden rounded bg-zinc-200">
				<div class="h-full bg-blue-600 transition-[width]" style={`width:${Math.round(coach.browserLoad.progress * 100)}%`}></div>
			</div>
			<p class={`mt-1 ${coach.browserLoad.status === 'error' ? 'text-red-700' : ''}`}>{coach.browserLoad.text}</p>
		</div>
	{/if}

	{#if !configured}
		<p class="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
			Pick a provider and model in <strong>Settings</strong> to enable coaching. Ollama running locally works out of the box; without any server, choose <strong>In-browser</strong>.
		</p>
	{/if}

	{#if session.started && coach.context}
		<div class="mt-3 flex flex-wrap gap-2">
			{#if studentToMove}
				<button
					type="button"
					onclick={() => coachStore.run('hint', coach.revealBest ? 'Best move explained' : 'Hint')}
					disabled={!canAsk}
					class="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-600 disabled:cursor-not-allowed disabled:bg-zinc-400"
				>
					{coach.revealBest ? 'Explain best move' : 'Give me a hint'}
				</button>
			{/if}
			{#if coach.context.review && !hasReviewForCurrentThread}
				<button
					type="button"
					onclick={() => coachStore.run('review')}
					disabled={!canAsk}
					class="rounded-md bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-600 disabled:cursor-not-allowed disabled:bg-zinc-400"
				>
					Review {coach.context.review.playedSan}
				</button>
			{/if}
			<button
				type="button"
				onclick={() => coachStore.run('explain')}
				disabled={!canAsk}
				class="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
			>
				Explain position
			</button>
			{#if streaming}
				<button
					type="button"
					onclick={() => coachStore.abort()}
					class="rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
				>
					Stop
				</button>
			{/if}
		</div>
	{/if}

	{#if coach.error}
		<p class="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{coach.error}</p>
	{/if}

	<div
		bind:this={threadElement}
		class="mt-3 max-h-[28rem] space-y-3 overflow-y-auto rounded-lg border border-blue-200/80 bg-white/80 px-3 py-3"
	>
		{#if visibleMessages.length === 0}
			<p class="text-sm text-zinc-500">
				{#if !session.started}
					Press <strong>Play</strong>. After each of your moves the coach explains what it did, what was better and why.
				{:else if streaming}
					Coach is thinking…
				{:else if coach.autoReview}
					Make a move and the review will appear here. You can also ask for a hint first.
				{:else}
					Automatic reviews are off. Use the buttons above or ask a question below.
				{/if}
			</p>
		{/if}

		{#each visibleMessages as message (message.id)}
			{#if message.role === 'user'}
				<div class="ml-8 rounded-lg bg-zinc-900 px-3 py-2 text-sm text-zinc-50">{message.content}</div>
			{:else}
				<article class="rounded-lg border border-blue-200 bg-blue-50/55 px-3 py-3">
					{#if message.label}
						<p class="font-mono text-[10px] uppercase tracking-[0.18em] text-blue-700">{message.label}</p>
					{/if}
					{#if message.content}
						<div class="prose prose-sm mt-1 max-w-none text-zinc-800 prose-p:my-1 prose-ul:my-1 prose-li:my-0">
							{@html renderMarkdown(message.content)}
						</div>
					{/if}
					{#if message.streaming}
						<span class="mt-1 inline-block h-3 w-1.5 animate-pulse bg-blue-700 align-middle" aria-hidden="true"></span>
					{/if}
				</article>
			{/if}
		{/each}
	</div>

	{#if session.started && coach.context && suggestions.length}
		<div class="mt-2 flex flex-wrap gap-1.5">
			{#each suggestions as suggestion (suggestion)}
				<button
					type="button"
					onclick={() => coachStore.ask(suggestion)}
					disabled={!canAsk}
					class="rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-[11px] text-zinc-700 transition hover:border-blue-400 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
				>
					{suggestion}
				</button>
			{/each}
		</div>
	{/if}

	<form class="mt-2 flex items-end gap-2" onsubmit={submit}>
		<textarea
			bind:value={question}
			onkeydown={onKeydown}
			rows="2"
			disabled={!canAsk}
			placeholder={session.started ? 'Ask the coach about this position…' : 'Start a game to chat with the coach'}
			class="min-h-[2.5rem] flex-1 resize-y rounded-lg border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 disabled:cursor-not-allowed disabled:bg-zinc-100"
		></textarea>
		<button
			type="submit"
			disabled={!canAsk || !question.trim()}
			class="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
		>
			Ask
		</button>
	</form>

	{#if coach.notes.length}
		<details class="mt-3 rounded-lg border border-zinc-200 bg-white/70 px-3 py-2">
			<summary class="cursor-pointer text-xs font-semibold text-zinc-700">
				Earlier notes from this game ({coach.notes.length})
			</summary>
			<div class="mt-2 max-h-72 space-y-2 overflow-y-auto">
				{#each coach.notes as note, index (`${note.ply}-${index}`)}
					<article class="rounded border border-zinc-200 bg-zinc-50 px-3 py-2">
						<p class="font-mono text-[10px] uppercase tracking-wide text-zinc-500">
							Ply {note.ply} · {note.label}
						</p>
						<div class="prose prose-sm mt-1 max-w-none text-zinc-700 prose-p:my-1 prose-ul:my-1 prose-li:my-0">
							{@html renderMarkdown(note.content)}
						</div>
					</article>
				{/each}
			</div>
		</details>
	{/if}
</section>
