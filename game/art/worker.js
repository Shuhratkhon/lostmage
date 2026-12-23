// background worker: sculpts creatures and paints textures, sends finished arrays back
import { build } from './sculpt.js';
import { DEFS } from './defs.js';
import { detail, ground } from './texgen.js';
import { bakeRows, shade } from './land.js';
import * as plants from './plants.js';
onmessage = e => {
  const { id, job, name } = e.data, t = performance.now();
  try {
    let r, bufs;
    if (job === 'sculpt') { const [n, lod] = name.split("@"); r = build(DEFS[n](), +(lod ?? 1)); bufs = [r.body, r.hair].filter(Boolean).flatMap(g => Object.values(g).map(a => a.buffer)); }
    else if (job === 'detail') { r = { data: detail() }; bufs = [r.data.buffer]; }
    else if (job === 'land') { r = bakeRows(name[0], name[1]); bufs = [r.H.buffer]; }
    else if (job === 'shade') { r = shade(name.H, name.sun); bufs = [r.A.buffer, r.M.buffer]; }
    else if (job === 'plant') { r = plants[name[0]](...name.slice(1)); bufs = [r.trunk, r.leaves, r.moss].filter(Boolean).flatMap(g => Object.values(g).map(a => a.buffer)); }
    else { r = ground(name); bufs = [r.A.buffer, r.N.buffer]; }
    r.ms = Math.round(performance.now() - t);
    postMessage({ id, r }, bufs);
  } catch (err) { postMessage({ id, error: err.stack || String(err) }); }
};
