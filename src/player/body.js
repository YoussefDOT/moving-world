// body.js - the feet and the hands. Knows nothing about the camera. Reports 04 and 11: slopes slow you, then you scramble, then you slide; nothing solid stops you without a reason you can see.
import { clamp, lerp, smooth, Crit, G, DEG } from './springs.js';
import { wrapD } from '../world/wrap.js';
import { MOVE, GRIP, WET, ROCK, gradeSpeed, wade, quintic } from './move.js';
export { MOVE, gradeSpeed };
const BOX = 1, HMAX = MOVE.hMax, CRUMBS = 64;
const record = () => ( { y: 0, nx: 0, ny: 1, nz: 0, gx: 0, gz: 0, kind: - 1, c: null, face: - Infinity, faceC: null, rough: .2, hard: .5, wet: 0, surface: 'grass' } );
const copy = ( a, b ) => { a.y = b.y; a.nx = b.nx; a.ny = b.ny; a.nz = b.nz; a.gx = b.gx; a.gz = b.gz; a.kind = b.kind; a.c = b.c; a.rough = b.rough; a.hard = b.hard; a.wet = b.wet; a.surface = b.surface; return a; };

export class Body {
	// world: World from colliders.js
	constructor( world ) {
		this.world = world; this.p = { x: 0, y: 0, z: 0 }; this.v = { x: 0, z: 0 }; this.a = { x: 0, z: 0 };
		this.vy = 0; this.grounded = true; this.airT = 0; this.jumpBuf = 0; this.dipT = - 1; this.jumped = false;
		this.speed = 0; this.gspeed = 0; this.moved = 0; this.depth = 0; this.level = - Infinity; this.slopeV = 0; this.ground = this._g = record(); this._ax = this._az = 0; this.vyJump = 0;
		this.landed = 0; this.landAge = 0; this.drop = 0; this.fallY = 0; this._brace = 0; this._braceK = 0; this._brink = 0; this.launched = false; this.wantMove = false; this.frozen = false;
		// what the rest of the walker reads: 0..1 unless noted
		this.climb = 0; this.sliding = false; this.slideV = 0; this.soft = 0; this.head = 9; this.duck = 0; this.squeezed = 0; this.exact = false; this.swimming = false; this.wantSwim = false; this.lie = 0; this.lieT = 0; this.lag = 0; this.slope = 0; this.along = 0; this.slipped = 0; this.edge = 0;
		this.act = { on: false, over: false, t: 0, T: 1, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, yt: 0, vx: 0, vz: 0, ux: 0, uy: 0, uz: 0, out: false, rise: 0, k: 0, rescue: false };
		this.swim = null; this.slide = null; this.coast = 0; this._run = { x: 0, z: 0 }; this.plants = 0; this.ctl = { look: { x: 0, y: 0, z: - 1 }, up: false, down: false };
		this._rad = new Crit( 12, MOVE.radius ); this._skirt = new Crit( 9 ); this._avoid = new Crit( 9 ); this._avoidA = 0; this._skirtT = 0; this._side = 1; this._push = 0; this._bankT = 0; this.calm = false; this._slideT = 0; this._slipT = 3; this._sqT = 0; this._edgeT = 0; this._n = 0;
		this._moving = 0; this._w = { c0: null, a0: 0, on: false, nx: 0, nz: 0, top: 0, bot: 0, thin: false, gap: 9, opp: 1, c: null }; this._o = { x: 0, z: 0 };
		this._stuck = { t: 0, tried: 0, x: 0, z: 0, assist: 0, n: 0, crumbs: new Float64Array( CRUMBS * 4 ), head: 0, len: 0, rescues: 0 };
	}
	// wish: { x, z } world-space, length 0..1.  gait: target m/s. ctl: { look: unit vector, up, down } for water
	update( dt, wish, gait, jumpPressed, ctl = this.ctl ) {
		this.ctl = ctl; this.landed = 0; this.launched = false; this.moved = 0; this.slipped = 0; this.landAge = 0; if ( this.slide ) this.slide.bump = 0;
		if ( this.frozen ) { this.v.x = this.v.z = this.a.x = this.a.z = 0; this.speed = this.gspeed = 0; this.wantMove = false; this.exact = true; this.sliding = false; this.climb = 0; return; }
		if ( jumpPressed ) this.jumpBuf = MOVE.buffer;
		const n = Math.max( 1, Math.ceil( dt / HMAX - 1e-6 ) ), h = dt / n; for ( let i = 0; i < n; i ++ ) { if ( this.landed ) this.landAge += h; this.sub( h, wish, gait ); }
	}
	// no height given: on the bridge rather than in the river, on the floor rather than on the roof
	place( x, z, y ) {
		const { p, v, a, world: W } = this; W.focus( x, z ); let at = null; if ( y !== undefined && ! ( this.water( x, z ) > y + .5 && W.height( x, z ) < y + .5 ) ) at = W.stand( x, z, y ); if ( at ) { x = at.x; z = at.z; y = at.y; } p.x = x; p.z = z; W.locate( x, z, y ); if ( at ) W.layer = at.layer; const land = W.height( x, z ), wet = this.water( x, z ); let g = W.support( x, z, y === undefined ? wet > land ? wet + 3.2 : land + 1.6 : y + .6 );
		// that spot may be inside a foundation, a wall or a rock: then the nearest place with room for a body
		if ( y === undefined ) { const n = W.contacts( x, z, g.y + .5, g.y + 1.55, .12 ); let shut = W.ceiling( x, z, g.y, .1 ) - g.y < 1.4; for ( let i = 0; i < n; i ++ ) if ( W.hits[ i ].depth > .08 && ! W.hits[ i ].c?.door ) shut = true; if ( shut ) { const o = W.stand( x, z, g.y + .9, 6, true ); if ( o ) { p.x = x = o.x; p.z = z = o.z; W.layer = o.layer; g = W.support( x, z, o.y + .3 ); } } }
		 p.y = g.y; this.slide?.stop(); this.coast = 0; copy( this.ground, g ); v.x = v.z = a.x = a.z = this.vy = 0; this.grounded = true; this.act.on = false; this.lie = 0; this.sliding = false; this.swimming = false; this.squeezed = this._sqT = this._push = this._skirtT = this._slideT = this.climb = this.duck = 0; this.head = 9; this._rad.set( MOVE.radius ); this._skirt.set( 0 ); this.dipT = - 1; this.jumpBuf = 0; this.fallY = p.y;
		const lvl = this.water( x, z ); this.depth = Math.max( 0, lvl - p.y ); const q = this.swim; if ( q ) { q.active = q.under = false; q.mantle = null; q.sigma = q.dive = q.air = 0; if ( this.depth > 1.5 ) { p.y = lvl - 1.56; this.grounded = false; this.depth = 1.56; } }
		const s = this._stuck; s.x = x; s.z = z; s.t = s.tried = s.assist = s.len = 0;
	}
	// after a seat let go of us
	thaw() { this.frozen = false; copy( this._g, this.world.support( this.p.x, this.p.z, this.p.y + .5 ) ); this.ground = this._g; if ( Math.abs( this._g.y - this.p.y ) < .5 ) this.p.y = this._g.y; this.grounded = true; this.vy = 0; this.fallY = this.p.y; const s = this._stuck; s.x = this.p.x; s.z = this.p.z; s.t = s.tried = 0; }
	// the whole world moved by (dx, dz): 4096 m jumps of the torus
	shift( dx, dz ) { const { p, act: A, _stuck: s } = this; p.x += dx; p.z += dz; A.x0 += dx; A.x1 += dx; A.z0 += dz; A.z1 += dz; s.x += dx; s.z += dz; for ( let i = 0; i < CRUMBS; i ++ ) { s.crumbs[ i * 4 ] += dx; s.crumbs[ i * 4 + 1 ] += dz; } const m = this.swim?.mantle; if ( m ) { m.x0 += dx; m.x1 += dx; m.z0 += dz; m.z1 += dz; } }
	take( s ) { copy( this.ground, s ); }
	// out of a slide and onto the feet at speed: the legs run it out over a second or two, nobody stops dead
	runOut( wish ) { const v = Math.hypot( this.v.x, this.v.z ), r = this._run; if ( v < MOVE.walk * 1.1 || this.swimming ) { this.coast = 0; return wish; } if ( Math.hypot( wish.x, wish.z ) > .3 ) return wish; r.x = this.v.x / v * .7; r.z = this.v.z / v * .7; return r; }
	water( x, z ) { return this.world.layer >= 0 ? - Infinity : this.world.waterY( x, z ); }

