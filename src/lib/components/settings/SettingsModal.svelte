<script lang="ts">
	import { coachStore } from '$lib/stores/coach';
	import { engineStore } from '$lib/stores/engine';
	import { gameStore } from '$lib/stores/game';
	import { sessionStore } from '$lib/stores/session';

	let { open = $bindable(false) } = $props<{ open?: boolean }>();

	const engine = $derived($engineStore);
	const coach = $derived($coachStore);
	const game = $derived($gameStore);
	const session = $derived($sessionStore);
	const settingsLocked = $derived(session.started);

	let depthInput = $state(12);
	let movetimeInput = $state(800);
	let multiPvInput = $state(3);
	let limitStrengthInput = $state(false);
	let eloInput = $state(1500);

	let providerInput = $state<'ollama' | 'openai_compatible'>('ollama');
	let apiBaseUrlInput = $state('http://127.0.0.1:11434');
	let selectedModel = $state('');
	let tokenInput = $state('');
	let promptTemplateInput = $state('');
	let showToken = $state(false);
	let playerColorChoiceInput = $state<'white' | 'black' | 'random'>('random');
	let showTopMovesInput = $state(false);
	let appModeInput = $state<'training' | 'analysis'>('training');
	let trainingPhaseInput = $state<'move' | 'look'>('move');

	$effect(() => {
		depthInput = engine.depth;
		movetimeInput = engine.movetimeMs;
		multiPvInput = engine.multiPv;
		limitStrengthInput = engine.limitStrength;
		eloInput = engine.elo;
	});

	$effect(() => {
		providerInput = coach.provider;
		apiBaseUrlInput = coach.baseUrl;
		selectedModel = coach.model ?? '';
		tokenInput = coach.token;
		promptTemplateInput = coach.promptTemplate;
		playerColorChoiceInput = session.playerColorChoice;
		showTopMovesInput = session.showTopMoves;
		appModeInput = session.appMode;
		trainingPhaseInput = session.trainingPhase;
	});

	function closeModal() {
		open = false;
	}

	async function refreshModels() {
		if (settingsLocked) {
			return;
		}

		coachStore.setProvider(providerInput);
		coachStore.setBaseUrl(apiBaseUrlInput);
		coachStore.setToken(tokenInput);
		await coachStore.refreshModels();
	}

	async function testConnection() {
		if (settingsLocked) {
			return;
		}

		coachStore.setProvider(providerInput);
		coachStore.setBaseUrl(apiBaseUrlInput);
		coachStore.setToken(tokenInput);
		await coachStore.testConnection();
	}

	function clearToken() {
		if (settingsLocked) {
			return;
		}

		const confirmed = window.confirm('Clear stored API token from this browser?');
		if (!confirmed) {
			return;
		}

		tokenInput = '';
		coachStore.clearToken();
	}

	async function saveSettings() {
		if (settingsLocked) {
			return;
		}

		engineStore.setDepth(depthInput);
		engineStore.setMoveTime(movetimeInput);
		engineStore.setMultiPv(multiPvInput);
		engineStore.setLimitStrength(limitStrengthInput);
		engineStore.setElo(eloInput);
		sessionStore.setPlayerColorChoice(playerColorChoiceInput);
		sessionStore.setShowTopMoves(showTopMovesInput);
		sessionStore.setAppMode(appModeInput);
		sessionStore.setTrainingPhase(trainingPhaseInput);

		const normalizedUrl = apiBaseUrlInput.trim() || 'http://127.0.0.1:11434';
		const urlChanged = normalizedUrl !== coach.baseUrl;
		const providerChanged = providerInput !== coach.provider;
		coachStore.setProvider(providerInput);
		coachStore.setBaseUrl(normalizedUrl);
		coachStore.setToken(tokenInput);
		if (providerChanged || urlChanged || coach.availableModels.length === 0) {
			await coachStore.refreshModels();
		}
		coachStore.setModel(selectedModel || null);
		coachStore.setPromptTemplate(promptTemplateInput);

		open = false;
	}

	async function saveAndStart() {
		if (settingsLocked) {
			return;
		}

		await saveSettings();
		sessionStore.start();
	}

	const previewTopLines = $derived.by(() => {
		if (!engine.analysis?.lines?.length) {
			return '(none)';
		}

		return engine.analysis.lines
			.slice(0, 3)
			.map((line) => `#${line.multipv} ${line.pv.join(' ')}`)
			.join('\n');
	});
</script>

