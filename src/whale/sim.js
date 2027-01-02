// 魚の群れが泳いだ結果としてクジラになる。計算は全部GPU(WebGL2のtransform feedback)。
// 座標はクジラと一緒に進む箱の中。頭が+x、上が+y。
import { DRAWN, HX, drawnPoints } from './fish.js';
const K = 12, BEAT = 1.5;                                                       // 尾を1回打つのに約4.2秒
export const T = [0, .03, .08, .16, .26, .38, .50, .62, .74, .86, .95, 1];
export const TOP = [.012, .034, .056, .088, .124, .150, .156, .138, .102, .062, .042, .034];   // 平たい上あごから、なだらかな背へ
export const BOT = [.028, .084, .136, .194, .238, .240, .204, .148, .092, .052, .038, .030];   // 下へふくらむ下あごと、のど
export const WID = [.036, .092, .132, .172, .208, .214, .190, .144, .088, .042, .022, .016];
const arr = a => a.map(v => (+v).toFixed(5)).join(',');
export const G = { nx: 72, ny: 48, nz: 56, cols: 8, rows: 7, box: [2.25, 1.5, 1.75] };   // 粗いマス目。箱の半分の大きさ
export const PARTS = [.735, .125, .07, .07];                                              // 胴、尾びれ、左右の胸びれに欲しい割合

export const BODY = `
const float T[${K}]=float[](${arr(T)});const float A0[${K}]=float[](${arr(TOP)});
const float A1[${K}]=float[](${arr(BOT)});const float A2[${K}]=float[](${arr(WID)});
vec3 prof(float t){int i=0;for(int k=1;k<${K - 1};k++) if(t>T[k]) i=k;float f=(t-T[i])/(T[i+1]-T[i]);
  return mix(vec3(A0[i],A1[i],A2[i]),vec3(A0[i+1],A1[i+1],A2[i+1]),f);}
// 泳ぐ体の曲げ。xは変えないので、逆にも戻せる
// クジラの尾びれは水平。うねりは頭から尾へ伝わり、尾ほど大きく、体の上下にだけ打つ。尾びれは付け根で折れて、少し遅れて面が返る
// ときどき体ごとゆっくりひねって戻る。頭から始まり、尾が遅れてついてくる
const float BEAT=${BEAT.toFixed(3)};
uniform vec2 twist; // ひねりの始まりの時刻と、大きさ
float roll(float x,float tm){float v=tm-twist.x-.9*(1.-x);return v<0.||v>10.4?0.:twist.y*smoothstep(0.,4.2,v)*(1.-smoothstep(5.4,10.4,v));}
vec4 pose(float x,float tm){float w=1.-smoothstep(-1.15,.55,x);float r=-.05+.05*sin(tm*.37)+roll(x,tm);float k=x*2.3+tm*BEAT,d=max(0.,-.74-x);
  float a=(.035+.150*w*w)*sin(k)+.030*sin(tm*BEAT+2.6)*(1.-w)-.55*d*d/(d+.10)*cos(k);float turn=.13*sin(tm*.17+.6);
  return vec4(r,.070*x*x+a*cos(r),turn*x*x*(x<0.?1.:.45)+a*sin(r)+.03*sin(x*1.5+tm*.5),w);}
vec3 bend(vec3 q,float tm){vec4 b=pose(q.x,tm);float c=cos(b.x),s=sin(b.x);return vec3(q.x,q.y*c-q.z*s+b.y,q.y*s+q.z*c+b.z);}
vec3 unbend(vec3 p,float tm){vec4 b=pose(p.x,tm);float c=cos(b.x),s=sin(b.x);p.y-=b.y;p.z-=b.z;return vec3(p.x,p.y*c+p.z*s,-p.y*s+p.z*c);}
float plate(vec3 d){return length(max(d,0.))+min(max(d.x,max(d.y,d.z)),0.);}
float sdBody(vec3 q){float t=clamp((1.-q.x)*.5,0.,1.);vec3 r=prof(t);float ry=q.y>0.?r.x+.054*smoothstep(.575,.665,t)*smoothstep(.725,.665,t)*exp(-pow(q.z/.055,2.))+.007*exp(-pow((t-.17)/.035,2.)):r.y;
  float l=length(q.yz),k=length(vec2(q.y/ry,q.z/r.z));float d=l>1e-4?l*(1.-1./max(k,1e-3)):-min(ry,r.z);d=max(d,-min(ry,r.z));
  float e=max(abs(q.x)-1.,0.);return e>0.?length(vec2(max(d,0.),e)):d;}
float sdFluke(vec3 q,float tm){float m=min(abs(q.z)/.45,1.);float ch=(.250*(1.-pow(m,1.9))+.018)*mix(.50,1.,smoothstep(0.,.28,m));
  float xc=-.865-.285*pow(m,1.35)-ch*.5;return plate(vec3(abs(q.x-xc)-ch*.5,abs(q.y-.035-.06*m-.10*m*m*sin(tm*BEAT-3.3))-.011,abs(q.z)-.45))*.9;}
// 胸びれは、付け根から大きくかき、先が少し遅れてしなる
float sdFin(vec3 q,float sd,float tm){float ph=tm*BEAT*.5+sd*.25;float th=.74+.52*sin(ph);vec2 D=.64*vec2(-sin(th),cos(th)*sd),e=q.yz-vec2(-.135,.165*sd);
  float L=.64,v=dot(e,D)/(L*L),c=clamp(v,0.,1.);float ch=(.150*(1.-.56*c)+.012*sin(c*34.)*smoothstep(.15,.4,c))*(1.-.8*smoothstep(.82,1.,c));
  float n=(e.x*D.y-e.y*D.x)/L*sd+.10*c*c*cos(ph);return plate(vec3(abs(q.x-.40+(.34+.16*cos(ph))*c)-ch*.5,abs(n)-.014,(abs(v-.5)-.5)*L))*.9;}
// ひれの中の持ち場。a: 前後と付け根からの距離(0..1)。形をきれいに作る間だけ、ここへゆるく引く
vec3 spot(int k,vec2 a,float tm){if(k==1){float s=a.y*2.-1.,m=pow(abs(s),1.12);float ch=(.250*(1.-pow(m,1.9))+.018)*mix(.50,1.,smoothstep(0.,.28,m));
    return vec3(-.865-.285*pow(m,1.35)-ch*(.04+.92*a.x),.035+.06*m+.10*m*m*sin(tm*BEAT-3.3),sign(s)*m*.45);}
  float sd=k==2?1.:-1.,ph=tm*BEAT*.5+sd*.25,th=.74+.52*sin(ph),c=pow(a.y,1.18)*.985;vec2 D=.64*vec2(-sin(th),cos(th)*sd),e=vec2(-.135,.165*sd)+D*c-vec2(D.y,-D.x)/.64*sd*.10*c*c*cos(ph);
  float ch=(.150*(1.-.56*c)+.012*sin(c*34.)*smoothstep(.15,.4,c))*(1.-.8*smoothstep(.82,1.,c));return vec3(.40-(.34+.16*cos(ph))*c+(a.x-.5)*ch*.94,e);}
float sdPart(vec3 q,int k,float tm){return k==0?sdBody(q):k==1?sdFluke(q,tm):sdFin(q,k==2?1.:-1.,tm);}
float sdf(vec3 p,int k,float tm){return sdPart(unbend(p,tm),k,tm);}
vec3 nrmAt(vec3 p,int k,float tm){const vec2 e=vec2(1.,-1.)*.004;vec3 n=e.xyy*sdf(p+e.xyy,k,tm)+e.yyx*sdf(p+e.yyx,k,tm)+e.yxy*sdf(p+e.yxy,k,tm)+e.xxx*sdf(p+e.xxx,k,tm);
  float l=length(n);return l>1e-9?n/l:vec3(0.,1.,0.);}`;
const GRID = `
const ivec3 GN=ivec3(${G.nx},${G.ny},${G.nz});const ivec2 GC=ivec2(${G.cols},${G.rows});const vec3 BOX=vec3(${G.box.map(v => v.toFixed(3)).join(',')});
vec3 cellOf(vec3 p){return (p/BOX*.5+.5)*vec3(GN);}`;
const NOISE = `
float h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 abc(vec3 p){return vec3(sin(p.z)+cos(p.y),sin(p.x)+cos(p.z),sin(p.y)+cos(p.x));}`; // 湧き出しのない流れ

// 始まりの字。泳ぎ手は字の点の上から始まり、場所ごとに時をずらして泳ぎ出す。go はその時刻で、字の始めから終わりへ進む波に、まだらなむらを重ねる
const NAME = `
uniform sampler2D tg;uniform float intro;uniform vec3 gc,gx,gy,line;
vec4 h4(float n){vec4 p=fract(n*vec4(.1031,.1030,.0973,.1099));p+=dot(p,p.wzxy+33.33);return fract((p.xxyz+p.yzzw)*p.zywx);}
int seat(int k){return (k*40503)&131071;}
vec4 mark(int i){i=clamp(i,0,131071);return texelFetch(tg,ivec2(i&511,i>>9),0);}
float goAt(vec2 q,float r){vec2 a=q*7.3;float n=sin(a.x+1.7*sin(a.y*.8+1.))+sin(a.y*1.3+1.4*sin(a.x*1.1+2.));return 1.+1.7*clamp(dot(q,line.xy)+line.z,0.,1.)+.26*(n+2.)*.5+.34*r;}
`;
// 奥の群れの帯。k 番目の帯の芯の場所。帯はクジラを囲む筒のまわり全部に固定で置く。どの向きから見ても奥に見え、向きが変わっても入れ替わらない
const BANDS = 22, STREAM = `const float BANDS=${BANDS}.,L=9.;
// x は進む向き、返り値は (筒の角度のずれ, 筒の半径のずれ)
vec2 core(float x,vec4 g){return vec2(.20*sin(x*.36+g.x*9.+time*.045)+.045*sin(x*.9+g.y*17.-time*.07),.7*sin(x*.33+g.z*11.+time*.05));}
float R0of(float k){return 4.8+5.4*fract(k*.618+.13);}
float driftOf(float k,vec4 g){return (.16+.22*g.w)*(.7+3./R0of(k));}                       // 近い帯ほど、クジラに追い越されて速く後ろへ下がる
float phiOf(float k){return fract(k*.7548+.21)*6.283185;}
// カメラとクジラの間に来る帯は、クジラより奥へ離れるまで見せない。cz はカメラの後ろ向き、at は見ている所
float behind(vec3 c,vec3 at,vec3 cz){return smoothstep(.6,2.6,-dot(c-at,cz));}
vec3 bandAt(float k,float x,vec3 cz,vec3 at,out float edge,out float drift){vec4 g=h4(k*7.13+5.);drift=driftOf(k,g);
  vec2 m=core(x+time*drift*.55,g);float r=R0of(k)+m.y,ph=phiOf(k)+m.x;vec3 c=vec3(x,at.y+sin(ph)*r,at.z+cos(ph)*r);edge=behind(c,at,cz);return c;}
`;
// カメラ cam の画面に入っている帯。up は、クジラより上にあるか
export const bands = cam => { const T = Math.tan(FOV / 2); return Array.from({ length: BANDS }, (_, k) => { const ph = (k * .7548 + .21) % 1 * 2 * Math.PI, r = 4.8 + 5.4 * ((k * .618 + .13) % 1), p = [cam.at[0], cam.at[1] + Math.sin(ph) * r, cam.at[2] + Math.cos(ph) * r], d = p.map((v, i) => v - cam.eye[i]), z = -dot(d, cam.z); return { k, deep: z - cam.D, x: dot(d, cam.x) / (z * T * cam.as), y: dot(d, cam.y) / (z * T), up: Math.sin(ph) }; }).filter(b => b.deep > 2 && Math.abs(b.x) * Math.min(1, cam.as) < .8 && Math.abs(b.y) < .8); };
// 1匹ずつ別の時計で、0(変わっていない)と1(変わった)を行き来する。share は変わっている魚の割合、len は1区切りの秒数、way は項目ごとの違い
const TURNS = `
float turns(float id,float way,float share,float len){vec4 a=h4(id*1.13+way*37.7+.7);float L=len*(.7+.8*a.x),q=time/L+a.y*9.,n=floor(q),x=smoothstep(.0,.34,q-n);
  float u=h4(id*.731+n*3.19+way*11.3).z,v=h4(id*.731+(n-1.)*3.19+way*11.3).z;vec2 on=smoothstep(vec2(-.06),vec2(.06),vec2(share*1.12-.06)-vec2(v,u));return mix(on.x,on.y,x);}`;
export const SIM_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 P; // xyz, 色
layout(location=1) in vec4 V; // xyz, 所属+離れ具合
layout(location=2) in vec4 S; // 個体差
layout(location=3) in vec4 T0; // 始まりで行く先。xyz: 体の中の場所(ひれは、その中の持ち場)、w: 部位 + 4*群れの番号 + 群れの中の順番(小数部)
uniform float opens;uniform vec4 arc[8],home[8];uniform vec3 goal[8]; // goal: 字の中での、その群れのまん中。 始まりの群れ。arc: 回り込む向きと、泳ぎ始める時刻。home: 列を作る場所と、体に入るまでの秒数
uniform sampler2D grid,cnt;uniform float time,dt,hold,rho0;uniform vec4 want;uniform float cdf[17];uniform vec3 ro,rd;uniform float push,flow,live;uniform vec4 foc; // live: 自由に動き回っている魚の割合。残りは形をきれいに作って泳ぐ。foc: カメラが寄っている所と、そこをほどく強さ
out vec4 oP;out vec4 oV;${BODY}${GRID}${NOISE}${NAME}${TURNS}
${STREAM}uniform vec4 evt,evk,evi;uniform float leave;uniform vec3 mid_,cz; // evt: 離れる所の中心と広さ。evk: 帯の番号、離れる強さ。evi: 入ってくる時の、1つ目の帯の番号、始まりの時刻、前後の場所、2つ目の帯の番号
vec4 slice(vec2 xy,int z){z=clamp(z,0,GN.z-1);vec2 o=vec2(z%GC.x,z/GC.x)*vec2(GN.xy);xy=clamp(xy,vec2(.5),vec2(GN.xy)-.5);return textureLod(grid,(o+xy)/vec2(GN.xy*GC),0.);}
vec4 cell(vec3 c){float z=c.z-.5;int i=int(floor(z));return mix(slice(c.xy,i),slice(c.xy,i+1),z-floor(z));}
vec3 cn(int k){return texelFetch(cnt,ivec2(k,0),0).rgb+texelFetch(cnt,ivec2(k,1),0).rgb+texelFetch(cnt,ivec2(k,2),0).rgb+texelFetch(cnt,ivec2(k,3),0).rgb;}
// 体に入ると0から1へ、離れると1から0へ、2.3秒ほどかけて進む。to が負なら今のまま。P.w の32の位に、64段で持つ
float split(float w,float to,float r){float j=floor(w/32.);if(to<0.)return j;return to>.5?min(j+floor(dt*56.+r),255.):max(j-floor(dt*36.+r),0.);}   // ばらけるのに約4.5秒、集まるのに約7秒
// 始まりの道。A: 字の中の場所、r0: 魚になった時刻、k: 群れの番号
// 1. 字がほどけた魚は、群れごとに、クジラのまわりの別々の場所へ下がりながら、前後に細長い群れになる。 2. 前の魚から順に前へ泳ぎ、体に入る
// 泳ぎ始める時刻。ほかの群れを待たず、自分の群れがほどけたらすぐ、前の魚から順に向かう
float setoff(float r0,int k){return max(arc[k].w,r0+.15)+fract(T0.w)*1.6;}
vec3 way(vec3 A,float r0,int k,float ti,float tm){float lag=fract(T0.w),a=clamp((ti-setoff(r0,k))/home[k].w,0.,1.),s=mix(a,a*a*(3.-2.*a),.8),w=smoothstep(0.,2.3,ti-r0),f=float(k);int pt=int(T0.w)&3;
  vec3 B=bend(pt==0?T0.xyz:spot(pt,T0.xy,tm),tm),X=vec3(1.,0.,0.),e=S.wxy+S.yzw-1.;float x=1.-2.*lag,thin=sqrt(max(.06,1.-x*x)),wy=sin(x*2.3+ti*1.25+f*2.1),wz=cos(x*1.9+ti*1.05+f*1.3);
  // 列。まん中が太く、前後が細い。頭から尾へゆるい波が通る
  vec3 C=home[k].xyz+vec3(x*.56+.05*sin(ti*.6+f*1.9)+e.x*.06,(e.y*.145+.30*dot(A-goal[k],vec3(0.,1.,0.)))*thin+.045*wy,e.z*.19*thin+.05*wz);
  vec3 D=mix(A,C,w)+vec3(0.,.10,.12)*sin(3.1416*w)*sin(f*2.4+vec3(0.,1.,2.));
  float s2=s*s,s3=s2*s;return D*(2.*s3-3.*s2+1.)+(X*.55+arc[k].xyz)*(s3-2.*s2+s)+B*(3.*s2-2.*s3)+(X*1.15-arc[k].xyz*.5)*(s3-s2)+vec3(0.,.04*sin(s*6.+f+x),.05*cos(s*5.+f*2.+x))*4.*s*(1.-s);}
