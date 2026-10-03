/**
 * Thin client for OpenAI-compatible chat completion endpoints (Ollama, LM Studio, OpenRouter,
 * Groq, vLLM, ...). Everything runs in the browser; there is no server component.
 */

import type { ChatMessage } from './prompts';
import { BROWSER_MODELS, isWebGpuAvailable } from './webllm';

/** `browser` runs a small model locally through WebLLM; the other two call an HTTP endpoint. */
export type CoachProvider = 'ollama' | 'openai_compatible' | 'browser';

export const PROVIDER_LABEL: Record<CoachProvider, string> = {
	ollama: 'Ollama',
	openai_compatible: 'OpenAI-compatible',
	browser: 'In-browser (WebLLM)'
};

export interface CoachModelListResponse {
	url: string;
	models: string[];
	warning: string | null;
}

export interface CoachConnectionResult {
	ok: boolean;
	message: string;
}

export interface StreamChatOptions {
	baseUrl: string;
	model: string;
	token?: string;
	messages: ChatMessage[];
	temperature?: number;
	signal?: AbortSignal;
	/** Called with each new text chunk as it arrives. */
	onToken?: (chunk: string) => void;
}

export interface StreamChatResult {
	model: string;
	content: string;
}

export const DEFAULT_BASE_URL = 'http://127.0.0.1:11434';

export function normalizeBaseUrl(input: string) {
	const raw = input.trim();
	const target = raw || DEFAULT_BASE_URL;

	try {
		const url = new URL(target);
		if (!['http:', 'https:'].includes(url.protocol)) {
			throw new Error('Only HTTP(S) URLs are supported');
		}

		url.search = '';
		url.hash = '';
		return `${url.origin}${url.pathname}`.replace(/\/(v1\/?)?$/, '');
	} catch {
		throw new Error('Invalid API base URL');
	}
}

function authHeaders(token: string | undefined): Record<string, string> {
	if (!token?.trim()) {
		return {};
	}

	return { Authorization: `Bearer ${token.trim()}` };
}

async function readErrorDetail(response: Response) {
	try {
		const data = (await response.clone().json()) as { error?: { message?: string } | string };
		if (typeof data.error === 'string') {
			return data.error;
		}
		return data.error?.message ?? '';
	} catch {
		return (await response.text().catch(() => '')).slice(0, 300);
	}
}

/**
 * Stream a chat completion. Falls back to a non-streaming parse if the server answers with a
 * plain JSON body (some proxies ignore `stream: true`).
 */
export async function streamChatCompletion(options: StreamChatOptions): Promise<StreamChatResult> {
	const baseUrl = normalizeBaseUrl(options.baseUrl);
	const model = options.model.trim();
	if (!model) {
		throw new Error('Please select or enter a model in Settings');
	}

	let response: Response;
	try {
		response = await fetch(`${baseUrl}/v1/chat/completions`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				...authHeaders(options.token)
			},
			body: JSON.stringify({
				model,
				messages: options.messages,
				temperature: options.temperature ?? 0.3,
				stream: true
			}),
			signal: options.signal
		});
	} catch (error) {
		if (error instanceof DOMException && error.name === 'AbortError') {
			throw error;
		}
		throw new Error(
			`Cannot reach the coach API at ${baseUrl}. Is the server running and is CORS allowed for this origin?`
		);
	}

	if (!response.ok) {
		const detail = await readErrorDetail(response);
		if (response.status === 401) {
			throw new Error('Unauthorized: check the API token');
		}
		if (response.status === 404 && detail.toLowerCase().includes('model')) {
			throw new Error(`Model "${model}" was not found on the server`);
		}
		throw new Error(`Coach request failed (${response.status})${detail ? `: ${detail}` : ''}`);
	}

	const contentType = response.headers.get('content-type') ?? '';
	if (!contentType.includes('text/event-stream') || !response.body) {
		const data = (await response.json()) as {
			model?: string;
			choices?: Array<{ message?: { content?: string } }>;
		};
		const content = data.choices?.[0]?.message?.content?.trim() ?? '';
		if (!content) {
			throw new Error('Coach returned no text');
		}
		options.onToken?.(content);
		return { model: data.model ?? model, content };
	}

	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	let content = '';
	let reportedModel = model;

	const handleEvent = (payload: string) => {
		if (!payload || payload === '[DONE]') {
			return;
		}

		let json: {
			model?: string;
			choices?: Array<{ delta?: { content?: string | null }; message?: { content?: string } }>;
			error?: { message?: string } | string;
		};
		try {
			json = JSON.parse(payload);
		} catch {
			return;
		}

		if (json.error) {
			const message = typeof json.error === 'string' ? json.error : json.error.message;
			throw new Error(message || 'Coach stream returned an error');
		}

		if (json.model) {
			reportedModel = json.model;
		}

		const delta = json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.message?.content ?? '';
		if (delta) {
			content += delta;
			options.onToken?.(delta);
		}
	};

	while (true) {
		const { done, value } = await reader.read();
		if (done) {
			break;
		}

		buffer += decoder.decode(value, { stream: true });
		const events = buffer.split(/\r?\n\r?\n/);
		buffer = events.pop() ?? '';

		for (const event of events) {
			for (const line of event.split(/\r?\n/)) {
				if (line.startsWith('data:')) {
					handleEvent(line.slice(5).trim());
				}
			}
		}
	}

	if (buffer.trim()) {
		for (const line of buffer.split(/\r?\n/)) {
			if (line.startsWith('data:')) {
				handleEvent(line.slice(5).trim());
			}
		}
	}

	if (!content.trim()) {
		throw new Error('Coach returned no text');
	}

	return { model: reportedModel, content };
}

