const MODES = ['off', 'musicbox', 'ocean'];
const FADE = .25;
// A pentatonic phrase with a little space between the two answers.
const MELODY = [
  [72, .48], [76, .48], [79, .78], [81, .48], [79, .48], [74, 1.25],
  [76, .48], [79, .48], [84, .78], [81, .48], [76, .48], [72, 1.55],
];

export function nextAudioMode(mode) {
  return MODES[(MODES.indexOf(mode) + 1) % MODES.length];
}

function makeTrack(context, mode, phrase) {
  const now = context.currentTime;
  const bus = context.createGain();
  bus.gain.setValueAtTime(0, now);
  bus.gain.linearRampToValueAtTime(1, now + FADE);
  bus.connect(context.destination);
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = mode === 'ocean' ? 660 : 1900;
  filter.Q.value = .55;
  filter.connect(bus);
  const sources = new Set();

  function startSource(source, destination, start, end, envelope) {
    sources.add(source);
    source.connect(destination);
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
      envelope?.disconnect();
    };
    source.start(start);
    if (end != null) source.stop(end);
  }

  function tone(type, frequency, volume, start, duration) {
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + .025);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    envelope.connect(filter);
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    startSource(oscillator, envelope, start, start + duration + .01, envelope);
  }

  let nextNote = now + .05;
  let swell;
  if (mode === 'ocean') {
    const buffer = context.createBuffer(1, Math.round(context.sampleRate * 3.5), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
    swell = context.createGain();
    swell.gain.value = .21;
    swell.connect(filter);
    const tide = context.createBufferSource();
    tide.buffer = buffer;
    tide.loop = true;
    startSource(tide, swell, now);
    const lfo = context.createOscillator();
    lfo.frequency.value = .105;
    const depth = context.createGain();
    depth.gain.value = .14;
    depth.connect(swell.gain);
    startSource(lfo, depth, now, null, depth);
    nextNote = now + 2.3;
  }

  function schedule() {
    const cursor = context.currentTime;
    // After background timer throttling, continue the phrase without catching up missed notes.
    nextNote = Math.max(nextNote, cursor + .012);
    while (nextNote < cursor + .42) {
      if (mode === 'musicbox') {
        const [pitch, spacing] = MELODY[phrase.index++ % MELODY.length];
        const hz = 440 * 2 ** ((pitch - 69) / 12);
        tone('triangle', hz, .105, nextNote, 1.18);
        tone('sine', hz * 2, .024, nextNote, .58);
        nextNote += spacing;
      } else {
        const hz = [523.25, 659.25, 783.99][Math.floor(Math.random() * 3)];
        tone('sine', hz, .055, nextNote, 1.7);
        tone('sine', hz * 1.5, .018, nextNote + .13, 1.25);
        nextNote += 6 + Math.random() * 5;
      }
    }
  }
  schedule();
  const timer = setInterval(schedule, 180);
  return {
    mode,
    fadeOut() {
      clearInterval(timer);
      const end = context.currentTime + FADE;
      const gain = bus.gain;
      if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(context.currentTime);
      else {
        gain.cancelScheduledValues(context.currentTime);
        gain.setValueAtTime(Math.min(1, (context.currentTime - now) / FADE), context.currentTime);
      }
      gain.linearRampToValueAtTime(0, end);
      for (const source of sources) {
        // A scheduled note may finish before its ended event removes it from this set.
        try { source.stop(end); } catch {}
      }
      setTimeout(() => {
        bus.disconnect();
        filter.disconnect();
        swell?.disconnect();
      }, FADE * 1000 + 30);
    },
  };
}

export function createLivingAudio({
  AudioContext: Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext,
  onChange = () => {},
} = {}) {
  let mode = 'off', active = false, context, track, sleepTimer;
  const phrase = { index: 0 };
  function snapshot() {
    return { mode, active, playing: Boolean(track && context?.state === 'running') };
  }
  const notify = () => onChange(snapshot());
  function sync() {
    clearTimeout(sleepTimer);
    if (track && (!active || track.mode !== mode)) {
      track.fadeOut();
      track = null;
    }
    if (context) {
      if (active && mode !== 'off') {
        track ??= makeTrack(context, mode, phrase);
        // Queue resume even if a preceding suspend is still being committed.
        context.resume().then(notify, notify);
      } else {
        sleepTimer = setTimeout(() => {
          if (!active || mode === 'off') context.suspend().catch(notify);
        }, FADE * 1000 + 40);
      }
    }
    notify();
    return snapshot();
  }
  function setActive(value) {
    if (active === Boolean(value)) return snapshot();
    active = Boolean(value);
    return sync();
  }
  // Called synchronously by a phonograph or journal gesture. Navigation,
  // restore, and the animation loop can only change the active-room gate.
  function unlock() {
    if (!context && Audio) {
      try {
        context = new Audio();
        context.addEventListener('statechange', notify);
      } catch {
        context = null;
      }
    }
    if (context) {
      context.resume().catch(notify);
      if (!active || mode === 'off') sync();
    }
  }
  function setMode(value) {
    if (!MODES.includes(value)) return snapshot();
    mode = value;
    if (mode !== 'off' && !context) unlock();
    return sync();
  }
  return { unlock, setMode, cycle: () => setMode(nextAudioMode(mode)), setActive, snapshot };
}
