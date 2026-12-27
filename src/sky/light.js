// Sky light: a hemisphere light with a warm lobe from the sun side. Under trees most of the sky is hidden, so a wood is dark and its glades are bright.
// It replaces the plain HemisphereLight, so every lit material gets it for free. Rooms bake their own sky visibility into their models (src/places).
import { Color, HemisphereLight, HemisphereLightNode } from 'three/webgpu';
import { dot, float, normalWorld, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl';
import { u } from '../core/uniforms.js'; import { L } from '../core/config.js'; import { tap2 } from './tex.js';
class SkyLightNode extends HemisphereLightNode {
  static get type() { return 'SkyLightNode'; }
  setup(builder) {
    const { colorNode, groundColorNode } = this, { side, cover, under } = this.light, k = float(1).toVar(), d = dot(normalWorld, vec3(u.sunDir.x, .25, u.sunDir.z).normalize()).mul(.5).add(.5);
    if (cover) { const c = tap2(cover, positionWorld.xz.div(L).add(.5)).toVar(); k.subAssign(smoothstep(.15, .75, c.g).mul(smoothstep(4, 18, positionWorld.y.sub(c.b)).oneMinus()).mul(under)); }
    this.colorNode = colorNode.mul(k); this.groundColorNode = groundColorNode.mul(k); super.setup(builder); this.colorNode = colorNode; this.groundColorNode = groundColorNode;
    builder.context.irradiance.addAssign(side.mul(d.mul(d)).mul(k));
  }
}
/** cover: map C of the air (g tree cover, b ground height) or null. under: how much of the sky a closed canopy hides. */
export class SkyLight extends HemisphereLight { constructor(...a) { super(...a); this.side = uniform(new Color(0, 0, 0)); this.cover = null; this.under = uniform(.6); } }
SkyLight.registerNode(SkyLightNode);
