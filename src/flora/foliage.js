// file: vegetation/FoliageMaterial.js
import * as THREE from 'three/webgpu';
import { mrt, vec4, packNormalToRGB, float, vec3, normalView, positionViewDirection, diffuseColor, normalize, uniform } from 'three/tsl';

class FoliageLightingModel extends THREE.PhysicalLightingModel {
  constructor( o ) { super(); this.o = o; }
  direct( { lightDirection, lightColor, reflectedLight } ) {
    const { wrap, thick, gloss, through, tintThrough } = this.o, a = diffuseColor.rgb, ndl = normalView.dot( lightDirection );
    const diff = ndl.add( wrap ).div( ( 1 + wrap ) ** 2 ).clamp();                                    // energy-kept wrap
    const toward = positionViewDirection.negate().dot( lightDirection ).clamp();                      // looking into the sun
    const back = toward.pow( 5 ).mul( 0.9 ).add( ndl.negate().clamp().mul( 0.35 ) ).mul( thick );
    reflectedLight.directDiffuse.addAssign( lightColor.mul( a ).mul( diff.div( Math.PI ).add( tintThrough.mul( back ).mul( through ) ) ) );
    if ( gloss !== null ) {
      const H = normalize( lightDirection.add( positionViewDirection ) ), ndh = normalView.dot( H ).clamp(), p = 40;
      reflectedLight.directSpecular.addAssign( lightColor.mul( ndh.pow( p ) ).mul( gloss ).mul( 0.09 ).mul( ndl.clamp().add( 0.15 ) ) );
    }
  }
  indirectSpecular() {}                                                                                // the sky reflected in flat cards turns them pale
}

export class FoliageMaterial extends THREE.MeshStandardNodeMaterial {
  constructor( p ) { super( { roughness: 0.8, metalness: 0, ...p } ); this.wrap = 0.3; this.through = 0.6; this.tintThrough = vec3( 1.3, 1.25, 0.45 ); this.thicknessNode = null; this.glossNode = null;
    this.mrtNode = mrt( { normal: vec4( packNormalToRGB( normalView ), 0.12 ) } ); }   // plants carry their own shading: screen-space AO only smudges leaves and blades
  setupLightingModel() { return new FoliageLightingModel( { wrap: this.wrap, through: this.through, tintThrough: this.tintThrough, thick: this.thicknessNode ?? float( 1 ), gloss: this.glossNode } ); }
}
