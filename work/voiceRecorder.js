// 按住说话录音器：本机麦克风 -> Web Audio -> 16kHz 单声道 16 位 PCM WAV
// 仅向同源 /transcribe 提交本次录音，不联网、不使用外部库或资源。

const SAMPLE_RATE = 16000;
const SAMPLE_WIDTH = 2;
const CHANNELS = 1;
const MAX_SECONDS = 15;
const MIN_SECONDS = 0.25;
const MAX_FRAMES = SAMPLE_RATE * MAX_SECONDS;
const MIN_FRAMES = Math.ceil(SAMPLE_RATE * MIN_SECONDS);
const SILENCE_PEAK = 250;
const SILENCE_RMS = 60;
const ENDPOINT = '/transcribe';
const STATUS_LISTENING = '正在听…';
const STATUS_TRANSCRIBING = '本机转写…';
const ERR_TOO_SHORT = '录音太短，请说完整指令';
const ERR_SILENT = '没有检测到声音，请靠近麦克风重新说话';
const ERR_LOOPBACK = '仅支持在本机回环地址使用语音输入';
const ERR_UNAVAILABLE = '当前环境无法使用麦克风';
const ERR_HIDDEN = '页面不可见，无法录音';

let sessionSeq = 0;

function safeCall(fn, arg) {
  if (typeof fn !== 'function') return;
  try {
    fn(arg);
  } catch (_) {
    // 回调异常不应影响录音资源清理
  }
}

function isLoopbackHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (h === 'localhost' || h === '::1' || h === '[::1]') return true;
  const m = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  for (let i = 1; i <= 3; i++) {
    if (Number(m[i]) > 255) return false;
  }
  return true;
}

function isLoopbackPage() {
  if (typeof location === 'undefined' || !location) return false;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return false;
  return isLoopbackHost(location.hostname);
}

function hasSameOriginEndpoint() {
  if (!isLoopbackPage()) return false;
  try {
    const url = new URL(ENDPOINT, location.href);
    return url.origin === location.origin && url.protocol === location.protocol;
  } catch (_) {
    return false;
  }
}

function mediaErrorMessage(err) {
  const name = err && err.name ? String(err.name) : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return '麦克风权限被拒绝，请在浏览器中允许访问';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return '未找到可用麦克风';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return '麦克风正被其他程序占用';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return '麦克风不支持所需录音格式';
  }
  if (name === 'SecurityError') {
    return '当前页面无法使用麦克风';
  }
  if (name === 'AbortError') {
    return '麦克风启动失败，请重试';
  }
  return '无法使用麦克风，请检查设备与权限';
}

function stopStream(stream) {
  if (!stream) return;
  let tracks = [];
  try {
    tracks = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
  } catch (_) {
    tracks = [];
  }
  for (const track of tracks) {
    try {
      track.stop();
    } catch (_) {
      // 已结束或不可用的音轨直接忽略
    }
  }
}