void main(){
  gl_Position=vec4(0.);
  if(opens>0.&&intro<20.){vec2 g=mark(seat(gl_VertexID)).xy;vec3 at0=gc+gx*g.x+gy*g.y;float r0=goAt(g,h4(float(gl_VertexID)+.5).w);int tw=int(T0.w);float pt=float(tw&3);
    if(intro<r0){oP=vec4(at0,P.w);oV=vec4(0.,0.,0.,pt+.02);return;}
    // 字がほどけた後: 群れごとに寄り集まり、1群れずつ、なめらかな道を泳いでクジラの体に入る。着いた魚から、いつもの泳ぎに移る
    int k=tw>>2;float a=(intro-setoff(r0,k))/home[k].w;
    if(a<1.){vec3 p1=way(at0,r0,k,intro,time),p2=way(at0,r0,k,intro+.05,time+.05);oV=vec4((p2-p1)/.05,pt+.02);float tn=mix(fract(P.w),.05+.88*S.y*S.y*S.y,1.-exp(-dt*1.6));oP=vec4(p1,tn+16.+32.*split(P.w,a>.2?1.:-1.,h31(S.xyz*311.+floor(time*60.)*.13)));return;}}
  vec3 p=P.xyz,v=V.xyz;int part=int(floor(V.w));
  // 奥の群れと行き来する魚。5 帯へ向かう、6 見えない所で待つ、7 帯から来る。小数部に、帯の番号と、その段の進み具合を持つ
  if(part>4){float q=fract(V.w)*22.5,k=floor(q),life=q-k,edge,drift;vec3 off=(S.zxy-.5)*vec3(1.2,.8,.8);vec3 fl=abc(p*1.3+vec3(0.,time*.2,S.y))*.10;float go=float(part);
    if(part==5){life+=dt/(8.+2.5*S.x);vec3 to=bandAt(k,p.x-.5,cz,mid_,edge,drift)+off*vec3(0.,1.,1.)-p;float d=length(to),n=smoothstep(1.8,.2,d);vec3 w=mix(to/max(d,.1)*(.75+.95*S.y*S.y+.25*S.z)+fl,vec3(-drift,0.,0.)+to*.7,n);v+=(w-v)*min(1.,dt*1.5);p+=v*dt;if(edge<.05)life+=dt*.6;if(life>=.985){go=6.;life=0.;}}
    // 入ってくる魚は、5つの小さな列に分かれる。列ごとに1.3秒ずつ遅れて、2つの帯の中に現れる。fw: 列の番号、lag: 列の中の順番(0 が先頭)
    else{float fw=floor(S.w*5.),lag=fract(S.w*5.);vec4 hw=h4(fw*5.3+floor(S.w*5.)+2.7);
    if(part==6){life=0.;float since=time-evi.y-fw*1.3;if(evi.y>0.&&since>0.&&since<1.2&&h31(vec3(S.x*91.,S.y*57.,floor(time*20.)))<dt*6.){go=7.;k=fw==1.||fw==3.?evi.w:evi.x;float l=1.-2.*lag+(S.x+S.y+S.z-1.5)*.55;
      p=bandAt(k,evi.z+(hw.x-.5)*1.8+l*1.15,cz,mid_,edge,drift)+(S.zxy-.5)*vec3(.5,.75,.75)*sqrt(clamp(1.-l*l,.10,1.))+vec3(0.,hw.yz-.5)*.7;v=vec3(-drift,0.,0.);}}
    // 帯と一緒に流れながら現れ、先頭から順に帯を離れる。クジラのまわりを回り込みながら近づき、近くでは体に沿う速さまでゆるめる
    else{life=min(life+dt*.06,.98);bandAt(k,p.x,cz,mid_,edge,drift);vec3 to=p-vec3(clamp(p.x,-.70,.60),0.,0.);float d=length(to);vec3 e=to/max(d,.1),tg=cross(vec3(1.,0.,0.),e);tg/=max(length(tg),.2);if(hw.w>.5)tg=-tg;
      float a=smoothstep(0.,.14,life-.05-.12*lag),in_=mix(.34,1.02+.18*S.y,smoothstep(.30,1.9,d)),round_=mix(.10,.50,smoothstep(5.4,1.4,d))*mix(.75,1.,smoothstep(.4,1.,d))*(.78+.44*S.z)+.16*sin(time*.9+lag*4.5+fw*2.);
      in_+=round_*round_/(1.2*max(d,.4));                                // 回り続けて外に残らないよう、曲がる分だけ内へ寄せる
      vec3 w=-e*in_+tg*round_+vec3(clamp((clamp((hw.y-.55)*1.1+(S.y+S.x-1.)*.7,-.85,.60)-p.x)*.42,-.42,.42)+.20*smoothstep(2.2,.5,d),0.,0.)+fl*1.3;
      w=mix(vec3(-drift,0.,0.)+fl*.3,w,a);vec3 pd=p-ro;float ex=length(pd);w+=pd/max(ex,1e-3)*1.2*exp(-ex*ex/.35);v+=(w-v)*min(1.,dt*1.2);p+=v*dt;
      if(d<1.9&&sdf(p,0,time)<.34){oP=vec4(p,P.w);oV=vec4(v,.40);return;}}}
    oP=vec4(p,mod(P.w,32.)+32.*split(P.w,0.,h31(S.xyz*311.+floor(time*60.)*.13)));oV=vec4(v,go+(k+clamp(life,.02,.985))/22.5);return;}
  bool core=part==4;if(core)part=0;float away=fract(V.w); // 4は胴の中心を後ろへ戻る魚
  float dice=h31(S.xyz*517.+floor(time*12.)*.37);
  // 1. 体を感じる
  float sd=sdf(p,part,time);vec3 n=nrmAt(p,part,time);vec3 q=unbend(p,time);
  // 2. まわりの群れを感じる(マス目に書いた平均の速さと混み具合)
  vec3 c=cellOf(p);vec4 m=cell(c);vec3 mv=m.a>.01?m.rgb/m.a:v;
  vec3 gr=vec3(cell(c+vec3(1,0,0)).a-cell(c-vec3(1,0,0)).a,cell(c+vec3(0,1,0)).a-cell(c-vec3(0,1,0)).a,cell(c+vec3(0,0,1)).a-cell(c-vec3(0,0,1)).a)/rho0;
  gr*=min(1.,2.5/max(length(gr),1e-4));float crowd=m.a/rho0;
  float acc=0.,mine=0.,out_=0.,outer=0.,skin=0.;float bx=clamp((1.-q.x)*8.,0.,15.999);int bi=int(bx);float all0=0.;
  for(int k=0;k<16;k++){vec3 A=cn(k);float a=A.r-A.b;out_+=A.g;outer+=A.r-A.b;all0+=A.r;if(k==bi)skin=A.r-A.b;if(k<bi)mine+=a;else if(k==bi)mine+=a*fract(bx);acc+=a;}
  vec3 B1=cn(17),B2=cn(18),B3=cn(19);vec4 have=vec4(all0,B1.r,B2.r,B3.r);float all_=max(dot(have,vec4(1.)),1.);
  float gone=(out_+B1.g+B2.g+B3.g)/all_;                                 // いま離れている割合。増えすぎたら新しく離れない
  vec4 lack=(want-have/all_)/want;
  // 3. 輪郭を保つ度合い。全体の値に、場所ごとにずれた揺らぎを重ねる
  float loc=smoothstep(.16,.84,vn(vec3(q.x*2.3+time*.11,q.y*2.4-time*.06,q.z*2.2+time*.04)+7.));
  float thr=1.17*pow(1.-hold,1.3)-.055;float g=smoothstep(0.,.09,loc-thr);
  g=max(g,smoothstep(.02+.16*leave,.05+.28*leave,gone)*smoothstep(.60,.80,hold));           // もう十分離れているなら、ほかの所は締める
  float loose=smoothstep(.055,.0,loc)*step(sd,.05)*smoothstep(.62,.80,hold)*(.25+1.6*leave)*smoothstep(.05+.30*leave,.02+.17*leave,gone)*step(hold,.985);                       // ゆるんだ所の群れが、まとまって離れる
  away=max(away-dt*(.12+.06*S.z),0.);if(away<.04&&dice<dt*14.*loose)away=.995;
  // 散らばっている間に、戻り始める順番を決めておく。近くの魚どうしは近い順番になり、小さな群れごとに帰ってくる
  if(hold<.36&&sd>.03)away=max(away,min(.34+.72*mix(smoothstep(.2,.8,vn(p*2.1+vec3(3.,time*.05,1.))),S.x,.35),.98));
  g=max(g,smoothstep(.45,.75,hold)*smoothstep(.04,.09,sd));           // 外にいる群れは、離れ具合が薄れたら場所によらず戻る
  float h=g*(1.-smoothstep(.20,.75,away));h=h*h*(3.-2.*h);
  // 4. 足りない部位へ移る(席は決めない)
  float shift=part==0?mine/max(acc,1.)-mix(cdf[bi],cdf[bi+1],fract(bx)):0.;   // 胴の前後のかたより。多い側から少ない側へ流す
  if(part==0){int k=1+int(S.w*2.999);float s2=sdf(p,k,time);if(lack[k]>.02&&dice<dt*(s2<.05?6.:away>.3||sd>.12?1.2:.05)*min(1.,lack[k]*6.)){part=k;core=false;}}
  else if(lack[part]<-.05&&dice<dt*1.5*min(1.,-lack[part]*4.))part=0;
  // 中と外の入れ替わり。外側が混んだ所(頭のほう)で中へもぐり、外側が足りない所(尾のほう)で外へ出る
  // flow は2つの泳ぎ方の混ざり具合。魚ごとに切り替わる時がずれる
  float mx=smoothstep(0.,.25,flow*1.25-fract(S.z*31.7+S.x*3.1));
  if(core&&mx<.5&&fract(dice*91.7+S.x)<dt*(flow<.01?2.5:1.1))core=false;
  else if(part==0&&h>.4&&sd<.05){float ex=skin/max((1.-.36*flow)*all0*(cdf[bi+1]-cdf[bi]),1.)-1.;float d2=fract(dice*57.31+S.z);
    if(!core&&mx>.5&&d2<dt*(6.*clamp(ex*2.5,0.,1.)+3.*smoothstep(.90,.97,q.x)))core=true;
    else if(core&&d2<dt*(6.*clamp(-ex*2.5,0.,1.)+4.*smoothstep(-.58,-.84,q.x)))core=false;}
  if(h<.2)core=false;
  // 5. 体に沿う泳ぎ
  float a1=time*.05;vec3 ax=vec3(0.,sin(a1)*.55,cos(a1));vec3 w3=abc(p*3.1+vec3(0.,time*.13,time*.09)+2.)*.42+abc(p.zxy*6.3-time*.11)*.22;
  vec3 swirl=cross(n,ax*.85+w3)*(.20+.10*S.y)*(part==0?1.:.45);
  float deep=part==0?-(.006+.075*S.x*S.x*S.x):-.004-.008*S.x;
  if(core||mx>.001){float od=deep;vec3 os=swirl;vec3 T=normalize(bend(q+vec3(.02,0.,0.),time)-bend(q-vec3(.02,0.,0.),time));vec3 f2=T-n*dot(T,n);f2/=max(length(f2),.35);
    vec3 pr=prof(clamp((1.-q.x)*.5,0.,1.));float mr=min((pr.x+pr.y)*.5,pr.z);
    if(core){deep=-mr*(.62+.36*S.x);swirl=-T*(.52+.14*S.y)*smoothstep(-1.02,-.70,q.x)+w3*.05;}                 // 中心を通って尾へ
    else if(part==0){deep=-(.005+.045*S.x*S.x*S.x);swirl=f2*(.36+.16*S.y)+cross(n,vec3(0.,w3.yz))*.05;} // 外側を頭へ
    else swirl=f2*(.10+.08*S.y)*(fract(S.z*7.)>.5?1.:-1.)+cross(n,vec3(0.,w3.yz))*.05; // ひれは行き違う
    if(!core){deep=mix(od,deep,mx);swirl=mix(os,swirl,mx);}}
  float lv=turns(float(gl_VertexID),1.,live,9.);
  swirl*=mix(part==0?.16:.05,1.,lv);if(!core)deep=mix(deep*.42,deep+.075*S.z*S.z,lv);          // 動き出すと、体の外へも少し広がって1匹ずつ見える
  float er=sd-deep;
  vec3 body=(bend(q,time+.03)-p)/.03;if(part>0)body-=n*(sdPart(q,part,time+.03)-sdPart(q,part,time))/.03; // 体とひれの動きに乗る
  // 遠くから戻る魚は、まっすぐ吸い寄せられず、体に沿って回り込みながら泳いで合流する
  float far=core?0.:smoothstep(.03,.20,sd);vec3 way=vec3(1.,0.,0.)+cross(n,ax)*(S.z>.5?1.1:-1.1)+w3*.5;way-=n*dot(way,n);vec3 arc=way/max(length(way),.3)*(.24+.10*S.y);
  vec3 gt=gr-n*dot(gr,n);float gather=smoothstep(.18,.5,gone),slowly=max(far,gather);vec3 along=swirl*(1.-far)+vec3(core?0.:clamp(-shift*3.2,-.42,.42)*(1.-.5*mx)*(1.-.5*slowly),0.,0.)+arc*far;
  along*=min(1.,mix(1.2,.42+.30*smoothstep(15.,11.,intro),slowly)/max(length(along),1e-3));                 // 集まる間は、普段の泳ぎの速さを超えない
  vec3 held=body+along-n*clamp(er*7.,-.35,mix(.42,.25+.27*smoothstep(15.,11.,intro),far))*(1.-.35*smoothstep(.05,.02,er)*smoothstep(.0,.02,er))-gt*(part==0?.24:.30);
  if(part==0)held.x+=.45*smoothstep(-.90,-1.,q.x);
  if(part>0){vec3 to=bend(spot(part,vec2(fract(S.x*7.31+S.w*3.7),fract(S.y*5.17+S.z*2.9)),time),time)-p;held=mix(held,body+to*min(4.5,.9/max(length(to),1e-3)),(1.-lv)*(1.-far)*.85);}
  // 6. 離れた群れの泳ぎ
  // ほどけきると、今のサイトのような丸い群れになって回る
  vec3 fl=abc(p*1.9+vec3(time*.10,-time*.07,time*.05))*.15+abc(p.yzx*4.1+time*.16)*.06;
  vec3 o=(p-vec3(-.05,-.02,0.))*vec3(.72,1.45,1.05);float R=length(o);vec3 e=o/max(R,1e-3);
  vec3 tilt=normalize(vec3(.30*sin(time*.11),1.,.45));float want_r=.40+.46*S.x;
  vec3 orb=cross(tilt,e)*(.26+.12*S.y)-e*clamp((R-want_r)*1.3,-.22,.5);
  float near=(1.-smoothstep(.10,.45,sd));                                // 体のそばを離れたばかりの群れは、体に沿って回る
  vec3 by=cross(n,ax)*.30+vec3(.06,0.,0.)+n*.19*(1.-smoothstep(.06,.28,sd))-n*.22*smoothstep(.28,.45,sd);
  vec3 fr=fl+mix(orb,by,near*smoothstep(.25,.6,hold))-gr*.26;
  vec3 des=mix(fr,held,h);
  des=mix(des,mv,smoothstep(.05,.5,crowd)*mix(.45,(.26-.16*smoothstep(.03,.10,sd))*(1.-.75*max(mx,core?1.:0.)),h));               // そろえる
  vec3 pd=p-ro;float ex_=length(pd);des+=pd/max(ex_,1e-3)*foc.w*1.1*exp(-ex_*ex_/.22);pd-=rd*dot(pd,rd); // レンズの前は空ける
  float pl=length(pd);des+=pd/max(pl,1e-3)*push*exp(-pl*pl/.022);
  float grip=h*(1.-.85*far);vec3 ac=(des-v)*mix(1.5,4.2,grip);float al=length(ac);ac*=min(1.,mix(.75,3.2,grip)/max(al,1e-4)); // 外では急に曲がれない
  v+=ac*dt;p+=v*dt;p=clamp(p,min(P.xyz,-BOX*.98),max(P.xyz,BOX*.98));
  // 7. 色は体のどこを泳いでいるかで、ゆっくり変わる
  float ph=q.y/max(length(q.yz),1e-3),tone;vec3 lq=vec3(n.xy,abs(n.z));float shade=clamp(.5+.5*dot(lq,normalize(vec3(.22,.86,.42))),0.,1.);
  if(part==0){float jaw=-.012-.080*smoothstep(.92,.44,q.x)+.050*smoothstep(.44,.10,q.x)-.03*smoothstep(.0,-.6,q.x);      // 口の線から、腹の白へ続く境目
    tone=smoothstep(.016,-.016,q.y-jaw)*mix(.12,1.,smoothstep(-.80,-.45,q.x));
    if(q.x>.02&&ph<-.35){float an=atan(q.z,-q.y);tone*=mix(1.,.42+.58*smoothstep(-.6,.1,cos(an*13.)),smoothstep(.02,.16,q.x)*smoothstep(.98,.86,q.x));}   // のどのひだ
    float ey=length(vec2(q.x-.475,q.y+.052));tone=ey<.021?(ey<.009?0.:1.):tone;}                                                               // 目
  else if(part==1)tone=.06+.10*S.y+.55*smoothstep(-.1,-.6,n.y);
  else tone=.62+.30*S.y-.35*smoothstep(.2,.8,n.y);
  tone=mix(.05+.9*S.y*S.y*S.y,tone,smoothstep(.22,.03,sd));
  tone=mix(fract(P.w),tone,1.-exp(-dt*mix(intro<14.?1.8:7.,2.2,lv)));shade=mix(.5,shade,smoothstep(.16,.03,sd));
  // 体の中では、どの魚も一番小さい魚になっている。大きい魚のヒレが体から突き出ないように。
  // 合流する時: 半分は、まだ外にいるうちにばらけて、小さい魚の群れになって入る。残りは、体に触れる所でばらける
  // 出てくる時: 小さい魚のまま出て、体から離れた所で集まり、大きい魚になる。集まる所は魚ごとにちがう
  float early=fract(S.x*17.3+S.w*5.1),back=early<.7?mix(.20,.42,early/.7):.11;bool home=away<.6&&h>.45;
  float to=sd<.075&&away<.6||home&&sd<back?1.:sd>mix(.10,.26,fract(S.y*23.7+S.z*3.3))&&!home||sd>.50?0.:-1.;
  oP=vec4(p,clamp(tone,0.,.98)+floor(shade*31.+.5)+32.*split(P.w,to,h31(S.xyz*311.+floor(time*60.)*.13)));oV=vec4(v,float(core&&part==0?4:part)+away);
  // 選ばれた所の魚が、まとまって奥の帯へ向かう。すでに体の外にいる魚は、広めに拾う
  if(evk.y>0.&&gl_VertexID>=27){float d=distance(p,evt.xyz);if(d<(sd>.06?evt.w*2.2:evt.w)&&fract(dice*37.1+S.y)<dt*evk.y)oV=vec4(v,5.+(evk.x+.02)/22.5);}}`.replace(/INTRO/g, '8.');
export const NOFS = `#version 300 es
precision highp float;out vec4 o;void main(){o=vec4(0.);}`;
// マス目へ書く。1匹が前後2枚に、3x3マスのにじみで足される
export const CDF = (() => { const f = (A, t) => { let i = 0; while (i < K - 2 && t > T[i + 1]) i++; const k = (t - T[i]) / (T[i + 1] - T[i]); return A[i] + (A[i + 1] - A[i]) * k; };
  const c = [0]; for (let i = 0; i < 16; i++) { let a = 0; for (let j = 0; j < 8; j++) { const t = (i + (j + .5) / 8) / 16; a += f(TOP, t) + f(BOT, t) + 1.4 * f(WID, t) + .02; } c.push(c[i] + a); } return c.map(v => v / c[16]); })();
export const GRID_VS = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec4 P;layout(location=1) in vec4 V;uniform int side;out vec4 d;out vec2 f;${GRID}
void main(){vec3 c=clamp(cellOf(P.xyz),vec3(1.),vec3(GN)-1.);float z=c.z-.5;int i=int(floor(z))+side;float w=side==0?1.-fract(z):fract(z);
  vec2 o=vec2(i%GC.x,i/GC.x)*vec2(GN.xy);vec2 px=floor(c.xy)+.5;f=c.xy-px;d=vec4(V.xyz,1.)*w;gl_PointSize=3.;gl_Position=V.w>=5.?vec4(2.,2.,2.,1.):vec4((o+px)/vec2(GN.xy*GC)*2.-1.,0.,1.);}`;
