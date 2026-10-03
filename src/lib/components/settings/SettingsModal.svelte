<script lang="ts">
	import { BROWSER_MODELS, findBrowserModel, isWebGpuAvailable, supportsShaderF16 } from '$lib/coach/webllm';
	import { coachStore } from '$lib/stores/coach';
	import { engineStore } from '$lib/stores/engine';
	import { sessionStore } from '$lib/stores/session';
	import { trainer } from '$lib/stores/trainer';

	let { open = $bindable(false) } = $props<{ open?: boolean }>();

	const engine = $derived($engineStore);
	const coach = $derived($coachStore);
	const session = $derived($sessionStore);
	const settingsLocked = $derived(session.started);

	let depthInput = $state(14);
	let movetimeInput = $state(1200);
	let multiPvInput = $state(3);
	let limitStrengthInput = $state(false);
	let eloInput = $state(1500);

	let providerInput = $state<'ollama' | 'openai_compatible' | 'browser'>('ollama');
	// Switching provider in the form swaps the model field to a sensible default.
	function onProviderChange() {
		if (providerInput === 'browser') {
			selectedModel = findBrowserModel(selectedModel)?.id ?? BROWSER_MODELS[0].id;
		} else if (findBrowserModel(selectedModel)) {
			selectedModel = coach.provider !== 'browser' ? (coach.model ?? '') : '';
		}
	}

	async function loadBrowserModelNow() {
		applyConnectionInputs();
		coachStore.setModel(selectedModel || null);
		await coachStore.loadBrowserModel();
	}
	let apiBaseUrlInput = $state('http://127.0.0.1:11434');
	let selectedModel = $state('');
	let tokenInput = $state('');
	let instructionsInput = $state('');
	let autoReviewInput = $state(true);
	let revealBestInput = $state(false);
	let showToken = $state(false);
	let playerColorChoiceInput = $state<'white' | 'black' | 'random'>('random');
	let showTopMovesInput = $state(false);
	let appModeInput = $state<'training' | 'analysis'>('training');

	const webGpuOk = isWebGpuAvailable();
	let f16Ok = $state<boolean | null>(null);
	$effect(() => {
		if (open && providerInput === 'browser' && f16Ok === null && webGpuOk) {
			void supportsShaderF16().then((ok) => (f16Ok = ok));
		}
	});
	const browserModelInfo = $derived(findBrowserModel(selectedModel));
	function browserModelSize(model: (typeof BROWSER_MODELS)[number]) {
		const mb = f16Ok === false ? model.sizeMbF32 : model.sizeMbF16;
		return `${(mb / 1024).toFixed(1)} GB`;
	}


	// Re-seed the form from the stores every time the modal opens.
	$effect(() => {
		if (!open) {
			return;
		}

		depthInput = engine.depth;
		movetimeInput = engine.movetimeMs;
		multiPvInput = engine.multiPv;
		limitStrengthInput = engine.limitStrength;
		eloInput = engine.elo;

		providerInput = coach.provider;
		apiBaseUrlInput = coach.baseUrl;
		selectedModel = coach.model ?? '';
		tokenInput = coach.token;
		instructionsInput = coach.instructions;
		autoReviewInput = coach.autoReview;
		revealBestInput = coach.revealBest;

		playerColorChoiceInput = session.playerColorChoice;
		showTopMovesInput = session.showTopMoves;
		appModeInput = session.appMode;
	});

	// Keep the model picker in sync when a refresh changes the available list.
	$effect(() => {
		if (providerInput === 'browser') {
			return;
		}
		if (coach.availableModels.length && !coach.availableModels.includes(selectedModel)) {
			selectedModel = coach.model ?? coach.availableModels[0] ?? '';
		}
	});

	function closeModal() {
		open = false;
	}

	function applyConnectionInputs() {
		coachStore.setProvider(providerInput);
		coachStore.setBaseUrl(apiBaseUrlInput);
		coachStore.setToken(tokenInput);
	}

	async function refreshModels() {
		applyConnectionInputs();
		await coachStore.refreshModels();
	}

	async function testConnection() {
		applyConnectionInputs();
		await coachStore.testConnection();
	}

	function clearToken() {
		const confirmed = window.confirm('Clear the stored API token from this browser?');
		if (!confirmed) {
			return;
		}

		tokenInput = '';
		coachStore.clearToken();
	}

	/** Coach preferences are safe to change mid-game; engine and match setup are not. */
	function saveCoachPrefs() {
		const urlChanged = apiBaseUrlInput.trim() !== coach.baseUrl;
		const providerChanged = providerInput !== coach.provider;
		applyConnectionInputs();
		coachStore.setModel(selectedModel || null);
		coachStore.setInstructions(instructionsInput);
		coachStore.setAutoReview(autoReviewInput);
		coachStore.setRevealBest(revealBestInput);
		sessionStore.setShowTopMoves(showTopMovesInput);
		return providerChanged || urlChanged || coach.availableModels.length === 0;
	}

	async function saveSettings() {
		const needsModelRefresh = saveCoachPrefs();

		if (!settingsLocked) {
			engineStore.setDepth(depthInput);
			engineStore.setMoveTime(movetimeInput);
			engineStore.setMultiPv(multiPvInput);
			engineStore.setLimitStrength(limitStrengthInput);
			engineStore.setElo(eloInput);
			sessionStore.setPlayerColorChoice(playerColorChoiceInput);
			sessionStore.setAppMode(appModeInput);
		}

		open = false;

		if (needsModelRefresh) {
			await coachStore.refreshModels();
			if (selectedModel) {
				coachStore.setModel(selectedModel);
			}
		}
	}

	async function saveAndStart() {
		await saveSettings();
		void trainer.start();
	}

	const fieldClass =
		'mt-1 w-full rounded border-zinc-300 px-2 py-1 text-sm text-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-100';
