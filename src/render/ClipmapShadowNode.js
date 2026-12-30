// file: shadows/ClipmapShadowNode.js
import * as THREE from 'three/webgpu';
import { flags } from '../core/config.js';
import { Fn, If, abs, float, max, smoothstep, vec2, vec4, uv, frameId, interleavedGradientNoise, screenCoordinate, vogelDiskSample, reference, texture, normalWorld, shadow, shadowPositionWorld, lightShadowMatrix } from 'three/tsl';

// Fixed-pattern PCF. No per-frame or per-pixel rotation: that only looks smooth while the camera stands still and crawls as soon as it moves.
// Each tap is a hardware bilinear compare, so nine taps on two rings give a soft, perfectly stable edge that stays locked to the ground.
export const stablePCF = ( taps = 5 ) => Fn( ( { depthTexture, shadowCoord, shadow: s } ) => {
  const texel = float( 1 ).div( reference( 'mapSize', 'vec2', s ) ).mul( reference( 'radius', 'float', s ) ), at = ( x, y ) => texture( depthTexture, shadowCoord.xy.add( vec2( x, y ).mul( texel ) ) ).compare( shadowCoord.z );
  let sum = at( 0, 0 ); const n = taps - 1; for ( let i = 0; i < n; i ++ ) { const a = i / n * Math.PI * 2 + .4, r = i & 1 && n > 4 ? .55 : 1; sum = sum.add( at( Math.cos( a ) * r, Math.sin( a ) * r ) ); }
  return sum.div( taps );
} );
// The old rotating pattern, for comparison (?x=noisyshadow)
export const temporalPCF = ( taps = 5 ) => Fn( ( { depthTexture, shadowCoord, shadow: s } ) => {
  const texel = float( 1 ).div( reference( 'mapSize', 'vec2', s ) ).mul( reference( 'radius', 'float', s ) );
  const phi = interleavedGradientNoise( screenCoordinate.xy.add( float( frameId.mod( 64 ) ).mul( 5.588238 ) ) ).mul( 6.2831853 );
  let sum = float( 0 );
  for ( let i = 0; i < taps; i ++ ) sum = sum.add( texture( depthTexture, shadowCoord.xy.add( vogelDiskSample( i, taps, phi ).mul( texel ) ) ).compare( shadowCoord.z ) );
  return sum.div( taps );
} );

// Camera-centred shadow clipmap: rotation invariant, so outer levels can be refreshed every N frames,
// and the levels also cover the space the volumetric shafts march through.
export class ClipmapShadowNode extends THREE.ShadowBaseNode {

  static get type() { return 'ClipmapShadowNode'; }

  constructor( light, { radii = [ 14, 50, 200 ], every = [ 1, 3, 8 ], mapSizes = [ 2048, 2048, 2048 ], reach = 300, camera = null } = {} ) {
    super( light );
    this.radii = radii; this.every = every; this.reach = reach;
    this.camera = camera; this.viewCamera = null; this._frameId = - 1; this._tick = 0;
    this.lights = radii.map( ( r, i ) => {
      const l = new THREE.Object3D(); l.name = `Clip ${ i }`; l.castShadow = true; l.target = new THREE.Object3D();
      const s = l.shadow = light.shadow.clone();
      const texel = 2 * r / mapSizes[ i ];
      s.mapSize.setScalar( mapSizes[ i ] );
      Object.assign( s.camera, { left: - r, right: r, top: r, bottom: - r, near: 1, far: reach * 2 } );
      s.camera.updateProjectionMatrix();
      s.normalBias = texel * 1.5; s.bias = - 0.0002; s.radius = [ 2.5, 1.75, 1.25 ][ i ] ?? 1;
      s.filterNode = flags.x.includes( 'noisyshadow' ) ? temporalPCF( 5 ) : stablePCF( i === 0 ? 7 : 5 );
      s.autoUpdate = false; s.needsUpdate = true;
      return l;
    } );
    this._nodes = this.lights.map( ( l ) => shadow( l, l.shadow ) );
    this._m = new THREE.Matrix4(); this._mi = new THREE.Matrix4(); this._c = new THREE.Vector3(); this._d = new THREE.Vector3(); this._a = new THREE.Vector3(); this._ready = false;
  }

  build( builder ) { builder.addSequentialNode( this ); return super.build( builder ); } // our updateBefore() must run before the child shadow nodes