export const GRID_FS = `#version 300 es
precision highp float;in vec4 d;in vec2 f;out vec4 o;
void main(){vec2 g=vec2(gl_PointCoord.x,GLFLIP)*3.-1.5-f;vec2 w=max(1.-abs(g)/1.5,0.);o=d*w.x*w.y;}`.replace('GLFLIP', '1.-gl_PointCoord.y');
export const CNT_VS = `#version 300 es
precision highp float;precision highp int;layout(location=0) in vec4 P;layout(location=1) in vec4 V;out vec4 d;
void main(){int k=int(floor(V.w));int b=k==0||k==4?int(clamp((1.-P.x)*8.,0.,15.999)):16+k;d=vec4(1.,fract(V.w)>.25,k==4,1.);gl_PointSize=1.;gl_Position=k>4?vec4(2.,2.,2.,1.):vec4((float(b)+.5)/20.*2.-1.,(float(gl_VertexID%4)+.5)/4.*2.-1.,0.,1.);}`;
export const CNT_FS = `#version 300 es
precision highp float;in vec4 d;out vec4 o;void main(){o=d;}`;

// 海の地の色。light: 光が来る向き(画面上)と、奥の濃さ
const SEA = `uniform vec3 light,low;vec3 sea(vec2 q,vec3 bg,vec3 mid){return mix(bg,low,light.z*smoothstep(.75,-1.25,dot(q,light.xy)));}`;
// 粒で描く魚。型は1つ、くねりは描画側
// 粒は16個で1束。束は「どの泳ぎ手の、どの大きさの魚の、どの部分か」を1つの数で持つ。R: 前の持ち場, 今の持ち場, 組み変わりの始まりと長さ
// 同じ束を、近くの魚だけ DET 個の細かい粒でもう一度描く(fine)。寄るほど、同じ魚が細かく見える。dense: 1束あたりの細かい粒の数(離れた所、その手前、いちばん近い所)。rims: その境の距離(近い方、離れた方)
// 魚の種類。0 いわし、1 たい、2 まぐろ、3 マンタ、4 からは fish.js の絵の順
export const KINDS = 4 + DRAWN.length;
// 登場する生きもの。at: 種類の番号、k: 大きさの組(1 いわし4匹ぶん、2 10匹ぶん、3 25匹ぶん)、n: だいたいの数(粒10万束の時)、top: 設定で選べる上限
// lone は数をそのまま守る生きもの。泳ぎ手の決まった席に座り、組み変わらない。空いている席の魚は、いわしに分かれている。残りの束は、すべていわしになる
export const CAST = [{ name: 'とびうお', at: 8, k: 1, n: 2000, top: 8000 }, { name: 'たい', at: 1, k: 1, n: 2300, top: 8000 }, { name: 'まぐろ', at: 2, k: 2, n: 1000, top: 3000 }, { name: 'たちうお', at: 6, k: 2, n: 20, top: 60, lone: 1 }, { name: 'ウツボ', at: 13, k: 2, n: 20, top: 60, lone: 1 },
  { name: 'イルカ', at: 12, k: 3, n: 105, top: 600 }, { name: 'かじき', at: 5, k: 3, n: 95, top: 600 }, { name: 'ホホジロザメ', at: 4, k: 3, n: 110, top: 600 }, { name: 'シュモクザメ', at: 9, k: 3, n: 85, top: 600 }, { name: 'オナガザメ', at: 11, k: 3, n: 65, top: 600 },
  { name: 'マンタ', at: 3, k: 3, n: 20, top: 60, lone: 1 }, { name: 'まんぼう', at: 7, k: 3, n: 1, top: 10, lone: 1 }, { name: 'ジンベエザメ', at: 10, k: 3, n: 1, top: 10, lone: 1 }];
// lone の席。[種類の番号, その種類の何匹目か]。先頭の4席は、寄った時にカメラの近くへ来る
const ONLY = 6, SEATS = [[7, 0, 3], [10, 0, 3], [3, 0, 3], [3, 1, 3]]; for (const c of CAST) if (c.lone) for (let i = 0; i < c.top; i++) if (!SEATS.some(q => q[0] === c.at && q[1] === i)) SEATS.push([c.at, i, c.k]);
// 決めた数 n[] から、描く側へ渡す値と、大きさの組ごとの割合を作る
const KINS = [1, 2, 3].map(k => CAST.map((c, i) => i).filter(i => CAST[i].k === k && !CAST[i].lone)), LONES = CAST.map((c, i) => i).filter(i => CAST[i].lone);
export const cast = n => { const cum = new Float32Array(CAST.length).fill(2), share = [0, 0, 0, 0]; KINS.forEach((l, k) => { const all = l.reduce((a, i) => a + n[i], 0); let c = 0; for (const i of l) { c += n[i]; cum[i] = all ? c / all : 2; share[k + 1] += n[i] * [4, 10, 25][k] / 1e5; } }); const lone = new Float32Array(LONES.map(i => n[i])); return { cum, lone, share }; };
const kin = k => { const l = KINS[k - 1]; return l.slice(0, -1).map(i => `r<cum[${i}]?${CAST[i].at}:`).join('') + CAST[l[l.length - 1]].at; };
const BIGS = `const float BG[${KINDS}]=float[](1.,1.,1.,1.,${DRAWN.map(f => f.size.toFixed(3)).join(',')});`;
// 1束に足す細かい粒の数。area: 1束が画面で占める広さ(画素)、cap: 上限、lo: ほどけ具合
// 魚の形をしている時は細かい粒の集まりにする。ほどけて散らばる粒は、数を減らして大きくする
// tight.x が 1 の時は、1粒が画面で決まった大きさ(tight.y 小さい魚、tight.z 大きい魚。画素)になるまで粒を足し、すき間が空かないよう少し重ねる。お手本は案内の魚(guide.js)
const GRAIN = `uniform vec3 tight;float grain(float area,float cap,float lo){float q=mix(tight.y,tight.z,smoothstep(20.,80.,sqrt(area))),n=tight.x>.5?clamp(.395*area/(q*q)-16.,0.,cap):clamp(area*.200-10.,0.,cap);return mix(n,clamp(area*.085-10.,0.,cap*.5),smoothstep(.0,.5,lo));}
float cover(float dn,float lo){return 1.+.9*tight.x*smoothstep(8.,60.,dn)*(1.-lo);}`;
const SCHOOL = `${BIGS}${GRAIN}uniform sampler2D tp,tv,tm,tf;uniform int fine,heroes,DET;uniform vec3 dense;uniform vec2 rims;uniform float wide;uniform float cum[${CAST.length}],lone[${LONES.length}],each,veil,grow,reach,melt;uniform mat4 VP;uniform vec3 eye;uniform float time,sz,px,cruise,th[${KINDS}];uniform vec2 fog;uniform vec3 bg,ink,mid,pale,hero,word;uniform float as;
${SEA}
vec4 at(sampler2D t,int k){return texelFetch(t,ivec2(k&511,k>>9),0);}
${NAME}${TURNS}
// 泳ぎ手1匹。home: クジラの体に入っている度合い。いわしに分かれている度合いにも使う
struct Seat{vec3 p,d,u,w;vec4 S;float tone,sh,core,out_,go,home,j;int id,kd,sl,sp;};
// その粒の見え方。a: 1束が受け持つ広さ、e: 目の粒
struct Look{vec3 p,c;float a,e;};
Seat seatOf(float code){int c=int(code),k=c>>7,kd=(c>>5)&3;Seat f;f.id=k;f.kd=kd;f.sl=c&31;vec4 P=at(tp,k),V=at(tv,k);f.p=P.xyz;f.S=h4(float(k)+.5);f.home=floor(P.w/32.)/255.;f.tone=fract(P.w);f.sh=mod(floor(P.w),32.)/31.;f.core=step(4.,V.w)*step(V.w,4.9999);
  // 奥と行き来する魚。離れるほど奥の群れの大きさと色に近づき、合流したら溶けて消える
  f.go=1.;f.out_=0.;if(V.w>=5.){float l=fract(fract(V.w)*22.5),st=floor(V.w);f.out_=smoothstep(1.3,4.2,length(P.xyz));f.go=(st<5.5?1.-smoothstep(.80,.97,l):st<6.5?0.:smoothstep(.0,.11,l))*mix(1.,mix(2.2,1.15,grow),f.out_);}
  f.d=normalize(V.xyz+vec3(cruise,0.,0.));f.w=normalize(cross(f.d,vec3(0.,1.,.02)));f.u=cross(f.w,f.d);float j=f.home,r=f.S.x;
  // 種類: 0 いわし、1 たい、2 まぐろ、3 マンタ、4 ホホジロザメ、5 かじき、6 たちうお、7 まんぼう、8 とびうお、9 シュモクザメ、10 ジンベエザメ、11 オナガザメ、12 イルカ、13 ウツボ
  int sp=kd==3?(${kin(3)}):kd==2?(${kin(2)}):kd==1?(${kin(1)}):0;if(k>=${ONLY}&&k<${ONLY + SEATS.length}&&kd>1){int q=k-${ONLY};bool idle=true;${LONES.map((i, e) => { const at = CAST[i].at, l = SEATS.map((v, j) => [v, j]).filter(([v]) => v[0] === at), run = l.filter(([, j]) => j > 3), a = run[0][1], first = run[0][0][1]; return `{int m=q>=${a}&&q<${a + run.length}?q-${a - first}:${l.filter(([, j]) => j < 4).map(([v, j]) => `q==${j}?${v[1]}:`).join('')}999;if(float(m)<lone[${e}]){sp=${at};idle=false;}}`; }).join('')}if(idle)j=1.;}f.sp=sp;f.j=kd==0?0.:j;return f;}
vec3 skin(float tone,float sh){return mix(mix(ink,mix(mid,bg,.35),.04+.62*smoothstep(.55,1.,sh)),mix(mix(mid,bg,.35),pale,smoothstep(.04,.52,sh)),tone);}
// 粒1つの色。L: その魚の、画面での長さ
vec3 hue(Seat f,vec4 S,vec4 M,int sp,vec3 ctr,float L,bool star,vec4 rnd,out float eye_){float ty=floor(M.w*.25),k=M.w-ty*4.-1.;bool e=ty>.5&&ty<1.5;eye_=e?1.:0.;float rim=0.;
  // 粒は透けて見えるので、向こう側の粒は、手前に見えている面の色にそろえる。上から見れば背だけ、下から見れば腹だけになる
  if(ty<.5&&sp!=3&&k>-.97){vec3 v=normalize(eye-ctr);float vu=dot(v,f.u);vec2 g=normalize(vec2(vu*th[sp],dot(v,f.w))+1e-5);float q0=k*g.x+sqrt(max(0.,1.-k*k))*sign(M.z)*g.y;if(q0<0.)k-=2.*q0*g.x;rim=smoothstep(.75,.25,abs(q0))*smoothstep(.35,.85,abs(vu));}
  if(sp==3&&ty<.5)k=abs(k)*(dot(f.u,eye-ctr)>0.?1.:-1.);
  // 背は暗く、腹は白い
  vec3 c=mix(mix(ink,mid,smoothstep(.25,.9,k)*.42),mix(mid,pale,.25+.6*f.tone),smoothstep(.0,-.35,k));c=mix(c,pale,smoothstep(.35,.75,f.tone)*(k>.45?.45:1.));
  c=mix(c,mix(mix(ink,mid,.45),mix(bg,pale,.45),f.tone),.6*f.core);float big=smoothstep(8.,40.,L);
  // 真上や真下から見る時は、1匹ずつのふちを明るくして、魚の形が分かるようにする(rim)
  // 明るさのばらつきは粒ごとより魚ごとに大きくして、混み合っていても1匹ずつ見分けられるようにする
  float own=mix(S.z*S.z,S.z,.6);vec3 near=mix(mix(ink,mid,.04+.62*own+.12*rnd.y),mix(pale,mix(mid,bg,.8),.45*S.w),smoothstep(.22,-.22,k+.12*(rnd.z-.5)));near=mix(near,mix(mid,bg,.35+.3*own),smoothstep(.20,.03,abs(k-.12))*.6);near=mix(near,k>0.?mix(mid,bg,.30+.5*own):mix(mid,bg,.4),rim*.8);if(ty>1.5)near=mix(mix(ink,mid,.35+.6*own),mix(mid,bg,.55),.5*rnd.w*rnd.w);c=mix(c,near,big*.85);
  // 1匹が画面で小さいうちは、群れ全体が1頭の体の色に見える。見える大きさだけで決める
  c=mix(skin(f.tone,f.sh),c,clamp(big+.06,0.,1.));if(star)c=mix(c,mix(hero,vec3(1.),smoothstep(.0,-.4,k)),.25+.75*big);if(e)c=mix(c,k<0.?ink:pale,.95*max(big,.2));return c;}
// 大きい魚といわしの間は、2段で移る。j が 1 から .5: いわしのまま泳いで、大きい魚の形に並ぶ。.5 から 0: 頭のほうから順に、粒が1匹の体へなじむ。分かれる時は逆にたどる
Look look(Seat f,float j,vec4 rnd,bool star){Look o;int off=f.kd==0?0:f.kd==1?1:f.kd==2?5:15;float many=f.kd==0?1.:f.kd==1?4.:f.kd==2?10.:25.,b=(f.kd==0?.45:f.kd==1?.92:f.kd==2?1.46:2.30)*(.90+.20*f.S.z)*BG[f.sp]*max(f.go,.001),s=sz*b,pl=px/.053,t=0.;
  vec4 C=vec4(0.);if(j>0.){C=texelFetch(tm,ivec2((off+f.sl)*16,f.sp),0);t=clamp(3.7*j-.7*(C.x+.5)-.15*rnd.y,0.,1.);t=t*t*(3.-2.*t);}
  if(t<1.){vec4 M;if(fine==1){int i=(40*f.sp+off+f.sl)*DET+gl_VertexID;M=texelFetch(tf,ivec2(i&1023,i>>10),0);}else M=texelFetch(tm,ivec2((off+f.sl)*16+gl_VertexID,f.sp),0);
    vec3 m=M.xyz;float beat=time*(7.+3.*f.S.w)/sqrt(b)+f.S.w*60.;
    if(f.sp==3)m.y+=.42*abs(m.z)*abs(m.z)*1.6*sin(beat*.42-abs(m.z)*2.2)+.03*sin(beat*.42+1.5);
    else{m.y*=.88+.24*f.S.y;float tl=.5-m.x;float st=.085*tl*tl*sin(m.x*6.+beat);
      if(f.sp==12)m.y+=st*1.1;else if(f.sp==13){m.z+=(.03+.05*tl)*sin(m.x*10.+beat*.7);m.y+=(.012+.03*tl)*sin(m.x*8.+beat*.5);}else{m.z+=st;if(f.sp==6)m.y+=.03*sin(m.x*8.+beat*.6);}}   // イルカは尾を上下に打ち、ウツボとたちうおは体をくねらせる
    m*=s;o.p=f.p+f.d*m.x+f.u*m.y+f.w*m.z;o.a=s*s/many;o.c=hue(f,f.S,M,f.sp,f.p,s*pl/distance(f.p,eye),star,rnd,o.e);}
  if(t>0.){vec4 T=h4(float(f.id)*.773+float(f.sl)*7.31+17.);int i=gl_VertexID;vec4 M=fine==1?texelFetch(tf,ivec2(i&1023,i>>10),0):texelFetch(tm,ivec2(gl_VertexID,0),0);
    float b2=.45*(.88+.24*T.z)*max(f.go,.001),s2=sz*b2,tl=.5-M.x,q=clamp(j*2.-1.,0.,1.);vec3 m=M.xyz;m.y*=.88+.24*T.y;m.z+=.085*tl*tl*sin(m.x*6.+time*(7.+3.*T.w)/sqrt(b2)+T.w*60.);m*=s2;q=q*q*(3.-2.*q);
    vec3 row=C.xyz*s,free=vec3(C.x*1.15+(T.y-.5)*.22,C.y*1.5+(T.z-.5)*.26,C.z*1.5+(T.w-.5)*.40)*sz*(f.kd==1?.9:f.kd==2?1.4:2.5)*(1.+3.2*q*(1.-q)),l=mix(row,free,q)+.012*vec3(sin(time*.9+T.x*40.),sin(time*1.1+T.y*40.),sin(time*.8+T.z*40.))*min(1.,4.*q);
    vec3 c2=f.p+f.d*l.x+f.u*l.y+f.w*l.z,p=c2+f.d*m.x+f.u*m.y+f.w*m.z;float e2,a2=s2*s2;vec3 h=hue(f,T,M,0,c2,s2*pl/distance(c2,eye),star,rnd,e2);if(q<1.&&f.sp>0){float e3;h=mix(h,hue(f,f.S,C,f.sp,f.p,s*pl/distance(f.p,eye),star,rnd,e3),.7*(1.-q));}   // 並ぶほど、背の側は暗く、腹の側は白く、これからなる魚の色に寄っていく
    if(t>=1.){o.p=p;o.c=h;o.a=a2;o.e=e2;}else{o.p=mix(o.p,p,t);o.c=mix(o.c,h,t);o.a=mix(o.a,a2,t);o.e=mix(o.e,e2,t);}}
  return o;}
// 魚が粒にほどけている度合い。カメラの近さとは関係なく、1匹ずつの順番で起きる。0 は魚の形、1 は粒の雲。e は頭からの位置
// たまに、クジラの体の一か所だけが粒にほどけて戻る。13秒ごとに抽選し、4割ほどで起きる
float burst(vec3 c){float n=time/13.,q=fract(n)*13.;vec4 h=h4(floor(n)*3.1+7.);if(h.x>.42)return 0.;return smoothstep(.5,2.2,q)*(1.-smoothstep(3.6,6.2,q))*smoothstep(.26,.10,length(c-vec3(mix(-.65,.65,h.y),.10*h.w,h.z<.5?-.12:.12)));}
float loose(Seat f,float e,vec2 r){if(melt<=0.)return 0.;float ph=fract(time*(.050+.022*f.S.w)+f.S.z*7.3+f.S.y),in_=smoothstep(.0,.45,f.home);
  float o=in_>=1.?0.:smoothstep(0.,.05,melt)*step(fract(f.S.y*7.7+f.S.w*3.1+floor(time*(.050+.022*f.S.w)+f.S.z*7.3+f.S.y)*.618),melt*.55)*smoothstep(.0,.16,ph-.30-.10*e-.05*r.x)*(1.-smoothstep(.0,.20,ph-.66-.12*(1.-e)-.06*r.y));
  return mix(o,in_>0.?burst(f.p)*(.55+.45*r.x)*smoothstep(0.,.05,melt):0.,in_);}   // 基本は体の外でほどける
`;
const ONE = `// いわしの姿になった1束。大きい魚の束は、列に並んだ所(j が .5)から、ばらけた所(1)まで
struct One{vec3 c,d,u;vec4 S,K;float s,beat;};
One one(Seat f){One o;o.d=f.d;o.u=f.u;o.S=f.S;o.K=vec4(0.);float b;if(f.kd==0){b=.45*(.90+.20*f.S.z)*max(f.go,.001);o.c=f.p;}
  else{int col=(f.kd==1?1:f.kd==2?5:15)+f.sl;vec4 m=texelFetch(tm,ivec2(col*16,f.sp),0),T=h4(float(f.id)*.773+float(f.sl)*7.31+17.);float B_=(f.kd==1?.92:f.kd==2?1.46:2.30)*(.90+.20*f.S.z)*BG[f.sp]*max(f.go,.001),q=clamp(max(f.j,.5)*2.-1.,0.,1.);q=q*q*(3.-2.*q);b=.45*(.88+.24*T.z)*max(f.go,.001);o.S=T;
    vec3 row=m.xyz*sz*B_,free=vec3(m.x*1.15+(T.y-.5)*.22,m.y*1.5+(T.z-.5)*.26,m.z*1.5+(T.w-.5)*.40)*sz*(f.kd==1?.9:f.kd==2?1.4:2.5)*(1.+3.2*q*(1.-q)),l=mix(row,free,q)+.012*vec3(sin(time*.9+T.x*40.),sin(time*1.1+T.y*40.),sin(time*.8+T.z*40.))*min(1.,4.*q);
    o.c=f.p+f.d*l.x+f.u*l.y+f.w*l.z;if(q<1.&&f.sp>0){float e3;o.K=vec4(hue(f,f.S,m,f.sp,f.p,sz*B_*px/.053/distance(f.p,eye),false,vec4(.5),e3),.7*(1.-q));}}
  o.s=sz*b;o.beat=time*(7.+3.*o.S.w)/sqrt(b)+o.S.w*60.;return o;}
`;
// 1束につき1回だけの下ごしらえ。向き、大きさ、色のもとを先に求めておき、粒は並べるだけにする。見え方は look、hue、loose の式と同じ
// A.w は、絵の列(片の番号) + 1024*種類 + 32768*ミントの魚。-1 は描かない束(画面の外と、群れの間を移っている途中の束。後の方は DRAW_VS が描く)
// 1つ目の姿は A D U E F G、いわしへ移る途中の2つ目の姿は B C J、並ぶ時の色は K、ほどける時は M
export const PACK_OUT = ['A', 'D', 'U', 'E', 'F', 'G', 'H', 'B', 'C', 'J', 'K', 'M'];
export const PACK_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 R;layout(location=1) in float Q;uniform vec2 solid;uniform int listed,carry;out vec4 A,D,U,E,F,G,H,B,C,J,K,M;${SCHOOL}
${ONE}void main(){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;A=vec4(0.,0.,0.,-1.);D=U=E=F=G=H=B=C=J=K=M=vec4(0.);int id=fine+listed>0?int(Q)&262143:gl_VertexID,only_=listed==1?int(Q)>>18:0;bool star=id<heroes;
  float u=clamp((time-R.z)/R.w,0.,1.),kk=smoothstep(.32,.68,u);
  // 群れの間を移っている途中の束は、どちらの側でもいわしの姿なので、2つの間を1匹の面で泳がせる(carry)。面を使わない時は DRAW_VS が粒で描く
  if(kk>0.&&kk<1.){if(carry==0)return;Seat f=seatOf(kk<.5?R.x:R.y),g=seatOf(kk<.5?R.y:R.x);if(f.go<=.01)return;One a=one(f),b=one(g);float w=kk<.5?kk:1.-kk,turn_=b.beat-a.beat;turn_-=6.28319*floor(turn_/6.28319+.5);
    vec3 c=mix(a.c,b.c,w)+(h4(float(id)*2.31+.7).xyz-.5)*vec3(.02,.05,.05)*kk*(1.-kk)*4.,d=normalize(mix(a.d,b.d,w)+1e-5),wv=normalize(cross(d,vec3(0.,1.,.02)));vec4 S=mix(a.S,b.S,w);float s=mix(a.s,b.s,w);
    {vec4 e=VP*vec4(c,1.);if(e.w<-.25||abs(e.x)>max(e.w,0.)+1.2/as||abs(e.y)>max(e.w,0.)+1.2)return;}vec3 v=normalize(eye-c);float big=smoothstep(8.,40.,s*px/.053/distance(eye,c));
    A=vec4(c,65536.+(star?32768.:0.));D=vec4(d,s);U=vec4(cross(wv,d),.88+.24*S.y);E=vec4(a.beat+w*turn_,big,dot(v,U.xyz),dot(v,wv));F=vec4(mix(skin(f.tone,f.sh),skin(g.tone,g.sh),w),min(1.,f.go));G=vec4(mix(mix(a.S.z*a.S.z,a.S.z,.6),mix(b.S.z*b.S.z,b.S.z,.6),w),S.w,mix(f.tone,g.tone,w)+2.*f.core,f.out_);J=vec4(0.,0.,0.,f.S.x);K=mix(a.K,b.K,w);if(a.K.w<=0.)K.xyz=b.K.xyz;if(b.K.w<=0.)K.xyz=a.K.xyz;return;}
  float code=kk<.5?R.x:R.y;{vec4 e=VP*vec4(at(tp,int(code)>>7).xyz,1.);if(e.w<-.25||abs(e.x)>max(e.w,0.)+1.2/as||abs(e.y)>max(e.w,0.)+1.2)return;}
  Seat f=seatOf(code);if(f.go<=.01)return;float j=f.kd==0?0.:max(f.j,kk<.5?.5*smoothstep(.0,.32,u):.5*(1.-smoothstep(.68,1.,u)));int off=f.kd==0?0:f.kd==1?1:f.kd==2?5:15,sp=f.sp,col=off+f.sl;
  if(melt>0.){float e=fract(float(f.sl)*.31),n=time*(.050+.022*f.S.w)+f.S.z*7.3+f.S.y,ph=fract(n),in_=smoothstep(.0,.45,f.home),w=(1.-min(1.,9.*u*(1.-u)))*smoothstep(0.,.05,melt);
    M=vec4(w*(1.-in_)*step(fract(f.S.y*7.7+f.S.w*3.1+floor(n)*.618),melt*.55),ph-.30-.10*e,ph-.66-.12*(1.-e),in_>0.?w*in_*burst(f.p):0.);if(M.y<=0.||M.z>=.26)M.x=0.;}
  float many=f.kd==0?1.:f.kd==1?4.:f.kd==2?10.:25.,b=(f.kd==0?.45:f.kd==1?.92:f.kd==2?1.46:2.30)*(.90+.20*f.S.z)*BG[sp]*max(f.go,.001),s=sz*b,a=s*s/many,pl=px/.053,t=0.,L=s*pl/distance(f.p,eye),d0=distance(f.p,eye);vec4 S=f.S,m=vec4(0.);vec3 c=f.p;
  if(j>0.){m=texelFetch(tm,ivec2(col*16,sp),0);t=3.7*j-.7*(m.x+.5);}
  if(t>0.){vec4 T=h4(float(f.id)*.773+float(f.sl)*7.31+17.);float b2=.45*(.88+.24*T.z)*max(f.go,.001),s2=sz*b2,q=clamp(j*2.-1.,0.,1.);q=q*q*(3.-2.*q);
    vec3 row=m.xyz*s,free=vec3(m.x*1.15+(T.y-.5)*.22,m.y*1.5+(T.z-.5)*.26,m.z*1.5+(T.w-.5)*.40)*sz*(f.kd==1?.9:f.kd==2?1.4:2.5)*(1.+3.2*q*(1.-q)),l=mix(row,free,q)+.012*vec3(sin(time*.9+T.x*40.),sin(time*1.1+T.y*40.),sin(time*.8+T.z*40.))*min(1.,4.*q);
    vec3 c2=f.p+f.d*l.x+f.u*l.y+f.w*l.z;if(q<1.&&sp>0){float e3;K=vec4(hue(f,f.S,m,sp,f.p,L,star,vec4(.5),e3),.7*(1.-q));}
    if(t>=1.15){S=T;b=b2;s=s2;c=c2;a=s2*s2;sp=col=0;}
    else{B=vec4(c2,s2);C=vec4(.88+.24*T.y,time*(7.+3.*T.w)/sqrt(b2)+T.w*60.,smoothstep(8.,40.,s2*pl/distance(c2,eye)),mix(T.z*T.z,T.z,.6));J=vec4(T.w,t,s2*s2,0.);}}
  vec3 v=eye-c;float dc=length(v);v/=dc;pl/=d0;J.w=f.S.x;
  // いわしの姿に落ち着いている束は、粒ではなく面で描く(SKIN_VS)。solid: 面に替わる大きさ(画素)の範囲。真正面と真後ろから見える時は粒のまま
  // 一覧で流す時(only_)は、組が決めた描き方(1 粒、2 と 3 面)を、次の一覧まで守る。一覧は少し前の様子なので、守らないと消える魚が出る
  bool flat_=sp==0&&col==0&&J.y<=0.&&only_!=1&&(only_>1||M.x<=0.&&M.w<=0.&&abs(dot(v,f.d))<.90+.06*f.S.x&&s*px/.053/dc>mix(solid.x,solid.y,f.S.w));
  A=vec4(c,float(col)+1024.*float(sp)+(star?32768.:0.)+(flat_?65536.:0.));D=vec4(f.d,s);U=vec4(f.u,.88+.24*S.y);E=vec4(time*(7.+3.*S.w)/sqrt(b)+S.w*60.,smoothstep(8.,40.,s*px/.053/dc),dot(v,f.u),dot(v,f.w));
  F=vec4(skin(f.tone,f.sh),min(1.,f.go));G=vec4(mix(S.z*S.z,S.z,.6),S.w,f.tone+2.*f.core,f.out_);H=vec4(a,pl*pl,mix(mix(dense.x,dense.y,smoothstep(rims.y,rims.y*.7,d0)),dense.z,smoothstep(rims.x,rims.x*.7,d0)),smoothstep(reach,reach*.7,d0));if(solid.x<1e4&&col>0&&sp!=3&&J.y<=0.&&M.x<=0.&&M.w<=0.)H.z=min(H.z,dense.x);}`;
// 隠れている魚を見つける表。画面を VEIL.n マス四方に分け、奥行きを16段に分けて、魚が覆う広さを足す。4段ずつ、色の4つの成分と4枚のタイルに入れる
// 手前の段の合計が厚い所の魚は、ほかの魚の裏で見えないので、粒も面も流さない。表は魚の並びから毎回作るので、前のコマの絵には頼らない
export const VEIL = { n: 64, from: 1.25, deep: 2.5 };
export const VEIL_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;layout(location=0) in vec4 R;uniform float D_,full;${SCHOOL}
${ONE}
flat out vec4 v_;void main(){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;v_=vec4(0.);if(time>R.z&&time<R.z+R.w)return;Seat f=seatOf(time<=R.z?R.x:R.y);if(f.go<.5||f.out_>.2)return;One a=one(f);vec4 e=VP*vec4(a.c,1.);if(e.w<.1)return;vec2 q=e.xy/e.w;if(abs(q.x)>1.1||abs(q.y)>1.1)return;
  float d=distance(a.c,eye),u=clamp((d-D_+${'1.25'})/${'2.5'}*16.,0.,15.99),len=a.s*px/.053/d,turn=abs(dot(normalize(eye-a.c),a.d));int k=int(u),t=k>>2;
  // 1匹が覆う広さを、1マスの広さで割る。魚より大きめのマスに散らして足す
  vec2 cell=vec2(as,1.)*full/64.;float area=.105*len*len*sqrt(1.-turn*turn*.9)*(f.kd>0&&f.j<.5?1.5:1.),z=clamp(ceil(len*.6/min(cell.x,cell.y)),1.,6.);
  v_[k&3]=area/(cell.x*cell.y*z*z);gl_PointSize=z;gl_Position=vec4(clamp(q,-1.+z/64.,1.-z/64.)*.5+vec2(float(t&1),float(t>>1))-.5,0.,1.);}`;
