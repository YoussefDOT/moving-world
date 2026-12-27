// wrap.js - the world is a seamless 4096 m torus in x and z. JS and TSL helpers. No imports, usable in Node, workers and shaders.
export const L = 4096, HALF = 2048;

// ---- JS ----
export const wrap = v => v - L * Math.floor( ( v + HALF ) / L );                    // any coordinate -> [-2048, 2048)
export const wrapD = d => d - L * Math.floor( d / L + .5 );                         // difference -> shortest way round, [-2048, 2048)
export const nearest = ( p, cam ) => p + L * Math.round( ( cam - p ) / L );         // image of a static coordinate that is closest to the camera
export const distSq = ( ax, az, bx, bz ) => { const x = wrapD( ax - bx ), z = wrapD( az - bz ); return x * x + z * z; };
export const dist = ( ax, az, bx, bz ) => Math.sqrt( distSq( ax, az, bx, bz ) );

// ---- TSL ---- (plain method chains, work on float, vec2 and vec3-swizzle nodes)
export const wrapN = p => p.sub( p.add( HALF ).div( L ).floor().mul( L ) );         // like wrap()
export const wrapDN = d => d.sub( d.div( L ).add( .5 ).floor().mul( L ) );          // like wrapD()
export const nearestN = ( p, cam ) => cam.sub( wrapDN( cam.sub( p ) ) );            // like nearest(); cam and p of the same type
// uv of a map whose texel i sits on world coordinate i * res - 2048. Textures repeat, so any coordinate works.
export const uvN = ( xz, res = 1 ) => xz.add( HALF + res / 2 ).div( L );
