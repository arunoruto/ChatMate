import { writable, get } from 'svelte/store';
import { browser } from '$app/environment';
import {
	analyzeWithStockfish,
	checkStockfishHealth,
	resetStockfishGame,
	type EngineAnalyzeRequest,
	type EngineAnalyzeResponse
} from '$lib/engine/client';

type EngineStatus = 'idle' | 'analyzing' | 'ready' | 'error';

export interface EngineState {
	status: EngineStatus;
	/** Full-strength analysis of `fen` (what the panels, arrows and coach use). */
	analysis: EngineAnalyzeResponse | null;
	error: string | null;
	fen: string | null;
	depth: number;
	movetimeMs: number;
	multiPv: number;
	/** Opponent strength limiting. Never applied to analysis, only to the computer's own moves. */
	limitStrength: boolean;
	elo: number;
	health: {
		ok: boolean;
		message: string;
		lastCheckedAt: number | null;
	};
}

const DEFAULT_DEPTH = 14;
const DEFAULT_MOVETIME = 1200;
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

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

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
			depth: clamp(parsed.depth ?? defaultPrefs.depth, 1, 24),
			movetimeMs: clamp(parsed.movetimeMs ?? defaultPrefs.movetimeMs, 50, 10000),
			multiPv: clamp(parsed.multiPv ?? defaultPrefs.multiPv, 1, 5),
			limitStrength: Boolean(parsed.limitStrength ?? defaultPrefs.limitStrength),
			elo: clamp(parsed.elo ?? defaultPrefs.elo, 1320, 3190)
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

function initialState(): EngineState {
	const prefs = readPersistedPrefs();
	return {
		status: 'idle',
		analysis: null,
		error: null,
		fen: null,
		...prefs,
		health: { ok: false, message: 'unchecked', lastCheckedAt: null }
	};
}

const store = writable<EngineState>(initialState());
const { subscribe, update, set } = store;

function updateAndPersist(mutator: (state: EngineState) => EngineState) {
	update((state) => {
		const next = mutator(state);
		persistPrefs(next);
		return next;
	});
}

let requestCounter = 0;
const analysisCache = new Map<string, EngineAnalyzeResponse>();
const inFlight = new Map<string, Promise<EngineAnalyzeResponse>>();

function cacheKey(request: Required<Omit<EngineAnalyzeRequest, 'limitStrength' | 'elo'>>) {
	return `${request.fen}__d${request.depth}__t${request.movetimeMs}__m${request.multiPv}`;
}

function rememberResult(key: string, analysis: EngineAnalyzeResponse) {
	analysisCache.set(key, analysis);
	if (analysisCache.size > 300) {
		const firstKey = analysisCache.keys().next().value;
		if (firstKey) {
			analysisCache.delete(firstKey);
		}
	}
}

/** Full-strength search, cached and de-duplicated. Does not touch the displayed state. */
function searchFullStrength(fen: string): Promise<EngineAnalyzeResponse> {
	const config = get(store);
	const request = {
		fen,
		depth: config.depth,
		movetimeMs: config.movetimeMs,
		multiPv: config.multiPv
	};
	const key = cacheKey(request);

	const cached = analysisCache.get(key);
	if (cached) {
		return Promise.resolve(cached);
	}

	const pending = inFlight.get(key);
	if (pending) {
		return pending;
	}

	const promise = analyzeWithStockfish({ ...request, limitStrength: false })
		.then((analysis) => {
			rememberResult(key, analysis);
			return analysis;
		})
		.finally(() => {
			inFlight.delete(key);
		});
	inFlight.set(key, promise);
	return promise;
}

export const engineStore = {
	subscribe,
	async checkHealth() {
		const result = await checkStockfishHealth();
		update((state) => ({
			...state,
			health: { ok: result.ok, message: result.message, lastCheckedAt: Date.now() }
		}));
		return result.ok;
	},
	setDepth(depth: number) {
		updateAndPersist((state) => ({ ...state, depth: clamp(depth, 1, 24) }));
	},
	setMoveTime(movetimeMs: number) {
		updateAndPersist((state) => ({ ...state, movetimeMs: clamp(movetimeMs, 50, 10000) }));
	},
	setMultiPv(multiPv: number) {
		updateAndPersist((state) => ({ ...state, multiPv: clamp(multiPv, 1, 5) }));
	},
	setLimitStrength(limitStrength: boolean) {
		updateAndPersist((state) => ({ ...state, limitStrength }));
	},
	setElo(elo: number) {
		updateAndPersist((state) => ({ ...state, elo: clamp(elo, 1320, 3190) }));
	},

	/**
	 * Analyse `fen` at full strength and show the result in the UI (unless a newer request has
	 * superseded it). Resolves with the analysis either way so callers can await it.
	 */
	async analyze(fen: string): Promise<EngineAnalyzeResponse | null> {
		const requestId = ++requestCounter;
		update((state) => ({ ...state, status: 'analyzing', error: null, fen }));

		try {
			const analysis = await searchFullStrength(fen);
			if (requestId === requestCounter) {
				update((state) => ({ ...state, status: 'ready', analysis, error: null, fen }));
			}
			return analysis;
		} catch (error) {
			if (requestId === requestCounter) {
				update((state) => ({
					...state,
					status: 'error',
					error: error instanceof Error ? error.message : 'Engine analysis failed',
					analysis: null,
					fen
				}));
			}
			return null;
		}
	},

	/** Full-strength analysis without changing what is displayed (used for move previews). */
	peek(fen: string): Promise<EngineAnalyzeResponse> {
		return searchFullStrength(fen);
	},

	/**
	 * Pick a move for the computer opponent. Uses the strength limit when enabled, otherwise just
	 * reuses the full-strength search (cached when the position was already analysed).
	 */
	async chooseOpponentMove(fen: string): Promise<string | null> {
		const config = get(store);
		if (!config.limitStrength) {
			const analysis = await searchFullStrength(fen);
			return analysis.bestMove;
		}

		const analysis = await analyzeWithStockfish({
			fen,
			depth: Math.min(config.depth, 12),
			movetimeMs: Math.min(config.movetimeMs, 1500),
			multiPv: 1,
			limitStrength: true,
			elo: config.elo
		});
		return analysis.bestMove;
	},

	/** Forget the displayed analysis (e.g. when a new game starts). */
	newGame() {
		requestCounter += 1;
		resetStockfishGame();
		update((state) => ({ ...state, status: 'idle', analysis: null, error: null, fen: null }));
	},

	clear() {
		requestCounter += 1;
		analysisCache.clear();
		inFlight.clear();
		resetStockfishGame();
		set(initialState());
	}
};
