// quiet.js - when small things happen, and when a stone may be read. Engine-free, all time in seconds.
const store = { get: ( k, d ) => { try { return JSON.parse( globalThis.localStorage?.getItem( k ) ) ?? d; } catch { return d; } }, set: ( k, v ) => { try { globalThis.localStorage?.setItem( k, JSON.stringify( v ) ); } catch {} } };

export class Quiet { // at most one delight at a time, long empty gaps, nothing repeats soon, nothing starts in the middle of the frame
	constructor( events, { rand = Math.random, gap = [ 45, 95 ], seatedGap = [ 22, 50 ], memory = 'mw.delights' } = {} ) {
		Object.assign( this, { events, rand, gap, seatedGap, memory } ); this.seen = store.get( memory, {} ); this.last = new Map(); this.t = 0; this.next = 25; this.live = null; this.seatT = 0; }
	// ctx: { biome, x, z, speed, seated, turnRate (rad/s), looking: 0..1 (caption on screen) , dayside }
	update( dt, ctx ) {
		this.t += dt; this.seatT = ctx.seated ? this.seatT + dt : 0;
		if ( this.live ) { this.live.age += dt; if ( this.live.age < this.live.e.dur ) return null; this.live = null; this.next = this.t + this.span( ctx ); return null; }
		if ( ctx.seated && ! this.wasSeated ) this.next = Math.min( this.next, this.t + 12 + 10 * this.rand() ); this.wasSeated = ctx.seated;
		if ( this.t < this.next || ctx.turnRate > .6 || ctx.reading ) return null;
		const pool = this.events.map( e => [ e, this.weight( e, ctx ) ] ).filter( p => p[ 1 ] > 0 ); if ( ! pool.length ) { this.next = this.t + 6; return null; }
		let r = this.rand() * pool.reduce( ( s, p ) => s + p[ 1 ], 0 ), pick = pool[ 0 ][ 0 ]; for ( const [ e, w ] of pool ) if ( ( r -= w ) <= 0 ) { pick = e; break; }
		this.last.set( pick.id, this.t ); this.seen[ pick.id ] = ( this.seen[ pick.id ] ?? 0 ) + 1; store.set( this.memory, this.seen ); this.live = { e: pick, age: 0 };
		return { id: pick.id, bearing: ( this.rand() < .5 ? - 1 : 1 ) * ( 22 + 14 * this.rand() ) }; }                    // degrees off the view axis: caught by the corner of the eye
	span( ctx ) { const [ a, b ] = ctx.seated ? this.seatedGap : this.gap; return a + ( b - a ) * this.rand(); }
	weight( e, c ) {
		if ( e.biomes && ! e.biomes.includes( c.biome ) ) return 0; if ( e.seated && this.seatT < e.seated ) return 0; if ( e.maxSpeed != null && c.speed > e.maxSpeed ) return 0;
		if ( e.at && Math.hypot( c.x - e.at[ 0 ], c.z - e.at[ 1 ] ) > e.at[ 2 ] ) return 0; if ( e.once && this.seen[ e.id ] ) return 0;
		const ago = this.t - ( this.last.get( e.id ) ?? - 1e9 ); if ( ago < ( e.cool ?? 480 ) ) return 0;
		return ( e.w ?? 1 ) / ( 1 + ( this.seen[ e.id ] ?? 0 ) * .5 ) * ( e.at ? 4 : 1 ); } }                              // new things first, placed things first

export class StoneReader { // no key, no prompt: stand still in front of a stone and the words come
	constructor( { reach = 3, cone = 16, dwell = 1.5 } = {} ) { Object.assign( this, { reach, cone, dwell, t: 0, cur: null, alpha: 0, hold: 0 } ); }
	// p: { x, z, yaw (compass deg), speed }, stones: [{ id, x, z, face, text }]. Returns { stone, alpha }
	update( dt, p, stones, enabled = true ) {
		let best = null; if ( enabled ) for ( const s of stones ) { const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot( dx, dz ); if ( d > this.reach || d < .3 ) continue;
			const w = a => Math.abs( ( ( a % 360 ) + 540 ) % 360 - 180 ), to = Math.atan2( dx, - dz ) * 57.29578, off = w( to - p.yaw ), side = w( to + 180 - s.face ); if ( off < this.cone && side < 80 && ( ! best || off < best.off ) ) best = { s, off }; }
		const same = best && best.s === this.cand; this.cand = best?.s ?? null; this.t = same && p.speed < .15 ? this.t + dt : 0;
		if ( this.cand && this.t > this.dwell && this.cur !== this.cand && this.alpha <= 0 ) { this.cur = this.cand; this.hold = 0; }
		const keep = this.cur && this.cand === this.cur; this.hold += dt; const min = this.cur ? 2 + this.cur.text.length * .045 : 0;
		const target = this.cur && ( keep || this.hold < min && enabled && p.speed < 2.5 ) ? 1 : 0; this.alpha = Math.max( 0, Math.min( 1, this.alpha + dt * ( target ? 1 / .9 : - 1 / 1.4 ) ) ); if ( ! target && this.alpha <= 0 ) this.cur = null;
		return { stone: this.cur, alpha: this.alpha * this.alpha * ( 3 - 2 * this.alpha ) }; } }

// paper boat speed in m/s: fastest mid-stream, slow at the banks. across = distance from the river centre line
export const boatSpeed = ( halfWidth, across ) => .55 * ( 1 - ( across / halfWidth ) ** 2 );
