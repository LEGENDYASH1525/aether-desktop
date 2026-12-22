export async function startLive({ request, signal, event, energy, useCodex }) {
  const ctx = new AudioContext({ sampleRate: 16000 });
  let mic,
    stream,
    cursor = 0,
    backlog = 0,
    ready = false,
    ended = false;
  const active = new Set();
  const output = ctx.createAnalyser();
  output.fftSize = 1024;
  output.connect(ctx.destination);
  const samples = new Float32Array(output.fftSize);
  function interrupt() {
    for (const source of active) source.stop();
    active.clear();
    cursor = 0;
    energy(0);
  }
  function end() {
    if (ended) return;
    ended = true;
    interrupt();
    stream?.getTracks().forEach((t) => t.stop());
    if (mic) {
      mic.port.onmessage = null;
      mic.disconnect();
    }
    ctx.close().catch(() => {});
  }
  signal.addEventListener('abort', end, { once: true });
  function play(base64) {
    const words = new Int16Array(Uint8Array.from(atob(base64), (x) => x.charCodeAt(0)).buffer);
    const buf = ctx.createBuffer(1, words.length, 24000);
    const out = buf.getChannelData(0);
    for (let i = 0; i < out.length; i++) out[i] = words[i] / 32768;
    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.connect(output);
    active.add(source);
    source.onended = () => {
      active.delete(source);
      if (!active.size) energy(0);
    };
    cursor = Math.max(ctx.currentTime + 0.025, cursor);
    source.start(cursor);
    cursor += buf.duration;
  }
  try {
    await ctx.resume();
    await ctx.audioWorklet.addModule('mic.js');
    signal.throwIfAborted();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    if (signal.aborted) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const input = ctx.createMediaStreamSource(stream);
    mic = new AudioWorkletNode(ctx, 'pcm-input');
    mic.port.onmessage = ({ data }) => {
      if (ended || !ready || backlog >= 4) return;
      if (active.size) output.getFloatTimeDomainData(samples);
      const frame = active.size ? samples : data;
      const rms = Math.sqrt(frame.reduce((sum, v) => sum + v * v, 0) / frame.length);
      energy(active.size ? rms * 8 : rms / 3200);
      if (!stream.getAudioTracks()[0].enabled) return;
      backlog++;
      request('audio', { data: btoa(String.fromCharCode(...new Uint8Array(data.buffer))) }, signal)
        .catch(() => {
          if (!ended) event({ lost: true });
        })
        .finally(() => backlog--);
    };
    const response = await request('live', { confirm: true, useCodex }, signal, true);
    let partial = '';
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (partial + value).split('\n');
      partial = lines.pop();
      for (const line of lines) {
        signal.throwIfAborted();
        const p = JSON.parse(line);
        if (p.ready && !ready) {
          ready = true;
          p.micTrack = stream.getAudioTracks()[0];
          input.connect(mic);
          mic.connect(ctx.destination);
        }
        if (p.interrupt) interrupt();
        if (p.audio) play(p.audio);
        else event(p);
      }
    }
    if (!signal.aborted)
      throw Error(
        ready
          ? 'Live session ended.'
          : 'Gemini did not connect. Check your key, quota and model availability.',
      );
  } finally {
    end();
  }
}
