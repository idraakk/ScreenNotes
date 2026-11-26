import { env, pipeline } from './vendor/transformers.min.js';

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = new URL('./models/', import.meta.url).href;
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;

let recognizer;
self.onmessage = async ({ data: { id, audio, draft } }) => {
  try {
    recognizer ??= pipeline('automatic-speech-recognition', 'whisper-tiny.en', {
      device: 'wasm', dtype: 'q8', local_files_only: true
    }).catch(error => {
      recognizer = undefined;
      throw error;
    });
    const transcribe = await recognizer;
    const result = await transcribe(audio, {
      chunk_length_s: 25, stride_length_s: 3, return_timestamps: false,
      max_new_tokens: draft ? 72 : 192
    });
    self.postMessage({ id, text: result.text.trim() });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
