// One light for all lamps and fires near the walker. Three point lights would run their full shading on every lit pixel of the world, all day long;
// this one is a single branch that is skipped while no lamp is near, and one evaluation from the summed direction otherwise.
import { AnalyticLightNode, Light, Vector4 } from 'three/webgpu';
import { If, cameraViewMatrix, positionWorld, uniform, uniformArray, vec3, vec4, float } from 'three/tsl';
export class LampField extends Light {
  constructor(n = 4) { super(0xffffff, 1); this.isLampField = true; this.lamps = Array.from({ length: n }, () => new Vector4()); this.reach = new Float32Array(n).fill(9); this.count = 0; }   // lamps: world xyz, candela
}
class LampFieldNode extends AnalyticLightNode {
  static get type() { return 'LampFieldNode'; }
  constructor(light = null) { super(light); this.lampCount = uniform(0); this.lampPos = uniformArray(light ? light.lamps : [], 'vec4'); this.lampReach = uniformArray(light ? Array.from(light.reach, () => new Vector4(0, 0, 0, 0)) : [], 'vec4'); }
  update(frame) { super.update(frame); const l = this.light; this.lampCount.value = l.count; for (let i = 0; i < l.reach.length; i++) this.lampReach.array[i].x = 1 / l.reach[i]; }
  setup(builder) {
    const P = positionWorld;
    If(this.lampCount.greaterThan(0), () => {
      const dir = vec3(0).toVar(), sum = float(0).toVar();
      for (let i = 0; i < this.light.lamps.length; i++) { const q = this.lampPos.element(i), v = q.xyz.sub(P).toVar(), d2 = v.dot(v).max(.01).toVar(), k = d2.mul(this.lampReach.element(i).x.pow(2)).toVar(), w = k.mul(k).oneMinus().max(0).toVar(), a = q.w.mul(w.mul(w)).div(d2).toVar(); dir.addAssign(v.mul(a.div(d2.sqrt()))); sum.addAssign(a); }
      If(sum.greaterThan(.0015), () => { const l = dir.length().max(1e-5).toVar(); builder.lightsNode.setupDirectLight(builder, this, { lightDirection: cameraViewMatrix.mul(vec4(dir.div(l), 0)).xyz, lightColor: this.colorNode.mul(sum.mul(.35).add(l.mul(.65))) }); });
    });
  }
}
LampField.registerNode(LampFieldNode);
