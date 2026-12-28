// rig.js - turns body + gait + look into an eye pose. Metres and radians. Report 04, extended for slopes, climbing, falls, low roofs and water.
// Rule: position may move, the horizon hardly does. Every state change goes through a spring or a quintic, never a switch.
import { clamp, lerp, smooth, softClamp, Crit, Spring, TAU, DEG, G } from './springs.js';
import { runBlend, GAIT } from './gait.js';
import { MOVE, quintic } from './move.js';

export const CAM = {
	eye: 1.68, bob: 0.70,                 // bob = master gain, slider 0..1.2
	latGain: 0.70, foreAft: 0.010,
	residual: 0.12, hfd: 1.0,             // share of real head pitch that survives stabilisation, head fixation distance (m)
	rollStep: 0.16, yawStep: 0.13,        // deg, at stride frequency
	horizonLock: 0.65,                    // 0 = raw head roll, 1 = GoPro Horizon Lock
	leanRatio: 0.38, leanMax: 1.4,        // Imai 2001: 8 deg head roll for 21 deg tilt of gravito-inertial vector
	wLean: 5, wGround: 10,
	neckUp: 0.075, neckFwd: 0.080,        // Google Cardboard neck model
	fov: 56, fovRun: 3.5, wFov: 2.5,
	look: { handheld: [ 18, 38 ], direct: [ 1e3, 1e3 ], gimbal: [ 5, 12 ] }
};
const sines = ( t, s ) => 0.55 * Math.sin( TAU * 0.071 * t + s ) + 0.30 * Math.sin( TAU * 0.113 * t + 2.1 * s ) + 0.15 * Math.sin( TAU * 0.531 * t + 3.7 * s );
const bump = ( s ) => s <= 0 || s >= 1 ? 0 : Math.sin( Math.PI * s ) ** 2;

