// The wizard's voice (browser speech, no server) and listening for your spoken commands.
import { duck, mumble, speech, speechReady } from './sound.js';
import { VOICE, VOICE_V } from './voicelines.js';
const has = 'speechSynthesis' in window; let voices = [], chosen = null, endT = 0, token = 0, stopM = null;
export const mouth = { v: 0, on: false }; // drives the wizard's jaw
// best voices first: natural-sounding older British men, then any good English man
const RANK = [[/ryan.*natural|thomas.*natural/i, 100], [/natural.*(united kingdom|en-GB)/i, 80], [/(guy|christopher|eric|roger|steffan|andrew|brian).*(natural|online)/i, 90], [/google uk english male/i, 85], [/(daniel|arthur|oliver|george).*(premium|enhanced)/i, 84], [/\bgeorge\b/i, 70], [/\b(daniel|arthur|ryan)\b/i, 66], [/\b(james|mark|david|guy)\b/i, 55], [/\bmale\b/i, 50]];
export const list = () => voices; const score = v => (RANK.find(([re]) => re.test(v.name))?.[1] ?? 10) + (/en[-_]GB/i.test(v.lang) ? 8 : 0) - (/female|zira|hazel|susan|libby|sonia|jenny|aria|samantha/i.test(v.name) ? 30 : 0);
const load = () => { voices = has ? speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a)) : []; api.onVoices?.(); }; const api = { onVoices: null }; export const voiceApi = api; if (has) { speechSynthesis.onvoiceschanged = load; load(); }
export const choose = name => { chosen = name; };
const voice = () => voices.find(v => v.name === chosen) ?? voices[0] ?? null;
// must be called from a click once: some browsers keep speech locked until then
export function unlock() { if (!has) return; load(); try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); speechSynthesis.resume(); } catch { } }
export const speaking = () => mouth.on || performance.now() - endT < 600;
export function hush() { token++; stopM?.(); stopM = null; recorded = false; if (has) speechSynthesis.cancel(); mouth.on = false; duck(false); }
// speaks sentence by sentence with small pauses, like an old man thinking
export function say(text, done) {
  hush(); const me = token, parts = text.match(/[^.!?]+[.!?]*/g).map(s => s.trim()).filter(Boolean); mouth.on = true; duck(true); let i = 0; const fin = () => { if (me !== token) return; mouth.on = false; endT = performance.now(); duck(false); done(); };
  // the recorded wizard first; browser speech is only a spare
  const file = chosen ? null : VOICE[text]; if (file && speechReady()) { stopM = speech(new URL(`../assets/voice/${file}.ogg?v=${VOICE_V}`, import.meta.url).href, v => { heardLevel = v; recorded = true; }, () => { recorded = false; fin(); }, () => { recorded = false; stopM = null; spoken(); }); return; }
  spoken(); function spoken() {
  const babble = from => { stopM = mumble(parts.slice(from).join(' '), fin); }; if (!has || !voices.length) { setTimeout(() => me === token && babble(0), 30); return; }
  const next = () => { if (me !== token) return; if (i >= parts.length) { fin(); return; } const s = parts[i++], u = new SpeechSynthesisUtterance(s), v = voice(), nat = /natural|online|google/i.test(v?.name ?? ''); if (v) { u.voice = v; u.lang = v.lang; } u.pitch = (nat ? 0.92 : 0.86) + (/[!]$/.test(s) ? 0.08 : /[?]$/.test(s) ? 0.12 : 0) + Math.random() * 0.05; u.rate = (nat ? 0.92 : 0.88) + (/!$/.test(s) ? 0.06 : 0); u.volume = 1;
    let began = false, over = false; const go = () => { if (over || me !== token) return; over = true; setTimeout(next, /\.\.\.$/.test(s) ? 650 : 480); }; u.onstart = () => { began = true; }; u.onboundary = () => { mouth.v = 1; }; u.onend = go; u.onerror = () => { if (!began && !over && me === token) { over = true; babble(i - 1); } else go(); };
    setTimeout(() => { if (!began && !over && me === token) { over = true; speechSynthesis.cancel(); babble(i - 1); } }, 2600); setTimeout(go, 4000 + s.length * 130); window.__utter = u; speechSynthesis.speak(u); speechSynthesis.resume(); };
  setTimeout(next, 80); // Chrome drops a line spoken right after cancel()
  }
}
let heardLevel = 0, recorded = false, mt = 0; export function mouthTick(dt) { mt += dt; const w = mouth.on && recorded ? heardLevel : mouth.on ? 0.25 + 0.75 * Math.abs(Math.sin(mt * 9.5) * Math.sin(mt * 5.7 + 1)) : 0; mouth.v += (w - mouth.v) * (1 - Math.exp(-dt * 15)); return mouth.v; }

