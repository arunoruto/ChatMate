import { writable } from 'svelte/store';
import { browser } from '$app/environment';
import type { EngineAnalyzeResponse } from '$lib/engine/client';
import {
	analyzeWithCoach,
	fetchCoachModels,
	testCoachConnection,
	type CoachProvider,
	type CoachConnectionResult
} from '$lib/coach/client';

type CoachStatus = 'idle' | 'analyzing' | 'ready' | 'error';

export interface CoachState {
	status: CoachStatus;
	fen: string | null;
	model: string | null;
	analysis: string;
	error: string | null;
	provider: CoachProvider;
	baseUrl: string;
	token: string;
	availableModels: string[];
	isLoadingModels: boolean;
	modelListWarning: string | null;
	connection: CoachConnectionResult | null;
	promptTemplate: string;
}

const DEFAULT_PROMPT_TEMPLATE = `You are a practical chess coach for a learning player.

Position context:
- FEN: {{fen}}
- Recent moves: {{recentMoves}}
- Engine depth: {{engineDepth}}
- Best move: {{bestMove}}
- Top lines:
{{topLines}}

Task:
- Explain why the best move is good in plain language.
- For each top line, explain the core idea (1 short bullet each).
- Mention one tactical or positional pattern to remember.
- End with one concrete next move plan.

Style:
- Keep it short (90-160 words).
- Use beginner-friendly language.
- Prefer bullets over long paragraphs.`;

const COACH_PREFS_KEY = 'chatmate.coach.prefs.v2';

type CoachPrefs = {
	provider: CoachProvider;
	baseUrl: string;
	model: string | null;
	token: string;
	promptTemplate: string;
};

const defaultPrefs: CoachPrefs = {
	provider: 'ollama',
	baseUrl: 'http://127.0.0.1:11434',
	model: null,
	token: '',
	promptTemplate: DEFAULT_PROMPT_TEMPLATE
};

function readPersistedPrefs(): CoachPrefs {
	if (!browser) {
		return defaultPrefs;
	}

	try {
		const raw = localStorage.getItem(COACH_PREFS_KEY);
		if (!raw) {
			return defaultPrefs;
		}

		const parsed = JSON.parse(raw) as Partial<CoachPrefs>;
		const provider = parsed.provider === 'openai_compatible' ? 'openai_compatible' : 'ollama';
		const baseUrl = (parsed.baseUrl ?? defaultPrefs.baseUrl).trim() || defaultPrefs.baseUrl;
		const model = parsed.model?.trim() || null;
		const token = parsed.token ?? '';
		const promptTemplate = parsed.promptTemplate?.trim() || defaultPrefs.promptTemplate;

		return { provider, baseUrl, model, token, promptTemplate };
	} catch {
		return defaultPrefs;
	}
}

function persistPrefs(state: CoachState) {
	if (!browser) {
		return;
	}

	const payload: CoachPrefs = {
		provider: state.provider,
		baseUrl: state.baseUrl,
		model: state.model,
		token: state.token,
		promptTemplate: state.promptTemplate
	};

	localStorage.setItem(COACH_PREFS_KEY, JSON.stringify(payload));
}

const persistedPrefs = readPersistedPrefs();

const initialState: CoachState = {
	status: 'idle',
	fen: null,
	model: persistedPrefs.model,
	analysis: '',
	error: null,
	provider: persistedPrefs.provider,
	baseUrl: persistedPrefs.baseUrl,
	token: persistedPrefs.token,
	availableModels: [],
	isLoadingModels: false,
	modelListWarning: null,
	connection: null,
	promptTemplate: persistedPrefs.promptTemplate
};

const { subscribe, update, set } = writable<CoachState>(initialState);

function updateAndPersist(mutator: (state: CoachState) => CoachState) {
	update((state) => {
		const next = mutator(state);
		persistPrefs(next);
		return next;
	});
}

let requestCounter = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

