// springs.js - closed-form springs. All are exact for any dt, so 30, 60 and 144 fps give the same motion.
export const TAU = Math.PI * 2, G = 9.81, DEG = Math.PI / 180;
export const clamp = ( x, a, b ) => x < a ? a : x > b ? b : x;
export const lerp = ( a, b, t ) => a + ( b - a ) * t;
export const smooth = ( a, b, x ) => { const t = clamp( ( x - a ) / ( b - a ), 0, 1 ); return t * t * ( 3 - 2 * t ); };
export const minJerk = ( t ) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * ( 10 + t * ( 6 * t - 15 ) );
export const softClamp = ( x, m ) => m * Math.tanh( x / m );

// Critically damped tracker. w = rate in 1/s. Lag behind a steadily moving goal = 2/w seconds,
// unless the goal velocity gv is supplied, in which case steady lag is zero.
export class Crit {
	constructor( w, x = 0 ) { this.w = w; this.x = x; this.v = 0; }
	step( goal, dt, w = this.w, gv = 0 ) {
		const e = this.x - ( goal - gv * dt ), ev = this.v - gv, j = ev + w * e, k = Math.exp( - w * dt );
		this.x = goal + ( e + j * dt ) * k;
		this.v = gv + ( ev - w * j * dt ) * k;
		return this.x;
	}
	set( x ) { this.x = x; this.v = 0; }
}

// Underdamped spring, f in Hz, z = damping ratio (< 1). kick(dv) injects velocity.
export class Spring {
	constructor( f, z ) { this.a = z * TAU * f; this.wd = TAU * f * Math.sqrt( 1 - z * z ); this.x = 0; this.v = 0; }
	step( goal, dt ) {
		const { a, wd } = this, e = this.x - goal, B = ( this.v + a * e ) / wd;
		const k = Math.exp( - a * dt ), c = Math.cos( wd * dt ), s = Math.sin( wd * dt );
		this.x = goal + k * ( e * c + B * s );
		this.v = k * ( ( B * wd - a * e ) * c - ( e * wd + a * B ) * s );
		return this.x;
	}
	kick( dv ) { this.v += dv; }
}
