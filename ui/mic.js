// 40 ms of mono PCM at 16 kHz. Discard partial packets across a mute boundary.
class PCM extends AudioWorkletProcessor {
  samples = new Int16Array(640);
  n = 0;
  generation = 0;
  constructor() {
    super();
    this.port.onmessage = ({ data }) => {
      this.n = 0;
      this.generation = data;
    };
  }
  process(inputs) {
    for (const x of inputs[0]?.[0] || []) {
      this.samples[this.n++] = Math.max(-32768, Math.min(32767, x * 32768));
      if (this.n === this.samples.length) {
        const samples = this.samples;
        this.port.postMessage({ samples, generation: this.generation }, [samples.buffer]);
        this.samples = new Int16Array(640);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('pcm-input', PCM);