function resampleTo16k(chunks, inRate) {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  if (total === 0 || !inRate) return new Float32Array(0);

  if (inRate === SAMPLE_RATE) {
    const out = new Float32Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out;
  }

  const outLen = Math.floor((total * SAMPLE_RATE) / inRate);
  if (outLen <= 0) return new Float32Array(0);

  const input = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    input.set(chunk, offset);
    offset += chunk.length;
  }

  const out = new Float32Array(outLen);
  const step = inRate / SAMPLE_RATE;
  for (let i = 0; i < outLen; i++) {
    const pos = i * step;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[idx] || 0;
    const b = idx + 1 < total ? input[idx + 1] : a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

function buildPcm16(samples) {
  const frames = Math.min(samples.length, MAX_FRAMES);
  const pcm = new Int16Array(frames);
  let peak = 0;
  let sumSquares = 0;
  for (let i = 0; i < frames; i++) {
    let v = samples[i];
    if (!Number.isFinite(v)) v = 0;
    if (v > 1) v = 1;
    else if (v < -1) v = -1;
    let iv;
    if (v < 0) iv = Math.round(v * 32768);
    else iv = Math.round(v * 32767);
    if (iv > 32767) iv = 32767;
    else if (iv < -32768) iv = -32768;
    pcm[i] = iv;
    const abs = iv < 0 ? -iv : iv;
    if (abs > peak) peak = abs;
    sumSquares += iv * iv;
  }
  const rms = frames ? Math.sqrt(sumSquares / frames) : 0;
  return { pcm, frames, peak, rms };
}

function encodeWav(pcm, frames) {
  const dataBytes = frames * SAMPLE_WIDTH;
  const bytes = new Uint8Array(44 + dataBytes);
  const view = new DataView(bytes.buffer);
  const ascii = (start, text) => {
    for (let i = 0; i < text.length; i++) bytes[start + i] = text.charCodeAt(i);
  };

  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, CHANNELS, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * CHANNELS * SAMPLE_WIDTH, true);
  view.setUint16(32, CHANNELS * SAMPLE_WIDTH, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < frames; i++) {
    view.setInt16(offset, pcm[i], true);
    offset += 2;
  }
  return bytes;
}

