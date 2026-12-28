// move.js - every number about how a person moves on land. Reports 04 (3.1) and 11 (4). Metres, seconds, degrees where noted.
export const MOVE = {
	stroll: 1.44, walk: 2.40, jog: 4.68,          // m/s. core/settings.js sets these from the pace slider (1.2 to 4.5)
	wStart: 8.5, wTurn: 8.0, wStop: 6.5,          // velocity-spring rates, 1/s
	wSprintUp: 3.2, wAir: 1.6, wWater: 3.5,
	radius: 0.32, thin: 0.17, skin: 0.30, brake: 12, height: 1.78, crouch: 1.0, stepUp: 0.42, snapDown: 0.45,
	upHalf: 34, downMin: 0.68,                    // slope in degrees that halves the pace going up; slowest share of flat speed going down
	vault: 1.30, pull: 2.0, pushSoon: 0.22, pushHard: 0.85, reach: 0.62,   // climb onto things: up to 1.3 m after a short push, up to 2 m if you mean it
	jumpH: 0.50, gUp: 9.81, gDown: 12.5, jumpDip: 0.13, coyote: 0.12, buffer: 0.15,
	back: 0.72, strafe: 0.86, hMax: 1 / 120,
	lieFrom: 5.0, lieRest: 1.5, lieUp: 2.4,       // falls above 5 m end on your back in the grass
	afloat: 0.85, ashore: 0.73                    // water depth at the feet where swim.js takes over / hands back
};
// first small slips, feet let go, steepest one can climb: degrees, dry. Wet ground loses up to WET of each.
export const GRIP = {
	grass: [ 32, 45, 50 ], tallGrass: [ 31, 44, 50 ], lawn: [ 32, 45, 50 ], leaves: [ 27, 40, 46 ], needles: [ 27, 40, 46 ], dirt: [ 30, 42, 47 ], gravel: [ 26, 38, 46 ], scree: [ 24, 34, 45 ],
	sand: [ 26, 34, 45 ], mud: [ 18, 35, 46 ], moss: [ 28, 43, 52 ], stone: [ 38, 52, 58 ], wood: [ 34, 48, 58 ], dock: [ 34, 48, 58 ], metal: [ 28, 42, 52 ], shallows: [ 28, 43, 52 ], snow: [ 20, 36, 46 ]
};
export const WET = [ 8, 5, 1 ], ROCK = GRIP.stone;
const clamp = ( x, a, b ) => x < a ? a : x > b ? b : x;
// Share of the flat speed. along = slope in the walking direction, cross = slope across it, degrees. Speed is measured along the slope.
// Real walkers ( Wood et al. 2023 ) lose more than half of their pace at 20 degrees. True, but nobody enjoys it: here a hill is felt, and still climbed.
// Up: 90 % at 8 degrees, 70 % at 20, 55 % at 30, 45 % at 40. Down: as they really walk, but never slower than two thirds. Who wants to be quicker slides ( slide.js )
export function gradeSpeed( along, cross ) {
	const side = Math.exp( - .0050 * cross ); if ( along > 0 ) return side / ( 1 + ( along / MOVE.upHalf ) ** 1.5 );
	return side * Math.max( MOVE.downMin, Math.exp( - .00965 * along - .00187 * along * along ) );
}
// Wading: legs push with about 80 N (more for a fast walker or a runner) against the drag of what is under water. area = immersed front, m2
export const wadeArea = ( d ) => d <= 0 ? 0 : .24 * Math.min( d, .5 ) + ( d > .5 ? .295 * Math.min( d - .5, .45 ) : 0 ) + ( d > .95 ? .38 * ( d - .95 ) : 0 );
export function wade( v, d, gait ) { if ( d < .01 || v < 1e-3 ) return v; const F = 80 * clamp( MOVE.walk / 1.7, .8, 1.9 ) * ( gait > MOVE.walk * 1.3 ? 2.2 : 1 ), vd = Math.sqrt( F / ( 500 * wadeArea( d ) ) ); return ( v ** - 4 + vd ** - 4 ) ** - .25; }
// quintic between two states with zero acceleration at both ends: every kinematic move is built from these, so nothing jerks
export function quintic( t, T, x0, v0, x1, v1 ) { if ( t <= 0 ) return x0; if ( t >= T ) return x1; const s = t / T, d = x1 - x0, a = v0 * T, b = v1 * T; return x0 + a * s + s * s * s * ( ( 10 * d - 6 * a - 4 * b ) + s * ( ( - 15 * d + 8 * a + 7 * b ) + s * ( 6 * d - 3 * a - 3 * b ) ) ); }
