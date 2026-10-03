import type { MoveQuality } from './eval';

/** Tailwind classes for a move-quality tile (border, background, text). */
export function qualityTone(quality: MoveQuality | undefined) {
	switch (quality) {
		case 'best':
			return 'border-emerald-300 bg-emerald-50 text-emerald-900';
		case 'excellent':
			return 'border-teal-300 bg-teal-50 text-teal-900';
		case 'good':
			return 'border-sky-300 bg-sky-50 text-sky-900';
		case 'inaccuracy':
			return 'border-amber-300 bg-amber-50 text-amber-900';
		case 'mistake':
			return 'border-orange-300 bg-orange-50 text-orange-900';
		case 'blunder':
			return 'border-rose-300 bg-rose-50 text-rose-900';
		default:
			return 'border-zinc-300 bg-zinc-50 text-zinc-700';
	}
}

/** Text colour for a compact quality glyph next to a move in the history list. */
export function qualityTextTone(quality: MoveQuality | undefined) {
	switch (quality) {
		case 'best':
			return 'text-emerald-700';
		case 'excellent':
			return 'text-teal-700';
		case 'good':
			return 'text-sky-700';
		case 'inaccuracy':
			return 'text-amber-700';
		case 'mistake':
			return 'text-orange-700';
		case 'blunder':
			return 'text-rose-700';
		default:
			return 'text-zinc-500';
	}
}
