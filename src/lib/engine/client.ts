import { browser } from '$app/environment';
import { base } from '$app/paths';

export interface EngineAnalyzeRequest {
	fen: string;
	depth?: number;
	movetimeMs?: number;
	multiPv?: number;
	limitStrength?: boolean;
	elo?: number;
}

export interface EngineAnalyzeLine {
	multipv: number;
	depth: number;
	scoreCp: number | null;
	scoreMate: number | null;
	pv: string[];
}

export interface EngineAnalyzeResponse {
	/** FEN that was analysed. */
	fen: string;
	bestMove: string | null;
	depth: number;
	scoreCp: number | null;
	scoreMate: number | null;
	pv: string[];
	lines: EngineAnalyzeLine[];
	raw: string[];
}

export interface EngineHealthResponse {
	ok: boolean;
	message: string;
}

let worker: Worker | null = null;
let initialized = false;
let initPromise: Promise<void> | null = null;
let analyzeQueue: Promise<unknown> = Promise.resolve();
let needsNewGame = true;

function buildEngineScriptUrl() {
	const normalizedBase = base ? (base.startsWith('/') ? base : `/${base}`) : '';
	return `${normalizedBase}/engines/stockfish-18-lite-single.js`;
}

function getWorker() {
	if (!browser) {
		throw new Error('Stockfish WASM engine is only available in browser runtime');
	}

	if (!worker) {
		worker = new Worker(buildEngineScriptUrl());
	}

	return worker;
}

function parseInfoLine(line: string) {
	const depthMatch = line.match(/\bdepth\s+(\d+)/);
	const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
	const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
	const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
	const pvMatch = line.match(/\bpv\s+(.+)$/);

	return {
		depth: depthMatch ? Number(depthMatch[1]) : null,
		multipv: multipvMatch ? Number(multipvMatch[1]) : 1,
		scoreCp: cpMatch ? Number(cpMatch[1]) : null,
		scoreMate: mateMatch ? Number(mateMatch[1]) : null,
		pv: pvMatch ? pvMatch[1].trim().split(/\s+/) : null
	};
}

async function ensureInitialized() {
	if (initialized) {
		return;
	}

	if (initPromise) {
		await initPromise;
		return;
	}

	const sfWorker = getWorker();

	initPromise = new Promise<void>((resolve, reject) => {
		const timeout = setTimeout(() => {
			cleanup();
			reject(new Error('Stockfish initialization timed out'));
		}, 8000);

		const onMessage = (event: MessageEvent<string>) => {
			const line = String(event.data ?? '').trim();
			if (line === 'readyok') {
				cleanup();
				initialized = true;
				resolve();
			}
		};

		const cleanup = () => {
			clearTimeout(timeout);
			sfWorker.removeEventListener('message', onMessage);
		};

		sfWorker.addEventListener('message', onMessage);
		sfWorker.postMessage('uci');
		sfWorker.postMessage('isready');
	});

	try {
		await initPromise;
	} finally {
		initPromise = null;
	}
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
	const run = analyzeQueue.then(task, task);
	analyzeQueue = run.then(
		() => undefined,
		() => undefined
	);
	return run;
}

export async function analyzeWithStockfish(payload: EngineAnalyzeRequest) {
	await ensureInitialized();

	return enqueue(async () => {
		const sfWorker = getWorker();
		const depth = Math.min(Math.max(payload.depth ?? 12, 1), 24);
		const movetimeMs = Math.min(Math.max(payload.movetimeMs ?? 800, 50), 10000);
		const multiPv = Math.min(Math.max(payload.multiPv ?? 3, 1), 5);
		const limitStrength = payload.limitStrength ?? false;
		const elo = Math.min(Math.max(payload.elo ?? 1500, 1320), 3190);

		const raw: string[] = [];
		const linesByPv = new Map<number, EngineAnalyzeLine>();
		let bestMove: string | null = null;
		let bestDepth = 0;
		let scoreCp: number | null = null;
		let scoreMate: number | null = null;
		let pv: string[] = [];

		return await new Promise<EngineAnalyzeResponse>((resolve, reject) => {
			const timeout = setTimeout(() => {
				cleanup();
				reject(new Error('Stockfish analysis timed out'));
			}, 12000);

			const cleanup = () => {
				clearTimeout(timeout);
				sfWorker.removeEventListener('message', onMessage);
			};

			const onMessage = (event: MessageEvent<string>) => {
				const line = String(event.data ?? '').trim();
				if (!line) {
					return;
				}

				raw.push(line);

				if (line.startsWith('info ')) {
					const parsed = parseInfoLine(line);
					if (parsed.depth !== null) {
						const current = linesByPv.get(parsed.multipv);
						if (!current || parsed.depth >= current.depth) {
							linesByPv.set(parsed.multipv, {
								multipv: parsed.multipv,
								depth: parsed.depth,
								scoreCp: parsed.scoreCp,
								scoreMate: parsed.scoreMate,
								pv: parsed.pv ?? []
							});
						}

						if (parsed.multipv === 1 && parsed.depth >= bestDepth) {
							bestDepth = parsed.depth;
							scoreCp = parsed.scoreCp;
							scoreMate = parsed.scoreMate;
							if (parsed.pv) {
								pv = parsed.pv;
							}
						}
					}
				}

				if (line.startsWith('bestmove ')) {
					bestMove = line.split(/\s+/)[1] ?? null;
					const lines = [...linesByPv.values()]
						.sort((a, b) => a.multipv - b.multipv)
						.slice(0, multiPv);

					cleanup();
					resolve({
						fen: payload.fen,
						bestMove,
						depth: bestDepth || lines[0]?.depth || 0,
						scoreCp: scoreCp ?? lines[0]?.scoreCp ?? null,
						scoreMate: scoreMate ?? lines[0]?.scoreMate ?? null,
						pv: pv.length ? pv : lines[0]?.pv ?? [],
						lines,
						raw
					});
				}
			};

			sfWorker.addEventListener('message', onMessage);
			sfWorker.postMessage(`setoption name UCI_LimitStrength value ${limitStrength ? 'true' : 'false'}`);
			if (limitStrength) {
				sfWorker.postMessage(`setoption name UCI_Elo value ${elo}`);
			}
			sfWorker.postMessage(`setoption name MultiPV value ${multiPv}`);
			if (needsNewGame) {
				// Only clear the hash table when a new game starts; keeping it between moves of the
				// same game makes consecutive searches noticeably faster.
				sfWorker.postMessage('ucinewgame');
				needsNewGame = false;
			}
			sfWorker.postMessage(`position fen ${payload.fen}`);
			sfWorker.postMessage(`go depth ${depth} movetime ${movetimeMs}`);
		});
	});
}

/** Tell the engine the next search belongs to a fresh game (clears transposition tables). */
export function resetStockfishGame() {
	needsNewGame = true;
}

export async function checkStockfishHealth() {
	try {
		await ensureInitialized();
		return { ok: true, message: 'ready' } satisfies EngineHealthResponse;
	} catch (error) {
		return {
			ok: false,
			message: error instanceof Error ? error.message : 'Engine health check failed'
		} satisfies EngineHealthResponse;
	}
}
