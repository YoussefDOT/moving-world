// swim.js - water for the body. One force model from the knee to 9 m deep, so there is no mode switch to feel: drag slows you, buoyancy lifts you, the toes find the bed again.
// installSwim( ctx ) wraps Body.sub and Rig.update on this one player. Below 0.85 m the normal body walks (slopes, steps, jumps); deeper it is handled here.
import { MOVE } from './body.js';
const sat = ( t ) => t < 0 ? 0 : t > 1 ? 1 : t, ss = ( a, b, t ) => { t = sat( ( t - a ) / ( b - a ) ); return t * t * ( 3 - 2 * t ); }, mix = ( a, b, t ) => a + ( b - a ) * t, DEG = Math.PI / 180;
export const SWIM = { eye: 1.68, height: 1.78, density: 0.94, lift: 1.07, quad: 1.0, lin: 1.75, kick: 1.9, push: 80, cruise: 0.72, brisk: 1.15, under: 0.86, stroke: 2.1, glide: 0.38, from: 0.85 };
export const wadeArea = ( d ) => d <= 0 ? 0 : 0.24 * Math.min( d, 0.5 ) + ( d > 0.5 ? 0.295 * Math.min( d - 0.5, 0.45 ) : 0 ) + ( d > 0.95 ? 0.38 * ( d - 0.95 ) : 0 );
/** Walking speed limit from drag, blended with the dry speed. */
export function wadeSpeed( v0, d ) { if ( d < 0.01 ) return v0; const vd = Math.sqrt( ( v0 > 2.4 ? 2.6 : 1 ) * SWIM.push / ( 500 * wadeArea( d ) ) ); return ( v0 ** - 4 + vd ** - 4 ) ** - 0.25; }

