// Client-side gentle traditional Vietnamese pentatonic (Ngũ Cung) underscore preview
export class FolkMusicPreview {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private gainNode: GainNode | null = null;
  private step = 0;

  private readonly scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
  private readonly pattern = [0, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 0, 4, 5, 7, 5];

  start(volume = 0.22) {
    this.stop();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.gainNode = this.ctx.createGain();
    this.gainNode.gain.value = Math.max(0, Math.min(0.4, volume * 0.45));
    this.gainNode.connect(this.ctx.destination);
    this.step = 0;

    const triggerNote = () => {
      if (!this.ctx || !this.gainNode) return;
      const now = this.ctx.currentTime;
      const freq = this.scale[this.pattern[this.step % this.pattern.length]];
      this.step++;

      const osc = this.ctx.createOscillator();
      const noteGain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      noteGain.gain.setValueAtTime(0.001, now);
      noteGain.gain.linearRampToValueAtTime(0.28, now + 0.015);
      noteGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      osc.connect(noteGain);
      noteGain.connect(this.gainNode);
      osc.start(now);
      osc.stop(now + 0.37);
    };

    triggerNote();
    this.timer = window.setInterval(triggerNote, 380);
  }

  setVolume(volume: number) {
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setValueAtTime(Math.max(0, Math.min(0.4, volume * 0.45)), this.ctx.currentTime);
    }
  }

  stop() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.gainNode = null;
  }
}
