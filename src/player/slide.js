// slide.js - hold Q and the slope does the walking: sit down, let go, steer with the shoulders. On level ground the same key is a quick sit.
// One Slide belongs to one Body, which asks it first in every small step ( body.sub ) and at every landing. Knows nothing about keys or the camera.
//   held          the key is down now, set from outside every frame            press( seat )  the key has just gone down; seat: straight from sitting here
//   on, v, air    sliding; metres per second along the ground; seconds since the ground was last touched
//   rest          has come to a stop where one stays seated: src/player/index.js makes a seat of it
import { clamp, smooth, G, DEG } from './springs.js';
import { MOVE, wadeArea } from './move.js';
export const SLIDE = {
	eye: .86,                     // eye over the ground
	tap: .25,                     // s. A shorter press means: sit down here, also on a slope
	drag: .026,                   // air and stalks, 1/m. About 8 m/s at 20 degrees on grass, 11 at 30, 14 at 40
	push: 4.5, pushFor: .45,      // m/s2, s: the hands give the first push
	sit: 3.4,                     // m/s2 more on level ground, so that a walker sits down at once and only a runner skids
	brake: .70, dig: .95,         // heels: share of the weight, with the key for backwards / after a short press
	steer: 6.5, hop: .08, top: 16, steepest: 40, deep: .5
};
// what a wool cloak rubs with: tangent of the slope on which it just goes on sliding
const RUB = { grass: .14, tallGrass: .16, lawn: .13, leaves: .13, needles: .12, dirt: .24, gravel: .26, scree: .22, sand: .28, mud: .13, moss: .14, stone: .30, wood: .24, dock: .24, metal: .17, shallows: .18, snow: .07 };
export const rub = ( g ) => ( RUB[ g.surface ] ?? .22 ) * ( 1 - .35 * ( g.wet ?? 0 ) );
export class Slide {
	constructor( body ) { this.b = body; this.on = this.held = this.rest = this.dig = this.seat = false; this.t = this.hold = this.soon = this.v = this.air = this.bump = this.far = this.still = this.way = 0; this.room = 9; this.fy = this.fv = this.gv = 0; this.eye = SLIDE.eye; }
	press( seat = false ) { this.soon = .3; this.hold = 0; this.seat = seat; }
	// would one slide off from here?
	goes( g = this.b.ground ) { return Math.hypot( g.gx, g.gz ) > rub( g ) * 1.04; }
	begin() { const b = this.b; this.on = true; this.rest = this.dig = false; this.t = this.air = this.far = this.soon = this.still = this.way = 0; this.fy = b.p.y; this.fv = this.gv = b.slopeV; b.lie = 0; b.lieT = 0; b.dipT = - 1; b.jumpBuf = b._brace = b.coast = b.duck = b.climb = 0; }
	stop() { const b = this.b; if ( this.on ) { b.sliding = false; b.slideV = b._slideT = 0; } this.on = this.rest = this.dig = false; this.soon = this.v = 0; }
	// up again. Whoever is quick runs it out: see `coast` in body.js
	end() { const b = this.b, v = Math.hypot( b.v.x, b.v.z ); this.stop(); b.coast = b.grounded && v > MOVE.walk * 1.15 ? 1 : 0; return false; }
	// on your back after a long fall, and the key goes down
	wakes() { if ( ! ( this.soon > 0 && this.b.lieT > .25 ) ) return false; this.begin(); return true; }
	// feet or seat touch down with the key held: what went into the ground is lost, the rest goes on along the slope. -> false: an ordinary landing
	land( s, h ) {
		const b = this.b, { p, v } = b, drop = b.fallY - s.y, goes = this.goes( s ); if ( ! ( this.held || this.soon > 0 || this.dig ) || b.level - s.y > SLIDE.deep || drop > MOVE.lieFrom && ! goes ) return false;
		const into = v.x * s.nx + b.vy * s.ny + v.z * s.nz, x = v.x - into * s.nx, y = b.vy - into * s.ny, z = v.z - into * s.nz, q = Math.hypot( x, z ), all = Math.hypot( x, y, z ), V = Math.min( SLIDE.top, .95 * all );
		if ( ! this.on ) { const soon = this.soon; this.begin(); if ( ! this.held && soon > 0 ) this.hold = 0; } if ( q > 1e-4 ) { v.x = x / q * V; v.z = z / q * V; } else v.x = v.z = 0;
		b.landAge = Math.min( h, ( s.y - p.y ) / Math.max( .1, - b.vy ) ); b.drop = drop; b.landed = Math.max( b.landed, - into ); p.y = b.fallY = this.fy = s.y; this.fv = this.gv = all > 1e-4 ? y / all * V : 0; b.vy = 0; b.airT = this.air = 0; b.grounded = true; b.jumped = false; return true;
	}
	// trunks and boulders ahead: the nearest way past them, in radians. A little over a second is seen in advance
	look( dx, dz, V ) {
		const far = .6 + 1.2 * V, was = this.way < 0 ? - 1 : 1; this.way = 0; this.room = 9; if ( ! this.b.grounded || ( this.room = this.free( dx, dz, far ) ) >= far ) return; let best = - 1e9;
		for ( let i = 0; i < 12; i ++ ) { const w = ( ( i >> 1 ) + 1 ) * .13 * ( i & 1 ? - was : was ), c = Math.cos( w ), n = Math.sin( w ), q = this.free( dx * c - dz * n, dx * n + dz * c, far ) / far - .4 * Math.abs( w ) + ( i & 1 ? 0 : .06 ); if ( q > best ) { best = q; this.way = w; } }
	}
	// metres of open ground in this direction
	free( dx, dz, far ) { const b = this.b, p = b.p, g = b.ground, W = b.world, k = g.gx * dx + g.gz * dz; for ( let d = .5; d < far; d += .42 ) { const y = p.y + k * d, n = W.contacts( p.x + dx * d, p.z + dz * d, y + MOVE.stepUp, y + 1.05, MOVE.radius + .14, 0 ); for ( let i = 0; i < n; i ++ ) if ( W.hits[ i ].depth > .02 ) return d; } return far; }
	// one small step. -> false: not sliding, the legs do it
	step( h, wish ) {
		const b = this.b, { p, v, a, world: W } = b; if ( this.soon > 0 ) this.soon -= h; if ( this.held ) this.hold += h;
		if ( ! this.on ) { if ( this.soon > 0 && b.grounded && b.depth < SLIDE.deep ) this.begin(); else return false; }
		if ( ! this.held && ! this.dig ) { if ( this.hold < SLIDE.tap && ! this.seat && b.slope < SLIDE.steepest ) this.dig = true; else return this.end(); }
		if ( b.depth > SLIDE.deep + .1 && this.v < 1.5 ) return this.end();
		const g = b.ground, ox = p.x, oz = p.z, y0 = p.y, wasX = v.x, wasZ = v.z; this.t += h; b.sliding = true; b.wantMove = false; b.along = 0; b.exact = ! b.grounded; let V = Math.hypot( v.x, v.z ), ch = 1, go = true;
		// ---- pull of the slope, rubbing, drag
		if ( b.grounded ) {
			let gx = g.gx, gz = g.gz, steep = Math.hypot( gx, gz ); const most = g.kind === - 1 ? 3 : g.kind === 2 || g.kind === 3 ? 1.5 : .7; if ( steep > most ) { gx *= most / steep; gz *= most / steep; steep = most; } b.slope = Math.atan( steep ) / DEG;
			const cos = 1 / Math.sqrt( 1 + steep * steep ), mu = rub( g ), ahead = V > .3 ? ( wish.x * v.x + wish.z * v.z ) / V : 0; go = steep > mu * 1.04;
			if ( steep > 1e-4 ) { const A = ( G * steep * cos + ( go && ! this.dig && this.t < SLIDE.pushFor && V < 2.4 ? SLIDE.push : 0 ) ) * h / steep; v.x -= gx * A; v.z -= gz * A; }
			let F = ( mu * ( 1 - .25 * Math.max( 0, ahead ) ) + SLIDE.brake * Math.max( 0, - ahead ) + ( this.dig ? SLIDE.dig : 0 ) ) * G * cos + ( SLIDE.drag + .06 * b.soft + 9 * wadeArea( b.depth ) ) * V * V;
			if ( ! go ) F += SLIDE.sit * ( 1 - smooth( MOVE.walk * 1.1, MOVE.jog * 1.1, V ) ); const q = Math.hypot( v.x, v.z ), k = q > 1e-6 ? Math.max( 0, q - F * h ) / q : 0; v.x *= k; v.z *= k; V = q * k;
		}
		// ---- steering turns, it neither pushes nor brakes. And nobody slides into a trunk he can see
		if ( V > .4 ) {
			const dx = v.x / V, dz = v.z / V, side = wish.z * dx - wish.x * dz; if ( ( b._n & 3 ) === 0 ) this.look( dx, dz, V );
			const turn = clamp( side, - 1, 1 ) * ( b.grounded ? SLIDE.steer : 1.5 ) * smooth( .4, 3, V ) / Math.max( V, 2.5 ) + ( b.grounded ? clamp( 5 * this.way, - 1.8, 1.8 ) : 0 ), c = Math.cos( turn * h ), n = Math.sin( turn * h ), x = v.x; v.x = x * c - v.z * n; v.z = x * n + v.z * c;
			if ( b.grounded ) { const gv = ( g.gx * v.x + g.gz * v.z ) / V; ch = 1 / Math.sqrt( 1 + gv * gv ); }
		}
		p.x += v.x * ch * h; p.z += v.z * ch * h; const fast = Math.hypot( v.x, v.z ); b.walls( p.y + MOVE.stepUp, p.y + 1.05, h, this.room > 1.4 ? .08 : .95 ); W.pass( p ); this.bump = Math.max( this.bump, fast - Math.hypot( v.x, v.z ) );
		let s = W.support( p.x, p.z, p.y + MOVE.stepUp ); const run = Math.hypot( p.x - ox, p.z - oz );
		if ( b.grounded ) {
			if ( b.faces( s, ox, oz, 52, h, ch ) ) s = W.support( p.x, p.z, p.y + MOVE.stepUp );
			// beside the slope flies a stone thrown at the last touch: where the land falls away under it by more than a hand, we fly too
			const rise = ( s.y - y0 ) / h; this.fv -= G * h; this.fy += this.fv * h; if ( s.y >= this.fy - .004 ) { this.gv += ( clamp( rise, - 15, 9 ) - this.gv ) * ( 1 - Math.exp( - 26 * h ) ); this.fy = s.y; this.fv = this.gv; }
			const jump = b.jumpBuf > 0 && ! this.dig, off = jump || this.fy - s.y > SLIDE.hop && V > 2.5 || y0 - s.y > MOVE.snapDown + run * 1.5;
			if ( off ) { b.grounded = false; b.exact = true; b.vy = jump ? Math.max( this.gv, - 1 ) + 2.9 : V > 1 ? this.fv : 0; b.jumpBuf = 0; b.jumped = false; b.airT = this.air = 0; v.x *= ch; v.z *= ch; p.y = Math.max( s.y, y0 + b.vy * h ); b.fallY = p.y; b.slopeV = 0; }
			else { p.y = b.fallY = s.y; b.slopeV = ( p.y - y0 ) / h; b.airT = this.air = 0; b.vy = 0; }
		} else {
			this.air += h; b.airT += h; b.slopeV = 0; p.y += b.vy * h - .5 * G * h * h; b.vy -= G * h; b.fallY = Math.max( b.fallY, p.y ); s = W.support( p.x, p.z, Math.max( y0, p.y ) + MOVE.stepUp );
			if ( p.y <= s.y && b.vy <= 0 && ! this.land( s, h ) ) { this.stop(); return false; }         // deep water, or flat on your back: the body knows how
		}
		b.take( s ); if ( b.jumpBuf > 0 ) b.jumpBuf -= h; b.soft += ( W.soft - b.soft ) * ( 1 - Math.exp( - 5 * h ) ); if ( ( b._n & 3 ) === 0 ) b.head = Math.min( 9, W.ceiling( p.x, p.z, p.y, MOVE.radius + .05 ) - p.y - .03 );
		const q = 1 - Math.exp( - 10 * h ); a.x += ( ( v.x - wasX ) / h - a.x ) * q; a.z += ( ( v.z - wasZ ) / h - a.z ) * q; const d = run / ch; this.v = b.slideV = b.speed = Math.hypot( v.x, v.z ); this.far += d; b.moved += d; b.gspeed = d / h;
		this.still = this.v < .3 && Math.hypot( wish.x, wish.z ) < .1 ? this.still + h : 0;      // a boulder in the way: sit there
		if ( b.grounded && this.v < .25 && this.t > .10 && ( this.dig || ! go || this.still > 1 ) ) this.rest = true; return true;
	}
}
