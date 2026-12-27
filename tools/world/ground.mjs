// ground.mjs - which ground lies where: control map (two layers + blend + area id) and mask map (path, wet, grass, canopy), one texel per 2 m.
import { GROUND } from '../textures/ground.js'; import * as D from '../../src/world/data.js';
const id = n => { const i = GROUND.indexOf( n ); if ( i < 0 ) throw new Error( 'no ground layer ' + n ); return i; };
const GRASS = id( 'forrest_ground_01' ), DRY = id( 'withered_grass' ), LEAF = id( 'forest_leaves_02' ), LITTER = id( 'leaves_forest_ground' ), SOIL = id( 'forrest_ground_03' ), TRAIL = id( 'rocky_trail' ), GRAVEL = id( 'gravel_floor' ), PEBBLE = id( 'ganges_river_pebbles' ), MOSS = id( 'mossy_rock' ), CLIFF = id( 'rock_face_03' ), MUD = id( 'mud_forest' ), SAND = id( 'sand_03' ), SNOW = id( 'snow_02' ), COBBLE = id( 'mossy_cobblestone' ), COURT = id( 'grassy_cobblestone' ), PALE = id( 'rock_boulder_dry' );
// per area: main layer, second layer, share of the second (0..1), base grass density, tree canopy density, base wetness, layer of still-water beds
const AREA = {
	down:   [ GRASS, DRY,    .30, .95, .06, .00, MUD ],    lawn:   [ GRASS, LITTER, .14, 1.0, .16, .02, LEAF ],  stair:  [ MOSS,  GRASS,  .50, .50, .26, .05, PEBBLE ], cloud:  [ DRY, GRASS, .32, .80, .02, .05, GRAVEL ],
	amber:  [ DRY,   MUD,    .16, .95, .05, .00, MUD ],    canola: [ GRASS, SOIL,   .45, .60, .01, .00, MUD ],   hearth: [ DRY,   TRAIL,  .16, .88, .12, .00, MUD ],    lake:   [ LEAF, GRASS, .40, .72, .48, .10, MUD ],
	bone:   [ PALE,  PEBBLE, .36, .16, .00, .05, PALE ],   lily:   [ MOSS,  MUD,    .34, .45, .80, .40, MUD ],   hollow: [ LEAF,  GRASS,  .30, .34, .88, .12, LEAF ],  grey:   [ SOIL, MOSS,  .36, .36, .30, .50, GRAVEL ],
};
const A = D.BIOMES.map( b => AREA[ b[ 0 ] ] ), NL = 16;

