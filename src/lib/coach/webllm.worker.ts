// Web Worker that hosts the WebLLM engine so model loading and token generation never block
// the UI thread. The main thread talks to it through CreateWebWorkerMLCEngine.
import { WebWorkerMLCEngineHandler } from '@mlc-ai/web-llm';

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (message: MessageEvent) => {
	handler.onmessage(message);
};