export const VEIL_FS = `#version 300 es
precision highp float;flat in vec4 v_;out vec4 o;void main(){o=v_;}`;
// 束ごとに、カメラからの近さと、描き方の組を測る。返すのは 近さ + 100*組。2つの持ち場のうち、近い方をとる
// 組: 0 粒で描く(細かい粒も足す)、1 体の面がある大きい魚、2 面のいわし、4 もうすぐ描き方が変わるかもしれない粒、5 同じく面、6〜8 は画面のすぐ外(6 粒、7 どちらか、8 面)、9 描かない
// 組を分けておくと、いわしの粒や、大きい魚に要らない面を、はじめから流さずに済む
export const DIST_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;layout(location=0) in vec4 R;${SCHOOL}uniform vec3 cx,cy,cz;uniform float tall,lim,D_,thick;uniform vec2 solid;uniform sampler2D tc;out float o;
// 手前に重なっている魚の厚さ。まわりのマスの中で、いちばん薄い所をとる
float front(vec3 c){vec4 e=VP*vec4(c,1.);if(e.w<.1)return 0.;vec2 q=e.xy/e.w;if(abs(q.x)>.98||abs(q.y)>.98)return 0.;float u=(distance(c,eye)-D_+1.25)/2.5*16.-1.2;if(u<=0.)return 0.;float m=1e9;
  vec4 a=clamp(vec4(u)-vec4(0.,1.,2.,3.),0.,1.),b=clamp(vec4(u-4.)-vec4(0.,1.,2.,3.),0.,1.),g=clamp(vec4(u-8.)-vec4(0.,1.,2.,3.),0.,1.),h=clamp(vec4(u-12.)-vec4(0.,1.,2.,3.),0.,1.);ivec2 p=ivec2((q*.5+.5)*64.);
  for(int i=0;i<5;i++){ivec2 o=clamp(p+ivec2(i==1?1:i==2?-1:0,i==3?1:i==4?-1:0),0,63);m=min(m,dot(texelFetch(tc,o,0),a)+dot(texelFetch(tc,o+ivec2(64,0),0),b)+dot(texelFetch(tc,o+ivec2(0,64),0),g)+dot(texelFetch(tc,o+64,0),h));}return m;}
float far(float c,float m){int k=int(c)>>7;vec3 p=texelFetch(tp,ivec2(k&511,k>>9),0).xyz-eye;float f=-dot(p,cz);return f<(m>.3?-.3:.01)||abs(dot(p,cx))>f*tall*as+m||abs(dot(p,cy))>f*tall+m?99.:length(p);}
void main(){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;float d=min(far(R.x,.14),far(R.y,.14));bool see=d<lim;
  if(solid.x>=1e4){o=see?d:999.;return;}
  float w=min(far(R.x,.36),far(R.y,.36));if(w>98.){o=999.;return;}
  Seat f=seatOf(time<R.z?R.x:R.y);bool move=time>=R.z&&time<=R.z+R.w;float turn=abs(dot(normalize(eye-f.p),f.d)),L=sz*.43*px/.053/distance(eye,f.p)/mix(solid.x,max(solid.y,1e-3),f.S.w);
  float n=time*(.050+.022*f.S.w)+f.S.z*7.3+f.S.y,ph=fract(n),in_=smoothstep(.0,.45,f.home);bool melts=melt>0.&&in_<1.&&ph>.16&&ph<.95&&fract(f.S.y*7.7+f.S.w*3.1+floor(n)*.618)<(melt+.12)*.55;
  {float b=time/13.,q=fract(b)*13.;vec4 h=h4((floor(b)+(q>11.8?1.:0.))*3.1+7.);if(melt>0.&&in_>0.&&h.x<=.42&&(q<6.4||q>11.8)&&length(f.p-vec3(mix(-.65,.65,h.y),.10*h.w,h.z<.5?-.12:.12))<.34)melts=true;}
  bool flat_=(f.kd==0||f.j>.53)&&turn<.88+.06*f.S.x&&L>1.&&(!move||time>R.z+R.w*.66),sure=flat_&&!move&&!melts&&(f.kd==0||f.j>.66)&&turn<.80&&L>1.2;
  bool both=((int(R.x)>>5)&3)==0&&((int(R.y)>>5)&3)==0;if(move&&both&&!melts)flat_=true;
  float k=sure?2.:flat_&&!melts?5.:move||f.kd==0||f.j>0.?4.:f.sp!=3&&!melts?1.:0.;
  o=see?d+100.*k:w+100.*(k<1.5?6.:k<2.5?8.:7.);
  // 1000 を足した束は、ほかの魚の裏に隠れていて見えない。移っている途中の束は、行き先も隠れている時だけ
  if(thick>0.&&f.out_<.2&&front(f.p)>thick){bool gone=true;if(move){Seat g=seatOf(R.y);gone=g.out_<.2&&front(g.p)>thick;}if(gone)o+=1000.;}}`;
// 選んだ泳ぎ手の、位置と速さだけを集める
export const TAKE_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;layout(location=0) in float I;uniform sampler2D tp,tv;out vec4 oP;out vec4 oV;
void main(){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;int k=int(I);oP=texelFetch(tp,ivec2(k&511,k>>9),0);oV=texelFetch(tv,ivec2(k&511,k>>9),0);}`;
export const FAST_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 A;layout(location=1) in vec4 D;layout(location=2) in vec4 U;layout(location=3) in vec4 E;layout(location=4) in vec4 F;layout(location=5) in vec4 G;layout(location=6) in vec4 H;layout(location=7) in vec4 B;layout(location=8) in vec4 C;layout(location=9) in vec4 J;layout(location=10) in vec4 K;layout(location=11) in vec4 M;layout(location=12) in float Q;out vec4 col;
uniform sampler2D tm,tf;uniform int fine,listed,DET;uniform float time,veil,as,px,th[${KINDS}];uniform mat4 VP;uniform vec3 eye;uniform vec2 fog;uniform vec3 bg,ink,mid,pale,hero;
${SEA}
${GRAIN}
vec4 h4(float n){vec4 p=fract(n*vec4(.1031,.1030,.0973,.1099));p+=dot(p,p.wzxy+33.33);return fract((p.xxyz+p.yzzw)*p.zywx);}
vec4 dot_(int at,int sp){if(fine==1){int i=(40*sp+at)*DET+gl_VertexID;return texelFetch(tf,ivec2(i&1023,i>>10),0);}return texelFetch(tm,ivec2(at*16+gl_VertexID,sp),0);}
vec3 hue(vec4 m,int sp,float big,float vu,float vw,float own,float sw,vec4 rnd,out float eye_){
  float ty=floor(m.w*.25),k=m.w-ty*4.-1.,rim=0.,tone=G.z<2.?G.z:G.z-2.;bool e=ty>.5&&ty<1.5;eye_=e?1.:0.;
  if(ty<.5){if(sp==3)k=abs(k)*(vu>0.?1.:-1.);else if(k>-.97){vec2 g=normalize(vec2(vu*th[sp],vw)+1e-5);float q0=k*g.x+sqrt(max(0.,1.-k*k))*sign(m.z)*g.y;if(q0<0.)k-=2.*q0*g.x;rim=smoothstep(.75,.25,abs(q0))*smoothstep(.35,.85,abs(vu));}}
  vec3 c=mix(mix(ink,mid,smoothstep(.25,.9,k)*.42),mix(mid,pale,.25+.6*tone),smoothstep(.0,-.35,k));c=mix(c,pale,smoothstep(.35,.75,tone)*(k>.45?.45:1.));
  if(G.z>=2.)c=mix(c,mix(mix(ink,mid,.45),mix(bg,pale,.45),tone),.6);
  if(big>0.){vec3 near;if(ty>1.5)near=mix(mix(ink,mid,.35+.6*own),mix(mid,bg,.55),.5*rnd.w*rnd.w);
    else{near=mix(mix(ink,mid,.04+.62*own+.12*rnd.y),mix(pale,mix(mid,bg,.8),.45*sw),smoothstep(.22,-.22,k+.12*(rnd.z-.5)));near=mix(near,mix(mid,bg,.35+.3*own),smoothstep(.20,.03,abs(k-.12))*.6);near=mix(near,k>0.?mix(mid,bg,.30+.5*own):mix(mid,bg,.4),rim*.8);}
    c=mix(c,near,big*.85);}
  c=mix(F.xyz,c,clamp(big+.06,0.,1.));if(A.w>=32768.)c=mix(c,mix(hero,vec3(1.),smoothstep(.0,-.4,k)),.25+.75*big);if(e)c=mix(c,k<0.?ink:pale,.95*max(big,.2));return c;}
