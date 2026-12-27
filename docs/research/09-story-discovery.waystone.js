// waystone.js - a carved slab. three r188, WebGPURenderer.
import * as THREE from 'three/webgpu';
import { attribute, texture, vec3, mix, float, normalLocal, positionLocal, positionWorld, transformNormalToView, mx_noise_float, mx_fractal_noise_float, smoothstep, uniform } from 'three/tsl';
import { bake, fitWidth } from './09-story-discovery.ringscript.js';

export const wetness = uniform( 0 );                              // 0 dry .. 1 rain, shared by every stone
export const yawFor = az => Math.PI - az * Math.PI / 180;         // local +Z (the carved face) looks along compass azimuth az

export function inscriptionTexture( text, opts ) {
	const b = bake( text, opts ), t = new THREE.DataTexture( b.data, b.width, b.height, THREE.RGBAFormat, THREE.UnsignedByteType );
	t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.flipY = false; t.needsUpdate = true;
	return { map: t, size: b.size }; }

// Low, broad, broken-topped block with one dressed panel. Deliberately NOT a headstone: wider than tall, thick, lopsided, no arch, no peak.
export function slabGeometry( w, h, d, faceW, faceH, faceY, seed = 1 ) {
	const g = new THREE.BoxGeometry( w, h, d, 40, Math.round( 40 * h / w ), 16 ), p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array( p.count * 3 );
	const N = ( x, y, z ) => .6 * Math.sin( x * 2.3 + seed ) * Math.cos( y * 2.9 + seed * 1.7 ) + .4 * Math.sin( z * 6.1 + x * 1.7 + seed * 2.3 ) + .3 * Math.sin( x * 7.9 + y * 6.3 + seed ) * Math.cos( z * 9.1 - y * 5.7 );
	const S = ( a, b, t ) => { t = Math.max( 0, Math.min( 1, ( t - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); }, slope = ( seed % 2 ? 1 : - 1 ) * .16;
	for ( let i = 0; i < p.count; i ++ ) { let x = p.getX( i ), y = p.getY( i ), z = p.getZ( i ); const front = n.getZ( i ) > .9 ? 1 : 0, u = x / ( w / 2 ), v = y / ( h / 2 ), q = z / ( d / 2 ), k = N( x, y, z );
		uv.set( [ ( x + faceW / 2 ) / faceW, ( faceY + faceH / 2 - y ) / faceH, front ], i * 3 );                                 // v runs down, like the bake
		const off = Math.max( S( faceW / 2, w / 2, Math.abs( x ) ), S( faceH / 2, h / 2, Math.abs( y - faceY ) ) );                 // 0 on the panel, 1 at the block's rim
		const back = 1 - S( - 1, .2, q ), round = 1 - .13 * Math.max( 0, Math.hypot( u, q ) - 1 );
		x = x * round * ( 1 - .07 * v ) + .06 * k * off * w * .5; z = z * round * ( 1 - .16 * Math.max( 0, v ) ) - .07 * off * off * ( 1.2 + k ) * S( .1, 1, q ) + .08 * k * back;
		y += S( 0, 1, v ) * h * ( slope * u + .09 * k - .10 * back ); p.setXYZ( i, x, y, z ); }
	g.setAttribute( 'face', new THREE.BufferAttribute( uv, 3 ) ); g.deleteAttribute( 'uv' ); g.computeVertexNormals(); g.translate( 0, h / 2 - .15, 0 ); return g; } // 15 cm in the ground

export function createWaystone( text, { width = fitWidth( text ), cell = .075, seed = 1, rock = null, px = 640 } = {} ) {
	const { map, size: [ fw, fh ] } = inscriptionTexture( text, { width, cell, seed, px } );
	const w = Math.max( fw + .34, ( fh + .42 ) * 1.12 ), h = fh + .42, d = .46 + .06 * ( seed % 3 ), faceY = - h / 2 + .15 + .10 + fh / 2;
	const f = attribute( 'face', 'vec3' ), t = texture( map, f.xy );
	const inside = f.z.mul( smoothstep( 0, .02, f.x ) ).mul( smoothstep( 0, .02, f.x.oneMinus() ) ).mul( smoothstep( 0, .02, f.y ) ).mul( smoothstep( 0, .02, f.y.oneMinus() ) ).toVar();
	const cut = t.a.mul( inside ).toVar();
	const grain = mx_fractal_noise_float( positionWorld.mul( 9 ), 4 ).toVar(), lichen = smoothstep( .18, .42, mx_noise_float( positionWorld.mul( 3.1 ) ) ).mul( .55 );
	const m = new THREE.MeshStandardNodeMaterial( { metalness: 0 } );
	let base = ( rock ?? vec3( .30, .285, .25 ) ).mul( grain.mul( .35 ).add( 1 ) );
	base = mix( base, vec3( .36, .37, .22 ), lichen );
	base = mix( base, vec3( .055, .06, .04 ), cut.mul( .62 ) );                                             // old dirt and moss live in the cuts: legible with no sun at all
	m.colorNode = base.mul( mix( float( 1 ), float( .52 ), wetness ) );
	m.roughnessNode = mix( float( .93 ), mix( float( .38 ), float( .16 ), cut ), wetness );                 // rain pools in the letters
	m.aoNode = cut.mul( .45 ).oneMinus();
	const bump = vec3( t.xy.mul( 2 ).sub( 1 ), 0 ).mul( inside ), rough = vec3( mx_noise_float( positionWorld.mul( 26 ) ), mx_noise_float( positionWorld.mul( 26 ).add( 7 ) ), 0 ).mul( .16 );
	m.normalNode = transformNormalToView( normalLocal.add( bump ).add( rough ).normalize() );
	const mesh = new THREE.Mesh( slabGeometry( w, h, d, fw, fh, faceY, seed ), m ); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.text = text; return mesh; }
