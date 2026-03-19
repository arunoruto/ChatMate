import forms from '@tailwindcss/forms';
import typography from '@tailwindcss/typography';

/** @type {import('tailwindcss').Config} */
export default {
	content: ['./src/**/*.{html,js,svelte,ts}'],
	theme: {
		extend: {
			fontFamily: {
				display: ['"Space Grotesk"', '"Segoe UI"', 'sans-serif'],
				body: ['"IBM Plex Sans"', '"Segoe UI"', 'sans-serif'],
				mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
			},
			colors: {
				board: {
					light: '#f5e7c5',
					dark: '#7a5f43',
					hl: '#f59e0b'
				}
			}
		},
	},
	plugins: [forms, typography]
};