void main(){
  if(A.w<0.||A.w>=65536.){gl_Position=vec4(2.,2.,2.,1.);return;}
  int code=int(A.w),sp=(code>>10)&31,id=fine+listed>0?int(Q)&262143:gl_InstanceID;vec4 rnd=h4(float(id*(fine==1?97:16)+gl_VertexID)*.37+.11+float(fine)*.19);
  float t=clamp(J.y-.15*rnd.y,0.,1.);t=t*t*(3.-2.*t);float lo=M.x>0.||M.w>0.?M.x*smoothstep(.0,.16,M.y-.05*rnd.y)*(1.-smoothstep(.0,.20,M.z-.06*rnd.z))+M.w*(.55+.45*rnd.y):0.,a=mix(H.x,J.z,t),dn=grain(a*H.y,H.z,lo)*H.w,e;if(fine==1&&float(gl_VertexID)>=dn){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec4 m=dot_(code&1023,sp);float beat=E.x;vec3 p=m.xyz,W=cross(D.xyz,U.xyz);
  if(sp==3)p.y+=.42*abs(p.z)*abs(p.z)*1.6*sin(beat*.42-abs(p.z)*2.2)+.03*sin(beat*.42+1.5);
  else{p.y*=U.w;float tl=.5-p.x,st=.085*tl*tl*sin(p.x*6.+beat);
    if(sp==12)p.y+=st*1.1;else if(sp==13){p.z+=(.03+.05*tl)*sin(p.x*10.+beat*.7);p.y+=(.012+.03*tl)*sin(p.x*8.+beat*.5);}else{p.z+=st;if(sp==6)p.y+=.03*sin(p.x*8.+beat*.6);}}
  p*=D.w;vec3 wp=A.xyz+D.xyz*p.x+U.xyz*p.y+W*p.z,c=hue(m,sp,E.y,E.z,E.w,G.x,G.y,rnd,e);
  if(t>0.){m=dot_(0,0);p=m.xyz;p.y*=C.x;float tl=.5-p.x,e2;p.z+=.085*tl*tl*sin(p.x*6.+C.y);p*=B.w;vec3 v=normalize(eye-B.xyz),h=hue(m,0,C.z,dot(v,U.xyz),dot(v,W),C.w,J.x,rnd,e2);
    wp=mix(wp,B.xyz+D.xyz*p.x+U.xyz*p.y+W*p.z,t);c=mix(c,mix(h,K.xyz,K.w),t);e=mix(e,e2,t);}
  else if(J.y<=0.&&K.w>0.)c=mix(c,K.xyz,K.w);
  float air=0.;if(lo>0.){vec3 q=rnd.yzw*2.-1.;q*=pow(rnd.w,.3)/max(length(q),.2);q+=.35*sin(time*vec3(1.1,1.4,1.7)+rnd.wyz*40.);
      vec3 fl=vec3(sin(wp.y*9.+time*.7+J.w*9.),sin(wp.z*9.+time*.6),sin(wp.x*8.-time*.8));wp+=(q*(.10+.60*sqrt(a)*1.6)*(.35+.9*rnd.x)+fl*.030+vec3(-.05,.02,0.)*rnd.z)*lo*lo;air=lo*smoothstep(8.,40.,sqrt(a*H.y)*1.6);}
  gl_Position=VP*vec4(wp,1.);float d=length(wp-eye);c=mix(c,mix(pale,bg,.25+.5*rnd.x),air*.35);c*=.95+.10*rnd.y;
  float fg=max(smoothstep(fog.x,fog.y,d),veil*(A.w>=32768.?.5:1.));if(G.w>0.)fg=mix(fg,1.-(.20+.48*(1.-smoothstep(8.,15.,d)))*F.w,G.w);
  col=vec4(mix(c,sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid),fg),1.);
  gl_PointSize=clamp(px/.053*sqrt(a*.26*.80*cover(dn,lo)/(dn+16.))/d*(.82+.36*rnd.w)*(1.+(.7-1.15*tight.x)*e)*(1.-.35*air)*(fine==1?smoothstep(dn,dn*.8,float(gl_VertexID)):1.)*smoothstep(.02,.14,d),fine==1?0.:1.,24.);}`;
// 種類ごとの輪郭。h: 体の高さの半分、thick: 厚み、tail: 尾の [開き, 長さ, 切れ込み]
const lens = (H, a, b, stem) => x => { const t = (.5 - x) / .82; return t < a ? H * Math.pow(1 - Math.pow(1 - t / a, 2), .6) : H * (1 - (1 - stem) * Math.pow((t - a) / (1 - a), b)); };
const KIND = [{ h: lens(.090, .34, 1.3, .20), thick: .56, tail: [.125, .17, .5] }, { h: lens(.185, .36, 1.5, .16), thick: .32, tail: [.165, .16, .45] }, { h: lens(.128, .42, 1.7, .10), thick: .66, tail: [.205, .13, .75] }];
// いわし1匹を、体の面で描く。頭から尾までの帯と、尾びれ、背びれ。粒の魚と同じ輪郭(KIND[0])、同じ泳ぎ、同じ色にする。近くで見た時の細かい粒は、面の上の模様で出す(SKIN_FS)
// 頂点: [頭からの位置 x, 帯の中の横の位置 s(-1〜1), 種類(0 体、1 ひれ), ひれの高さ y]
const ROWS = [.5, .46, .33, .10, -.12, -.32];
export const SKIN = (() => { const v = [], t = [], H = KIND[0].h, last = ROWS.length * 2; ROWS.forEach((x, i) => { v.push([x, -1, 0, 0], [x, 1, 0, 0]); if (i) { const a = i * 2; t.push(a - 2, a - 1, a, a, a - 1, a + 1); } });
  const [ta, tl, cut] = KIND[0].tail, x0 = -.29, end = a => x0 - tl * (1 - cut + cut * a * 1.35);
  v.push([x0, 0, 1, .012], [x0, 0, 1, -.012], [end(1), 0, 1, ta], [end(1), 0, 1, -ta], [end(.30), 0, 1, 0]); t.push(last, last + 4, last + 2, last + 1, last + 3, last + 4);   // 尾びれの上と下
  const few = [0, 2, 3, 5].flatMap((i, n, l) => n ? [l[n - 1] * 2, l[n - 1] * 2 + 1, i * 2, i * 2, l[n - 1] * 2 + 1, i * 2 + 1] : []); few.push(last, last + 4, last + 2, last + 1, last + 3, last + 4);   // 小さく映る時は、帯の継ぎ目を減らす
  const at = v.length; v.push([.5, 0, 0, 0], [.2, -1.06, 0, 0], [.2, 1.06, 0, 0], [x0 - .01, 0, 0, 0], [end(.9), 0, 1, ta * .95], [end(.9), 0, 1, -ta * .95]);      // mini は、体のひし形と尾の三角だけ。15画素より小さく映る魚と、奥の群れに使う
  const mini = [0, 1, 2, 2, 1, 3, 3, 5, 4].map(i => at + i), low = v.length; v.push([.5, 0, 0, 0], [.3, -1, 0, 0], [.3, 1, 0, 0], [-.04, -1, 0, 0], [-.04, 1, 0, 0], [x0 - .01, 0, 0, 0], [end(.9), 0, 1, ta * .95], [end(.9), 0, 1, -ta * .95]);      // dart は、奥の群れの魚。mini より体を丸くする
  const dart = [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 5, 7, 6].map(i => low + i);
  const twin = l => [...l, ...l.map(i => i + v.length)];
  return { pair: { v: new Float32Array([0, 1].flatMap(i => v.flatMap(p => [...p, i]))), t: new Uint16Array([...twin(few), ...twin(mini)]) }, v: new Float32Array(v.flat()), t: new Uint16Array([...t, ...few, ...mini]), full: t.length, few: few.length, mini: mini.length, trio: { v: new Float32Array([0, 1, 2].flatMap(i => v.slice(low, low + 8).flatMap(p => [...p, i]))), t: new Uint16Array([0, 1, 2].flatMap(i => dart.map(j => j - low + i * 8))) } }; })();
export const SKIN_VS = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec4 A;layout(location=1) in vec4 D;layout(location=2) in vec4 U;layout(location=3) in vec4 E;layout(location=4) in vec4 F;layout(location=5) in vec4 G;layout(location=9) in vec4 J;layout(location=10) in vec4 K;layout(location=13) in vec4 N;
uniform float veil,as,px;uniform mat4 VP;uniform vec3 eye;uniform vec2 fog;uniform vec3 bg,mid;
out vec4 q;flat out vec4 a_,b_,c_,k_;out vec4 w_;
${SEA}
float tall(float x){float t=(.5-x)/.82;return .012+(t<.34?.098*pow(max(0.,1.-pow(1.-t/.34,2.)),.6):.098*(1.-.84*pow((t-.34)/.66,1.3)));}
void main(){if(A.w<65536.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 W=cross(D.xyz,U.xyz),v=normalize(eye-A.xyz),e=normalize(cross(D.xyz,v));float eu=dot(e,U.xyz),ew=dot(e,W);if(eu<0.){e=-e;eu=-eu;ew=-ew;}
  float tl=.5-N.x,H=tall(N.x),st=.085*tl*tl*sin(N.x*6.+E.x);vec3 p=vec3(N.x,0.,st);
  // 体は、平たい丸太。どの向きから見ても、見える幅だけの帯を、こちらに向けて張る
  float hy=H*U.w,hz=H*.56,l=length(vec2(hy*eu,hz*ew));vec2 k=vec2(hy*eu,hz*ew)/max(l,1e-5);
  vec3 wp=A.xyz+D.xyz*p.x*D.w+W*p.z*D.w;if(N.z>.5)wp+=U.xyz*N.w*U.w*D.w;else wp+=e*l*N.y*D.w;
  gl_Position=VP*vec4(wp,1.);float d=length(wp-eye),fg=max(smoothstep(fog.x,fog.y,d),veil*(A.w>=98304.?.5:1.));if(G.w>0.)fg=mix(fg,1.-(.20+.48*(1.-smoothstep(8.,15.,d)))*F.w,G.w);
  vec2 n=vec2(-k.y,k.x);if(n.x*dot(v,U.xyz)*hz+n.y*dot(v,W)*hy<0.)n=-n;      // n: 断面を丸にならした時の、こちらを向く向き
  q=vec4(N.x,N.y,N.z,N.w);k_=K;a_=vec4(k.x,n.x,E.z,E.y);b_=vec4(G.xyz,J.w);c_=vec4(F.xyz,A.w>=98304.?1.:0.);w_=vec4(sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid),fg);}`;
// 中くらいから小さく映るいわし。形と動きは SKIN_VS と同じで、色は背、腹、境目の3色だけを渡す。細かい粒の模様は、この大きさでは見えないので省く
export const SLIM_VS = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec4 A0;layout(location=1) in vec4 D0;layout(location=2) in vec4 U0;layout(location=3) in vec4 E0;layout(location=4) in vec4 F0;layout(location=5) in vec4 G0;layout(location=6) in vec4 K0;layout(location=7) in vec4 A1;layout(location=8) in vec4 D1;layout(location=9) in vec4 U1;layout(location=10) in vec4 E1;layout(location=11) in vec4 F1;layout(location=12) in vec4 G1;layout(location=13) in vec4 K1;layout(location=14) in vec4 N;layout(location=15) in float who;
uniform float veil,as,px;uniform mat4 VP;uniform vec3 eye;uniform vec2 fog;uniform vec3 bg,ink,mid,pale,hero;
out mediump vec3 s_;flat out mediump vec4 back_,belly_;flat out mediump vec3 band_;
${SEA}
float tall(float x){float t=(.5-x)/.82;return .012+(t<.34?.098*pow(max(0.,1.-pow(1.-t/.34,2.)),.6):.098*(1.-.84*pow((t-.34)/.66,1.3)));}
void main(){vec4 A=A0,D=D0,U=U0,E=E0,F=F0,G=G0,K=K0;if(who>.5){A=A1;D=D1;U=U1;E=E1;F=F1;G=G1;K=K1;}if(A.w<65536.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 W=cross(D.xyz,U.xyz),v=normalize(eye-A.xyz),e=normalize(cross(D.xyz,v));float eu=dot(e,U.xyz),ew=dot(e,W);if(eu<0.){e=-e;eu=-eu;ew=-ew;}
  float tl=.5-N.x,H=tall(N.x),st=.085*tl*tl*sin(N.x*6.+E.x),hy=H*U.w,hz=H*.56,l=length(vec2(hy*eu,hz*ew));
  vec3 wp=A.xyz+(D.xyz*N.x+W*st)*D.w;wp+=N.z>.5?U.xyz*N.w*U.w*D.w:e*l*N.y*D.w;
  gl_Position=VP*vec4(wp,1.);float d=length(A.xyz-eye),fg=max(smoothstep(fog.x,fog.y,d),veil*(A.w>=98304.?.5:1.));if(G.w>0.)fg=mix(fg,1.-(.20+.48*(1.-smoothstep(8.,15.,d)))*F.w,G.w);
  vec2 k=vec2(U.w*eu,.56*ew);k/=max(length(k),1e-5);vec2 n=vec2(-k.y,k.x);if(n.x*dot(v,U.xyz)*.56+n.y*dot(v,W)*U.w<0.)n=-n;
  s_=vec3(N.y,k.x,n.x);if(N.z>.5)s_=vec3(N.w>=0.?1.:-1.,1.,0.);
  float big=E.y,own=G.x,sw=G.y,core=step(2.,G.z),tone=G.z-2.*core,b=clamp(big+.06,0.,1.);vec3 half_=mix(mix(ink,mid,.45),mix(bg,pale,.45),tone);
  vec3 c0=mix(mix(ink,mid,.33),pale,smoothstep(.35,.75,tone)*.45),c1=mix(mix(mid,pale,.25+.6*tone),pale,smoothstep(.35,.75,tone));c0=mix(c0,half_,.6*core);c1=mix(c1,half_,.6*core);
  c0=mix(c0,mix(ink,mid,.10+.62*own),big*.85);c1=mix(c1,mix(pale,mix(mid,bg,.8),.45*sw+.14),big*.85);vec3 c2=mix(mix(c0,c1,.35),mix(mid,bg,.35+.3*own),big*.85);
  c0=mix(F.xyz,c0,b);c1=mix(F.xyz,c1,b);c2=mix(F.xyz,c2,b);if(A.w>=98304.){float h=.25+.75*big;c0=mix(c0,hero,h);c1=mix(c1,vec3(1.),h);c2=mix(c2,hero,h);}
  c0=mix(c0,K.xyz,K.w);c1=mix(c1,K.xyz,K.w);c2=mix(c2,K.xyz,K.w);vec3 w=sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid);
  back_=vec4(mix(c0,w,fg),.6);belly_=vec4(mix(c1,w,fg),smoothstep(.35,.85,abs(E.z))*.8);band_=mix(c2,w,fg);}`;
export const SLIM_FS = `#version 300 es
precision mediump float;in vec3 s_;flat in vec4 back_,belly_;flat in vec3 band_;out vec4 o;
void main(){float s=clamp(s_.x,-1.,1.),f=sqrt(1.-s*s),k=s*s_.y+f*s_.z;vec3 c=mix(back_.xyz,belly_.xyz,smoothstep(.22,-.22,k));
  o=vec4(mix(c,band_,max(smoothstep(.22,.03,abs(k-.12))*back_.w,smoothstep(.75,.25,f)*belly_.w)),1.);}`;
// 大きい魚の体を、粒の下に敷く面で埋める。1束が受け持つ所を、体の線に沿った小さい帯1枚で描く。粒はその上に重なるので、すき間から後ろが見えない
// 帯の形(tb)は、細かい粒の並びから作る。1束につき、前から CUT か所の、下の端と上の端の [x, y, z, k]
export const CUT = 4;
export const BODY_T = (() => { const t = []; for (let i = 1; i < CUT; i++) { const a = i * 2; t.push(a - 2, a - 1, a, a, a - 1, a + 1); } return new Uint16Array(t); })();
export function patches(det) { const e = TINY + det, o = new Float32Array(40 * CUT * 2 * KINDS * 4), th = new Float32Array(KINDS); for (let sp = 0; sp < KINDS; sp++) { let at = 0, H = 0, Z = 0; for (const c of SZ) { const p = cut(sp, c, e); for (let b = 0; b < c; b++, at++) {
      const l = []; for (let i = b * e; i < (b + 1) * e; i++) { const w = p[i * 4 + 3]; if (Math.floor(w / 4) === 0) { l.push([p[i * 4], p[i * 4 + 1], Math.abs(p[i * 4 + 2]), w - 1]); H = Math.max(H, Math.abs(p[i * 4 + 1])); Z = Math.max(Z, Math.abs(p[i * 4 + 2])); } }
      if (l.length < 24) continue; l.sort((a, b) => b[0] - a[0]); const x1 = l[0][0], x0 = l[l.length - 1][0];
      for (let i = 0; i < CUT; i++) { const x = x1 + (x0 - x1) * i / (CUT - 1), r = (x1 - x0) * .17, n = l.filter(v => Math.abs(v[0] - x) < r), q = n.length > 3 ? n : l; q.sort((a, b) => a[1] - b[1]); const few = Math.max(1, Math.round(q.length * .06)), mean = a => [0, 1, 2, 3].map(k => a.reduce((s, v) => s + v[k], 0) / a.length), lo = mean(q.slice(0, few)), hi = mean(q.slice(-few));
        [lo, hi].forEach((v, k) => o.set([x, v[1], v[2] * .8, v[3]], ((sp * 40 + at) * CUT * 2 + i * 2 + k) * 4)); } } } th[sp] = H ? Z / H : 1; } return { o, th }; }
export const BODY_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 A;layout(location=1) in vec4 D;layout(location=2) in vec4 U;layout(location=3) in vec4 E;layout(location=4) in vec4 F;layout(location=5) in vec4 G;layout(location=9) in vec4 J;layout(location=10) in vec4 K;layout(location=11) in vec4 M;
uniform sampler2D tb;uniform vec2 solid;uniform float veil,as,px;uniform mat4 VP;uniform vec3 eye;uniform vec2 fog;uniform vec3 bg,mid;
out vec4 q;flat out vec4 a_,b_,c_,k_;out vec4 w_;
${SEA}
void main(){gl_Position=vec4(2.,2.,2.,1.);if(A.w<0.||A.w>=65536.||J.y>0.||M.x>0.||M.w>0.)return;int code=int(A.w),sp=(code>>10)&31,at=code&1023;if(at==0||sp==0||sp==3||D.w*px/.053/distance(eye,A.xyz)<mix(solid.x,solid.y*2.,J.w))return;
  vec4 m=texelFetch(tb,ivec2(at*${4 * 2}+gl_VertexID,sp),0);if(m.w==0.&&m.y==0.)return;
  vec3 W=cross(D.xyz,U.xyz),p=m.xyz;float beat=E.x,x=p.x,tl=.5-x,side=E.w<0.?-1.:1.,st=.085*tl*tl*sin(x*6.+beat);p.z*=side;p.y*=U.w;
  if(sp==12)p.y+=st*1.1;else if(sp==13){p.z+=(.03+.05*tl)*sin(x*10.+beat*.7);p.y+=(.012+.03*tl)*sin(x*8.+beat*.5);}else{p.z+=st;if(sp==6)p.y+=.03*sin(x*8.+beat*.6);}
  vec3 wp=A.xyz+(D.xyz*p.x+U.xyz*p.y+W*p.z)*D.w;gl_Position=VP*vec4(wp,1.);float d=length(wp-eye),fg=max(smoothstep(fog.x,fog.y,d),veil*(A.w>=32768.?.5:1.));if(G.w>0.)fg=mix(fg,1.-(.20+.48*(1.-smoothstep(8.,15.,d)))*F.w,G.w);
  float fine_=mix(1.,2.2,smoothstep(40.,160.,D.w*px/.053/d));q=vec4(m.x*fine_,m.w,2.,m.y*fine_);k_=vec4(0.);a_=vec4(1.,0.,E.z,E.y);b_=vec4(G.xyz,J.w);c_=vec4(mix(F.xyz,K.xyz,K.w),A.w>=32768.?1.:0.);w_=vec4(sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid),fg);}`;
