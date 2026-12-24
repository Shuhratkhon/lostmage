// Understands what you mean, not only fixed commands: "give ult vex", "super attack vex", "vex and lumi, use your ultimates", "lumi heal me".
// Every word gets a meaning (many ways to say it, and words the speech recognition often hears instead). Then each action is given to the pet
// it belongs to. No server: it is a small set of rules. A sure word (2) counts always, an unsure one (1) only next to a sure one.
const W = s => s.split(' ');
const PET = {
  vex: [W('vex vexx vexs vecs vax vix wex vexed vexing becks vecks veks vek'), W('vets vicks wax fax facts flex vegas backs necks next rex max mex tex text fix vac vacs wex beck bex pex hex ex x fex weeks wicks vest west vexus vexes lex')],
  lumi: [W('lumi lumie lumy lummy loomi loomy loomie lomi lumis lumia lumiere illumi lumo lumee'), W('looney lume lumen lou louis luma luna lucy roomy blooming lemme lumber loom lum lumpy limi limmy yumi rumi newmy zoomy louie boomy gloomy blumi plumy')],
};
const BOTH = W('both everyone everybody pets guys dragons buddies friends together');
const ACT = {
  ult: [W('ultimate ultimates ultimately ultimatum ult ults ulti ultis ultra ulty olt ulted ulting super superattack special finisher bloom orb nuke mega burst strongest supreme heal heals healing healed health cure'), W('alt old all adult vault bolt hold salt halt altar alter result culture cult out sold olds alts power powerful ultima multi help save shield protect')],
  attack: [W('attack attacks attacked attacking hit hits strike strikes fight fights fighting kill kills shoot shoots shooting shot destroy beat smash blast bite hurt damage punch crush burn'), W('attach attached attacker tack tacks attic a-tack get target hid heat hate feed kid shut suit chute sheet fire aim')],
  come: [W('come comes coming came summon summons summoned call calling appear arise spawn join arrive bring brings'), W('calm cum here kong some summer coal need want wake rise common')],
  leave: [W('leave leaves leaving away bye goodbye dismiss retreat escape flee disappear unsummon vanish'), W('fly flight flying flies fry rest back hide home sleep off live lift buy go run safe')],
};
const SYS = {
  map: [W('map maps'), W('mat nap mapped')], pause: [W('pause paused unpaws'), W('paws stop wait pose freeze break pos')], resume: [W('resume unpause continue'), W('play go start back')],
  calibrate: [W('calibrate recalibrate calibration calibrated recalibration'), W('center centre')], help: [W('help advice hint'), []], wizard: [W('wizard repeat'), W('again')],
};
// phrases of more words become one word first
const PHRASES = [
  [/\b(come on|come one|okay|ok|please|hey|yo|now)\b/g, ' '], [/\b(super|big|biggest|strong|strongest|special|ultimate|ultra|mega|power|powerful|full power|final|best|ulti?)\s+(attack|attacks|move|power|skill|ability|spell|shot|hit|strike)\b/g, ' ultimate '],
  [/\b(void orb|limit break|full power|all your power|everything you(?: have|ve)? got|go all out|big one)\b/g, ' ultimate '], [/\b(all|old|alt|ultra|ulta|alter)\s+(t|tea|tee|to me|timid|it|the mate|mate|tim it|tomato|team)\b/g, ' ultimate '], [/\bul(?:ti)?\s*ti?mate?\b/g, ' ultimate '],
  [/\b(come|get|fly|go)\s+(back\s+)?(to me|here|over here|back here)\b/g, ' summon '], [/\bcome\s+back\b/g, ' summon '], [/\b(i choose you|i need you|where are you|show up|wake up|come out|bring back|bring (?:him|her|me) back)\b/g, ' summon '],
  [/\b(go|fly|get|run|move|back|stay)\s+(back|away|home|off|out|up|to sleep|to bed|to rest)\b/g, ' leave '], [/\b(take a rest|take a break|have a rest|good bye|see you|be safe)\b/g, ' leave '],
  [/\b(get|take|go for|go get|deal with|finish)\s+(him|her|it|them|that|this|em)\b/g, ' attack '], [/\bbring (vex|lumi) back\b/g, ' summon $1 '], [/\b(fire at|blow (him|her|it|them|that) up|blow up|get rid of|take (him|her|it|them) (down|out))\b/g, ' attack '], [/\bone two\b/g, ' '], [/\b(lou|blue|loo|lu|new|you|do|who|room|zoom)\s+(me|mi|mee|mean)\b/g, ' lumi? '], [/\b(ve|we|the|v|vee)\s+(ex|x|ax|eggs)\b/g, ' vex '],
];
const NOT = W('dont not never cant cannot shouldnt no quit without');
// letters to change to turn one word into the other
export function near(a, b) { if (a === b) return 0; const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9; let p = Array.from({ length: n + 1 }, (_, i) => i); for (let i = 1; i <= m; i++) { const q = [i]; for (let j = 1; j <= n; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[n]; }
const index = o => { const M = new Map(); for (const [k, [sure, maybe]] of Object.entries(o)) { for (const w of maybe) if (!M.has(w) || M.get(w)[1] < 1) M.set(w, [k, 1]); for (const w of sure) M.set(w, [k, 2]); } return M; }, iPet = index(PET), iAct = index(ACT), iSys = index(SYS), LONG = [...iAct].filter(([w, [, s]]) => s === 2 && w.length > 5);
const sound = w => w.replace(/^(wh|w|v|f)/, 'V').replace(/x/g, 'ks').replace(/ck|c|q/g, 'k').replace(/[aeiouyh]/g, '').replace(/z/g, 's').replace(/(.)\1+/g, '$1'); // how it sounds, without the vowels
function pet(w) { if (w === 'lumi?') return ['lumi', 1]; const p = iPet.get(w); if (p) return p; if (/^[vwf]/.test(w) && sound(w) === 'Vks') return ['vex', 1]; if (/^l/.test(w) && w.length < 7 && /[iey]$/.test(w) && sound(w) === 'lm') return ['lumi', 1]; return null; }
function act(w) { const a = iAct.get(w); if (a) return a; if (w.length > 5) for (const [q, [k]] of LONG) if (near(w, q) <= (q.length > 7 ? 2 : 1)) return [k, 1.5]; return null; }

// one guess of the speech recognition -> { acts: [{ pet, act, n }], sys, score }. ctx: final (you stopped talking), here / ready / own (pets), paused
export function read(text, ctx = {}) {
  let s = ' ' + text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z ]/g, ' ') + ' '; for (const [re, to] of PHRASES) s = s.replace(re, to); const w = s.split(/\s+/).filter(Boolean), names = [], acts = []; let no = -9;
  w.forEach((x, i) => {
    if (NOT.includes(x) || x === 'stop' && w.length > 1) { no = i; return; } if (BOTH.includes(x)) { names.push({ i, k: 'vex', s: 2 }, { i, k: 'lumi', s: 2 }); return; } const p = pet(x), a = act(x);
    if (p && !(a && a[1] > p[1])) names.push({ i, k: p[0], s: p[1] }); else if (a) acts.push({ i, k: a[0], s: a[1], no: i - no < 4 });
  });
  const sureN = names.some(n => n.s === 2), sureA = acts.some(a => a.s >= 1.5), short = w.length <= 5; let N = names.filter(n => n.s === 2 || sureA && !sureN), A = acts.filter(a => a.s >= 1.5 || sureN); if (A.some(a => a.s >= 1.5)) A = A.filter(a => a.s >= 1.5); // unsure words only when there is nothing better
  const out = [], put = (p, a, sc) => { const o = out.find(q => q.pet === p && q.act === a.k); if (o) o.n++; else out.push({ pet: p, act: a.k, n: 1, s: sc }); };
  if (N.length && A.length) {
    // each action goes to the nearest name; the first word tells the order you speak in ("vex attack, lumi heal" or "attack vex, heal lumi")
    const nameFirst = N[0].i < A[0].i, given = new Map(); for (const a of A) { if (!ctx.final && !nameFirst && a.i > N.at(-1).i) continue; /* "attack vex heal...": wait for the name that follows */ let best = null, bd = 99; for (const n of N) { const d = Math.abs(n.i - a.i) + ((n.i < a.i) === nameFirst ? 0 : 0.5); if (d < bd) { bd = d; best = n; } } for (const n of N) if (n === best || n.i === best.i) { if (!given.has(n)) given.set(n, []); given.get(n).push(a); } }
    const has = k => N.some(n => n.k === k && given.has(n)); for (const n of N) { if (!given.has(n) && !has(n.k) && (ctx.final || n.i < A.at(-1).i)) { const o = N.filter(q => given.has(q)).sort((x, y) => Math.abs(x.i - n.i) - Math.abs(y.i - n.i))[0]; if (o) given.set(n, given.get(o)); } } // "ult vex and lumi": both
    for (const [n, L] of given) for (const a of L) if (!a.no) put(n.k, a, n.s + a.s);
  } else if (A.length && !N.length && ctx.final && short) { // no name: the pet that fits
    const a = A.find(q => q.s === 2 && !q.no), here = ctx.here ?? [], own = ctx.own ?? []; if (a) { const heal = /\b(heal|heals|healing|health|cure|bloom)\b/.test(s), pool = a.k === 'come' ? own.filter(k => !here.includes(k)) : here, ready = pool.filter(k => ctx.ready?.includes(k)); for (const k of heal ? ['lumi'] : a.k === 'ult' && ready.length ? ready : pool) if (own.includes(k)) put(k, a, 1.5); }
  } else if (sureN && !A.length && ctx.final && w.length <= 3 && no < 0) for (const n of N) if (ctx.own?.includes(n.k) && !ctx.here?.includes(n.k)) put(n.k, { k: 'come' }, 1.5); // only the name: you call it
  for (const o of out) if (o.act === 'come' && out.some(q => q.pet === o.pet && q !== o && q.act !== 'leave')) o.act = 'skip'; // "come vex and attack": the attack already calls it
  const acts2 = out.filter(o => o.act !== 'skip'); let sys = null; if (!acts2.length && !sureN) for (const x of w) { const q = iSys.get(x); if (!q || NOT.some(n => w.includes(n))) continue; if (q[1] === 2 || short && w.length <= 3 && ctx.final) if (q[0] !== 'resume' || ctx.paused) { sys = q[0]; break; } }
  if (!acts2.length && !sureN && !sys) { if (/\bwhere am i\b/.test(s)) sys = 'map'; else if (/\b(what did you say|say (it|that) again|one more time)\b/.test(s)) sys = 'wizard'; else if (/\bwhat (do|should|can) i do\b/.test(s)) sys = 'help'; else if (ctx.paused && /\b(go on|keep going|lets go)\b/.test(s)) sys = 'resume'; }
  return { acts: acts2, sys, score: acts2.reduce((q, o) => Math.max(q, o.s), 0) + acts2.length * 0.1 || (sys ? 1.4 : 0) };
}
// the speech recognition gives several guesses: take the one that makes the most sense
export function understand(texts, ctx) { let best = null; for (const t of texts) { const r = read(t, ctx); if (r.score && (!best || r.score > best.score + 0.4)) best = { ...r, text: t }; } return best; }