async function run(fen: string, history: string[], engine: EngineAnalyzeResponse, requestId: number) {
	update((state) => ({ ...state, status: 'analyzing', error: null, fen }));

	try {
		let options = {
			provider: initialState.provider,
			baseUrl: initialState.baseUrl,
			model: initialState.model,
			token: initialState.token,
			promptTemplate: initialState.promptTemplate
		};
		update((state) => {
			options = {
				provider: state.provider,
				baseUrl: state.baseUrl,
				model: state.model,
				token: state.token,
				promptTemplate: state.promptTemplate
			};
			return state;
		});

		const result = await analyzeWithCoach({
			fen,
			history,
			engine,
			provider: options.provider,
			baseUrl: options.baseUrl,
			model: options.model ?? undefined,
			token: options.token,
			promptTemplate: options.promptTemplate
		});

		if (requestId !== requestCounter) {
			return;
		}

		update((state) => ({
			...state,
			status: 'ready',
			model: result.model,
			analysis: result.analysis,
			error: null,
			fen
		}));
	} catch (error) {
		if (requestId !== requestCounter) {
			return;
		}

		update((state) => ({
			...state,
			status: 'error',
			error: error instanceof Error ? error.message : 'Coach analysis failed',
			analysis: '',
			fen
		}));
	}
}

export const coachStore = {
	subscribe,
	setProvider(provider: CoachProvider) {
		updateAndPersist((state) => ({
			...state,
			provider,
			availableModels: [],
			modelListWarning: null,
			connection: null
		}));
	},
	setBaseUrl(baseUrl: string) {
		updateAndPersist((state) => ({ ...state, baseUrl: baseUrl.trim() || defaultPrefs.baseUrl }));
	},
	setModel(model: string | null) {
		updateAndPersist((state) => ({ ...state, model: model?.trim() || null }));
	},
	setToken(token: string) {
		updateAndPersist((state) => ({ ...state, token }));
	},
	clearToken() {
		updateAndPersist((state) => ({ ...state, token: '' }));
	},
	setPromptTemplate(promptTemplate: string) {
		updateAndPersist((state) => ({ ...state, promptTemplate }));
	},
	resetPromptTemplate() {
		updateAndPersist((state) => ({ ...state, promptTemplate: DEFAULT_PROMPT_TEMPLATE }));
	},
	async refreshModels() {
		let options = {
			provider: initialState.provider,
			baseUrl: initialState.baseUrl,
			token: initialState.token
		};
		update((state) => {
			options = {
				provider: state.provider,
				baseUrl: state.baseUrl,
				token: state.token
			};
			return { ...state, isLoadingModels: true, error: null, modelListWarning: null };
		});

		try {
			const result = await fetchCoachModels(options.provider, options.baseUrl, options.token);
			updateAndPersist((state) => {
				const nextModel =
					state.model && result.models.includes(state.model)
						? state.model
						: result.models[0] ?? state.model;

				return {
					...state,
					baseUrl: result.url,
					availableModels: result.models,
					model: nextModel,
					modelListWarning: result.warning,
					isLoadingModels: false,
					error: null
				};
			});
		} catch (error) {
			updateAndPersist((state) => ({
				...state,
				availableModels: [],
				modelListWarning: null,
				isLoadingModels: false,
				error: error instanceof Error ? error.message : 'Failed to fetch models'
			}));
		}
	},
	async testConnection() {
		let options = {
			provider: initialState.provider,
			baseUrl: initialState.baseUrl,
			token: initialState.token
		};
		update((state) => {
			options = {
				provider: state.provider,
				baseUrl: state.baseUrl,
				token: state.token
			};
			return state;
		});

		const result = await testCoachConnection(options.provider, options.baseUrl, options.token);
		update((state) => ({ ...state, connection: result }));
		return result;
	},
	analyze(fen: string, history: string[], engine: EngineAnalyzeResponse, debounceMs = 350) {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
		}

		const requestId = ++requestCounter;
		debounceTimer = setTimeout(() => {
			void run(fen, history, engine, requestId);
		}, debounceMs);
	},
	analyzeNow(fen: string, history: string[], engine: EngineAnalyzeResponse) {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}

		const requestId = ++requestCounter;
		void run(fen, history, engine, requestId);
	},
	clear() {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}

		requestCounter += 1;
		const prefs = readPersistedPrefs();
		set({
			...initialState,
			provider: prefs.provider,
			baseUrl: prefs.baseUrl,
			model: prefs.model,
			token: prefs.token,
			promptTemplate: prefs.promptTemplate
		});
	}
};

export { DEFAULT_PROMPT_TEMPLATE };
