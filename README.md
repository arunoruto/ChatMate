<!-- Improved compatibility of back to top link: See: https://github.com/othneildrew/Best-README-Template/pull/73 -->
<a id="readme-top"></a>



<!-- PROJECT SHIELDS -->
[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![MIT License][license-shield]][license-url]
[![CI][ci-shield]][ci-url]



<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/arunoruto/ChatMate">
    <img src="src/lib/assets/favicon.svg" alt="Logo" width="80" height="80">
  </a>

<h3 align="center">ChatMate</h3>

  <p align="center">
    A chess trainer where Stockfish finds the move and an LLM coach explains the <em>why</em>.
    <br />
    <a href="https://arunoruto.github.io/ChatMate/"><strong>Open the app »</strong></a>
    <br />
    <br />
    <a href="#usage">Usage</a>
    &middot;
    <a href="https://github.com/arunoruto/ChatMate/issues/new?labels=bug">Report Bug</a>
    &middot;
    <a href="https://github.com/arunoruto/ChatMate/issues/new?labels=enhancement">Request Feature</a>
  </p>
</div>



<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#how-the-coach-works">How the coach works</a></li>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
        <li><a href="#choosing-a-coach-model">Choosing a coach model</a></li>
      </ul>
    </li>
    <li><a href="#usage">Usage</a></li>
    <li><a href="#project-structure">Project Structure</a></li>
    <li><a href="#deployment">Deployment</a></li>
    <li><a href="#roadmap">Roadmap</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>



<!-- ABOUT THE PROJECT -->
## About The Project

Chess engines tell you the best move. They do not tell you why, and for an improving player the
why is the whole point.

ChatMate is a browser-only chess trainer. You play against Stockfish (optionally weakened to a
target Elo), every move you make is graded against the engine, and an LLM coach explains what
your move did, what was better and the idea behind it, in plain language. You can ask follow-up
questions about any position.