export const SKIN_FS = `#version 300 es
precision highp float;in vec4 q;flat in vec4 a_,b_,c_,k_;in vec4 w_;out vec4 o;uniform vec3 bg,ink,mid,pale,hero;
vec4 h4(vec2 p){vec4 a=fract(p.xyxy*vec4(.1031,.1030,.0973,.1099)+b_.w*vec4(3.1,7.7,1.9,5.3));a+=dot(a,a.wzxy+33.33);return fract((a.xxyz+a.yzzw)*a.zywx);}
void main(){float big=a_.w,own=b_.x,sw=b_.y,tone=b_.z<2.?b_.z:b_.z-2.,rim=0.,k;
  // 粒の模様。案内の魚と同じく、体の長さの26分の1ほどの四角い粒が、1列おきにずれて並ぶ
  vec2 g=vec2(q.x*30.,q.z>.5?q.w*30.:q.y*3.2);g.x+=.5*mod(floor(g.y),2.);vec4 rnd=h4(floor(g)+40.);rnd=mix(vec4(.5),rnd,smoothstep(.15,.9,big));bool under=q.z>1.5,fin=q.z>.5&&!under;
  if(under)k=q.y+.16*(rnd.x-.5)*big;else if(fin)k=q.w>0.?.6:-.3;else{float s=clamp(q.y,-1.,1.),f=sqrt(1.-s*s);k=clamp(s*a_.x+f*a_.y,-1.,1.);rim=smoothstep(.75,.25,f)*smoothstep(.35,.85,abs(a_.z));k+=.16*(rnd.x-.5)*big;}
  vec3 c=mix(mix(ink,mid,smoothstep(.25,.9,k)*.42),mix(mid,pale,.25+.6*tone),smoothstep(.0,-.35,k));c=mix(c,pale,smoothstep(.35,.75,tone)*(k>.45?.45:1.));
  if(b_.z>=2.)c=mix(c,mix(mix(ink,mid,.45),mix(bg,pale,.45),tone),.6);
  vec3 near;if(fin)near=mix(mix(ink,mid,.35+.6*own),mix(mid,bg,.55),.25*rnd.w);
  else{near=mix(mix(ink,mid,.04+.62*own+.30*(rnd.y-.3)),mix(pale,mix(mid,bg,.8),.45*sw+.42*rnd.w*rnd.w),smoothstep(.22,-.22,k+.12*(rnd.z-.5)));near=mix(near,mix(mid,bg,.35+.3*own),smoothstep(.20,.03,abs(k-.12))*.6);near=mix(near,k>0.?mix(mid,bg,.30+.5*own):mix(mid,bg,.4),rim*.8);}
  c=mix(c,near,big*.85);c=mix(c_.xyz,c,clamp(big+.06,0.,1.));if(c_.w>.5)c=mix(c,mix(hero,vec3(1.),smoothstep(.0,-.4,k)),.25+.75*big);
  vec2 eye_=vec2(q.x-.385,(q.y-.18*a_.x)*.06);if(!fin&&!under&&a_.x>.5)c=mix(c,ink,smoothstep(.020,.012,length(eye_))*.95*big);
  c=mix(c,k_.xyz,k_.w);c*=.95+.10*rnd.y;o=vec4(mix(c,w_.xyz,w_.w),1.);}`;
export const DRAW_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 R;layout(location=1) in float Q;uniform int only;out vec4 col;${SCHOOL}
void main(){
  int id=fine==1||only==1?int(Q):gl_InstanceID;bool star=id<heroes;vec4 rnd=h4(float(id*(fine==1?97:16)+gl_VertexID)*.37+.11+float(fine)*.19);
  // 組み変わる束は、3段で移る。元の魚がいわしに分かれる、いわしのまま次の魚の形に並ぶ、1匹の姿になじむ。u は束ごとに少しずつずれる
  float u=clamp((time-R.z)/R.w,0.,1.),k=smoothstep(.32,.68,u);
  if(only==1&&(k<=0.||k>=1.)){gl_Position=vec4(2.,2.,2.,1.);return;}   // only: 群れの間を移っている途中の束だけを描く。残りは FAST_VS が描く
  // 画面の外の束は、ここでやめる
  if(intro>INTRO&&(u<=0.||u>=1.)){vec4 e=VP*vec4(at(tp,int(u<.5?R.x:R.y)>>7).xyz,1.);if(e.w<-.25||abs(e.x)>max(e.w,0.)+1.2/as||abs(e.y)>max(e.w,0.)+1.2){gl_Position=vec4(2.,2.,2.,1.);return;}}
  Seat f=seatOf(k<.5?R.x:R.y);if(f.go<=.01){gl_Position=vec4(2.,2.,2.,1.);return;}
  float ja=k<.5?.5*smoothstep(.0,.32,u):.5*(1.-smoothstep(.68,1.,u));Look o=look(f,f.kd==0?0.:max(f.j,ja),rnd,star);vec3 ctr=f.p;
  if(k>0.&&k<1.){Seat g=seatOf(k<.5?R.y:R.x);Look h=look(g,g.kd==0?0.:max(g.j,.5),rnd,star);float m=k<.5?k:1.-k;vec4 T=h4(float(id)*2.31+.7)-.5;o.p=mix(o.p,h.p,m)+T.xyz*vec3(.02,.05,.05)*k*(1.-k)*4.;o.c=mix(o.c,h.c,m);o.a=mix(o.a,h.a,m);o.e=mix(o.e,h.e,m);ctr=mix(ctr,g.p,m);}
  vec3 wp=o.p,c=o.c;float d0=distance(ctr,eye),lod=smoothstep(reach,reach*.7,d0),air=0.,L=sqrt(o.a)*px/.053/d0;
  // 1束が画面で占める広さから、細かい粒を何個足すかを決める。近い魚ほど数が増える
  float lo=loose(f,fract(float(f.sl)*.31),rnd.yz)*(1.-min(1.,9.*u*(1.-u))),dn=grain(L*L,mix(mix(dense.x,dense.y,smoothstep(rims.y,rims.y*.7,d0)),dense.z,smoothstep(rims.x,rims.x*.7,d0)),lo)*lod,big=smoothstep(8.,40.,L*1.6);
  if(fine==1&&float(gl_VertexID)>=dn){gl_Position=vec4(2.,2.,2.,1.);return;}
  // 近くの魚が1匹ずつ、頭から粒にほどけて流れ、また同じ魚に戻る
  if(lo>0.){vec3 q=rnd.yzw*2.-1.;q*=pow(rnd.w,.3)/max(length(q),.2);q+=.35*sin(time*vec3(1.1,1.4,1.7)+rnd.wyz*40.);
    vec3 fl=vec3(sin(wp.y*9.+time*.7+f.S.x*9.),sin(wp.z*9.+time*.6),sin(wp.x*8.-time*.8));wp+=(q*(.10+.60*sqrt(o.a)*1.6)*(.35+.9*rnd.x)+fl*.030+vec3(-.05,.02,0.)*rnd.z)*lo*lo;air=lo;}
  // 開いた時だけ: 字の粒が、すぐ近くの粒どうしで集まって、その場で魚になる
  float ik=0.;if(intro<INTRO){int o=seat(f.id);float many=f.kd==0?1.:f.kd==1?4.:f.kd==2?10.:25.;vec4 g=mark(o),e=mark(o+int((rnd.x-.5)*each*many));vec2 q=e.xy+(rnd.yz-.5)*e.z;
    vec3 G=gc+gx*q.x+gy*q.y;float k=clamp((intro-goAt(g.xy,f.S.w)+.55-.5*rnd.w)/(.75+.35*rnd.y),0.,1.),m=k*k*(3.-2.*k);
    wp=mix(G,wp,m)+(rnd.wyz-.5)*.055*sin(k*3.1416);ik=1.-smoothstep(.35,1.,k);}
  gl_Position=VP*vec4(wp,1.);float d=length(wp-eye);c=mix(c,mix(pale,bg,.25+.5*rnd.x),air*.35*big);c=mix(c,word,ik);c*=.95+.10*rnd.y;
  float fg=max(smoothstep(fog.x,fog.y,d),veil*(1.-ik)*(star?.5:1.));fg=mix(fg,1.-(.20+.48*(1.-smoothstep(8.,15.,d)))*min(1.,f.go),f.out_);col=vec4(mix(c,sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid),fg),1.);
  float fit=sqrt(o.a*.26*.80*cover(dn,lo)/(dn+16.))/.053;gl_PointSize=clamp(px*fit/d*(.82+.36*rnd.w)*(1.+(.7-1.15*tight.x)*o.e)*(1.-.35*air*big)*(fine==1?smoothstep(dn,dn*.8,float(gl_VertexID)):1.)*smoothstep(.02,.14,d),fine==1?0.:1.,24.);}`.replace(/INTRO/g, '8.');
// 字を点の集まりにする。glyphs は1文字ずつの { ch, x, y, s }(画面の px。x,y は字の中心、s は字の大きさ)。w,h は画面の大きさ
export function letters(glyphs, w, h, font) {
  const x0 = Math.min(...glyphs.map(g => g.x - g.s * .56)), x1 = Math.max(...glyphs.map(g => g.x + g.s * .56)), y0 = Math.min(...glyphs.map(g => g.y - g.s * .56)), y1 = Math.max(...glyphs.map(g => g.y + g.s * .56));
  const z = Math.min(1020 / Math.max(x1 - x0, y1 - y0), 3), cv = document.createElement('canvas'), W = cv.width = Math.ceil((x1 - x0) * z), H = cv.height = Math.ceil((y1 - y0) * z), c = cv.getContext('2d', { willReadFrequently: true });
  c.textAlign = 'center'; c.textBaseline = 'middle'; for (const g of glyphs) { c.font = `900 ${g.s * z}px ${font}`; c.fillText(g.ch, (g.x - x0) * z, (g.y - y0) * z + g.s * z * .03); }
  const d = c.getImageData(0, 0, W, H).data, on = []; for (let i = 0; i < W * H; i++) if (d[i * 4 + 3] > 127) on.push(i); if (!on.length) return null;
  // 隣り合う番号が字の上でも隣り合うように、折れ曲がる線(ヒルベルト曲線)に沿って並べる
  const order = i => { let x = i % W, y = Math.floor(i / W), d = 0; for (let s = 512; s; s >>= 1) { const a = x & s ? 1 : 0, b = y & s ? 1 : 0; d += s * s * ((3 * a) ^ b); if (!b) { if (a) { x = 1023 - x; y = 1023 - y; } [x, y] = [y, x]; } } return d; };
  const key = new Float64Array(on.length); on.forEach((p, i) => { key[i] = order(p) * 1048576 + p; }); key.sort(); key.forEach((v, i) => { on[i] = v % 1048576; });
  const k = 2 / h / z, o = new Float32Array(131072 * 4);
  for (let i = 0; i < 131072; i++) { const p = on[Math.floor((i + .5) / 131072 * on.length)]; o.set([((p % W + .5) / z + x0 - w / 2) * 2 / h, 1 - ((Math.floor(p / W) + .5) / z + y0) * 2 / h, k * 1.1, 0], i * 4); }
  // 波は、縦に長い時は上から下へ、横に長い時は左から右へ進む
  const tall = H > W, u = h / 2; return { dots: o, line: tall ? [0, -u / (y1 - y0), (u - y0) / (y1 - y0)] : [u / (x1 - x0), 0, (w / 2 - x0) / (x1 - x0)] };
}
export const DRAW_FS = `#version 300 es
precision mediump float;in vec4 col;out vec4 o;void main(){vec2 q=gl_PointCoord-.5;if(dot(q,q)>.26)discard;o=col;}`;
export const BACK_VS = `#version 300 es
precision highp float;uniform float as;out vec2 q;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);q=p*vec2(as,1.);gl_Position=vec4(p,1.,1.);}`;
export const BACK_FS = `#version 300 es
precision highp float;in vec2 q;out vec4 o;uniform vec3 bg,mid;${SEA}
void main(){float g=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);o=vec4(sea(q,bg,mid)+(g-.5)/160.,1.);}`;
// 奥の海。クジラと同じ向きへ泳ぐ別の群れが、クジラを囲む筒の中を、いくつもの帯になって流れる。見えている向きの分だけを描く
export const FAR_OUT = ['A', 'D', 'U', 'E'];
export const FARP_VS = `#version 300 es
precision highp float;precision highp int;uniform mat4 VP;uniform vec3 cz,at;uniform float time,show,thick;uniform sampler2D tc;out vec4 A,D,U,E;
vec4 h4(float n){vec4 p=fract(n*vec4(.1031,.1030,.0973,.1099));p+=dot(p,p.wzxy+33.33);return fract((p.xxyz+p.yzzw)*p.zywx);}
${STREAM}void main(){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;A=vec4(0.,0.,0.,-1.);D=U=E=vec4(0.);
  float n=float(gl_VertexID),k=mod(n,BANDS);vec4 a=h4(n*1.37+3.1),b=h4(n*2.71+91.),g=h4(k*7.13+5.);if(b.x>show)return;
  float R0=R0of(k),drift=driftOf(k,g);
  float x=at.x+mod(a.x*2.*L-time*drift-at.x+L,2.*L)-L,xs=x+time*drift*.55;
  float phi=phiOf(k);
  float edge=1.-smoothstep(.72,.98,abs(x-at.x)/L);
  vec2 m0=core(xs,g),m1=core(xs+.05,g);float wide=.12+.95*pow(.5+.5*sin(xs*.55+g.z*6.3+time*.03),1.6);
  vec2 e=vec2(a.y+a.z+b.x-1.5,b.y+b.z+b.w-1.5);e=sign(e)*pow(abs(e)/1.5,vec2(.8))*1.5;
  float r=R0+m0.y+e.y*wide*.8,ph=phi+m0.x+e.x*wide/R0*1.25;
  vec3 c=vec3(x,at.y+sin(ph)*r,at.z+cos(ph)*r),t0=vec3(0.,cos(ph),-sin(ph)),rr=vec3(0.,sin(ph),cos(ph));edge*=behind(c,at,cz);if(edge<=0.)return;
  vec4 q=VP*vec4(c,1.);if(q.w<-.2||abs(q.x)>max(q.w,0.)+.6||abs(q.y)>max(q.w,0.)+.6)return;      // 画面の外の魚は、ここでやめる
  if(thick>0.&&q.w>0.&&max(abs(q.x),abs(q.y))<q.w*.98){ivec2 p=ivec2((q.xy/q.w*.5+.5)*64.);float m=1e9;for(int i=0;i<5;i++){ivec2 o=clamp(p+ivec2(i==1?1:i==2?-1:0,i==3?1:i==4?-1:0),0,63);vec4 w=texelFetch(tc,o,0)+texelFetch(tc,o+ivec2(64,0),0)+texelFetch(tc,o+ivec2(0,64),0)+texelFetch(tc,o+64,0);m=min(m,w.x+w.y+w.z+w.w);}if(m>thick)return;}      // クジラの魚が厚く重なっている所の裏は見えない
  vec3 d=normalize(vec3(1.,0.,0.)+(t0*(m1.x-m0.x)*r+rr*(m1.y-m0.y))/.05*.9+(a.wzy-.5)*.16),si=normalize(cross(d,vec3(0.,1.,.02)));
  // 群れが向きを変える所で、腹がいっせいに光る。その明るい所が帯の上を走っていく
  A=vec4(c,mod(k,3.));D=vec4(d,a.w<.03?.150:a.w<.25?.088:.056);U=vec4(cross(si,d),time*(6.+4.*b.x)+b.y*60.);E=vec4(edge,smoothstep(.72,1.,sin(xs*1.15+g.y*6.-time*.55+e.x*1.6)),0.,0.);}`;
export const FAR_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;layout(location=0) in vec4 A;layout(location=1) in vec4 D;layout(location=2) in vec4 U;layout(location=3) in vec4 E;uniform sampler2D tm;uniform vec2 solid;uniform mat4 VP;uniform vec3 eye,bg,ink,mid,pale;uniform float px,as;out vec4 col;${SEA}
void main(){if(A.w<0.||D.w*px/length(A.xyz-eye)>=mix(solid.x,solid.y,fract(U.w*.159))){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 m=texelFetch(tm,ivec2(gl_VertexID,int(A.w)),0).xyz;float s=D.w,tl=.5-m.x;m.z+=.085*tl*tl*sin(m.x*6.+U.w);m*=s;m.y*=1.25;
  vec3 w=A.xyz+D.xyz*m.x+U.xyz*m.y+cross(D.xyz,U.xyz)*m.z;gl_Position=VP*vec4(w,1.);float dist=length(w-eye);
  vec3 base=sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid);float near=1.-smoothstep(8.,15.,dist);
  vec3 body=mix(mix(mix(mix(ink,mid,.45),base*.72,.35),mix(mid,bg,.45),1.-smoothstep(.35,.75,base.b)),pale,max(E.y*.75,m.y<-.01*s?.28:0.));
  col=vec4(mix(base,body,(.20+.48*near)*E.x),1.);gl_PointSize=clamp(px*s*.165/dist,1.,26.);
}`;
// 奥の群れの魚を、面で描く。形は SKIN の点の少ないほう、色は FAR_VS と同じ
export const FARS_VS = `#version 300 es
precision highp float;precision highp int;layout(location=0) in vec4 A0;layout(location=1) in vec4 D0;layout(location=2) in vec4 U0;layout(location=3) in vec4 E0;layout(location=4) in vec4 A1;layout(location=5) in vec4 D1;layout(location=6) in vec4 U1;layout(location=7) in vec4 E1;layout(location=8) in vec4 A2;layout(location=9) in vec4 D2;layout(location=10) in vec4 U2;layout(location=11) in vec4 E2;layout(location=13) in vec4 N;layout(location=14) in float who;uniform mat4 VP;uniform vec3 eye,bg,ink,mid,pale;uniform float px,as;uniform vec2 solid;out vec3 back_,belly_;out float s_;${SEA}
void main(){gl_Position=vec4(2.,2.,2.,1.);vec4 A=A0,D=D0,U=U0,E=E0;if(who>1.5){A=A2;D=D2;U=U2;E=E2;}else if(who>.5){A=A1;D=D1;U=U1;E=E1;}if(A.w<0.)return;float s=D.w,dist=length(A.xyz-eye);if(s*px/dist<mix(solid.x,solid.y,fract(U.w*.159)))return;
  float t=(.5-N.x)/.82,h=A.w<.5?.095:A.w<1.5?.185:.130,H=(.012+h*(t<.36?pow(max(0.,1.-pow(1.-t/.36,2.)),.6):1.-.86*pow((t-.36)/.64,1.4)))*1.25,tl=.5-N.x;
  vec3 W=cross(D.xyz,U.xyz),v=normalize(eye-A.xyz),e=normalize(cross(D.xyz,v)+1e-5);float eu=dot(e,U.xyz),ew=dot(e,W);if(eu<0.){e=-e;eu=-eu;ew=-ew;}
  vec3 w=A.xyz+D.xyz*N.x*s+W*.085*tl*tl*sin(N.x*6.+U.w)*s;w+=N.z>.5?U.xyz*N.w*(A.w<.5?1.:1.4)*1.25*s:e*length(vec2(H*eu,H*.5*ew))*N.y*s;gl_Position=VP*vec4(w,1.);
  vec3 base=sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid);float near=1.-smoothstep(8.,15.,dist),k=(.20+.48*near)*E.x;vec3 body=mix(mix(mix(ink,mid,.45),base*.72,.35),mix(mid,bg,.45),1.-smoothstep(.35,.75,base.b));
  back_=mix(base,mix(body,pale,E.y*.75),k);belly_=mix(base,mix(body,pale,max(E.y*.75,.28)),k);s_=N.z>.5?.6:N.y;}`;
