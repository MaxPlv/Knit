/** Процедурная лицевая гладь для three.js: петли, нить, резинка 1×1 и пушок. */
import * as THREE from 'three';
import { FRONT_H, ROW_H, STITCH_W, type Design } from './types';

export type KnitPart = 'body' | 'sleeve' | 'rib' | 'hood';

const PAD = 2;

/** Общие для всех деталей свитера uniform-ы: меняешь один раз, обновляется всё. */
export class KnitUniforms {
  readonly u = {
    kChart: { value: null as THREE.Texture | null },
    kChartSize: { value: new THREE.Vector2(1, 1) },
    kChartPos: { value: new THREE.Vector2(0, 0) }, // левый верхний угол схемы: петля, ряд от низа
    kHasChart: { value: 0 },
    kBase: { value: new THREE.Color('#2a3a8f') },
    kTrim: { value: new THREE.Color('#2a3a8f') },
    kSoft: { value: 0 },
    kBreath: { value: 0 },
  };
  set(d: Design) {
    this.u.kBase.value.set(d.base);
    this.u.kTrim.value.set(d.trim);
    this.u.kSoft.value = d.yarn === 'cloud' ? 1 : d.yarn === 'soft' ? 0.4 : 0;
    this.u.kChart.value?.dispose();
    this.u.kChart.value = null;
    this.u.kHasChart.value = 0;
    const c = d.chart;
    if (!c) return;
    const w = c.w + PAD * 2, h = c.h + PAD * 2, px = new Uint8Array(w * h * 4);
    const hex = [d.base, ...c.palette].map((s) => {
      const n = parseInt(s.slice(1), 16);
      return [n >> 16, (n >> 8) & 255, n & 255];
    });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const cx = x - PAD, cy = y - PAD;
      const i = cx >= 0 && cy >= 0 && cx < c.w && cy < c.h ? c.cells[cy * c.w + cx] : 0;
      const rgb = hex[i] ?? hex[0], o = (y * w + x) * 4;
      px[o] = rgb[0]; px[o + 1] = rgb[1]; px[o + 2] = rgb[2]; px[o + 3] = 255;
    }
    const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    this.u.kChart.value = t;
    this.u.kChartSize.value.set(w, h);
    this.u.kChartPos.value.set(Math.round(d.cx - c.w / 2) - PAD, Math.round(d.cy + c.h / 2) + PAD);
    this.u.kHasChart.value = 1;
  }
  dispose() { this.u.kChart.value?.dispose(); }
}

const GLSL = /* glsl */ `
varying vec2 vKUv;
uniform sampler2D kChart; uniform vec2 kChartSize, kChartPos; uniform float kHasChart, kSoft;
uniform vec3 kBase, kTrim; uniform float kRib;
float kHash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float kNoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(kHash(i),kHash(i+vec2(1,0)),f.x),mix(kHash(i+vec2(0,1)),kHash(i+vec2(1,1)),f.x),f.y); }
// s — координаты в петлях; возвращает высоту нити и номер петли
float kStitch(vec2 s, out vec2 id, out vec2 yarn){
  float col=floor(s.x), x=s.x-col-.5, a=abs(x);
  float y=s.y-a*2.15+.55, row=floor(y), f=y-row-.5;
  id=vec2(col,row);
  float l=a*2.;                                   // вдоль ножки петли 0..1
  float t=.50*(.80+.34*sin(3.14159*clamp(l*.9+.08,0.,1.)));
  float h=1.-f*f/(t*t);
  h=sqrt(max(h,0.));
  h*=smoothstep(-.02,.16,l)*.45+.55;              // ложбинка посередине петли
  h*=1.-.55*smoothstep(.80,1.,l);                 // и между столбиками
  yarn=vec2(l*1.6+f*.6*sign(x)*0.+f*.75, f);
  return h;
}
float kHeight(vec2 uv, out vec2 id){
  vec2 yarn; float h;
  #ifdef KNIT_RIB
    float c=uv.x/kRib; float k=c-floor(c); float up=smoothstep(.02,.22,k)*(1.-smoothstep(.48,.68,k));
    vec2 s=vec2(c*1.0,uv.y/(${ROW_H.toFixed(3)}*1.02));
    vec2 q=vec2((k-.35)/.62+.5,s.y); h=kStitch(vec2(clamp(q.x,.001,.999),q.y),id,yarn);
    float purl=.18+.14*sin(s.y*6.2832);
    h=mix(purl,.62+.55*h,up);
    id.x=floor(c);
  #else
    vec2 s=uv/vec2(${STITCH_W.toFixed(3)},${ROW_H.toFixed(3)});
    h=kStitch(s,id,yarn);
  #endif
  h+=.10*sin(yarn.x*18.)*smoothstep(.25,.7,h);    // кручёная нить
  return h;
}
vec3 kColor(vec2 id, vec2 uv, float far){
  #ifdef KNIT_RIB
    return kTrim;
  #else
    vec3 c=kBase;
    #ifdef KNIT_BODY
    if(kHasChart>.5){
      vec2 p=vec2(id.x-kChartPos.x, kChartPos.y-1.-id.y);
      vec3 n=kBase;
      if(p.x>=0.&&p.y>=0.&&p.x<kChartSize.x&&p.y<kChartSize.y) n=texelFetch(kChart,ivec2(p),0).rgb;
      vec2 s=uv/vec2(${STITCH_W.toFixed(3)},${ROW_H.toFixed(3)});
      vec2 q=vec2(s.x-kChartPos.x,kChartPos.y-s.y)/kChartSize;
      vec3 m=texture2D(kChart,clamp(q,0.,1.)).rgb;
      if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) m=kBase;
      c=mix(n,m,far);
    }
    #endif
    return c;
  #endif
}
`;

