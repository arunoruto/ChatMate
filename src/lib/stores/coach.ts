import { get, writable } from 'svelte/store';
import { browser } from '$app/environment';
import {
	DEFAULT_BASE_URL,
	fetchCoachModels,
	streamChatCompletion,
	testCoachConnection,
	type CoachConnectionResult,
	type CoachProvider
} from '$lib/coach/client';
import type { CoachContext } from '$lib/coach/context';
import {
	DEFAULT_BROWSER_MODEL,
	loadBrowserModel,
	streamBrowserCompletion,
	unloadBrowserModel,
	type BrowserLoadProgress
} from '$lib/coach/webllm';
import {
	buildCoachMessages,
	DEFAULT_COACH_INSTRUCTIONS,
	taskPrompt,
	type ChatMessage,
	type CoachTask
} from '$lib/coach/prompts';

export type CoachStatus = 'idle' | 'streaming' | 'ready' | 'error';

export interface CoachMessage {
	id: number;
	role: 'user' | 'assistant';
	content: string;
	/** Short label shown above assistant messages ("Review of 12.Nf3"). */
	label?: string;
	/** Internal task prompts are sent to the model but not displayed. */
	hidden?: boolean;
	streaming?: boolean;
}

export interface CoachNote {
	ply: number;
	label: string;
	content: string;
}

export interface BrowserLoadState {
	status: 'idle' | 'loading' | 'ready' | 'error';
	modelId: string | null;
	progress: number;
	text: string;
}

export interface CoachState {
	status: CoachStatus;
	/** Download / load progress of the in-browser model (provider `browser` only). */
	browserLoad: BrowserLoadState;
	error: string | null;
	/** Model name reported by the server for the last reply. */
	lastModel: string | null;
	/** Conversation about the current position. Resets when the position changes. */
	messages: CoachMessage[];
	/** Replies from earlier positions in this game, newest first. */
	notes: CoachNote[];
	context: CoachContext | null;
	contextKey: string | null;
	contextPly: number;
	/** Preferences */
	provider: CoachProvider;
	baseUrl: string;
	model: string | null;
	token: string;
	instructions: string;
	autoReview: boolean;
	revealBest: boolean;
	/** Model discovery */
	availableModels: string[];
	isLoadingModels: boolean;
	modelListWarning: string | null;
	connection: CoachConnectionResult | null;
}

const COACH_PREFS_KEY = 'chatmate.coach.prefs.v3';

type CoachPrefs = {
	provider: CoachProvider;
	baseUrl: string;
	model: string | null;
	token: string;
	instructions: string;
	autoReview: boolean;
	revealBest: boolean;
};

const defaultPrefs: CoachPrefs = {
	provider: 'ollama',
	baseUrl: DEFAULT_BASE_URL,
	model: null,
	token: '',
	instructions: DEFAULT_COACH_INSTRUCTIONS,
	autoReview: true,
	revealBest: false
};

function readPersistedPrefs(): CoachPrefs {
	if (!browser) {
		return defaultPrefs;
	}

	try {
		const raw = localStorage.getItem(COACH_PREFS_KEY);
		if (!raw) {
			return migrateLegacyPrefs();
		}

		const parsed = JSON.parse(raw) as Partial<CoachPrefs>;
		const provider: CoachProvider =
			parsed.provider === 'openai_compatible' || parsed.provider === 'browser' ? parsed.provider : 'ollama';
		return {
			provider,
			baseUrl: (parsed.baseUrl ?? defaultPrefs.baseUrl).trim() || defaultPrefs.baseUrl,
			model: parsed.model?.trim() || null,
			token: parsed.token ?? '',
			instructions: parsed.instructions ?? defaultPrefs.instructions,
			autoReview: parsed.autoReview ?? defaultPrefs.autoReview,
			revealBest: parsed.revealBest ?? defaultPrefs.revealBest
		};
	} catch {
		return defaultPrefs;
	}
}

/** Carry provider/URL/model/token over from the v2 preference format. */
function migrateLegacyPrefs(): CoachPrefs {
	try {
		const raw = localStorage.getItem('chatmate.coach.prefs.v2');
		if (!raw) {
			return defaultPrefs;
		}

		const parsed = JSON.parse(raw) as Partial<{
			provider: CoachProvider;
			baseUrl: string;
			model: string | null;
			token: string;
		}>;
		return {
			...defaultPrefs,
			provider: parsed.provider === 'openai_compatible' ? 'openai_compatible' : 'ollama',
			baseUrl: (parsed.baseUrl ?? defaultPrefs.baseUrl).trim() || defaultPrefs.baseUrl,
			model: parsed.model?.trim() || null,
			token: parsed.token ?? ''
		};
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
		instructions: state.instructions,
		autoReview: state.autoReview,
		revealBest: state.revealBest
	};

	localStorage.setItem(COACH_PREFS_KEY, JSON.stringify(payload));
}