export const FARS_FS = `#version 300 es
precision highp float;in vec3 back_,belly_;in float s_;out vec4 o;void main(){o=vec4(mix(belly_,back_,smoothstep(-.30,.0,s_)),1.);}`;
// 海に漂う粒。クジラが進むぶん後ろへ流れる
export const DUST_VS = `#version 300 es
precision highp float;precision highp int;uniform mat4 VP;uniform vec3 eye,mid,bg;uniform float travel,px,time;uniform vec2 fog;uniform float as;out vec4 col;${SEA}
float h(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){float i=float(gl_VertexID);vec3 r=vec3(h(i+.1),h(i+91.7),h(i+37.3));vec3 b=vec3(5.,3.4,4.2);
  vec3 p=vec3(fract(r.x-travel/b.x),fract(r.y+.01*sin(time*.3+i)),r.z)*b-b*.5;gl_Position=VP*vec4(p,1.);float d=length(p-eye);
  float a=smoothstep(.25,.7,d)*(1.-smoothstep(fog.y*.8,fog.y*1.6,d))*smoothstep(.5,.44,abs(p.x/b.x));vec3 b0=sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid);col=vec4(mix(b0,mix(mid,bg,light.z*.6),.55*a),1.);gl_PointSize=clamp(px*.0022*(1.+2.*h(i+5.))/max(d,.9),1.,6.)*step(.02,a);}`;

// 魚の型。横から見て魚に見えるよう、輪郭と背びれ尾びれに点を置く
export const TINY = 16, SAMPLE = 16000; // 小さい魚の点の数、前からの大きさの魚の割合、群れの密度を測るのに使う匹数
// 1匹分の粒。順番に足していっても、いつもむらなく散らばって見える並びにする。前から何個取っても同じ魚の形になるので、大きさごとに使い回す
let FULL = 12000; const RAW = 24000; const kept = [];
export function fishPoints(n, sp) { return (kept[sp] ||= evenly(rawPoints(RAW, sp))).subarray(0, n * 4); }
function evenly(a) {
  const n = a.length / 4, o = new Float32Array(FULL * 4), G = 40, grid = Array.from({ length: G * G }, () => []), cx = v => Math.min(G - 1, Math.max(0, Math.floor((v / 1.6 + .5) * G))), head = TINY + 2; let c = head;
  const add = (i, p) => { o.set(a.subarray(p * 4, p * 4 + 4), i * 4); grid[cx(a[p * 4]) * G + cx(a[p * 4 + 1])].push(i); };
  const far = (i, p) => { const x = a[p * 4], y = a[p * 4 + 1], z = a[p * 4 + 2]; let m = 9; const see = l => { for (const j of l) { const q = j * 4, dx = o[q] - x, dy = o[q + 1] - y, dz = (o[q + 2] - z) * 1.4, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; } };
    const r = Math.ceil(.9 / Math.sqrt(i) / (1.6 / G)); if (r > 8) grid.forEach(see); else { const gx = cx(x), gy = cx(y); for (let u = Math.max(0, gx - r); u <= Math.min(G - 1, gx + r); u++) for (let v = Math.max(0, gy - r); v <= Math.min(G - 1, gy + r); v++) see(grid[u * G + v]); } return m; };
  for (let i = 0; i < head; i++) add(i, i);
  for (let i = head; i < FULL; i++) { let b = c, bd = -1; if (i >= 2400 && c < n) { o.set(a.subarray(c * 4, c * 4 + 4), i * 4); c++; continue; } const t = i < 300 ? 14 : i < 2000 ? 5 : 2; for (let k = 0; k < t; k++) { const p = c < n ? c++ : head + (i * 7919 + k * 104729) % (n - head), d = far(i, p); if (d > bd) { bd = d; b = p; } } add(i, b); }
  return o;
}
function rawPoints(n, sp) {
  if (sp > 3) { let s = 11 + sp * 101; return new Float32Array(drawnPoints(sp - 4, n, TINY, () => (s = (s * 16807) % 2147483647) / 2147483647).flat()); }
  let s = 11 + sp * 101; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, out = [], put = (x, y, z, ty, k) => out.push([x, y, z, ty * 4 + 1 + Math.max(-1, Math.min(1, k))]);
  if (sp === 3) {                                                                                  // マンタ。ひれは z に広がる
    const lead = u => .36 - .10 * u - .52 * Math.pow(u, 2.1), back = u => -.20 + .10 * Math.sin(u * 2.4) - .10 * Math.pow(u, 3), ray = (u, v, side) => { const a = Math.abs(u), x = lead(a) + (back(a) - lead(a)) * v, th = .075 * (1 - Math.pow(a, .8)) * Math.sin(Math.min(1, v * 1.15 + .04) * 2.9); put(x, side * th, u * .74, 0, side * .8); };
    for (let i = 0; i < 12; i++) ray(((i * .61803 + .1) % 1) * 1.8 - .9, .15 + .7 * ((i * .37) % 1), i % 2 ? 1 : -1); for (let i = 0; i < 4; i++) put(-.26 - .09 * i, .01, 0, 2, 0);
    put(.30, .02, .16, 1, 1); put(.30, .02, -.16, 1, 1); while (out.length < n) { const v = r(); if (v < .05) put(-.22 - .45 * r(), .01, 0, 2, 0); else if (v < .09) put(.34 + .12 * r(), -.01 - .02 * r(), (r() < .5 ? 1 : -1) * (.10 + .03 * r()), 0, .8); else { const u = r() * 2 - 1; if (r() < .25 + .75 * (1 - Math.abs(u) * .75)) ray(u, r(), r() < .55 ? 1 : -1); } }
  } else { const F = KIND[sp], h = F.h, [ta, tl, cut] = F.tail, x0 = -.32;
    const body = (x, u, sd) => put(x, u * h(x), Math.sqrt(Math.max(0, 1 - u * u)) * h(x) * F.thick * sd, 0, u), tail = (a, b) => put(x0 + .03 - tl * b * (1 - cut + cut * Math.abs(a) * 1.35), a * ta * b, 0, 2, a), fin = (x, y) => put(x, y, 0, 2, y > 0 ? .9 : -.5);
    for (let i = 0; i < 12; i++) body(.46 - .068 * i, [.15, -.65, .75, -.1, -.85, .5, -.4, .85, .1, -.7, .6, -.2][i], i % 4 < 2 ? 1 : -1); for (const [a, b] of [[.35, .45], [-.35, .45], [.95, 1], [-.95, 1]]) tail(a, b); // 先頭の16点だけで小さい魚になる
    for (const sd of [1, -1]) put(.372, h(.372) * .22, sd * h(.372) * F.thick, 1, -1);
    while (out.length < n) { const v = r(); if (v < .17) tail(r() * 2 - 1, Math.sqrt(r()));
      else if (v < .27) { const a = r(), hh = sp === 1 ? .075 * (1 - .4 * a) : .10 * Math.pow(1 - a, 2.2); const x = .16 - (sp === 1 ? .36 : .13) * a - (sp === 1 ? 0 : .05 * r()); fin(x, h(x) + hh * r()); }                                         // 背びれ
      else if (v < .32) { const a = r(), x = -.10 - .14 * a; fin(x, -h(x) - (sp === 2 ? .09 : .05) * (1 - a) * r()); }
      else if (v < .36) { const a = r(), sd = r() < .5 ? 1 : -1; put(.18 - .16 * a, -.35 * h(.15) - .05 * a, sd * (h(.15) * F.thick + .09 * a * r()), 2, 0); }                      // 胸びれ
      else { let x, k = 0; do { x = .5 - .82 * r(); } while (r() * h(.2) > h(x) && ++k < 50); body(x, Math.sin((r() - .5) * 3.1416), r() < .5 ? 1 : -1); } } }
  const e = out.splice(0, TINY), eyes = out.splice(0, 2); for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return new Float32Array([...e, ...eyes, ...out].slice(0, n).flat());
}
// 始まりの行き先を決める。字の中の左右と上下の順番を保ったまま、クジラの体へ割り当てるので、道が交差しない
// 群れの分け方、回り込む向き、泳ぎ出す順番は、開くたびに変わる。dots: letters の点、cam: 始まりのカメラ、sign: 字の置き場所
export function opening(n, dots, cam, sign, line, R = Math.random) {
  const at = i => ((i * 40503) & 131071) * 4, dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], goal = new Float32Array(n * 4), px = new Float32Array(n), py = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n), part = new Uint8Array(n), rest = new Float32Array(n * 3), aim = new Float32Array(24);
  const wide = (A, t) => { let i = 0; while (i < K - 2 && t > T[i + 1]) i++; return A[i] + (A[i + 1] - A[i]) * (t - T[i]) / (T[i + 1] - T[i]); };
  for (let i = 0; i < n; i++) { const o = i * 4, u = R(), a = R(), b = R(); let q, k = u < PARTS[0] ? 0 : u < PARTS[0] + PARTS[1] ? 1 : u < 1 - PARTS[3] ? 2 : 3; part[i] = k;
    if (k === 0) { let c = 0; while (c < 15 && a > CDF[c + 1]) c++; const t = (c + (a - CDF[c]) / (CDF[c + 1] - CDF[c])) / 16, th = b * 6.2832, d = 1 - .02 - .22 * R() ** 3, y = Math.cos(th) * wide(Math.cos(th) > 0 ? TOP : BOT, t) * d; q = [1 - 2 * t, y, Math.sin(th) * wide(WID, t) * d]; goal.set(q, o); }
    else { goal[o] = a; goal[o + 1] = b; if (k === 1) { const s = b * 2 - 1, m = Math.abs(s) ** 1.12; q = [-.865 - .285 * m ** 1.35 - (.25 * (1 - m ** 1.9) + .018) * (.04 + .92 * a), .035 + .06 * m, Math.sign(s) * m * .45]; } else { const c = b ** 1.18, sd = k === 2 ? 1 : -1; q = [.40 - .34 * c + (a - .5) * .1, -.135 - .43 * c, sd * (.165 + .47 * c)]; } }
    rest.set(q, i * 3); px[i] = dot3(q, cam.x); py[i] = dot3(q, cam.y); gx[i] = dots[at(i)]; gy[i] = dots[at(i) + 1]; }
  // 左から順に細い列へ分け、列の中は上から順に組にする
  const sort = (v, l) => { const key = new Float64Array(l.length); for (let i = 0; i < l.length; i++) key[i] = Math.floor((v[l[i]] + 16) * 65536) * 131072 + l[i]; key.sort(); for (let i = 0; i < l.length; i++) l[i] = key[i] % 131072; return l; };
  const all = () => Int32Array.from({ length: n }, (_, i) => i), from = sort(gx, all()), to = sort(px, all()), C = 56, out = new Float32Array(n * 4), size = Math.ceil(n / C);
  // 群れの中心を、字の中から離れた所どうしになるように選ぶ
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (let i = 0; i < n; i += 7) { x0 = Math.min(x0, gx[i]); x1 = Math.max(x1, gx[i]); y0 = Math.min(y0, gy[i]); y1 = Math.max(y1, gy[i]); }
  const many = 5 + Math.floor(R() * 3), mid = []; while (mid.length < many) { let b = 0, bd = -1; for (let j = 0; j < 14; j++) { const i = Math.floor(R() * n), d = Math.min(9, ...mid.map(m => (gx[m] - gx[i]) ** 2 + (gy[m] - gy[i]) ** 2)) * (.6 + .8 * R()); if (d > bd) { bd = d; b = i; } } mid.push(b); }
  const f1 = 2 + R() * 3, f2 = R() * 9, box = mid.map(() => [9, -9, 0, 0, 0]), team = new Uint8Array(n), span = Math.max(x1 - x0, y1 - y0);
  for (let i = 0; i < n; i++) { const x = gx[i] + span * (.035 * Math.sin(gy[i] * f1 * 3 + f2) + .05 * (R() + R() - 1)), y = gy[i] + span * (.035 * Math.sin(gx[i] * f1 * 2.6 + f2 * 2) + .05 * (R() + R() - 1)); let b = 0, bd = 1e9; for (let k = 0; k < many; k++) { const m = mid[k], d = (gx[m] - x) ** 2 + (gy[m] - y) ** 2; if (d < bd) { bd = d; b = k; } } team[i] = b; const q = box[b]; q[0] = Math.min(q[0], gx[i]); q[1] = Math.max(q[1], gx[i]); q[2] += gx[i]; q[3] += gy[i]; q[4]++; }
  for (let c = 0; c < C; c++) { const a = c * size, b = Math.min(n, a + size); if (a >= b) break; const l = sort(gy, from.slice(a, b)), m = sort(py, to.slice(a, b)); for (let j = 0; j < l.length; j++) { const i = l[j], g = m[j], o = i * 4, k = team[i], q = box[k]; for (let e = 0; e < 3; e++) aim[k * 3 + e] += rest[g * 3 + e] / q[4]; let p = part[g]; out.set(goal.subarray(g * 4, g * 4 + 3), o); if (p && i < ONLY + SEATS.length) { p = 0; out.set([.3 - .6 * R(), -.05, .08 - .16 * R()], o); }
    out[o + 3] = p + 4 * k + Math.min(.98, .82 * (q[1] - gx[i]) / Math.max(1e-3, q[1] - q[0]) + .14 * R()); } }
  // 群れごとの列の場所。クジラのまわりを等分した向きに1つずつ置くので、重ならない。x は、入る体の場所より少し後ろ
  const arc = new Float32Array(32), home = new Float32Array(32), from_ = new Float32Array(24), turn = R() * 6.2832, side = R() < .5 ? 1 : -1, step = many === 5 ? 2 : many === 6 ? 5 : 3;
  box.map((q, k) => [aim[k * 3], k]).sort((a, b) => a[0] - b[0]).forEach(([ax, k], j) => { const q = box[k], X = q[2] / Math.max(1, q[4]), Y = q[3] / Math.max(1, q[4]), th = turn + side * (j * step % many + (R() - .5) * .35) * 6.2832 / many, rad = .85 + .3 * R();
    const hy = Math.sin(th) * .60 * rad, hz = Math.cos(th) * .72 * rad + .10; home.set([Math.max(-.78, ax - .34 - .25 * R()), aim[k * 3 + 1] * .5 + hy, hz, 3.7 + R() * .7], k * 4); arc.set([0, hy * .5, hz * .5], k * 4);
    for (let e = 0; e < 3; e++) from_[k * 3 + e] = sign[0][e] + sign[1][e] * X + sign[2][e] * Y; arc[k * 4 + 3] = 1.4 + 1.7 * Math.min(1, Math.max(0, X * line[0] + Y * line[1] + line[2])) + .25 + R() * .4; });
  return { goal: out, arc, home, aim: from_ };
}
export function seedFish(n) {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const P = new Float32Array(n * 4), V = new Float32Array(n * 4), S = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const u = r(); let part = u < PARTS[0] ? 0 : u < PARTS[0] + PARTS[1] ? 1 : u < 1 - PARTS[3] ? 2 : 3; if (i < ONLY + SEATS.length) part = 0;
    P.set([(r() * 2 - 1) * 1.2, (r() * 2 - 1) * .5, (r() * 2 - 1) * .6, .3], i * 4); V.set([.05, 0, 0, part], i * 4); S.set([r(), r(), r(), r()], i * 4); }
  SEATS.slice(0, 4).forEach((_, j) => S.set([.407 - .1887 * (j % 3), .2 + .2 * j, .15 + .25 * j, .5], (ONLY + j) * 4));
  return { P, V, S };
}

