export const ENGINE_LINE_COLORS = ['#06b6d4', '#f97316', '#a855f7', '#22c55e', '#ef4444'] as const;

export function engineLineColor(index: number) {
	return ENGINE_LINE_COLORS[index % ENGINE_LINE_COLORS.length];
}
