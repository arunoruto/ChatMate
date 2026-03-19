import { writable } from 'svelte/store';
import { browser } from '$app/environment';
import {
	analyzeWithStockfish,
	checkStockfishHealth,
	type EngineAnalyzeResponse
} from '$lib/engine/client';

type EngineStatus = 'idle' | 'analyzing' | 'ready' | 'error';

export interface EngineState {
	status: EngineStatus;
	analysis: EngineAnalyzeResponse | null;
	error: string | null;
	fen: string | null;
	depth: number;
	movetimeMs: number;
	multiPv: number;
	limitStrength: boolean;
	elo: number;
	health: {
		ok: boolean;
		message: string;
		lastCheckedAt: number | null;
	};
}

const DEFAULT_DEPTH = 12;
const DEFAULT_MOVETIME = 800;
const DEFAULT_MULTI_PV = 3;
const DEFAULT_ELO = 1500;
const ENGINE_PREFS_KEY = 'chatmate.engine.prefs.v1';

type EnginePrefs = {
	depth: number;
	movetimeMs: number;
	multiPv: number;
	limitStrength: boolean;
	elo: number;
};

const defaultPrefs: EnginePrefs = {
	depth: DEFAULT_DEPTH,
	movetimeMs: DEFAULT_MOVETIME,
	multiPv: DEFAULT_MULTI_PV,
	limitStrength: false,
	elo: DEFAULT_ELO
};

function readPersistedPrefs(): EnginePrefs {
	if (!browser) {
		return defaultPrefs;
	}

	try {
		const raw = localStorage.getItem(ENGINE_PREFS_KEY);
		if (!raw) {
			return defaultPrefs;
		}

		const parsed = JSON.parse(raw) as Partial<EnginePrefs>;
		return {
			depth: Math.min(Math.max(parsed.depth ?? defaultPrefs.depth, 1), 24),
			movetimeMs: Math.min(Math.max(parsed.movetimeMs ?? defaultPrefs.movetimeMs, 50), 10000),
			multiPv: Math.min(Math.max(parsed.multiPv ?? defaultPrefs.multiPv, 1), 5),
			limitStrength: Boolean(parsed.limitStrength ?? defaultPrefs.limitStrength),
			elo: Math.min(Math.max(parsed.elo ?? defaultPrefs.elo, 1320), 3190)
		};
	} catch {
		return defaultPrefs;
	}
}

function persistPrefs(state: EngineState) {
	if (!browser) {
		return;
	}

	const payload: EnginePrefs = {
		depth: state.depth,
		movetimeMs: state.movetimeMs,
		multiPv: state.multiPv,
		limitStrength: state.limitStrength,
		elo: state.elo
	};

	localStorage.setItem(ENGINE_PREFS_KEY, JSON.stringify(payload));
}

const persistedPrefs = readPersistedPrefs();

const initialState: EngineState = {
	status: 'idle',
	analysis: null,
	error: null,
	fen: null,
	depth: persistedPrefs.depth,
	movetimeMs: persistedPrefs.movetimeMs,
	multiPv: persistedPrefs.multiPv,
	limitStrength: persistedPrefs.limitStrength,
	elo: persistedPrefs.elo,
	health: {
		ok: false,
		message: 'unchecked',
		lastCheckedAt: null
	}
};

const { subscribe, update, set } = writable<EngineState>(initialState);

function updateAndPersist(mutator: (state: EngineState) => EngineState) {
	update((state) => {
		const next = mutator(state);
		persistPrefs(next);
		return next;
	});
}

let requestCounter = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
const analysisCache = new Map<string, EngineAnalyzeResponse>();

function cacheKey(fen: string, depth: number, movetimeMs: number, multiPv: number) {
	return `${fen}__d${depth}__t${movetimeMs}__m${multiPv}`;
}

async function runAnalysis(fen: string, requestId: number) {
	update((state) => ({ ...state, status: 'analyzing', error: null, fen }));

	try {
		let config = initialState;
		update((state) => {
			config = state;
			return state;
		});

		const key = `${cacheKey(fen, config.depth, config.movetimeMs, config.multiPv)}__ls${config.limitStrength ? 1 : 0}__elo${config.elo}`;
		const cached = analysisCache.get(key);
		if (cached) {
			if (requestId !== requestCounter) {
				return;
			}

			update((state) => ({ ...state, status: 'ready', analysis: cached, error: null, fen }));
			return;
		}

		const analysis = await analyzeWithStockfish({
			fen,
			depth: config.depth,
			movetimeMs: config.movetimeMs,
			multiPv: config.multiPv,
			limitStrength: config.limitStrength,
			elo: config.elo
		});

		analysisCache.set(key, analysis);
		if (analysisCache.size > 200) {
			const firstKey = analysisCache.keys().next().value;
			if (firstKey) {
				analysisCache.delete(firstKey);
			}
		}

		if (requestId !== requestCounter) {
			return;
		}

		update((state) => ({ ...state, status: 'ready', analysis, error: null, fen }));
	} catch (error) {
		if (requestId !== requestCounter) {
			return;
		}

		update((state) => ({
			...state,
			status: 'error',
			error: error instanceof Error ? error.message : 'Engine analysis failed',
			analysis: null,
			fen
		}));
	}
}

export const engineStore = {
	subscribe,
	async checkHealth() {
		const result = await checkStockfishHealth();
		update((state) => ({
			...state,
			health: {
				ok: result.ok,
				message: result.message,
				lastCheckedAt: Date.now()
			}
		}));
	},
	setDepth(depth: number) {
		updateAndPersist((state) => ({ ...state, depth: Math.min(Math.max(depth, 1), 24) }));
	},
	setMoveTime(movetimeMs: number) {
		updateAndPersist((state) => ({ ...state, movetimeMs: Math.min(Math.max(movetimeMs, 50), 10000) }));
	},
	setMultiPv(multiPv: number) {
		updateAndPersist((state) => ({ ...state, multiPv: Math.min(Math.max(multiPv, 1), 5) }));
	},
	setLimitStrength(limitStrength: boolean) {
		updateAndPersist((state) => ({ ...state, limitStrength }));
	},
	setElo(elo: number) {
		updateAndPersist((state) => ({ ...state, elo: Math.min(Math.max(elo, 1320), 3190) }));
	},
	analyzeNow(fen: string) {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}

		const requestId = ++requestCounter;
		void runAnalysis(fen, requestId);
	},
	clear() {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
			debounceTimer = null;
		}

		requestCounter += 1;
		analysisCache.clear();
		set({
			...initialState,
			depth: readPersistedPrefs().depth,
			movetimeMs: readPersistedPrefs().movetimeMs,
			multiPv: readPersistedPrefs().multiPv,
			limitStrength: readPersistedPrefs().limitStrength,
			elo: readPersistedPrefs().elo
		});
	},
	analyzePosition(fen: string, debounceMs = 250) {
		if (debounceTimer) {
			clearTimeout(debounceTimer);
		}

		const requestId = ++requestCounter;
		debounceTimer = setTimeout(() => {
			void runAnalysis(fen, requestId);
		}, debounceMs);
	}
};