Everything runs in your browser. Stockfish runs as WebAssembly in a Web Worker. The coach is
whichever model you point it at: a local [Ollama](https://ollama.com), any OpenAI-compatible
endpoint, or, with no server at all, a small model running on your GPU through
[WebLLM](https://github.com/mlc-ai/web-llm). There is no backend and nothing leaves your machine
except the requests to the model server you configured.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### How the coach works

Language models are poor at reading FEN strings and coordinate moves such as `g1f3`, which is
why pasting a position into a chatbot produces confident nonsense. ChatMate does the chess work
first and hands the model only facts it can reason about:

1. **Stockfish analyses at full strength** (several candidate lines) before and after your move.
2. The position and the engine output are turned into prose (`src/lib/coach/context.ts`): moves
   in SAN with move numbers, piece placement in words, material, castling rights, game phase,
   hanging pieces computed with chess.js attack queries, the evaluation in pawns from both
   White's and your point of view, and the candidate lines translated to SAN.
3. **Your move is graded** by comparing the evaluation before and after it, with the
   win-probability thresholds lichess uses (`src/lib/engine/eval.ts`): best, excellent, good,
   inaccuracy, mistake or blunder, plus the centipawn loss.
4. The model is told to **explain, not recompute**: it may only mention moves present in the
   data, must use SAN, and must trust the engine's verdict. Your own notes about yourself
   (rating, what you are working on) go into the system prompt.
5. Replies **stream** in and the conversation for the current position is kept, so "why not
   Nf3?" is answered with the same facts plus the coach's earlier reply.

Three built-in tasks: **review** (after your move, automatic by default), **hint** (on your turn;
by default it describes threats and plans without naming the move) and **explain position**.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Built With

* [![SvelteKit][SvelteKit-badge]][SvelteKit-url] with Svelte 5 runes, built as a static site
* [![Tailwind][Tailwind-badge]][Tailwind-url] plus `@tailwindcss/forms` and `@tailwindcss/typography`
* [![TypeScript][TypeScript-badge]][TypeScript-url] in strict mode
* [![Vitest][Vitest-badge]][Vitest-url] for unit tests
* [chess.js](https://github.com/jhlywa/chess.js): rules, legal moves, SAN, attack queries
* [Stockfish 18 lite](https://www.npmjs.com/package/stockfish) compiled to WebAssembly
* [WebLLM](https://github.com/mlc-ai/web-llm): optional in-browser coach on WebGPU
* [marked](https://marked.js.org) + [DOMPurify](https://github.com/cure53/DOMPurify): safe Markdown rendering of coach output
* [Nix](https://nixos.org) / [devenv](https://devenv.sh) and [pnpm](https://pnpm.io) for the toolchain

No LLM SDK is used for the HTTP providers: `src/lib/coach/client.ts` is a small `fetch` wrapper
speaking the OpenAI chat-completions protocol with Server-Sent Events.

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- GETTING STARTED -->
## Getting Started

### Prerequisites

* Node 24 and pnpm 11, or simply the Nix dev shell:
  ```sh
  devenv shell
  ```
* For the coach, one of:
  * [Ollama](https://ollama.com) with a chat model pulled (`ollama pull llama3.1:8b`),
  * any OpenAI-compatible endpoint (LM Studio, OpenRouter, Groq, vLLM, …),
  * or nothing: a WebGPU-capable browser (recent Chrome or Edge) for the in-browser model.

### Installation

1. Clone the repo
   ```sh
   git clone https://github.com/arunoruto/ChatMate.git
   cd ChatMate
   ```
2. Install packages
   ```sh
   pnpm install
   ```
3. Start the dev server
   ```sh
   pnpm run dev
   ```
4. Open http://localhost:5173, press **Settings**, pick a coach provider (see below), then **Play**.

Other scripts:

```sh
pnpm run check      # svelte-check, TypeScript strict
pnpm run test       # vitest unit tests
pnpm run build      # static production build in build/
pnpm run preview
```

### Choosing a coach model

| Provider | Setup | Quality |
| --- | --- | --- |
| **Ollama** (default) | Run `ollama serve` with the app's origin allowed, e.g. `OLLAMA_ORIGINS="http://localhost:5173" ollama serve`. Base URL `http://127.0.0.1:11434`. | Good with 7B+ models (Llama 3.1, Qwen 2.5, Mistral) |
| **OpenAI-compatible** | Base URL without `/v1`, optional bearer token. The token is kept in this browser's `localStorage` and sent only to that URL. | Depends on the model; hosted models write the best prose |
| **In-browser (WebLLM)** | Pick a model in Settings; the weights (0.4 to 1.9 GB depending on model and GPU) download once and are cached by the browser. Needs WebGPU; on GPUs without 16-bit shader support the app automatically uses the 32-bit build. | Basic. 1B-class models give short, sometimes clumsy explanations, but the chess facts come from the engine, so they stay grounded. The 360M model is for demos only |

The in-browser option exists so the app works with zero setup; treat it as a fallback rather
than the main experience.

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- USAGE EXAMPLES -->
## Usage

* **Training mode**: choose your colour, optionally weaken the opponent (grading and coaching
  always use full engine strength), press Play. After each of your moves the Coach panel shows a
  streamed review; the Move Quality card shows the grade, the engine's preferred move and the
  evaluation swing; the move list marks every graded move (★ best, ?! inaccuracy, ? mistake,
  ?? blunder).
* **Look phase** (Training mode): select a piece and a destination to preview the move. The
  opponent's likely replies are drawn as arrows and listed with evaluations before you commit.
* **Hints and questions**: on your turn press *Give me a hint* (no spoilers unless you enable
  them in Settings), *Explain position*, or type a question such as "what is my opponent
  threatening?".
* **Analysis mode**: a free board. Move either side; every move is graded and can be explained.
* **Settings**: engine depth and time, number of candidate lines, whether engine lines and arrows
  are shown, automatic reviews, and a free-text "about you" block that is sent with every prompt.

<p align="right">(<a href="#readme-top">back to top</a>)</p>



## Project Structure

```
src/lib/engine/     Stockfish worker client, score maths (eval.ts), move grading
src/lib/coach/      context builder (position -> prose), prompts, HTTP client, WebLLM adapter
src/lib/stores/     engine / coach / session / game state and trainer.ts (the game loop)
src/lib/components/ board, panels, settings modal
static/engines/     Stockfish WASM, copied from the npm package by `pnpm run bundle:stockfish`
```

`AGENT.md` documents the architecture rules for contributors and AI coding assistants.

<p align="right">(<a href="#readme-top">back to top</a>)</p>



## Deployment

The site is static (`@sveltejs/adapter-static`). For a GitHub Pages project site set the base
path when building:

```sh
BASE_PATH=/ChatMate pnpm run build
```

Workflows in `.github/workflows`:

* `ci.yml`: check, test and build on every push and pull request.
* `release.yml`: manual trigger on `main`; semantic-release creates tags and GitHub releases from
  Conventional Commits (`fix:` patch, `feat:` minor, `BREAKING CHANGE:` major).
* `deploy-pages.yml`: deploys `build/` to GitHub Pages after a successful release.

To use a local Ollama with the hosted build, the repo ships two `devenv` processes that run
Ollama with the right CORS origins and expose it through a Cloudflare quick tunnel:

```sh
devenv up ollama-public ollama-tunnel
```

Paste the printed `https://….trycloudflare.com` URL as the API base URL in Settings.

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- ROADMAP -->
## Roadmap

- [x] Stockfish in a Web Worker with MultiPV analysis
- [x] Grounded coach prompts (SAN, material, threats, evaluation deltas)
- [x] Move grading with lichess thresholds
- [x] Streaming coach with follow-up questions
- [x] In-browser fallback model (WebLLM)
- [ ] Load a game from PGN and review it move by move
- [ ] Opening names from an ECO table in the coach context
- [ ] Puzzle mode built from your own mistakes
- [ ] Drag-and-drop pieces and SVG piece sets

See the [open issues](https://github.com/arunoruto/ChatMate/issues) for a full list of proposed features (and known issues).

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- CONTRIBUTING -->
## Contributing

Contributions are what make the open source community such an amazing place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.

If you have a suggestion that would make this better, please fork the repo and create a pull request. You can also simply open an issue with the tag "enhancement".

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes using Conventional Commits (`git commit -m 'feat: add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

Before opening a pull request run `pnpm run check && pnpm run test && pnpm run build`.

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- LICENSE -->
## License

Distributed under the MIT License. See `LICENSE` for more information. The bundled Stockfish
binaries are GPL-3.0; see `static/engines/Copying.txt`.

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- ACKNOWLEDGMENTS -->
## Acknowledgments

* [Stockfish](https://stockfishchess.org) and the [stockfish.js](https://github.com/nmrugg/stockfish.js) WASM port
* [chess.js](https://github.com/jhlywa/chess.js)
* [lichess](https://lichess.org) for the openly documented accuracy and move-classification model
* [WebLLM](https://github.com/mlc-ai/web-llm) by the MLC team
* [Best-README-Template](https://github.com/othneildrew/Best-README-Template)

<p align="right">(<a href="#readme-top">back to top</a>)</p>



<!-- MARKDOWN LINKS & IMAGES -->
[contributors-shield]: https://img.shields.io/github/contributors/arunoruto/ChatMate.svg?style=for-the-badge
[contributors-url]: https://github.com/arunoruto/ChatMate/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/arunoruto/ChatMate.svg?style=for-the-badge
[forks-url]: https://github.com/arunoruto/ChatMate/network/members
[stars-shield]: https://img.shields.io/github/stars/arunoruto/ChatMate.svg?style=for-the-badge
[stars-url]: https://github.com/arunoruto/ChatMate/stargazers
[issues-shield]: https://img.shields.io/github/issues/arunoruto/ChatMate.svg?style=for-the-badge
[issues-url]: https://github.com/arunoruto/ChatMate/issues
[license-shield]: https://img.shields.io/github/license/arunoruto/ChatMate.svg?style=for-the-badge
[license-url]: https://github.com/arunoruto/ChatMate/blob/main/LICENSE
[ci-shield]: https://img.shields.io/github/actions/workflow/status/arunoruto/ChatMate/ci.yml?branch=main&style=for-the-badge&label=CI
[ci-url]: https://github.com/arunoruto/ChatMate/actions/workflows/ci.yml
[SvelteKit-badge]: https://img.shields.io/badge/SvelteKit-4A4A55?style=for-the-badge&logo=svelte&logoColor=FF3E00
[SvelteKit-url]: https://svelte.dev/
[Tailwind-badge]: https://img.shields.io/badge/Tailwind_CSS-0F172A?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8
[Tailwind-url]: https://tailwindcss.com/
[TypeScript-badge]: https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[Vitest-badge]: https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white
[Vitest-url]: https://vitest.dev/
