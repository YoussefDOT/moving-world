// Small weather, asked for by ctx.life now and then: a gust, a single cloud passing over, a short shower while the sun shines, a wisp of mist.
// Sound and animals read ctx.weather { rain, gust, shade, wisp }, all 0..1. Event 'weather' { id, dur, bearing } when one starts.
const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
/** 0 -> 1 -> 0 over a life of dur seconds, with its own rise and fall. */
const arc = (t, dur, rise, fall) => ease(t / rise) * ease((dur - t) / fall);
const DUR = { gust: 16, cloudshadow: 40, sunshower: 75, wisp: 22 };

export function createWeather(ctx, { S, air, zone, mood }) {
  const { u, field } = ctx, W = ctx.weather = { rain: 0, gust: 0, shade: 0, wisp: 0 }, run = new Map(), cloud = { x: 0, z: 0, dx: 0, dz: 0 }; let joined = false, wet = 0, drops = 0;
  const outside = () => zone.kind !== 'house' && zone.kind !== 'tower' && zone.kind !== 'mine' && zone.kind !== 'cave' && !(ctx.water?.eyeOver < 0);
  function start(id, bearing = 0, told = false) {
    if (!told && ctx.net?.ready && !ctx.net.host) return false;                      // in company there is one sky, and the host's machine rolls the dice
    if (run.has(id) || !told && !outside()) return false; const p = u.walker.value, d = ctx.wind?.dir?.() ?? { dx: .8, dz: .6 };
    if (id === 'cloudshadow') { if (mood.shadow < .2) return false; cloud.dx = d.dx; cloud.dz = d.dz; const side = 40 * Math.sign(bearing || 1); cloud.x = p.x - d.dx * 230 - d.dz * side; cloud.z = p.z - d.dz * 230 + d.dx * side; }
    if (id === 'sunshower' && run.has('cloudshadow')) return false;
    run.set(id, 0); ctx.events?.emit('weather', { id, dur: DUR[id], bearing, told }); return true;
  }
  function update(dt) {
    if (!joined && ctx.life?.on) { joined = true; for (const id in DUR) ctx.life.on(id, (b) => start(id, b)); }
    for (const [id, t] of run) { const n = t + dt; if (n >= DUR[id]) run.delete(id); else run.set(id, n); }
    const T = (id) => run.get(id);
    W.gust = run.has('gust') ? arc(Math.max(0, T('gust') - 1.5), DUR.gust - 1.5, 3.5, 7) : 0;
    W.shade = run.has('cloudshadow') ? arc(T('cloudshadow'), DUR.cloudshadow, 5, 6) : 0;
    W.rain = run.has('sunshower') ? arc(T('sunshower'), DUR.sunshower, 10, 18) : 0;
    W.wisp = run.has('wisp') ? arc(T('wisp'), DUR.wisp, 7, 9) : 0;
    if (ctx.wind?.boost) ctx.wind.boost.value = W.gust * .6;
    if (W.shade > 0) { cloud.x += cloud.dx * 11.5 * dt; cloud.z += cloud.dz * 11.5 * dt; } S.pass.value.set(cloud.x, cloud.z, 1 / 120, W.shade * .62);
    air.F.roll.value.w = 1 + W.wisp * 1.6;
    // the ground takes the rain up in a minute and gives it back over several
    const p = u.walker.value, under = field.canopy ? Math.min(1, field.canopy(p.x, p.z)) : 0; wet = Math.max(0, Math.min(.82, wet + (W.rain > .05 ? W.rain * dt / 38 : -dt / 260))); u.wetness.value = wet; mood.rain = W.rain * (1 - .6 * under);
    // rings on nearby water
    if (W.rain > .05 && ctx.water?.disturb && ctx.water.wetNear) { drops += dt * 34 * W.rain; while (drops > 1) { drops -= 1; const a = Math.random() * 6.2832, r = 1 + 9 * Math.sqrt(Math.random()), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (field.water(x, z)) ctx.water.disturb(x, z, .05, .012); } }
  }
  ctx.startWeather = start; return { start, update, state: W };
}
