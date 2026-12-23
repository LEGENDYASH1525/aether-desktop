export function micSettings(deviceId) {
  return {
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    },
  };
}

// Only one POST at a time. Re-send only on an explicit refusal before forwarding.
// A null entry marks an ordered audioStreamEnd, never a synthesized user command.
export function audioQueue(request, signal, fail) {
  const q = [];
  let ready = false,
    busy = false,
    closed = false,
    retry,
    epoch = 0,
    starting = true;
  function close() {
    closed = true;
    q.length = 0;
    clearTimeout(retry);
    signal.removeEventListener('abort', close);
  }
  signal.addEventListener('abort', close, { once: true });
  if (signal.aborted) close();
  function error(message) {
    if (closed) return;
    close();
    fail(message);
  }
  async function pump() {
    if (!ready || busy || closed || retry || !q.length) return;
    busy = true;
    const id = epoch;
    try {
      if (q[0] === null) {
        await request('mute', {}, signal);
        if (id === epoch) q.shift();
      } else {
        let n = 1;
        while (n < (q.length > 30 ? 12 : 6) && q[n]) n++;
        const samples = new Int16Array(n * 640);
        for (let i = 0; i < n; i++) samples.set(q[i], i * 640);
        const data = btoa(String.fromCharCode(...new Uint8Array(samples.buffer)));
        const result = await request('audio', { data }, signal);
        if (id !== epoch || closed) return;
        if (result?.sent === false) {
          retry = setTimeout(() => {
            retry = null;
            pump();
          }, 30);
          return;
        }
        q.splice(0, n);
      }
      if (q.length < 4) starting = false;
    } catch {
      error('Voice connection interrupted. Check what ran before repeating a command.');
    } finally {
      busy = false;
      pump();
    }
  }
  return {
    close,
    ready() {
      ready = true;
      if (q.length < 4) starting = false;
      pump();
    },
    push(packet) {
      if (closed) return;
      if (q.length >= (starting ? 200 : 120)) {
        error(
          starting
            ? 'Voice startup took too long. Reconnect and wait for Listening.'
            : 'Audio upload stalled. Try voice without screen sharing.',
        );
        return;
      }
      q.push(packet);
      pump();
    },
    finish() {
      if (ready && !closed && q.at(-1) !== null) {
        q.push(null);
        pump();
      }
    },
    discard() {
      epoch++;
      q.length = 0;
      if (ready && !closed) {
        q.push(null);
        pump();
      }
    },
    get pending() {
      return q.length;
    },
  };
}
export async function startLive({
  request,
  signal,
  event,
  energy,
  options = {},
  deviceId,
  controls = {},
}) {
  const ctx = new AudioContext({ sampleRate: 16000 });
  let mic,
    stream,
    cursor = 0,
    watchdog,
    generation = 0,
    lastPacket = 0,
    lastSignal = 0,
    lastMeter = 0,
    lastVoice = 0,
    ready = false,
    ended = false;
  const active = new Set();
  const fail = (message) => {
    if (!ended) event({ lost: true, message });
  };
  const queue = audioQueue(request, signal, fail);
  function interrupt() {
    for (const source of active) source.stop();
    active.clear();
    cursor = 0;
    energy(0);
  }
  function end() {
    if (ended) return;
    ended = true;
    clearInterval(watchdog);
    queue.close();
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
    source.connect(ctx.destination);
    active.add(source);
    source.onended = () => {
      active.delete(source);
      if (!active.size) energy(0);
    };
    cursor = Math.max(ctx.currentTime + 0.025, cursor);
    source.start(cursor);
    cursor += buf.duration;
    energy(0.92);
  }
  try {
    signal.throwIfAborted();
    await Promise.all([ctx.resume(), ctx.audioWorklet.addModule('mic.js')]);
    signal.throwIfAborted();
    try {
      stream = await navigator.mediaDevices.getUserMedia(micSettings(deviceId));
    } catch (e) {
      throw Error(
        e.name === 'NotAllowedError'
          ? 'Microphone access blocked. Allow microphone access for Aether in Windows and your browser.'
          : 'Microphone unavailable. Choose another input in Test microphone.',
      );
    }
    if (signal.aborted) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const track = stream.getAudioTracks()[0];
    const input = ctx.createMediaStreamSource(stream);
    mic = new AudioWorkletNode(ctx, 'pcm-input');
    function resetClock() {
      lastPacket = lastSignal = performance.now();
      lastVoice = -Infinity;
    }
    resetClock();
    let status = '';
    function report(value) {
      if (value === status || ended) return;
      status = value;
      event({ micStatus: value });
    }
    function update() {
      const now = performance.now();
      if (controls.muted) return report('Muted');
      if (track.muted) return report('Mic blocked');
      if (now - lastPacket > 1500) return report('Mic stalled');
      if (!ready) return report('Buffering');
      if (queue.pending > 10) return report('Catching up');
      if (active.size) return report('Speaking');
      if (now - lastVoice < 420) return report('Hearing sound');
      report(now - lastSignal > 6000 ? 'Mic quiet' : 'Listening');
    }
    controls.mute = (value) => {
      if (ended || controls.muted === value) return;
      controls.muted = value;
      track.enabled = !value;
      mic.port.postMessage(++generation);
      if (value) queue.discard();
      resetClock();
      update();
    };
    controls.finish = () => {
      if (!ready || ended || track.muted || controls.muted || active.size) return false;
      queue.finish();
      return true;
    };
    controls.interrupt = interrupt;
    track.onended = () =>
      fail('Microphone disconnected. Reconnect it or choose another input in Test microphone.');
    mic.onprocessorerror = () => fail('Microphone processing stopped. Reconnect to Gemini Live.');
    mic.port.onmessage = ({ data }) => {
      if (ended || controls.muted || data.generation !== generation) return;
      const packet = data.samples;
      lastPacket = performance.now();
      const rms = Math.sqrt(packet.reduce((a, v) => a + v * v, 0) / packet.length);
      // Meter thresholds only affect the label. Never gate quiet speech.
      if (rms > 3) lastSignal = lastPacket;
      if (rms > 250) lastVoice = lastPacket;
      queue.push(packet);
      if (!ended && lastPacket - lastMeter >= 75) {
        lastMeter = lastPacket;
        if (!active.size) energy(Math.min(1, rms / 2600));
        update();
      }
    };
    input.connect(mic);
    mic.connect(ctx.destination);
    update();
    watchdog = setInterval(() => {
      if (ended || controls.muted) return;
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => {});
      if (performance.now() - lastPacket > 6000)
        return fail('No microphone frames. Check your input in Test microphone and reconnect.');
      update();
    }, 500);
    const response = await request('live', { ...options, confirm: true }, signal, true);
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
          queue.ready();
          update();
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
