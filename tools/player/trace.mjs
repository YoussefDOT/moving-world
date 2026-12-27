// Camera traces for every change of state. node tools/player/trace.mjs [fps list] [--csv name]   Peak acceleration (m/s2), jerk (m/s3), turn rates (deg/s) of the eye.
import { plain, Walker, MOVE, CAM, setPace } from './lib.mjs';
const PACE = +( process.argv.find( a => a.startsWith( '--pace=' ) )?.slice( 7 ) ?? 2.4 ); setPace( PACE );
const D = 180 / Math.PI, only = process.argv.find( a => a.startsWith( '--only=' ) )?.slice( 7 ), csv = process.argv.includes( '--csv' ), FPS = process.argv.slice( 2 ).filter( a => /^\d+$/.test( a ) ).map( Number ); if ( ! FPS.length ) FPS.push( 30, 60, 120 );
const ramp = ( a, b, d ) => t => t < a ? 0 : t > b ? d : d * ( t - a ) / ( b - a ), lake = ( x ) => - Math.max( 0, x ) * .14;
export const CASES = {
	'walk steady': [ () => plain(), 6, t => [ 1, 0 ], 2 ],
	'start': [ () => plain(), 2, t => [ t > .2 ? 1 : 0, 0 ] ],
	'stop': [ () => plain(), 5, t => [ t < 3 ? 1 : 0, 0 ], 2.9 ],
	'start jog': [ () => plain(), 4, t => [ 1, 0, MOVE.jog ] ],
	'turn 90 in 1 s': [ () => plain(), 5, t => [ 1, 0, MOVE.walk, false, t > 2 && t < 3 ? Math.PI / 2 : 0 ], 1.9 ],
	'jump': [ () => plain(), 3, t => [ 1, 0, MOVE.walk, t > 1 && t < 1.05 ], .9 ],
	'step 17 cm stairs': [ () => { const w = plain(); for ( let i = 0; i < 12; i ++ ) w.addBox( 3 + i * .29 + 5, 0, 5, 3, 0, - 1, .17 * ( i + 1 ), true ); return w; }, 5, t => [ 1, 0 ], 1.2 ],
	'step 40 cm': [ () => { const w = plain(); w.addBox( 8, 0, 5, 3, 0, - 1, .40, true ); return w; }, 4, t => [ 1, 0 ], .8 ],
	'step down 40 cm': [ () => { const w = plain(); w.addBox( - 2, 0, 5, 3, 0, - 1, .40, true ); return w; }, 4, t => [ 1, 0 ], .8 ],
	'ramp 25 deg': [ () => plain( x => Math.max( 0, x - 3 ) * .466 ), 6, t => [ 1, 0 ], 1 ],
	'steep 45 deg': [ () => plain( x => Math.max( 0, x - 3 ) * 1 ), 9, t => [ 1, 0 ], 1 ],
	'climb .7': [ () => { const w = plain(); w.addBox( 8, 0, 5, 3, 0, - 1, .7, true ); return w; }, 6, t => [ 1, 0 ], .8 ],
	'climb 1.25': [ () => { const w = plain(); w.addBox( 8, 0, 5, 3, 0, - 1, 1.25, true ); return w; }, 6, t => [ 1, 0 ], .8 ],
	'climb 1.95': [ () => { const w = plain(); w.addBox( 8, 0, 5, 3, 0, - 1, 1.95, true ); return w; }, 8, t => [ 1, 0 ], .8 ],
	'vault 1.0 wall': [ () => { const w = plain(); w.addBox( 3, 0, .15, 3, 0, - 1, 1.0, true ); return w; }, 6, t => [ 1, 0 ], .8 ],
	'duck 1.4 beam': [ () => { const w = plain(); w.addBox( 4, 0, .2, 3, 0, 1.4, 1.7, true ); return w; }, 5, t => [ 1, 0 ], .8 ],
	'drop .8': [ () => { const w = plain(); w.addBox( - 2, 0, 5, 9, 0, - 1, .8, true ); return w; }, 5, t => [ 1, 0 ], .8 ],
	'drop 2': [ () => { const w = plain(); w.addBox( - 2, 0, 5, 9, 0, - 1, 2, true ); return w; }, 6, t => [ 1, 0 ], .8 ],
	'drop 4': [ () => { const w = plain(); w.addBox( - 2, 0, 5, 9, 0, - 1, 4, true ); return w; }, 7, t => [ 1, 0 ], .8 ],
	'fall 12, lie, rise': [ () => { const w = plain(); w.addBox( - 2, 0, 5, 9, 0, - 1, 12, true ); return w; }, 14, t => [ t < 3.5 || t > 9 ? 1 : 0, 0 ], .8 ],
	'trunk dead ahead': [ () => { const w = plain(); w.addCircle( 4, 0, .3, - 1, 9 ); return w; }, 7, t => [ 1, 0 ], .8 ],
	'house wall': [ () => { const w = plain(); w.addBox( 5, 0, .2, 9, 0, - 1, 4, true ); return w; }, 5, t => [ 1, 0 ], .8 ],
	'boulder 1 m': [ () => { const w = plain(); w.addDome( 4, .05, 1.2, 1, .4, - .3, 1, 2.6 ); return w; }, 9, t => [ 1, 0 ], .8 ],
	'gap .5': [ () => { const w = plain(); for ( const s of [ - 1, 1 ] ) { w.addCircle( 4, s * .65, .4, - 1, 9 ); w.addBox( 4, s * 3.1, .2, 2, 0, - 1, 9, true ); } return w; }, 6, t => [ 1, 0 ], .8 ],
	'scree 40 deg slide': [ () => plain( x => - Math.max( 0, Math.min( 30, x - 3 ) ) * .84, { surface: 'scree' } ), 12, t => [ t < 3 ? 1 : 0, 0 ], .8 ],
	'wade in, swim, back': [ () => plain( lake, { water: () => 0 } ), 60, t => [ t < 26 ? 1 : - 1, 0 ], .8 ],
	'swim, climb a dock': [ () => { const w = plain( () => - 3, { water: () => 0 } ); w.addBox( 9, 0, 4, 3, 0, .2, .45, true ); return w; }, 18, t => [ 1, 0 ], 1 ],
	'jump off a dock': [ () => { const w = plain( () => - 4, { water: () => 0 } ); w.addBox( - 1, 0, 4, 3, 0, .4, .6, true ); return w; }, 9, t => [ 1, 0 ], .8 ]
};
export function run( name, fps, seed = 5 ) { const [ make, T, input, from = 0 ] = CASES[ name ], w = make(), k = new Walker( w, seed ).place( 0, 0, - Math.PI / 2, /drop|fall|down/.test( name ) ? 99 : undefined ), dt = 1 / fps, P = []; if ( name === 'swim, climb a dock' ) k.b.place( 0, 0 );
	for ( let i = 0; i * dt < T; i ++ ) { const [ f, s = 0, g, j, turn = 0 ] = input( i * dt ); k.r.addLook( - turn * dt, 0 ); const o = k.drive( dt, f, s, g, j ); P.push( [ i * dt, o.x, o.y, o.z, o.yaw * D, o.pitch * D, o.roll * D, k.b.gspeed, k.b.p.y ] ); }
	const m = { a: 0, ay: 0, j: 0, w: 0, ta: 0, tj: 0, tw: 0, end: P.at( - 1 ) }; let pa = null; for ( let i = 1; i < P.length - 1; i ++ ) { const A = P[ i - 1 ], B = P[ i ], C = P[ i + 1 ], t = B[ 0 ], q = [ 1, 2, 3 ].map( n => ( C[ n ] - 2 * B[ n ] + A[ n ] ) / dt / dt ), a = Math.hypot( ...q ), r = Math.max( Math.abs( C[ 4 ] - B[ 4 ] ) * ( name.startsWith( 'turn' ) ? 0 : 1 ), Math.abs( C[ 5 ] - B[ 5 ] ), Math.abs( C[ 6 ] - B[ 6 ] ) ) / dt; if ( t > from ) { if ( a > m.a ) { m.a = a; m.ta = t; } m.ay = Math.max( m.ay, Math.abs( q[ 1 ] ) ); if ( pa ) { const j = Math.hypot( ...q.map( ( v, n ) => v - pa[ n ] ) ) / dt; if ( j > m.j ) { m.j = j; m.tj = t; } } if ( r > m.w ) { m.w = r; m.tw = t; } } pa = q; }
	return { m, P, k }; }
if ( process.argv[ 1 ].endsWith( 'trace.mjs' ) ) { console.log( 'case'.padEnd( 22 ) + FPS.map( f => ( '| ' + f + ' fps  acc   at   jerk  at   deg/s' ).padEnd( 42 ) ).join( '' ) );
	for ( const n in CASES ) { if ( only && ! n.includes( only ) ) continue; let s = n.padEnd( 22 ), e; for ( const f of FPS ) { const { m, P } = run( n, f ); e = m.end; s += ( '| ' + ( ' ' + m.a.toFixed( 1 ) ).padStart( 13 ) + ( '@' + m.ta.toFixed( 2 ) ).padStart( 6 ) + m.j.toFixed( 0 ).padStart( 6 ) + ( '@' + m.tj.toFixed( 2 ) ).padStart( 6 ) + m.w.toFixed( 0 ).padStart( 6 ) ).padEnd( 42 ); if ( csv ) for ( const r of P ) console.log( r.map( v => v.toFixed( 4 ) ).join( ',' ) ); } console.log( s + `| end x ${ e[ 1 ].toFixed( 1 ) } eye ${ e[ 2 ].toFixed( 2 ) } feet ${ e[ 8 ].toFixed( 2 ) }` ); } }
