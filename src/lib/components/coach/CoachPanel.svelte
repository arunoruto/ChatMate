<script lang="ts">
	import { coachStore } from '$lib/stores/coach';
	import { sessionStore } from '$lib/stores/session';
	import { renderMarkdown } from '$lib/utils/markdown';

	const coach = $derived($coachStore);
	const session = $derived($sessionStore);

	const providerLabel = $derived(coach.provider === 'ollama' ? 'Ollama' : 'OpenAI-compatible');

	const sectionStyles = [
		'border-blue-200 bg-blue-50/55',
		'border-cyan-200 bg-cyan-50/55',
		'border-indigo-200 bg-indigo-50/55',
		'border-emerald-200 bg-emerald-50/55',
		'border-violet-200 bg-violet-50/55',
		'border-amber-200 bg-amber-50/55'
	];

	type CoachSection = {
		heading: string;
		body: string;
	};

	function parseCoachSections(text: string): CoachSection[] {
		if (!text.trim()) {
			return [];
		}

		const lines = text.split(/\r?\n/);
		const headingRegex = /^\s*(\d+)[\).]\s+(.+?)\s*$/;
		const sections: CoachSection[] = [];
		let current: CoachSection | null = null;

		for (const rawLine of lines) {
			const line = rawLine.trimEnd();
			const headingMatch = line.match(headingRegex);

			if (headingMatch) {
				if (current) {
					sections.push({
						heading: current.heading,
						body: current.body.trim()
					});
				}

				current = {
					heading: `${headingMatch[1]}) ${headingMatch[2]}`,
					body: ''
				};
				continue;
			}

			if (!current) {
				continue;
			}

			current.body = current.body ? `${current.body}\n${line}` : line;
		}

		if (current) {
			sections.push({
				heading: current.heading,
				body: current.body.trim()
			});
		}

		if (!sections.length) {
			return [];
		}

		return sections.map((section) => ({
			heading: section.heading,
			body: section.body || '—'
		}));
	}

	const parsedSections = $derived.by(() => parseCoachSections(coach.analysis));
	const renderedSections = $derived.by(() =>
		parsedSections.map((section) => ({
			...section,
			html: renderMarkdown(section.body)
		}))
	);
	const fallbackMarkdownHtml = $derived.by(() => renderMarkdown(coach.analysis));
</script>

<section class="rounded-2xl border border-blue-200/70 bg-gradient-to-br from-blue-50/90 via-white to-cyan-50/80 p-4 shadow-lg shadow-blue-900/5">
	<div class="flex items-center justify-between">
		<h2 class="font-display text-lg text-zinc-900">Coach ({providerLabel})</h2>
		<span class={`rounded-md px-2 py-1 text-xs font-medium text-zinc-100 ${
			coach.status === 'ready' ? 'bg-blue-700' : coach.status === 'analyzing' ? 'bg-sky-700' : 'bg-zinc-900'
		}`}>
			{coach.status}
		</span>
	</div>

	<div class={`mt-3 rounded-lg border px-3 py-2 text-xs ${
		session.started
			? 'border-zinc-300 bg-zinc-100 text-zinc-600'
			: 'border-blue-200/80 bg-white/80 text-zinc-600'
	}`}>
		Settings are managed in the Settings modal.
	</div>

	{#if coach.status === 'error'}
		<p class="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{coach.error}</p>
	{:else if coach.status === 'analyzing'}
		<p class="mt-3 text-sm text-zinc-700">Coach is analyzing the position...</p>
	{/if}

	{#if coach.model}
		<p class="mt-2 text-xs text-zinc-600">Model: <span class="font-mono">{coach.model}</span></p>
	{/if}

	<div class="mt-3 max-h-[30rem] overflow-y-auto rounded-lg border border-blue-200/80 bg-white/80 px-3 py-3">
		{#if coach.analysis}
			{#if renderedSections.length}
				<div class="space-y-3 pr-1">
					{#each renderedSections as section, index (section.heading)}
						<article class={`rounded-lg border px-3 py-3 ${sectionStyles[index % sectionStyles.length]}`}>
							<h3 class="font-display text-sm font-semibold text-zinc-900">{section.heading}</h3>
							<div class="prose prose-sm mt-1 max-w-none text-zinc-800">{@html section.html}</div>
						</article>
					{/each}
				</div>
			{:else}
				<article class="rounded-lg border border-blue-200 bg-blue-50/55 px-3 py-3">
					<h3 class="font-display text-sm font-semibold text-zinc-900">Coach analysis</h3>
					<div class="prose prose-sm mt-1 max-w-none text-zinc-800">{@html fallbackMarkdownHtml}</div>
				</article>
			{/if}
		{:else}
			<p class="text-sm text-zinc-500">No coaching text yet. Play or analyze a position to receive guidance.</p>
		{/if}
	</div>
</section>
