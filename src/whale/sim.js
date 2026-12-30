// 魚の群れが泳いだ結果としてクジラになる。計算は全部GPU(WebGL2のtransform feedback)。
// 座標はクジラと一緒に進む箱の中。頭が+x、上が+y。
import { DRAWN, HX, drawnPoints } from './fish.js';
export { sheetOf } from './fish.js';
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
float goAt(vec2 q,float r){vec2 a=q*7.3;float n=sin(a.x+1.7*sin(a.y*.8+1.))+sin(a.y*1.3+1.4*sin(a.x*1.1+2.));return 1.1+3.3*clamp(dot(q,line.xy)+line.z,0.,1.)+.26*(n+2.)*.5+.34*r;}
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
uniform sampler2D grid,cnt;uniform float time,dt,hold,rho0;uniform vec4 want;uniform float cdf[17];uniform vec3 ro,rd;uniform float push,flow,live;uniform vec4 foc; // live: 自由に動き回っている魚の割合。残りは形をきれいに作って泳ぐ。foc: カメラが寄っている所と、そこをほどく強さ
out vec4 oP;out vec4 oV;${BODY}${GRID}${NOISE}${NAME}${TURNS}
${STREAM}uniform vec4 evt,evk;uniform float leave;uniform vec3 mid_,cz; // evt: 離れる所の中心と広さ。evk: 帯の番号、離れる強さ、入る強さ、入ってくる場所
vec4 slice(vec2 xy,int z){z=clamp(z,0,GN.z-1);vec2 o=vec2(z%GC.x,z/GC.x)*vec2(GN.xy);xy=clamp(xy,vec2(.5),vec2(GN.xy)-.5);return textureLod(grid,(o+xy)/vec2(GN.xy*GC),0.);}
vec4 cell(vec3 c){float z=c.z-.5;int i=int(floor(z));return mix(slice(c.xy,i),slice(c.xy,i+1),z-floor(z));}
vec3 cn(int k){return texelFetch(cnt,ivec2(k,0),0).rgb+texelFetch(cnt,ivec2(k,1),0).rgb+texelFetch(cnt,ivec2(k,2),0).rgb+texelFetch(cnt,ivec2(k,3),0).rgb;}
// 体に入ると0から1へ、離れると1から0へ、1.5秒ほどかけて進む。to が負なら今のまま。P.w の32の位に、64段で持つ
float split(float w,float to,float r){float j=floor(w/32.);if(to<0.)return j;float s=floor(dt*42.+r);return to>.5?min(j+s,63.):max(j-s,0.);}
void main(){
  gl_Position=vec4(0.);
  if(intro<INTRO){vec2 g=mark(seat(gl_VertexID)).xy;if(intro<goAt(g,h4(float(gl_VertexID)+.5).w)){vec3 at0=gc+gx*g.x+gy*g.y;
    oP=vec4(at0,P.w);oV=vec4(0.,0.,0.,floor(V.w)+.22+.50*smoothstep(.25,.75,vn(at0*2.9+4.)));return;}}
  vec3 p=P.xyz,v=V.xyz;int part=int(floor(V.w));
  // 奥の群れと行き来する魚。5 帯へ向かう、6 見えない所で待つ、7 帯から来る。小数部に、帯の番号と、その段の進み具合を持つ
  if(part>4){float q=fract(V.w)*22.5,k=floor(q),life=q-k,edge,drift;vec3 off=(S.zxy-.5)*vec3(1.2,.8,.8);vec3 fl=abc(p*1.3+vec3(0.,time*.2,S.y))*.10;float go=float(part);
    if(part==5){life+=dt/(8.+2.5*S.x);vec3 to=bandAt(k,p.x-.5,cz,mid_,edge,drift)+off*vec3(0.,1.,1.)-p;float d=length(to),n=smoothstep(1.8,.2,d);vec3 w=mix(to/max(d,.1)*(.75+.95*S.y*S.y+.25*S.z)+fl,vec3(-drift,0.,0.)+to*.7,n);v+=(w-v)*min(1.,dt*1.5);p+=v*dt;if(edge<.05)life+=dt*.6;if(life>=.985){go=6.;life=0.;}}
    else if(part==6){life=0.;if(evk.z>0.&&h31(vec3(S.x*91.,S.y*57.,floor(time*20.)))<dt*evk.z){go=7.;k=evk.x;p=bandAt(k,evk.w+(S.x-.5)*2.6,cz,mid_,edge,drift)+off;v=vec3(-drift,0.,0.);}}
    else{life=min(life+dt*.20,.98);bandAt(k,p.x,cz,mid_,edge,drift);vec3 to=vec3((S.y-.45)*1.3,0.,0.)-p;float d=length(to),a=smoothstep(.18,.32,life-.58*S.w);vec3 w=mix(vec3(-drift,0.,0.),to/max(d,.1)*(1.10+.30*S.z)+cross(to/max(d,.1),vec3(0.,.35,.6)-S.xyz*.3)*.35+fl,a);v+=(w-v)*min(1.,dt*1.3);p+=v*dt;
      if(d<1.9&&sdf(p,0,time)<.34){oP=vec4(p,P.w);oV=vec4(v,.40);return;}}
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
  tone=mix(fract(P.w),tone,1.-exp(-dt*mix(7.,2.2,lv)));shade=mix(.5,shade,smoothstep(.16,.03,sd));
  // 体に合流した魚は、ばらけて一番小さい魚になる。大きい魚のヒレが体から突き出ないように
  oP=vec4(p,clamp(tone,0.,.98)+floor(shade*31.+.5)+32.*split(P.w,sd<.075&&away<.6?1.:sd>.125?0.:-1.,h31(S.xyz*311.+floor(time*60.)*.13)));oV=vec4(v,float(core&&part==0?4:part)+away);
  // 選ばれた所の魚が、まとまって奥の帯へ向かう。すでに体の外にいる魚は、広めに拾う
  if(evk.y>0.&&gl_VertexID>=27){float d=distance(p,evt.xyz);if(d<(sd>.06?evt.w*2.2:evt.w)&&fract(dice*37.1+S.y)<dt*evk.y)oV=vec4(v,5.+(evk.x+.02)/22.5);}}`.replace('INTRO', '8.');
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
// 同じ束を、近くの魚だけ DET 個の細かい粒でもう一度描く(fine)。寄るほど、同じ魚が細かく見える。dense: 1束あたりの細かい粒の数(離れた所、近い所)と、その境の距離
// 魚の種類。0 いわし、1 たい、2 まぐろ、3 マンタ、4 からは fish.js の絵の順
export const KINDS = 4 + DRAWN.length;
// 大きさごとの、種類の割合。[種類, 割合]
const MIX = [
  [[0, 76], [9, 8], [2, 7], [1, 6], [8, 3]],
  [[0, 37], [1, 17], [9, 15], [2, 13], [8, 11], [6, 7]],
  [[2, 25], [1, 21], [6, 14], [5, 13], [8, 8], [4, 8], [0, 8]],
  [[2, 33], [4, 22], [5, 19], [1, 16], [6, 6]]];
// 数を決めてある魚。まんぼう1匹、マンタ20匹。泳ぎ手の番号 ONLY から順に持たせ、分かれも集まりもしない。先頭の4匹は、寄った時にカメラの近くへ来る
export const ONLY = 6, FEW = [7, ...Array(20).fill(3)];
const choose = l => { const all = l.reduce((a, v) => a + v[1], 0); let c = 0, s = ''; l.slice(0, -1).forEach(([k, w]) => { c += w; s += `r<${(c / all).toFixed(4)}?${k}:`; }); return s + l[l.length - 1][0]; };
const HYS = `const float HY[${DRAWN.length}]=float[](${DRAWN.map(f => f.hy.toFixed(3)).join(',')});`, BIGS = `const float BG[${KINDS}]=float[](1.,1.,1.,1.,${DRAWN.map(f => f.size.toFixed(3)).join(',')});`;
const SCHOOL = `${HYS}${BIGS}uniform sampler2D tp,tv,tm,tf;uniform int fine,heroes,DET;uniform vec3 dense;uniform float wide;uniform float each,veil,grow,reach,melt;uniform mat4 VP;uniform vec3 eye;uniform float time,sz,px,cruise;uniform vec2 fog;uniform vec3 bg,ink,mid,pale,hero,word;uniform float as;
${SEA}
vec4 at(sampler2D t,int k){return texelFetch(t,ivec2(k&511,k>>9),0);}
${NAME}${TURNS}
struct Fish{vec3 p,c,d,u,w;vec4 S,M;float tone,sh,s,core,out_,go,cut,one;int id,kd,sp;};
Fish fish(float code,bool hero_){int c=int(code),k=c>>7,kd=(c>>5)&3,sl=c&31;Fish f;f.id=k;f.kd=kd;f.sp=0;vec4 P=at(tp,k),V=at(tv,k);f.c=P.xyz;f.S=h4(float(k)+.5);
  f.cut=0.;f.one=0.;f.tone=fract(P.w);f.sh=mod(floor(P.w),32.)/31.;f.core=step(4.,V.w)*step(V.w,4.9999);
  // 奥と行き来する魚。離れるほど奥の群れの大きさと色に近づき、合流したら溶けて消える
  f.go=1.;f.out_=0.;if(V.w>=5.){float l=fract(fract(V.w)*22.5),st=floor(V.w);f.out_=smoothstep(1.3,4.2,length(P.xyz));f.go=(st<5.5?1.-smoothstep(.80,.97,l):st<6.5?0.:smoothstep(.0,.20,l))*mix(1.,mix(2.2,1.15,grow),f.out_);}
  vec3 d=normalize(V.xyz+vec3(cruise,0.,0.)),si=normalize(cross(d,vec3(0.,1.,.02))),up=cross(si,d);f.d=d;f.u=up;f.w=si;
  float j=kd>0?floor(P.w/32.)/63.:0.,r=f.S.x;   // j: 体に合流して、小さい魚へばらけた度合い
  if(j<1.){
    // 種類: 0 いわし、1 たい、2 まぐろ、3 マンタ
    int sp=kd==3?(${choose(MIX[3])}):kd==2?(${choose(MIX[2])}):kd==1?(${choose(MIX[1])}):(${choose(MIX[0])});if(k>=${ONLY}&&k<${ONLY + FEW.length})sp=k==${ONLY}?${FEW[0]}:${FEW[1]};int off=kd==0?0:kd==1?1:kd==2?5:15;f.sp=sp;
    if(fine==1){int i=(40*sp+off+sl)*DET+gl_VertexID;f.M=texelFetch(tf,ivec2(i&1023,i>>10),0);}else f.M=texelFetch(tm,ivec2((off+sl)*16+gl_VertexID,sp),0);
    float form=turns(float(k),2.,grow,11.),b=mix(.46,(kd==0?.36+.28*wide:kd==1?.70+.35*wide:kd==2?1.15+.40*wide:1.95+.45*wide)*(hero_?1.35:1.),form)*(.88+.24*f.S.z);b*=mix(1.,BG[sp],form);
    b*=max(f.go,.001);f.s=sz*b;vec3 m=f.M.xyz;float beat=time*(7.+3.*f.S.w)/sqrt(b)+f.S.w*60.;
    if(sp==3)m.y+=.42*abs(m.z)*abs(m.z)*1.6*sin(beat*.42-abs(m.z)*2.2)+.03*sin(beat*.42+1.5);
    else{m.y*=.88+.24*f.S.y;float tl=.5-m.x;m.z+=.085*tl*tl*sin(m.x*6.+beat);}
    m*=f.s;f.p=P.xyz+d*m.x+up*m.y+si*m.z;}
  // クジラに合流した大きい魚は、束ごとに一番小さい魚へばらける。cut: 形が変わる途中で、面を粒にする度合い。one: もう1束で1匹
  if(j>0.){vec4 T=h4(float(k)*.773+float(sl)*7.31+17.);r=T.x;int s2=(${choose(MIX[0])}),i=40*s2*DET+gl_VertexID;vec4 M2=fine==1?texelFetch(tf,ivec2(i&1023,i>>10),0):texelFetch(tm,ivec2(gl_VertexID,s2),0);
    float J=smoothstep(0.,1.,j),b2=.45*(.88+.24*T.z)*max(f.go,.001),z2=sz*b2,tl=.5-M2.x;vec3 m2=M2.xyz;m2.y*=.88+.24*T.y;m2.z+=.085*tl*tl*sin(m2.x*6.+time*(7.+3.*T.w)/sqrt(b2)+T.w*60.);m2*=z2;
    vec3 c2=P.xyz+(d*(T.y-.5)*1.1+up*(T.z-.5)*.45+si*(T.w-.5)*.45)*sz*(kd==1?.8:kd==2?1.25:2.)*J,p2=c2+d*m2.x+up*m2.y+si*m2.z;f.p=j<1.?mix(f.p,p2,J):p2;f.cut=1.-smoothstep(.04,.44,abs(j-.5));
    if(j>=.5){f.kd=0;f.sp=s2;f.s=z2;f.c=c2;f.S=T;f.M=M2;f.one=1.;}}
  return f;}
// 魚が粒にほどけている度合い。カメラの近さとは関係なく、1匹ずつの順番で起きる。0 は魚の形、1 は粒の雲。e は頭からの位置
float loose(Fish f,float d0,float e,vec2 r){if(melt<=0.)return 0.;float ph=fract(time*(.050+.022*f.S.w)+f.S.z*7.3+f.S.y);
  return smoothstep(0.,.05,melt)*step(fract(f.S.y*7.7+f.S.w*3.1+floor(time*(.050+.022*f.S.w)+f.S.z*7.3+f.S.y)*.618),melt*.55)*smoothstep(.0,.16,ph-.30-.10*e-.05*r.x)*(1.-smoothstep(.0,.20,ph-.66-.12*(1.-e)-.06*r.y));}
// 体の面が見えている度合い。遠すぎる時と近すぎる時は、粒だけで描く。L: 画面での体の長さ(px)
float solid(float L,float d0){return smoothstep(7.,15.,L)*smoothstep(.07,.13,d0)*(1.-smoothstep(620.,800.,L));}
vec3 skin(float tone,float sh){return mix(mix(ink,mix(mid,bg,.35),.04+.62*smoothstep(.55,1.,sh)),mix(mix(mid,bg,.35),pale,smoothstep(.04,.52,sh)),tone);}
`;
export const DRAW_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 R;layout(location=1) in float Q;out vec4 col;${SCHOOL}
void main(){
  int id=fine==1?int(Q):gl_InstanceID;bool star=id<heroes;vec4 rnd=h4(float(id*(fine==1?97:16)+gl_VertexID)*.37+.11+float(fine)*.19);float u=clamp((time-R.z)/R.w*1.4-.4*rnd.x,0.,1.);
  Fish f=fish(u<.5?R.x:R.y,star);if(f.go<=.01){gl_Position=vec4(2.,2.,2.,1.);return;}vec3 wp=f.p;float tone=f.tone,sh=f.sh,d0=distance(f.c,eye),lod=smoothstep(reach,reach*.6,d0),air=0.,dn=mix(dense.x,dense.y,smoothstep(dense.z,dense.z*.65,d0));
  if(fine==1&&(lod<=0.||float(gl_VertexID)>=dn)){gl_Position=vec4(2.,2.,2.,1.);return;}
  // 粒が体を離れて雲になり、次の持ち場で、また魚の形になる
  vec3 q=rnd.yzw*2.-1.;q*=pow(rnd.w,.3)/max(length(q),.2);q+=.35*sin(time*vec3(1.1,1.4,1.7)+rnd.wyz*40.);
  if(u>0.&&u<1.){Fish g=fish(u<.5?R.y:R.x,star);float k=u*u*(3.-2.*u);air=4.*u*(1.-u);k=u<.5?k:1.-k;wp=mix(wp,g.p,k);tone=mix(tone,g.tone,k);wp+=q*air*(.014+.50*max(f.s,g.s));}
  // さらに寄ると、近くの魚が1匹ずつ、頭から粒にほどけて流れ、また同じ魚に戻る
  float o=loose(f,d0,.5-f.M.x,rnd.yz);if(o>0.){vec3 fl=vec3(sin(wp.y*9.+time*.7+f.S.x*9.),sin(wp.z*9.+time*.6),sin(wp.x*8.-time*.8));wp+=(q*(.10+.60*f.s)*(.35+.9*rnd.x)+fl*.030+vec3(-.05,.02,0.)*rnd.z)*o*o;air=max(air,o);}
  // 開いた時だけ: 字の粒が、すぐ近くの粒どうしで集まって、その場で魚になる
  float ik=0.;if(intro<INTRO){int o=seat(f.id);vec4 g=mark(o),e=mark(o+int((rnd.x-.5)*each*(f.kd==0?1.:f.kd==1?4.:f.kd==2?10.:25.)));vec2 q=e.xy+(rnd.yz-.5)*e.z;
    vec3 G=gc+gx*q.x+gy*q.y;float k=clamp((intro-goAt(g.xy,f.S.w)+.55-.5*rnd.w)/(.75+.35*rnd.y),0.,1.),m=k*k*(3.-2.*k);
    wp=mix(G,wp,m)+(rnd.wyz-.5)*.055*sin(k*3.1416);ik=1.-smoothstep(.35,1.,k);}
  gl_Position=VP*vec4(wp,1.);float d=length(wp-eye);float ty=floor(f.M.w*.25),k=f.M.w-ty*4.-1.;bool e=ty>.5&&ty<1.5;
  // 1匹ずつの色。背は暗く、腹は白い
  vec3 c=mix(mix(ink,mid,smoothstep(.25,.9,k)*.42),mix(mid,pale,.25+.6*tone),smoothstep(.0,-.35,k));c=mix(c,pale,smoothstep(.35,.75,tone)*(k>.45?.45:1.));
  c=mix(c,mix(mix(ink,mid,.45),mix(bg,pale,.45),tone),.6*f.core);
  vec3 near=mix(mix(ink,mid,.18+.30*rnd.y),pale,smoothstep(.22,-.22,k+.10*(rnd.z-.5)));near=mix(near,mix(mid,bg,.7),smoothstep(.16,.03,abs(k-.12))*.8);if(ty>1.5)near=mix(ink,mid,.55);c=mix(c,near,lod*.75);
  // 1匹が画面で小さいうちは、群れ全体が1頭の体の色に見える。見える大きさだけで決める
  float big=smoothstep(8.,40.,f.s*px/.053/d0);c=mix(skin(tone,sh),c,clamp(big+.06,0.,1.));
  if(star)c=mix(c,mix(hero,vec3(1.),smoothstep(.0,-.4,k)),.25+.75*big);
  if(e)c=mix(c,k<0.?ink:pale,.95*max(big,.2));c=mix(c,mix(pale,bg,.25+.5*rnd.x),air*.35*big);
  c=mix(c,word,ik);c*=.95+.10*rnd.y;
  float fg=max(smoothstep(fog.x,fog.y,d),veil*(1.-ik)*(star?.5:1.));fg=mix(fg,1.-(.20+.48*(1.-smoothstep(8.,15.,d)))*min(1.,f.go),f.out_);col=vec4(mix(c,sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid),fg),1.);
  float w=fine==1?0.:1.,fit=f.s*sqrt(.26/((f.kd==0?1.:f.kd==1?4.:f.kd==2?10.:25.)*(dn+16.))*.86)/.053;gl_PointSize=clamp(px*mix(sz*.80*w*f.go,fit,lod)/d*(e?1.5:1.)*(1.-.45*air*lod)*mix(1.,.34,solid(f.s*px/.053/d0,d0)*(1.-f.cut)*(1.-smoothstep(.05,.4,air)))*mix(1.,smoothstep(.03,.22,d),lod),fine==1?0.:1.,40.);}`.replace('INTRO', '8.');
// 近くの魚の体。1匹を1枚の札で描き、泳ぐ向きに合わせて傾ける。粒はこの上に重なり、ほどける時は体が粒の大きさで欠けていく
export const BODY_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 R;uniform vec2 view;out vec3 c0,c1,c2;out vec2 pt;flat out vec4 info;flat out float grain,ph;${SCHOOL}
void main(){gl_Position=vec4(2.,2.,2.,1.);c0=c1=c2=vec3(0.);pt=vec2(0.);info=vec4(0.);grain=0.;ph=0.;
  float u=clamp((time-R.z)/R.w*1.4-.2,0.,1.),code=u<.5?R.x:R.y;int ic=int(code);if((ic&31)!=0&&at(tp,ic>>7).w<1008.)return;bool star=gl_InstanceID<heroes;Fish f=fish(code,star);if(f.go<=.01||((ic&31)!=0&&f.one<.5))return;float d0=distance(f.c,eye),L=f.s*view.y*1.74/d0;if(L<7.||d0<.07)return;
  float gone=max(4.*u*(1.-u)*1.5,loose(f,d0,.5,vec2(.5))*1.4);grain=melt*smoothstep(90.,260.,L);gone=max(max(gone,f.cut),1.-solid(L,d0));if(gone>=1.)return;
  vec3 up=f.sp==3?f.w:f.u;vec4 C=VP*vec4(f.c,1.),A=VP*vec4(f.c+f.d*f.s*.5,1.),B=VP*vec4(f.c+up*f.s*.5,1.);if(C.w<.05||A.w<.03||(C.w>fog.y&&f.out_<=0.))return;
  vec2 a=(A.xy/A.w-C.xy/C.w)*view,b=(B.xy/B.w-C.xy/C.w)*view;                                     // 画面の上での、体の前と上。1で体の長さ
  float la=length(a),lb=length(b),m=L*.24;if(la<m)a=la>.5?a*(m/la):vec2(m,0.);m=L*(f.sp==3?.10:.45);if(lb<m)b=lb>.5?b*(m/lb):vec2(-a.y,a.x)/max(length(a),1e-3)*m;
  // 真横から見て面がつぶれる時も、急に形が変わらないよう、少しだけ厚みを残す
  vec2 nn=vec2(-a.y,a.x)/max(length(a),1e-3);float up1=dot(b,nn),least=L*(f.sp==3?.05:.16);if(abs(up1)<least)b+=nn*((up1<0.?-least:least)-up1);
  pt=vec2(float(gl_VertexID&1)*2.-1.,float(gl_VertexID>>1)*2.-1.)*vec2(f.sp>3?.60:.56,f.sp>3?HY[f.sp-4]:f.sp==3?.78:.30);
  gl_Position=C;gl_Position.xy+=(a*pt.x+b*pt.y)*2./view*C.w;gl_Position.z+=.0009*C.w/max(d0,.2);ph=time*(5.+2.*f.S.w)+f.S.w*60.;info=vec4(float(f.sp),gone,f.S.x,.05*sin(time*(7.+3.*f.S.w)*.8+f.S.w*60.));
  vec3 W=skin(f.tone,f.sh);float g=.75*smoothstep(8.,40.,L);c0=mix(W,mix(ink,mid,.14+.30*f.S.z),g);c1=mix(W,mix(mid,bg,.55),g);c2=mix(W,mix(pale,mix(mid,bg,.6),.10+.25*f.S.w),g);if(star){c0=mix(c0,hero,.85);c1=mix(c1,hero,.6);}
  float fg=max(smoothstep(fog.x,fog.y,C.w),veil*(star?.5:1.));fg=mix(fg,1.-(.20+.48*(1.-smoothstep(8.,15.,C.w)))*min(1.,f.go),f.out_);vec3 w=sea(C.xy/C.w*vec2(as,1.),bg,mid);c0=mix(c0,w,fg);c1=mix(c1,w,fg);c2=mix(c2,w,fg);}`;
const WAVES = `const float WV[${DRAWN.length}]=float[](${DRAWN.map(f => (f.wave || 0).toFixed(3)).join(',')});`;
export const BODY_FS = `#version 300 es
precision highp float;in vec3 c0,c1,c2;in vec2 pt;flat in vec4 info;flat in float grain,ph;uniform sampler2D tb;${HYS}${WAVES}out vec4 o;
float hh(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.3);}
void main(){vec2 p=pt;float x=p.x,y=p.y,sp=info.x,k;
  if(sp>3.5){int i=int(sp)-4;float wv=WV[i];y-=wv>0.?wv*sin(x*8.+ph)*smoothstep(.5,.1,x):info.w*smoothstep(.1,-.5,x)*.6;if(abs(y)>=HY[i])discard;
    vec4 T=texture(tb,vec2(x/${HX.toFixed(3)}*.5+.5,(float(i)+y/HY[i]*.496+.5)/${DRAWN.length}.));if(T.r<.42)discard;k=clamp(T.g*2.-1.,-1.,1.);float mk=T.b*2.-1.;k=mk>.80?3.:mk>.30?.95:mk<-.45?-3.:min(k,.9)*1.1;}
  else if(sp>2.5){float a=abs(y)/.74;if(a>1.)discard;float lead=.36-.10*a-.52*pow(a,2.1),back=-.20+.10*sin(a*2.4)-.10*a*a*a;if((x>lead||x<back)&&!(abs(y)<.012&&x<0.&&x>-.62)&&!(abs(abs(y)-.10)<.022&&x>.2&&x<.46))discard;k=.35-(lead-x)*1.1;}
  else{float H=sp<.5?.090:sp<1.5?.185:.128,a=sp<.5?.34:sp<1.5?.36:.42,b=sp<.5?1.3:sp<1.5?1.5:1.7,st=sp<.5?.20:sp<1.5?.16:.10;vec3 T=sp<.5?vec3(.125,.17,.5):sp<1.5?vec3(.165,.16,.45):vec3(.205,.13,.75);
    y-=info.w*smoothstep(.1,-.5,x)*.6;float t=(.5-x)/.82,h=t<0.||t>1.?0.:t<a?H*pow(1.-pow(1.-t/a,2.),.6):H*(1.-(1.-st)*pow((t-a)/(1.-a),b));k=y/max(h,1e-3);
    bool body=abs(y)<h;float e=(-.27-x)/T.y,v=abs(y)/T.x;bool tail=e>0.&&v<min(e*1.3,1.)&&e<(1.-T.z+T.z*v*1.35)*1.12;
    float fin=sp>.5&&sp<1.5?.075*smoothstep(.17,.08,x)*smoothstep(-.24,-.12,x):.10*smoothstep(.17,.08,x)*smoothstep(.0,.09,x);bool dorsal=y>0.&&y<h+fin&&fin>.004,anal=y<0.&&-y<h+.05*smoothstep(-.09,-.14,x)*smoothstep(-.26,-.2,x);
    if(!body&&!tail&&!dorsal&&!anal)discard;if(!body)k=.8;else if(length(vec2(x-.375,y-h*.18))<.021)k=length(vec2(x-.378,y-h*.18))<.011?3.:-3.;}
  if(info.y>0.||grain>0.){vec2 g=p*vec2(52.,60.);g.x+=.5*mod(floor(g.y),2.);float e=hh(floor(g)+floor(info.z*97.));if(e<info.y||length(fract(g)-.5)>.74-.26*max(grain,min(1.,info.y*3.)))discard;} // 粒でできている
  o=vec4(k>2.?max(c0-(c2-c0)*.45,vec3(0.)):k<-2.?c2:mix(mix(c2,c1,smoothstep(-.30,-.02,k)),c0,smoothstep(.05,.42,k)),1.);}`;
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
export const FAR_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;uniform sampler2D tm;uniform mat4 VP;uniform vec3 eye,cz,at,bg,ink,mid,pale;uniform float time,px,as,show;out vec4 col;${SEA}
vec4 h4(float n){vec4 p=fract(n*vec4(.1031,.1030,.0973,.1099));p+=dot(p,p.wzxy+33.33);return fract((p.xxyz+p.yzzw)*p.zywx);}
${STREAM}void main(){
  float n=float(gl_InstanceID),k=mod(n,BANDS);vec4 a=h4(n*1.37+3.1),b=h4(n*2.71+91.),g=h4(k*7.13+5.);
  float R0=R0of(k),drift=driftOf(k,g);
  float x=at.x+mod(a.x*2.*L-time*drift-at.x+L,2.*L)-L,xs=x+time*drift*.55;
  float phi=phiOf(k);
  float edge=1.-smoothstep(.72,.98,abs(x-at.x)/L);
  vec2 m0=core(xs,g),m1=core(xs+.05,g);float wide=.12+.95*pow(.5+.5*sin(xs*.55+g.z*6.3+time*.03),1.6);
  vec2 e=vec2(a.y+a.z+b.x-1.5,b.y+b.z+b.w-1.5);e=sign(e)*pow(abs(e)/1.5,vec2(.8))*1.5;
  float r=R0+m0.y+e.y*wide*.8,ph=phi+m0.x+e.x*wide/R0*1.25;
  vec3 c=vec3(x,at.y+sin(ph)*r,at.z+cos(ph)*r),t0=vec3(0.,cos(ph),-sin(ph)),rr=vec3(0.,sin(ph),cos(ph));edge*=behind(c,at,cz);if(b.x>show||edge<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 d=normalize(vec3(1.,0.,0.)+(t0*(m1.x-m0.x)*r+rr*(m1.y-m0.y))/.05*.9+(a.wzy-.5)*.16),si=normalize(cross(d,vec3(0.,1.,.02))),up=cross(si,d);
  vec3 m=texelFetch(tm,ivec2(gl_VertexID,int(mod(k,3.))),0).xyz;float s=(a.w<.03?.150:a.w<.25?.088:.056);float tl=.5-m.x;m.z+=.085*tl*tl*sin(m.x*6.+time*(6.+4.*b.x)+b.y*60.);m*=s;m.y*=1.25;
  vec3 w=c+d*m.x+up*m.y+si*m.z;gl_Position=VP*vec4(w,1.);float dist=length(w-eye);
  vec3 base=sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid);float near=1.-smoothstep(8.,15.,dist);
  // 群れが向きを変える所で、腹がいっせいに光る。その明るい所が帯の上を走っていく
  float flash=smoothstep(.72,1.,sin(xs*1.15+g.y*6.-time*.55+e.x*1.6));vec3 body=mix(mix(mix(mix(ink,mid,.45),base*.72,.35),mix(mid,bg,.45),1.-smoothstep(.35,.75,base.b)),pale,max(flash*.75,m.y<-.01*s?.28:0.));
  col=vec4(mix(base,body,(.20+.48*near)*edge),1.);gl_PointSize=clamp(px*s*.165/dist,1.,26.);
}`;
// 海に漂う粒。クジラが進むぶん後ろへ流れる
export const DUST_VS = `#version 300 es
precision highp float;precision highp int;uniform mat4 VP;uniform vec3 eye,mid,bg;uniform float travel,px,time;uniform vec2 fog;uniform float as;out vec4 col;${SEA}
float h(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){float i=float(gl_VertexID);vec3 r=vec3(h(i+.1),h(i+91.7),h(i+37.3));vec3 b=vec3(5.,3.4,4.2);
  vec3 p=vec3(fract(r.x-travel/b.x),fract(r.y+.01*sin(time*.3+i)),r.z)*b-b*.5;gl_Position=VP*vec4(p,1.);float d=length(p-eye);
  float a=smoothstep(.25,.7,d)*(1.-smoothstep(fog.y*.8,fog.y*1.6,d))*smoothstep(.5,.44,abs(p.x/b.x));vec3 b0=sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid);col=vec4(mix(b0,mix(mid,bg,light.z*.6),.55*a),1.);gl_PointSize=clamp(px*.0022*(1.+2.*h(i+5.))/max(d,.9),1.,6.)*step(.02,a);}`;