export class Rig {
	constructor( rnd = Math.random ) {
		this.rnd = rnd; this.yawT = 0; this.pitchT = 0; this.yaw = new Crit( 30 ); this.pitch = new Crit( 30 ); this.lookRate = new Crit( 14 );
		this.gy = new Crit( CAM.wGround ); this.air2 = new Crit( 7 ); this.wasExact = false; this.rise = new Crit( 6 ); this.lastY = 0; this.land = new Spring( 1.7, 0.62 ); this.heel = new Spring( 7, 0.38 );
		this.settle = new Spring( 1.15, 0.55 ); this.roll = new Crit( CAM.wLean ); this.lean = new Crit( CAM.wLean );
		this.rx = new Crit( 7 ); this.rz = new Crit( 7 ); this.ry = new Crit( 7 ); this.tRx = this.tRz = this.tRy = 0;
		this.fov = new Crit( CAM.wFov, CAM.fov ); this.shift = new Crit( 2.4 ); this.shiftT = 0; this.shiftClock = 5; this.air = new Crit( 6 );
		this.low = new Crit( 7 ); this.nod = new Crit( 4 ); this.slip = new Spring( 1.9, 0.5 ); this.slipX = this.slipZ = 0; this.shake = 0; this.stroke = new Crit( 2.2 ); this.sub = new Crit( 3 ); this.strokes = 0; this.lastPhase = 0; this.dunk = - 1; this.dunkIn = 6;
		this.knee = { on: false, t: 0, D: 0, T1: 0, T2: 0, v: 0, roll: 0 }; this.lieY = 0; this.lieP = 0; this.lieR = 0; this.lieV = 0; this.lag = 0;
		this.glide = new Crit( 9 ); this.sink = new Crit( 9 ); this.tip = new Crit( 2.4 ); this.rattle = 0;     // sitting on a slope that slides away: 0..1, metres the eye is lower, the view tipped down the slope, metres of ground gone by
		this.breath = 0; this.exert = 0; this.t = 0; this.mode = 'handheld'; this.first = true;
		this.eyeH = CAM.eye; this.addPitch = 0; this.addYaw = 0; this.tilt = 0; this.fovBias = 0; this.pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: CAM.fov };
	}
	// raw mouse delta already converted to radians
	addLook( dYaw, dPitch ) { this.yawT += dYaw; this.pitchT = clamp( this.pitchT + dPitch, - 85 * DEG, 85 * DEG ); this._in = ( this._in || 0 ) + Math.hypot( dYaw, dPitch ); }
	reset() { this.first = true; this.knee.on = false; this.lieY = this.lieP = this.lieR = 0; this.addPitch = this.addYaw = this.fovBias = 0; this.eyeH = CAM.eye; this.dunk = - 1; for ( const s of [ this.land, this.heel, this.settle, this.low, this.nod, this.slip, this.air, this.stroke, this.roll, this.lean, this.glide, this.sink, this.tip ] ) { s.x = 0; s.v = 0; } }
	// legs taking a landing: the head keeps the speed it had and is stopped over D metres (about 3 g), then rises. No jump in speed, so no jolt.
	bend( speed, drop ) { const k = this.knee; k.on = true; k.t = 0; k.v = speed; k.D = clamp( speed * speed / ( 6 * G ) * lerp( .74, 1, smooth( 3.6, 6, speed ) ), .012, .95 ); k.T1 = 2.05 * k.D / k.v + .012; k.T2 = .30 + 1.05 * k.D; k.roll = ( this.rnd() < .5 ? - 1 : 1 ) * 5 * DEG * smooth( 1.2, 4, drop ); }
	update( dt, body, gait ) {
		this.t += dt; const o = this.pose, v = body.gspeed, r = runBlend( v ), E = gait.env.x, swim = body.swimming ? body.swim : null;
		// look: speed-adaptive critically damped smoothing (the 1-euro idea)
		const rate = this.lookRate.step( ( this._in || 0 ) / dt / DEG, dt ); this._in = 0;
		const L = CAM.look[ this.mode ], w = lerp( L[ 0 ], L[ 1 ], smooth( 6, 90, rate ) );
		const yaw = this.yaw.step( this.yawT, dt, w ), pitch = this.pitch.step( this.pitchT, dt, w );
		const sy = Math.sin( yaw ), cy = Math.cos( yaw );      // forward = (-sy, -cy), right = (cy, -sy)
		// ground follow with velocity feed-forward: no steady lag on slopes, steps smoothed, high steps taken slowly
		if ( this.first ) { this.gy.set( body.p.y ); this.lastY = body.p.y; this.first = false; }
		const exact = body.exact || ! body.grounded || body.landed || body.launched;
		const fast = body.slide?.on || body.coast > 0;           // sliding, or running it out: the ground sinks away quickly, and that is no flight of steps
		if ( ! exact ) {
			const dy = body.p.y - this.lastY, jump = ! fast && Math.abs( dy ) > .06 + 2.5 * dt, climb = this.rise.step( jump ? this.rise.x : clamp( dy / dt, - 14, 14 ), dt, fast ? 24 : 6 ), gap = Math.abs( body.p.y - this.gy.x );   // a step is not a slope: leave it to the spring
			this.gy.step( body.p.y, dt, fast ? 17 : lerp( CAM.wGround, 6.2, smooth( .12, .36, gap ) ), climb );
		} else {      // in the air or carried by an act: the eye goes with the body, and what it lagged behind melts away without a change of speed
			const by = ( body.p.y - this.lastY ) / dt, e = this.air2; if ( ! this.wasExact && ! body.grounded && ! body.launched ) { e.v = clamp( this.gy.v - body.vy, - 2.6, 2.6 ); e.x = this.gy.x + this.gy.v * dt - body.p.y; } else { if ( ! this.wasExact || body.launched ) { e.x = this.gy.x - this.lastY; e.v = 0; } e.step( 0, dt ); }
			 this.gy.x = body.p.y + e.x; this.gy.v = by + e.v; this.rise.x = clamp( this.gy.v, - 2, 2 ); this.rise.v = 0; if ( body.landed ) { this.gy.v = e.v; this.rise.x = 0; } if ( body.lie ) this.gy.v = this.rise.x = 0;
		}
		this.wasExact = exact;
		this.lastY = body.p.y; this.gy.x = clamp( this.gy.x, body.p.y - 0.50, body.p.y + 0.50 ); this.lag = this.gy.x - body.p.y;
		// gait
		const steep = body.climb, B = CAM.bob * E * ( 1 + .55 * steep ), u = Math.min( v / GAIT.stride, 1.9 ), th = TAU * gait.phase, side = gait.step & 1 ? - 1 : 1;
		const Av = B * gait.amp.x * lerp( 0.0111 + 0.0232 * u, 0.075, r ) * 0.5;
		const Al = B * gait.lat.x * CAM.latGain * lerp( Math.max( 0.0943 - 0.0349 * u, 0.02 ), 0.020, r ) * 0.5;
		const up = Av * ( - Math.cos( th ) - lerp( 0.10, 0.03, r ) * Math.cos( 2 * th ) ), lat = side * Al * Math.sin( th / 2 ), fa = B * CAM.foreAft * Math.sin( th );
		for ( const e of gait.events ) {
			const hard = body.ground.hard ?? 0.5, rough = body.ground.rough ?? 0.2, wet = 1 - smooth( .1, .6, body.depth );
			this.heel.kick( - CAM.bob * e.power * lerp( 0.10, 0.22, hard ) * wet );                    // 1.5 to 4 mm transient, none in deep water
			this.tRz = rough * 0.45 * DEG * ( this.rnd() * 2 - 1 ); this.tRx = rough * 0.30 * DEG * ( this.rnd() * 2 - 1 ); this.tRy = rough * 0.014 * ( this.rnd() * 2 - 1 );
			if ( e.kind === 'close' ) { this.settle.kick( 0.085 * CAM.bob ); this.tRx = this.tRy = this.tRz = 0; }
		}
		if ( body.slipped ) { this.slip.kick( .26 ); const l = Math.hypot( body.ground.gx, body.ground.gz ) || 1; this.slipX = - body.ground.gx / l; this.slipZ = - body.ground.gz / l; }
		if ( body.sliding ) { this.shake -= dt; if ( this.shake < 0 ) { this.shake = .10 + .09 * this.rnd(); this.heel.kick( ( this.rnd() - .5 ) * .12 * Math.min( 2, body.slideV ) * CAM.bob ); } }
		const heel = this.heel.step( 0, dt ), settle = this.settle.step( 0, dt ), slip = this.slip.step( 0, dt );
		// jump, land
		const dip = body.dipT >= 0 ? quintic( MOVE.jumpDip - body.dipT, MOVE.jumpDip, 0, 0, 0, body.vyJump ) : 0;   // a crouch that turns into the push: at take-off the head already has the speed of the jump
		if ( body.landed ) { if ( body.lie === 1 ) this.lieV = body.landed; else if ( body.landed > .5 ) { this.bend( body.landed, body.drop ); this.knee.t = body.landAge - dt; } }
		const land = this.land.step( 0, dt ), air = this.air.step( body.grounded || swim ? 0 : clamp( - body.vy / 4, - 0.6, 1 ), dt );
		let knee = 0, kr = 0; const K = this.knee; if ( K.on ) { K.t += dt; if ( K.t < K.T1 ) knee = quintic( K.t, K.T1, 0, - K.v, - K.D, 0 ); else { knee = quintic( K.t - K.T1, K.T2, - K.D, 0, 0, 0 ); if ( K.t > K.T1 + K.T2 ) K.on = false; } kr = K.roll * bump( K.t / ( K.T1 + K.T2 ) ); }
		if ( body.lie === 1 ) { const t = body.lieT; this.lieY = quintic( t, clamp( 3.0 / this.lieV, .15, .62 ), 0, - this.lieV, - 1.45, 0 ); this.lieP = 64 * DEG * quintic( t - .18, 1.5, 0, 0, 1, 0 ); this.lieR = 9 * DEG * bump( t / 1.5 ); }
		else if ( body.lie === 2 ) { const T = MOVE.lieUp, t = body.lieT; this.lieY = - 1.45 * ( 1 - quintic( t - .45, T - .45, 0, 0, 1, 0 ) ); this.lieP = 64 * DEG * ( 1 - quintic( t, T * .72, 0, 0, 1, 0 ) ); this.lieR = - 4 * DEG * bump( t / T ); }
		else if ( this.lieY || this.lieP ) { this.lieY *= Math.exp( - 8 * dt ); this.lieP *= Math.exp( - 8 * dt ); this.lieR = 0; if ( Math.abs( this.lieY ) + Math.abs( this.lieP ) < 1e-4 ) this.lieY = this.lieP = 0; }
		// lower: roofs, scrambling, sliding, climbing onto things
		const gl = body.slide?.on ? 1 : 0, sl = this.glide.step( gl, dt, gl ? 9 : 6 ), sink = this.sink.step( gl ? body.slide.eye - CAM.eye : 0, dt, gl ? 9 : 6.5 ), tip = this.tip.step( gl && v > 1 ? clamp( .5 * Math.atan( ( body.ground.gx * body.v.x + body.ground.gz * body.v.z ) / Math.max( body.speed, .5 ) ), - 17 * DEG, 8 * DEG ) * smooth( - 32 * DEG, - 6 * DEG, this.pitchT ) : 0, dt ), A = body.act, act = A.on && ! A.rescue ? bump( A.k ) : 0, roof = body.head < 1.80 ? ( Math.max( .80, body.head - .11 ) - CAM.eye ) * ( 1 - sl ) : 0; if ( gl && body.slide.bump > .8 ) this.settle.kick( .10 * Math.min( 4, body.slide.bump ) * CAM.bob );
		const low = this.low.step( Math.min( roof, - .10 * steep - ( body.sliding && ! gl ? .24 : 0 ) - .05 * body.squeezed ), dt, 8 ) - ( A.out ? .10 : A.over ? .20 : .30 ) * act, nodP = this.nod.step( ( - 1.6 * steep - ( body.sliding && ! gl ? 2.5 : 0 ) - 2.2 * body.edge ) * DEG, dt );
		// swimming: a slow breaststroke. Up on the breath, down on the glide
		let sw = 0, sp = 0, sr = 0; const wet = this.sub.step( swim ? 1 : 0, dt ); if ( swim || wet > .01 ) { const s = body.swim, ph = s ? s.phase : 0, going = this.stroke.step( swim && body.wantSwim ? s.sigma * ( 1 - .35 * s.dive ) : 0, dt ); if ( ph < this.lastPhase - .5 ) { this.strokes ++; if ( swim && this.mode !== 'gimbal' && s.dive < .1 && -- this.dunkIn < 0 ) { this.dunk = 0; this.dunkIn = 5 + Math.floor( 5 * this.rnd() ); } } this.lastPhase = ph; const g = CAM.bob / .7;
			sw = going * g * ( .034 * Math.cos( TAU * ( ph - .90 ) ) + .010 * Math.cos( 2 * TAU * ( ph - .06 ) ) ) + ( 1 - going ) * wet * .010 * g * Math.sin( TAU * .42 * this.t ); sp = going * g * 1.25 * DEG * Math.cos( TAU * ( ph - .92 ) ); sr = going * g * .8 * DEG * Math.sin( TAU * ( ( this.strokes & 1 ) + ph ) / 2 ); }
		if ( this.dunk >= 0 ) { this.dunk += dt / .75; sw -= .15 * bump( this.dunk ) * wet; if ( this.dunk >= 1 ) this.dunk = - 1; }
		// idle: breath, weight shift. Uphill, running and swimming make you breathe
		const work = Math.max( r > .5 ? 1 : 0, .85 * steep, body.wantMove && body.along > 14 ? .55 : 0, swim && body.wantSwim ? .5 : 0 );
		this.exert += ( work - this.exert ) * ( 1 - Math.exp( - dt / ( work > this.exert ? 25 : 14 ) ) );
		this.breath = ( this.breath + dt * lerp( 0.23, 0.42, this.exert ) ) % 1;
		const b = this.breath, inh = b < 0.42 ? 0.5 - 0.5 * Math.cos( Math.PI * b / 0.42 ) : 0.5 + 0.5 * Math.cos( Math.PI * ( b - 0.42 ) / 0.58 );
		const br = ( inh - 0.5 ) * lerp( 1, 2.2, this.exert ) * lerp( 1, 0.3, E ) * ( 1 - wet ), idle = 1 - E;
		this.shiftClock -= dt; if ( this.shiftClock < 0 ) { this.shiftClock = 6 + 9 * this.rnd(); this.shiftT = ( this.shiftT > 0 ? - 1 : 1 ) * ( 0.008 + 0.010 * this.rnd() ); }
		const shift = this.shift.step( idle > 0.9 && ! body.lie && ! swim ? this.shiftT : 0, dt );
		// lean into turns from real lateral acceleration
		const aR = body.a.x * cy - body.a.z * sy, aF = - body.a.x * sy - body.a.z * cy;
		const keep = 1 - CAM.horizonLock;
		const lean = this.roll.step( body.grounded || swim ? softClamp( - CAM.leanRatio * Math.atan( aR / G ) * keep, lerp( CAM.leanMax, 6, sl ) * DEG ) : 0, dt );
		// the ground runs through under the seat: its bumps come quicker the quicker one is. Tied to the way, not to the clock
		this.rattle += gl && body.grounded ? v * dt : 0; const D = this.rattle, buzz = sl * CAM.bob * Math.min( 1, v / 7 ) * ( .004 + .020 * ( body.ground.rough ?? .2 ) ) * ( Math.sin( 2.3 * D ) + .6 * Math.sin( 5.9 * D + 1 ) + .35 * Math.sin( 9.7 * D + 2 ) );
		const nod = this.lean.step( - 0.045 * DEG * aF, dt );
		// stabiliser wander, larger when still so the frame is alive, always under 0.2 deg/s
		const wa = lerp( 0.16, 0.10, E ) * DEG, t = this.t;
		o.yaw = yaw + this.addYaw + wa * sines( t, 1.3 ) + CAM.bob * E * CAM.yawStep * DEG * side * Math.cos( th / 2 );
		o.pitch = clamp( pitch + wa * 0.7 * sines( t, 4.1 ) - CAM.residual * up / CAM.hfd + nod + nodP + this.rx.step( this.tRx * E, dt ) + 0.05 * DEG * 2 * br + land * 0.16 + buzz * .22 + knee * 0.075 - settle * 0.15 - air * 1.0 * DEG + dip * 0.10 + this.addPitch + tip + this.tilt + this.lieP + sp - 5 * DEG * act - slip * .10, - 89 * DEG, 89 * DEG );
		o.roll = lean + kr + this.lieR + sr + CAM.bob * E * CAM.rollStep * DEG * - side * Math.sin( th / 2 ) + this.rz.step( this.tRz * E, dt ) + wa * 0.5 * sines( t, 7.7 ) - shift * 0.12 + ( this.slipX * cy - this.slipZ * sy ) * slip * - .22 + 1.4 * DEG * Math.sin( TAU * A.k ) * act;
		// position: heading frame offsets, then neck pivot
		const X = lat + shift + 0.0015 * sines( t * 1.7, 9 ), Y = up + heel + land + lerp( knee, - .30 * Math.tanh( - knee / .45 ), sl ) + this.lieY + low + sink + buzz + sw + dip + this.ry.step( this.tRy * E, dt ) + 0.0035 * br - Math.abs( settle ) * 0.35, F = fa + settle;
		const cp = Math.cos( pitch ), sn = Math.sin( pitch ), nf = CAM.neckFwd * cp - CAM.neckUp * sn, nu = CAM.neckUp * cp + CAM.neckFwd * sn - CAM.neckUp;
		o.x = body.p.x + cy * X - sy * ( F + nf - CAM.neckFwd ) + this.slipX * slip;
		o.z = body.p.z - sy * X - cy * ( F + nf - CAM.neckFwd ) + this.slipZ * slip;
		o.y = this.gy.x + this.eyeH + Y + nu * ( 1 - .8 * wet );
		o.fov = this.fov.step( CAM.fov + CAM.fovRun * r * ( 1 - sl ) + 11 * smooth( 3, 12, v ) * sl + this.fovBias, dt );
		return o;
	}
}
