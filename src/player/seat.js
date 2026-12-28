// seat.js - sit on a bench, a log, a wall, a dock edge, a slope, or right here; stand up again. Moves the body kinematically while active. Report 04, places and framing from report 09 section 10.
import { minJerk, clamp, lerp, smooth, Crit, TAU, DEG } from './springs.js';
import { CAM } from './rig.js';
import { MOVE } from './move.js';
import { near } from './near.js';
export const SEAT = { eyeAbove: 0.78, groundEye: 0.82, reach: 0.44, tSit: 1.9, tGround: 2.3, tStand: 1.7, tQuick: .95, yawLimit: 125 * DEG };
const bump = ( s ) => s <= 0 || s >= 1 ? 0 : Math.sin( Math.PI * s ) ** 2;
const glide = ( s ) => s <= 0 || s >= 1 ? 0 : s + s * s * s * ( - 6 + s * ( 8 - 3 * s ) );          // starts at speed 1, comes to rest where it began
const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
export class Seat {
	constructor( body, rig, onEvent = () => {} ) { this.b = body; this.r = rig; this.on = onEvent; this.state = 'none'; this.fov = new Crit( 0.7 ); this.tilt = new Crit( 6 ); this.frame = { on: false, t: 0, T: 1, yaw: 0, pitch: 0, dy: 0, dp: 0 }; this.long = 0; this.sway = 0; this.quiet = 0; this.kind = 'ground'; this.live = null; this.seated = 0; this.wait = 0; this.held = false; this.vx = this.vy = this.vz = 0;
		this.p0 = { x: 0, z: 0 }; this.end = { x: 0, z: 0, eye: 0 }; this.stand = { x: 0, z: 0 }; this.spot = { x: 0, y: 0, z: 0, yaw: 0, kind: 'ground', eye: 0, sx: 0, sz: 0, ref: null }; this.subject = null; }
	get active() { return this.state !== 'none'; }
	// seat = { x, y, z, yaw }: middle of the seat surface, yaw = direction the sitter faces, .live = it moves (swing, boat). null = sit on the ground here. Or a spot from find()
	sit( seat ) {
		if ( this.active ) return; this.quick = false; const { b, r } = this, s = this.spot; if ( seat && seat !== s ) { s.x = near( seat.x, b.p.x ); s.z = near( seat.z, b.p.z ); s.y = seat.y; s.yaw = seat.yaw; s.kind = 'bench'; s.eye = seat.eye ?? SEAT.eyeAbove; const fx = - Math.sin( s.yaw ), fz = - Math.cos( s.yaw ); s.sx = s.x + fx * SEAT.reach; s.sz = s.z + fz * SEAT.reach; s.ref = seat; } else if ( ! seat ) this.here( r.yawT );
		this.kind = s.kind; this.ground = s.kind !== 'bench' && s.kind !== 'top'; this.yaw = s.yaw; const fx = - Math.sin( s.yaw ), fz = - Math.cos( s.yaw ), k = s.kind === 'bench' ? .06 : 0;
		this.end.x = s.x + fx * k; this.end.z = s.z + fz * k; this.end.eye = s.y + s.eye; this.p0.x = b.p.x; this.p0.z = b.p.z; this.stand.x = s.sx; this.stand.z = s.sz; this.live = s.ref?.live || s.ref?.moving ? s.ref : null; if ( this.live ) { this.lx = this.live.x; this.ly = this.live.y; this.lz = this.live.z; this.la = this.live.yaw; } this.vx = this.vy = this.vz = 0; this.held = true;
		// feet stand clear of what we sit on: a log is wider than its seat
		if ( s.kind === 'top' || s.kind === 'bench' ) for ( let i = 0; i < 10; i ++ ) { const W = b.world, y = b.p.y, n = W.contacts( this.stand.x, this.stand.z, y + MOVE.stepUp, y + 1.5, MOVE.radius + .01 ); let hit = false; for ( let q = 0; q < n; q ++ ) if ( W.hits[ q ].depth > 0 ) hit = true; if ( ! hit ) break; this.stand.x += fx * .04; this.stand.z += fz * .04; }
		// a seat on a rim, legs over the drop: the feet stay on the side we came from
		if ( s.kind === 'top' || s.kind === 'bench' && ! this.live ) { const W = b.world, y = b.p.y, firm = ( x, z ) => { const f = W.support( x, z, y + .5, W.pr ).y; if ( Math.abs( f - y ) > .55 || W.pr.kind === - 1 && W.pr.ny < .82 ) return false; const n = W.contacts( x, z, f + MOVE.stepUp, f + 1.5, .22 ); for ( let q = 0; q < n; q ++ ) if ( W.hits[ q ].depth > .02 ) return false; return true; };
			if ( ! firm( this.stand.x, this.stand.z ) ) { let bd = 1e9, bx = b.p.x, bz = b.p.z; for ( let i = 0; i < 16; i ++ ) for ( const d of [ .5, .7, .9 ] ) { const x = s.x + Math.cos( i * TAU / 16 ) * d, z = s.z + Math.sin( i * TAU / 16 ) * d, c = Math.hypot( x - b.p.x, z - b.p.z ) + d * .4; if ( c < bd && firm( x, z ) ) { bd = c; bx = x; bz = z; } } this.stand.x = bx; this.stand.z = bz; } }
		const g = b.world.support( this.stand.x, this.stand.z, b.p.y + .5 ); this.floor = Math.abs( g.y - b.p.y ) < 1.1 ? g.y : b.p.y; this.y0 = b.p.y; this.yaw0 = r.yawT; this.last = r.yawT;
		const d = Math.hypot( this.stand.x - b.p.x, this.stand.z - b.p.z ), turn = Math.abs( wrap( s.yaw - r.yawT ) ); this.T = Math.max( .02, d > .015 ? .38 + d * 1.33 : 0, turn / ( 64 * DEG ) ); this.t = 0; this.state = 'align'; b.frozen = true; this.hit = false; this.long = 0; this.sway = 0; this.seated = 0; this.frame.on = false; this.turning = turn > .02;
	}
	here( yaw ) { const { b, spot: s } = this; s.kind = 'ground'; s.yaw = yaw; s.ref = null; s.y = b.p.y; s.eye = SEAT.groundEye; s.sx = b.p.x; s.sz = b.p.z; s.x = b.p.x + Math.sin( yaw ) * .18; s.z = b.p.z + Math.cos( yaw ) * .18; return s; }
	// sit where a slide has just come to rest, or where somebody dropped down: the body is low already, the eye finds the last hand's breadth by itself ( rig.sink )
	settle() {
		const { b, r } = this, s = this.here( r.yawT ), p = b.p; s.x = p.x; s.z = p.z; this.kind = s.kind; this.ground = this.quick = true; this.yaw = this.yaw0 = this.last = r.yawT; for ( const o of [ this.p0, this.stand, this.end ] ) { o.x = p.x; o.z = p.z; } this.end.eye = s.y + s.eye; this.floor = this.y0 = p.y; this.live = null; this.vx = this.vy = this.vz = 0;
		this.state = 'seated'; this.t = this.seated = this.long = this.idle = 0; this.held = this.hit = true; this.turning = this.frame.on = false; b.frozen = true; r.sink.x += r.eyeH - s.eye; r.eyeH = s.eye; r.addPitch = 0; this.on( 'sit-ground' );
	}
	// from sitting on the ground straight into a slide
	free() { const { b, r } = this; this.fold(); this.state = 'none'; this.live = null; this.frame.on = false; r.sink.x += r.eyeH - CAM.eye; r.eyeH = CAM.eye; r.addPitch = 0; b.thaw(); }
	// the sensible way to sit down without a bench. view = where the walker looks. subject( yaw ) may name something worth facing -> { az } or null. Never refuses.
	find( view, subject = null ) {
		const { b } = this, W = b.world, p = b.p, s = this.here( view ), at = ( a, d, up = .35 ) => W.probe( p.x - Math.sin( a ) * d, p.z - Math.cos( a ) * d, p.y + up ), lvl = b.level, deep = b.depth;
		// 1. an edge in front: dock, wall top, ledge, big rock. Legs over it
		for ( let i = 0; i < 7; i ++ ) { const a = view + ( i & 1 ? 1 : - 1 ) * Math.ceil( i / 2 ) * 18 * DEG; let last = p.y, ok = 0; for ( let d = .12; d <= .9; d += .13 ) { const y = at( a, d ).y; if ( last - y > .30 ) { if ( at( a, d + .25 ).y < p.y - .28 || lvl > - 1e8 ) ok = d; break; } if ( Math.abs( y - p.y ) > .2 ) break; last = y; } if ( ok && Math.abs( b.slope ) < 30 ) { s.kind = 'edge'; s.yaw = a; s.eye = SEAT.eyeAbove; const k = ok - .20; s.x = p.x - Math.sin( a ) * k; s.z = p.z - Math.cos( a ) * k; s.sx = p.x - Math.sin( a ) * Math.min( k, .1 ); s.sz = p.z - Math.cos( a ) * Math.min( k, .1 ); return s; } }
		// 2. something of sitting height behind or beside you, or a narrow one (log, low wall) in front: use its top
		let best = 9, by = 0; for ( let i = 0; i < 16; i ++ ) { const a = view + i * TAU / 16, off = Math.abs( wrap( a - view ) ); for ( let d = .36; d <= .92; d += .14 ) { const q = at( a, d, .75 ), y = q.y, prop = q.kind !== - 1; if ( y - p.y < .26 ) continue; if ( y - p.y > .68 || ! prop || q.ny < .86 ) break; const y2 = at( a, d + .16, .75 ).y; if ( Math.abs( y2 - y ) > .09 ) break; const narrow = at( a, d + .62, .75 ).y < y - .2, front = off < 65 * DEG; if ( front && ! narrow ) break; const face = front ? a : a + Math.PI, cost = d + ( front ? .1 : .25 * Math.abs( wrap( face - view ) ) ); if ( cost < best && W.ceiling( p.x - Math.sin( a ) * ( d + .16 ), p.z - Math.cos( a ) * ( d + .16 ), y ) > y + 1 ) { best = cost; by = y; s.kind = 'top'; s.yaw = face; const k = d + .19; s.x = p.x - Math.sin( a ) * k; s.z = p.z - Math.cos( a ) * k; s.y = by; s.eye = SEAT.eyeAbove; s.sx = front ? p.x : s.x - Math.sin( face ) * SEAT.reach; s.sz = front ? p.z : s.z - Math.cos( face ) * SEAT.reach; } break; } }
		if ( best < 9 ) return s;
		// 3. the ground. On a slope face downhill unless something worth seeing is close to the view
		const steep = b.slope, sub = subject?.( view, 40 * DEG ); let yaw = sub ? sub.az : view; if ( steep > 8 && ! sub ) { const down = Math.atan2( b.ground.gx, b.ground.gz ), k = smooth( 8, 16, steep ); yaw = view + wrap( down - view ) * k; }
		if ( this.shut( yaw ) ) for ( const o of [ 30, - 30, 60, - 60, 100, - 100, 180 ] ) if ( ! this.shut( yaw + o * DEG ) ) { yaw += o * DEG; break; }                       // a wall in the face is no view
		this.here( yaw ); if ( steep > 32 || deep > .22 ) { s.kind = 'crouch'; s.eye = Math.max( 1.0, Math.min( 1.45, deep + .55 ) ); s.x = p.x; s.z = p.z; } return s;
	}
	shut( a ) { const b = this.b, W = b.world, n = W.contacts( b.p.x - Math.sin( a ) * .7, b.p.z - Math.cos( a ) * .7, b.p.y + .5, b.p.y + 1.1, .2, 0 ); for ( let i = 0; i < n; i ++ ) if ( W.hits[ i ].depth > .02 ) return true; return false; }
	// ease the view to a composed picture while the body lowers. Any look of the hand cancels it at once
	compose( yaw, pitch, T = 2.6 ) { const f = this.frame, r = this.r; f.on = true; f.t = 0; f.T = Math.max( T, Math.abs( wrap( yaw - r.yawT ) ) / ( 22 * DEG ) ); f.dy = wrap( yaw - r.yawT ); f.dp = clamp( pitch, - 30 * DEG, 25 * DEG ) - r.pitchT; f.k = 0; }
	rise() { if ( this.state === 'seated' ) { this.fold(); if ( ! this.live ) this.vx = this.vy = this.vz = 0; this.live = null; this.state = 'standing'; this.t = 0; this.hit = false; this.frame.on = false; const s = this.b.world.support( this.stand.x, this.stand.z, this.floor + .5 ); if ( Math.abs( s.y - this.floor ) < .6 ) this.floor = s.y; this.y0 = this.b.p.y; this.on( 'rise' ); } }
	fold() { const r = this.r; if ( r.addYaw ) { r.yawT += r.addYaw; r.yaw.x += r.addYaw; r.addYaw = 0; } this.long = 0; }          // the slow pan becomes the view: nothing moves
	shift( dx, dz ) { for ( const o of [ this.p0, this.end, this.stand, this.spot ] ) { o.x += dx; o.z += dz; } this.spot.sx += dx; this.spot.sz += dz; }
	update( dt, looked = false, input = false ) {
		const { b, r } = this; this.quiet = looked ? 0 : this.quiet + dt; if ( ! this.active ) { r.fovBias = this.fov.step( 0, dt ); r.tilt = this.tilt.step( 0, dt ); return; } this.t += dt;
		const L = this.live; if ( L ) { const dx = near( L.x, this.lx ) - this.lx, dz = near( L.z, this.lz ) - this.lz, dy = L.y - this.ly, da = wrap( L.yaw - this.la ); this.lx = L.x; this.lz = L.z; this.ly = L.y; this.la = L.yaw; if ( dt > 0 ) { const k = 1 - Math.exp( - 30 * dt ); this.vx += ( dx / dt - this.vx ) * k; this.vy += ( dy / dt - this.vy ) * k; this.vz += ( dz / dt - this.vz ) * k; } this.end.x += dx; this.end.z += dz; this.end.eye += dy; this.yaw += da; r.yawT += da; r.yaw.x += da; if ( this.state === 'seated' ) { b.p.x += dx; b.p.z += dz; b.p.y += dy; this.stand.x += dx; this.stand.z += dz; this.floor += dy; r.gy.x += dy; r.lastY += dy; } }
		r.tilt = this.tilt.step( L && this.state === 'seated' ? ( L.swing ?? 0 ) * .35 : 0, dt );
		if ( this.state === 'align' ) {
			const s = minJerk( this.t / this.T ); b.p.x = lerp( this.p0.x, this.stand.x, s ); b.p.z = lerp( this.p0.z, this.stand.z, s ); b.p.y = lerp( this.y0, this.floor, s );
			if ( this.turning ) { const target = this.yaw0 + wrap( this.yaw - this.yaw0 ) * s; if ( looked ) this.turning = false; else r.yawT += target - this.last; this.last = target; }
			if ( this.t >= this.T ) { this.state = 'sitting'; this.t = 0; this.on( 'sitting' ); }
		} else if ( this.state === 'sitting' || this.state === 'standing' ) {
			const down = this.state === 'sitting', T = down ? this.kind === 'crouch' ? 1.4 : this.ground ? SEAT.tGround : SEAT.tSit : this.kind === 'crouch' ? 1.2 : this.quick ? SEAT.tQuick : SEAT.tStand, s = clamp( this.t / T, 0, 1 );
			const v = down ? minJerk( ( s - 0.14 ) / 0.74 ) : 1 - minJerk( ( s - 0.22 ) / 0.74 ), h = down ? minJerk( ( s - 0.26 ) / 0.62 ) : 1 - minJerk( ( s - 0.10 ) / 0.62 );
			const fx = - Math.sin( this.yaw ), fz = - Math.cos( this.yaw ), lean = ( down ? 0.13 : 0.17 ) * bump( s / ( down ? 0.78 : 0.86 ) );
			const go = down ? 0 : T * glide( s ); b.p.x = lerp( this.stand.x, this.end.x, h ) + fx * lean + this.vx * go; b.p.z = lerp( this.stand.z, this.end.z, h ) + fz * lean + this.vz * go; b.p.y = this.floor;
			r.eyeH = lerp( CAM.eye, this.end.eye - this.floor, v ) + this.vy * go; r.addPitch = - ( down ? 6 : 5 ) * DEG * bump( s / 0.82 );
			if ( down && ! this.hit && s > 0.84 ) { this.hit = true; r.land.kick( - 0.18 ); this.on( this.ground && this.kind !== 'edge' ? 'sit-ground' : 'sit-bench' ); }
			if ( s >= 1 ) { if ( down ) { this.state = 'seated'; this.t = 0; } else { this.state = 'none'; r.eyeH = CAM.eye; r.addPitch = 0; b.p.y = this.floor; b.thaw(); r.settle.kick( 0.05 ); this.on( 'stood' ); } }
		} else { this.seated += dt; if ( this.kind === 'bench' || this.kind === 'top' ) { const e = wrap( r.yawT - this.yaw ), x = Math.abs( e ) - SEAT.yawLimit; if ( x > 0 ) r.yawT -= Math.sign( e ) * x * ( 1 - Math.exp( - 8 * dt ) ); }                       // soft neck limit
			// long take: after 45 quiet seconds the view drifts 5 degrees either way in 110 s, so a talking picture stays alive
			if ( looked || input ) { if ( this.long > 0 ) this.fold(); this.long = 0; this.idle = 0; } else { this.idle = ( this.idle ?? 0 ) + dt; if ( this.idle > 45 ) { this.long += dt; r.addYaw = 5 * DEG * Math.sin( TAU * this.long / 110 ) * smooth( 0, 14, this.long ); } } }
		const f = this.frame; if ( f.on ) { if ( looked ) f.on = false; else { f.t += dt; const k = minJerk( f.t / f.T ), q = k - f.k; f.k = k; r.yawT += f.dy * q; r.pitchT += f.dp * q; if ( k >= 1 ) f.on = false; } }
		r.fovBias = this.fov.step( this.state === 'seated' ? - 3 : 0, dt );
	}
}
void MOVE;
