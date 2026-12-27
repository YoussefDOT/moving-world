// Tree generator. Pure JS (no three), so it runs in workers and in node. Deterministic for ( species, seed ).
// growPlant() -> skeleton { tubes, leaves, perches }    pack() -> typed arrays ready for the GPU (see trees.js)
export const GOLD = 2.399963, TAU = Math.PI * 2, LEAF_WORDS = 6, FAR_SHARE = .3;
export const GEN = 20;                                                       // raise after any change that alters the geometry, then run tools/trees/bake.mjs. Baked trees of another version are ignored and grown again at load
export const BARK_UV = [ 32, 64, 8, 8 ], FOL = 16;                             // range of the packed bark values ( u, v, base radius, radius ); cells per axis of the foliage density grid
export function rng( s ) { return () => { s = ( s + 0x6D2B79F5 ) | 0; let t = Math.imul( s ^ ( s >>> 15 ), 1 | s ); t = ( t + Math.imul( t ^ ( t >>> 7 ), 61 | t ) ) ^ t; return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296; }; }

// ---------------------------------------------------------------- small vectors
const dot = ( a, b ) => a[ 0 ] * b[ 0 ] + a[ 1 ] * b[ 1 ] + a[ 2 ] * b[ 2 ];
const cross = ( a, b ) => [ a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ], a[ 2 ] * b[ 0 ] - a[ 0 ] * b[ 2 ], a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] ];
const norm = ( a ) => { const l = Math.hypot( a[ 0 ], a[ 1 ], a[ 2 ] ) || 1; a[ 0 ] /= l; a[ 1 ] /= l; a[ 2 ] /= l; return a; };
const mad = ( a, b, k ) => [ a[ 0 ] + b[ 0 ] * k, a[ 1 ] + b[ 1 ] * k, a[ 2 ] + b[ 2 ] * k ];
const mixv = ( a, b, k ) => [ a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * k, a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * k, a[ 2 ] + ( b[ 2 ] - a[ 2 ] ) * k ];
const rot = ( v, k, a ) => { const c = Math.cos( a ), s = Math.sin( a ), d = dot( k, v ) * ( 1 - c ), x = cross( k, v ); return [ v[ 0 ] * c + x[ 0 ] * s + k[ 0 ] * d, v[ 1 ] * c + x[ 1 ] * s + k[ 1 ] * d, v[ 2 ] * c + x[ 2 ] * s + k[ 2 ] * d ]; };
const clamp = ( x, a = 0, b = 1 ) => ( x < a ? a : x > b ? b : x ), lerp = ( a, b, t ) => a + ( b - a ) * t;
const anyPerp = ( d ) => { let n = cross( [ 1, 0, 0 ], d ); if ( dot( n, n ) < .05 ) n = cross( [ 0, 0, 1 ], d ); return norm( n ); };

const sample = ( rings, t ) => {
  const f = clamp( t, 0, .9999 ) * ( rings.length - 1 ), i = f | 0, k = f - i, a = rings[ i ], b = rings[ i + 1 ];
  return { p: mixv( a.p, b.p, k ), d: norm( mixv( a.d, b.d, k ) ), n: norm( mixv( a.n, b.n, k ) ), r: lerp( a.r, b.r, k ), f1: lerp( a.f1, b.f1, k ), f2: lerp( a.f2, b.f2, k ) };
};

// Wind weights are continuous along every branch: ph1/f1 belong to the limb, ph2/f2 start at 0 on each second-order branch.
export function growPlant( sp, seed ) {
  const R = rng( seed ), r = () => R() * 2 - 1, tubes = [], leaves = [], perches = [], dead = sp.dead || 0;
  // Crown envelope: limbs reach for it and twigs stop at it, so the silhouette is a full, lobed shape and not the sum of accidents. prof( h ) is the radius over the height of the crown.
  const E = sp.shape, k0 = R() * 6.28, k1 = R() * 6.28, lump = E?.lump ?? .12, ox = E?.off?.[ 0 ] ?? 0, oz = E?.off?.[ 1 ] ?? 0;
  const env = E ? ( p ) => { const h = ( p[ 1 ] - E.y0 ) / ( E.y1 - E.y0 ); if ( h >= 1 || h <= 0 ) return h >= 1 ? 1 + ( h - 1 ) * 4 : E.open ? Math.hypot( p[ 0 ], p[ 2 ] ) / ( E.r * Math.max( .3, E.prof( .02 ) ) ) : 1 - h * 4; const x = p[ 0 ] - ox * h, z = p[ 2 ] - oz * h, a = Math.atan2( z, x ), l = 1 + lump * ( Math.sin( a * 2 + k0 + h * 3 ) * .6 + Math.sin( a * 3 + k1 - h * 7 ) * .7 + Math.sin( a * 5 + k0 * 3 + h * 11 ) * .45 ); return Math.hypot( x, z ) / ( E.r * E.prof( h ) * l + .02 ); } : null;
  const reach = ( p, d ) => { let q = p, l = 0; const st = Math.max( .1, E.r * .04 ); while ( l < E.r * 1.6 ) { q = mad( q, d, st ); l += st; if ( env( q ) > 1 ) break; } return l; };
  const grow = ( lv, p, d, len, rad, w ) => {
    const L = sp.levels[ lv ], S = Math.max( 2, Math.round( L.seg || len / L.step ) ), h = len / S, rings = [];
    p = p.slice(); d = norm( d.slice() ); let n = anyPerp( d ), v = 0;
    const f1 = w.f1, f2 = w.f2, flex = L.flex || 0, second = lv >= 2;
    for ( let s = 0; s <= S; s ++ ) {
      const t = s / S; let q = rad * ( 1 - ( 1 - L.tip ) * Math.pow( t, L.tp || 1 ) );
      if ( lv > 0 ) q *= 1 + .28 * Math.pow( Math.max( 0, 1 - t / .1 ), 2 );
      rings.push( { p: p.slice(), d: d.slice(), n: n.slice(), r: q, v, f1: second ? f1 : f1 + flex * t, f2: second ? f2 + flex * t : 0 } ); if ( s === S ) break;
      const e = [ d[ 0 ] + r() * L.gn, d[ 1 ] + r() * L.gn * .6, d[ 2 ] + r() * L.gn ];
      e[ 1 ] += ( Array.isArray( L.trop ) ? lerp( L.trop[ 0 ], L.trop[ 1 ], t ) : L.trop ) * h;                                     // tropism per metre: + to the light, - hangs
      if ( lv === 0 && sp.bend ) { const b = sp.bend( t, h ); e[ 0 ] += b[ 0 ]; e[ 1 ] += b[ 1 ]; e[ 2 ] += b[ 2 ]; }
      norm( e ); const ax = cross( d, e ), sn = Math.hypot( ax[ 0 ], ax[ 1 ], ax[ 2 ] ); if ( sn > 1e-6 ) { ax[ 0 ] /= sn; ax[ 1 ] /= sn; ax[ 2 ] /= sn; n = rot( n, ax, Math.atan2( sn, dot( d, e ) ) ); }
      if ( sp.floor !== undefined && lv > 0 && p[ 1 ] + e[ 1 ] * h < sp.floor ) { if ( L.stopAtFloor ) break; e[ 1 ] = Math.max( e[ 1 ], ( sp.floor - p[ 1 ] ) / h + .12 ); norm( e ); }
      p = mad( p, e, h ); v += h; d = e;
      if ( env && lv > 1 && s > 0 && env( p ) > 1.02 + .1 * R() ) { rings.push( { p: p.slice(), d: d.slice(), n: n.slice(), r: rad * L.tip, v, f1: second ? f1 : f1 + flex * t, f2: second ? f2 + flex * t : 0 } ); break; }
    }
    if ( rings.length < 2 ) return;
    if ( L.cap ) { const e = rings[ rings.length - 1 ]; for ( const q of [ .93, 0 ] ) rings.push( { ...e, p: mad( e.p, e.d, q ? .012 : .02 ), r: e.r * q, v: v + ( q ? .03 : .3 ) } ); }
    if ( rad > sp.minTube ) tubes.push( { rings, sides: L.sides, lv, ph1: w.ph1, ph2: w.ph2, r0: rings[ 0 ].r, len: v } );
    if ( lv === 1 && v > .6 ) { const g = rings[ Math.round( ( rings.length - 1 ) * ( .55 + .3 * R() ) ) ]; if ( Math.abs( g.d[ 1 ] ) < .75 && g.r > .012 ) perches.push( [ g.p[ 0 ], g.p[ 1 ] + g.r, g.p[ 2 ] ] ); }
    if ( L.leaf && ! sp.noLeaves ) {
      const lf = sp.leaf, N = Math.max( 1, Math.round( v * ( 1 - L.leaf.from ) * lf.perM * ( L.leaf.k || 1 ) ) );
      for ( let i = 0; i < N; i ++ ) {
        if ( dead && R() < dead ) continue;
        const t = L.leaf.from + ( 1 - L.leaf.from ) * ( i + R() ) / N, g = sample( rings, t ), rd = rot( g.n, g.d, i * GOLD + r() * .5 );
        if ( lf.flat ) { rd[ 1 ] *= 1 - lf.flat; norm( rd ); }
        const dir = norm( [ g.d[ 0 ] * lf.fwd + rd[ 0 ] * lf.out + r() * .25, g.d[ 1 ] * lf.fwd + rd[ 1 ] * lf.out - lf.hang + r() * .2, g.d[ 2 ] * lf.fwd + rd[ 2 ] * lf.out + r() * .25 ] );
        let sd = cross( dir, [ 0, 1, 0 ] ); if ( dot( sd, sd ) < 1e-3 ) sd = [ 1, 0, 0 ]; sd = rot( norm( sd ), dir, r() * lf.roll );
        const nn = cross( sd, dir ); if ( nn[ 1 ] < 0 && lf.roll < 2 ) { nn[ 0 ] *= - 1; nn[ 1 ] *= - 1; nn[ 2 ] *= - 1; }
        leaves.push( { p: mad( g.p, rd, g.r ), d: dir, n: nn, s: lf.size * ( 1 + r() * lf.sv ) * ( lf.taper ? 1 - lf.taper * t : 1 ), ph1: w.ph1, ph2: w.ph2, f1: g.f1, f2: g.f2 } );
      }
    }
    const C = L.kids; if ( ! C || rings.length < 3 ) return;
    const N = Math.round( C.n * ( C.perLen ? v : 1 ) ), depth = sp.levels.length - 1 - lv, slim = sp.noLeaves || sp.levels.length < 3 ? 1 : depth === 1 ? .42 : depth === 2 && lv > 0 ? .8 : 1;       // the last twigs are thin: what one sees of them is leaves
    for ( let i = 0; i < N; i ++ ) {
      let t, az;
      if ( C.whorl ) { const wh = ( i / C.whorl ) | 0, W = Math.ceil( N / C.whorl ); t = C.a + ( C.b - C.a ) * ( wh + .5 + r() * .18 ) / W; az = ( i % C.whorl ) / C.whorl * TAU + wh * 1.1 + r() * .25; }
      else { t = C.a + ( C.b - C.a ) * ( i + .5 + r() * .4 ) / N; az = i * GOLD + r() * .45 + ( C.az || 0 ); }
      const g = sample( rings, t ), u = ( t - C.a ) / ( C.b - C.a ), an = ( lerp( C.ang[ 0 ], C.ang[ 1 ], u ) + r() * C.av ) * Math.PI / 180;
      let cd = rot( rot( g.d, g.n, an ), g.d, az ); if ( C.flat ) cd[ 1 ] *= 1 - C.flat; if ( C.up ) cd = mixv( cd, [ 0, 1, 0 ], C.up );
      const ev = C.env( u, cd ), cl = E && lv === 0 ? Math.max( .12 * E.r, reach( g.p, cd ) * ( C.fill ?? .94 ) * ( 1 + r() * C.lv * .5 ) ) : v * C.len * ev * ( 1 + r() * C.lv ); if ( cl < .05 ) continue;
      const cw = lv === 0 ? { ph1: R(), ph2: 0, f1: 0, f2: 0 } : lv === 1 ? { ph1: w.ph1, ph2: R(), f1: g.f1, f2: 0 } : { ph1: w.ph1, ph2: w.ph2, f1: g.f1, f2: g.f2 };
      grow( lv + 1, g.p, cd, cl, Math.max( Math.min( g.r * .82, rad * C.rr * slim * Math.sqrt( E && lv === 0 ? clamp( cl / E.r, .15, 1.2 ) : ev ) ), sp.rmin ), cw );
    }
  };
  const stems = sp.stems ?? 1, y0 = sp.y0 ?? - .5;
  for ( let i = 0; i < stems; i ++ ) {
    const a = i * TAU / stems + r() * .5, q = stems > 1 ? ( sp.spread || .3 ) * ( .6 + .4 * R() ) : 0, o = stems > 1 ? ( sp.stemLean || .3 ) : 0;
    grow( 0, [ Math.cos( a ) * q, y0, Math.sin( a ) * q ], [ Math.cos( a ) * o + r() * sp.lean + ( sp.leanDir ? sp.leanDir[ 0 ] : 0 ), 1, Math.sin( a ) * o + r() * sp.lean + ( sp.leanDir ? sp.leanDir[ 1 ] : 0 ) ], ( sp.H - y0 ) * ( stems > 1 ? 1 - .25 * R() : 1 ), sp.R * ( stems > 1 ? .75 + .25 * R() : 1 ), { ph1: 0, ph2: 0, f1: 0, f2: 0 } );
  }
  if ( sp.extra ) sp.extra( { sp, R, r, tubes, leaves, perches, grow } );
  return { tubes, leaves, perches, solids: sp.solids?.( { tubes } ) };
}

