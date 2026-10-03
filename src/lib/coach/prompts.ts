/**
 * Prompt templates for the coach. The position context itself is produced by `context.ts`; this
 * module only decides what we ask the model to do with it.
 */

import { colorName, renderContext, type CoachContext } from './context';

export type CoachTask = 'review' | 'hint' | 'explain';

export interface ChatMessage {
	role: 'system' | 'user' | 'assistant';
	content: string;
}

export const SYSTEM_PROMPT = `You are ChatMate, a friendly and precise chess coach helping an improving club player.

You will be given a position description, Stockfish's evaluation and candidate lines, and sometimes the student's last move with the engine's verdict. Your job is to turn that engine data into an understandable explanation of the ideas, not to recompute the chess yourself.

Hard rules:
- Only mention moves that appear in the material you were given (the move list, the engine lines, the student's move, the opponent's reply). Never invent a move or a variation.
- Use standard algebraic notation exactly as given (e.g. Nf3, exd5, O-O). Never use coordinate notation like g1f3.
- Trust the engine's evaluation and verdict. If the engine says a move was a mistake, explain why using the lines provided; do not argue with it.
- Evaluations are given from White's point of view unless stated otherwise. Translate them into the student's perspective when you talk to them.
- Prefer concrete reasons (a tactic, a weak square, a hanging piece, a pawn break, king safety, piece activity) over vague praise.
- If something cannot be determined from the data you have, say so briefly instead of guessing.

Style:
- Talk directly to the student ("you"), warm but to the point.
- Short paragraphs or bullets. No preamble, no "Great question!".
- Use Markdown sparingly: bold for move names you want to stand out, bullets for lists.`;

/**
 * Much shorter system prompt for small in-browser models (0.4 to 2B parameters), which lose the
 * thread with the full rule list and long contexts.
 */
export const COMPACT_SYSTEM_PROMPT = `You are a friendly chess coach. You get facts from the Stockfish engine about a position and the student's last move. Explain the ideas in simple words, in at most 80 words. Only mention moves that appear in the facts, written exactly as given (like Nf3 or exd5). Never invent moves. Do not repeat yourself.`;

export const DEFAULT_COACH_INSTRUCTIONS = `I am roughly a 1200 rated player. Keep explanations under 150 words unless I ask for more. Focus on the single most important idea rather than listing everything.`;

/** The instruction for one of the built-in coaching tasks, sent as a user turn after the context. */
export function taskPrompt(
	task: CoachTask,
	ctx: CoachContext,
	options: { revealBest: boolean; compact?: boolean }
): string {
	const student = colorName(ctx.student);

	if (options.compact) {
		switch (task) {
			case 'review':
				return ctx.review
					? `Task: In two or three short sentences, tell the student whether ${ctx.review.playedSan} was a good move and why, using the verdict and the best move ${ctx.review.bestSan ?? ''} from the facts.`
					: 'Task: In two or three short sentences, explain the most important idea in this position.';
			case 'hint':
				return options.revealBest
					? `Task: In two or three short sentences, explain why ${ctx.engine?.lines[0]?.firstMoveSan ?? 'the best move'} is the best move here.`
					: 'Task: Without naming any move, tell the student in two short sentences what to pay attention to in this position.';
			case 'explain':
			default:
				return 'Task: In three short sentences, say who is better, why, and what the best move aims for.';
		}
	}

	switch (task) {
		case 'review': {
			if (!ctx.review) {
				return taskPrompt('explain', ctx, options);
			}

			const verdict = ctx.review.judgement.quality;
			const wasFine = verdict === 'best' || verdict === 'excellent' || verdict === 'good';
			return [
				`# Task`,
				`Review the student's last move (${ctx.review.playedSan}).`,
				wasFine
					? `The engine considers it ${verdict}. Confirm what the move achieves, name the key idea behind it in one or two sentences, and mention what the opponent's strongest reply (${ctx.review.opponentBestReplySan ?? 'see lines'}) is aiming for so the student knows what to expect next.`
					: `The engine considers it a ${verdict}. Explain (1) what the student was probably trying to do, (2) the concrete problem with the move using the engine line and the opponent's strongest reply, and (3) why ${ctx.review.bestSan ?? 'the engine move'} was better, using the provided line. Finish with one short takeaway the student can remember.`,
				`Do not suggest moves for the student now; it is ${colorName(ctx.position.turn)}'s turn.`
			].join('\n');
		}

		case 'hint': {
			const best = ctx.engine?.lines[0];
			return [
				`# Task`,
				`It is the student's (${student}) turn to move. Act as a coach standing next to them.`,
				options.revealBest
					? `Explain what the position needs and why ${best?.firstMoveSan ?? 'the engine move'} is the best move, using the engine's main line. Mention one tempting alternative from the candidate lines and why it is slightly worse.`
					: `Do NOT name the best move. Instead, describe the key features of the position (threats against the student, loose pieces, the most important plan for each side) and ask one guiding question that points the student toward the right idea. If there is an immediate tactical danger, warn about it clearly.`
			].join('\n');
		}

		case 'explain':
		default:
			return [
				`# Task`,
				`Explain this position to the student. Cover: who is better and why (using the evaluation and material), the main plan for each side, and the engine's top choice with the reasoning behind it based on its line. If several candidate moves are close in evaluation, say what distinguishes them.`
			].join('\n');
	}
}

export interface PromptOptions {
	instructions: string;
	/** Shorter prompts for small in-browser models. */
	compact?: boolean;
}

export function systemPrompt(instructions: string, compact = false): string {
	const trimmed = instructions.trim();
	if (compact) {
		return COMPACT_SYSTEM_PROMPT;
	}
	return trimmed ? `${SYSTEM_PROMPT}\n\nAbout the student (their own words):\n${trimmed}` : SYSTEM_PROMPT;
}

/** The position facts, sent as the opening user turn of every conversation. */
export function contextPrompt(ctx: CoachContext, compact = false): string {
	return renderContext(ctx, { compact });
}

/**
 * Assemble the full request. `turns` are the conversation so far (task prompts and questions from
 * the student, replies from the coach). The first student turn is merged into the context message
 * so the model never sees two consecutive user messages.
 */
export function buildCoachMessages(
	ctx: CoachContext,
	turns: ChatMessage[],
	options: PromptOptions
): ChatMessage[] {
	const compact = options.compact ?? false;
	const [first, ...rest] = turns;
	const opening =
		first && first.role === 'user'
			? `${contextPrompt(ctx, compact)}\n\n${first.content}`
			: contextPrompt(ctx, compact);
	const tail = first && first.role === 'user' ? rest : turns;

	return [
		{ role: 'system', content: systemPrompt(options.instructions, compact) },
		{ role: 'user', content: opening },
		...tail
	];
}

/** Quick-reply suggestions shown under the coach panel; the text doubles as the user message. */
export function suggestedQuestions(ctx: CoachContext | null): string[] {
	if (!ctx) {
		return [];
	}

	const suggestions: string[] = [];
	if (ctx.review?.bestSan && ctx.review.judgement.quality !== 'best') {
		suggestions.push(`Why is ${ctx.review.bestSan} better than ${ctx.review.playedSan}?`);
	}

	const second = ctx.engine?.lines[1];
	if (second) {
		suggestions.push(`What is wrong with ${second.firstMoveSan}?`);
	}

	suggestions.push('What is my plan for the next few moves?');
	suggestions.push('What is my opponent threatening?');
	return suggestions.slice(0, 4);
}