export function createRecorder({ onStatus, onText, onError } = {}) {
  let current = null;

  function emitStatus(session, text) {
    if (!session.alive || current !== session) return;
    safeCall(onStatus, text);
  }

  function cleanupResources(session) {
    if (!session) return Promise.resolve();

    if (session.timer) {
      clearTimeout(session.timer);
      session.timer = null;
    }

    if (session.onVisibility && typeof document !== 'undefined') {
      try {
        document.removeEventListener('visibilitychange', session.onVisibility);
      } catch (_) {}
      session.onVisibility = null;
    }
    if (session.onPageHide && typeof window !== 'undefined') {
      try {
        window.removeEventListener('pagehide', session.onPageHide);
      } catch (_) {}
      session.onPageHide = null;
    }

    if (session.processor) {
      try {
        session.processor.onaudioprocess = null;
      } catch (_) {}
      try {
        session.processor.disconnect();
      } catch (_) {}
      session.processor = null;
    }
    if (session.source) {
      try {
        session.source.disconnect();
      } catch (_) {}
      session.source = null;
    }
    if (session.sink) {
      try {
        session.sink.disconnect();
      } catch (_) {}
      session.sink = null;
    }

    if (session.stream) {
      stopStream(session.stream);
      session.stream = null;
    }

    if (session.context) {
      const ctx = session.context;
      session.context = null;
      try {
        if (ctx.state !== 'closed' && typeof ctx.close === 'function') {
          const closing = ctx.close();
          if (closing && typeof closing.then === 'function') {
            const normalized = Promise.resolve(closing).catch(() => {});
            session.closePromise = normalized;
          }
        }
      } catch (_) {}
    }

    return session.closePromise || Promise.resolve();
  }

  function releaseSession(session) {
    if (!session.alive || current !== session) return false;
    session.alive = false;
    session.phase = 'done';
    if (current === session) current = null;
    return true;
  }

  function finishWithError(session, message) {
    if (!releaseSession(session)) return false;
    cleanupResources(session);
    safeCall(onError, message);
    return false;
  }

  function finishWithText(session, text) {
    if (!releaseSession(session)) return false;
    cleanupResources(session);
    safeCall(onText, text);
    return true;
  }

  function cancel() {
    const session = current;
    if (!session) return Promise.resolve();
    session.alive = false;
    session.phase = 'cancelled';
    if (current === session) current = null;
    session.chunks = [];
    session.capturedFrames = 0;
    if (session.controller) {
      try {
        session.controller.abort();
      } catch (_) {}
      session.controller = null;
    }
    const closing = cleanupResources(session);
    return Promise.resolve(closing).catch(() => {});
  }

  async function runFinalize(session, chunks, inputRate, closing) {
    await closing;
    if (!session.alive || current !== session) return;

    let totalFrames = 0;
    for (const chunk of chunks) totalFrames += chunk.length;
    if (!totalFrames || totalFrames / inputRate < MIN_SECONDS) {
      finishWithError(session, ERR_TOO_SHORT);
      return;
    }

    const samples = resampleTo16k(chunks, inputRate);
    if (samples.length < MIN_FRAMES) {
      finishWithError(session, ERR_TOO_SHORT);
      return;
    }

    const { pcm, frames, peak, rms } = buildPcm16(samples);
    if (!frames || frames < MIN_FRAMES) {
      finishWithError(session, ERR_TOO_SHORT);
      return;
    }
    if (peak < SILENCE_PEAK || rms < SILENCE_RMS) {
      finishWithError(session, ERR_SILENT);
      return;
    }

    if (!hasSameOriginEndpoint()) {
      finishWithError(session, ERR_LOOPBACK);
      return;
    }

    const wav = encodeWav(pcm, frames);
    let controller = null;
    if (typeof AbortController === 'function') {
      controller = new AbortController();
      session.controller = controller;
    }

    emitStatus(session, STATUS_TRANSCRIBING);
    if (!session.alive || current !== session) return;

    let response;
    try {
      const options = {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'audio/wav' },
        body: wav,
      };
      if (controller) options.signal = controller.signal;
      response = await fetch(ENDPOINT, options);
    } catch (err) {
      if (!session.alive || current !== session) return;
      const aborted = err && err.name === 'AbortError';
      finishWithError(
        session,
        aborted ? '语音识别已取消' : '无法连接本机语音服务，请确认服务正在运行'
      );
      return;
    }

    if (!session.alive || current !== session) return;

    let data = null;
    try {
      data = await response.json();
    } catch (_) {
      data = null;
    }

    if (!session.alive || current !== session) return;

    if (data && typeof data === 'object' && typeof data.error === 'string' && data.error.trim()) {
      finishWithError(session, data.error.trim());
      return;
    }
    if (!response.ok) {
      finishWithError(session, '语音识别失败，请稍后重试');
      return;
    }
    if (data && typeof data === 'object' && typeof data.text === 'string') {
      const text = data.text.trim();
      if (!text) {
        finishWithError(session, '没有识别到语音内容，请靠近麦克风重新说话');
        return;
      }
      finishWithText(session, text);
      return;
    }
    finishWithError(session, '语音识别失败，请稍后重试');
  }

  function finalizeSession(session) {
    if (session.done) return session.done;
    session.phase = 'finalizing';
    const inputRate = session.sampleRate || 48000;
    const chunks = session.chunks || [];
    session.chunks = null;
    const closing = cleanupResources(session);
    session.done = runFinalize(session, chunks, inputRate, closing).catch(() => {
      if (session.alive && current === session) {
        finishWithError(session, '语音识别失败，请稍后重试');
      }
    });
    return session.done;
  }

  function stop() {
    const session = current;
    if (!session) return Promise.resolve();

    if (session.phase === 'requesting') {
      if (!session.alive || current !== session) return Promise.resolve();
      session.alive = false;
      session.phase = 'done';
      current = null;
      session.chunks = [];
      session.capturedFrames = 0;
      const closing = cleanupResources(session);
      safeCall(onError, ERR_TOO_SHORT);
      return Promise.resolve(closing).catch(() => {});
    }

    if (session.phase === 'recording') {
      return finalizeSession(session);
    }

    return session.done || Promise.resolve();
  }

  async function initialize(session, stream) {
    if (!session.alive || current !== session) {
      stopStream(stream);
      return false;
    }
    session.stream = stream;

    try {
      const ctx = session.context;
      if (!ctx || ctx.state === 'closed') throw new Error('context closed');

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      const sink = ctx.createGain();
      sink.gain.value = 0;

      session.source = source;
      session.processor = processor;
      session.sink = sink;
      session.sampleRate = ctx.sampleRate || 48000;

      processor.onaudioprocess = (event) => {
        if (!session.alive || current !== session || session.phase !== 'recording') return;
        try {
          const input = event.inputBuffer;
          if (!input || input.numberOfChannels < 1) return;
          const data = input.getChannelData(0);
          if (!data || !data.length) return;
          const maxInputFrames = Math.ceil(session.sampleRate * MAX_SECONDS);
          const remaining = maxInputFrames - session.capturedFrames;
          if (remaining <= 0) return;
          const take = Math.min(data.length, remaining);
          const copy = data.slice(0, take);
          session.chunks.push(copy);
          session.capturedFrames += copy.length;
        } catch (_) {}
      };

      source.connect(processor);
      processor.connect(sink);
      sink.connect(ctx.destination);

      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try {
          const resumed = ctx.resume();
          if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
        } catch (_) {}
      }

      if (!session.alive || current !== session) {
        cleanupResources(session);
        stopStream(stream);
        return false;
      }

      session.phase = 'recording';
      session.timer = setTimeout(() => {
        if (current === session && session.alive && session.phase === 'recording') {
          finalizeSession(session);
        }
      }, MAX_SECONDS * 1000);
      return true;
    } catch (_) {
      if (!session.alive || current !== session) {
        stopStream(stream);
        return false;
      }
      return finishWithError(session, '无法启动麦克风，请检查设备与权限');
    }
  }

  function start() {
    if (current) return Promise.resolve(false);

    if (typeof document !== 'undefined' && document.hidden) {
      safeCall(onError, ERR_HIDDEN);
      return Promise.resolve(false);
    }
    if (!isLoopbackPage() || !hasSameOriginEndpoint()) {
      safeCall(onError, ERR_LOOPBACK);
      return Promise.resolve(false);
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      safeCall(onError, ERR_UNAVAILABLE);
      return Promise.resolve(false);
    }
    const AudioCtor =
      (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) ||
      (typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext));
    if (typeof AudioCtor !== 'function') {
      safeCall(onError, ERR_UNAVAILABLE);
      return Promise.resolve(false);
    }

    const session = {
      id: ++sessionSeq,
      alive: true,
      phase: 'requesting',
      context: null,
      stream: null,
      source: null,
      processor: null,
      sink: null,
      chunks: [],
      capturedFrames: 0,
      sampleRate: 0,
      timer: null,
      controller: null,
      done: null,
      closePromise: Promise.resolve(),
      onVisibility: null,
      onPageHide: null,
    };
    current = session;

    if (typeof document !== 'undefined') {
      session.onVisibility = () => {
        if (document.hidden && current === session) cancel();
      };
      try {
        document.addEventListener('visibilitychange', session.onVisibility);
      } catch (_) {
        session.onVisibility = null;
      }
    }
    if (typeof window !== 'undefined') {
      session.onPageHide = () => {
        if (current === session) cancel();
      };
      try {
        window.addEventListener('pagehide', session.onPageHide);
      } catch (_) {
        session.onPageHide = null;
      }
    }

    emitStatus(session, STATUS_LISTENING);
    if (!session.alive || current !== session) return Promise.resolve(false);

    try {
      session.context = new AudioCtor();
    } catch (_) {
      return Promise.resolve(finishWithError(session, ERR_UNAVAILABLE));
    }

    const mediaPromise = (async () => {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: { ideal: 1 },
            echoCancellation: { ideal: true },
            noiseSuppression: { ideal: true },
            autoGainControl: { ideal: true },
          },
          video: false,
        });
      } catch (err) {
        if (!session.alive || current !== session) return false;
        return finishWithError(session, mediaErrorMessage(err));
      }

      if (!session.alive || current !== session) {
        stopStream(stream);
        return false;
      }
      return initialize(session, stream);
    })();

    return mediaPromise.catch(() => {
      if (session.alive && current === session) {
        return finishWithError(session, '无法启动麦克风，请检查设备与权限');
      }
      return false;
    });
  }

  return {
    start,
    stop,
    cancel,
    get busy() { return !!(current && current.alive) },
    get active() {
      return !!(current && current.alive && (current.phase === 'requesting' || current.phase === 'recording'));
    },
  };
}

export default createRecorder;