// ---------- listening ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition; export const canListen = !!SR; let rec = null, want = false, fails = 0; export const ears = { on: false, blocked: false };
// how far apart two words sound (letters to change), so "loomy" still means Lumi
export function near(a, b) { if (a === b) return 0; const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9; let p = Array.from({ length: n + 1 }, (_, i) => i); for (let i = 1; i <= m; i++) { const q = [i]; for (let j = 1; j <= n; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[n]; }
const LEX = { vex: ['vex', 'vax', 'vecs', 'vix', 'vicks', 'wex', 'flex', 'vegas', 'backs', 'vexed', 'becks', 'fax', 'vets'], lumi: ['lumi', 'lumy', 'loomy', 'lumie', 'lomi', 'loomie', 'looney', 'lume', 'lummy', 'lumen', 'lou', 'loomi', 'roomy', 'illumi', 'blooming'], come: ['come', 'calm', 'cum', 'here', 'summon', 'comes', 'call', 'came', 'arise'], attack: ['attack', 'attach', 'tack', 'attacks', 'attacked', 'hit', 'strike', 'fight', 'kill', 'shoot'], leave: ['leave', 'fly', 'flight', 'away', 'bye', 'goodbye', 'rest', 'back'], ultimate: ['ultimate', 'ultra', 'ulti', 'ultimately', 'ultimates', 'special'], map: ['map', 'maps', 'mat', 'nap'], pause: ['pause', 'paws', 'stop', 'wait', 'pose', 'paused'], resume: ['resume', 'continue', 'play', 'unpause', 'go'], fire: ['fire', 'fired', 'fires', 'fier', 'fyre', 'higher', 'flyer', 'wire', 'flame'], calibrate: ['calibrate', 'recalibrate', 'calibration', 'center', 'centre'], help: ['help', 'advice'], wizard: ['wizard', 'repeat'] };
export function parse(s) { const w = s.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean), hit = new Set(); for (const x of w) for (const [k, L] of Object.entries(LEX)) if (L.includes(x) || (k.length > 4 && x.length > 4 && near(x, k) <= 1)) hit.add(k); return hit; }
export function listen(onText) {
  if (!SR) return false; want = true; if (rec) return true; rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 3; rec.lang = 'en-US'; const used = new Map();
  rec.onstart = () => { ears.on = true; used.clear(); }; rec.onresult = e => { fails = 0; if (speaking()) { for (let i = e.resultIndex; i < e.results.length; i++) used.set(i, 'skip'); return; } // he hears himself: ignore
    for (let i = e.resultIndex; i < e.results.length; i++) { if (used.get(i) === 'skip') { if (e.results[i].isFinal) used.delete(i); continue; } const r = e.results[i], alts = Array.from(r, a => a.transcript), did = used.get(i) ?? ''; // act on early guesses too, so commands feel instant
      for (const a of alts) { const got = onText(a, r.isFinal, did); if (got) { used.set(i, got); break; } } } };
  rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { want = false; ears.blocked = true; } }; rec.onend = () => { ears.on = false; if (want) setTimeout(() => { try { rec.start(); } catch { } }, Math.min(4000, 150 * 2 ** Math.min(5, fails++))); }; try { rec.start(); } catch { } return true;
}
