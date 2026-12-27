// Trees off the main thread: unpacks a baked model ( file ), or grows it when there is none. { id, name, seed, patch, file } -> { id, g, baked }
import { build } from './treegen.js';
import { decode } from './treefile.js';
const inflate = async ( u8 ) => new Uint8Array( await new Response( new Blob( [ u8 ] ).stream().pipeThrough( new DecompressionStream( 'deflate-raw' ) ) ).arrayBuffer() );
onmessage = async ( { data: { id, name, seed, patch, file } } ) => {
  let g = null, baked = false;
  if ( file ) try { g = await decode( file, inflate ); baked = true; } catch ( e ) { console.warn( 'baked tree ' + name + ' could not be read, growing it', e ); g = null; }
  g ??= build( name, seed, patch ); const move = [ g.leaves.buffer, g.rank.buffer, g.fol.buffer ]; for ( const b of g.bark ) for ( const k of [ 'pos', 'nor', 'uv', 'wind', 'index', 'table', 'tubes' ] ) move.push( b[ k ].buffer );
  postMessage( { id, g, baked }, move );
};
