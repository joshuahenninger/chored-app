const MUTED = 'chored.muted';
/** A rising chord, as frequencies. */
const NOTES = [784, 988, 1175, 1568];

let audio: AudioContext | undefined;

// Browsers allow sound only after someone touches the page, and coins often land without a touch.
document.addEventListener('pointerdown', () => {
	audio ??= new AudioContext();
	void audio.resume();
});

export const isMuted = () => localStorage.getItem(MUTED) === 'yes';
export const setMuted = (muted: boolean) => localStorage.setItem(MUTED, muted ? 'yes' : 'no');

/** Plays the sound of coins landing, unless this device is muted or can't yet. */
export function playCoins(): void {
	if (isMuted() || audio?.state !== 'running') return;
	for (const [index, frequency] of NOTES.entries()) {
		const start = audio.currentTime + index * 0.09;
		const volume = audio.createGain();
		volume.gain.setValueAtTime(0.18, start);
		volume.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
		const note = audio.createOscillator();
		note.type = 'triangle';
		note.frequency.value = frequency;
		note.connect(volume).connect(audio.destination);
		note.start(start);
		note.stop(start + 0.5);
	}
}
