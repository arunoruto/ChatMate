/**
 * In-browser coach via WebLLM (https://github.com/mlc-ai/web-llm).
 *
 * This is the zero-setup fallback for people without an Ollama or API endpoint: a small
 * instruction-tuned model runs on the GPU through WebGPU, inside a Web Worker. Weights are
 * downloaded once from Hugging Face and cached by the browser. Quality is well below a 7B model
 * served by Ollama, but the hard chess facts are supplied in the prompt, so even 1B-class
 * models produce usable explanations.
 *
 * The library (about 6 MB) is imported lazily so users of the HTTP providers never download it.
 */

import type { ChatMessage } from './prompts';

export interface BrowserModel {
	/** Stable key stored in preferences (independent of the quantisation variant). */
	id: string;
	label: string;
	/** WebLLM model id for GPUs with the `shader-f16` feature (smaller download). */
	f16Id: string;
	/** WebLLM model id used when `shader-f16` is unavailable. */
	f32Id: string;
	/** Approximate download / VRAM in MB for each variant, from WebLLM's prebuilt config. */
	sizeMbF16: number;
	sizeMbF32: number;
	note: string;
}

/**
 * Curated subset of WebLLM's prebuilt list: small chat models that fit on modest GPUs. Each entry
 * has an f16 and an f32 build; which one is used depends on the GPU (see pickVariant).
 */
export const BROWSER_MODELS: BrowserModel[] = [
	{
		id: 'llama-3.2-1b',
		label: 'Llama 3.2 1B Instruct',
		f16Id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
		f32Id: 'Llama-3.2-1B-Instruct-q4f32_1-MLC',
		sizeMbF16: 879,
		sizeMbF32: 1129,
		note: 'Recommended default. Decent prose for its size.'
	},
	{
		id: 'smollm2-360m',
		label: 'SmolLM2 360M Instruct',
		f16Id: 'SmolLM2-360M-Instruct-q4f16_1-MLC',
		f32Id: 'SmolLM2-360M-Instruct-q4f32_1-MLC',
		sizeMbF16: 376,
		sizeMbF32: 580,
		note: 'Smallest option. Fast, but explanations are very basic.'
	},
	{
		id: 'qwen2.5-1.5b',
		label: 'Qwen 2.5 1.5B Instruct',
		f16Id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
		f32Id: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC',
		sizeMbF16: 1630,
		sizeMbF32: 1889,
		note: 'Better explanations than the 1B models; needs about 1.6 to 1.9 GB of GPU memory.'
	},
	{
		id: 'gemma-2-2b',
		label: 'Gemma 2 2B (1k context)',
		f16Id: 'gemma-2-2b-it-q4f16_1-MLC-1k',
		f32Id: 'gemma-2-2b-it-q4f32_1-MLC-1k',
		sizeMbF16: 1583,
		sizeMbF32: 1885,
		note: 'Strongest of the small models; needs about 1.6 to 1.9 GB of GPU memory.'
	}
];

export const DEFAULT_BROWSER_MODEL = BROWSER_MODELS[0].id;

export function findBrowserModel(key: string | null | undefined): BrowserModel | null {
	if (!key) {
		return null;
	}

	return (
		BROWSER_MODELS.find((model) => model.id === key || model.f16Id === key || model.f32Id === key) ?? null
	);
}

let f16Support: boolean | null = null;

/** Whether the GPU adapter supports the `shader-f16` WebGPU feature (cached after first call). */
export async function supportsShaderF16(): Promise<boolean> {
	if (f16Support !== null) {
		return f16Support;
	}

	try {
		type GpuNavigator = Navigator & {
			gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> };
		};
		const adapter = await (navigator as GpuNavigator).gpu?.requestAdapter();
		f16Support = Boolean(adapter?.features.has('shader-f16'));
	} catch {
		f16Support = false;
	}

	return f16Support;
}

/** Resolve a preference key (family id or raw WebLLM id) to the concrete WebLLM model id. */
export async function pickVariant(key: string): Promise<{ model: BrowserModel; mlcId: string; f16: boolean }> {
	const model = findBrowserModel(key) ?? BROWSER_MODELS[0];
	const f16 = await supportsShaderF16();
	return { model, mlcId: f16 ? model.f16Id : model.f32Id, f16 };
}

export interface BrowserLoadProgress {
	/** 0..1 */
	progress: number;
	text: string;
}

export type BrowserLoadListener = (report: BrowserLoadProgress) => void;

type WebLLM = typeof import('@mlc-ai/web-llm');
type Engine = import('@mlc-ai/web-llm').WebWorkerMLCEngine;

let libPromise: Promise<WebLLM> | null = null;
let engine: Engine | null = null;
let loadedModel: string | null = null;
let loadPromise: Promise<Engine> | null = null;
let worker: Worker | null = null;

