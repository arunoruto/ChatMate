export const pieceGlyphs: Record<string, string> = {
	wK: '♔',
	wQ: '♕',
	wR: '♖',
	wB: '♗',
	wN: '♘',
	wP: '♙',
	bK: '♚',
	bQ: '♛',
	bR: '♜',
	bB: '♝',
	bN: '♞',
	bP: '♟'
};

export function getPieceGlyph(color: 'w' | 'b', type: string) {
	return pieceGlyphs[`${color}${type.toUpperCase()}`] ?? '';
}
