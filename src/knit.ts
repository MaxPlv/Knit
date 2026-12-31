import type { Chart } from './types.ts';
import { hexToRgb } from './color.ts';

/* Полотно рисуется в шейдере петля за петлёй: у каждой две «ножки» V, кручёная нить, тень между рядами.
   Один и тот же код делает первый экран, свитер в конструкторе и образцы в галерее. */

const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=p*.5+.5; gl_Position=vec4(p,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float; precision highp int;
in vec2 uv; out vec4 o;
uniform vec2 uRes;            // размер холста, px
uniform vec2 uStitch;         // размер петли, px
uniform vec2 uOrigin;         // точка полотна (0,0), px от левого верхнего угла
uniform sampler2D uChart; uniform vec4 uRect; // x0, верхний ряд, ширина, высота в петлях
uniform vec3 uBase, uTrim, uLight;
uniform float uEdge, uHasEdge, uFuzz, uTime;
uniform int uMode;            // 0 полотно, 1 свитер
uniform sampler2D uPhoto, uMask; uniform vec4 uFit; // где на холсте лежит фото
uniform float uAlpha;

float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }

const float K=1.12;
// высота нити в точке полотна; id — петля, которой точка принадлежит
float stitch(vec2 q, out vec2 id, out float along){
  float cx=floor(q.x), u=q.x-cx, a=abs(u*2.-1.), s=u<.5?-1.:1.;
  float wob=(h1(vec2(cx,floor(q.y)))-.5)*.10;
  float v=q.y-K*a+wob; float r=floor(v), f=v-r;
  id=vec2(cx,r); along=a;
  float w=.56-.10*abs(a*2.-1.);                       // ножка чуть толще в середине
  float d=(f-.5)/w; float H=sqrt(max(0.,1.-d*d));
  float ends=smoothstep(0.,.20,a)*smoothstep(1.02,.84,a);
  H*=mix(.42,1.,ends);
  // скрутка нити
  float tw=sin((a*7.2+f*4.2*1.)*3.14159+h1(id)*6.); H+=.085*tw*H;
  return H;
}
vec3 yarnAt(vec2 id){
  vec2 c=id-vec2(uRect.x, uRect.y-uRect.w+0.);       // ряд 0 текстуры — верхний
  if(c.x>=0.&&c.x<uRect.z&&c.y>=0.&&c.y<uRect.w){ vec4 t=texelFetch(uChart,ivec2(int(c.x),int(uRect.w-1.-c.y)),0); if(t.a>.5) return t.rgb; }
  return uBase;
}
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec3 fabric(vec2 q, float px, out float hh){
  vec2 id,i2; float al,a2; float e=max(.05,1.2/px);
  float H=stitch(q,id,al); float Hx=stitch(q+vec2(e,0.),i2,a2); float Hy=stitch(q+vec2(0.,e),i2,a2);
  float asp=uStitch.x/uStitch.y;
  vec3 n=normalize(vec3(-(Hx-H)/e*.36,-(Hy-H)/e*.36*asp,1.));
  vec3 L=normalize(uLight);
  vec3 col=lin(yarnAt(id));
  float grain=n2(q*vec2(22.,16.))*.5+n2(q*vec2(9.,40.))*.5;
  col*=.86+.28*grain; col*=.95+.10*h1(id+7.);
  float dif=clamp(dot(n,L),0.,1.); float ao=smoothstep(-.05,.85,H);
  float detail=smoothstep(2.2,6.5,px);                // издалека петли сливаются в ровный цвет, без муара
  float lit=mix(.80,(.30+.86*dif)*mix(.30,1.06,ao),detail);
  float rim=pow(1.-n.z,2.)*.22*detail;
  vec3 c=col*lit+rim*col+pow(max(dot(reflect(-L,n),vec3(0,0,1)),0.),18.)*.035*detail;
  // пушок: светлые волоски поверх петель
  float f=n2(q*vec2(3.1,2.2)+n2(q*1.7)*3.); float hair=smoothstep(.62,.95,n2(vec2(q.x*13.+f*9.,q.y*3.5)))+smoothstep(.64,.95,n2(vec2(q.x*3.4,q.y*15.+f*8.)));
  c=mix(c, col*1.12+.045, clamp(uFuzz*(.30+.55*hair),0.,.82)*mix(.6,1.,detail));
  hh=H; return c;
}
vec3 enc(vec3 c){ return pow(clamp(c,0.,1.),vec3(1./2.2)); }