export class Swim {
	constructor( body, world, flow ) { Object.assign( this, { body, world, flow, phase: 0, sigma: 0, sub: 0, depth: 0, eyeOver: 9, air: 0, dive: 0, mantle: null, events: [], under: false, active: false, up: false, down: false, bob: 0 } ); this.look = { x: 0, y: 0, z: - 1 }; this.hits = []; this.sup = { y: 0, ny: 1 }; }
	support( x, z, y ) { const s = this.world.support( x, z, y ); this.sup.y = s.y; this.sup.ny = s.ny; return s; }
	step( h, wish, gait ) {
		const b = this.body, p = b.p, S = SWIM, W = this.world, ox = p.x, oz = p.z; if ( this.mantle ) return this.climb( h );
		const lvl = W.waterY( p.x, p.z ) + this.bob, gs = W.support( p.x, p.z, p.y + MOVE.stepUp ), gy = gs.y; b.ground = gs; if ( ! ( lvl > - 1e8 ) ) { this.active = false; b.grounded = p.y <= gy + 0.02; return; }
		this.depth = lvl - gy; this.sub = lvl - p.y; b.depth = Math.max( 0, this.sub ); const f = sat( this.sub / S.height ), eye = p.y + S.eye - lvl, look = this.look, wl = Math.min( 1, Math.hypot( wish.x, wish.z ) ), under = eye < - 0.05; this.eyeOver = eye; b.wantMove = wl > 0.02;
		const sigma = this.sigma = ss( 1.15, 1.5, this.sub ) * ss( 1.25, 1.55, this.depth ), want = sigma > 0.6 && ( this.down || ( wl > 0.3 && look.y < ( under ? - 0.12 : - 0.5 ) ) ); this.dive += ( ( want ? 1 : 0 ) - this.dive ) * ( 1 - Math.exp( - h / 0.25 ) );
		// along the water: wading speed near the ground, stroke-pulsed swimming when afloat, and the current
		const T = S.stroke * ( gait > 2.4 ? 0.72 : 1 ); if ( wl > 0.05 && sigma > 0.3 ) { const a = this.phase; this.phase = ( this.phase + h / T ) % 1; if ( this.phase < a ) this.events.push( { type: 'stroke', power: wl, under } ); } else if ( sigma > 0.3 ) this.phase = ( this.phase + h / 4.2 ) % 1;
		const pulse = 1 + S.glide * ( Math.exp( - 3.2 * this.phase ) * 1.9 - 0.57 ), vSwim = ( gait > 2.4 ? S.brisk : S.cruise ) * pulse * mix( 1, S.under / S.cruise, this.dive ), vWade = wadeSpeed( gait, Math.min( this.depth, this.sub ) ), sp = mix( vWade, vSwim, sigma ) * wl;
		const U = this.flow( p.x, p.z ), dV = Math.hypot( U.x, U.z ) * Math.max( this.depth, 0 ), drift = Math.max( sigma, 0.55 * sat( ( dV - 0.35 ) / 0.9 ) ), hz = Math.sqrt( Math.max( 0, 1 - look.y * look.y * this.dive ) ), k = 1 - Math.exp( - mix( 6, 1.9, sigma ) * h ), n = Math.max( wl, 1e-6 );
		b.v.x += ( wish.x / n * sp * hz + U.x * drift - b.v.x ) * k; b.v.z += ( wish.z / n * sp * hz + U.z * drift - b.v.z ) * k; b.a.x = b.a.z = 0; p.x += b.v.x * h; p.z += b.v.z * h;
		for ( let it = 0; it < 2; it ++ ) { const H = this.hits; H.length = 0; W.collide( p.x, p.z, p.y + MOVE.stepUp, p.y + MOVE.height, MOVE.radius, H ); for ( const c of H ) b.push( c.nx, c.nz, c.depth ); }
		// up and down: weight, buoyancy with lungs that shrink with depth, drag, and the kick that brings you up
		const G = 9.81, boyle = 1 - 0.075 * ( 1 - 1 / ( 1 + Math.max( 0, - eye ) / 10.2 ) ), B = G * S.lift * boyle * Math.min( 1, f / S.density ), v = b.vy; let a = - G + B - S.quad * f * v * Math.abs( v ) - S.lin * f * v * ( Math.abs( v ) < 1.2 ? 1 : 0.3 );
		if ( eye < 0.05 && v > - 1.2 && this.dive < 0.4 ) a += S.kick * Math.min( 1, ( 0.05 - eye ) / 0.35 ) * ( 1 - this.dive );
		if ( this.dive > 0.05 ) a += this.dive * ( ( wl * look.y * S.under * pulse + ( this.down ? - 0.6 : 0 ) - v ) * 2.6 - ( B - G ) );
		if ( this.up && eye < 0 ) a += ( 0.95 - v ) * 2.6;
		if ( b.jumpBuf > 0 ) { b.jumpBuf -= h; if ( b.grounded && this.sub < 1.3 ) { b.vy += 2.4 * ( 1 - 0.6 * f ); b.jumpBuf = 0; this.events.push( { type: 'hop' } ); } }
		if ( under ) { this.air += h; if ( this.air > 40 ) a += 0.5 * ss( 40, 60, this.air ); } else this.air = 0;                 // never a death timer, only a gentle rise
		b.vy += a * h; p.y += b.vy * h; const g2 = W.support( p.x, p.z, p.y + MOVE.stepUp ), onBed = p.y <= g2.y || ( b.vy <= 0 && sigma < 0.05 && p.y - g2.y < 0.12 );
		if ( onBed ) { p.y = Math.max( g2.y, p.y + ( g2.y - p.y ) * Math.min( 1, h * 14 ) ); if ( p.y < g2.y ) p.y = g2.y; if ( b.vy < 0 ) b.vy = 0; b.grounded = true; } else b.grounded = false;
		b.ground = g2; b.airT = 0; b.slopeV = 0;
		if ( under !== this.under && Math.abs( eye ) > 0.03 ) { this.events.push( { type: under ? 'submerge' : 'surface', speed: Math.abs( b.vy ) } ); this.under = under; }
		// climb onto docks, slabs and steep banks: 12 to 95 cm above the water, pushing towards it
		// and back onto what lies just under the water ( the Drowned Road ): there the top must rise like a wall, a beach is simply walked up. Space alone is enough when one looks at it
		if ( ( wl > 0.3 || this.up ) && this.sub > 0.7 && eye > - 0.25 ) { const lh = Math.hypot( look.x, look.z ) || 1, dx = wl > 0.3 ? wish.x / wl : look.x / lh, dz = wl > 0.3 ? wish.z / wl : look.z / lh; for ( const far of [ 0.66, 1.0 ] ) { const t = W.support( p.x + dx * far, p.z + dz * far, lvl + 1.0 ), over = t.y - lvl; if ( over > - 0.5 && over < 0.95 && t.y - p.y > ( over > 0.12 ? 0.45 : 0.7 ) && t.ny > 0.7 ) { this.mantle = { t: 0, T: 1.05 + 0.6 * Math.max( 0, over ), x0: p.x, y0: p.y, z0: p.z, x1: p.x + dx * ( far + 0.12 ), y1: t.y, z1: p.z + dz * ( far + 0.12 ) }; this.events.push( { type: 'climb', height: Math.max( 0.15, over ) } ); break; } } }
		const d = Math.hypot( p.x - ox, p.z - oz ); b.moved += d; b.gspeed = d / h; b.speed = Math.hypot( b.v.x, b.v.z );
	}
	climb( h ) { const m = this.mantle, b = this.body; m.t += h / m.T; const t = sat( m.t ), uy = 0.62 * ss( 0, 0.45, t ) + 0.38 * ss( 0.4, 1, t ), ux = ss( 0.3, 1, t );                          // press up first, then the knee comes over
		b.p.x = mix( m.x0, m.x1, ux ); b.p.y = mix( m.y0, m.y1, uy ); b.p.z = mix( m.z0, m.z1, ux ); b.v.x = b.v.z = b.vy = b.a.x = b.a.z = 0; b.gspeed = b.speed = 0; b.grounded = false; if ( t >= 1 ) { this.mantle = null; b.grounded = true; b.ground = this.world.support( b.p.x, b.p.z, b.p.y + 0.3 ); this.events.push( { type: 'out' } ); } }
}