export function knitMaterial(shared: KnitUniforms, part: KnitPart, ribPeriod = 0.95, shell = 0): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.92, metalness: 0, vertexColors: true, side: THREE.DoubleSide,
    sheen: 0.35, sheenRoughness: 0.65, envMapIntensity: 1,
  });
  m.defines = { ...m.defines };
  if (part === 'rib') m.defines.KNIT_RIB = '';
  if (part === 'body') m.defines.KNIT_BODY = '';
  if (shell > 0) { m.defines.KNIT_SHELL = ''; m.transparent = true; m.depthWrite = false; m.side = THREE.FrontSide; }
  m.customProgramCacheKey = () => `knit-${part}-${shell > 0}`;
  const own = { kRib: { value: ribPeriod }, kShell: { value: shell } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared.u, own);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec2 vKUv; uniform float kBreath, kShell, kSoft;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vKUv=uv;
        { float bw=exp(-pow((position.y-.73)/.11,2.))*smoothstep(-.02,.08,position.z)*(1.-smoothstep(.10,.16,abs(position.x)));
          transformed+=objectNormal*kBreath*bw; }
        #ifdef KNIT_SHELL
          transformed+=objectNormal*kShell*(.0035+.0060*kSoft); transformed.y-=kShell*kShell*.003*kSoft;
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL}\nuniform float kShell;`)
      .replace('#include <color_fragment>', `
        vec2 kPx=fwidth(vKUv)/vec2(${STITCH_W.toFixed(3)},${ROW_H.toFixed(3)});
        float kLod=max(kPx.x,kPx.y), kFar=smoothstep(.20,.46,kLod);
        vec2 kId; float kH=kHeight(vKUv,kId);
        vec3 kC=kColor(kId,vKUv,kFar);
        float kAo=vColor.a; kAo=mix(kAo*kAo,kAo,.45);
        float kVar=(kHash(kId+3.7)-.5)*.09*(1.-kFar)+(kNoise(vKUv*.55)-.5)*.05;
        #ifdef KNIT_SHELL
          // короткие ворсинки: точки на сетке, тоньше к краю
          vec2 g=vKUv*(9.+2.*kSoft)+vec2(kNoise(vKUv*2.3),kNoise(vKUv*2.3+9.))*2.2*kShell; vec2 gi=floor(g);
          float r=kHash(gi), len=kHash(gi+17.); float d=length(fract(g)-.5-(vec2(r,len)-.5)*.5);
          float fib=smoothstep(.42*(1.-kShell*.65),.08,d)*step(kShell*.92,len);
          float farA=(1.-kShell)*.55; float gl=max(fwidth(g.x),fwidth(g.y));
          diffuseColor.a=mix(fib*.60,farA*.30,smoothstep(.5,1.3,gl))*smoothstep(.0,.35,kSoft)*(1.-.75*kShell);
          if(diffuseColor.a<.01) discard;
          diffuseColor.rgb=kC*(1.+.18*kShell)+.035*kShell; diffuseColor.rgb*=mix(.55,1.,kAo);
        #else
          float kShade=mix(mix(.30,1.06,smoothstep(.0,.95,kH)),.80,kFar);
          #ifdef KNIT_RIB
            kShade=mix(mix(.50,1.04,smoothstep(.05,1.,kH)),.80,kFar);
          #endif
          float fibre=(kNoise(vKUv*vec2(34.,60.))-.5)*.16*(1.-smoothstep(.02,.09,kLod*.36));
          kShade=mix(kShade,mix(kShade,.84,.5),kSoft);
          diffuseColor.rgb=kC*(1.+kVar+fibre)*kShade*mix(.42,1.,kAo);
        #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifndef KNIT_SHELL
        { float e=.02; vec2 i_; float hx=kHeight(vKUv+vec2(e,0),i_)-kHeight(vKUv-vec2(e,0),i_); float hy=kHeight(vKUv+vec2(0,e),i_)-kHeight(vKUv-vec2(0,e),i_);
          vec2 gr=vec2(hx,hy)/(2.*e)*.085*(1.-.35*kSoft)*(1.-kFar);
          vec3 dpx=dFdx(-vViewPosition), dpy=dFdy(-vViewPosition); vec2 dx=dFdx(vKUv), dy=dFdy(vKUv);
          vec3 r1=cross(dpy,normal), r2=cross(normal,dpx); 
          vec3 T=r1*dx.x+r2*dy.x, B=r1*dx.y+r2*dy.y; float iv=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));
          float fs=gl_FrontFacing?1.:-1.;
          normal=normalize(normal-(T*gr.x+B*gr.y)*iv*fs*fs);
        }
        #endif`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.sheenColor=mix(vec3(.10),kC*.6+.16,.5)*(.55+1.3*kSoft);`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse*=mix(.55,1.,kAo); reflectedLight.indirectSpecular*=kAo;`);
  };
  return m;
}

/** Где по умолчанию разместить рисунок: чуть выше середины переда. */
export const defaultChartY = Math.round(FRONT_H * 0.55);