export function rules( { A: S, G, S: st, M, N, j0, j1 } ) {
	const { ss, mix, sat, fbm, HALF } = G, H = S.H, w = new Float64Array( 12 ), l = new Float64Array( NL ), over = ( i, k ) => { if ( k <= 0 ) return; k = k > 1 ? 1 : k; for ( let q = 0; q < NL; q ++ ) l[ q ] *= 1 - k; l[ i ] += k; };
	const nearBig = o => { const i = o & 2047, j = o >> 11; for ( let b = - 2; b <= 2; b ++ ) for ( let a = - 2; a <= 2; a ++ ) { const q = S.body[ ( ( j + b ) & 2047 ) * M + ( ( i + a ) & 2047 ) ]; if ( q && q < st.spotFrom ) return true; } return false; };
	const at = ( x, z ) => H[ ( z & 4095 ) * N + ( x & 4095 ) ], P = st.pathF;
	for ( let j = j0; j < j1; j ++ ) for ( let i = 0; i < M; i ++ ) {
		const X = i * 2, Z = j * 2, x = X - HALF, z = Z - HALF, o = j * M + i, h = at( X, Z );
		const gx = ( at( X + 2, Z ) - at( X - 2, Z ) ) / 4, gz = ( at( X, Z + 2 ) - at( X, Z - 2 ) ) / 4, tan = Math.sqrt( gx * gx + gz * gz ), hollowness = ( at( X + 10, Z ) + at( X - 10, Z ) + at( X, Z + 10 ) + at( X, Z - 10 ) ) / 4 - h, bx = X / 8, bz = Z / 8, ix = bx | 0, iz = bz | 0, u = bx - ix, v = bz - iz;
		for ( let k = 0; k < 12; k ++ ) { const f = ( a, b ) => S.biome[ ( ( ( iz + b ) & 511 ) * 512 + ( ( ix + a ) & 511 ) ) * 12 + k ]; w[ k ] = ( ( f( 0, 0 ) * ( 1 - u ) + f( 1, 0 ) * u ) * ( 1 - v ) + ( f( 0, 1 ) * ( 1 - u ) + f( 1, 1 ) * u ) * v ) / 255; }
		let top = 0; for ( let k = 1; k < 12; k ++ ) if ( w[ k ] > w[ top ] ) top = k;
		const n1 = fbm( x, z, 1 / 38, 3, 81 ), n2 = fbm( x, z, 1 / 9, 2, 82 ), n3 = fbm( x, z, 1 / 90, 2, 61 );
		const dw = S.shore[ o ], wetNode = S.body[ o ] > 0, depth = wetNode ? S.lvl[ o ] - h : - 1, bid = S.body[ o ], small = bid >= st.spotFrom, still = bid <= D.LAKES.length || bid > D.LAKES.length + D.RIVERS.length;
		const pd = P.near( x, z ), ps = P.seg, kind = ps >= 0 ? D.PATHS[ P.line[ ps ] ].kind : '', cor = D.corridor( x, z ), ridge = S.ridge[ o ] / 127.5 - 1;

		// ---- layers
		l.fill( 0 ); let bank = 0, grass = 0, can = 0, wet = 0, bed = MUD, bw = 0;
		for ( let k = 0; k < 12; k ++ ) { const q = w[ k ]; if ( q < .01 ) continue; const a = A[ k ], t = ss( - .10, .16, .62 * n1 + .38 * n2 + ( a[ 2 ] - .5 ) * .85 ); l[ a[ 0 ] ] += q * ( 1 - t ); l[ a[ 1 ] ] += q * t; grass += q * a[ 3 ]; can += q * a[ 4 ]; wet += q * a[ 5 ]; if ( q > bw ) { bw = q; bed = a[ 6 ]; } }
		const high = ss( 150, 215, h + 18 * n1 ), forest = ss( .42, .72, can );
		over( LITTER, forest * ss( .02, .22, n1 ) * .8 );
		over( MOSS, high * ss( .32, .60, tan + .12 * n2 ) * .8 );                                                     // thin turf over rock on the high flanks
		over( GRAVEL, ss( .52, .70, tan + .08 * n2 ) * ss( - .05, - .28, ridge ) * ss( 90, 150, h ) );                // scree runs in the creases of steep ground
		over( GRAVEL, ss( .8, 2.2, hollowness ) * ss( 110, 170, h ) * .7 );                                          // and gathers at the foot of cliffs
		over( CLIFF, ss( .80, 1.12, tan + .10 * n2 ) );
		over( CLIFF, high * ss( .28, .55, ridge + .2 * n2 ) * .75 );                                                 // bare crests
		over( SNOW, ss( 304, 326, h + 14 * n1 + 9 * n2 ) * ss( 1.05, .72, tan ) );                                    // only the Horn and the Twins hold snow
		if ( dw < 14 || wetNode ) { const river = ! still, q = ( small ? .6 * ss( 1.4, 0, dw + 2 * n2 ) : ss( river ? 3.4 : 5.5, .4, dw + 1.6 * n2 ) * ( bid || dw < 6 && nearBig( o ) ? 1 : .35 ) ) * ss( 1.0, .55, tan );
			over( river ? PEBBLE : top === 8 ? PEBBLE : bid === 4 || top === 7 && n1 > .05 ? SAND : MUD, q * ( river ? .85 : .7 ) ); if ( top === 9 || top === 10 ) over( MOSS, ss( 5, 1, dw ) * .35 );
			if ( depth > .02 ) { const shelf = ss( 1.7, .5, depth ); if ( river ) { over( PEBBLE, 1 ); over( GRAVEL, ss( - .05, .25, n1 ) * .6 ); } else if ( bid <= D.LAKES.length ) { over( SAND, shelf ); over( MUD, 1 - shelf ); over( PEBBLE, shelf * ss( .08, .3, n1 ) * .8 ); if ( bid === 2 ) over( MUD, .8 ); if ( bid === 3 ) over( COURT, 1 ); } else if ( bed !== PALE ) over( bed, ss( .05, .5, depth ) * .85 ); } }
		// ---- things people laid
		if ( ps >= 0 ) { const wk = D.PATH_KINDS[ kind ].w;
			if ( kind === 'gravel' ) over( GRAVEL, ss( wk + 1.3, wk + .2, pd + .5 * n2 ) );
			if ( kind === 'road' ) over( COBBLE, ss( wk + .9, wk + .1, pd + .9 * Math.max( 0, n2 ) ) * ss( - .42, - .22, n1 ) );              // the old road, with gaps where grass took it back
			if ( kind === 'stair' && h < 150 && z < - 500 && z > - 1000 ) over( COBBLE, ss( wk + 1.0, wk, pd + .6 * n2 ) );
			if ( ps >= 0 && P.line[ ps ] === 11 && x < 190 && z > 1230 ) over( COBBLE, ss( 1.9, 1.0, pd + .8 * Math.max( 0, n2 ) ) * ss( - .3, - .1, n1 ) );   // last stretch to Farwater Bridge
			if ( l[ PALE ] > .3 && pd < 6 ) over( PEBBLE, ss( 4.5, 1.5, pd ) * .9 ); }                                     // the shader paints no dirt over ids >= 13
		if ( z > 740 && z < 1225 && Math.abs( x - 86 ) < 40 ) { const d = G.drownedRoad( x, z ); if ( d < 6 ) over( COBBLE, ss( 2.2, 1.2, d ) ); }
		{ const cx = x - 1110, cz = z + 830, r = Math.max( Math.abs( cx ) * .92, Math.abs( cz ) * .8 ); if ( r < 34 ) over( COURT, ss( 27, 24, r + 1.5 * n2 ) * ss( - .45, - .2, n1 + ( r < 12 ? .3 : 0 ) ) ); }
		{ const d = Math.hypot( x + 430, z - 690 ); if ( d < 24 ) over( GRAVEL, ss( 17, 12, d + 2 * n2 ) ); } { const d = Math.hypot( x - 300, z + 400 ); if ( d < 16 ) over( COBBLE, ss( 12, 7, d + 3 * n2 ) * .9 ); } { const d = Math.hypot( x + 1012, z - 748 ); if ( d < 20 ) over( TRAIL, ss( 13, 6, d + 3 * n2 ) * .8 ); }

		let a = 0, b = - 1; for ( let q = 1; q < NL; q ++ ) if ( l[ q ] > l[ a ] ) a = q; for ( let q = 0; q < NL; q ++ ) if ( q !== a && ( b < 0 || l[ q ] > l[ b ] ) ) b = q; const bl = l[ b ] / Math.max( 1e-6, l[ a ] + l[ b ] ); if ( bl < .02 ) b = a;
		const c = o * 4; S.control[ c ] = a; S.control[ c + 1 ] = b; S.control[ c + 2 ] = Math.round( bl * 255 ); S.control[ c + 3 ] = top;

		// ---- mask
		const paved = l[ COBBLE ] + l[ COURT ], bare = l[ CLIFF ] + l[ SNOW ] + .8 * l[ GRAVEL ] + .55 * l[ PALE ] + .5 * l[ PEBBLE ] + .7 * paved;
		grass *= ( .80 + .42 * n1 + .25 * n2 ) * ss( 1.15, .60, tan ) * ( 1 - .92 * sat( bare ) ) * ( 1 - .45 * forest * ss( - .1, .2, - n3 ) ); if ( pd < 3.6 ) grass *= pd < .75 ? 0 : mix( .30, 1, ss( .75, 3.5, pd ) );
		if ( depth > 0 ) grass *= ss( .28, .06, depth ); else if ( dw < 3 ) grass *= mix( .45, 1, ss( 0, 3, dw ) );
		can *= mix( .35, 1.25, ss( - .16, .20, n3 ) ) * ss( 1.05, .62, tan ) * ss( 215, 165, h ) * ( 1 - cor ) * ( 1 - sat( paved * 2 ) ); if ( pd < 9 ) can *= pd < 2 ? 0 : ss( 2, 3.6, pd ) * ( 1 + .2 * ss( 9, 4, pd ) ); if ( dw < 4 ) can *= depth > .35 ? 0 : ss( - .5, 3.5, dw ); if ( Math.hypot( x + 1016, z - 742 ) < 26 || Math.hypot( x + 430, z - 690 ) < 22 || Math.hypot( x - 1110, z + 830 ) < 34 || Math.hypot( x - 300, z + 400 ) < 22 ) can = 0;
		wet = Math.max( sat( 1 - dw / 6 ) ** 1.4, wet * ( .75 + .5 * n1 ) + .35 * ss( - .15, - .5, ridge ) * ss( 60, 110, h ) + .25 * ss( .2, .9, hollowness ) ); if ( depth > 0 ) wet = 1;
		S.mask[ c ] = Math.round( 255 * sat( pd / 16 ) ); S.mask[ c + 1 ] = Math.round( 255 * sat( wet ) ); S.mask[ c + 2 ] = Math.round( 255 * sat( grass ) ); S.mask[ c + 3 ] = Math.round( 255 * sat( can ) ); } }