// ---------------------------------------------------------------- clipped shapes (yew, hedge): a skin of short sprays over a solid form
export function clipPlant( sp, seed ) {
  const R = rng( seed ), r = () => R() * 2 - 1, leaves = [], tubes = [], { sdf, box, n } = sp.clip, lf = sp.leaf, dk = ( sp.clip.depth ?? .28 ) / .28;
  let guard = 0;
  while ( leaves.length < n && guard ++ < n * 60 ) {
    const p = [ r() * box[ 0 ], R() * box[ 1 ], r() * box[ 2 ] ], d = sdf( p ); if ( d > .02 || d < - .28 * dk || R() > Math.exp( d * 9 / dk ) ) continue;
    const e = .02, g = norm( [ sdf( [ p[ 0 ] + e, p[ 1 ], p[ 2 ] ] ) - d, sdf( [ p[ 0 ], p[ 1 ] + e, p[ 2 ] ] ) - d, sdf( [ p[ 0 ], p[ 1 ], p[ 2 ] + e ] ) - d ] );
    const dir = norm( [ g[ 0 ] + r() * .9, g[ 1 ] + .25 + r() * .9, g[ 2 ] + r() * .9 ] ); let sd = norm( cross( dir, [ r(), r(), r() ] ) );
    leaves.push( { p, d: dir, n: cross( sd, dir ), s: lf.size * ( 1 + r() * lf.sv ), ph1: 0, ph2: R(), f1: 0, f2: .06, skin: g, depth: clamp( 1 + d * 5 / dk ) } );
  }
  const rings = []; for ( let i = 0; i < 4; i ++ ) rings.push( { p: [ 0, - .3 + i * .35, 0 ], d: [ 0, 1, 0 ], n: [ 1, 0, 0 ], r: sp.R, v: i * .35, f1: 0, f2: 0 } );
  tubes.push( { rings, sides: 8, lv: 0, ph1: 0, ph2: 0, r0: sp.R, len: 1 } );
  return { tubes, leaves, perches: [] };
}

// ---------------------------------------------------------------- light inside the crown
// Leaf area in a coarse grid; for each cell the open share of 26 directions as a constant + linear term, and the sky share.
function crownLight( leaves, k, bounds ) {
  const { min, max } = bounds, ext = [ 0, 1, 2 ].map( ( i ) => Math.max( .2, max[ i ] - min[ i ] ) ), cell = Math.max( ...ext ) / 26, dim = ext.map( ( e ) => Math.ceil( e / cell ) + 2 ), [ nx, ny, nz ] = dim;
  const den = new Float32Array( nx * ny * nz ), at = ( x, y, z ) => ( z * ny + y ) * nx + x, org = min.map( ( m ) => m - cell );
  for ( const l of leaves ) den[ at( ( l.p[ 0 ] - org[ 0 ] ) / cell | 0, ( l.p[ 1 ] - org[ 1 ] ) / cell | 0, ( l.p[ 2 ] - org[ 2 ] ) / cell | 0 ) ] += l.area;
  for ( let i = 0; i < den.length; i ++ ) den[ i ] *= k * .5 / ( cell * cell );                                     // optical depth of one cell
  const dirs = []; for ( let z = - 1; z <= 1; z ++ ) for ( let y = - 1; y <= 1; y ++ ) for ( let x = - 1; x <= 1; x ++ ) if ( x || y || z ) { const l = Math.hypot( x, y, z ); dirs.push( [ x, y, z, l, x / l, y / l, z / l, Math.max( 0, y / l + .25 ) ] ); }
  const sky = dirs.reduce( ( s, d ) => s + d[ 7 ], 0 ), out = new Float32Array( den.length * 5 ), done = new Uint8Array( den.length );
  const solve = ( cx, cy, cz ) => {
    const i = at( cx, cy, cz ), o = i * 5; if ( done[ i ] ) return o; done[ i ] = 1; let a = 0, bx = 0, by = 0, bz = 0, s = 0;
    for ( const d of dirs ) {
      let x = cx, y = cy, z = cz, od = den[ i ] * .5;
      for ( let q = 0; q < 26; q ++ ) { x += d[ 0 ]; y += d[ 1 ]; z += d[ 2 ]; if ( x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz ) break; od += den[ at( x, y, z ) ] * d[ 3 ]; if ( od > 6 ) break; }
      const T = Math.exp( - od ); a += T; bx += T * d[ 4 ]; by += T * d[ 5 ]; bz += T * d[ 6 ]; s += T * d[ 7 ];
    }
    out[ o ] = a / 26; out[ o + 1 ] = 3 * bx / 26; out[ o + 2 ] = 3 * by / 26; out[ o + 3 ] = 3 * bz / 26; out[ o + 4 ] = s / sky; return o;
  };
  return ( p, res ) => {
    const f = [ 0, 1, 2 ].map( ( i ) => clamp( ( p[ i ] - org[ i ] ) / cell - .5, 0, dim[ i ] - 1.001 ) ), i0 = f.map( Math.floor ), k3 = f.map( ( q, i ) => q - i0[ i ] ); res.fill( 0 );
    for ( let c = 0; c < 8; c ++ ) { const x = c & 1, y = c >> 1 & 1, z = c >> 2, w = ( x ? k3[ 0 ] : 1 - k3[ 0 ] ) * ( y ? k3[ 1 ] : 1 - k3[ 1 ] ) * ( z ? k3[ 2 ] : 1 - k3[ 2 ] ); if ( w < 1e-4 ) continue; const o = solve( i0[ 0 ] + x, i0[ 1 ] + y, i0[ 2 ] + z ); for ( let j = 0; j < 5; j ++ ) res[ j ] += out[ o + j ] * w; }
    return res;
  };
}

// ---------------------------------------------------------------- packing
const oct = ( v ) => { const s = Math.abs( v[ 0 ] ) + Math.abs( v[ 1 ] ) + Math.abs( v[ 2 ] ) || 1; let x = v[ 0 ] / s, y = v[ 1 ] / s; if ( v[ 2 ] < 0 ) { const a = ( 1 - Math.abs( y ) ) * ( x < 0 ? - 1 : 1 ), b = ( 1 - Math.abs( x ) ) * ( y < 0 ? - 1 : 1 ); x = a; y = b; } return u8( x * .5 + .5 ) | u8( y * .5 + .5 ) << 8; };
const u8 = ( x ) => Math.round( clamp( x ) * 255 ), u16 = ( x ) => Math.round( clamp( x ) * 65535 );

