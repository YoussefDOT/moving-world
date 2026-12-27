// gait.js - stride phase, driven by distance actually covered. phase 0 = head at its lowest point.
import { clamp, lerp, smooth, Crit } from './springs.js';
import { MOVE } from './move.js';

export const GAIT = {
	stride: 1.548,                // sets how much the head moves for a speed. core/settings.js scales it with the pace
	runLo: 3.07, runHi: 4.32,     // walk-to-run blend band, m/s
	contactWalk: 0.06, contactRun: 0.17  // foot lands this fraction of a step BEFORE the low point
};
export const runBlend = ( v ) => smooth( GAIT.runLo, GAIT.runHi, v );
// Steps per second. The chosen walking pace always gets a calm cadence (1.77 at 1.2 m/s, 2.02 at 2.4, 2.28 at 4.5): a faster pace means longer steps, not hurried ones.
// k < 1: shorter steps, on steep ground.
export function stepRate( v, k = 1 ) {
	const P = MOVE.walk, walk = 2.02 * Math.pow( P / 2.4, .19 ) * Math.pow( Math.max( v, 1e-4 ) / ( P * k ), .42 );
	return lerp( walk, 2.50 + 0.07 * Math.min( v, 7 ), runBlend( v ) );
}
export class Gait {
	constructor( rnd = Math.random ) {
		this.rnd = rnd; this.phase = 0; this.step = 0; this.env = new Crit( 9 ); this.stopping = false; this.stopT = 0; this.stopD = 0; this.stopLeft = 0;
		this.amp = new Crit( 9, 1 ); this.lat = new Crit( 9, 1 ); this.len = 1; this.short = 1; this.tAmp = this.tLat = 1; this.moving = false; this.sync = 0;            // sync: a few per cent quicker or slower steps, to fall into step with somebody ( src/net/moments.js )
		this.events = [];             // { foot: 0|1, power: 0..1, kind: 'step'|'close' }
	}
	contact( r ) { return 1 - lerp( GAIT.contactWalk, GAIT.contactRun, r ); }
	update( dt, body ) {
		this.events.length = 0;
		const v = body.gspeed, r = runBlend( v ), air = ! body.grounded || body.act.on || body.lie > 0 || body.sliding, c = this.contact( r ), k = this.short = 1 - .48 * body.climb;
		this.env.step( air ? 0 : smooth( 0.06, 0.75, v ), dt );
		this.amp.step( this.tAmp, dt ); this.lat.step( this.tLat, dt );
		if ( air ) { this.stopping = false; return; }
		if ( ! this.moving && v > 0.12 && body.wantMove ) { this.moving = true; this.stopping = false; if ( this.env.x < 0.08 ) this.phase = 0.38; }
		if ( ! this.moving ) return;
		const f0 = this.phase; let adv = body.moved * stepRate( v, k ) / Math.max( v, 0.05 ) / this.len * ( 1 + this.sync );
		if ( ! body.wantMove ) {
			const D = Math.max( 0.004, body.stopDistance() - 0.12 * this.stopD ), nat = stepRate( v, k ) / Math.max( v, 0.05 );
			if ( ! this.stopping ) {      // plan: finish on a foot-plant after 88 % of the remaining distance
				this.stopping = true; this.stopT = 0; this.stopD = body.stopDistance();
				const natural = this.stopD * nat; let left = c - f0; if ( left < 0 ) left += 1; if ( left < 0.3 || natural - left > 0.6 ) left += 1;
				this.stopLeft = left;
			}
			this.stopT += dt;             // ease from the natural rate to the planned rate, no jolt on key release
			const plan = this.stopLeft / D;
			adv = Math.min( body.moved * lerp( nat, plan, smooth( 0, 0.22, this.stopT ) ), this.stopLeft );
			if ( D <= 0.0041 ) adv = Math.min( this.stopLeft, Math.max( adv, 1.2 * dt ) );
			this.stopLeft -= adv;
		} else this.stopping = false;
		let f1 = f0 + adv;
		if ( f0 < c && f1 >= c || f1 >= 1 + c ) {
			const last = this.stopping && this.stopLeft <= 1e-4;
			this.events.push( { foot: this.step & 1, power: last ? 0.35 : clamp( 0.35 + 0.25 * Math.min( 1.3, v / MOVE.walk ) * ( 1 + r ) + 0.12 * body.climb, 0, 1 ), kind: last ? 'close' : 'step' } );
			this.tAmp = 1 + 0.10 * ( this.rnd() * 2 - 1 ); this.tLat = 1 + 0.16 * ( this.rnd() * 2 - 1 ); this.len = 1 + 0.03 * ( this.rnd() * 2 - 1 );
			if ( last ) { this.moving = false; this.stopping = false; }
		}
		while ( f1 >= 1 ) { f1 -= 1; this.step ++; }
		this.phase = f1;
	}
}
