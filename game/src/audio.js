// Synthesised sound effects, WebAudio only, no audio files: a scan ping, a discovery chord,
// a scoop blip, a dock chime and a low-fuel warning. The context is created on the first user
// gesture, so a page that only stages a screenshot stays silent.

export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context === null) {
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        context = new AudioContext();
      } catch {
        context = null;
      }
    }
    if (context !== null && context.state === 'suspended') context.resume();
    return context;
  }

  function tone(frequency, duration, type, gainValue, slideTo) {
    const audio = ensure();
    if (audio === null || muted) return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, audio.currentTime);
    if (slideTo !== undefined) oscillator.frequency.exponentialRampToValueAtTime(slideTo, audio.currentTime + duration);
    gain.gain.setValueAtTime(gainValue, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + duration);
  }

  return {
    /** Call from any user gesture so later sounds are allowed to play. */
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    playScan() {
      tone(880, 0.35, 'sine', 0.12, 1760);
    },
    playDiscover() {
      tone(523, 0.5, 'triangle', 0.14);
      setTimeout(() => tone(659, 0.5, 'triangle', 0.14), 90);
      setTimeout(() => tone(784, 0.7, 'triangle', 0.16), 180);
    },
    playCollect() {
      tone(1320, 0.12, 'square', 0.05, 990);
    },
    playHarvest() {
      tone(440, 0.08, 'square', 0.04, 330);
    },
    playDock() {
      tone(392, 0.3, 'sine', 0.12);
      setTimeout(() => tone(523, 0.4, 'sine', 0.12), 120);
    },
    playWarning() {
      tone(220, 0.25, 'sawtooth', 0.07, 180);
    },
    playClick() {
      tone(660, 0.07, 'sine', 0.08);
    },
  };
}
