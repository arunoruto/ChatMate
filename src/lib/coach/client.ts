import type { EngineAnalyzeResponse } from '$lib/engine/client';

export type CoachProvider = 'ollama' | 'openai_compatible';

export interface CoachAnalyzeRequest {
	fen: string;
	history: string[];
	engine: EngineAnalyzeResponse;
	provider: CoachProvider;
	baseUrl: string;
	model?: string;
	token?: string;
	promptTemplate?: string;
}

export interface CoachAnalyzeResponse {
	model: string;
	analysis: string;
}

export interface CoachModelListResponse {
	url: string;
	models: string[];
	warning: string | null;
}

export interface CoachConnectionResult {
	ok: boolean;
	message: string;
}

function normalizeBaseUrl(input: string) {
	const raw = input.trim();
	const fallback = 'http://127.0.0.1:11434';
	const target = raw || fallback;

	try {
		const url = new URL(target);
		if (!['http:', 'https:'].includes(url.protocol)) {
			throw new Error('Only HTTP(S) URLs are supported');
		}

		url.search = '';
		url.hash = '';
		const normalized = `${url.origin}${url.pathname}`.replace(/\/$/, '');
		return normalized;
	} catch {
		throw new Error('Invalid API base URL');
	}
}

function buildPrompt(
	template: string | undefined,
	fen: string,
	history: string[],
	engine: EngineAnalyzeResponse
) {
	const topLines = (engine.lines ?? [])
		.slice(0, 3)
		.map((line) => `#${line.multipv} ${line.pv.join(' ')}`)
		.join('\n');

	const recentMoves = history.slice(-10).join(' ') || '(start)';
	const fallback =
		'Explain why the best move is strong, compare top lines, and give one practical training tip.';
	const source = (template?.trim() || fallback).slice(0, 6000);

	return source
		.replaceAll('{{fen}}', fen)
		.replaceAll('{{recentMoves}}', recentMoves)
		.replaceAll('{{engineDepth}}', String(engine.depth))
		.replaceAll('{{bestMove}}', engine.bestMove ?? 'n/a')
		.replaceAll('{{topLines}}', topLines || '(none)');
}

function authHeaders(token: string | undefined): Record<string, string> {
	if (!token?.trim()) {
		return {};
	}

	return {
		Authorization: `Bearer ${token.trim()}`
	};
}

export async function analyzeWithCoach(payload: CoachAnalyzeRequest) {
	const baseUrl = normalizeBaseUrl(payload.baseUrl);
	const model = payload.model?.trim();
	if (!model) {
		throw new Error('Please select or enter a model');
	}

	const prompt = buildPrompt(payload.promptTemplate, payload.fen, payload.history, payload.engine);
	const endpoint = `${baseUrl}/v1/chat/completions`;

	let response: Response;
	try {
		response = await fetch(endpoint, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				...authHeaders(payload.token)
			},
			body: JSON.stringify({
				model,
				messages: [
					{
						role: 'user',
						content: prompt
					}
				],
				temperature: 0.4
			})
		});
	} catch {
		throw new Error(`Cannot reach coach API at ${baseUrl}`);
	}

	if (!response.ok) {
		let detail = '';
		try {
			const data = (await response.json()) as { error?: { message?: string } };
			detail = data.error?.message || '';
		} catch {
			detail = await response.text().catch(() => '');
		}

		if (response.status === 401) {
			throw new Error('Unauthorized: check API token');
		}

		throw new Error(`Coach request failed (${response.status})${detail ? `: ${detail}` : ''}`);
	}

	const data = (await response.json()) as {
		model?: string;
		choices?: Array<{ message?: { content?: string } }>;
	};

	const analysis = data.choices?.[0]?.message?.content?.trim() || '';
	if (!analysis) {
		throw new Error('Coach returned no analysis text');
	}

	return {
		model: data.model ?? model,
		analysis
	} satisfies CoachAnalyzeResponse;
}

export async function fetchCoachModels(provider: CoachProvider, baseUrlRaw: string, token?: string) {
	const baseUrl = normalizeBaseUrl(baseUrlRaw);
	const endpoint = provider === 'ollama' ? `${baseUrl}/api/tags` : `${baseUrl}/v1/models`;

	let response: Response;
	try {
		response = await fetch(endpoint, {
			headers: {
				...authHeaders(token)
			}
		});
	} catch {
		throw new Error(`Cannot reach API at ${baseUrl}`);
	}

	if (!response.ok) {
		if (provider === 'openai_compatible') {
			return {
				url: baseUrl,
				models: [],
				warning: 'Model listing unavailable. Enter model name manually.'
			} satisfies CoachModelListResponse;
		}

		const detail = await response.text().catch(() => '');
		throw new Error(`Failed to fetch models (${response.status})${detail ? `: ${detail}` : ''}`);
	}

	if (provider === 'ollama') {
		const payload = (await response.json()) as { models?: Array<{ name?: string; model?: string }> };
		const models = (payload.models ?? [])
			.map((entry) => entry.name || entry.model || '')
			.map((name) => name.trim())
			.filter((name) => name.length > 0)
			.sort((a, b) => a.localeCompare(b));

		return { url: baseUrl, models, warning: null } satisfies CoachModelListResponse;
	}

	const payload = (await response.json()) as { data?: Array<{ id?: string }> };
	const models = (payload.data ?? [])
		.map((entry) => entry.id || '')
		.map((name) => name.trim())
		.filter((name) => name.length > 0)
		.sort((a, b) => a.localeCompare(b));

	return {
		url: baseUrl,
		models,
		warning: models.length ? null : 'No models were returned. Enter model name manually.'
	} satisfies CoachModelListResponse;
}

export async function testCoachConnection(provider: CoachProvider, baseUrlRaw: string, token?: string) {
	const baseUrl = normalizeBaseUrl(baseUrlRaw);

	try {
		if (provider === 'ollama') {
			const response = await fetch(`${baseUrl}/api/tags`);
			if (!response.ok) {
				return { ok: false, message: `Ollama /api/tags failed (${response.status})` };
			}

			return { ok: true, message: 'Connection successful' };
		}

		const response = await fetch(`${baseUrl}/v1/models`, {
			headers: {
				...authHeaders(token)
			}
		});
		if (response.ok) {
			return { ok: true, message: 'Connection successful' };
		}

		if (response.status === 401) {
			return { ok: false, message: 'Unauthorized: check API token' };
		}

		return { ok: false, message: `Model endpoint returned ${response.status}` };
	} catch {
		return { ok: false, message: `Cannot reach API at ${baseUrl}` };
	}
}
