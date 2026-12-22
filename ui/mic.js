class PCM extends AudioWorkletProcessor {
  samples = new Int16Array(1600);
  n = 0;
  process(inputs) {
    for (const x of inputs[0]?.[0] || []) {
      this.samples[this.n++] = Math.max(-32768, Math.min(32767, x * 32768));
      if (this.n === 1600) {
        this.port.postMessage(this.samples);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('pcm-input', PCM);