void main(){
  vec2 px=vec2(uv.x,1.-uv.y)*uRes;                    // y вниз
  vec2 q=vec2((px.x-uOrigin.x)/uStitch.x,(uOrigin.y-px.y)/uStitch.y); // y вверх, в рядах
  float H;
  if(uMode==0){
    vec3 c=fabric(q,uStitch.x,H);
    // большие мягкие волны, чтобы полотно не было плоским
    float wave=n2(q*vec2(.028,.02)+3.)*.6+n2(q*vec2(.07,.045))*.4; c*=1.02+.42*wave;
    float a=1.;
    if(uHasEdge>.5){
      float d=q.y-uEdge; float u=fract(q.x)-.5; float t=1.55;   // спица чуть толще ряда
      vec2 id=vec2(floor(q.x),floor(uEdge));
      float loop=smoothstep(.36,.26,abs(u+ (d-.8)*.10));
      float inN=smoothstep(t,t-.06,abs(d-t*.55-.25)*2.);
      vec3 wood=vec3(.80,.60,.38)*(.86+.20*n2(vec2(q.x*.35,d*7.)));
      float cy=(d-t*.55-.25)/(t*.5); float cyl=sqrt(max(0.,1.-cy*cy));
      wood=lin(wood)*(.28+.95*cyl*(.75+.35*cy)); wood+=pow(max(0.,1.-abs(cy-.42)*2.6),6.)*.30;
      a=step(d,0.); float need=inN*step(0.,d+.2);
      if(d>0.) c=wood; else c*=mix(1.,.55,smoothstep(-1.6,0.,d));
      a=max(a,need);
      // петли, надетые на спицу
      float up=t+.42; float lp=loop*step(-.5,d)*step(d,up-.9*abs(u)*abs(u)*4.*.5);
      if(lp>.02){ float s=1.-pow(abs(u)/.36,2.); vec3 y=lin(yarnAt(id)); float tw=.88+.18*sin(d*13.+u*16.);
        vec3 lc=y*(.32+.78*s)*tw*(.62+.42*smoothstep(up,.2,d)+.28*smoothstep(.0,1.2,d)); c=mix(c,lc,lp); a=max(a,lp); }
      if(a<.5&&d<up+1.6){ float sh=.24*smoothstep(up+1.6,up-.3,d); o=vec4(vec3(.05,.07,.2)*sh*uAlpha,sh*uAlpha); return; }
    }
    o=vec4(enc(c)*a,a)*uAlpha; return;
  }
  // — свитер: фото даёт складки и силуэт, полотно тела связано нашими петлями —
  vec2 f=(px-uFit.xy)/uFit.zw; if(f.x<0.||f.y<0.||f.x>1.||f.y>1.){ o=vec4(0.); return; }
  vec4 ph=texture(uPhoto,f); vec4 mk=texture(uMask,f); if(ph.a<.004){ o=vec4(0.); return; }
  float body=smoothstep(.25,.75,mk.r), trim=smoothstep(.35,.65,mk.g);
  vec3 yarn=lin(mix(uBase,uTrim,trim));
  float Lp=ph.r/.80; float grain=.93+.14*n2(px*.9);
  float dark=1.-smoothstep(.0,.30,dot(yarn,vec3(.3,.6,.1)));
  float shade=pow(Lp,mix(1.55,1.95,dark));
  vec3 flatc=yarn*shade*grain*1.02+vec3(.016,.017,.022)*dark*smoothstep(.75,1.05,Lp);
  float ff=n2(px*.35); flatc=mix(flatc,yarn*(shade*.7+.34)+.03,uFuzz*.42*(.5+ff));
  vec3 fb=fabric(q,uStitch.x,H); float low=mk.b/.80; fb*=pow(low,mix(1.55,1.95,dark))*1.42; fb+=vec3(.016,.017,.022)*dark*smoothstep(.75,1.05,low);
  vec3 c=mix(flatc,fb,body);
  o=vec4(enc(c),1.)*ph.a;
}`;

export interface FabricView {
  width: number; height: number;          // px холста
  stitch: [number, number];               // px петли
  origin: [number, number];               // куда попадает (0,0) полотна
  chart?: Chart | null; cx?: number; cy?: number;
  base: string; trim?: string; fuzz?: number;
  edge?: number | null;                   // высота связанного полотна в рядах
  light?: [number, number, number];
}
export interface SweaterView extends Omit<FabricView, 'edge'> { photo: TexImageSource; mask: TexImageSource; fit: [number, number, number, number] }

const f3 = (h: string) => hexToRgb(h).map(v => v / 255) as [number, number, number];

export class Knit {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private tex: Record<string, WebGLTexture> = {};
  private bound: Record<string, unknown> = {};

  constructor(canvas = document.createElement('canvas')) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) ?? 'shader'); return x; };
    const pr = gl.createProgram()!; gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.bindAttribLocation(pr, 0, 'p'); const l = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uRes', 'uStitch', 'uOrigin', 'uChart', 'uRect', 'uBase', 'uTrim', 'uLight', 'uEdge', 'uHasEdge', 'uFuzz', 'uMode', 'uPhoto', 'uMask', 'uFit', 'uAlpha']) this.u[n] = gl.getUniformLocation(pr, n);
    gl.uniform1i(this.u.uChart, 0); gl.uniform1i(this.u.uPhoto, 1); gl.uniform1i(this.u.uMask, 2);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (const [i, n] of ['chart', 'photo', 'mask'].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i); this.tex[n] = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.tex[n]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      const f = n === 'chart' ? gl.NEAREST : gl.LINEAR;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
  }

  private chart(c: Chart | null | undefined) {
    if (!c || this.bound.chart === c) return; this.bound.chart = c;
    const gl = this.gl, d = new Uint8Array(c.w * c.h * 4), pal = c.palette.map(hexToRgb);
    c.cells.forEach((v, i) => { if (v) { const p = pal[v - 1]; d.set([p[0], p[1], p[2], 255], i * 4); } });
    gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, c.w, c.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
  }
  private image(n: 'photo' | 'mask', s: TexImageSource) {
    if (this.bound[n] === s) return; this.bound[n] = s; const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + (n === 'photo' ? 1 : 2)); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s);
  }
  private common(v: FabricView, mode: number) {
    const gl = this.gl, u = this.u;
    if (this.canvas.width !== v.width || this.canvas.height !== v.height) { this.canvas.width = v.width; this.canvas.height = v.height; }
    gl.viewport(0, 0, v.width, v.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    this.chart(v.chart); const c = v.chart;
    gl.uniform2f(u.uRes, v.width, v.height); gl.uniform2f(u.uStitch, ...v.stitch); gl.uniform2f(u.uOrigin, ...v.origin);
    if (c) gl.uniform4f(u.uRect, Math.round((v.cx ?? 0) - c.w / 2), Math.round((v.cy ?? 0) + c.h / 2), c.w, c.h); else gl.uniform4f(u.uRect, 0, 0, 0, 0);
    gl.uniform3f(u.uBase, ...f3(v.base)); gl.uniform3f(u.uTrim, ...f3(v.trim ?? v.base));
    gl.uniform3f(u.uLight, ...(v.light ?? [-0.45, 0.62, 0.72]));
    gl.uniform1f(u.uFuzz, v.fuzz ?? 0); gl.uniform1i(u.uMode, mode); gl.uniform1f(u.uAlpha, 1);
    const e = (v as FabricView).edge; gl.uniform1f(u.uHasEdge, e == null ? 0 : 1); gl.uniform1f(u.uEdge, e ?? 0);
  }
  fabric(v: FabricView) { this.common(v, 0); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }
  sweater(v: SweaterView) {
    this.image('photo', v.photo); this.image('mask', v.mask); this.common(v, 1);
    this.gl.uniform4f(this.u.uFit, ...v.fit); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
}

/** Общий рендерер для статичных образцов: WebGL-контекстов на странице должно быть немного. */
let shared: Knit | null = null;
export function paint(target: HTMLCanvasElement, draw: (k: Knit) => void) {
  shared ??= new Knit(); draw(shared);
  target.width = shared.canvas.width; target.height = shared.canvas.height;
  target.getContext('2d')!.drawImage(shared.canvas, 0, 0);
}
