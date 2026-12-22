// Background thread that renders the audio samples, so the game never stalls on them. Gets a list of [kind, name, i], sends back [key, samples].
import { renderSample } from './audio.js';
onmessage = ({ data }) => { for (const [k, n, i] of data) { let d = null; try { d = renderSample(k, n, i); } catch (e) { console.warn('audio sample', n, e.message); } postMessage([k + n + i, d], d ? [d.buffer] : []); } postMessage(null); };