export function installSwim( ctx ) {
	const { player } = ctx, { body, rig, world, input } = player, U = { x: 0, z: 0 }; if ( player.swim ) return player.swim; MOVE.maxWade = Infinity;                       // nobody treads on an invisible floor any more
	const swim = player.swim = new Swim( body, world, ( x, z ) => { const w = ctx.field.water( x, z ); U.x = w?.vx || 0; U.z = w?.vz || 0; return U; } ), walk = body.sub, turn = rig.update; let pitch = 0, roll = 0, lift = 0;
	body.sub = function ( h, wish, gait ) {
		const p = this.p, s = world.waterY( p.x, p.z ) - p.y; swim.up = input.keys.has( 'Space' ); swim.down = input.keys.has( 'KeyC' );
		if ( swim.mantle || ( ! this.frozen && s > ( swim.active ? SWIM.from - 0.12 : SWIM.from ) ) ) { if ( ! swim.active ) { swim.active = true; if ( ! this.grounded ) swim.events.push( { type: 'plunge', speed: - this.vy } ); } const y = rig.yawT, q = rig.pitchT, c = Math.cos( q ); swim.look.x = - Math.sin( y ) * c; swim.look.y = Math.sin( q ); swim.look.z = - Math.cos( y ) * c; this.dipT = - 1; swim.step( h, wish, gait ); return; }
		if ( swim.active ) { swim.active = false; swim.sigma = 0; swim.dive = 0; if ( swim.under ) { swim.under = false; swim.events.push( { type: 'surface', speed: 0.5 } ); } } walk.call( this, h, wish, gait );
	};
	rig.update = function ( dt, b, g ) {                                                                                                                                // the stroke, seen by a camera on the head
		const o = turn.call( this, dt, b, g ), on = swim.active ? swim.sigma * ( 1 - 0.6 * swim.dive ) : 0, q = swim.phase, moving = b.wantMove ? 1 : 0.25, k = 1 - Math.exp( - dt * 7 );
		const surge = Math.exp( - 5 * q ), pull = ss( 0.55, 0.8, q ) * ( 1 - ss( 0.88, 1, q ) ); let P = ( 1.1 * surge + 1.9 * pull ) * DEG * on * moving, R = 0.8 * DEG * Math.sin( Math.PI * 2 * q * 0.5 ) * on * moving, Y = ( 0.03 * surge - 0.035 * ss( 0.2, 0.5, q ) * ( 1 - pull ) + 0.045 * pull ) * on * moving;
		if ( swim.mantle ) { const t = swim.mantle.t; P -= 9 * DEG * Math.sin( Math.PI * sat( t * 1.15 ) ); R += 1.6 * DEG * Math.sin( Math.PI * 2 * t ); }
		pitch += ( P - pitch ) * k; roll += ( R - roll ) * k; lift += ( Y - lift ) * k; o.pitch += pitch; o.roll += roll; o.y += lift; return o;
	};
	return swim;
}