export async function fetchCoachModels(provider: CoachProvider, baseUrlRaw: string, token?: string) {
	if (provider === 'browser') {
		return {
			url: baseUrlRaw,
			models: BROWSER_MODELS.map((model) => model.id),
			warning: isWebGpuAvailable() ? null : 'WebGPU is not available in this browser.'
		} satisfies CoachModelListResponse;
	}

	const baseUrl = normalizeBaseUrl(baseUrlRaw);
	const endpoint = provider === 'ollama' ? `${baseUrl}/api/tags` : `${baseUrl}/v1/models`;

	let response: Response;
	try {
		response = await fetch(endpoint, { headers: { ...authHeaders(token) } });
	} catch {
		throw new Error(`Cannot reach API at ${baseUrl}`);
	}

	if (!response.ok) {
		if (provider === 'openai_compatible') {
			return {
				url: baseUrl,
				models: [],
				warning: 'Model listing unavailable. Enter the model name manually.'
			} satisfies CoachModelListResponse;
		}

		const detail = await response.text().catch(() => '');
		throw new Error(`Failed to fetch models (${response.status})${detail ? `: ${detail}` : ''}`);
	}

	if (provider === 'ollama') {
		const payload = (await response.json()) as { models?: Array<{ name?: string; model?: string }> };
		const models = (payload.models ?? [])
			.map((entry) => (entry.name || entry.model || '').trim())
			.filter((name) => name.length > 0)
			.sort((a, b) => a.localeCompare(b));

		return { url: baseUrl, models, warning: null } satisfies CoachModelListResponse;
	}

	const payload = (await response.json()) as { data?: Array<{ id?: string }> };
	const models = (payload.data ?? [])
		.map((entry) => (entry.id || '').trim())
		.filter((name) => name.length > 0)
		.sort((a, b) => a.localeCompare(b));

	return {
		url: baseUrl,
		models,
		warning: models.length ? null : 'No models were returned. Enter the model name manually.'
	} satisfies CoachModelListResponse;
}

export async function testCoachConnection(
	provider: CoachProvider,
	baseUrlRaw: string,
	token?: string
): Promise<CoachConnectionResult> {
	if (provider === 'browser') {
		return isWebGpuAvailable()
			? { ok: true, message: 'WebGPU is available' }
			: { ok: false, message: 'WebGPU is not available in this browser' };
	}

	const baseUrl = normalizeBaseUrl(baseUrlRaw);

	try {
		const endpoint = provider === 'ollama' ? `${baseUrl}/api/tags` : `${baseUrl}/v1/models`;
		const response = await fetch(endpoint, { headers: { ...authHeaders(token) } });
		if (response.ok) {
			return { ok: true, message: 'Connection successful' };
		}

		if (response.status === 401) {
			return { ok: false, message: 'Unauthorized: check API token' };
		}

		return { ok: false, message: `Endpoint returned ${response.status}` };
	} catch {
		return { ok: false, message: `Cannot reach API at ${baseUrl}` };
	}
}