function initialState(): CoachState {
	const prefs = readPersistedPrefs();
	return {
		status: 'idle',
		browserLoad: { status: 'idle', modelId: null, progress: 0, text: '' },
		error: null,
		lastModel: null,
		messages: [],
		notes: [],
		context: null,
		contextKey: null,
		contextPly: 0,
		...prefs,
		availableModels: [],
		isLoadingModels: false,
		modelListWarning: null,
		connection: null
	};
}

const store = writable<CoachState>(initialState());
const { subscribe, update, set } = store;

function updateAndPersist(mutator: (state: CoachState) => CoachState) {
	update((state) => {
		const next = mutator(state);
		persistPrefs(next);
		return next;
	});
}

let messageCounter = 0;
let activeController: AbortController | null = null;

function nextId() {
	return ++messageCounter;
}

function apiMessages(state: CoachState, ctx: CoachContext): ChatMessage[] {
	const turns = state.messages
		.filter((message) => message.content)
		.map((message) => ({ role: message.role, content: message.content }) as ChatMessage);

	return buildCoachMessages(ctx, turns, {
		instructions: state.instructions,
		compact: state.provider === 'browser'
	});
}

async function stream(label: string, ctx: CoachContext) {
	activeController?.abort();
	const controller = new AbortController();
	activeController = controller;

	const assistantId = nextId();
	update((state) => ({
		...state,
		status: 'streaming',
		error: null,
		messages: [
			...state.messages,
			{ id: assistantId, role: 'assistant', content: '', label, streaming: true }
		]
	}));

	const state = get(store);
	// Exclude the empty assistant placeholder we just added from the request.
	const messages = apiMessages(
		{ ...state, messages: state.messages.filter((message) => message.id !== assistantId) },
		ctx
	);

	const onToken = (chunk: string) => {
		if (controller.signal.aborted) {
			return;
		}

		update((current) => ({
			...current,
			messages: current.messages.map((message) =>
				message.id === assistantId ? { ...message, content: message.content + chunk } : message
			)
		}));
	};

	try {
		const result =
			state.provider === 'browser'
				? await streamBrowserCompletion({
						model: state.model ?? DEFAULT_BROWSER_MODEL,
						messages,
						signal: controller.signal,
						onToken,
						onProgress: (report) => reportBrowserProgress(state.model ?? DEFAULT_BROWSER_MODEL, report)
					})
				: await streamChatCompletion({
						baseUrl: state.baseUrl,
						model: state.model ?? '',
						token: state.token,
						messages,
						signal: controller.signal,
						onToken
					});
		markBrowserReady(state.provider, state.model);

		if (controller.signal.aborted) {
			return;
		}

		update((current) => ({
			...current,
			status: 'ready',
			lastModel: result.model,
			messages: current.messages.map((message) =>
				message.id === assistantId
					? { ...message, content: result.content.trim(), streaming: false }
					: message
			)
		}));
	} catch (error) {
		if (state.provider === 'browser') {
			update((current) => ({
				...current,
				browserLoad:
					current.browserLoad.status === 'loading'
						? { ...current.browserLoad, status: 'error', text: error instanceof Error ? error.message : 'Load failed' }
						: current.browserLoad
			}));
		}

		if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
			update((current) => ({
				...current,
				status: current.messages.some((m) => m.content) ? 'ready' : 'idle',
				messages: current.messages
					.map((message) =>
						message.id === assistantId ? { ...message, streaming: false } : message
					)
					.filter((message) => message.content || message.role === 'user')
			}));
			return;
		}

		update((current) => ({
			...current,
			status: 'error',
			error: error instanceof Error ? error.message : 'Coach request failed',
			messages: current.messages.filter((message) => message.id !== assistantId)
		}));
	} finally {
		if (activeController === controller) {
			activeController = null;
		}
	}
}

function reportBrowserProgress(modelId: string, report: BrowserLoadProgress) {
	update((current) => ({
		...current,
		browserLoad: {
			status: report.progress >= 1 ? 'ready' : 'loading',
			modelId,
			progress: report.progress,
			text: report.text
		}
	}));
}

function markBrowserReady(provider: CoachProvider, modelId: string | null) {
	if (provider !== 'browser') {
		return;
	}

	update((current) => ({
		...current,
		browserLoad: { status: 'ready', modelId, progress: 1, text: 'Model loaded' }
	}));
}

function archiveCurrentThread(state: CoachState): CoachNote[] {
	const replies = state.messages.filter((message) => message.role === 'assistant' && message.content);
	if (replies.length === 0) {
		return state.notes;
	}

	const archived: CoachNote[] = replies
		.map((reply) => ({
			ply: state.contextPly,
			label: reply.label ?? 'Coach',
			content: reply.content
		}))
		.reverse();

	return [...archived, ...state.notes].slice(0, 40);
}