	sub( h, wish, gait ) {
		const { p, v, a, world: W, ground: g, _w: w } = this, ox = p.x, oz = p.z; this._n ++;
		if ( this.lie && ! this.slide?.wakes() ) return this.stepLie( h, wish );
		if ( this.act.on ) return this.stepAct( h );
		if ( this.coast ) wish = this.runOut( wish ); const len = Math.min( 1, Math.hypot( wish.x, wish.z ) ); this.wantMove = len > 0.02;
		const lvl = this.level = this.water( p.x, p.z ); this.depth = Math.max( 0, lvl - p.y );
		if ( this.swim ) { if ( this.swim.mantle || this.depth > ( this.swim.active ? MOVE.ashore : MOVE.afloat ) ) return this.stepSwim( h, wish, gait ); if ( this.swim.active ) this.leaveSwim(); }
		if ( this.slide?.step( h, wish ) ) return;
		this.exact = ! this.grounded;
		// ---- 1. what is under us: slope and grip
		let gx = g.gx, gz = g.gz; const land = g.kind === - 1, rock = g.kind === 2 || g.kind === 3, st = this._stuck;
		if ( ! land ) { const l = Math.hypot( gx, gz ), m = rock && ! this.wantMove ? 3 : .7; if ( l > m ) { gx *= m / l; gz *= m / l; } }                // stairs and boulders: hands and edges help
		const steep = this.grounded ? Math.hypot( gx, gz ) : 0, th = Math.atan( steep ) / DEG; this.slope = th;
		let L = GRIP[ g.surface ] ?? GRIP.dirt; if ( land && th > L[ 2 ] - 2 ) L = ROCK;                                                                   // steeper than loose ground can lie: bedrock underfoot
		const slip = L[ 0 ] - WET[ 0 ] * g.wet, let_ = L[ 1 ] - WET[ 1 ] * g.wet, climb = L[ 2 ] - WET[ 2 ] * g.wet + st.assist * 30;
		// ---- 2. wished velocity
		let tx = 0, tz = 0, ux = 0, uz = 0, rate = MOVE.wStop, up = false, along = 0;
		if ( this.wantMove ) {
			ux = wish.x / len; uz = wish.z / len; if ( ( this._n & 3 ) === 0 ) this.lookOut( ux, uz ); const sk = this._skirt.step( this._skirtT > 0 ? this._side * ( st.t > 1.2 ? 1.7 : .95 ) : 0, h ) + this._avoid.step( this._avoidA, h ); if ( Math.abs( sk ) > 1e-3 ) { const c = Math.cos( sk ), s = Math.sin( sk ), q = ux; ux = ux * c - uz * s; uz = q * s + uz * c; }
			along = Math.atan( gx * ux + gz * uz ) / DEG; up = along > - 8; let s = gait * len; if ( this.grounded ) s *= along > climb ? 0 : gradeSpeed( along, Math.max( 0, th - Math.abs( along ) ) );
			s = wade( s, this.depth, gait );
			s *= ( 1 - .62 * Math.max( this.soft, this.plants ) ) * lerp( 1, .45, this.squeezed ) * lerp( 1, .42, this.duck ) * ( 1 - .62 * smooth( .10, .42, Math.abs( this.lag ) ) ) * ( 1 - .4 * this.edge );
			tx = ux * s; tz = uz * s; const now = Math.hypot( v.x, v.z ); rate = now > MOVE.walk * 1.02 && s > now ? MOVE.wSprintUp : now > 0.5 ? MOVE.wTurn : MOVE.wStart;
		} else { this._skirt.step( 0, h ); this._avoid.step( 0, h ); }
		this.along = along; this.climb += ( ( this.grounded && this.wantMove ? smooth( 24, 40, along ) : 0 ) - this.climb ) * ( 1 - Math.exp( - 4 * h ) );
		if ( this.depth > .35 && W.flow && this.grounded ) { const U = W.flow( p.x, p.z ), k = .55 * clamp( ( Math.hypot( U.x, U.z ) * this.depth - .35 ) / .9, 0, 1 ); tx += U.x * k; tz += U.z * k; }   // the river tugs
		if ( ! this.grounded ) { rate = MOVE.wAir; if ( ! this.wantMove ) { tx = v.x; tz = v.z; } } else if ( this.coast ) rate = 1.9; else if ( this.depth > 0.15 ) rate = lerp( rate, MOVE.wWater, smooth( 0.15, 0.8, this.depth ) );
		// ---- 3. velocity and distance along the slope
		const hold = up ? Math.max( let_, climb ) : let_, sliding = this.grounded && ( land || rock || g.kind === 1 && steep > .5 ) && th > hold + ( this.sliding ? - 2 : 1 ); this._slideT = clamp( this._slideT + ( sliding ? h : - h ), 0, .16 ); if ( ! this.sliding && this._slideT > .12 ) this.sliding = true; else if ( this.sliding && ( this._slideT <= 0 || ! this.grounded ) ) this.sliding = false;
		const now = Math.hypot( v.x, v.z ), gv = now > .02 ? ( gx * v.x + gz * v.z ) / now : 0, ch = this.grounded ? 1 / Math.sqrt( 1 + gv * gv ) : 1; let ex, ez;
		if ( this.sliding ) { const A = G * ( Math.sin( th * DEG ) - Math.tan( ( let_ - 5 ) * DEG ) * Math.cos( th * DEG ) ), k = steep > 1e-3 ? - A / steep : 0, ax = gx * k - 1.4 * v.x + 1.2 * tx, az = gz * k - 1.4 * v.z + 1.2 * tz, q = 1 - Math.exp( - 12 * h ); a.x += ( ax - a.x ) * q; a.z += ( az - a.z ) * q; ex = v.x * h + .5 * a.x * h * h; ez = v.z * h + .5 * a.z * h * h; v.x += a.x * h; v.z += a.z * h; this.slideV = now; }
		else { // exact critically damped spring, integrated to position
			const k = Math.exp( - rate * h ), wx = a.x + rate * ( v.x - tx ), wz = a.z + rate * ( v.z - tz ), r1 = 1 / rate, r2 = r1 * r1, fx = v.x - tx, fz = v.z - tz; ex = tx * h + ( fx * r1 + wx * r2 ) - k * ( ( fx + wx * h ) * r1 + wx * r2 ); ez = tz * h + ( fz * r1 + wz * r2 ) - k * ( ( fz + wz * h ) * r1 + wz * r2 );
			v.x = tx + ( fx + wx * h ) * k; v.z = tz + ( fz + wz * h ) * k; a.x = ( a.x - rate * wx * h ) * k; a.z = ( a.z - rate * wz * h ) * k; this.slideV = 0; }
		// the legs take a landing over a sixth of a second: forward speed goes with it, never in one frame
		if ( this._brace > 0 ) { this._brace -= h; const q = Math.sin( Math.PI * clamp( this._brace / .17, 0, 1 ) ), k = Math.exp( - 2 * q * q * this._braceK * h ); v.x *= k; v.z *= k; a.x *= k; a.z *= k; }
		p.x += ex * ch; p.z += ez * ch;
		// ---- 4. walls and props
		this.walls( p.y + MOVE.stepUp, p.y + Math.max( MOVE.crouch, Math.min( MOVE.height, this.head ) ), h ); W.pass( p );
		// ---- 5. ground
		let s = W.support( p.x, p.z, p.y + MOVE.stepUp );
		if ( this.grounded && this.faces( s, ox, oz, climb, h, ch ) ) s = W.support( p.x, p.z, p.y + MOVE.stepUp );
		if ( this.jumpBuf > 0 ) this.jumpBuf -= h;
		let span = false; if ( this.grounded && now > .4 && p.y - s.y > .10 && g.kind !== - 2 ) { const r = Math.min( .85, .3 + .25 * now ), kx = v.x / now, kz = v.z / now; for ( let d = .18; d <= r; d += .17 ) { const y = W.probe( p.x + kx * d, p.z + kz * d, p.y + MOVE.stepUp ).y; if ( y >= p.y - .12 ) { span = true; break; } } }   // a stride carries you over a gap: stepping stones, a plank that starts a hand's breadth from the bank
		if ( span ) { this.airT = 0; this.slopeV = 0; this.fallY = p.y; if ( this.jumpBuf > 0 && this.dipT < 0 ) { this.dipT = MOVE.jumpDip; this.jumpBuf = 0; this.vyJump = Math.sqrt( 2 * MOVE.gUp * MOVE.jumpH ); } }
		else if ( this.grounded ) {
			this.airT = 0; const run = Math.hypot( p.x - ox, p.z - oz );
			const down = p.y - s.y, over = down > MOVE.snapDown + run * 1.5, lip = down > .008 && down > run * 1.5 && now > 1 && ! this.sliding && g.kind !== BOX && s.kind !== BOX && s.kind > - 2;   // over the brow of a boulder or a bank steeper than 56 deg: the feet leave it, a flight of steps they follow
			if ( over || lip ) { this.grounded = false; this.vy = over ? 0 : clamp( this.slopeV, - 2.5, 0 ); this.fallY = p.y; this.jumped = false; this.exact = true; }                       // walked off a ledge
			else { const y0 = p.y; p.y = s.y; this.slopeV = ( p.y - y0 ) / h; this.fallY = p.y; if ( this.jumpBuf > 0 && this.dipT < 0 && this.depth < 0.6 && this.head > 1.7 ) { this.dipT = MOVE.jumpDip; this.jumpBuf = 0; this.vyJump = Math.sqrt( 2 * MOVE.gUp * MOVE.jumpH * ( 1 - .7 * clamp( this.depth / .6, 0, 1 ) ) ); } }
		} else {
			this.airT += h; this.slopeV = 0; const gy = this.vy > 0 || ! this.jumped || this.fallY - p.y > .7 ? MOVE.gUp : MOVE.gDown, y0 = p.y; p.y += this.vy * h - 0.5 * gy * h * h; this.vy -= gy * h; this.fallY = Math.max( this.fallY, p.y );
			if ( this.vy > 0 && W.ceiling( p.x, p.z, y0 ) < p.y + 1.82 ) { p.y = y0; this.vy = 0; }
			if ( this.jumpBuf > 0 && this.airT < MOVE.coyote && this.vy <= 0 && this.dipT < 0 && ! this.jumped ) { this.dipT = 0; this.vyJump = Math.sqrt( 2 * MOVE.gUp * MOVE.jumpH ); }
			if ( p.y <= s.y && this.vy <= 0 && ! this.slide?.land( s, h ) ) { this.landAge = Math.min( h, ( s.y - p.y ) / Math.max( .1, - this.vy ) ); this.drop = this.fallY - s.y; p.y = s.y; this.landed = Math.max( this.landed, - this.vy ); this.vy = 0; this.grounded = true; this.jumped = false; this._brace = .17; this._braceK = - Math.log( .88 - .5 * smooth( .8, 3, this.drop ) ) / .17; if ( this.drop > MOVE.lieFrom && this.depth < .4 ) { this.lie = 1; this.lieT = this.landAge; } }
		}
		if ( this.dipT >= 0 ) { this.dipT -= h; if ( this.dipT < 0 ) { this.vy = this.vyJump; this.grounded = false; this.airT = MOVE.coyote; p.y += this.vy * - this.dipT; this.launched = true; this.jumped = true; this.fallY = p.y; this.dipT = - 1; } }   // 85 ms anticipation, then launch
		if ( ! span ) copy( g, s );
		// ---- 6. head room, soft plants, squeeze, climb, unstick
		if ( ( this._n & 1 ) === 0 ) { let c = W.ceiling( p.x, p.z, p.y, MOVE.radius + .05 ); if ( this.wantMove ) c = Math.min( c, W.ceiling( p.x + ux * .45, p.z + uz * .45, p.y, .15 ), W.ceiling( p.x + ux * .85, p.z + uz * .85, p.y, .15 ) ); this.head = Math.min( 9, c - p.y - .03 ); }   // looks ahead, so you duck before you bump
		this.duck += ( smooth( MOVE.height, 1.05, this.head ) - this.duck ) * ( 1 - Math.exp( - 7 * h ) ); this.soft += ( W.soft - this.soft ) * ( 1 - Math.exp( - 5 * h ) );
		const squeeze = w.opp < - .4 && this.wantMove; this._sqT = squeeze ? .45 : Math.max( 0, this._sqT - h ); if ( this._sqT > 0 && this._sqT < .06 && this.tight() ) this._sqT = .2; this.squeezed += ( ( this._sqT > 0 ? 1 : 0 ) - this.squeezed ) * ( 1 - Math.exp( - 9 * h ) ); this._rad.step( this._sqT > 0 ? MOVE.thin : MOVE.radius, h );
		const into = w.on && this.wantMove ? ( wish.x * w.nx + wish.z * w.nz ) / len : 0, pushing = into < - .55 && w.gap < .22; this._skirtT -= h;
		if ( pushing ) { this._push += h; if ( w.thin && this._push > .16 && ! this._moving && ( w.top - p.y > MOVE.vault || this._push > .7 ) ) { if ( this._skirtT <= 0 && Math.abs( this._skirt.x ) < .2 ) this._side = ( wish.x * w.nz - wish.z * w.nx ) > 0 ? 1 : - 1; else if ( st.t > 2.5 && ( st.t % 2.5 ) < h ) this._side *= - 1; this._skirtT = .28; } if ( this._push > ( this.grounded ? MOVE.pushSoon : .02 ) && w.gap < .10 ) this.tryClimb( wish.x / len, wish.z / len ); } else this._push = Math.max( 0, this._push - 2 * h );
		if ( land && this.grounded && this.wantMove && along > 30 && ( along > climb - 5 || this.sliding ) ) { this._bankT += h; if ( this._bankT > ( this.calm ? 1.2 : .3 ) && ( this._n & 7 ) === 0 ) this.tryBank( ux, uz ); } else this._bankT = Math.max( 0, this._bankT - 2 * h );
		if ( ( this._n & 3 ) === 0 ) { let e = 0; if ( this.grounded && this.wantMove && gait < MOVE.walk * 1.3 && now > .3 && W.probe( p.x + ux * .5, p.z + uz * .5, p.y + .4 ).y < p.y - 1.2 && this.depth < .1 && ! ( this.water( p.x + ux * .5, p.z + uz * .5 ) > p.y - 1.2 ) ) { this._edgeT += 4 * h; if ( this._edgeT < .35 ) e = 1; } else if ( this._edgeT > 0 ) this._edgeT = Math.max( 0, this._edgeT - h ); this._edge = e; }
		this.edge += ( ( this._edge ?? 0 ) - this.edge ) * ( 1 - Math.exp( - 8 * h ) );
		if ( ( this._slipT -= h ) < 0 && this.grounded && now > .4 && th > slip && ! this.sliding ) { this._slipT = 2 + 40 / ( 4 + th - slip ); this.slipped = 1; }
		this.recover( h, ux, uz );
		const d = Math.hypot( p.x - ox, p.z - oz ) / ch; this.moved += d; this.gspeed = d / h; this.speed = Math.hypot( v.x, v.z );
	}
	// ---------------------------------------------------------------- walls: push out, soft contact, remember the one we lean on
	// near: how far ahead a wall begins to slow one down. Only a slide past something says so itself
	walls( y0, y1, h, near = .95 ) {
		const { p, world: W, _w: w } = this, r = this._rad.x, sp = Math.hypot( this.v.x, this.v.z ), skin = Math.min( near, .12 + sp * sp / ( 2 * MOVE.brake ) ); if ( w.c ) { w.c0 = w.c; w.a0 = w.c.c; } if ( ( this._moving -= h ) < 0 ) this._moving = 0; this._brink = this.grounded ? Math.max( 0, this._brink - h ) : .5; w.on = false; w.gap = 9; w.opp = 1; w.c = null;
		for ( let it = 0; it < 4; it ++ ) {
			const n = W.contacts( p.x, p.z, y0, y1, r, skin ); let over = false, bx = 0, bz = 0, has = false;
			for ( let i = 0; i < n; i ++ ) { const c = W.hits[ i ]; if ( c.c?.door && c.c.door.gives( this, c ) ) continue; const t = c.c ? c.c.t : 1, cap = t === 2 || t === 3 ? Math.min( .006, .0004 + c.depth * 4 * h ) : this._brink > 0 ? Math.min( .010, .0006 + c.depth * 9 * h ) : .024; this.push( c.nx, c.nz, Math.min( c.depth, cap ) ); if ( c.depth > 1e-5 && c.depth < cap ) over = true;
				if ( it === 0 || c.depth > 0 ) { const gap = - c.depth; if ( gap < .06 ) { if ( has ) w.opp = Math.min( w.opp, bx * c.nx + bz * c.nz ); bx = c.nx; bz = c.nz; has = true; } if ( gap < w.gap ) { w.on = true; w.gap = gap; w.nx = c.nx; w.nz = c.nz; w.top = c.top; w.bot = c.bot; w.thin = c.thin; if ( c.c && c.c === w.c0 && c.c.c !== w.a0 ) this._moving = .6; w.c = c.c; } } }
			if ( ! over ) break;
		}
	}
	push( nx, nz, depth ) { // depth > 0: overlap. depth < 0: still -depth metres away, so only limit the approach speed: a steady stop, like a person who sees the wall
		const { p, v, a } = this, lim = depth < 0 ? .05 - Math.sqrt( - 2 * MOVE.brake * depth + .0025 ) : 0; if ( depth > 0 ) { p.x += nx * depth; p.z += nz * depth; }
		const vn = v.x * nx + v.z * nz; if ( vn < lim ) { v.x += ( lim - vn ) * nx; v.z += ( lim - vn ) * nz; const an = a.x * nx + a.z * nz; if ( an < 0 ) { a.x -= an * nx; a.z -= an * nz; } }
	}
	// people walk round a trunk without thinking: start to, half a second early
	lookOut( ux, uz ) { this._avoidA = 0; const v = Math.hypot( this.v.x, this.v.z ); if ( ! this.grounded || v < .5 ) return; const p = this.p, W = this.world; for ( let d = .5; d <= .5 + 1.05 * v; d += .4 ) { const n = W.contacts( p.x + ux * d, p.z + uz * d, p.y + MOVE.stepUp, p.y + 1.7, MOVE.radius + .04, 0 ); for ( let i = 0; i < n; i ++ ) { const c = W.hits[ i ]; if ( c.c?.t !== 0 || c.c.r > .9 ) continue; const wx = c.c.x, wz = c.c.z, dx = wrapD( wx - p.x ), dz = wrapD( wz - p.z ), ahead = dx * ux + dz * uz, off = dx * uz - dz * ux, room = c.c.r + MOVE.radius + .05 - Math.abs( off ); if ( ahead < .2 || room <= 0 ) continue; if ( Math.abs( off ) > .05 || ! this._av ) this._av = off > 0 ? 1 : - 1; this._avoidA = this._av * Math.min( .60, 1.25 * Math.atan2( room, Math.max( .3, ahead - .55 ) ) ); return; } } }
	tight() { const W = this.world, n = W.contacts( this.p.x, this.p.z, this.p.y + MOVE.stepUp, this.p.y + 1.7, MOVE.radius + .02, 0 ); for ( let i = 1; i < n; i ++ ) for ( let j = 0; j < i; j ++ ) if ( W.hits[ i ].nx * W.hits[ j ].nx + W.hits[ i ].nz * W.hits[ j ].nz < - .3 ) return true; return false; }
	// ---------------------------------------------------------------- ground too steep to walk up, or the flank of a boulder: stay on this side and keep the sideways part. true = moved again
	faces( s, ox, oz, climb, h, ch ) {
		const { p, v, a, world: W, ground: g, _w: w } = this, run = Math.hypot( p.x - ox, p.z - oz ), rise = s.y - p.y; let c = s.faceC, nx = 0, nz = 0;
		if ( ! c && run < 1e-6 ) return false;
		if ( ! c && ( s.kind === 2 || s.kind === 3 ) && rise > .02 && rise > run * Math.tan( Math.min( climb, 80 ) * DEG ) ) { const k = .35 / run; if ( W.top( s.c, p.x + ( p.x - ox ) * k, p.z + ( p.z - oz ) * k ) - p.y > .55 ) c = s.c; }   // a step up onto a boulder is fine, its steep flank is not
		if ( ! c && ! ( s.kind === - 1 && rise > Math.max( run * Math.tan( clamp( climb, 0, 84 ) * DEG ), g.kind === - 1 ? .02 : MOVE.stepUp ) ) ) return false;
		if ( c ) { this.flank( c, ox, oz ); nx = this._o.x; nz = this._o.z; } else { const l = Math.hypot( s.gx, s.gz ) || 1; nx = - s.gx / l; nz = - s.gz / l; }
		const vn = v.x * nx + v.z * nz; if ( vn < 0 ) { v.x -= vn * nx; v.z -= vn * nz; const an = a.x * nx + a.z * nz; if ( an < 0 ) { a.x -= an * nx; a.z -= an * nz; } }
		let top = p.y + 9; if ( c ) top = Math.max( s.face, W.top( c, ox - nx * .6, oz - nz * .6 ) ); if ( c || rise > .3 ) { if ( ! w.on || w.gap > 0 ) { w.on = true; w.gap = 0; w.nx = nx; w.nz = nz; w.thin = true; w.top = top; w.bot = - 1e9; w.c = c; } }
		p.x = ox + v.x * ch * h; p.z = oz + v.z * ch * h; if ( ! this.fits( p.x, p.z, ox, oz ) ) { p.x = ox + nx * .02; p.z = oz + nz * .02; if ( ! this.fits( p.x, p.z, ox, oz ) ) { p.x = ox; p.z = oz; } } return true;
	}
	fits( x, z, ox, oz ) { const s = this.world.support( x, z, this.p.y + MOVE.stepUp ); return ! s.faceC && s.y - this.p.y <= Math.max( .02, Math.hypot( x - ox, z - oz ) * 1.2 ); }
	flank( c, x, z ) { const W = this.world, o = this._o, e = .12; let gx = 0, gz = 0; for ( let k = 0; k < 8; k ++ ) { const dx = Math.cos( k * Math.PI / 4 ), dz = Math.sin( k * Math.PI / 4 ), y = Math.max( W.top( c, x + dx * e, z + dz * e ), W.top( c, x + dx * .4, z + dz * .4 ) ); if ( y > this.p.y ) { gx -= dx * Math.min( 2, y - this.p.y ); gz -= dz * Math.min( 2, y - this.p.y ); } } const l = Math.hypot( gx, gz ); if ( l < 1e-4 ) { const v = Math.hypot( this.v.x, this.v.z ) || 1; o.x = - this.v.x / v; o.z = - this.v.z / v; } else { o.x = gx / l; o.z = gz / l; } return o; }
	// ---------------------------------------------------------------- climb onto or over what we lean on
	tryClimb( ux, uz ) {
		const { p, world: W, _w: w, act: A } = this; if ( w.c?.door || w.c?.person || this._moving || w.on && this.grounded && w.bot > this.p.y + .7 && w.top - w.bot > .6 || this.calm && this._push < 1.6 && w.top - p.y > .75 || this.grounded && ! this.swimming && this.head < 3.6 && this._push < .95 && w.top - p.y > .5 ) return false;
		// under a roof nobody hops onto the table for bumping into it: that takes a second of meaning it
		// ( the thick underside of a wall above is no hold, the edge of a dock is )
		const y = p.y, air = ! this.grounded; let dx = ux, dz = uz; if ( w.on ) { const i = ux * w.nx + uz * w.nz; if ( i > - .8 ) { dx = - w.nx; dz = - w.nz; } }
		let rise = w.top - y; if ( rise > MOVE.pull + .06 || rise < ( air ? .15 : .3 ) ) return false; if ( rise > ( air ? 1.4 : MOVE.vault ) && this._push < MOVE.pushHard ) return false;
		// where is its top? a wide top is stood on, a thin wall is gone over
		let top = - Infinity, far = 0; for ( let d = .36; d <= .9; d += .09 ) { const t = W.probe( p.x + dx * d, p.z + dz * d, y + MOVE.pull + .1 ).y; if ( t > y + .15 && t > top - .12 ) { if ( top < - 1e8 || t > top ) top = t; far = d; } else if ( top > - 1e8 ) break; } if ( top < - 1e8 ) return false; rise = top - y;
		let d = Math.min( MOVE.reach, far - .02 ), over = false, land = top; if ( far < .62 ) { const s = W.probe( p.x + dx * ( far + .5 ), p.z + dz * ( far + .5 ), top + .1 ); if ( top - s.y > .35 && top - s.y < 1.7 ) { over = true; land = s.y; d = far + .5; } else d = Math.max( .36, far - .08 ); }
		const x1 = p.x + dx * d, z1 = p.z + dz * d, wet = this.water( x1, z1 ); if ( over && wet - land > .9 ) { over = false; d = far; land = top; } if ( ! over ) { const s = W.probe( x1, z1, top + .1 ); if ( s.y > y + .12 ) land = top = s.y; }
		if ( W.ceiling( x1, z1, land ) - land < MOVE.crouch || W.contacts( x1, z1, Math.max( land, over ? land : top ) + MOVE.stepUp, top + 1.2, .2 ) > 0 && W.hits[ 0 ].depth > .02 ) return false;
		A.on = true; A.over = over; A.rescue = false; A.t = 0; A.rise = rise; A.x0 = p.x; A.y0 = y; A.z0 = p.z; A.x1 = x1; A.y1 = land; A.z1 = z1; A.yt = top; A.vx = dx * .75; A.vz = dz * .75; A.ux = this.v.x; A.uz = this.v.z; A.uy = this.grounded ? 0 : clamp( this.vy, - 1, 2.5 ); A.out = false; A.T = 1.24 * Math.sqrt( Math.max( .3, rise ) ) + ( over ? .55 + .25 * ( top - land ) : .06 ); this._push = 0; this.v.x = this.v.z = this.a.x = this.a.z = this.vy = 0; this.grounded = true; return true;
	}
	// a bank or terrace step no taller than you: hands on the edge and up. A cliff has no edge to hold
	tryBank( ux, uz ) { const { p, world: W, act: A } = this; for ( let d = .5; d <= 1.3; d += .2 ) { const s = W.probe( p.x + ux * d, p.z + uz * d, p.y + MOVE.pull + .5 ), rise = s.y - p.y; if ( rise > MOVE.pull ) return false; if ( rise < .35 || s.ny < .78 ) continue; const x1 = p.x + ux * d, z1 = p.z + uz * d, y1 = s.y; if ( W.ceiling( x1, z1, y1 ) - y1 < 1.4 || W.contacts( x1, z1, y1 + MOVE.stepUp, y1 + 1.5, .2 ) > 0 && W.hits[ 0 ].depth > .02 ) return false;
		A.on = true; A.over = A.rescue = A.out = false; A.t = 0; A.rise = rise; A.x0 = p.x; A.y0 = p.y; A.z0 = p.z; A.x1 = x1; A.y1 = A.yt = y1; A.z1 = z1; A.vx = ux * .75; A.vz = uz * .75; A.ux = this.v.x * .7; A.uz = this.v.z * .7; A.uy = 0; A.T = 1.24 * Math.sqrt( rise ) + .15 + .3 * Math.max( 0, d - .6 ); this._bankT = this._push = 0; this.sliding = false; this._slideT = 0; this.v.x = this.v.z = this.a.x = this.a.z = this.vy = 0; return true; } return false; }
	stepAct( h ) {
		const { p, v, a, act: A } = this, T = A.T; A.t += h; const t = A.t, k = A.over ? .56 : .76; this.exact = true; this.wantMove = false; A.k = clamp( t / T, 0, 1 );
		const u = quintic( Math.max( 0, t - .22 * T ), .78 * T, 0, 0, 1, 0 ), e = quintic( Math.max( 0, t - .22 * T ), .78 * T, 0, 0, 0, 1 ); p.x = A.x0 + ( A.x1 - A.x0 ) * u + A.vx * e; p.z = A.z0 + ( A.z1 - A.z0 ) * u + A.vz * e; if ( t < .4 * T ) { const q = quintic( t, .4 * T, 0, 1, 0, 0 ); p.x += A.ux * q; p.z += A.uz * q; }            // e adds the walking speed we leave with
		p.y = A.rescue ? A.y0 + ( A.y1 - A.y0 ) * u + .5 * Math.sin( Math.PI * u ) ** 2 : t < k * T || ! A.over ? quintic( t, k * T, A.y0, A.uy, A.yt + ( A.over ? .06 : 0 ), 0 ) : quintic( t - k * T, ( 1 - k ) * T, A.yt + .06, 0, A.y1, 0 );
		this.moved = 0; this.gspeed = 0; this.speed = 0; this.fallY = p.y; this.head = 9;
		if ( t >= T ) { A.on = false; if ( A.out ) this.swim.events.push( { type: 'out' } ); p.x = A.x1 + A.vx * ( t - T ); p.z = A.z1 + A.vz * ( t - T ); p.y = A.y1; v.x = A.vx; v.z = A.vz; a.x = a.z = 0; this.grounded = true; this.world.pass( p ); copy( this.ground, this.world.support( p.x, p.z, p.y + .3 ) ); if ( Math.abs( this.ground.y - p.y ) < .3 ) p.y = this.ground.y; }
	}
	// ---------------------------------------------------------------- a long fall ends on your back, looking at the sky. Any key gets you up.
	stepLie( h, wish ) { this.lieT += h; this.v.x *= Math.exp( - 9 * h ); this.v.z *= Math.exp( - 9 * h ); this.a.x = this.a.z = 0; this.p.x += this.v.x * h; this.p.z += this.v.z * h; const s = this.world.support( this.p.x, this.p.z, this.p.y + .42 ); if ( Math.abs( s.y - this.p.y ) < .4 ) this.p.y = s.y; copy( this.ground, s ); this.wantMove = false; this.speed = this.gspeed = Math.hypot( this.v.x, this.v.z ); this.gspeed = 0; this.exact = false;
		if ( this.lie === 1 && this.lieT > MOVE.lieRest && ( Math.hypot( wish.x, wish.z ) > .3 || this.jumpBuf > 0 ) ) { this.lie = 2; this.lieT = 0; } if ( this.jumpBuf > 0 ) this.jumpBuf -= h; else if ( this.lie === 2 && this.lieT > MOVE.lieUp ) { this.lie = 0; this.lieT = 0; } }
	// ---------------------------------------------------------------- deep water belongs to swim.js
	stepSwim( h, wish, gait ) {
		const { p, v, a, swim: s, ctl } = this, vx = v.x, vz = v.z; this.wantSwim = Math.hypot( wish.x, wish.z ) > .05;
		if ( ! s.active ) { this.slide?.stop(); s.active = true; this.swimming = true; if ( ! this.grounded ) s.events.push( { type: 'plunge', speed: - this.vy } ); this.landed = 0; }
		s.look.x = ctl.look.x; s.look.y = ctl.look.y; s.look.z = ctl.look.z; s.up = ctl.up; s.down = ctl.down; this.dipT = - 1; s.step( h, wish, gait > MOVE.walk * 1.3 ? 3.6 : Math.min( gait, 2.39 ) ); if ( this.ground !== this._g ) this.ground = copy( this._g, this.ground );   // swim.js hands us the shared record
		const M = s.mantle; if ( M ) { const A = this.act, l = Math.hypot( M.x1 - M.x0, M.z1 - M.z0 ) || 1; s.mantle = null; A.on = A.out = true; A.over = A.rescue = false; A.t = 0; A.x0 = p.x; A.y0 = p.y; A.z0 = p.z; A.x1 = M.x1; A.y1 = A.yt = M.y1; A.z1 = M.z1; A.rise = M.y1 - p.y; A.vx = ( M.x1 - M.x0 ) / l * .6; A.vz = ( M.z1 - M.z0 ) / l * .6; A.ux = vx; A.uz = vz; A.uy = clamp( this.vy, - 1, 1 ); A.T = 1.24 * Math.sqrt( A.rise ) + .25; v.x = v.z = this.vy = 0; s.active = this.swimming = this.wantSwim = false; s.sigma = s.dive = 0; this.exact = true; this.moved = 0; this.gspeed = this.speed = 0; return; }   // out of the water with one push: same move as any other climb
		this.world.pass( p ); this.wantMove = this.wantSwim; const k = 1 - Math.exp( - 8 * h ), ax = clamp( ( v.x - vx ) / h, - 4, 4 ), az = clamp( ( v.z - vz ) / h, - 4, 4 ); this._ax += ( ax - this._ax ) * k; this._az += ( az - this._az ) * k; a.x = this._ax; a.z = this._az;
		this.exact = true; this.slope = this.along = this.climb = this.duck = 0; this.sliding = this.jumped = false; this.fallY = p.y; this.head = 9; if ( ! this.grounded ) this.jumpBuf = 0; this.level = this.water( p.x, p.z ); this.depth = Math.max( 0, this.level - p.y ); this._w.on = false; this.recover( h, wish.x, wish.z );
	}
	leaveSwim() { const s = this.swim; s.active = this.swimming = this.wantSwim = false; s.sigma = s.dive = 0; if ( s.under ) { s.under = false; s.events.push( { type: 'surface', speed: .5 } ); } copy( this._g, this.world.support( this.p.x, this.p.z, this.p.y + MOVE.stepUp ) ); if ( this.p.y - this._g.y < .3 && this.vy <= .3 ) { this.grounded = true; this.vy = 0; } this.fallY = this.p.y; }
	// ---------------------------------------------------------------- never trapped. Acts only when several directions were tried and none worked
	recover( h, ux, uz ) {
		const s = this._stuck, p = this.p; if ( this.wantMove ) { s.t += h; s.tried |= 1 << ( ( Math.atan2( uz, ux ) / 6.2832 * 8 + 8.5 ) & 7 );
			if ( Math.hypot( p.x - s.x, p.z - s.z ) > 1.2 ) { s.x = p.x; s.z = p.z; s.t = 0; s.tried = 0; s.assist = Math.max( 0, s.assist - .25 ); if ( this.grounded && this.slope < 30 && this.depth < .8 ) { const c = s.crumbs, k = ( s.head + CRUMBS - 1 ) % CRUMBS * 4; if ( ! s.len || Math.hypot( p.x - c[ k ], p.z - c[ k + 1 ] ) > 4 ) { const q = s.head * 4; c[ q ] = p.x; c[ q + 1 ] = p.z; c[ q + 2 ] = p.y; c[ q + 3 ] = this.world.layer; s.head = ( s.head + 1 ) % CRUMBS; s.len = Math.min( CRUMBS, s.len + 1 ); } } } }
		if ( s.t > 5 ) { let b = s.tried, n = 0; while ( b ) { n += b & 1; b >>= 1; } if ( n >= 3 ) { s.assist = Math.min( 1, s.assist + h * .5 ); if ( s.t > 14 && s.len && ! this.act.on ) { s.head = ( s.head + CRUMBS - 1 ) % CRUMBS; s.len --; const q = s.head * 4, c = s.crumbs, A = this.act; this.world.layer = c[ q + 3 ]; A.on = A.rescue = true; A.over = false; A.t = 0; A.rise = 1; A.x0 = p.x; A.y0 = p.y; A.z0 = p.z; A.x1 = c[ q ]; A.z1 = c[ q + 1 ]; A.y1 = c[ q + 2 ]; A.yt = A.y1; A.vx = A.vz = A.ux = A.uy = A.uz = 0; A.out = false; A.T = 1.4 + .25 * Math.hypot( A.x1 - p.x, A.y1 - p.y, A.z1 - p.z ); s.x = A.x1; s.z = A.z1; s.t = s.tried = s.assist = 0; s.rescues ++; this.vy = 0; this.sliding = false; } } }
	}
	// metres still to travel if the player lets go now (closed form of the stop spring)
	stopDistance() { const w = MOVE.wStop, jx = this.a.x + w * this.v.x, jz = this.a.z + w * this.v.z; return Math.hypot( this.v.x / w + jx / ( w * w ), this.v.z / w + jz / ( w * w ) ); }
}
