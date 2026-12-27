import { GrassField, RINGS, SHADOW_LAYER } from './GrassField.js';
import { Trail } from './trail.js';
import { plantEnv } from './env.js';
import { forget } from './gpuonly.js';
export async function create( ctx ) {
  const env = plantEnv( ctx ), trail = ctx.trail ??= new Trail(), field = new GrassField( { env, trail } ), { renderer, scene, camera, events } = ctx;
  const H = ( x, z ) => ctx.field.height( x, z );
  // terrain min and max per square: five samples and a margin from the slope are enough for culling
  const yRange = ( x, z, s, out ) => { const a = H( x, z ), b = H( x + s, z ), c = H( x, z + s ), d = H( x + s, z + s ), e = H( x + s * .5, z + s * .5 ), lo = Math.min( a, b, c, d, e ), hi = Math.max( a, b, c, d, e ), m = ( hi - lo ) * .35 + s * .05; out[ 0 ] = lo - m; out[ 1 ] = hi + m; return out; };
  events.on( 'step', ( e ) => trail.step( e, ctx ) );
  ctx.shadow?.lights?.[ 0 ]?.shadow.camera.layers.enable( SHADOW_LAYER );
  const onCard = Object.values( field.records ).map( ( r ) => r.value ); let frames = 0;
  scene.add( field.object ); const nodes = [ trail.pass, ...field.nodes ];
  return {
    name: 'grass', field, trail, object: field.object,
    update( dt ) { env.update(); field.density.value = ctx.quality.grass; trail.update( ctx, dt ); field.update( camera, yRange ); renderer.compute( nodes ); if ( ++ frames % 60 === 0 && onCard.length && ! forget( renderer, onCard ) ) onCard.length = 0; },
    dispose() { field.object.removeFromParent(); },
    debug: { get tiles() { return field.tileCount; }, async counts() { const b = await renderer.getArrayBufferAsync( field.args ), a = new Uint32Array( b ); return RINGS.map( ( _, i ) => a[ i * 5 + 1 ] ); } },
  };
}