export const coachStore = {
	subscribe,

	// --- preferences -------------------------------------------------------------------------
	setProvider(provider: CoachProvider) {
		updateAndPersist((state) => {
			if (provider === state.provider) {
				return state;
			}

			const leavingBrowser = state.provider === 'browser';
			const enteringBrowser = provider === 'browser';
			return {
				...state,
				provider,
				model: enteringBrowser ? DEFAULT_BROWSER_MODEL : leavingBrowser ? null : state.model,
				availableModels: [],
				modelListWarning: null,
				connection: null
			};
		});
	},

	/** Download (if needed) and load the selected in-browser model ahead of the first request. */
	async loadBrowserModel() {
		const state = get(store);
		if (state.provider !== 'browser') {
			return;
		}

		const modelId = state.model ?? DEFAULT_BROWSER_MODEL;
		update((current) => ({
			...current,
			browserLoad: { status: 'loading', modelId, progress: 0, text: 'Preparing…' }
		}));

		try {
			await loadBrowserModel(modelId, (report) => reportBrowserProgress(modelId, report));
			markBrowserReady('browser', modelId);
		} catch (error) {
			update((current) => ({
				...current,
				browserLoad: {
					status: 'error',
					modelId,
					progress: 0,
					text: error instanceof Error ? error.message : 'Failed to load model'
				}
			}));
		}
	},

	async unloadBrowserModel() {
		await unloadBrowserModel();
		update((current) => ({
			...current,
			browserLoad: { status: 'idle', modelId: null, progress: 0, text: '' }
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
	setInstructions(instructions: string) {
		updateAndPersist((state) => ({ ...state, instructions }));
	},
	resetInstructions() {
		updateAndPersist((state) => ({ ...state, instructions: DEFAULT_COACH_INSTRUCTIONS }));
	},
	setAutoReview(autoReview: boolean) {
		updateAndPersist((state) => ({ ...state, autoReview }));
	},
	setRevealBest(revealBest: boolean) {
		updateAndPersist((state) => ({ ...state, revealBest }));
	},

	async refreshModels() {
		const { provider, baseUrl, token } = get(store);
		update((state) => ({ ...state, isLoadingModels: true, error: null, modelListWarning: null }));

		try {
			const result = await fetchCoachModels(provider, baseUrl, token);
			updateAndPersist((state) => {
				const nextModel =
					state.model && result.models.includes(state.model)
						? state.model
						: (result.models[0] ?? state.model);

				return {
					...state,
					baseUrl: result.url,
					availableModels: result.models,
					model: nextModel,
					modelListWarning: result.warning,
					isLoadingModels: false
				};
			});
		} catch (error) {
			update((state) => ({
				...state,
				availableModels: [],
				modelListWarning: error instanceof Error ? error.message : 'Failed to fetch models',
				isLoadingModels: false
			}));
		}
	},

	async testConnection() {
		const { provider, baseUrl, token } = get(store);
		const result = await testCoachConnection(provider, baseUrl, token);
		update((state) => ({ ...state, connection: result }));
		return result;
	},

	// --- conversation ------------------------------------------------------------------------

	/**
	 * Point the coach at a new position. If the key differs from the current one the thread is
	 * archived and cleared; otherwise only the context facts are refreshed.
	 */
	setContext(ctx: CoachContext | null, key: string | null, ply: number) {
		update((state) => {
			if (key === state.contextKey) {
				return { ...state, context: ctx };
			}

			activeController?.abort();
			activeController = null;
			return {
				...state,
				context: ctx,
				contextKey: key,
				contextPly: ply,
				notes: archiveCurrentThread(state),
				messages: [],
				status: 'idle',
				error: null
			};
		});
	},

	/** Run one of the built-in coaching tasks against the current context. */
	async run(task: CoachTask, label?: string) {
		const state = get(store);
		const ctx = state.context;
		if (!ctx) {
			return;
		}

		const taskLabel =
			label ??
			(task === 'review'
				? `Review of ${ctx.review?.playedSan ?? ctx.lastMoveSan ?? 'your move'}`
				: task === 'hint'
					? 'Hint'
					: 'Position explained');

		// The task instruction is a real user turn for the model, but it is not shown in the UI.
		update((current) => ({
			...current,
			messages: [
				...current.messages,
				{
					id: nextId(),
					role: 'user',
					content: taskPrompt(task, ctx, {
						revealBest: current.revealBest,
						compact: current.provider === 'browser'
					}),
					hidden: true
				}
			]
		}));

		await stream(taskLabel, ctx);
	},

	/** Ask a free-form follow-up question about the current position. */
	async ask(question: string) {
		const text = question.trim();
		const state = get(store);
		const ctx = state.context;
		if (!text || !ctx) {
			return;
		}

		update((current) => ({
			...current,
			messages: [...current.messages, { id: nextId(), role: 'user', content: text }]
		}));

		await stream('Coach', ctx);
	},

	abort() {
		activeController?.abort();
		activeController = null;
	},

	/** Forget the whole conversation (new game). */
	resetConversation() {
		activeController?.abort();
		activeController = null;
		update((state) => ({
			...state,
			status: 'idle',
			error: null,
			messages: [],
			notes: [],
			context: null,
			contextKey: null,
			contextPly: 0
		}));
	},

	clear() {
		activeController?.abort();
		activeController = null;
		set(initialState());
	}
};

export { DEFAULT_COACH_INSTRUCTIONS };