// the thinned whole crown = the records with the lowest ranks: four quarters round the trunk one after the other, each in rank order
const quarter = ( D, o ) => ( ( D[ o ] & 65535 ) >= 32768 ? 1 : 0 ) + ( ( D[ o + 1 ] & 65535 ) >= 32768 ? 2 : 0 );
export const quartersOf = ( D, far ) => { const n = [ 0, 0, 0, 0, 0 ]; for ( let i = 0; i < far; i ++ ) n[ quarter( D, i * LEAF_WORDS ) + 1 ] ++; for ( let i = 1; i < 5; i ++ ) n[ i ] += n[ i - 1 ]; return n; };
export function farCopy( D, far, N ) {
  const W = LEAF_WORDS, pick = []; for ( let i = 0; i < N; i ++ ) { const r = D[ ( far + i ) * W + 5 ] & 65535; if ( r <= far / N * 65535 + 1 ) pick.push( r * 4194304 + i ); }
  pick.sort( ( a, b ) => a - b ); pick.length = Math.min( pick.length, far ); let k = 0; for ( let q = 0; q < 4; q ++ ) for ( const p of pick ) { const s = ( far + p % 4194304 ) * W; if ( quarter( D, s ) !== q ) continue; for ( let j = 0; j < W; j ++ ) D[ k * W + j ] = D[ s + j ]; k ++; }
  for ( ; k < far; k ++ ) for ( let j = 0; j < W; j ++ ) D[ k * W + j ] = D[ ( k - 1 ) * W + j ];
}
// rank of every record, for finding a window of ranks on the CPU
export function ranksOf( D ) { const n = D.length / LEAF_WORDS, r = new Uint16Array( n ); for ( let i = 0; i < n; i ++ ) r[ i ] = D[ i * LEAF_WORDS + 5 ] & 65535; return r; }
// How much larger the leaves of a thinned crown must be so that it covers as much of the sky as the full one, for shares .6 ^ i. Measured by drawing the crown from three sides.
export const GROW_STEP = .6;
function growTable( leaves, wr ) {
  if ( leaves.length < 200 ) return [ 1 ]; const views = [ [ [ 1, 0, 0 ], [ 0, 1, 0 ] ], [ [ 0, 0, 1 ], [ 0, 1, 0 ] ], [ [ .707, 0, .707 ], [ .354, .866, - .354 ] ] ], med = leaves.map( ( l ) => l.s ).sort( ( a, b ) => a - b )[ leaves.length >> 1 ], cell = Math.max( med * .34, .02 );
  const P = views.map( ( [ r, u ] ) => { const q = leaves.map( ( l ) => { const sd = cross( l.n, l.d ); return [ dot( l.p, r ), dot( l.p, u ), dot( l.d, r ) * l.s, dot( l.d, u ) * l.s, dot( sd, r ) * l.s * wr, dot( sd, u ) * l.s * wr ]; } ); let x0 = 1e9, y0 = 1e9, x1 = - 1e9, y1 = - 1e9; for ( const a of q ) { x0 = Math.min( x0, a[ 0 ] ); x1 = Math.max( x1, a[ 0 ] ); y0 = Math.min( y0, a[ 1 ] ); y1 = Math.max( y1, a[ 1 ] ); } const m = med * 5; return { q, x0: x0 - m, y0: y0 - m, w: Math.ceil( ( x1 - x0 + 2 * m ) / cell ), h: Math.ceil( ( y1 - y0 + 2 * m ) / cell ) }; } );
  let inside = 0; const cover = ( n, k, solid = false ) => { let c = 0; for ( const { q, x0, y0, w, h } of P ) { const g = new Uint8Array( w * h ); for ( let i = 0; i < n; i ++ ) { const a = q[ i ], ux = a[ 2 ] * k, uy = a[ 3 ] * k, vx = a[ 4 ] * k, vy = a[ 5 ] * k, nu = Math.max( 1, Math.ceil( Math.hypot( ux, uy ) / cell * 1.3 ) ), nv = Math.max( 1, Math.ceil( 2 * Math.hypot( vx, vy ) / cell * 1.3 ) ); for ( let e = 0; e < nu; e ++ ) { const t = ( e + .5 ) / nu, wd = 1 - Math.abs( t - .42 ) / .58; for ( let f = 0; f < nv; f ++ ) { const b = ( ( f + .5 ) / nv * 2 - 1 ) * wd, x = ( a[ 0 ] + ux * t + vx * b - x0 ) / cell | 0, y = ( a[ 1 ] + uy * t + vy * b - y0 ) / cell | 0; if ( x >= 0 && y >= 0 && x < w && y < h ) g[ y * w + x ] = 1; } } } for ( let i = 0; i < g.length; i ++ ) c += g[ i ];
    if ( solid ) { const m = med * 5 / cell, rx = ( w - 2 * m ) * .42, ry = ( h - 2 * m ) * .42; let a = 0, b = 0; for ( let y = 0; y < h; y ++ ) for ( let x = 0; x < w; x ++ ) if ( ( ( x - w / 2 ) / rx ) ** 2 + ( ( y - h / 2 ) / ry ) ** 2 < 1 ) { b ++; a += g[ y * w + x ]; } inside += a / Math.max( 1, b ) / 3; } } return c; };
  const full = cover( leaves.length, 1, true ), out = [ 1 ]; for ( let i = 1, sh = GROW_STEP; i < 10; i ++, sh *= GROW_STEP ) { const n = Math.max( 20, Math.round( leaves.length * sh ) ); let a = out[ i - 1 ] * .98, b = out[ i - 1 ] * 1.7; for ( let k = 0; k < 6; k ++ ) { const m = ( a + b ) / 2; if ( cover( n, m ) < full * .985 ) a = m; else b = m; } out.push( + ( ( a + b ) / 2 ).toFixed( 3 ) ); if ( out[ i ] > 4.5 ) break; } out.solid = inside; return out;
}
// tubes [ rings, sides ] -> triangle list
export function tubeIndex( tubes, tris, extra ) {
  const I = new Uint32Array( tris * 3 ); let k = 0, b0 = 0;
  for ( let t = 0; t < tubes.length; t += 2 ) { const n = tubes[ t ], sides = tubes[ t + 1 ], m = sides + 1; for ( let r = 0; r < n - 1; r ++ ) for ( let j = 0; j < sides; j ++ ) { const a = b0 + r * m + j, b = a + 1; I[ k ++ ] = a; I[ k ++ ] = b; I[ k ++ ] = b + m; I[ k ++ ] = a; I[ k ++ ] = b + m; I[ k ++ ] = a + m; } b0 += n * m; }
  return I;
}

// Where the low leaves and twigs are: for every column of a 32 x 32 grid the lowest and the highest under 7.5 m, in decimetres above - 1 m, two letters each ( read by clear.js ). The placement keeps them off the ways.
// Upright posts that stand for the stems: [ x, z, radius, y0, y1 ] each. A straight stem is one post, a leaning or bent one a stack that follows it up to where nobody reaches any more
function postsOf( tubes, H ) {
  const o = []; for ( const T of tubes ) { if ( T.lv !== 0 || T.r0 < .04 ) continue; const R = T.rings, top = R[ R.length - 1 ].p[ 1 ], at = ( y ) => { for ( let i = 1; i < R.length; i ++ ) { const a = R[ i - 1 ], b = R[ i ]; if ( b.p[ 1 ] >= y ) { const k = clamp( ( y - a.p[ 1 ] ) / Math.max( 1e-4, b.p[ 1 ] - a.p[ 1 ] ) ); return [ lerp( a.p[ 0 ], b.p[ 0 ], k ), lerp( a.p[ 2 ], b.p[ 2 ], k ), lerp( a.r, b.r, k ) ]; } } return null; };
    const p = at( Math.min( .1, top ) ), q = at( Math.min( 2.6, top * .9 ) ); if ( ! p || ! q || top < .9 ) continue; const away = Math.hypot( p[ 0 ] - q[ 0 ], p[ 1 ] - q[ 1 ] ); if ( away < Math.max( .16, p[ 2 ] * .75 ) ) { const m = at( Math.min( 1.3, top * .5 ) ); o.push( [ m[ 0 ], m[ 1 ], m[ 2 ] * 1.03 + away * .3, - 1, Math.max( 2, Math.min( top, H * .5 ) ) ] ); continue; }
    for ( let y = - .3; y < Math.min( 3.1, top - .1 ) && o.length < 24; ) { let h = .95, a = at( Math.max( y, R[ 0 ].p[ 1 ] ) ), b = at( Math.min( top, y + h ) ); if ( ! a || ! b ) break; const d = Math.hypot( a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ] ); if ( d > .3 ) { h = Math.max( .24, h * .3 / d ); b = at( Math.min( top, y + h ) ); } o.push( [ ( a[ 0 ] + b[ 0 ] ) / 2, ( a[ 1 ] + b[ 1 ] ) / 2, Math.max( a[ 2 ], b[ 2 ] ) + Math.hypot( a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ] ) * .3, y < 0 ? - 1 : y, y + h ] ); y += h; } }
  return o.map( ( q ) => q.map( ( v ) => + v.toFixed( 3 ) ) ); }
function lowOutline( leaves, tubes, rad, n = 32, top = 7.5 ) {
  const lo = new Float32Array( n * n ).fill( 99 ), hi = new Float32Array( n * n ).fill( - 99 ), put = ( x, y, z ) => { if ( y > top ) return; const i = Math.floor( ( x / rad + 1 ) * n / 2 ), j = Math.floor( ( z / rad + 1 ) * n / 2 ); if ( i < 0 || j < 0 || i >= n || j >= n ) return; const k = j * n + i; if ( y < lo[ k ] ) lo[ k ] = y; if ( y > hi[ k ] ) hi[ k ] = y; };
  for ( const l of leaves ) { const p = l.p, sd = cross( l.n, l.d ), h = l.s * .4; put( p[ 0 ], p[ 1 ], p[ 2 ] ); for ( const [ a, b ] of [ [ 1, 0 ], [ .5, h ], [ .5, - h ] ] ) put( p[ 0 ] + l.d[ 0 ] * l.s * a + sd[ 0 ] * b, p[ 1 ] + l.d[ 1 ] * l.s * a + sd[ 1 ] * b, p[ 2 ] + l.d[ 2 ] * l.s * a + sd[ 2 ] * b ); }
  for ( const T of tubes ) if ( T.lv > 0 ) for ( const g of T.rings ) put( g.p[ 0 ], g.p[ 1 ], g.p[ 2 ] );
  let o = ''; const ch = ( v ) => String.fromCharCode( 35 + Math.max( 0, Math.min( 89, v ) ) ); for ( let k = 0; k < n * n; k ++ ) { if ( lo[ k ] > 90 ) { o += '}}'; continue; } const a = Math.floor( ( lo[ k ] + 1 ) * 10 ), b = Math.floor( ( hi[ k ] + 1 ) * 10 ); o += ch( a ) + ch( b ); } return o.replace( /\\/g, '[' );
}