// 魚の型。横から見て魚に見えるよう、輪郭と背びれ尾びれに点を置く
export const TINY = 16, SAMPLE = 16000; // 小さい魚の点の数、前からの大きさの魚の割合、群れの密度を測るのに使う匹数
// 種類ごとの輪郭。h: 体の高さの半分、thick: 厚み、tail: 尾の [開き, 長さ, 切れ込み]
const lens = (H, a, b, stem) => x => { const t = (.5 - x) / .82; return t < a ? H * Math.pow(1 - Math.pow(1 - t / a, 2), .6) : H * (1 - (1 - stem) * Math.pow((t - a) / (1 - a), b)); };
const KIND = [{ h: lens(.090, .34, 1.3, .20), thick: .56, tail: [.125, .17, .5] }, { h: lens(.185, .36, 1.5, .16), thick: .32, tail: [.165, .16, .45] }, { h: lens(.128, .42, 1.7, .10), thick: .66, tail: [.205, .13, .75] }];
export function fishPoints(n, sp) {
  if (sp > 3) { let s = 11 + sp * 101; return new Float32Array(drawnPoints(sp - 4, n, TINY, () => (s = (s * 16807) % 2147483647) / 2147483647).flat()); }
  let s = 11 + sp * 101; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, out = [], put = (x, y, z, ty, k) => out.push([x, y, z, ty * 4 + 1 + Math.max(-1, Math.min(1, k))]);
  if (sp === 3) {                                                                                  // マンタ。ひれは z に広がる
    const lead = u => .36 - .10 * u - .52 * Math.pow(u, 2.1), back = u => -.20 + .10 * Math.sin(u * 2.4) - .10 * Math.pow(u, 3), ray = (u, v, side) => { const a = Math.abs(u), x = lead(a) + (back(a) - lead(a)) * v, th = .075 * (1 - Math.pow(a, .8)) * Math.sin(Math.min(1, v * 1.15 + .04) * 2.9); put(x, side * th, u * .74, 0, side * .8); };
    for (let i = 0; i < 12; i++) ray(((i * .61803 + .1) % 1) * 1.8 - .9, .15 + .7 * ((i * .37) % 1), i % 2 ? 1 : -1); for (let i = 0; i < 4; i++) put(-.26 - .09 * i, .01, 0, 2, 0);
    put(.30, .02, .16, 1, 1); put(.30, .02, -.16, 1, 1); while (out.length < n) { const v = r(); if (v < .05) put(-.22 - .45 * r(), .01, 0, 2, 0); else if (v < .09) put(.34 + .12 * r(), -.01 - .02 * r(), (r() < .5 ? 1 : -1) * (.10 + .03 * r()), 0, .8); else { const u = r() * 2 - 1; if (r() < .25 + .75 * (1 - Math.abs(u) * .75)) ray(u, r(), r() < .55 ? 1 : -1); } }
  } else { const F = KIND[sp], h = F.h, [ta, tl, cut] = F.tail, x0 = -.32;
    const body = (x, u, sd) => put(x, u * h(x), Math.sqrt(Math.max(0, 1 - u * u)) * h(x) * F.thick * sd, 0, u), tail = (a, b) => put(x0 + .03 - tl * b * (1 - cut + cut * Math.abs(a) * 1.35), a * ta * b, 0, 2, a), fin = (x, y) => put(x, y, 0, 2, y > 0 ? .9 : -.5);
    for (let i = 0; i < 12; i++) body(.46 - .068 * i, i % 2 ? -.6 : .6, i % 4 < 2 ? 1 : -1); for (const [a, b] of [[.35, .45], [-.35, .45], [.95, 1], [-.95, 1]]) tail(a, b); // 先頭の16点だけで小さい魚になる
    for (const sd of [1, -1]) put(.372, h(.372) * .22, sd * h(.372) * F.thick, 1, -1);
    while (out.length < n) { const v = r(); if (v < .17) tail(r() * 2 - 1, Math.sqrt(r()));
      else if (v < .27) { const a = r(), hh = sp === 1 ? .075 * (1 - .4 * a) : .10 * Math.pow(1 - a, 2.2); const x = .16 - (sp === 1 ? .36 : .13) * a - (sp === 1 ? 0 : .05 * r()); fin(x, h(x) + hh * r()); }                                         // 背びれ
      else if (v < .32) { const a = r(), x = -.10 - .14 * a; fin(x, -h(x) - (sp === 2 ? .09 : .05) * (1 - a) * r()); }
      else if (v < .36) { const a = r(), sd = r() < .5 ? 1 : -1; put(.18 - .16 * a, -.35 * h(.15) - .05 * a, sd * (h(.15) * F.thick + .09 * a * r()), 2, 0); }                      // 胸びれ
      else { let x, k = 0; do { x = .5 - .82 * r(); } while (r() * h(.2) > h(x) && ++k < 50); body(x, Math.sin((r() - .5) * 3.1416), r() < .5 ? 1 : -1); } } }
  const e = out.splice(0, TINY), eyes = out.splice(0, 2); for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return new Float32Array([...e, ...eyes, ...out].slice(0, n).flat());
}
export function seedFish(n) {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const P = new Float32Array(n * 4), V = new Float32Array(n * 4), S = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const u = r(); let part = u < PARTS[0] ? 0 : u < PARTS[0] + PARTS[1] ? 1 : u < 1 - PARTS[3] ? 2 : 3; if (i < ONLY + FEW.length) part = 0;
    P.set([(r() * 2 - 1) * 1.2, (r() * 2 - 1) * .5, (r() * 2 - 1) * .6, .3], i * 4); V.set([.05, 0, 0, part], i * 4); S.set([r(), r(), r(), r()], i * 4); }
  FEW.slice(0, 4).forEach((_, j) => S.set([.407 - .1887 * (j % 3), .2 + .2 * j, .15 + .25 * j, .5], (ONLY + j) * 4));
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
export const SZ = [1, 4, 10, 25], SHARE = [.56, .22, .10, .12], BIG = [.16, .22, .26, .36], PER = 1.18, CHUNK = 8000, SPAN = 2.8;
export const fishModels = () => { const o = new Float32Array(1024 * KINDS * 4); for (let sp = 0; sp < KINDS; sp++) { let k = sp * 1024; for (const c of SZ) { o.set(fishPoints(c * 16, sp), k * 4); k += c * 16; } } return o; };
export const fineModels = det => { const o = new Float32Array(1024 * Math.ceil(40 * KINDS * det / 1024) * 4); let k = 0; for (let sp = 0; sp < KINDS; sp++) for (const c of SZ) { o.set(fishPoints(c * det, sp), k * 4); k += c * det; } return o; };
export function shoal(max, HERO) {
  const R = new Float32Array(Math.ceil(max * PER) * 4), held = new Array(max).fill(null), kind = new Int8Array(max), busy = new Float64Array(max), cnt = [0, 0, 0, 0];
  const code = (s, k, j) => s * 128 + k * 32 + j;
  const give = (s, k, list, t, d) => { held[s] = list; kind[s] = k; cnt[k]++; busy[s] = t + d + .4; list.forEach((p, j) => { const i = p * 4; R[i] = R[i + 1]; R[i + 1] = code(s, k, j); R[i + 2] = t; R[i + 3] = d; }); };
  const take = (s, t) => { const l = held[s]; held[s] = null; cnt[kind[s]]--; busy[s] = t + SPAN * 1.3 + .4; return l; };
  let N = 0, Q = 0;
  const pace = n => { let s = 7919; while (n % s === 0) s += 2; return s; };
  return { R, cnt, star: i => i * pace(N) % N, get fish() { return cnt[0] + cnt[1] + cnt[2] + cnt[3]; },
    fit(n) { N = n; Q = Math.round(n * PER); held.fill(null); busy.fill(0); cnt.fill(0); let p = 0, f = 0, step = 7919, hero = 0; while (n % step === 0) step += 2; const add = k => { const l = []; for (let j = 0; j < SZ[k]; j++) l.push(p++); let s = f++ * step % n; while (held[s]) s = f++ * step % n; if (hero) s = hero--; give(s, k, l, -99, SPAN); for (const q of l) R[q * 4] = R[q * 4 + 1]; };
      for (let i = 1; i < ONLY + FEW.length; i++) { hero = i; add(3); busy[i] = 1e12; } hero = 0; f = 0; for (let k = 3; k; k--) for (let i = Math.round(Q * SHARE[k] / SZ[k]); i > 0; i--) add(k); while (p < Q) add(0); return Q; },
    // 泳ぎ手が n 匹に減る分だけ、その魚の束を抜き、空いた番号へ後ろの束を詰める
    trim(n) { if (n >= N) return Q; const gone = []; for (let s = n; s < N; s++) { if (held[s]) { cnt[kind[s]]--; for (const p of held[s]) gone.push(p); held[s] = null; } busy[s] = Infinity; }
      const dead = new Set(gone), lim = n * 128; let q = Q - 1; for (const p of gone.sort((a, b) => a - b)) { while (q > p && dead.has(q)) q--; if (q <= p) break; const c = R[q * 4 + 1], l = held[c >> 7]; for (let e = 0; e < 4; e++) R[p * 4 + e] = R[q * 4 + e]; if (l) l[l.indexOf(q)] = p; q--; }
      Q -= gone.length; N = n; for (let i = 0; i < Q * 4; i += 4) if (R[i] >= lim) R[i] = R[i + 1]; return Q; },
    // d: 泳ぎ手 [from, from+count) の位置(前半)と速さ(後半)
    mix(d, id, count, t, dt, rate, k, big_) { const share = SHARE.map((v, i) => v + (BIG[i] - v) * big_); const v = count * 4, near = (c, r, ok) => { const l = [], p = c * 4, o = Math.floor(Math.random() * count); for (let j = 0; j < count && l.length < 40; j++) { const i = (o + j) % count, q = i * 4; if (i === c) continue; const X = d[q] - d[p], Y = d[q + 1] - d[p + 1], Z = d[q + 2] - d[p + 2]; if (X * X + Y * Y + Z * Z > r * r) continue;
          const A = d[v + q] - d[v + p], B = d[v + q + 1] - d[v + p + 1], C = d[v + q + 2] - d[v + p + 2]; if (A * A + B * B + C * C > .035 || (d[v + q + 3] >= 4) !== (d[v + p + 3] >= 4) || busy[id[i]] > t || d[v + q + 3] >= 5 || !ok(id[i])) continue; l.push(id[i]); } return l; };
      // 大きい魚が集まる場所と、細かくほどける場所を、群れの中でゆっくり動かす。0なら細かく、1なら大きく
      const big = c => { const x = d[c * 4], y = d[c * 4 + 1], z = d[c * 4 + 2], f = Math.sin(x * 3.1 - t * .23 + 1.7 * Math.sin(z * 2.3 + t * .11)) + Math.sin(y * 5.3 + x * 1.9 + t * .17 + 2); return Math.min(.97, Math.max(.03, .5 + .55 * f)); };
      const pick = (ok, up) => { for (let i = 0; i < 900; i++) { const c = Math.floor(Math.random() * count); if (busy[id[c]] <= t && d[v + c * 4 + 3] < 5 && ok(id[c]) && (big(c) > Math.random()) === up) return c; } return -1; };
      const times = x => Math.floor(x) + (Math.random() < x % 1 ? 1 : 0), len = () => SPAN * (.8 + Math.random() * .5);
      { const goal = Q * share[k] / SZ[k] * (1 + .35 * Math.sin(t * .11 + k * 2.1)), base = goal * dt * rate / [0, 34, 26, 20][k], lean = cnt[k] / goal;      // 多い大きさは分かれやすく、少ない大きさは集まりやすい
        for (let i = times(base * Math.min(3, lean * lean)); i > 0; i--) { const c = pick(s => held[s] && kind[s] === k, false); if (c < 0) break; const s = id[c], idle = x => !held[x]; let seats = near(c, .05 + .02 * k, idle); if (seats.length < SZ[k] - 1) seats = near(c, .10 + .03 * k, idle); seats.unshift(s);
          const part = [SZ[k], 0, 0], num = () => part[0] + part[1] + part[2]; if (k > 1 && Math.random() < .4) { part[0] -= 4; part[1]++; } while (num() > seats.length && part[0] >= 4) { part[0] -= 4; part[1]++; } while (k > 2 && num() > seats.length && part[1] >= 2 && part[0] >= 2) { part[1] -= 2; part[0] -= 2; part[2]++; } if (num() > seats.length || num() < 2) continue;
          const l = take(s, t), dd = len(); let z = 0; for (let e = 2; e >= 0; e--) for (let g = part[e]; g > 0; g--) give(seats[z++], e, l.splice(0, SZ[e]), t, dd); }
        for (let i = times(base * Math.min(3, 1 / Math.max(lean * lean, .1))); i > 0; i--) { const c = pick(s => held[s] && kind[s] < k, true); if (c < 0) break; const s = id[c], set = [s]; let sum = SZ[kind[s]]; for (const m of [.05 + .02 * k, .10 + .03 * k]) for (const x of sum === SZ[k] ? [] : near(c, m, x => held[x] && kind[x] < k)) if (sum + SZ[kind[x]] <= SZ[k] && !set.includes(x)) { set.push(x); sum += SZ[kind[x]]; if (sum === SZ[k]) break; }
          if (sum !== SZ[k]) continue; const l = set.flatMap(x => take(x, t)); give(s, k, l, t, len()); } } } };
}
