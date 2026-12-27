import { Color, Vector3 } from 'three/webgpu';
import { uniform, wgslFn } from 'three/tsl';
// Final look: exposure, vignette, AgX, power + saturation, sRGB, lift/gain, grain. Report 05, section 6.2.
export const g = { ev: uniform(0.5), lift: uniform(new Vector3(0.075, 0.09, 0.08)), gain: uniform(new Vector3(0.95, 0.96, 0.97)), pow: uniform(1.2), sat: uniform(1.15), vignette: uniform(0.22), grain: uniform(0.014), seed: uniform(0), bloom: uniform(0.12) };
export const filmGrade = wgslFn(`fn filmGrade(hdr:vec3f,ev:f32,lift:vec3f,gain:vec3f,pw:f32,sat:f32,uv:vec2f,px:vec2f,vig:f32,grain:f32,seed:f32)->vec3f{
 let S2R=mat3x3f(vec3f(0.6274,0.0691,0.0164),vec3f(0.3293,0.9195,0.0880),vec3f(0.0433,0.0113,0.8956));
 let R2S=mat3x3f(vec3f(1.6605,-0.1246,-0.0182),vec3f(-0.5876,1.1329,-0.1006),vec3f(-0.0728,-0.0083,1.1187));
 let IN=mat3x3f(vec3f(0.856627153,0.137318973,0.111898213),vec3f(0.095121241,0.761241991,0.076799419),vec3f(0.048251606,0.101439036,0.811302368));
 let OU=mat3x3f(vec3f(1.127100582,-0.141329763,-0.141329763),vec3f(-0.110606643,1.157823702,-0.110606643),vec3f(-0.016493939,-0.016493939,1.251936407));
 let q=(uv-0.5)*vec2f(1.7778,1.0);let vg=1.0/pow(1.0+dot(q,q)*vig,2.0);
 var v=IN*(S2R*(max(hdr,vec3f(0.0))*ev*vg));v=clamp((log2(max(v,vec3f(1e-10)))+12.47393)/16.5,vec3f(0.0),vec3f(1.0));
 let x2=v*v;let x4=x2*x2;v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+0.4298*x2+0.1191*v-0.00232;
 v=pow(max(v,vec3f(0.0)),vec3f(pw));let l=dot(v,vec3f(0.2126,0.7152,0.0722));v=vec3f(l)+sat*(v-l);
 v=pow(max(OU*v,vec3f(0.0)),vec3f(2.2));v=clamp(R2S*v,vec3f(0.0),vec3f(1.0));
 v=select(1.055*pow(v,vec3f(0.4166667))-0.055,12.92*v,v<=vec3f(0.0031308));
 v=lift+v*(gain-lift);
 var h=fract(vec3f(px.xyx)*vec3f(0.1031,0.1030,0.0973)+seed);h+=dot(h,h.yzx+33.33);
 let n=fract((h.x+h.y)*h.z)+fract((h.y+h.z)*h.x)-1.0;let lu=dot(v,vec3f(0.2126,0.7152,0.0722));
 return clamp(v+n*grain*(0.35+0.65*4.0*lu*(1.0-lu)),vec3f(0.0),vec3f(1.0));}`);