export function pack( sp, sk, seed ) {
  const R = rng( seed ^ 0x5bd1e995 ), { leaves, tubes } = sk, lf = sp.leaf;
  const min = [ 1e9, 1e9, 1e9 ], max = [ - 1e9, - 1e9, - 1e9 ], grow = ( p, e ) => { for ( let i = 0; i < 3; i ++ ) { min[ i ] = Math.min( min[ i ], p[ i ] - e ); max[ i ] = Math.max( max[ i ], p[ i ] + e ); } };
  let maxS = .001; for ( const l of leaves ) { grow( l.p, 0 ); maxS = Math.max( maxS, l.s ); l.area = l.s * l.s * lf.wr * .9; }
  if ( ! leaves.length ) for ( const T of tubes ) for ( const g of T.rings ) grow( g.p, g.r );
  const leafMin = min.slice(), leafExt = max.map( ( m, i ) => Math.max( .01, m - min[ i ] ) ), light = crownLight( leaves, lf ? ( sp.opacity ?? 1 ) : 1, { min, max } ), res = new Float32Array( 5 );
  // Order of importance: a weighted draw, so any prefix is a thinned crown that keeps the leaves one can see ( the outer, lit ones ) and drops the hidden ones first
  for ( const l of leaves ) { light( l.p, res ); if ( l.skin ) { res[ 0 ] = .5 * l.depth; res[ 1 ] = l.skin[ 0 ] * .5; res[ 2 ] = l.skin[ 1 ] * .5; res[ 3 ] = l.skin[ 2 ] * .5; res[ 4 ] = ( .35 + .65 * Math.max( 0, l.skin[ 1 ] * .5 + .5 ) ) * lerp( .35, 1, l.depth ); } l.lit = Float32Array.from( res ); l.key = - Math.log( R() + 1e-9 ) / ( .05 + Math.pow( clamp( res[ 0 ] ), 1.4 ) ); }
  leaves.sort( ( a, b ) => a.key - b.key );
  // Two copies: a thinned whole crown for far trees, and the full crown in spatial clusters for near ones. Both carry the same rank, so switching is invisible.
  const N = leaves.length, far = Math.ceil( N * FAR_SHARE ), D = new Uint32Array( ( far + N ) * LEAF_WORDS ), clusters = [];
  leaves.forEach( ( l, i ) => { l.rank = i; } );
  const put = ( l, i ) => {
    const o = i * LEAF_WORDS, q = [ 0, 1, 2 ].map( ( a ) => ( l.p[ a ] - leafMin[ a ] ) / leafExt[ a ] ), res = l.lit;
    D[ o ] = u16( q[ 0 ] ) | u16( q[ 1 ] ) << 16; D[ o + 1 ] = u16( q[ 2 ] ) | u8( l.s / maxS ) << 16 | u8( res[ 4 ] ) << 24;
    D[ o + 2 ] = oct( l.d ) | oct( l.n ) << 16; D[ o + 3 ] = u8( l.ph1 ) | u8( l.f1 ) << 8 | u8( l.ph2 ) << 16 | u8( l.f2 ) << 24;
    D[ o + 4 ] = u8( res[ 0 ] ) | u8( res[ 1 ] * .5 + .5 ) << 8 | u8( res[ 2 ] * .5 + .5 ) << 16 | u8( res[ 3 ] * .5 + .5 ) << 24;
    D[ o + 5 ] = u16( ( l.rank + .5 ) / N ) | u8( l.tone ?? ( l.tone = R() ) ) << 16 | u8( l.kind || 0 ) << 24;
  };
  const split = ( set, depth ) => {
    if ( depth === 0 || set.length < 700 ) {
      set.sort( ( a, b ) => a.rank - b.rank ); const lo = [ 1e9, 1e9, 1e9 ], hi = [ - 1e9, - 1e9, - 1e9 ]; for ( const l of set ) for ( let i = 0; i < 3; i ++ ) { lo[ i ] = Math.min( lo[ i ], l.p[ i ] ); hi[ i ] = Math.max( hi[ i ], l.p[ i ] ); }
      const start = clusters.reduce( ( s, c ) => s + c[ 1 ], far ); set.forEach( ( l, i ) => put( l, start + i ) );
      clusters.push( [ start, set.length, ( lo[ 0 ] + hi[ 0 ] ) / 2, ( lo[ 1 ] + hi[ 1 ] ) / 2, ( lo[ 2 ] + hi[ 2 ] ) / 2, Math.hypot( hi[ 0 ] - lo[ 0 ], hi[ 1 ] - lo[ 1 ], hi[ 2 ] - lo[ 2 ] ) / 2 + maxS * .6 ] ); return;
    }
    const lo = [ 1e9, 1e9, 1e9 ], hi = [ - 1e9, - 1e9, - 1e9 ]; for ( const l of set ) for ( let i = 0; i < 3; i ++ ) { lo[ i ] = Math.min( lo[ i ], l.p[ i ] ); hi[ i ] = Math.max( hi[ i ], l.p[ i ] ); }
    const e = hi.map( ( h, i ) => h - lo[ i ] ), ax = e.indexOf( Math.max( ...e ) ); set.sort( ( a, b ) => a.p[ ax ] - b.p[ ax ] ); const m = set.length >> 1; split( set.slice( 0, m ), depth - 1 ); split( set.slice( m ), depth - 1 );
  };
  if ( N ) split( leaves.slice(), sp.clusterDepth ?? 4 );
  farCopy( D, far, N );
  for ( const T of tubes ) for ( const g of T.rings ) grow( g.p, g.r );
  // bark: two detail levels, thick tubes first, so a prefix of the index drops the finest twigs
  tubes.sort( ( a, b ) => b.r0 - a.r0 );
  const lo3 = min.slice(), ex3 = max.map( ( m, i ) => Math.max( .01, m - min[ i ] ) );
  // buttressed trunks reach outside the ring radius
  const root0 = tubes.find( ( T ) => T.lv === 0 ), out0 = root0 ? root0.r0 * ( .6 + 2.2 * ( sp.flare || 0 ) + ( sp.flute || 0 ) * 2 ) : 0; for ( const i of [ 0, 2 ] ) { lo3[ i ] -= out0; ex3[ i ] += out0 * 2; }
  const bark = [ 0, 1 ].map( ( lo ) => {
    const P = [], N = [], U = [], W = [], cut = [], tb = [], texW = sp.barkW || .9; let nt = 0;
    for ( const T of tubes ) {
      const sides = Math.max( 3, Math.min( lo ? Math.ceil( T.sides * .5 ) : T.sides, Math.max( 3, Math.round( TAU * T.r0 / ( lo ? .12 : .035 ) ) ) ) );
      const rs = T.rings.filter( ( _, i ) => ! lo || i % ( T.lv === 0 ? 2 : 3 ) === 0 || i === T.rings.length - 1 ), rep = Math.max( 1, Math.round( TAU * T.r0 / texW ) );
      const root = T.lv === 0 && ( sp.flare || 0 ), nl = sp.lobes || 5, lp = seed * 1.7 + T.ph2 * 9;
      for ( const g of rs ) {
        const bn = cross( g.d, g.n ), fl = root ? sp.flare * Math.exp( - Math.max( 0, g.p[ 1 ] + .05 ) / ( T.r0 * 1.5 ) ) : 0; light( g.p, res );
        const under = T.lv === 0 ? 1 : .55, inside = leaves.length ? clamp( res[ 4 ] * 1.25 + .05 ) : sp.shade ?? 1;
        for ( let j = 0; j <= sides; j ++ ) {
          const a = j / sides * TAU, c = Math.cos( a ), s = Math.sin( a );
          let q = g.r; if ( T.lv === 0 ) { const wob = .05 * Math.sin( 2 * a + g.v * .7 + lp ) + .035 * Math.sin( 3 * a - g.v * 1.3 + lp * 2 ) + .02 * Math.sin( 7 * a + g.v * .5 ); if ( sp.flute ) q *= 1 + sp.flute * ( .3 + .7 * Math.exp( - g.v / 22 ) ) * ( Math.cos( nl * a + lp + g.v * .07 ) + .45 * Math.cos( ( nl * 2 + 1 ) * a - lp - g.v * .05 ) ); q *= 1 + wob + fl * ( .35 + .9 * Math.pow( .5 + .5 * Math.sin( nl * a + lp + g.v * .25 ), 1.6 ) ); }
          const x = [ c * g.n[ 0 ] + s * bn[ 0 ], c * g.n[ 1 ] + s * bn[ 1 ], c * g.n[ 2 ] + s * bn[ 2 ] ];
          P.push( u16( ( g.p[ 0 ] + x[ 0 ] * q - lo3[ 0 ] ) / ex3[ 0 ] ), u16( ( g.p[ 1 ] + x[ 1 ] * q - lo3[ 1 ] ) / ex3[ 1 ] ), u16( ( g.p[ 2 ] + x[ 2 ] * q - lo3[ 2 ] ) / ex3[ 2 ] ), 0 );
          const ny = x[ 1 ] + fl * .45, il = 1 / Math.hypot( x[ 0 ], ny, x[ 2 ] ), ao = inside * lerp( under, 1, clamp( x[ 1 ] * .5 + .5 + ( T.lv === 0 ? .5 : 0 ) ) );
          N.push( x[ 0 ] * il, ny * il, x[ 2 ] * il, ao ); U.push( rep * j / sides, g.v / texW, T.r0, q ); W.push( T.ph1, g.f1, T.ph2, g.f2 );
        }
      }
      nt += ( rs.length - 1 ) * sides * 2; tb.push( rs.length, sides ); cut.push( T.r0, nt * 3 );
    }
    // thresholds: index count needed for tubes at least this thick
    const table = []; for ( let q = .5; q > .0015; q *= .8 ) { let n = 0; for ( let i = 0; i < cut.length; i += 2 ) if ( cut[ i ] >= q ) n = cut[ i + 1 ]; else break; table.push( q, n ); } table.push( 0, nt * 3 );
    const n8 = new Int8Array( N.length ), w8 = new Uint8Array( W.length ), u4 = new Uint16Array( U.length ); for ( let i = 0; i < N.length; i ++ ) n8[ i ] = Math.round( clamp( N[ i ], - 1, 1 ) * 127 ); for ( let i = 0; i < W.length; i ++ ) w8[ i ] = u8( W[ i ] ); for ( let i = 0; i < U.length; i ++ ) u4[ i ] = u16( U[ i ] / BARK_UV[ i & 3 ] );
    const tubeList = new Uint16Array( tb ); return { pos: new Uint16Array( P ), nor: n8, uv: u4, wind: w8, tubes: tubeList, tris: nt, index: tubeIndex( tubeList, nt ), table: new Float32Array( table ) };
  } );
  // how leafy the crown is, for bodies and ears: one square metre of leaf per cubic metre = 32
  const fol = new Uint8Array( FOL ** 3 ), fv = leafExt[ 0 ] * leafExt[ 1 ] * leafExt[ 2 ] / FOL ** 3, fs = new Float32Array( FOL ** 3 ); for ( const l of leaves ) { const c = [ 0, 1, 2 ].map( ( i ) => Math.min( FOL - 1, ( l.p[ i ] - leafMin[ i ] ) / leafExt[ i ] * FOL | 0 ) ); fs[ ( c[ 1 ] * FOL + c[ 2 ] ) * FOL + c[ 0 ] ] += l.area; } for ( let i = 0; i < fs.length; i ++ ) fol[ i ] = Math.min( 255, Math.round( fs[ i ] / fv * 32 ) );
  let rad = 0; for ( const l of leaves ) rad = Math.max( rad, Math.hypot( l.p[ 0 ], l.p[ 2 ] ) + l.s * .7 ); for ( const T of tubes ) for ( const g of T.rings ) rad = Math.max( rad, Math.hypot( g.p[ 0 ], g.p[ 2 ] ) + g.r );
  const bh = tubes.find( ( T ) => T.lv === 0 ), br = bh ? sample( bh.rings, clamp( ( 1.2 - bh.rings[ 0 ].p[ 1 ] ) / Math.max( .5, bh.len ) ) ) : null;
  // greatest reach from the axis in 32 slices of the height: the outline of the far card
  const hull = new Float32Array( 32 ), y0h = Math.min( 0, Math.max( min[ 1 ], - .5 ) ), yh = max[ 1 ] - y0h, reachAt = ( p, r ) => { const q = Math.hypot( p[ 0 ], p[ 2 ] ) + r, a = Math.max( 0, Math.floor( ( p[ 1 ] - r - y0h ) / yh * 32 ) ), b = Math.min( 31, Math.floor( ( p[ 1 ] + r - y0h ) / yh * 32 ) ); for ( let i = a; i <= b; i ++ ) hull[ i ] = Math.max( hull[ i ], q ); }; for ( const l of leaves ) reachAt( l.p, l.s * .8 ); for ( const T of tubes ) for ( const g of T.rings ) reachAt( g.p, g.r * ( T.lv === 0 ? 1 + ( sp.flare || 0 ) * 1.2 : 1 ) );
  const grown = lf ? growTable( leaves, lf.wr ) : [ 1 ];
  return { leaves: D, rank: ranksOf( D ), quarters: quartersOf( D, far ), count: N, bark, fol, meta: { grow: grown.slice(), solid: + ( grown.solid ?? 0 ).toFixed( 2 ), hull: Array.from( hull, ( r ) => + ( r / rad ).toFixed( 3 ) ), barkMin: lo3, barkExt: ex3, far, records: far + N, clusters, leafMin, leafExt, maxS, min, max, radius: rad, low: lowOutline( leaves, tubes, rad ), height: max[ 1 ], trunk: br ? br.r : 0, trunkAt: br ? [ br.p[ 0 ], br.p[ 2 ] ] : [ 0, 0 ], posts: postsOf( tubes, max[ 1 ] ), solids: sk.solids || null, perches: sk.perches.slice( 0, 24 ) } };
}

