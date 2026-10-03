# ChatMate — notes for AI coding agents

ChatMate is a static SvelteKit app: a chess board, Stockfish running in a Web Worker, and an LLM
"coach" that explains the reasoning behind moves. The whole thing runs in the browser; there is
no server component and there must not be one (it is deployed to GitHub Pages).

## Stack (do not swap without a reason)

- SvelteKit 2 + Svelte 5 **runes** (`$state`, `$derived`, `$effect`, `$props`). Components read
  shared state through classic Svelte stores (`writable`) via `$derived($store)`.
- TypeScript strict mode. `pnpm run check` must stay at 0 errors.
- Tailwind CSS 3 with `@tailwindcss/forms` and `@tailwindcss/typography`. Use utility classes;
  avoid `<style>` blocks.
- `chess.js` for rules, SAN, legal moves and attack queries.
- Stockfish 18 lite (single-threaded WASM) copied from the npm package into `static/engines`.
- `marked` + `dompurify` to render the coach's Markdown safely.
- `vitest` for unit tests (`pnpm run test`).
- Nix / `devenv` for the toolchain; `pnpm` for packages. Never suggest npm or yarn.

## Architecture

```
src/lib/engine/client.ts   UCI over a Web Worker; analyzeWithStockfish() returns parsed lines
src/lib/engine/eval.ts     score normalisation (White POV), formatting, win probability, judgeMove()
src/lib/coach/context.ts   FEN + engine output  ->  human-readable facts (SAN, material, threats)
src/lib/coach/prompts.ts   system prompt and task prompts (review / hint / explain)
src/lib/coach/client.ts    OpenAI-compatible /v1/chat/completions with SSE streaming
src/lib/stores/engine.ts   engine prefs + displayed analysis; analyze() / peek() / chooseOpponentMove()
src/lib/stores/coach.ts    coach prefs + the conversation thread for the current position
src/lib/stores/session.ts  mode, colours, per-ply move reviews
src/lib/stores/game.ts     chess.js wrapper (selection, moves, undo)
src/lib/stores/trainer.ts  THE GAME LOOP: student move -> analysis -> review -> coach -> computer reply
src/lib/components/        UI only; components call trainer/stores, never the engine or LLM directly
```

Rules that keep the app honest:

1. **Analysis is always full strength.** The "weaken opponent" setting only affects the move the
   computer plays (`engineStore.chooseOpponentMove`). Grading and coaching must never use a
   strength-limited search.
2. **The LLM never sees raw UCI.** Everything in the prompt goes through `context.ts` so moves
   are SAN with move numbers and evaluations are in pawns. If you add a fact to the prompt, add
   it there and cover it with a test in `context.test.ts`.
3. **Move quality is computed, not guessed.** `judgeMove()` compares the evaluation before and
   after the move (lichess win-probability thresholds). A move outside the engine's candidate
   list is graded from the analysis of the resulting position, never labelled "best" by default.
4. **Flow lives in `trainer.ts`.** Do not add `$effect`s that react to board state to drive
   engine or coach calls; call the trainer instead. It uses a generation counter to drop stale
   async work after undo/stop/reset.
5. **Engine work never blocks the UI.** All Stockfish calls go through the worker in
   `engine/client.ts`; requests are queued and cached per FEN + settings.
6. **Secrets stay client-side by design.** API tokens live in `localStorage` and are sent only to
   the user-configured base URL. Warn users; do not add a proxy.

## Working conventions

- Prefer small pure functions in `.ts` modules with tests over logic inside components.
- When adding a dependency, document what it is for in `README.md` (the owner asked for this).
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `chore:`); releases are cut by
  semantic-release from `main`.
- Run `pnpm run check && pnpm run test && pnpm run build` before calling a change done.
