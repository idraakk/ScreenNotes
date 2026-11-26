# Bundled local speech recognition

- Transformers.js 3.8.1 from the official npm distribution under Apache-2.0. ScreenNotes changes its default ONNX WebAssembly path to the bundled extension directory. The worker explicitly disables remote models and caches. [Upstream source](https://github.com/huggingface/transformers.js/tree/3.8.1)
- ONNX Runtime Web 1.22.0 development build 89f8206ba4, from the same Transformers.js distribution. MIT license and ONNX Runtime notices are in vendor/. [Upstream ONNX Runtime](https://github.com/microsoft/onnxruntime)
- Xenova/whisper-tiny.en, revision 79fb389fc764e7c395bd330e9531d9d32ada7049. Whisper model weights are MIT licensed. [Pinned model files](https://huggingface.co/Xenova/whisper-tiny.en/tree/79fb389fc764e7c395bd330e9531d9d32ada7049)
  - SHA-256 encoder 8cc3c6f8563d1b3fbd2c5af9f64c2bed8b020bc593c402d1ef53b9f08fbf1b90
  - SHA-256 merged decoder dbb2e063b7fbc41d9803b9698f93ecb035c50cbb3fb87b56cb131e4a5eb99059

The audio recorder, inference worker, model files and runtime are bundled with the extension. The offscreen recorder receives microphone audio only while a capture requests dictation and sends only the resulting text back to the editor.