</script>

{#if open}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6" role="presentation">
		<button
			type="button"
			class="absolute inset-0 bg-zinc-950/55 backdrop-blur-[1px]"
			onclick={closeModal}
			aria-label="Close settings"
		></button>

		<div
			role="dialog"
			aria-modal="true"
			aria-label="Settings"
			class="relative z-10 flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-300/80 bg-white p-4 shadow-2xl sm:p-5"
		>
			<div class="min-h-0 overflow-y-auto pr-1">
				<div class="flex items-start justify-between gap-3">
					<div>
						<h2 class="font-display text-xl text-zinc-900">Settings</h2>
						<p class="mt-1 text-sm text-zinc-600">Everything is stored in this browser only.</p>
					</div>
					{#if settingsLocked}
						<span class="rounded-md bg-zinc-600 px-2 py-1 text-xs font-semibold text-white">GAME RUNNING</span>
					{/if}
				</div>

				{#if settingsLocked}
					<p class="mt-3 rounded-lg border border-zinc-300 bg-zinc-100 px-3 py-2 text-xs font-medium text-zinc-700">
						Match and engine settings are locked while a game runs. Coach settings can still be changed.
					</p>
				{/if}

				<div class="mt-4 grid gap-4 lg:grid-cols-2">
					<div class={`rounded-xl border border-amber-200/80 bg-amber-50/40 p-3 ${settingsLocked ? 'opacity-65' : ''}`}>
						<h3 class="font-display text-sm text-zinc-900">Match</h3>
						<div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
							<label class="rounded-lg border border-amber-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
								Mode
								<select bind:value={appModeInput} disabled={settingsLocked} class={fieldClass}>
									<option value="training">Training (play vs computer)</option>
									<option value="analysis">Analysis (move both sides)</option>
								</select>
							</label>

							<label class="rounded-lg border border-amber-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
								Your colour
								<select bind:value={playerColorChoiceInput} disabled={settingsLocked || appModeInput !== 'training'} class={fieldClass}>
									<option value="white">White</option>
									<option value="black">Black</option>
									<option value="random">Random</option>
								</select>
							</label>
						</div>
					</div>

					<div class={`rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3 ${settingsLocked ? 'opacity-65' : ''}`}>
						<h3 class="font-display text-sm text-zinc-900">Engine (Stockfish)</h3>
						<div class="mt-3 grid grid-cols-2 gap-2">
							<label class="rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
								Depth
								<input type="number" min="1" max="24" bind:value={depthInput} disabled={settingsLocked} class={`${fieldClass} font-mono`} />
							</label>
							<label class="rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
								Max time (ms)
								<input type="number" min="50" max="10000" step="50" bind:value={movetimeInput} disabled={settingsLocked} class={`${fieldClass} font-mono`} />
							</label>
							<label class="rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
								Lines (MultiPV)
								<input type="number" min="1" max="5" bind:value={multiPvInput} disabled={settingsLocked} class={`${fieldClass} font-mono`} />
							</label>
							<label class="flex items-center gap-2 rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
								<input type="checkbox" bind:checked={limitStrengthInput} disabled={settingsLocked} class="h-4 w-4 rounded border-zinc-300 disabled:cursor-not-allowed" />
								Weaken opponent
							</label>
							<label class="col-span-2 rounded-lg border border-emerald-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
								Opponent Elo (analysis and coaching always use full strength)
								<input type="number" min="1320" max="3190" step="10" bind:value={eloInput} disabled={settingsLocked || !limitStrengthInput} class={`${fieldClass} font-mono`} />
							</label>
						</div>
					</div>

					<div class="rounded-xl border border-blue-200/80 bg-blue-50/40 p-3">
						<h3 class="font-display text-sm text-zinc-900">Coach connection</h3>
						<div class="mt-3 space-y-2">
							<label class="block rounded-lg border border-blue-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
								Provider
								<select bind:value={providerInput} onchange={onProviderChange} class={fieldClass}>
									<option value="ollama">Ollama (local server)</option>
									<option value="openai_compatible">OpenAI-compatible (LM Studio, OpenRouter, Groq, …)</option>
									<option value="browser">In-browser (WebLLM, no server needed)</option>
								</select>
							</label>

							{#if providerInput === 'browser'}
								<div class="rounded-lg border border-blue-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
									<p>
										A small model runs on your GPU through WebGPU. The weights are downloaded once from
										Hugging Face and cached by the browser. Expect simpler explanations than from a 7B+ model.
									</p>
									{#if !webGpuOk}
										<p class="mt-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-red-700">
											WebGPU is not available in this browser. Use a recent Chrome or Edge, or pick another provider.
										</p>
									{/if}
									<label class="mt-2 block">
										Model
										<select class={fieldClass} bind:value={selectedModel}>
											{#each BROWSER_MODELS as model (model.id)}
												<option value={model.id}>{model.label} · {browserModelSize(model)}</option>
											{/each}
										</select>
									</label>
									{#if browserModelInfo}
										<p class="mt-1 text-[11px] text-zinc-500">
											{browserModelInfo.note}
											{#if f16Ok === false}
												Your GPU lacks 16-bit shader support, so the slightly larger 32-bit build is used.
											{/if}
										</p>
									{/if}
									<div class="mt-2 flex items-center gap-2">
										<button
											type="button"
											onclick={loadBrowserModelNow}
											disabled={!webGpuOk || coach.browserLoad.status === 'loading'}
											class="rounded bg-zinc-900 px-3 py-1 text-xs font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
										>
											{coach.browserLoad.status === 'loading' ? 'Loading…' : coach.browserLoad.status === 'ready' && coach.browserLoad.modelId === selectedModel ? 'Loaded' : 'Download & load now'}
										</button>
										{#if coach.browserLoad.status === 'ready'}
											<button type="button" onclick={() => coachStore.unloadBrowserModel()} class="rounded bg-zinc-100 px-2 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-200">
												Unload
											</button>
										{/if}
										<span class="text-[11px] text-zinc-500">Otherwise it loads on the first request.</span>
									</div>
									{#if coach.browserLoad.status === 'loading' || coach.browserLoad.status === 'error'}
										<div class="mt-2">
											<div class="h-1.5 w-full overflow-hidden rounded bg-zinc-200">
												<div class="h-full bg-blue-600 transition-[width]" style={`width:${Math.round(coach.browserLoad.progress * 100)}%`}></div>
											</div>
											<p class={`mt-1 text-[11px] ${coach.browserLoad.status === 'error' ? 'text-red-700' : 'text-zinc-500'}`}>{coach.browserLoad.text}</p>
										</div>
									{/if}
								</div>
							{/if}

							<label class="block rounded-lg border border-blue-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600" class:hidden={providerInput === 'browser'}>
								API base URL (without /v1)
								<input type="url" bind:value={apiBaseUrlInput} placeholder="http://127.0.0.1:11434" class={fieldClass} />
							</label>

							<div class="rounded-lg border border-blue-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600" class:hidden={providerInput === 'browser'}>
								<div class="flex items-end gap-2">
									<label class="flex-1">
										API token (optional for Ollama)
										<input type={showToken ? 'text' : 'password'} bind:value={tokenInput} placeholder="sk-…" class={fieldClass} />
									</label>
									<button type="button" onclick={() => (showToken = !showToken)} class="rounded bg-zinc-100 px-2 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-200">
										{showToken ? 'Hide' : 'Show'}
									</button>
								</div>
								<div class="mt-2 flex items-center justify-between gap-2">
									<p class="text-[11px] text-zinc-500">Sent straight from your browser to the API. Stored in localStorage.</p>
									<button type="button" onclick={clearToken} disabled={!tokenInput} class="rounded bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:bg-zinc-400">
										Clear
									</button>
								</div>
							</div>

							<div class="rounded-lg border border-blue-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600" class:hidden={providerInput === 'browser'}>
								<div class="flex items-end gap-2">
									<label class="flex-1">
										Model
										{#if coach.availableModels.length && coach.provider !== 'browser'}
											<select class={fieldClass} bind:value={selectedModel}>
												{#each coach.availableModels as modelName (modelName)}
													<option value={modelName}>{modelName}</option>
												{/each}
											</select>
										{:else}
											<input type="text" bind:value={selectedModel} placeholder="e.g. llama3.1:8b" class={fieldClass} />
										{/if}
									</label>
									<button type="button" onclick={refreshModels} disabled={coach.isLoadingModels} class="rounded bg-zinc-900 px-3 py-1 text-xs font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400">
										{coach.isLoadingModels ? 'Loading…' : 'Refresh'}
									</button>
									<button type="button" onclick={testConnection} class="rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-600">
										Test
									</button>
								</div>
								{#if coach.modelListWarning}
									<p class="mt-2 text-[11px] text-amber-700">{coach.modelListWarning}</p>
								{/if}
								{#if coach.connection}
									<p class={`mt-2 text-[11px] ${coach.connection.ok ? 'text-emerald-700' : 'text-red-700'}`}>{coach.connection.message}</p>
								{/if}
							</div>
						</div>
					</div>

					<div class="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3">
						<h3 class="font-display text-sm text-zinc-900">Coaching style</h3>
						<div class="mt-3 space-y-2">
							<label class="flex items-start gap-2 rounded-lg border border-indigo-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-700">
								<input type="checkbox" bind:checked={autoReviewInput} class="mt-0.5 h-4 w-4 rounded border-zinc-300" />
								<span><strong>Review every move automatically.</strong> Off = ask with the buttons when you want feedback.</span>
							</label>
							<label class="flex items-start gap-2 rounded-lg border border-indigo-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-700">
								<input type="checkbox" bind:checked={revealBestInput} class="mt-0.5 h-4 w-4 rounded border-zinc-300" />
								<span><strong>Hints may name the best move.</strong> Off = the coach only describes ideas and threats.</span>
							</label>
							<label class="flex items-start gap-2 rounded-lg border border-indigo-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-700">
								<input type="checkbox" bind:checked={showTopMovesInput} class="mt-0.5 h-4 w-4 rounded border-zinc-300" />
								<span><strong>Show engine lines and arrows.</strong> Spoils the fun of finding moves yourself.</span>
							</label>

							<div class="rounded-lg border border-indigo-200/80 bg-white/80 px-3 py-2 text-xs text-zinc-600">
								<div class="flex items-center justify-between gap-2">
									<span>About you (sent to the coach with every request)</span>
									<button
										type="button"
										onclick={() => {
											coachStore.resetInstructions();
											instructionsInput = coach.instructions;
										}}
										class="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-200"
									>
										Reset
									</button>
								</div>
								<textarea bind:value={instructionsInput} rows="4" class="mt-1 w-full rounded border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-800" placeholder="Your rating, what you are working on, how long answers should be…"></textarea>
							</div>
						</div>
					</div>
				</div>
			</div>

			<div class="mt-4 flex flex-wrap justify-end gap-2 border-t border-zinc-200 pt-3">
				<button type="button" onclick={closeModal} class="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50">
					Cancel
				</button>
				<button type="button" onclick={saveSettings} class="rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-600">
					Save
				</button>
				{#if !session.started}
					<button type="button" onclick={saveAndStart} class="rounded-md bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-600">
						Save &amp; Play
					</button>
				{/if}
			</div>
		</div>
	</div>
{/if}
