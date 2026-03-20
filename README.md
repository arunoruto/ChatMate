# ChatMate

ChatMate is a SvelteKit chess training app with Stockfish analysis and an Ollama-powered coach.

## Architecture (release-oriented)

- **Engine:** Stockfish WASM assets are bundled into `static/engines` and run client-side.
- **Coach:** Browser calls provider APIs directly (Ollama or OpenAI-compatible endpoint).
- **No required server API** for normal analysis/coaching flow on static hosting.

## Development

```sh
pnpm install
pnpm run dev
```

## Production build

```sh
pnpm run build
pnpm run preview
```

For GitHub Pages project sites (repo subpath), set base path before build:

```sh
BASE_PATH=/your-repo-name pnpm run build
```

## Bundled Stockfish assets

To support browser-bundled Stockfish for release builds, the project copies Stockfish WASM artifacts into `static/engines`.

- Manual copy: `pnpm run bundle:stockfish`
- Automatic copy: runs via `prebuild` before `pnpm run build`

Bundled files:

- `static/engines/stockfish-18-lite-single.js`
- `static/engines/stockfish-18-lite-single.wasm`
- `static/engines/Copying.txt` (GPL notice from stockfish package)

This keeps engine artifacts inside the app bundle so release deployments do not depend on a system-wide Stockfish binary for browser usage.

## Coach provider settings

In the app settings modal, configure:

- Provider (`Ollama` or `OpenAI-compatible`)
- API base URL (**without** `/v1` suffix)
- Model
- Optional token (stored in browser localStorage)

Model discovery:

- Ollama: `GET {baseUrl}/api/tags`
- OpenAI-compatible: `GET {baseUrl}/v1/models` (fallback to manual model input when unavailable)

## Deployment note

This app is configured with `@sveltejs/adapter-static` for static hosting (including GitHub Pages).

## Ollama tunnel session (devenv)

Two devenv processes are configured for hosted-session usage:

- `ollama-public`: runs `ollama serve` with network/CORS settings for GitHub Pages and local dev.
- `ollama-tunnel`: runs a Cloudflare quick tunnel to `http://127.0.0.1:$OLLAMA_PORT`.

The devenv shell uses `OLLAMA_PORT=11435` by default to avoid clashing with a system Ollama instance on `11434`.

Start them with:

```sh
devenv up ollama-public ollama-tunnel
```

Then copy the printed `https://...trycloudflare.com` URL and set it as the Coach API base URL in ChatMate settings.

Notes:

- Keep the base URL without `/v1`.
- If model listing fails, you can enter model name manually.
- Stop the session when done (Ctrl+C in the process terminal).

## CI, release, and deployment

The repository includes GitHub Actions workflows:

- `CI` (`.github/workflows/ci.yml`): runs `pnpm run check` and `pnpm run build` on pushes and pull requests.
- `Release` (`.github/workflows/release.yml`): manual trigger only (`workflow_dispatch`) and only runs on `main`; creates version tags + GitHub releases using semantic-release defaults (Conventional Commits).
- `Deploy Pages` (`.github/workflows/deploy-pages.yml`): runs automatically after a successful `Release` workflow on `main` and deploys the static `build/` output to GitHub Pages.

Semantic-release is configured in `.releaserc.json` with default plugins:

- `@semantic-release/commit-analyzer`
- `@semantic-release/release-notes-generator`
- `@semantic-release/github`

Commit message convention impacts release bumps:

- `fix:` -> patch
- `feat:` -> minor
- `BREAKING CHANGE:` -> major