export function build( name, seed, patch ) { const sp = patch ? { ...SPECIES[ name ], ...patch } : SPECIES[ name ], sk = ( sp.clip ? clipPlant : growPlant )( sp, seed ); return pack( sp, sk, seed ); }

// Smooth tube through control points [ x, y, z, r ]
export function tubeThrough( pts, step, extra = {} ) {
  const rings = []; let v = 0, n = null, last = null; const cr = ( a, b, c, d, t, i ) => .5 * ( 2 * b[ i ] + ( c[ i ] - a[ i ] ) * t + ( 2 * a[ i ] - 5 * b[ i ] + 4 * c[ i ] - d[ i ] ) * t * t + ( 3 * b[ i ] - a[ i ] - 3 * c[ i ] + d[ i ] ) * t * t * t ), P = [];
  for ( let i = 0; i < pts.length - 1; i ++ ) { const a = pts[ Math.max( 0, i - 1 ) ], b = pts[ i ], c = pts[ i + 1 ], d = pts[ Math.min( pts.length - 1, i + 2 ) ], m = Math.max( 1, Math.ceil( Math.hypot( c[ 0 ] - b[ 0 ], c[ 1 ] - b[ 1 ], c[ 2 ] - b[ 2 ] ) / step ) ); for ( let k = 0; k < m; k ++ ) P.push( [ 0, 1, 2, 3 ].map( ( q ) => cr( a, b, c, d, k / m, q ) ) ); } P.push( pts[ pts.length - 1 ] );
  P.forEach( ( p, i ) => { const a = P[ Math.max( 0, i - 1 ) ], b = P[ Math.min( P.length - 1, i + 1 ) ], d = norm( [ b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ], b[ 2 ] - a[ 2 ] ] ); if ( ! n ) n = anyPerp( d ); else { const k = dot( n, d ); n = norm( [ n[ 0 ] - d[ 0 ] * k, n[ 1 ] - d[ 1 ] * k, n[ 2 ] - d[ 2 ] * k ] ); } if ( last ) v += Math.hypot( p[ 0 ] - last[ 0 ], p[ 1 ] - last[ 1 ], p[ 2 ] - last[ 2 ] ); last = p; rings.push( { p: [ p[ 0 ], p[ 1 ], p[ 2 ] ], d, n: n.slice(), r: Math.max( .01, p[ 3 ] ), v, f1: 0, f2: 0 } ); } );
  return { rings, sides: 18, lv: 1, ph1: 0, ph2: 0, r0: Math.max( ...rings.map( ( q ) => q.r ) ), len: v, ...extra };
}
// The Elder Tree stands on roots that follow the ground ( sp.ground: polar table of relative heights ). Two of them left the trunk high up and arch over a path-sized gap.
function elderRoots( { sp, R, r, tubes } ) {
  const T = sp.ground, gh = ( x, z ) => { if ( ! T ) return 0; const q = Math.min( T.m - 1.001, Math.hypot( x, z ) / T.dr ), a = ( ( Math.atan2( z, x ) / TAU + 1 ) % 1 ) * T.n, i = Math.floor( q ), j = Math.floor( a ), u = q - i, w = a - j, g = ( k, l ) => T.h[ k * T.n + ( l % T.n ) ]; return lerp( lerp( g( i, j ), g( i, j + 1 ), w ), lerp( g( i + 1, j ), g( i + 1, j + 1 ), w ), u ); };
  const arches = [ [ 1.93, 8.8, 14, 1.65 ], [ - 1.2, 6, 11.4, 1.05 ] ], run = ( a, len, r0, y0, rho0 ) => {
    const pts = [], bend = r() * .5, wig = R() * 6; for ( let s = 0; s <= len; s += 1.3 ) { const t = s / len, an = a + bend * t * t + Math.sin( s * .55 + wig ) * .05, rho = rho0 + s, x = Math.cos( an ) * rho, z = Math.sin( an ) * rho, q = r0 * Math.pow( 1 - t, .75 ) + .05; pts.push( [ x, gh( x, z ) + ( y0 - gh( x, z ) ) * Math.exp( - s / 2.1 ) - q * .3 - t * t * .35, z, q ] ); }
    tubes.push( tubeThrough( pts, .55 ) ); return pts; };
  for ( let i = 0; i < 11; i ++ ) { const a = i / 11 * TAU + r() * .2; if ( arches.some( ( q ) => Math.abs( Math.atan2( Math.sin( a - q[ 0 ] ), Math.cos( a - q[ 0 ] ) ) ) < .34 ) ) continue; const p = run( a, 8 + R() * 11, .75 + R() * .55, 1.7 + R() * .9, 3.4 ); if ( R() < .7 ) { const k = p[ 3 + ( R() * 2 | 0 ) ], b = a + ( R() < .5 ? - .5 : .5 ) * .55; tubes.push( tubeThrough( [ 0, 1, 2, 3, 4, 5 ].map( ( q ) => { const x = k[ 0 ] + Math.cos( b ) * q * 1.4, z = k[ 2 ] + Math.sin( b ) * q * 1.4, w = k[ 3 ] * .55 * ( 1 - q / 5.6 ); return [ x, gh( x, z ) - w * .35 - q * .03, z, w ]; } ), .5 ) ); } }
  for ( const [ a, h, d, w ] of arches ) {
    const c = Math.cos( a ), s = Math.sin( a ), at = ( rho, y, q, side = 0 ) => { const x = c * rho - s * side, z = s * rho + c * side; return [ x, y === null ? gh( x, z ) : y, z, q ]; }, g1 = gh( c * d, s * d );
    const foot = at( d, g1 - .1, w * .82 ); tubes.push( tubeThrough( [ at( 1.6, h + .3, w * 1.1 ), at( 3.5, h + .15, w * 1.05 ), at( 5.6, h * .97, w * .92, .25 ), at( d * .62, h * .82, w * .8, .45 ), at( d * .82, h * .5, w * .78, .3 ), at( d * .95, g1 + h * .18, w * .82, .1 ), foot ], .4, { sides: 24 } ) );
    for ( const b of [ - .55, 0, .6 ] ) { const pts = [ 0, 1, 2, 3, 4, 5 ].map( ( q ) => { const an = a + b * ( 1 - .1 * q ), x = foot[ 0 ] + Math.cos( an ) * q * 1.5, z = foot[ 2 ] + Math.sin( an ) * q * 1.5, r2 = w * ( b ? .5 : .7 ) * ( 1 - q / 5.8 ); return [ x, gh( x, z ) + ( q ? 0 : .25 ) - r2 * .35 - q * .04, z, r2 ]; } ); tubes.push( tubeThrough( pts, .5 ) ); }
  }
}
const elderSolids = ( { tubes } ) => { const o = []; for ( const T of tubes ) if ( T.lv === 1 && T.rings[ 0 ].f1 === 0 && T.rings[ T.rings.length - 1 ].f1 === 0 ) for ( let i = 0; i < T.rings.length; i += 2 ) { const g = T.rings[ i ]; if ( Math.hypot( g.p[ 0 ], g.p[ 2 ] ) > 4.2 && g.r > .12 ) o.push( [ g.p[ 0 ], g.p[ 2 ], g.r * .92, g.p[ 1 ] - g.r, g.p[ 1 ] + g.r * .9, 1 ] ); } return o; };

