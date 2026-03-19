import { writable } from 'svelte/store';

export interface SessionState {
	started: boolean;
}

const { subscribe, update, set } = writable<SessionState>({ started: false });

export const sessionStore = {
	subscribe,
	start() {
		set({ started: true });
	},
	stop() {
		set({ started: false });
	},
	toggle() {
		update((state) => ({ started: !state.started }));
	}
};
