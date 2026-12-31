// 魚を粒で描く。WebGL2 だけを使い、カメラの映像の上に重ねる
const DOTS = 72, SPECIES = 3;                                                      // 1匹の粒の型の数。体の魚は、その先頭の SEAT 個だけで描く
const SEAT = 30;
// 魚の形。ホームの魚(src/whale/sim.js)と同じ輪郭。h: 体の高さの半分、thick: 厚み、tail: 尾の [開き, 長さ, 切れ込み]
const lens = (H, a, b, stem) => x => { const t = (.5 - x) / .82; return t < a ? H * Math.pow(1 - Math.pow(1 - t / a, 2), .6) : H * (1 - (1 - stem) * Math.pow((t - a) / (1 - a), b)); };
const KIND = [{ h: lens(.090, .34, 1.3, .20), thick: .56, tail: [.125, .17, .5] }, { h: lens(.185, .36, 1.5, .16), thick: .32, tail: [.165, .16, .45] }, { h: lens(.128, .42, 1.7, .10), thick: .66, tail: [.205, .13, .75] }];
function points(sp) {
  let s = 11 + sp * 101; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, F = KIND[sp], h = F.h, [ta, tl, cut] = F.tail, x0 = -.32, out = [];
  const put = (x, y, z, ty, k) => out.push([x, y, z, ty * 4 + 1 + Math.max(-1, Math.min(1, k))]), body = (x, u, sd) => put(x, u * h(x), Math.sqrt(Math.max(0, 1 - u * u)) * h(x) * F.thick * sd, 0, u), tail = (a, b) => put(x0 + .03 - tl * b * (1 - cut + cut * Math.abs(a) * 1.35), a * ta * b, 0, 2, a);
  while (out.length < 1400) { const v = r(); if (v < .20) tail(r() * 2 - 1, Math.sqrt(r())); else if (v < .29) { const a = r(), x = .16 - (sp === 1 ? .36 : .13) * a; put(x, h(x) + (sp === 1 ? .07 : .09 * (1 - a) ** 2) * r(), 0, 2, .9); } else if (v < .33) { const a = r(), x = -.10 - .14 * a; put(x, -h(x) - .05 * (1 - a) * r(), 0, 2, -.5); }
    else { let x, k = 0; do { x = .5 - .82 * r(); } while (r() * h(.2) > h(x) && ++k < 50); body(x, Math.sin((r() - .5) * 3.1416), r() < .5 ? 1 : -1); } }
  // なるべく離れた点から順に選ぶので、先頭の何個だけでも魚に見える
  const d = new Float32Array(out.length).fill(9), pick = [out[0]]; let last = out[0]; for (const sd of [1, -1]) pick.push([.372, h(.372) * .22, sd * h(.372) * F.thick, 4]); while (pick.length < DOTS) { let b = 0; out.forEach((p, i) => { const q = (p[0] - last[0]) ** 2 + (p[1] - last[1]) ** 2 + ((p[2] - last[2]) * 1.5) ** 2; if (q < d[i]) d[i] = q; if (d[i] > d[b]) b = i; }); last = out[b]; pick.push(last); }
  return pick.flat();
}
export const FISH_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 A;layout(location=1) in vec4 B;layout(location=2) in vec4 C;layout(location=3) in vec4 K;
uniform sampler2D model;uniform mat4 VP;uniform float px,dots,seated,sink,deep;uniform vec3 eye;out vec4 col;
const vec3 INK=vec3(.090,.071,.169),MID=vec3(.353,.271,.722),SOFT=vec3(.486,.408,.855),PALE=vec3(.953,.937,1.),MINT=vec3(.553,.984,.878),SEA=vec3(.17,.125,.41);
vec4 h4(float n){vec4 p=fract(n*vec4(.1031,.1030,.0973,.1099));p+=dot(p,p.wzxy+33.33);return fract((p.xxyz+p.yzzw)*p.zywx);}
void main(){
  if(A.w<=0.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;col=vec4(0.);return;}
  vec4 m=texelFetch(model,ivec2(gl_VertexID,int(K.y)),0),r=h4(float(gl_InstanceID)*1.37+float(gl_VertexID)*.71+.3);float ty=floor(m.w*.25),k=m.w-ty*4.-1.,tl=.5-m.x;bool e=ty>.5&&ty<1.5;
  vec3 W=cross(B.xyz,C.xyz),p=m.xyz;p.z+=.085*tl*tl*sin(p.x*6.+B.w);vec3 w=A.xyz+(B.xyz*p.x+C.xyz*p.y+W*p.z)*A.w;
  float d=distance(w,eye),tone=K.x;vec3 c;
  if(seated>.5){vec3 back=mix(INK,MID,.40+.45*r.x*r.x),low=mix(SOFT,PALE,.35+.65*r.y);c=mix(back,low,smoothstep(.18,.72,tone+.18*(r.z-.5)));c*=.90+.16*k;}
  else{vec3 back=mix(INK,MID,.25+.75*tone),low=mix(PALE,SOFT,.55*r.y);c=mix(low,back,smoothstep(-.30,.20,k+.2*(r.z-.5)));if(ty>1.5)c=mix(back,SOFT,.35*r.x);if(e)c=PALE;}
  if(K.z>.5)c=mix(c,mix(MINT,vec3(1.),smoothstep(.0,-.5,k)),.85);
  if(seated>.5)c=mix(c,c*1.15+SOFT*.22,deep*(1.-tone)*.8);c=mix(INK,c,smoothstep(0.,1.,C.w));                                              // 名刺のインクの色から、だんだん色づく
  float far=smoothstep(5.5,12.,d)*deep;c=mix(c,SEA,far*.72);
  gl_Position=VP*vec4(w,1.);col=vec4(c,1.);
  gl_PointSize=clamp(px*A.w*sqrt((seated>.5?.30:.17)/dots)*(.80+.40*r.w)*(e?1.35:1.)/max(d,.1)*smoothstep(.25,.7,d),1.,60.);}`;
export const DOT_FS = `#version 300 es
precision mediump float;in vec4 col;out vec4 o;void main(){vec2 q=gl_PointCoord-.5;if(dot(q,q)>.26)discard;o=col;}`;
// 名刺に落ちる影
export const SHADE_VS = `#version 300 es
precision highp float;layout(location=0) in vec4 A;layout(location=3) in vec4 K;uniform mat4 VP;uniform float px,show;uniform vec3 eye,co,cx,cy,cn;out float a;
void main(){vec3 d=A.xyz-co;float h=dot(d,cn);vec3 q=co+(d-cn*h)+(cx*.10-cy*.16)*h;vec2 u=vec2(dot(q-co,cx),dot(q-co,cy));a=A.w<=0.||h<.02||abs(u.x)>.5||abs(u.y)>.283?0.:show*.036*exp(-h*2.6);
  gl_Position=a>0.?VP*vec4(q+cn*.002,1.):vec4(2.,2.,2.,1.);gl_PointSize=clamp(px*(.035+.10*h)/max(distance(q,eye),.1),1.,90.);}`;
export const SHADE_FS = `#version 300 es
precision mediump float;in float a;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;float k=max(0.,1.-dot(q,q));o=vec4(vec3(.09,.05,.22),1.)*a*k*k;}`;
// 水の中を漂う粒
export const DUST_VS = `#version 300 es
precision highp float;uniform mat4 VP;uniform float px,time,show;uniform vec3 eye,past;out float a;float h(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){float i=float(gl_VertexID);vec3 r=vec3(h(i+.1),h(i+91.7),h(i+37.3)),p=(fract(r+vec3(.012,.008*sin(i),.006)*time+past/vec3(9.,7.,9.))-.5)*vec3(9.,7.,9.);float d=distance(p,eye);a=show*smoothstep(.7,1.6,d)*smoothstep(4.6,3.,d)*(.25+.5*h(i+5.));gl_Position=VP*vec4(p,1.);gl_PointSize=clamp(px*.010*(.6+h(i+9.))/d,1.,14.);}`;
export const DUST_FS = `#version 300 es
precision mediump float;in float a;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;float k=max(0.,1.-dot(q,q));o=vec4(.86,.82,1.,1.)*a*k;}`;
export const MODEL = () => ({ w: DOTS, h: SPECIES, seat: SEAT, data: new Float32Array([0, 1, 2].flatMap(points)) });

export function painter(canvas, S) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' }); if (!gl) return null;
  const sh = (ty, src) => { const o = gl.createShader(ty); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const prog = (v, f) => { const p = gl.createProgram(), u = {}; gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
  const fish = prog(FISH_VS, DOT_FS), shade = prog(SHADE_VS, SHADE_FS), dust = prog(DUST_VS, DUST_FS), M = MODEL();
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, M.w, M.h); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, M.w, M.h, gl.RGBA, gl.FLOAT, M.data); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const live = [S.A, S.B, S.C].map(d => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d.byteLength, gl.DYNAMIC_DRAW); return b; }), fix = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fix); gl.bufferData(gl.ARRAY_BUFFER, S.K, gl.STATIC_DRAW);
  const vao = (from, div) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); [...live, fix].forEach((b, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 0, from * 16); gl.vertexAttribDivisor(i, div); }); gl.bindVertexArray(null); return a; };
  const body = vao(0, 1), rest = vao(S.ns, 1), all = vao(0, 0), none = gl.createVertexArray();
  // cam: { VP, eye, px }。card: 影を落とす名刺(なければ null)。deep: 海に沈んだ度合い(0..1)
  const draw = (cam, card, shadow, deep) => {
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); live.forEach((b, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, [S.A, S.B, S.C][i]); });
    const use = q => { gl.useProgram(q.p); gl.uniformMatrix4fv(q.u.VP, false, cam.VP); gl.uniform3fv(q.u.eye, cam.eye); gl.uniform1f(q.u.px, cam.px); return q.u; };
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
    if (card && shadow > .01) { const u = use(shade); gl.uniform1f(u.show, shadow); gl.uniform3fv(u.co, card.o); gl.uniform3fv(u.cx, card.x); gl.uniform3fv(u.cy, card.y); gl.uniform3fv(u.cn, card.n); gl.bindVertexArray(all); gl.drawArrays(gl.POINTS, 0, S.N); }
    if (deep > .01) { const u = use(dust); gl.uniform1f(u.time, S.t); gl.uniform1f(u.show, deep); gl.uniform3fv(u.past, S.past); gl.bindVertexArray(none); gl.drawArrays(gl.POINTS, 0, 420); }
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); const u = use(fish); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u.model, 0); gl.uniform1f(u.deep, deep);
    gl.uniform1f(u.seated, 1); gl.uniform1f(u.dots, SEAT); gl.bindVertexArray(body); gl.drawArraysInstanced(gl.POINTS, 0, SEAT, S.ns);
    gl.uniform1f(u.seated, 0); gl.uniform1f(u.dots, DOTS); gl.bindVertexArray(rest); gl.drawArraysInstanced(gl.POINTS, 0, DOTS, S.nf); gl.bindVertexArray(null);
  };
  return { draw, gl, end: () => gl.getExtension('WEBGL_lose_context')?.loseContext() };
}
// 目の姿勢 R(カメラの右、上、後ろの3本の軸)と縦の画角から、描くための行列を作る
export function camera(R, fov, w, h) {
  const f = 1 / Math.tan(fov / 2), as = w / h, n = .05, z = 60, a = (z + n) / (n - z), b = 2 * z * n / (n - z), [x, y, k] = R, V = [x[0], y[0], k[0], x[1], y[1], k[1], x[2], y[2], k[2]], VP = new Float32Array(16);
  for (let c = 0; c < 3; c++) { VP[c * 4] = f / as * V[c * 3]; VP[c * 4 + 1] = f * V[c * 3 + 1]; VP[c * 4 + 2] = a * V[c * 3 + 2]; VP[c * 4 + 3] = -V[c * 3 + 2]; } VP[14] = b; return { VP, eye: [0, 0, 0], px: h / 2 * f };
}
