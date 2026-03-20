import { marked } from 'marked';
import DOMPurify from 'dompurify';

marked.setOptions({
	gfm: true,
	breaks: true
});

export function renderMarkdown(markdown: string) {
	const raw = marked.parse(markdown || '');
	const html = typeof raw === 'string' ? raw : '';
	return DOMPurify.sanitize(html);
}
