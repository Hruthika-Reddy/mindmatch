let context: AudioContext | undefined;
const audio = () => (context ??= new AudioContext());

/** Two soft notes when focus time starts or ends */
export function chime() {
  const ctx = audio();
  [523, 784].forEach((frequency, i) => {
    const note = ctx.createOscillator(), volume = ctx.createGain(), at = ctx.currentTime + i * 0.22;
    note.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.18, at + 0.03);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
    note.connect(volume).connect(ctx.destination);
    note.start(at);
    note.stop(at + 1);
  });
}

/** Steady low noise, like distant rain, to cover other sounds. Returns a function that stops it. */
export function startNoise() {
  const ctx = audio();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 3;
  }
  // Fade the join, so the loop doesn't click
  const fade = ctx.sampleRate / 4;
  for (let i = 0; i < fade; i++) data[data.length - fade + i] = data[data.length - fade + i] * (1 - i / fade) + data[i] * (i / fade);
  const source = ctx.createBufferSource(), volume = ctx.createGain();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = 0.25;
  volume.gain.value = 0.35;
  source.connect(volume).connect(ctx.destination);
  source.start();
  return () => source.stop();
}
