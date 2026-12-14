const clamp = (value) => Math.max(0, Math.min(1, value));
const imageTypes = {
  gif: 'image/gif', webp: 'image/webp', png: 'image/png',
  apng: 'image/png', avif: 'image/avif', jpg: 'image/jpeg', jpeg: 'image/jpeg'
};

function canvasDisplay(canvas) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D no disponible');
  return {
    resize(width, height) {
      const ratio = Math.min(devicePixelRatio, 1.5, Math.sqrt(1750000 / Math.max(1, width * height)));
      const w = Math.max(1, Math.round(width * ratio));
      const h = Math.max(1, Math.round(height * ratio));
      if (canvas.width === w && canvas.height === h) return false;
      canvas.width = w;
      canvas.height = h;
      return true;
    },
    paint(frame) {
      const width = frame.displayWidth || frame.videoWidth || frame.width;
      const height = frame.displayHeight || frame.videoHeight || frame.height;
      if (!width || !height) return;
      // Keep the whole original frame visible, including on portrait screens.
      const scale = Math.min(canvas.width / width, canvas.height / height);
      const w = width * scale;
      const h = height * scale;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(frame, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    }
  };
}

function framePlayer(display, count, decode, release) {
  let wanted = 0;
  let progress = 0;
  let index = -1;
  let current;
  let busy = false;
  let stopped = false;
  let failed = -1;
  let finishReady;
  const ready = new Promise((resolve) => { finishReady = resolve; });

  async function render() {
    if (stopped || busy || wanted === index || wanted === failed) return;
    busy = true;
    const next = wanted;
    try {
      const frame = await decode(next);
      if (stopped || wanted !== next) {
        frame.close();
      } else {
        current?.close();
        current = frame;
        index = next;
        display.paint(frame);
        finishReady(true);
      }
    } catch {
      if (!stopped) failed = next;
      if (!current && wanted === next) finishReady(false);
    } finally {
      busy = false;
      if (!stopped && wanted !== next) render();
    }
  }

  function selectFrame() {
    const next = Math.round(clamp(progress) * (count - 1));
    if (wanted !== next) failed = -1;
    wanted = next;
    render();
  }

  return {
    ready,
    draw(nextProgress, width, height) {
      const resized = display.resize(width, height);
      if (resized && current) display.paint(current);
      progress = nextProgress;
      selectFrame();
    },
    setFrameCount(frameCount) {
      count = frameCount;
      selectFrame();
    },
    dispose() {
      stopped = true;
      finishReady(false);
      current?.close();
      release?.();
    }
  };
}

async function fromImage(display, source, type) {
  const response = await fetch(source);
  if (!response.ok) throw new Error(`Exterior: HTTP ${response.status}`);
  if ('ImageDecoder' in window && await ImageDecoder.isTypeSupported(type)) {
    const decoder = new ImageDecoder({ data: response.body, type });
    try {
      await decoder.tracks.ready;
      const player = framePlayer(display, 1, async (index) => {
        const { image } = await decoder.decode({ frameIndex: index });
        return image;
      }, () => decoder.close());
      decoder.completed.then(() => {
        const count = decoder.tracks.selectedTrack?.frameCount;
        if (count) player.setFrameCount(count);
      }).catch(() => {});
      return player;
    } catch (error) {
      decoder.close();
      throw error;
    }
  }
  const blob = await response.blob();
  return framePlayer(display, 1, () => createImageBitmap(blob));
}

async function fromManifest(display, source) {
  const response = await fetch(source);
  if (!response.ok) throw new Error(`Exterior: HTTP ${response.status}`);
  const { frames } = await response.json();
  if (!Array.isArray(frames) || !frames.length || frames.some((frame) => typeof frame !== 'string' || !frame)) {
    throw new Error('El manifiesto exterior debe indicar los archivos originales en orden');
  }
  const controller = new AbortController();
  return framePlayer(display, frames.length, async (index) => {
    const response = await fetch(new URL(frames[index], source), { signal: controller.signal });
    if (!response.ok) throw new Error(`Fotograma exterior: HTTP ${response.status}`);
    return createImageBitmap(await response.blob());
  }, () => controller.abort());
}

function fromVideo(display, source) {
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  let wanted = 0;
  let shown = -1;
  let finishReady;
  const ready = new Promise((resolve) => { finishReady = resolve; });
  const failed = () => finishReady(false);

  function seek() {
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.seeking || !Number.isFinite(video.duration)) return;
    const time = Math.min(wanted * video.duration, Math.max(0, video.duration - 0.001));
    if (Math.abs(video.currentTime - time) > 0.001) {
      video.currentTime = time;
    } else if (shown !== wanted) {
      display.paint(video);
      shown = wanted;
      finishReady(true);
    }
  }
  video.addEventListener('loadeddata', seek);
  video.addEventListener('seeked', seek);
  video.addEventListener('error', failed);
  video.src = source.href;

  return {
    ready,
    draw(progress, width, height) {
      if (display.resize(width, height)) {
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) display.paint(video);
        shown = -1;
      }
      wanted = clamp(progress);
      seek();
    },
    dispose() {
      video.removeEventListener('loadeddata', seek);
      video.removeEventListener('seeked', seek);
      video.removeEventListener('error', failed);
      finishReady(false);
      video.removeAttribute('src');
      video.load();
    }
  };
}

export function createExteriorRenderer(canvas) {
  const source = new URL(canvas.dataset.exteriorSrc, document.baseURI);
  const extension = source.pathname.split('.').pop().toLowerCase();
  const display = canvasDisplay(canvas);
  if (extension === 'json') return fromManifest(display, source);
  if (imageTypes[extension]) return fromImage(display, source, imageTypes[extension]);
  if (['mp4', 'webm', 'ogv', 'm4v', 'mov'].includes(extension)) return fromVideo(display, source);
  throw new Error('Formato exterior no compatible');
}