export function isWebGpuAvailable(): boolean {
	return typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean(navigator.gpu);
}

function loadLibrary(): Promise<WebLLM> {
	if (!libPromise) {
		libPromise = import('@mlc-ai/web-llm');
	}
	return libPromise;
}

/** True when the model's weights are already in the browser cache (no download needed). */
export async function isBrowserModelCached(key: string): Promise<boolean> {
	try {
		const lib = await loadLibrary();
		const { mlcId } = await pickVariant(key);
		return await lib.hasModelInCache(mlcId);
	} catch {
		return false;
	}
}

/** Remove a model's weights from the browser cache. */
export async function deleteBrowserModel(key: string): Promise<void> {
	const lib = await loadLibrary();
	const { mlcId } = await pickVariant(key);
	if (loadedModel === mlcId) {
		await unloadBrowserModel();
	}
	await lib.deleteModelAllInfoInCache(mlcId);
}

export function loadedBrowserModel(): string | null {
	return loadedModel;
}

/**
 * Download (if needed) and load a model. Safe to call repeatedly: a model that is already loaded
 * resolves immediately, and concurrent calls share one load.
 */
export async function loadBrowserModel(key: string, onProgress?: BrowserLoadListener): Promise<Engine> {
	if (!isWebGpuAvailable()) {
		throw new Error(
			'WebGPU is not available in this browser. Use a recent Chrome or Edge (or Safari 26 / Firefox 141+), or point the coach at an Ollama / OpenAI-compatible endpoint instead.'
		);
	}

	const { mlcId: modelId } = await pickVariant(key);

	if (engine && loadedModel === modelId) {
		return engine;
	}

	if (loadPromise && loadedModel === modelId) {
		return loadPromise;
	}

	loadedModel = modelId;
	loadPromise = (async () => {
		const lib = await loadLibrary();
		const progressCallback = (report: { progress: number; text: string }) => {
			onProgress?.({ progress: report.progress, text: report.text });
		};

		if (engine) {
			// Switching models: reuse the worker, just reload with the new weights.
			engine.setInitProgressCallback(progressCallback);
			await engine.reload(modelId);
			return engine;
		}

		worker = new Worker(new URL('./webllm.worker.ts', import.meta.url), { type: 'module' });
		const created = await lib.CreateWebWorkerMLCEngine(worker, modelId, {
			initProgressCallback: progressCallback
		});
		engine = created;
		return created;
	})();

	try {
		return await loadPromise;
	} catch (error) {
		loadedModel = null;
		console.error('[ChatMate] WebLLM load failed', error);
		if (error instanceof Error) {
			throw error;
		}
		const detail = typeof error === 'string' ? error : (error as { message?: string })?.message;
		throw new Error(`Failed to load the in-browser model${detail ? `: ${detail}` : ''}`);
	} finally {
		loadPromise = null;
	}
}

export async function unloadBrowserModel(): Promise<void> {
	const current = engine;
	engine = null;
	loadedModel = null;
	if (current) {
		try {
			await current.unload();
		} catch {
			// ignore: the worker is being discarded anyway
		}
	}
	worker?.terminate();
	worker = null;
}

export interface BrowserStreamOptions {
	model: string;
	messages: ChatMessage[];
	temperature?: number;
	maxTokens?: number;
	signal?: AbortSignal;
	onToken?: (chunk: string) => void;
	onProgress?: BrowserLoadListener;
}

/** Stream a reply from the in-browser model. Mirrors `streamChatCompletion` in client.ts. */
export async function streamBrowserCompletion(options: BrowserStreamOptions) {
	const llm = await loadBrowserModel(options.model, options.onProgress);
	const reportedModel = loadedModel ?? options.model;
	if (options.signal?.aborted) {
		throw new DOMException('Aborted', 'AbortError');
	}

	const onAbort = () => llm.interruptGenerate();
	options.signal?.addEventListener('abort', onAbort, { once: true });

	let content = '';
	try {
		const chunks = await llm.chat.completions.create({
			messages: options.messages,
			temperature: options.temperature ?? 0.4,
			max_tokens: options.maxTokens ?? 220,
			// Small models loop easily; both penalties are supported by WebLLM.
			frequency_penalty: 0.6,
			presence_penalty: 0.3,
			stream: true
		});

		for await (const chunk of chunks) {
			const delta = chunk.choices[0]?.delta?.content ?? '';
			if (delta) {
				content += delta;
				options.onToken?.(delta);
			}
		}
	} finally {
		options.signal?.removeEventListener('abort', onAbort);
	}

	if (options.signal?.aborted) {
		throw new DOMException('Aborted', 'AbortError');
	}

	if (!content.trim()) {
		throw new Error('The in-browser model returned no text');
	}

	return { model: reportedModel, content };
}
