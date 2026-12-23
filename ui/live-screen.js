// Capture is never started on load. This module only receives user-picked display streams.
export async function snapshot(video, size = 1120) {
  if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return null;
  const scale = Math.min(1, size / Math.max(video.videoWidth, video.videoHeight)),
    c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(video.videoWidth * scale));
  c.height = Math.max(1, Math.round(video.videoHeight * scale));
  c.getContext('2d', { alpha: false }).drawImage(video, 0, 0, c.width, c.height);
  // Let audio worklet messages drain while Chromium encodes the screen.
  const jpeg = (quality) => new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', quality));
  let blob = await jpeg(0.74);
  if (blob?.size > 175000) blob = await jpeg(0.46);
  if (!blob || blob.size > 712500) return null;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(blob);
  });
}
export async function chooseScreen() {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: { ideal: 3, max: 6 } },
    audio: false,
  });
  const video = document.createElement('video');
  video.setAttribute('playsinline', '');
  video.muted = true;
  video.srcObject = stream;
  const track = stream.getVideoTracks()[0];
  const close = () => {
    stream.getTracks().forEach((t) => t.stop());
    video.pause();
    video.srcObject = null;
    video.remove();
  };
  try {
    await video.play();
    if (track.readyState !== 'live') throw Error('Capture ended.');
    return { video, track, close, monitor: track.getSettings().displaySurface === 'monitor' };
  } catch (e) {
    close();
    throw e;
  }
}
export function streamFrames(source, request, signal, fail, progress) {
  let timer,
    count = 0,
    misses = 0,
    previous = '',
    lastSent = 0;
  const pump = async () => {
    if (signal.aborted) return;
    if (source.track.readyState !== 'live') return fail();
    if (source.paused || !source.track.enabled || source.track.muted) {
      previous = '';
      timer = setTimeout(pump, 300);
      return;
    }
    try {
      const generation = source.generation;
      const data = await snapshot(source.video);
      if (signal.aborted) return;
      if (
        source.paused ||
        !source.track.enabled ||
        source.track.muted ||
        generation !== source.generation
      ) {
        previous = '';
        timer = setTimeout(pump, 300);
        return;
      }
      // Keep still windows inexpensive. Refresh periodically even on an unchanged page.
      if (data && data === previous && Date.now() - lastSent < 4000) {
        timer = setTimeout(pump, 1050);
        return;
      }
      const sent = data && (await request('frame', { data }, signal)).sent;
      if (signal.aborted) return;
      if (generation !== source.generation) {
        previous = '';
        timer = setTimeout(pump, 300);
        return;
      }
      if (sent) {
        progress(++count);
        misses = 0;
        previous = data;
        lastSent = Date.now();
      } else if (++misses > 5) return fail();
    } catch {
      if (signal.aborted) return;
      if (!source.paused) {
        fail();
        return;
      }
    }
    timer = setTimeout(pump, 1050);
  };
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  pump();
}