{#if open}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6" role="presentation">
		<button
			type="button"
			class="absolute inset-0 bg-zinc-950/55 backdrop-blur-[1px]"
			onclick={closeModal}
			aria-label="Close settings modal"
		></button>

		<div
			role="dialog"
			aria-modal="true"
			aria-label="Engine and coach settings"
			class="relative z-10 flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-300/80 bg-white p-4 shadow-2xl sm:p-5"
		>
			<div class="min-h-0 overflow-y-auto pr-1">
			<div class="flex items-start justify-between gap-3">
				<div>
					<h2 class="font-display text-xl text-zinc-900">Settings</h2>
					<p class="mt-1 text-sm text-zinc-600">Configure engine and coach behavior for this training session.</p>
				</div>
				<span
					class={`rounded-md px-2 py-1 text-xs font-semibold text-white ${
						settingsLocked ? 'bg-zinc-600' : 'bg-emerald-700'
					}`}
				>
					{settingsLocked ? 'LOCKED' : 'EDITABLE'}
				</span>
			</div>

			{#if settingsLocked}
				<p class="mt-3 rounded-lg border border-zinc-300 bg-zinc-100 px-3 py-2 text-xs font-medium text-zinc-700">
					Game is in progress. Settings are read-only until you stop the session.
				</p>
			{/if}

			<div class={`mt-4 grid gap-4 lg:grid-cols-2 ${settingsLocked ? 'cursor-not-allowed opacity-65' : ''}`}>
				<div class="lg:col-span-2 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3">
					<h3 class="font-display text-sm text-zinc-900">Match Setup</h3>
					<div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
						<label class="rounded-lg border border-amber-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							App Mode
							<select
								bind:value={appModeInput}
								disabled={settingsLocked}
								class="mt-1 w-full rounded border-zinc-300 px-2 py-1 text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
							>
								<option value="training">Training</option>
								<option value="analysis">Analysis</option>
							</select>
						</label>

						<label class="rounded-lg border border-amber-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							Training Phase
							<select
								bind:value={trainingPhaseInput}
								disabled={settingsLocked || appModeInput !== 'training'}
								class="mt-1 w-full rounded border-zinc-300 px-2 py-1 text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
							>
								<option value="move">Move</option>
								<option value="look">Look</option>
							</select>
						</label>
					</div>

					<div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
						<label class="rounded-lg border border-amber-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							Player Color
							<select
								bind:value={playerColorChoiceInput}
								disabled={settingsLocked}
								class="mt-1 w-full rounded border-zinc-300 px-2 py-1 text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
							>
								<option value="white">White</option>
								<option value="black">Black</option>
								<option value="random">Random</option>
							</select>
						</label>

						<label class="rounded-lg border border-amber-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							Show top move suggestions
							<input
								type="checkbox"
								bind:checked={showTopMovesInput}
								disabled={settingsLocked}
								class="mt-2 h-4 w-4 rounded border-zinc-300 disabled:cursor-not-allowed"
							/>
						</label>
					</div>
				</div>

				<div class="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3">
					<h3 class="font-display text-sm text-zinc-900">Engine (Stockfish)</h3>
					<div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
						<label class="rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							Depth
							<input
								type="number"
								min="1"
								max="24"
								bind:value={depthInput}
								disabled={settingsLocked}
								class="mt-1 w-full rounded border-zinc-300 px-2 py-1 font-mono text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
							/>
						</label>

						<label class="rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							Move time (ms)
							<input
								type="number"
								min="50"
								max="10000"
								step="50"
								bind:value={movetimeInput}
								disabled={settingsLocked}
								class="mt-1 w-full rounded border-zinc-300 px-2 py-1 font-mono text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
							/>
						</label>

						<label class="rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							Lines (MultiPV)
							<input
								type="number"
								min="1"
								max="5"
								bind:value={multiPvInput}
								disabled={settingsLocked}
								class="mt-1 w-full rounded border-zinc-300 px-2 py-1 font-mono text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
							/>
						</label>

						<label class="rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							Limit Strength
							<input
								type="checkbox"
								bind:checked={limitStrengthInput}
								disabled={settingsLocked}
								class="mt-2 h-4 w-4 rounded border-zinc-300 disabled:cursor-not-allowed"
							/>
						</label>

						<label class="rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600 sm:col-span-2">
							Target ELO
							<input
								type="number"
								min="1320"
								max="3190"
								step="10"
								bind:value={eloInput}
								disabled={settingsLocked || !limitStrengthInput}
								class="mt-1 w-full rounded border-zinc-300 px-2 py-1 font-mono text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
							/>
						</label>
					</div>
				</div>

				<div class="rounded-xl border border-blue-200/80 bg-blue-50/40 p-3">
					<h3 class="font-display text-sm text-zinc-900">Coach API</h3>
					<div class="mt-3 space-y-2">
						<label class="block rounded-lg border border-blue-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							Provider
							<select
								bind:value={providerInput}
								disabled={settingsLocked}
								class="mt-1 w-full rounded border-zinc-300 px-2 py-1 text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
							>
								<option value="ollama">Ollama (default)</option>
								<option value="openai_compatible">OpenAI-compatible</option>
							</select>
						</label>

						<label class="block rounded-lg border border-blue-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							API Base URL (no /v1)
							<input
								type="url"
								bind:value={apiBaseUrlInput}
								disabled={settingsLocked}
								placeholder="http://127.0.0.1:11434"
								class="mt-1 w-full rounded border-zinc-300 px-2 py-1 text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
							/>
						</label>

						<div class="rounded-lg border border-blue-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							<div class="flex items-end gap-2">
								<label class="flex-1">
									API Token (optional for Ollama)
									<input
										type={showToken ? 'text' : 'password'}
										bind:value={tokenInput}
										disabled={settingsLocked}
										placeholder="sk-..."
										class="mt-1 w-full rounded border-zinc-300 px-2 py-1 text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
									/>
								</label>
								<button
									type="button"
									onclick={() => (showToken = !showToken)}
									disabled={settingsLocked}
									class="rounded bg-zinc-100 px-2 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-200 disabled:cursor-not-allowed"
								>
									{showToken ? 'Hide' : 'Show'}
								</button>
							</div>
							<div class="mt-2 flex items-center justify-between gap-2">
								<p class="text-[11px] text-zinc-500">Stored in this browser localStorage.</p>
								<button
									type="button"
									onclick={clearToken}
									disabled={settingsLocked || !tokenInput}
									class="rounded bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:bg-zinc-400"
								>
									Clear token
								</button>
							</div>
						</div>

						<div class="rounded-lg border border-blue-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
							<div class="flex items-end gap-2">
								<label class="flex-1">
									Model
									{#if coach.availableModels.length}
										<select
											class="mt-1 w-full rounded border-zinc-300 px-2 py-1 text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
											bind:value={selectedModel}
											disabled={settingsLocked}
										>
											{#each coach.availableModels as modelName (modelName)}
												<option value={modelName}>{modelName}</option>
											{/each}
										</select>
									{:else}
										<input
											type="text"
											bind:value={selectedModel}
											disabled={settingsLocked}
											placeholder="Enter model name manually"
											class="mt-1 w-full rounded border-zinc-300 px-2 py-1 text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100"
										/>
									{/if}
								</label>
								<button
									type="button"
									onclick={refreshModels}
									disabled={settingsLocked || coach.isLoadingModels}
									class="rounded bg-zinc-900 px-3 py-1 text-xs font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
								>
									{coach.isLoadingModels ? 'Loading...' : 'Refresh'}
								</button>
								<button
									type="button"
									onclick={testConnection}
									disabled={settingsLocked}
									class="rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-zinc-400"
								>
									Test
								</button>
							</div>
							{#if coach.modelListWarning}
								<p class="mt-2 text-[11px] text-amber-700">{coach.modelListWarning}</p>
							{/if}
							{#if coach.connection}
								<p class={`mt-2 text-[11px] ${coach.connection.ok ? 'text-emerald-700' : 'text-red-700'}`}>
									{coach.connection.message}
								</p>
							{/if}
						</div>
					</div>
				</div>

				<div class="lg:col-span-2 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3">
					<div class="flex items-center justify-between gap-2">
						<h3 class="font-display text-sm text-zinc-900">Coach Prompt Template</h3>
						<button
							type="button"
							onclick={() => {
								if (settingsLocked) return;
								coachStore.resetPromptTemplate();
							}}
							disabled={settingsLocked}
							class="rounded bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
						>
							Reset template
						</button>
					</div>

					<p class="mt-2 text-xs text-zinc-600">
						Use placeholders: <code>{'{{fen}}'}</code>, <code>{'{{recentMoves}}'}</code>, <code>{'{{engineDepth}}'}</code>,
						<code>{'{{bestMove}}'}</code>, <code>{'{{topLines}}'}</code>
					</p>

					<textarea
						bind:value={promptTemplateInput}
						disabled={settingsLocked}
						rows="10"
						class="mt-2 w-full rounded border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-100"
					></textarea>

					<div class="mt-3 rounded-lg border border-indigo-200/80 bg-white/80 px-3 py-2">
						<p class="text-xs font-semibold text-zinc-700">What gets sent (live preview)</p>
						<ul class="mt-1 space-y-1 text-xs text-zinc-600">
							<li><span class="font-mono">FEN:</span> {game.fen}</li>
							<li><span class="font-mono">Recent moves:</span> {game.history.slice(-10).join(' ') || '(start)'}</li>
							<li><span class="font-mono">Depth:</span> {engine.analysis?.depth ?? engine.depth}</li>
							<li><span class="font-mono">Best move:</span> {engine.analysis?.bestMove ?? 'n/a'}</li>
						</ul>
						<pre class="mt-2 max-h-24 overflow-y-auto whitespace-pre-wrap rounded bg-zinc-50 px-2 py-1 text-[11px] text-zinc-600">{previewTopLines}</pre>
					</div>
				</div>
			</div>
			</div>

			<div class="mt-4 flex flex-wrap justify-end gap-2 border-t border-zinc-200 pt-3">
				<button
					type="button"
					onclick={closeModal}
					class="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50"
				>
					Close
				</button>
				<button
					type="button"
					onclick={saveSettings}
					disabled={settingsLocked}
					class="rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:bg-zinc-400"
				>
					Save
				</button>
				{#if !session.started}
					<button
						type="button"
						onclick={saveAndStart}
						class="rounded-md bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-600"
					>
						Save &amp; Start
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}