// ---- 1コマぶんの値。ここだけで揺らぎとカメラが決まる ----
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const FOV = .56;
const EDGE = [[1.04, 0, 0], [-1.04, .16, .42], [-1.04, -.08, -.42], [.12, -.34, .52], [.12, -.34, -.52]];     // 頭、尾びれ、胸びれの先。これが収まるように距離を決める
// カメラの初めの向き。向きの決め方は drift.js
export const FRONT = { yaw: .30, pit: .18, roll: .30 };
// near: 0 は遠くから1頭、.5 は体のそば、1 は体のすぐ横。向きは ang だけで決まり、near は距離と、見つめる所だけを変える
export function camera(t, w, h, ang = FRONT, near = 0) {
  const as = w / h, c = farCamera(t, h, as, ang); if (near <= 0) return c;
  const z = c.z, a = (1 - near) * (1 - near), b = 2 * near * (1 - near), e = near * near;
  // 体の、カメラのほうへのふくらみ。頭の正面からでも真上からでも、体に入り込まない距離を取る
  const out = Math.hypot(1.0 * z[0], .30 * z[1], .42 * z[2]), side = 1 - Math.abs(z[0]), mid = [.28 * side, -.04, .04], end = [.34 * side, -.06, .10 * z[2]];
  const at = c.at.map((v, i) => v * a + mid[i] * b + end[i] * e + near * [.05, .03, .02][i] * Math.sin(t * [.17, .23, .19][i] + i)), D = Math.exp(Math.log(c.D) * a + Math.log(out + .85) * b + Math.log(out + .52) * e);
  const v = view(at.map((q, i) => q + z[i] * D), at, c.y, h, as, D); v.fog = [D * (1 - .25 * near) - .20 * (1 - near), D + 1.55 - .75 * near]; return v;
}
// 離れた所のカメラ。どの向きからでも、頭、尾びれ、胸びれの先が画面に収まる距離を選ぶ。横長の画面では、まわりに海を残す
function farCamera(t, h, as, ang) {
  const tall = 1 - ss(.7, 1.3, as), a = ang.yaw + .06 * Math.sin(t * .13 + 1), b = ang.pit + .04 * Math.sin(t * .071 + 2), flip = Math.max(-1, Math.min(1, Math.cos(a) * 2));      // flip: 反対側から見る時は、傾きも左右を入れ替える
  const g = (ang.roll * (.25 + .75 * tall) - .16 * (1 - tall)) * flip + .04 * Math.sin(t * .19);
  const z = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], x0 = nrm(cross([0, 1, 0], z)), y0 = cross(z, x0), up = y0.map((v, i) => v * Math.cos(g) + x0[i] * Math.sin(g)), x = nrm(cross(up, z)), y = cross(z, x), T = Math.tan(FOV / 2), st = Math.sin(t * BEAT + 2.2);
  const soft = l => Math.log(l.reduce((s, v) => s + Math.exp(v * 9), 0)) / 9, D0 = 2.9 / Math.min(1, as), near = EDGE.map(p => D0 / (D0 - dot(p, z))), px = EDGE.map((p, i) => dot(p, x) * near[i]), hi = soft(px), lo = -soft(px.map(v => -v)), py = EDGE.map((p, i) => dot(p, y) * near[i]), top = soft(py), low = -soft(py.map(v => -v));
  const fx = (hi - lo) / 2 / (T * as), fy = (top - low) / 2 / T, D = tall * Math.max(3.6, fx * 1.07 + .40) + (1 - tall) * Math.max(3.5, fx * 1.62 + .45, fy * 1.35 + .45), cx = (hi + lo) / 2 + .03 * Math.sin(t * .21) - .022 * st * x[0], cy = (top + low) / 2 * .8 - D * T * .02 + .03 * Math.sin(t * .27);
  const at = [0, 1, 2].map(i => x[i] * cx + y[i] * cy);
  return view(at.map((v, i) => v + z[i] * D), at, y, h, as, D);
}
function view(eye, at, up, h, as, D) {
  const z = nrm(sub(eye, at)), x = nrm(cross(up, z)), y = cross(z, x);
  const Vw = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
  const f = 1 / Math.tan(FOV / 2), n = .05, r = 30, Pj = [f / as, 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0];
  return { VP: mul(Pj, Vw), eye, at, D, x, y, z, as, fog: [D - .20, D + 1.55], px: h * f / 2 };
}

export const fishSize = n => .062 * Math.pow(60000 / Math.min(n, 60000), .4);                 // 魚が少ない時は、すき間が空かないよう少し大きく
                                          // 大きい魚の割合と、大きい魚だけに足す粒の数

// ---- 魚の分裂と合体 ----
// 粒の束の数はずっと同じ。魚は束を1、4、10、25個のどれかだけ持ち、大きさが決まる。
// 泳ぎ手(計算の中の1匹)には、束を持たない空きもある。分かれる時は近くの空きへ束を配り、合わさる時は近くの魚の束を1匹に集める
export const SZ = [1, 4, 10, 25], PER = 1.18, CHUNK = 8000, SPAN = 7;
// 大きい魚の粒を、体の場所ごとに c 組へ分ける。1組が、ばらけた時のいわし1匹になる。各組の先頭は、その組のまん中の粒
export function pieces(sp, c, each) {
  const p = fishPoints(c * each, sp); if (c === 1) return p; const cols = c === 4 ? 2 : 5, rows = c / cols, wide = rows * each, id = Array.from({ length: c * each }, (_, i) => i).sort((a, b) => p[a * 4] - p[b * 4]), o = new Float32Array(c * each * 4); let k = 0;
  for (let u = 0; u < cols; u++) { const l = id.slice(u * wide, (u + 1) * wide).sort((a, b) => p[a * 4 + 1] - p[b * 4 + 1]); for (let v = 0; v < rows; v++) { const g = l.slice(v * each, (v + 1) * each).sort((a, b) => a - b), m = [0, 1, 2].map(e => g.reduce((s, i) => s + p[i * 4 + e], 0) / each); let b = 0, bd = 9; g.forEach((i, n) => { const d = (p[i * 4] - m[0]) ** 2 + (p[i * 4 + 1] - m[1]) ** 2 + (p[i * 4 + 2] - m[2]) ** 2; if (d < bd) { bd = d; b = n; } }); g.unshift(...g.splice(b, 1));
    for (const i of g) o.set(p.subarray(i * 4, i * 4 + 4), k++ * 4); } } return o;
}
const lay = (det, from, len) => { const row = 40 * len, o = new Float32Array((from ? 1024 * Math.ceil(row * KINDS / 1024) : 1024 * KINDS) * 4); for (let sp = 0; sp < KINDS; sp++) { let k = from ? sp * row : sp * 1024; for (const c of SZ) { const p = cut(sp, c, TINY + det); for (let b = 0; b < c; b++) { o.set(p.subarray((b * (TINY + det) + from) * 4, (b * (TINY + det) + from + len) * 4), k * 4); k += len; } } } return o; };
const cuts = new Map(), cut = (sp, c, e) => { const k = sp * 100 + c; if (!cuts.has(k)) cuts.set(k, pieces(sp, c, e)); return cuts.get(k); };
// 1組16個のもとの粒と、近くの魚にだけ足す det 個の細かい粒。足しても重ならず、同じ魚が細かくなる
export const fishModels = det => lay(det, 0, TINY);
export const fineModels = det => lay(det, TINY, det);
export function shoal(max, HERO) {
  const R = new Float32Array(Math.ceil(max * PER) * 4), held = new Array(max).fill(null), kind = new Int8Array(max), busy = new Float64Array(max), cnt = [0, 0, 0, 0];
  const code = (s, k, j) => s * 128 + k * 32 + j;
  const give = (s, k, list, t, d) => { held[s] = list; kind[s] = k; cnt[k]++; busy[s] = t + d + .4; list.forEach((p, j) => { const i = p * 4; R[i] = R[i + 1]; R[i + 1] = code(s, k, j); R[i + 2] = t + d * .2857 * Math.random(); R[i + 3] = d * .7143; wake(p); }); };
  const take = (s, t) => { const l = held[s]; held[s] = null; cnt[kind[s]]--; busy[s] = t + SPAN * 1.3 + .4; return l; };
  let N = 0, Q = 0, want = { share: [0, .17, .10, .11] }, rush = 0;
  // 大きさの組ごとの、目ざす数。big: 大きい魚の割合(0〜1)。大きい魚を合わせても、群れの9割まで
  const aim = big => { const w = want.share.map((v, k) => v * (1 + [0, .1, 1.5, 1.9][k] * big)), z = Math.min(1, .9 / (w[1] + w[2] + w[3] || 1)); return w.map((v, k) => k ? Math.round(Q * v * z / SZ[k]) + SEATS.filter(q => q[2] === k).length : 0); };
  const NX = 32, NY = 20, NZ = 20, head = new Int32Array(NX * NY * NZ + 1), cell = new Int32Array(CHUNK), item = new Int32Array(CHUNK), src = new Int32Array(CHUNK), low = new Int32Array(CHUNK);
  // 組み変わりの途中の束の番号。live は、終わった束を外しながら、残りを順に渡す
  const act = new Int32Array(R.length / 4), on = new Uint8Array(R.length / 4); let acts = 0; const wake = p => { if (!on[p]) { on[p] = 1; act[acts++] = p; } };
  const pace = n => { let s = 7919; while (n % s === 0) s += 2; return s; };
  const live = (t, f) => { let k = 0; for (let i = 0; i < acts; i++) { const p = act[i]; if (p >= Q || t > R[p * 4 + 2] + R[p * 4 + 3]) { on[p] = 0; continue; } act[k++] = p; f(p); } acts = k; };
  return { R, cnt, live, set want(v) { want = v; if (Q) rush = 12; }, star: i => i * pace(N) % N, get fish() { return cnt[0] + cnt[1] + cnt[2] + cnt[3]; },
    fit(n) { N = n; Q = Math.round(n * PER); const goals = aim(0); held.fill(null); busy.fill(0); cnt.fill(0); let p = 0, f = 0, step = 7919, hero = 0; while (n % step === 0) step += 2; const add = k => { const l = []; for (let j = 0; j < SZ[k]; j++) l.push(p++); let s = f++ * step % n; while (held[s]) s = f++ * step % n; if (hero) s = hero--; give(s, k, l, -99, SPAN); for (const q of l) R[q * 4] = R[q * 4 + 1]; };
      for (let i = 1; i < ONLY + SEATS.length; i++) { hero = i; add(i < ONLY ? 3 : SEATS[i - ONLY][2]); busy[i] = 1e12; } hero = 0; f = 0; for (let k = 3; k; k--) for (let i = goals[k] - cnt[k]; i > 0; i--) add(k); while (p < Q) add(0); return Q; },
    // 泳ぎ手が n 匹に減る分だけ、その魚の束を抜き、空いた番号へ後ろの束を詰める
    trim(n) { if (n >= N) return Q; const gone = []; for (let s = n; s < N; s++) { if (held[s]) { cnt[kind[s]]--; for (const p of held[s]) gone.push(p); held[s] = null; } busy[s] = Infinity; }
      const dead = new Set(gone), lim = n * 128; let q = Q - 1; for (const p of gone.sort((a, b) => a - b)) { while (q > p && dead.has(q)) q--; if (q <= p) break; const c = R[q * 4 + 1], l = held[c >> 7]; for (let e = 0; e < 4; e++) R[p * 4 + e] = R[q * 4 + e]; if (on[q]) wake(p); if (l) l[l.indexOf(q)] = p; q--; }
      Q -= gone.length; N = n; for (let i = 0; i < Q * 4; i += 4) if (R[i] >= lim) R[i] = R[i + 1]; return Q; },
    // d: 泳ぎ手 [from, from+count) の位置(前半)と速さ(後半)
    mix(d, id, count, t, dt, rate, k, big_) { const v = count * 4, near = (c, r, ok) => { const l = [], p = c * 4, x = cx(d[p]), y = cy(d[p + 1]), z = cz(d[p + 2]), o = Math.floor(Math.random() * 27);
          for (let a = 0; a < 27 && l.length < 40; a++) { const e = (o + a * 7) % 27, X_ = x + e % 3 - 1, Y_ = y + Math.floor(e / 3) % 3 - 1, Z_ = z + Math.floor(e / 9) - 1; if (X_ < 0 || Y_ < 0 || Z_ < 0 || X_ >= NX || Y_ >= NY || Z_ >= NZ) continue;
            const w = (Z_ * NY + Y_) * NX + X_, from = head[w], m = head[w + 1] - from; for (let j = 0, i = Math.floor(Math.random() * m); j < m && l.length < 40; j++, i = i + 1 === m ? 0 : i + 1) { const n = item[from + i], q = n * 4; if (n === c || busy[id[n]] > t || !ok(id[n])) continue; const X = d[q] - d[p], Y = d[q + 1] - d[p + 1], Z = d[q + 2] - d[p + 2]; if (X * X + Y * Y + Z * Z > r * r) continue;
              const A = d[v + q] - d[v + p], B = d[v + q + 1] - d[v + p + 1], C = d[v + q + 2] - d[v + p + 2]; if (A * A + B * B + C * C > .035 || (d[v + q + 3] >= 4) !== (d[v + p + 3] >= 4) ) continue; l.push(id[n]); } } return l; };
      // 近くの泳ぎ手をすぐ探せるよう、場所のマス目ごとに番号を並べておく。1マスは、探す範囲のうち広い方の長さ
      const h = 1 / (.10 + .03 * k), at = n => v => { const i = Math.floor(v * h + n / 2); return i < 0 ? 0 : i >= n ? n - 1 : i; }, cx = at(NX), cy = at(NY), cz = at(NZ); head.fill(0); let srcs = 0, lows = 0;
      // 相手になれる泳ぎ手(空いている席と、小さい魚)だけを並べる
      for (let i = 0; i < count; i++) { const s = id[i], q = i * 4; cell[i] = -1; if (busy[s] > t || d[v + q + 3] >= 5) continue; if (held[s]) { if (kind[s] === k) src[srcs++] = i; if (kind[s] >= k) continue; low[lows++] = i; } head[cell[i] = (cz(d[q + 2]) * NY + cy(d[q + 1])) * NX + cx(d[q])]++; }
      for (let i = 0, a = 0; i <= NX * NY * NZ; i++) { a += head[i]; head[i] = a; } for (let i = count; i--;) if (cell[i] >= 0) item[--head[cell[i]]] = i;
      // 大きい魚が集まる場所と、細かくほどける場所を、群れの中でゆっくり動かす。0なら細かく、1なら大きく
      const big = c => { const x = d[c * 4], y = d[c * 4 + 1], z = d[c * 4 + 2], f = Math.sin(x * 3.1 - t * .23 + 1.7 * Math.sin(z * 2.3 + t * .11)) + Math.sin(y * 5.3 + x * 1.9 + t * .17 + 2); return Math.min(.97, Math.max(.03, .5 + .55 * f)); };
      // want: 3 今の大きさの魚、2 それより小さい魚。先に集めておいた番号の中から選ぶ
      const pick = (want, up) => { const l = want === 3 ? src : low, m = want === 3 ? srcs : lows; if (m) for (let i = 0; i < 900; i++) { if (Math.random() * count >= m) continue; const c = l[Math.floor(Math.random() * m)], s = id[c]; if (busy[s] <= t && held[s] && (want === 3 ? kind[s] === k : kind[s] < k) && (big(c) > Math.random()) === up) return c; } return -1; };
      const times = x => Math.floor(x) + (Math.random() < x % 1 ? 1 : 0), len = () => SPAN * (.8 + Math.random() * .5);
      { if (k === 3) rush = Math.max(0, rush - dt); const goal = Math.max(1, aim(big_)[k] * (1 + .35 * Math.sin(t * .11 + k * 2.1))), base = Math.max(goal, cnt[k] * .5) * dt * Math.max(rate, rush > 0 ? 1.6 : 0) / [0, 34, 26, 20][k], lean = cnt[k] / goal;      // 多い大きさは分かれやすく、少ない大きさは集まりやすい
        for (let i = times(base * Math.min(3, lean * lean)); i > 0; i--) { const c = pick(3, false); if (c < 0) break; const s = id[c], idle = x => !held[x]; let seats = near(c, .05 + .02 * k, idle); if (seats.length < SZ[k] - 1) seats = near(c, .10 + .03 * k, idle); seats.unshift(s);
          const part = [SZ[k], 0, 0], num = () => part[0] + part[1] + part[2]; if (k > 1 && Math.random() < .4) { part[0] -= 4; part[1]++; } while (num() > seats.length && part[0] >= 4) { part[0] -= 4; part[1]++; } while (k > 2 && num() > seats.length && part[1] >= 2 && part[0] >= 2) { part[1] -= 2; part[0] -= 2; part[2]++; } if (num() > seats.length || num() < 2) continue;
          const l = take(s, t), dd = len(); let z = 0; for (let e = 2; e >= 0; e--) for (let g = part[e]; g > 0; g--) give(seats[z++], e, l.splice(0, SZ[e]), t, dd); }
        for (let i = times(base * Math.min(3, 1 / Math.max(lean * lean, .1))); i > 0; i--) { const c = pick(2, true); if (c < 0) break; const s = id[c], set = [s]; let sum = SZ[kind[s]]; for (const m of [.05 + .02 * k, .10 + .03 * k]) for (const x of sum === SZ[k] ? [] : near(c, m, x => held[x] && kind[x] < k)) if (sum + SZ[kind[x]] <= SZ[k] && !set.includes(x)) { set.push(x); sum += SZ[kind[x]]; if (sum === SZ[k]) break; }
          if (sum !== SZ[k]) continue; const l = set.flatMap(x => take(x, t)); give(s, k, l, t, len()); } } } };
}
