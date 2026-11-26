class ScreenNotesAudioTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.round(sampleRate / 4);
    this.samples = new Float32Array(this.size);
    this.offset = 0;
    this.squares = 0;
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (const sample of input) {
      this.samples[this.offset++] = sample;
      this.squares += sample * sample;
      if (this.offset === this.size) {
        const audio = this.samples;
        this.port.postMessage({ audio, rms: Math.sqrt(this.squares / this.size) }, [audio.buffer]);
        this.samples = new Float32Array(this.size);
        this.offset = this.squares = 0;
      }
    }
    return true;
  }
}

registerProcessor('screennotes-audio-tap', ScreenNotesAudioTap);