  setup( builder ) {
    // The maps lie round the walker's eyes, always. builder.camera is whoever a material is being prepared for, also the mirror of a lake: that one is moved every few frames and
    // left behind when one walks on, and then one's own shadow came late and out of the coarse maps
    this.viewCamera = this.camera ?? this.viewCamera ?? builder.camera;
    return Fn( ( b ) => {
      this.setupShadowPosition( b );
      normalWorld.toVar();                                   // evaluate outside the If blocks, see three.js #35805
      const p = vec4( shadowPositionWorld, 1 ).toVar();
      const lit = float( 0 ).toVar(), rest = float( 1 ).toVar();
      this.lights.forEach( ( l, i ) => {
        const q = lightShadowMatrix( l ).mul( p ).xy.sub( 0.5 ).abs().mul( 2 );
        const a = smoothstep( 0.86, 0.97, max( q.x, q.y ) ).oneMinus().mul( rest ).toVar();
        If( a.greaterThan( 0 ), () => { lit.addAssign( this._nodes[ i ].mul( a ) ); rest.subAssign( a ); } );
      } );
      return lit.add( rest );                                // beyond the last level: lit, multiply a baked terrain shadow here
    } )();
  }

  updateBefore( frame ) {
    if ( frame.renderer._precompilationState !== null || this._frameId === frame.frameId || this.viewCamera === null ) return;
    this._frameId = frame.frameId; if ( ! this._ready ) this.advance(); this._ready = false;
  }

  // Decides which maps are redrawn in this frame and where they lie. Whoever reads the maps by hand ( far trees, water ) calls this before the frame is drawn:
  // then the matrices they copy belong to the maps they will find. One frame of new map with old matrix made far trees flash. Safe to call more than once a frame.
  advance() {
    if ( this._ready || this.viewCamera === null ) return;
    this._ready = true; this._tick ++;
    const { light } = this;
    { const e = this.viewCamera.matrixWorld.elements, m = Math.abs( e[ 12 ] - ( this._px ?? 0 ) ) + Math.abs( e[ 13 ] - ( this._py ?? 0 ) ) + Math.abs( e[ 14 ] - ( this._pz ?? 0 ) ); this._still = m < .004; this._px = e[ 12 ]; this._py = e[ 13 ]; this._pz = e[ 14 ]; }   // standing still: the nearest map every second frame is enough
    this._d.setFromMatrixPosition( light.matrixWorld ).sub( this._c.setFromMatrixPosition( light.target.matrixWorld ) ).normalize(); // towards the sun
    this.lights.forEach( ( l, i ) => {
      const s = l.shadow, first = l.parent === null;
      if ( first ) light.parent.add( l, l.target );
      const still = i === 0 && this._still === true;
      if ( ! first && ! this._again && ( this._tick + i ) % ( still ? 2 : this.every[ i ] ) !== 0 ) return;   // keep the old matrix together with the old map
      const texel = 2 * this.radii[ i ] / s.mapSize.width;
      this._m.lookAt( this._d, this._c.set( 0, 0, 0 ), THREE.Object3D.DEFAULT_UP ); this._mi.copy( this._m ).invert();
      // the grid of texels hangs on a fixed point of the land close by, not on the middle of the world: when the sun creeps on, it then turns by a hair instead of sliding by a random part of a texel
      this._c.setFromMatrixPosition( this.viewCamera.matrixWorld ); this._a.set( Math.round( this._c.x / 64 ) * 64, 0, Math.round( this._c.z / 64 ) * 64 ); this._c.sub( this._a ).applyMatrix4( this._mi );
      this._c.x = Math.round( this._c.x / texel ) * texel; this._c.y = Math.round( this._c.y / texel ) * texel;
      this._c.applyMatrix4( this._m ).add( this._a );
      l.target.position.copy( this._c ); l.position.copy( this._c ).addScaledVector( this._d, this.reach );
      l.updateMatrixWorld(); l.target.updateMatrixWorld();
      s.updateMatrices( l ); s.needsUpdate = true;
    } );
    this._again = false;
  }

  // finer or coarser maps, redrawn more or less often: the graphics settings
  fineness( size, every ) { this.every = every; this.lights.forEach( ( l, i ) => { const s = l.shadow; if ( s.mapSize.x === size ) return; s.mapSize.setScalar( size ); s.normalBias = 2 * this.radii[ i ] / size * 1.5; this._again = true; } ); }

  dispose() { for ( const l of this.lights ) { l.removeFromParent(); l.target.removeFromParent(); } this._nodes.forEach( ( n ) => n.dispose() ); super.dispose(); }

}