// ---------------------------------------------------------------- species
// level: step or seg, sides, tip radius ratio, gn wobble, trop tropism per metre (or [base,tip]), flex wind
// kids: n (x length if perLen), a..b span on the parent, ang [at a, at b] degrees, av jitter, len ratio, rr radius ratio, env(u) crown profile, lv length jitter
// leaf: perM per metre of twig, size m (one spray of leaves), wr half-width ratio, fwd/out/hang direction; tmpl: which leaf shape (LEAF_SHAPES in trees.js)
// col: shade / light albedo (linear). through: tint and strength of light passing the leaf.
export const SPECIES = {
  linden: { H: 17, R: .5, lean: .03, flare: .55, rmin: .006, minTube: .008, bark: 1, barkW: 1.1, opacity: .62, clusterDepth: 5, shape: { y0: 2.5, y1: 22.3, r: 8.5, lump: .19, prof: ( h ) => Math.pow( Math.sin( Math.PI * Math.pow( clamp( h * .95 + .05 ), .66 ) ), .80 ) }, levels: [
    { step: .8, sides: 20, tip: .2, gn: .06, trop: .03, flex: 0, kids: { n: 32, a: .19, b: .99, ang: [ 84, 24 ], av: 7, len: .62, rr: .38, env: () => 1, lv: .1 } },
    { step: .6, sides: 8, tip: .16, gn: .13, trop: [ .05, - .03 ], flex: .3, kids: { n: 15, a: .2, b: 1, ang: [ 58, 34 ], av: 12, len: .42, rr: .46, env: ( u ) => 1 - .35 * u, lv: .22 } },
    { step: .4, sides: 4, tip: .22, gn: .2, trop: [ .05, - .16 ], flex: .35, leaf: { from: .35 }, kids: { n: 9, a: .15, b: 1, ang: [ 56, 40 ], av: 14, len: .46, rr: .5, env: ( u ) => 1 - .35 * u, lv: .28 } },
    { seg: 3, sides: 3, tip: .4, gn: .2, trop: - .2, flex: .35, leaf: { from: .05 } } ],
    leaf: { perM: 30, size: .26, sv: .35, wr: .4, fwd: .55, out: .9, hang: .3, roll: .9, tmpl: 0 }, col: [ [ .038, .088, .02 ], [ .115, .185, .038 ] ], through: [ 1.15, 1.3, .3, .55 ], gloss: .5, barkCol: [ .62, .56, .5 ] },
  oak: { H: 10.5, R: .62, lean: .06, flare: .8, rmin: .006, minTube: .008, bark: 1, barkW: 1.1, opacity: .7, clusterDepth: 5, shape: { y0: 2, y1: 14.8, r: 9.6, lump: .21, prof: ( h ) => Math.pow( Math.sin( Math.PI * Math.pow( clamp( h * .93 + .07 ), .62 ) ), .62 ) }, levels: [
    { step: .6, sides: 22, tip: .34, gn: .1, trop: .02, flex: 0, kids: { n: 15, a: .2, b: .99, ang: [ 84, 24 ], av: 10, len: .86, rr: .5, env: () => 1, lv: .14 } },
    { step: .45, sides: 9, tip: .18, gn: .21, trop: [ .01, .06 ], flex: .3, kids: { n: 14, a: .2, b: 1, ang: [ 60, 38 ], av: 14, len: .42, rr: .48, env: ( u ) => 1 - .4 * u, lv: .25 } },
    { step: .3, sides: 5, tip: .25, gn: .28, trop: .05, flex: .35, leaf: { from: .45 }, kids: { n: 9, a: .15, b: 1, ang: [ 55, 40 ], av: 16, len: .42, rr: .5, env: ( u ) => 1 - .4 * u, lv: .3 } },
    { seg: 3, sides: 3, tip: .4, gn: .25, trop: .04, flex: .35, leaf: { from: .05 } } ],
    leaf: { perM: 40, size: .21, sv: .35, wr: .4, fwd: .55, out: .9, hang: .08, roll: 1.1, tmpl: 6 }, col: [ [ .034, .08, .016 ], [ .11, .165, .03 ] ], through: [ 1.25, 1.2, .3, .5 ], gloss: .45, barkCol: [ .6, .53, .45 ] },
  birch: { H: 18.5, R: .17, lean: .07, flare: .35, rmin: .0035, minTube: .0045, bark: 3, barkW: .8, opacity: .6, shape: { y0: 3, y1: 20.5, r: 3.5, lump: .2, open: true, prof: ( h ) => Math.pow( Math.sin( Math.PI * Math.pow( clamp( h * .97 + .03 ), .56 ) ), .8 ) }, levels: [
    { step: .7, sides: 16, tip: .06, gn: .05, trop: .03, flex: 0, kids: { n: 46, a: .2, b: .99, ang: [ 58, 26 ], av: 9, len: .25, rr: .32, env: () => 1, lv: .3 } },
    { step: .4, sides: 5, tip: .16, gn: .12, trop: [ .16, - .34 ], flex: .45, leaf: { from: .4, k: .5 }, kids: { n: 14, a: .16, b: 1, ang: [ 48, 36 ], av: 12, len: .5, rr: .42, env: ( u ) => 1 - .3 * u, lv: .32 } },
    { seg: 8, sides: 3, tip: .4, gn: .08, trop: - 1.15, flex: .6, leaf: { from: .05 } } ],
    leaf: { perM: 38, size: .155, sv: .3, wr: .42, fwd: .4, out: .7, hang: .6, roll: 1.3, tmpl: 2 }, col: [ [ .06, .118, .02 ], [ .17, .225, .04 ] ], through: [ 1.35, 1.25, .28, .62 ], gloss: .4, barkCol: [ .8, .77, .7 ] },
  willow: { H: 7.4, R: .46, lean: .1, flare: .6, rmin: .0035, minTube: .0045, bark: 0, barkW: 1.2, floor: .5, opacity: .55, clusterDepth: 5, levels: [
    { step: .45, sides: 20, tip: .5, gn: .13, trop: .02, flex: 0, kids: { n: 11, a: .34, b: 1, ang: [ 60, 14 ], av: 10, len: .95, rr: .56, env: ( u ) => .82 + .22 * u, lv: .15 } },
    { step: .4, sides: 8, tip: .2, gn: .13, trop: [ .12, - .22 ], flex: .3, kids: { n: 15, a: .2, b: 1, ang: [ 52, 42 ], av: 14, len: .46, rr: .42, env: ( u ) => 1 - .22 * u, lv: .25 } },
    { step: .3, sides: 4, tip: .3, gn: .14, trop: - .28, flex: .3, leaf: { from: .2, k: .8 }, kids: { n: 10, a: .1, b: 1, ang: [ 50, 60 ], av: 15, len: 1.35, rr: .4, env: ( u ) => .6 + .4 * u, lv: .55 } },
    { seg: 9, sides: 3, tip: .5, gn: .06, trop: - 1.4, flex: .7, stopAtFloor: true, leaf: { from: .03 } } ],
    leaf: { perM: 26, size: .2, sv: .3, wr: .17, fwd: .8, out: .55, hang: .35, roll: .9, tmpl: 1, taper: .3 }, col: [ [ .058, .104, .022 ], [ .175, .228, .058 ] ], through: [ 1.25, 1.25, .35, .58 ], gloss: .55, barkCol: [ .7, .62, .52 ] },
  // the willow of the first hill ( ref 1 ): old white willow, broad round crown leaning over the bench, feathery ends that hang to the grass on the open side
  greatWillow: { H: 9.6, R: .6, lean: .03, leanDir: [ - .34, .06 ], flare: .75, rmin: .0035, minTube: .005, bark: 0, barkW: 1.2, floor: .55, opacity: .55, clusterDepth: 6, y0: - .7, shape: { y0: - .4, y1: 14.6, r: 9.2, lump: .15, off: [ - 4.2, .8 ], open: true, prof: ( h ) => Math.pow( Math.sin( Math.PI * Math.pow( clamp( h * .86 + .14 ), .74 ) ), .48 ) }, levels: [
    { step: .45, sides: 24, tip: .42, gn: .1, trop: .035, flex: 0, kids: { n: 17, a: .35, b: .99, ang: [ 78, 20 ], av: 9, len: .9, rr: .5, env: () => 1, lv: .12 } },
    { step: .42, sides: 9, tip: .17, gn: .15, trop: [ .07, - .09 ], flex: .3, kids: { n: 18, a: .16, b: 1, ang: [ 60, 36 ], av: 13, len: .42, rr: .36, env: ( u ) => 1 - .35 * u, lv: .22 } },
    { step: .3, sides: 4, tip: .22, gn: .17, trop: [ .04, - .36 ], flex: .35, leaf: { from: .08, k: 1.3 }, kids: { n: 14, a: .06, b: 1, ang: [ 56, 46 ], av: 18, len: .5, rr: .36, env: ( u ) => .75 + .25 * u, lv: .4 } },
    { seg: 6, sides: 3, tip: .45, gn: .1, trop: - 1.3, flex: .6, stopAtFloor: true, leaf: { from: .03 } } ],
    leaf: { perM: 34, size: .24, sv: .35, wr: .2, fwd: .6, out: .85, hang: .3, roll: 1.1, tmpl: 1, taper: .2 }, col: [ [ .044, .082, .02 ], [ .15, .2, .055 ] ], through: [ 1.2, 1.25, .35, .55 ], gloss: .55, barkCol: [ .62, .55, .46 ] },
  pine: { H: 19, R: .3, lean: .05, flare: .35, rmin: .006, minTube: .007, bark: 2, barkW: 1, opacity: 1.1, levels: [
    { step: .7, sides: 16, tip: .2, gn: .055, trop: .02, flex: 0, kids: { n: 34, a: .5, b: .995, ang: [ 92, 40 ], av: 11, len: .22, rr: .34, env: ( u ) => .5 + .5 * Math.sin( Math.PI * Math.min( 1, .22 + u * .82 ) ), lv: .3 } },
    { step: .35, sides: 6, tip: .2, gn: .17, trop: [ - .05, .3 ], flex: .28, kids: { n: 11, a: .35, b: 1, ang: [ 54, 35 ], av: 12, len: .36, rr: .45, env: ( u ) => 1 - .35 * u, lv: .25, up: .12 } },
    { seg: 3, sides: 3, tip: .5, gn: .18, trop: .45, flex: .35, leaf: { from: .3 }, kids: { n: 4, a: .3, b: 1, ang: [ 45, 30 ], av: 10, len: .4, rr: .6, env: () => 1, lv: .2, up: .15 } },
    { seg: 2, sides: 3, tip: .6, gn: .1, trop: .4, flex: .35, leaf: { from: .05 } } ],
    leaf: { perM: 40, size: .21, sv: .25, wr: .3, fwd: 1, out: .75, hang: - .12, roll: 3, tmpl: 3 }, col: [ [ .022, .055, .024 ], [ .075, .125, .042 ] ], through: [ 1.1, 1.15, .5, .22 ], gloss: .35, barkCol: [ 1.25, .8, .52 ] },
  umbrella: { H: 7.4, R: .25, lean: .1, flare: .35, rmin: .006, minTube: .007, bark: 2, barkW: .9, opacity: .8, leanDir: [ .2, .08 ], bend: ( t ) => [ Math.sin( t * 6.5 ) * .17, 0, Math.sin( t * 5 + 1 ) * .13 ], shape: { y0: 3.1, y1: 8.8, r: 5.2, lump: .16, off: [ 1.6, .6 ], prof: ( h ) => ( h < .3 ? .62 + h * 1.27 : Math.sqrt( Math.max( 0, 1 - Math.pow( ( h - .3 ) / .7, 2 ) ) ) ) }, levels: [
    { step: .4, sides: 16, tip: .4, gn: .08, trop: .05, flex: 0, kids: { n: 15, a: .42, b: .99, ang: [ 88, 40 ], av: 9, len: .52, rr: .44, env: () => 1, lv: .2 } },
    { step: .32, sides: 7, tip: .18, gn: .22, trop: [ .04, .05 ], flex: .28, kids: { n: 20, a: .3, b: 1, ang: [ 64, 42 ], av: 14, len: .4, rr: .4, env: ( u ) => 1 - .4 * u, lv: .22, flat: .8 } },
    { step: .2, sides: 3, tip: .5, gn: .18, trop: .12, flex: .3, leaf: { from: .12 }, kids: { n: 9, a: .15, b: 1, ang: [ 58, 38 ], av: 14, len: .46, rr: .5, env: () => 1, lv: .25, flat: .7, up: .1 } },
    { seg: 2, sides: 3, tip: .6, gn: .12, trop: .7, flex: .3, leaf: { from: 0 } } ],
    leaf: { perM: 50, size: .185, sv: .25, wr: .3, fwd: 1, out: .7, hang: - .5, roll: 3, tmpl: 3 }, col: [ [ .02, .055, .024 ], [ .08, .145, .042 ] ], through: [ 1.1, 1.15, .5, .22 ], gloss: .35, barkCol: [ 1.05, .82, .66 ] },
  spruce: { H: 23, R: .3, lean: .015, flare: .35, rmin: .005, minTube: .008, bark: 2, barkW: 1, opacity: 1.1, levels: [
    { step: 1, sides: 14, tip: .04, gn: .012, trop: .05, flex: 0, kids: { n: 150, whorl: 5, a: .06, b: .995, ang: [ 106, 52 ], av: 6, len: .175, rr: .17, env: ( u ) => Math.pow( 1 - u, .82 ) + .03, lv: .2 } },
    { step: .45, sides: 4, tip: .2, gn: .05, trop: [ - .12, .2 ], flex: .35, leaf: { from: .1 }, kids: { n: 5, perLen: 1, a: .1, b: 1, ang: [ 62, 48 ], av: 8, len: .34, rr: .45, env: ( u ) => 1 - .72 * u, lv: .18, flat: .55 } },
    { seg: 2, sides: 3, tip: .5, gn: .05, trop: - .5, flex: .35, leaf: { from: .02 } } ],
    leaf: { perM: 15, size: .3, sv: .3, wr: .2, fwd: 1, out: .75, hang: .22, roll: .7, tmpl: 4 }, col: [ [ .013, .036, .02 ], [ .042, .082, .036 ] ], through: [ 1, 1.1, .6, .14 ], gloss: .25, barkCol: [ .72, .62, .54 ] },
  tall: { H: 26, R: .25, lean: .06, flare: .4, rmin: .005, minTube: .007, bark: 1, barkW: .9, opacity: .65, bend: ( t, h ) => [ Math.sin( t * 7 ) * .014, 0, Math.cos( t * 5 ) * .012 ], shape: { y0: 9.2, y1: 30, r: 4.5, lump: .36, prof: ( h ) => Math.pow( Math.sin( Math.PI * Math.pow( clamp( h * .95 + .05 ), .74 ) ), .86 ) }, levels: [
    { step: .9, sides: 16, tip: .14, gn: .035, trop: .02, flex: 0, kids: { n: 26, a: .36, b: .99, ang: [ 66, 24 ], av: 11, len: .24, rr: .38, env: () => 1, lv: .45 } },
    { step: .5, sides: 6, tip: .18, gn: .14, trop: [ .1, - .06 ], flex: .35, kids: { n: 12, a: .28, b: 1, ang: [ 56, 36 ], av: 13, len: .44, rr: .45, env: ( u ) => 1 - .4 * u, lv: .25, flat: .45 } },
    { seg: 4, sides: 3, tip: .3, gn: .16, trop: - .12, flex: .4, leaf: { from: .2 }, kids: { n: 5, a: .25, b: 1, ang: [ 52, 40 ], av: 14, len: .44, rr: .5, env: ( u ) => 1 - .3 * u, lv: .25, flat: .45 } },
    { seg: 2, sides: 3, tip: .5, gn: .12, trop: - .2, flex: .35, leaf: { from: 0 } } ],
    leaf: { perM: 26, size: .25, sv: .35, wr: .4, fwd: .6, out: .9, hang: .25, roll: 1, tmpl: 0, flat: .4 }, col: [ [ .034, .078, .02 ], [ .12, .165, .034 ] ], through: [ 1.35, 1.2, .25, .62 ], gloss: .4, barkCol: [ .82, .7, .62 ] },
  maple: { H: 6, R: .15, lean: .1, flare: .4, rmin: .004, minTube: .005, bark: 1, barkW: .7, stems: 3, spread: .2, stemLean: .2, opacity: .6, shape: { y0: 1.0, y1: 7.8, r: 3.6, lump: .24, prof: ( h ) => Math.pow( Math.sin( Math.PI * Math.pow( clamp( h * .93 + .07 ), .75 ) ), .7 ) }, levels: [
    { step: .4, sides: 12, tip: .2, gn: .1, trop: .03, flex: 0, kids: { n: 13, a: .16, b: 1, ang: [ 72, 26 ], av: 10, len: .55, rr: .45, env: () => 1, lv: .2 } },
    { step: .35, sides: 5, tip: .2, gn: .15, trop: [ .08, - .02 ], flex: .35, kids: { n: 11, a: .2, b: 1, ang: [ 54, 38 ], av: 12, len: .46, rr: .46, env: ( u ) => 1 - .35 * u, lv: .25, flat: .45 } },
    { seg: 4, sides: 3, tip: .4, gn: .16, trop: - .1, flex: .4, leaf: { from: .1 }, kids: { n: 3, a: .25, b: .9, ang: [ 50, 40 ], av: 14, len: .5, rr: .5, env: () => 1, lv: .3, flat: .4 } },
    { seg: 2, sides: 3, tip: .5, gn: .15, trop: - .1, flex: .3, leaf: { from: 0 } } ],
    leaf: { perM: 34, size: .17, sv: .3, wr: .46, fwd: .55, out: .9, hang: .3, roll: .9, tmpl: 5, flat: .4 }, col: [ [ .27, .18, .022 ], [ .56, .38, .035 ] ], through: [ 1.5, 1.1, .22, .8 ], gloss: .25, barkCol: [ .6, .55, .5 ] },
  hawthorn: { H: 3.7, R: .13, lean: .14, flare: .4, rmin: .004, minTube: .005, bark: 1, barkW: .7, stems: 3, spread: .2, stemLean: .3, y0: - .3, opacity: .55, shape: { y0: .3, y1: 5, r: 2.8, lump: .24, open: true, prof: ( h ) => Math.pow( Math.sin( Math.PI * Math.pow( clamp( h * .85 + .15 ), .8 ) ), .68 ) }, levels: [
    { step: .3, sides: 11, tip: .3, gn: .15, trop: .02, flex: 0, kids: { n: 13, a: .14, b: 1, ang: [ 78, 24 ], av: 12, len: .66, rr: .5, env: () => 1, lv: .2 } },
    { step: .25, sides: 6, tip: .22, gn: .22, trop: .05, flex: .3, kids: { n: 11, a: .15, b: 1, ang: [ 58, 40 ], av: 14, len: .46, rr: .5, env: ( u ) => 1 - .35 * u, lv: .25 } },
    { seg: 4, sides: 3, tip: .35, gn: .25, trop: .04, flex: .35, leaf: { from: .1 }, kids: { n: 5, a: .15, b: .95, ang: [ 56, 44 ], av: 14, len: .42, rr: .6, env: () => 1, lv: .3 } },
    { seg: 2, sides: 3, tip: .5, gn: .2, trop: .04, flex: .3, leaf: { from: 0 } } ],
    leaf: { perM: 46, size: .115, sv: .35, wr: .42, fwd: .5, out: .9, hang: .05, roll: 1.4, tmpl: 6 }, col: [ [ .034, .074, .018 ], [ .1, .15, .034 ] ], through: [ 1.2, 1.2, .3, .45 ], gloss: .5, barkCol: [ .55, .5, .45 ] },
  shrub: { H: 1.1, R: .035, lean: .2, flare: 0, rmin: .003, minTube: .004, bark: 1, barkW: .5, stems: 9, spread: .34, stemLean: .75, y0: - .1, opacity: .5, shape: { y0: - .1, y1: 1.45, r: 1.2, lump: .26, open: true, prof: ( h ) => Math.sqrt( Math.max( 0, 1 - Math.pow( h, 2.2 ) ) ) }, levels: [
    { step: .16, sides: 6, tip: .4, gn: .16, trop: .1, flex: .1, kids: { n: 11, a: .12, b: 1, ang: [ 66, 28 ], av: 14, len: .6, rr: .6, env: () => 1, lv: .2 } },
    { step: .12, sides: 3, tip: .3, gn: .22, trop: .2, flex: .3, leaf: { from: .1 }, kids: { n: 8, a: .12, b: 1, ang: [ 58, 40 ], av: 16, len: .45, rr: .55, env: ( u ) => 1 - .3 * u, lv: .3 } },
    { seg: 2, sides: 3, tip: .4, gn: .2, trop: .2, flex: .25, leaf: { from: 0 } } ],
    leaf: { perM: 62, size: .072, sv: .35, wr: .42, fwd: .6, out: .9, hang: - .05, roll: 1.6, tmpl: 6 }, col: [ [ .024, .05, .016 ], [ .075, .11, .03 ] ], through: [ 1.2, 1.15, .35, .4 ], gloss: .45, barkCol: [ .5, .45, .4 ] },
  hazel: { H: 3.2, R: .05, lean: .12, flare: 0, rmin: .003, minTube: .004, bark: 1, barkW: .6, stems: 9, spread: .45, stemLean: .5, y0: - .1, opacity: .55, levels: [
    { step: .3, sides: 7, tip: .3, gn: .09, trop: [ .05, - .12 ], flex: .2, kids: { n: 14, a: .16, b: 1, ang: [ 60, 34 ], av: 12, len: .4, rr: .5, env: ( u ) => 1 - .35 * u, lv: .3 } },
    { step: .22, sides: 3, tip: .3, gn: .16, trop: [ .1, - .3 ], flex: .4, leaf: { from: .15 }, kids: { n: 7, a: .15, b: 1, ang: [ 56, 40 ], av: 14, len: .48, rr: .5, env: ( u ) => 1 - .3 * u, lv: .25, flat: .5 } },
    { seg: 2, sides: 3, tip: .4, gn: .12, trop: - .2, flex: .35, leaf: { from: 0 } } ],
    leaf: { perM: 30, size: .155, sv: .35, wr: .44, fwd: .5, out: .9, hang: .25, roll: .8, tmpl: 0, flat: .5 }, col: [ [ .035, .085, .018 ], [ .12, .185, .034 ] ], through: [ 1.25, 1.3, .28, .62 ], gloss: .4, barkCol: [ .5, .46, .4 ] },
  juniper: { H: .75, R: .03, lean: .2, flare: 0, rmin: .003, minTube: .004, bark: 1, barkW: .5, stems: 17, spread: .3, stemLean: 1.7, y0: - .05, floor: .05, opacity: .8, levels: [
    { step: .15, sides: 5, tip: .4, gn: .14, trop: [ - .15, .25 ], flex: .06, kids: { n: 17, a: .06, b: 1, ang: [ 54, 30 ], av: 12, len: .46, rr: .6, env: ( u ) => 1 - .35 * u, lv: .25, flat: .3 } },
    { step: .1, sides: 3, tip: .3, gn: .16, trop: .7, flex: .15, leaf: { from: .05 }, kids: { n: 7, a: .12, b: 1, ang: [ 48, 34 ], av: 14, len: .5, rr: .55, env: ( u ) => 1 - .3 * u, lv: .3, up: .2 } },
    { seg: 2, sides: 3, tip: .4, gn: .14, trop: .8, flex: .15, leaf: { from: 0 } } ],
    leaf: { perM: 62, size: .066, sv: .3, wr: .26, fwd: 1, out: .6, hang: - .25, roll: 2.4, tmpl: 4 }, col: [ [ .022, .056, .026 ], [ .075, .14, .046 ] ], through: [ 1.05, 1.15, .5, .22 ], gloss: .2, barkCol: [ .55, .48, .42 ] },
  blossom: { H: 4, R: .17, lean: .14, flare: .5, rmin: .004, minTube: .005, bark: 1, barkW: .7, opacity: .5, shape: { y0: 1.5, y1: 6.2, r: 3.4, lump: .15, prof: ( h ) => Math.pow( Math.sin( Math.PI * Math.pow( clamp( h * .9 + .1 ), .72 ) ), .55 ) }, levels: [
    { step: .3, sides: 14, tip: .4, gn: .15, trop: .02, flex: 0, kids: { n: 11, a: .36, b: 1, ang: [ 78, 22 ], av: 10, len: 1.05, rr: .55, env: () => 1, lv: .16 } },
    { step: .3, sides: 7, tip: .2, gn: .17, trop: .04, flex: .3, kids: { n: 11, a: .2, b: 1, ang: [ 54, 40 ], av: 14, len: .45, rr: .45, env: ( u ) => 1 - .4 * u, lv: .25 } },
    { step: .22, sides: 4, tip: .3, gn: .2, trop: .05, flex: .35, leaf: { from: .4 }, kids: { n: 8, a: .1, b: 1, ang: [ 52, 42 ], av: 14, len: .42, rr: .5, env: ( u ) => 1 - .35 * u, lv: .3 } },
    { seg: 2, sides: 3, tip: .5, gn: .18, trop: .05, flex: .3, leaf: { from: 0 } } ],
    leaf: { perM: 56, size: .11, sv: .3, wr: .5, fwd: .25, out: .9, hang: 0, roll: 3, tmpl: 7 }, col: [ [ .34, .17, .29 ], [ .72, .48, .64 ] ], through: [ 1.15, .95, 1.05, .5 ], gloss: .1, barkCol: [ .42, .36, .34 ] },
  old: { H: 5.5, R: .42, lean: .12, flare: .7, rmin: .006, minTube: .008, bark: 1, barkW: 1.1, leanDir: [ .55, .1 ], opacity: .9, levels: [   // leaning tree over dark water (ref 12)
    { step: .45, sides: 20, tip: .5, gn: .16, trop: .05, flex: 0, kids: { n: 8, a: .3, b: 1, ang: [ 72, 24 ], av: 14, len: 1.15, rr: .6, env: ( u ) => 1 - .15 * u, lv: .2 } },
    { step: .45, sides: 9, tip: .2, gn: .22, trop: [ - .04, .06 ], flex: .3, kids: { n: 11, a: .28, b: 1, ang: [ 58, 38 ], av: 14, len: .44, rr: .5, env: ( u ) => 1 - .4 * u, lv: .25, flat: .3 } },
    { step: .3, sides: 4, tip: .25, gn: .26, trop: - .06, flex: .35, leaf: { from: .3 }, kids: { n: 8, a: .15, b: 1, ang: [ 55, 40 ], av: 16, len: .44, rr: .5, env: ( u ) => 1 - .4 * u, lv: .3, flat: .3 } },
    { seg: 3, sides: 3, tip: .4, gn: .22, trop: - .1, flex: .35, leaf: { from: .05 } } ],
    leaf: { perM: 26, size: .29, sv: .35, wr: .38, fwd: .6, out: .85, hang: .22, roll: 1, tmpl: 0, flat: .3 }, col: [ [ .022, .05, .017 ], [ .085, .125, .034 ] ], through: [ 1.2, 1.25, .3, .5 ], gloss: .6, barkCol: [ .72, .68, .62 ] },
  dead: { H: 8.5, R: .28, lean: .1, flare: .6, rmin: .008, minTube: .01, bark: 0, barkW: 1.1, noLeaves: true, levels: [
    { step: .5, sides: 16, tip: .3, gn: .14, trop: .02, flex: 0, kids: { n: 9, a: .3, b: .98, ang: [ 74, 36 ], av: 14, len: .5, rr: .5, env: ( u ) => 1 - .4 * u, lv: .4 } },
    { step: .35, sides: 7, tip: .22, gn: .3, trop: .02, flex: .15, kids: { n: 6, a: .3, b: .95, ang: [ 60, 40 ], av: 18, len: .42, rr: .5, env: ( u ) => 1 - .4 * u, lv: .4 } },
    { step: .25, sides: 4, tip: .3, gn: .36, trop: 0, flex: .15, kids: { n: 3, a: .3, b: .9, ang: [ 60, 40 ], av: 18, len: .45, rr: .6, env: () => 1, lv: .4 } },
    { seg: 3, sides: 3, tip: .4, gn: .3, trop: 0, flex: .1 } ],
    leaf: null, col: [ [ .1, .1, .1 ], [ .1, .1, .1 ] ], through: [ 1, 1, 1, 0 ], gloss: 0, barkCol: [ .85, .8, .74 ] },
  stump: { H: .62, R: .34, lean: .03, flare: 1.1, rmin: .02, minTube: .01, bark: 1, barkW: .9, y0: - .3, moss: 1, noLeaves: true, levels: [ { step: .12, sides: 26, tip: .86, gn: .02, trop: 0, flex: 0, cap: true } ], leaf: null, col: [ [ .1, .1, .1 ], [ .1, .1, .1 ] ], through: [ 1, 1, 1, 0 ], gloss: 0, barkCol: [ .66, .58, .5 ], minSwap: 40 },
  log: { H: 1, R: .3, lean: 0, flare: 0, rmin: .02, minTube: .01, bark: 1, barkW: .9, stems: 0, moss: 1, noLeaves: true, extra: ( { grow } ) => grow( 0, [ - 3.4, .16, 0 ], [ 1, .012, .03 ], 6.8, .33, { ph1: 0, ph2: 0, f1: 0, f2: 0 } ), levels: [ { step: .4, sides: 20, tip: .55, gn: .02, trop: 0, flex: 0, cap: true, kids: { n: 5, a: .3, b: .95, ang: [ 70, 50 ], av: 12, len: .12, rr: .3, env: () => 1, lv: .5 } }, { seg: 3, sides: 6, tip: .5, gn: .2, trop: 0, flex: 0, cap: true } ], leaf: null, col: [ [ .1, .1, .1 ], [ .1, .1, .1 ] ], through: [ 1, 1, 1, 0 ], gloss: 0, barkCol: [ .66, .58, .5 ], minSwap: 40 },
  elder: { H: 82, R: 4.3, lean: .02, flare: .5, flute: .075, lobes: 8, rmin: .012, minTube: .035, bark: 0, barkW: 2.2, moss: 1, opacity: .5, y0: - 1.5, clusterDepth: 7, noImpostor: true, sway: 1.6, cost: 9, glow: 2.3, solids: () => [ [ 0, 0, 5.25, - 3, 3.4, 0 ], [ 0, 0, 4.55, 3.4, 30, 0 ] ], bend: ( t ) => [ Math.sin( t * 6 ) * .03, 0, Math.cos( t * 5 + .6 ) * .03 ],
    shape: { y0: 17, y1: 97, r: 39.5, lump: .13, prof: ( h ) => Math.pow( Math.sin( Math.PI * Math.pow( clamp( h * .93 + .07 ), .6 ) ), .5 ) }, levels: [
    { step: .9, sides: 120, tip: .07, tp: .85, gn: .02, trop: .02, flex: 0, kids: { n: 34, a: .2, b: .99, ang: [ 82, 22 ], av: 8, len: .5, rr: .31, env: () => 1, lv: .2 } },
    { step: 1.3, sides: 16, tip: .14, tp: .9, gn: .13, trop: [ .012, - .004 ], flex: .25, kids: { n: 16, a: .2, b: 1, ang: [ 62, 36 ], av: 13, len: .37, rr: .42, env: ( u ) => 1 - .4 * u, lv: .25 } },
    { step: 1.1, sides: 7, tip: .2, gn: .22, trop: [ .02, - .02 ], flex: .3, kids: { n: 10, a: .18, b: 1, ang: [ 58, 40 ], av: 15, len: .44, rr: .42, env: ( u ) => 1 - .4 * u, lv: .3 } },
    { step: .9, sides: 3, tip: .3, gn: .24, trop: [ .02, - .05 ], flex: .35, leaf: { from: .25, k: .8 }, kids: { n: 5, a: .2, b: 1, ang: [ 54, 40 ], av: 15, len: .46, rr: .5, env: ( u ) => 1 - .3 * u, lv: .3 } },
    { seg: 2, sides: 3, tip: .5, gn: .2, trop: - .05, flex: .3, leaf: { from: .05 } } ],
    leaf: { perM: 7.6, size: .56, sv: .35, wr: .42, fwd: .55, out: .9, hang: .22, roll: 1, tmpl: 0 }, col: [ [ .048, .08, .018 ], [ .185, .205, .038 ] ], through: [ 1.35, 1.2, .26, .6 ], gloss: .45, barkCol: [ .62, .55, .47 ] },
  // its roots are grown at load, because they follow the ground of the current map
  elderRoots: { H: 9, R: .5, lean: 0, flare: 0, rmin: .02, minTube: .01, bark: 0, barkW: 2.2, moss: 1, shade: .5, stems: 0, noImpostor: true, noLeaves: true, sway: 0, leaf: null, extra: elderRoots, solids: elderSolids, levels: [], col: [ [ .1, .1, .1 ], [ .1, .1, .1 ] ], through: [ 1, 1, 1, 0 ], gloss: 0, barkCol: [ .62, .55, .47 ] },
  yew: { R: .3, H: 1, bark: 0, barkW: 1, opacity: 1.3, clip: { n: 90000, depth: .5, box: [ 2.7, 16.1, 2.7 ], sdf: ( p ) => { const y = clamp( p[ 1 ] / 16 ), w = 2.5 * Math.pow( Math.sin( Math.PI * clamp( .16 + y * .84 ) ), .5 ) * ( 1 - .34 * y ); return Math.max( ( Math.hypot( p[ 0 ], p[ 2 ] ) - w ) * .9, p[ 1 ] - 16 ) + .07 * Math.sin( p[ 0 ] * 3.3 + p[ 1 ] * 1.6 ) * Math.sin( p[ 2 ] * 3.1 - p[ 1 ] * 1.1 ) + .03 * Math.sin( p[ 0 ] * 9 + p[ 1 ] * 5 ) * Math.sin( p[ 2 ] * 8 + p[ 1 ] * 3 ); } },
    leaf: { size: .17, sv: .35, wr: .3, tmpl: 4 }, col: [ [ .013, .03, .015 ], [ .04, .072, .028 ] ], through: [ 1, 1.1, .5, .12 ], gloss: .3, barkCol: [ .7, .5, .42 ] },
  hedge: { R: .05, H: 1, bark: 1, barkW: .5, clip: { n: 30000, box: [ 2.15, 2.3, .55 ], sdf: ( p ) => { const q = [ Math.abs( p[ 0 ] ) - 2, Math.abs( p[ 1 ] - 1.06 ) - 1.06, Math.abs( p[ 2 ] ) - .42 ], o = Math.hypot( Math.max( q[ 0 ], 0 ), Math.max( q[ 1 ], 0 ), Math.max( q[ 2 ], 0 ) ); return o + Math.min( Math.max( q[ 0 ], q[ 1 ], q[ 2 ] ), 0 ) - .06 + .035 * Math.sin( p[ 0 ] * 3.1 ) * Math.sin( p[ 1 ] * 3.7 + p[ 2 ] * 2 ) + .02 * Math.sin( p[ 0 ] * 9 + p[ 1 ] * 7 ); } },
    leaf: { size: .095, sv: .35, wr: .44, tmpl: 6 }, col: [ [ .02, .048, .017 ], [ .062, .105, .032 ] ], through: [ 1.1, 1.2, .35, .35 ], gloss: .5, barkCol: [ .5, .45, .4 ] },
};
// The orchard: the same wood as the blossom tree and the hawthorn, with other leaves and with fruit. They need no models of their own ( VARIANTS in scatter.js: from ).
SPECIES.apple = { ...SPECIES.blossom, moss: .85, sway: .8, leaf: { ...SPECIES.blossom.leaf, tmpl: 6 }, col: [ [ .034, .070, .020 ], [ .105, .150, .040 ] ], through: [ 1.2, 1.2, .3, .5 ], gloss: .45, barkCol: [ .60, .56, .50 ], fruit: { share: .016, size: .118, hue: 0 } };
SPECIES.quince = { ...SPECIES.hawthorn, moss: .7, leaf: { ...SPECIES.hawthorn.leaf, tmpl: 6 }, col: [ [ .050, .078, .032 ], [ .135, .165, .070 ] ], through: [ 1.15, 1.2, .4, .45 ], gloss: .2, barkCol: [ .50, .46, .42 ], fruit: { share: .0035, size: .150, hue: 1 } };
