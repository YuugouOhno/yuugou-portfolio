// 魚の群れが泳いだ結果としてクジラになる。計算は全部GPU(WebGL2のtransform feedback)。
// 座標はクジラと一緒に進む箱の中。頭が+x、上が+y。
const K = 11, BEAT = 1.5;                                                       // 尾を1回打つのに約4.2秒
export const T = [0, .04, .10, .20, .32, .45, .58, .70, .82, .92, 1];
export const TOP = [.015, .055, .085, .135, .175, .185, .160, .120, .080, .052, .040];
export const BOT = [.020, .085, .150, .220, .245, .205, .145, .092, .056, .038, .030];
export const WID = [.030, .085, .130, .185, .215, .205, .160, .105, .058, .030, .016];
const arr = a => a.map(v => (+v).toFixed(5)).join(',');
export const G = { nx: 72, ny: 48, nz: 56, cols: 8, rows: 7, box: [2.25, 1.5, 1.75] };   // 粗いマス目。箱の半分の大きさ
export const PARTS = [.735, .125, .07, .07];                                              // 胴、尾びれ、左右の胸びれに欲しい割合

export const BODY = `
const float T[${K}]=float[](${arr(T)});const float A0[${K}]=float[](${arr(TOP)});
const float A1[${K}]=float[](${arr(BOT)});const float A2[${K}]=float[](${arr(WID)});
vec3 prof(float t){int i=0;for(int k=1;k<${K - 1};k++) if(t>T[k]) i=k;float f=(t-T[i])/(T[i+1]-T[i]);
  return mix(vec3(A0[i],A1[i],A2[i]),vec3(A0[i+1],A1[i+1],A2[i+1]),f);}
// 泳ぐ体の曲げ。xは変えないので、逆にも戻せる
// うねりは頭から尾へ伝わり、尾ほど大きい。打つ向きは、ひねった体の「上」に合わせる
const float BEAT=${BEAT.toFixed(3)};
vec4 pose(float x,float tm){float w=1.-smoothstep(-1.15,.55,x);float r=-.14-.62*w*w+.05*sin(tm*.37);
  float a=(.035+.235*w*w)*sin(x*2.3+tm*BEAT)+.030*sin(tm*BEAT+2.6)*(1.-w);float turn=.13*sin(tm*.17+.6);
  return vec4(r,.095*x*x+a*cos(r),turn*x*x*(x<0.?1.:.45)+a*sin(r)+.03*sin(x*1.5+tm*.5),w);}
vec3 bend(vec3 q,float tm){vec4 b=pose(q.x,tm);float c=cos(b.x),s=sin(b.x);return vec3(q.x,q.y*c-q.z*s+b.y,q.y*s+q.z*c+b.z);}
vec3 unbend(vec3 p,float tm){vec4 b=pose(p.x,tm);float c=cos(b.x),s=sin(b.x);p.y-=b.y;p.z-=b.z;return vec3(p.x,p.y*c+p.z*s,-p.y*s+p.z*c);}
float plate(vec3 d){return length(max(d,0.))+min(max(d.x,max(d.y,d.z)),0.);}
float sdBody(vec3 q){float t=clamp((1.-q.x)*.5,0.,1.);vec3 r=prof(t);float ry=q.y>0.?r.x+.055*exp(-pow((t-.655)/.04,2.))*exp(-pow(q.z/.05,2.)):r.y;
  float l=length(q.yz),k=length(vec2(q.y/ry,q.z/r.z));float d=l>1e-4?l*(1.-1./max(k,1e-3)):-min(ry,r.z);d=max(d,-min(ry,r.z));
  float e=max(abs(q.x)-1.,0.);return e>0.?length(vec2(max(d,0.),e)):d;}
float sdFluke(vec3 q,float tm){float m=min(abs(q.z)/.46,1.);float ch=(.21*(1.-pow(m,1.7))+.025)*mix(.55,1.,smoothstep(0.,.3,m));
  float xc=-.875-.25*pow(m,1.25)-ch*.5;return plate(vec3(abs(q.x-xc)-ch*.5,abs(q.y-.035-.07*m-.11*m*m*sin(tm*BEAT-3.3))-.014,abs(q.z)-.46))*.9;}
// 胸びれは、付け根から大きくかき、先が少し遅れてしなる
float sdFin(vec3 q,float sd,float tm){float ph=tm*BEAT*.5+sd*.25;float th=.74+.52*sin(ph);vec2 D=.60*vec2(-sin(th),cos(th)*sd),e=q.yz-vec2(-.135,.165*sd);
  float L=.60,v=dot(e,D)/(L*L),c=clamp(v,0.,1.);float ch=.150*(1.-.62*c)*(1.-.75*smoothstep(.8,1.,c));
  float n=(e.x*D.y-e.y*D.x)/L*sd+.10*c*c*cos(ph);return plate(vec3(abs(q.x-.40+(.34+.16*cos(ph))*c)-ch*.5,abs(n)-.014,(abs(v-.5)-.5)*L))*.9;}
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
float goAt(vec2 q,float r){vec2 a=q*7.3;float n=sin(a.x+1.7*sin(a.y*.8+1.))+sin(a.y*1.3+1.4*sin(a.x*1.1+2.));return 1.1+3.3*clamp(dot(q,line.xy)+line.z,0.,1.)+.26*(n+2.)*.5+.34*r;}`;
export const SIM_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 P; // xyz, 色
layout(location=1) in vec4 V; // xyz, 所属+離れ具合
layout(location=2) in vec4 S; // 個体差
uniform sampler2D grid,cnt;uniform float time,dt,hold,rho0;uniform vec4 want;uniform float cdf[17];uniform vec3 ro,rd;uniform float push,flow;
out vec4 oP;out vec4 oV;${BODY}${GRID}${NOISE}${NAME}
vec4 slice(vec2 xy,int z){z=clamp(z,0,GN.z-1);vec2 o=vec2(z%GC.x,z/GC.x)*vec2(GN.xy);xy=clamp(xy,vec2(.5),vec2(GN.xy)-.5);return textureLod(grid,(o+xy)/vec2(GN.xy*GC),0.);}
vec4 cell(vec3 c){float z=c.z-.5;int i=int(floor(z));return mix(slice(c.xy,i),slice(c.xy,i+1),z-floor(z));}
vec3 cn(int k){return texelFetch(cnt,ivec2(k,0),0).rgb+texelFetch(cnt,ivec2(k,1),0).rgb+texelFetch(cnt,ivec2(k,2),0).rgb+texelFetch(cnt,ivec2(k,3),0).rgb;}
void main(){
  gl_Position=vec4(0.);
  if(intro<INTRO){vec2 g=mark(seat(gl_VertexID)).xy;if(intro<goAt(g,h4(float(gl_VertexID)+.5).w)){vec3 at0=gc+gx*g.x+gy*g.y;
    oP=vec4(at0,P.w);oV=vec4(0.,0.,0.,floor(V.w)+.22+.50*smoothstep(.25,.75,vn(at0*2.9+4.)));return;}}
  vec3 p=P.xyz,v=V.xyz;int part=int(floor(V.w));bool core=part==4;if(core)part=0;float away=fract(V.w); // 4は胴の中心を後ろへ戻る魚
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
  g=max(g,smoothstep(.07,.14,gone)*smoothstep(.60,.80,hold));           // もう十分離れているなら、ほかの所は締める
  float loose=smoothstep(.055,.0,loc)*step(sd,.05)*smoothstep(.62,.80,hold)*smoothstep(.15,.07,gone)*step(hold,.985);                       // ゆるんだ所の群れが、まとまって離れる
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
  float er=sd-deep;
  vec3 body=(bend(q,time+.03)-p)/.03;if(part>0)body-=n*(sdPart(q,part,time+.03)-sdPart(q,part,time))/.03; // 体とひれの動きに乗る
  // 遠くから戻る魚は、まっすぐ吸い寄せられず、体に沿って回り込みながら泳いで合流する
  float far=core?0.:smoothstep(.03,.20,sd);vec3 way=vec3(1.,0.,0.)+cross(n,ax)*(S.z>.5?1.1:-1.1)+w3*.5;way-=n*dot(way,n);vec3 arc=way/max(length(way),.3)*(.24+.10*S.y);
  vec3 gt=gr-n*dot(gr,n);float gather=smoothstep(.18,.5,gone),slowly=max(far,gather);vec3 along=swirl*(1.-far)+vec3(core?0.:clamp(-shift*3.2,-.42,.42)*(1.-.5*mx)*(1.-.5*slowly),0.,0.)+arc*far;
  along*=min(1.,mix(1.2,.42+.30*smoothstep(15.,11.,intro),slowly)/max(length(along),1e-3));                 // 集まる間は、普段の泳ぎの速さを超えない
  vec3 held=body+along-n*clamp(er*7.,-.35,mix(.42,.25+.27*smoothstep(15.,11.,intro),far))*(1.-.35*smoothstep(.05,.02,er)*smoothstep(.0,.02,er))-gt*(part==0?.24:.30);
  // 6. 離れた群れの泳ぎ
  // ほどけきると、今のサイトのような丸い群れになって回る
  vec3 fl=abc(p*1.9+vec3(time*.10,-time*.07,time*.05))*.15+abc(p.yzx*4.1+time*.16)*.06;
  vec3 o=(p-vec3(-.05,-.02,0.))*vec3(.72,1.45,1.05);float R=length(o);vec3 e=o/max(R,1e-3);
  vec3 tilt=normalize(vec3(.30*sin(time*.11),1.,.45));float want_r=.40+.46*S.x;
  vec3 orb=cross(tilt,e)*(.26+.12*S.y)-e*clamp((R-want_r)*1.3,-.22,.5);
  float near=1.-smoothstep(.10,.45,sd);                                // 体のそばを離れたばかりの群れは、体に沿って回る
  vec3 by=cross(n,ax)*.30+vec3(.06,0.,0.)+n*.19*(1.-smoothstep(.06,.28,sd))-n*.22*smoothstep(.28,.45,sd);
  vec3 fr=fl+mix(orb,by,near*smoothstep(.25,.6,hold))-gr*.26;
  vec3 des=mix(fr,held,h);
  des=mix(des,mv,smoothstep(.05,.5,crowd)*mix(.45,(.26-.16*smoothstep(.03,.10,sd))*(1.-.75*max(mx,core?1.:0.)),h));               // そろえる
  vec3 pd=p-ro;pd-=rd*dot(pd,rd);float pl=length(pd);des+=pd/max(pl,1e-3)*push*exp(-pl*pl/.022);
  float grip=h*(1.-.85*far);vec3 ac=(des-v)*mix(1.5,4.2,grip);float al=length(ac);ac*=min(1.,mix(.75,3.2,grip)/max(al,1e-4)); // 外では急に曲がれない
  v+=ac*dt;p+=v*dt;p=clamp(p,-BOX*.98,BOX*.98);
  // 7. 色は体のどこを泳いでいるかで、ゆっくり変わる
  float ph=q.y/max(length(q.yz),1e-3);float tone=part==0?smoothstep(.02,-.18,ph):part==1?.10+.22*S.y:.30+.5*S.y;
  if(part==0&&q.x>.15&&ph<-.18){float an=atan(q.z,-q.y);tone*=.55+.45*smoothstep(-.35,.1,cos(an*15.));}
  tone=mix(.05+.9*S.y*S.y*S.y,tone,smoothstep(.22,.03,sd));
  oP=vec4(p,mix(P.w,tone,1.-exp(-dt*2.2)));oV=vec4(v,float(core&&part==0?4:part)+away);}`.replace('INTRO', '8.');
export const NOFS = `#version 300 es
precision highp float;out vec4 o;void main(){o=vec4(0.);}`;
// マス目へ書く。1匹が前後2枚に、3x3マスのにじみで足される
export const CDF = (() => { const f = (A, t) => { let i = 0; while (i < K - 2 && t > T[i + 1]) i++; const k = (t - T[i]) / (T[i + 1] - T[i]); return A[i] + (A[i + 1] - A[i]) * k; };
  const c = [0]; for (let i = 0; i < 16; i++) { let a = 0; for (let j = 0; j < 8; j++) { const t = (i + (j + .5) / 8) / 16; a += f(TOP, t) + f(BOT, t) + 1.4 * f(WID, t) + .02; } c.push(c[i] + a); } return c.map(v => v / c[16]); })();
export const GRID_VS = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec4 P;layout(location=1) in vec4 V;uniform int side;out vec4 d;out vec2 f;${GRID}
void main(){vec3 c=clamp(cellOf(P.xyz),vec3(1.),vec3(GN)-1.);float z=c.z-.5;int i=int(floor(z))+side;float w=side==0?1.-fract(z):fract(z);
  vec2 o=vec2(i%GC.x,i/GC.x)*vec2(GN.xy);vec2 px=floor(c.xy)+.5;f=c.xy-px;d=vec4(V.xyz,1.)*w;gl_PointSize=3.;gl_Position=vec4((o+px)/vec2(GN.xy*GC)*2.-1.,0.,1.);}`;
export const GRID_FS = `#version 300 es
precision highp float;in vec4 d;in vec2 f;out vec4 o;
void main(){vec2 g=vec2(gl_PointCoord.x,GLFLIP)*3.-1.5-f;vec2 w=max(1.-abs(g)/1.5,0.);o=d*w.x*w.y;}`.replace('GLFLIP', '1.-gl_PointCoord.y');
export const CNT_VS = `#version 300 es
precision highp float;precision highp int;layout(location=0) in vec4 P;layout(location=1) in vec4 V;out vec4 d;
void main(){int k=int(floor(V.w));int b=k==0||k==4?int(clamp((1.-P.x)*8.,0.,15.999)):16+k;d=vec4(1.,fract(V.w)>.25,k==4,1.);gl_PointSize=1.;gl_Position=vec4((float(b)+.5)/20.*2.-1.,(float(gl_VertexID%4)+.5)/4.*2.-1.,0.,1.);}`;
export const CNT_FS = `#version 300 es
precision highp float;in vec4 d;out vec4 o;void main(){o=d;}`;

// 海の地の色。light: 光が来る向き(画面上)と、奥の濃さ
const SEA = `uniform vec3 light,low;vec3 sea(vec2 q,vec3 bg,vec3 mid){return mix(bg,low,light.z*smoothstep(.75,-1.25,dot(q,light.xy)));}`;
// 粒で描く魚。型は1つ、くねりは描画側
export const DRAW_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 R;uniform sampler2D tp,tv,tm;uniform float each;uniform mat4 VP;uniform vec3 eye;uniform float time,sz,px,cruise;uniform vec2 fog;uniform vec3 bg,ink,mid,pale,hero,word;uniform float as;
out vec4 col;${SEA}
// 粒は16個で1束。束は「どの泳ぎ手の、どの大きさの魚の、どの部分か」を1つの数で持つ。R: 前の持ち場, 今の持ち場, 組み変わりの始まりと長さ
vec4 at(sampler2D t,int k){return texelFetch(t,ivec2(k&511,k>>9),0);}
${NAME}
struct Fish{vec3 p;vec4 S,M;float tone,s,core;int id,kd;};
Fish fish(float code){int c=int(code),k=c>>7,kd=(c>>5)&3,sl=c&31;Fish f;f.id=k;f.kd=kd;vec4 P=at(tp,k),V=at(tv,k);f.S=h4(float(k)+.5);f.M=texelFetch(tm,ivec2((kd==0?0:kd==1?16:kd==2?80:240)+sl*16+gl_VertexID,0),0);
  float b=(kd==0?.36:kd==1?.70:kd==2?1.10:1.72)*(.88+.24*f.S.z);f.s=sz*b;vec3 m=f.M.xyz;m.y*=.80+.55*f.S.y;float tl=.5-m.x;m.z+=.085*tl*tl*sin(m.x*6.+time*(7.+3.*f.S.w)/sqrt(b)+f.S.w*60.);m*=f.s;
  vec3 d=normalize(V.xyz+vec3(cruise,0.,0.)),si=normalize(cross(d,vec3(0.,1.,.02))),up=cross(si,d);f.p=P.xyz+d*m.x+up*m.y+si*m.z;f.tone=P.w;f.core=step(4.,V.w);return f;}
void main(){
  vec4 rnd=h4(float(gl_InstanceID*16+gl_VertexID)*.37+.11);float u=clamp((time-R.z)/R.w*1.4-.4*rnd.x,0.,1.);
  Fish f=fish(u<.5?R.x:R.y);vec3 wp=f.p;float tone=f.tone;
  // 粒が体を離れて雲になり、次の持ち場で、また魚の形になる
  if(u>0.&&u<1.){Fish g=fish(u<.5?R.y:R.x);float k=u*u*(3.-2.*u),c=4.*u*(1.-u);k=u<.5?k:1.-k;wp=mix(wp,g.p,k);tone=mix(tone,g.tone,k);
    vec3 q=rnd.yzw*2.-1.;q*=pow(rnd.w,.3)/max(length(q),.2);q+=.35*sin(time*vec3(1.1,1.4,1.7)+rnd.wyz*40.);wp+=q*c*(.018+.42*max(f.s,g.s));}
  // 開いた時だけ: 字の粒が、すぐ近くの粒どうしで集まって、その場で魚になる
  float ik=0.;if(intro<INTRO){int o=seat(f.id);vec4 g=mark(o),e=mark(o+int((rnd.x-.5)*each*(f.kd==0?1.:f.kd==1?4.:f.kd==2?10.:25.)));vec2 q=e.xy+(rnd.yz-.5)*e.z;
    vec3 G=gc+gx*q.x+gy*q.y;float k=clamp((intro-goAt(g.xy,f.S.w)+.55-.5*rnd.w)/(.75+.35*rnd.y),0.,1.),m=k*k*(3.-2.*k);
    wp=mix(G,wp,m)+(rnd.wyz-.5)*.055*sin(k*3.1416);ik=1.-smoothstep(.35,1.,k);}
  gl_Position=VP*vec4(wp,1.);float d=length(wp-eye);vec4 M=f.M;
  float k=M.y/.105;vec3 c=mix(mix(ink,mid,smoothstep(.25,.9,k)*.42),mix(mid,pale,.25+.6*tone),smoothstep(.0,-.35,k));c=mix(c,pale,smoothstep(.35,.75,tone)*(k>.45?.45:1.));
  c=mix(c,mix(mix(ink,mid,.45),mix(bg,pale,.45),tone),.6*f.core);if(gl_InstanceID<HEROES)c=mix(hero,vec3(1.),smoothstep(.0,-.4,k));
  bool e=M.w>.5&&M.w<1.5;if(e)c=mix(c,tone>.5?ink:pale,.95);
  c=mix(c,word,ik);c*=.94+.12*rnd.y;
  float fg=smoothstep(fog.x,fog.y,d);col=vec4(mix(c,sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid),fg),1.);gl_PointSize=clamp(px*sz*.80/d*(e?1.5:1.),1.,40.);}`.replace('HEROES', '150').replace('INTRO', '8.');
// 名前の字を点の集まりにする。横長の画面では横書き、縦長では縦書き。単位は画面の高さの半分
export function letters(text, w, h, font) {
  const n = text.length, tall = w / h < .8, z = 220, cv = document.createElement('canvas'), W = cv.width = tall ? z : z * n, H = cv.height = tall ? z * n : z, c = cv.getContext('2d', { willReadFrequently: true });
  c.font = `900 ${z * .94}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; [...text].forEach((ch, i) => c.fillText(ch, tall ? z / 2 : z * (i + .5), (tall ? z * (i + .5) : z / 2) + z * .03));
  const d = c.getImageData(0, 0, W, H).data, on = []; for (let i = 0; i < W * H; i++) if (d[i * 4 + 3] > 127) on.push(i); if (!on.length) return null;
  // 隣り合う番号が字の上でも隣り合うように、折れ曲がる線(ヒルベルト曲線)に沿って並べる
  const order = i => { let x = i % W, y = Math.floor(i / W), d = 0; for (let s = 512; s; s >>= 1) { const a = x & s ? 1 : 0, b = y & s ? 1 : 0; d += s * s * ((3 * a) ^ b); if (!b) { if (a) { x = 1023 - x; y = 1023 - y; } [x, y] = [y, x]; } } return d; };
  const key = new Float64Array(on.length); on.forEach((p, i) => { key[i] = order(p) * 1048576 + p; }); key.sort(); key.forEach((v, i) => { on[i] = v % 1048576; });
  const size = tall ? Math.min(w * .60, h * .218) : Math.min(w * .19, h * .5), k = size / z / (h / 2), o = new Float32Array(131072 * 4);
  for (let i = 0; i < 131072; i++) { const p = on[Math.floor((i + .5) / 131072 * on.length)]; o.set([(p % W + .5 - W / 2) * k, (H / 2 - Math.floor(p / W) - .5) * k + (tall ? .04 : 0), k * 1.1, 0], i * 4); }
  return { dots: o, line: tall ? [0, -1 / (H * k), .5 + .04 / (H * k)] : [1 / (W * k), 0, .5] };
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
const float BANDS=11.,L=9.,W=1.25;
// 帯の芯の位置。x は進む向き、返り値は (筒の角度のずれ, 筒の半径のずれ)
vec2 core(float x,vec4 g){return vec2(.20*sin(x*.36+g.x*9.+time*.045)+.045*sin(x*.9+g.y*17.-time*.07),.7*sin(x*.33+g.z*11.+time*.05));}
void main(){
  float n=float(gl_InstanceID),k=mod(n,BANDS);vec4 a=h4(n*1.37+3.1),b=h4(n*2.71+91.),g=h4(k*7.13+5.);
  float R0=4.8+5.4*fract(k*.618+.13),drift=(.16+.22*g.w)*(.7+3./R0);                       // 近い帯ほど、クジラに追い越されて速く後ろへ下がる
  float x=at.x+mod(a.x*2.*L-time*drift-at.x+L,2.*L)-L,xs=x+time*drift*.55;
  float view=atan(-cz.y,-cz.z),phi=(fract(k*.7548+.21)-.5)*2.*W;phi=view+mod(phi-view*.65+W,2.*W)-W;                      // 角度はカメラに少しだけついてくる
  vec2 m0=core(xs,g),m1=core(xs+.05,g);float wide=.12+.95*pow(.5+.5*sin(xs*.55+g.z*6.3+time*.03),1.6);
  vec2 e=vec2(a.y+a.z+b.x-1.5,b.y+b.z+b.w-1.5);e=sign(e)*pow(abs(e)/1.5,vec2(.8))*1.5;
  float r=R0+m0.y+e.y*wide*.8,ph=phi+m0.x+e.x*wide/R0*1.25;
  vec3 c=vec3(x,at.y+sin(ph)*r,at.z+cos(ph)*r),t0=vec3(0.,cos(ph),-sin(ph)),rr=vec3(0.,sin(ph),cos(ph));
  vec3 d=normalize(vec3(1.,0.,0.)+(t0*(m1.x-m0.x)*r+rr*(m1.y-m0.y))/.05*.9+(a.wzy-.5)*.16),si=normalize(cross(d,vec3(0.,1.,.02))),up=cross(si,d);
  vec3 m=texelFetch(tm,ivec2(gl_VertexID,0),0).xyz;float s=(a.w<.03?.150:a.w<.25?.088:.056);float tl=.5-m.x;m.z+=.085*tl*tl*sin(m.x*6.+time*(6.+4.*b.x)+b.y*60.);m*=s;m.y*=1.25;
  vec3 w=c+d*m.x+up*m.y+si*m.z;gl_Position=VP*vec4(w,1.);float dist=length(w-eye);
  vec3 base=sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid);float near=1.-smoothstep(8.,15.,dist);
  // 群れが向きを変える所で、腹がいっせいに光る。その明るい所が帯の上を走っていく
  float flash=smoothstep(.72,1.,sin(xs*1.15+g.y*6.-time*.55+e.x*1.6));vec3 body=mix(mix(mix(mix(ink,mid,.45),base*.72,.35),mix(mid,bg,.45),1.-smoothstep(.35,.75,base.b)),pale,max(flash*.75,m.y<-.01*s?.28:0.));
  col=vec4(mix(base,body,.20+.48*near),1.);gl_PointSize=clamp(px*s*.125/dist,1.,16.);
  if(b.x>show)gl_Position=vec4(2.,2.,2.,1.);}`;
// 海に漂う粒。クジラが進むぶん後ろへ流れる
export const DUST_VS = `#version 300 es
precision highp float;precision highp int;uniform mat4 VP;uniform vec3 eye,mid,bg;uniform float travel,px,time;uniform vec2 fog;uniform float as;out vec4 col;${SEA}
float h(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){float i=float(gl_VertexID);vec3 r=vec3(h(i+.1),h(i+91.7),h(i+37.3));vec3 b=vec3(5.,3.4,4.2);
  vec3 p=vec3(fract(r.x-travel/b.x),fract(r.y+.01*sin(time*.3+i)),r.z)*b-b*.5;gl_Position=VP*vec4(p,1.);float d=length(p-eye);
  float a=smoothstep(.25,.7,d)*(1.-smoothstep(fog.y*.8,fog.y*1.6,d))*smoothstep(.5,.44,abs(p.x/b.x));vec3 b0=sea(gl_Position.xy/gl_Position.w*vec2(as,1.),bg,mid);col=vec4(mix(b0,mix(mid,bg,light.z*.6),.55*a),1.);gl_PointSize=clamp(px*.0022*(1.+2.*h(i+5.))/d,1.,6.)*step(.02,a);}`;

// 魚の型。横から見て魚に見えるよう、輪郭と背びれ尾びれに点を置く
export const TINY = 16, SAMPLE = 16000; // 小さい魚の点の数、前からの大きさの魚の割合、群れの密度を測るのに使う匹数
export function fishPoints(n) {
  const out = []; let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const h = x => { const t = (.5 - x) / .82; return t < .34 ? .105 * Math.pow(1 - Math.pow(1 - t / .34, 2), .6) : .105 * (1 - .80 * Math.pow((t - .34) / .66, 1.25)); };
  n -= TINY; const nt = Math.round(n * .16), nd = Math.round(n * .07), nb = n - nt - nd - 2;
  for (let sd = -1; sd <= 1; sd += 2) out.push([.355, .028, sd * .03, 1]);
  const xs = []; for (let i = 0; i < nb; i++) { let x, k = 0; do { x = .5 - .82 * r(); } while (r() * .105 > h(x) && ++k < 50); xs.push(x); } xs.sort((a, b) => a - b);
  xs.forEach((x, i) => { const u = ((i * .61803) % 1) * 2 - 1, y = u * h(x), z = Math.sqrt(1 - u * u) * h(x) * .46 * (i % 2 ? 1 : -1); out.push([x, y, z, 0]); });
  for (let i = 0; i < nt; i++) { const a = (i + .5) / nt, u = a * 2 - 1, b = Math.sqrt(r()); out.push([-.29 - .20 * b * (.45 + .55 * Math.abs(u)), u * .145 * b, 0, 2]); }
  for (let i = 0; i < nd; i++) { const a = (i + .5) / nd; out.push([.10 - .18 * a, .085 + .075 * a * (1 - .5 * a) * r() * 1.4, 0, 2]); }
  // 並べ替えて、点を減らしても形が残るようにする
  const e = []; for (let i = 0; i < 12; i++) { const x = .46 - .068 * i, u = i % 2 ? -.6 : .6; e.push([x, u * h(x), h(x) * .3 * (i % 4 < 2 ? 1 : -1), 0]); } for (const [x, y] of [[-.38, .05], [-.38, -.05], [-.46, .11], [-.46, -.11]]) e.push([x, y, 0, 2]); // 先頭の16点だけで小さい魚になる
  e.push(...out.splice(0, 2)); for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return new Float32Array([...e, ...out].flat());
}
export function seedFish(n) {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const P = new Float32Array(n * 4), V = new Float32Array(n * 4), S = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const u = r(); let part = u < PARTS[0] ? 0 : u < PARTS[0] + PARTS[1] ? 1 : u < 1 - PARTS[3] ? 2 : 3; if (i < 6) part = 0;
    P.set([(r() * 2 - 1) * 1.2, (r() * 2 - 1) * .5, (r() * 2 - 1) * .6, .3], i * 4); V.set([.05, 0, 0, part], i * 4); S.set([r(), r(), r(), r()], i * 4); }
  return { P, V, S };
}

// ---- 1コマぶんの値。ここだけで揺らぎとカメラが決まる ----
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function autoHold(t) {                                    // 普段は高め。ときどき深くほどけて、また集まる
  const c = (t + 40) % 52; const dip = ss(14, 19, c) * (1 - ss(20.5, 27.5, c));
  return Math.min(1, Math.max(0, .84 + .07 * Math.sin(t * .31) + .05 * Math.sin(t * .83 + 1) - .66 * dip));
}
export const FOV = .56;
// 縦長の画面では、クジラ全体が入る距離を保ったまま、まわりをゆっくり回り込む。dir はカメラのいる向き、up は画面の上にくる向き。頭は+x、背は+y
export const PATH = [
  { k: 1.02, dir: [.16, .08, 1], up: [.58, 1, 0] },          // 横から。斜め上へ泳いでいく
  { k: 1.0, dir: [.78, .10, .62], up: [.22, 1, 0] },         // 斜め前へ回り込む
  { k: 1.0, dir: [.70, -.44, .56], up: [.34, 1, 0] },        // もぐって、下から見上げる
  { k: 1.04, dir: [-.10, -.34, .94], up: [.56, 1, 0] },      // 下を通って横へ
  { k: .96, dir: [-.80, .30, .54], up: [-.18, 1, 0] },       // 尾の後ろから追う
];
const EDGE = [[1.04, 0, 0], [-1.02, .02, .30], [-1.02, .02, -.30], [.12, -.34, .52], [.12, -.34, -.52]];     // 頭、尾びれ、胸びれの先。これが収まるように距離を決める
export const LEG = 12;                                                              // 1つの見え方から次へ移る秒数。止まらずに動き続ける
export function camera(t, w, h, dy = 0, dp = 0) {
  const as = w / h, tall = as < .8; if (tall) return tallCamera(t, h, as, dy, dp);
  const D = as < 1.35 ? 4.6 : 3.75;
  const yaw = .34 * Math.sin(t * .085) + .10 * Math.sin(t * .13 + 1) + dy, pit = Math.max(-1.1, Math.min(1.1, -.10 + .10 * Math.sin(t * .071 + 2) + dp));
  const st = Math.sin(t * BEAT + 2.2);                                                    // カメラは少し遅れて追うので、クジラは画面の中でも進んだり浮き沈みしたりする
  const at = [-.22 + .11 * Math.sin(t * .21) - .022 * st, -.14 + .07 * Math.sin(t * .27) + .022 * Math.sin(t * BEAT + .9), 0];
  const eye = [at[0] + D * Math.sin(yaw + .22) * Math.cos(pit), at[1] + D * Math.sin(pit), at[2] + D * Math.cos(yaw + .22) * Math.cos(pit)];
  const roll = -.10 + .07 * Math.sin(t * .19);
  return view(eye, at, [Math.sin(roll), Math.cos(roll), 0], h, as, D);
}
function tallCamera(t, h, as, dy, dp) {
  const n = PATH.length, s = Math.max(0, t - 9) / LEG, i = Math.floor(s), f = s - i, q = k => PATH[((i + k) % n + n) % n];
  const w = [-f * (1 - f) * (1 - f) / 2, 1 + f * f * (1.5 * f - 2.5), f * (.5 + f * (2 - 1.5 * f)), f * f * (f - 1) / 2]; if (t < 9) w.splice(0, 4, 0, 1, 0, 0);
  const mixv = k => [0, 1, 2].map(c => w.reduce((a, v, j) => a + v * nrm(q(j - 1)[k])[c], 0)), zoom = w.reduce((a, v, j) => a + v * q(j - 1).k, 0), st = Math.sin(t * BEAT + 2.2);
  let z = nrm(mixv('dir')), up = mixv('up'); const x0 = nrm(cross(up, z)), y0 = cross(z, x0), a = .06 * Math.sin(t * .13 + 1) + dy, b = .04 * Math.sin(t * .071 + 2) + dp;
  z = z.map((v, i) => (v * Math.cos(a) + x0[i] * Math.sin(a)) * Math.cos(b) + y0[i] * Math.sin(b)); const x = nrm(cross(y0, z)), y = cross(z, x), T = Math.tan(FOV / 2);
  const soft = l => Math.log(l.reduce((a, v) => a + Math.exp(v * 9), 0)) / 9, D0 = 2.9 / as, near = EDGE.map(p => D0 / (D0 - dot(p, z))), px = EDGE.map((p, i) => dot(p, x) * near[i]), hi = soft(px), lo = -soft(px.map(v => -v)), py = EDGE.map((p, i) => dot(p, y) * near[i]), mid = (soft(py) - soft(py.map(v => -v))) / 2;
  const D = Math.max(3.6, (hi - lo) / 2 / (T * as) * zoom + .35), cx = (hi + lo) / 2 + .03 * Math.sin(t * .21) - .022 * st * x[0], cy = mid * .8 - D * T * .02 + .03 * Math.sin(t * .27);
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
export const SZ = [1, 4, 10, 25], SHARE = [.56, .22, .10, .12], PER = 1.18, CHUNK = 12000, SPAN = 2.8, HERO = 6;
export const fishModels = () => { const o = new Float32Array(1024 * 4); let k = 0; for (const c of SZ) { o.set(fishPoints(c * 16), k * 4); k += c * 16; } return o; };
export function shoal(max) {
  const R = new Float32Array(Math.ceil(max * PER) * 4), held = new Array(max).fill(null), kind = new Int8Array(max), busy = new Float64Array(max), cnt = [0, 0, 0, 0];
  const code = (s, k, j) => s * 128 + k * 32 + j;
  const give = (s, k, list, t, d) => { held[s] = list; kind[s] = k; cnt[k]++; busy[s] = t + d + .4; list.forEach((p, j) => { const i = p * 4; R[i] = R[i + 1]; R[i + 1] = code(s, k, j); R[i + 2] = t; R[i + 3] = d; }); };
  const take = (s, t) => { const l = held[s]; held[s] = null; cnt[kind[s]]--; busy[s] = t + SPAN * 1.3 + .4; return l; };
  let N = 0, Q = 0;
  return { R, cnt, get fish() { return cnt[0] + cnt[1] + cnt[2] + cnt[3]; },
    fit(n) { N = n; Q = Math.round(n * PER); held.fill(null); busy.fill(0); cnt.fill(0); let p = 0, f = 0, step = 7919; while (n % step === 0) step += 2; const add = k => { const l = []; for (let j = 0; j < SZ[k]; j++) l.push(p++); const s = f++ * step % n; give(s, k, l, -99, SPAN); for (const q of l) R[q * 4] = R[q * 4 + 1]; };
      for (let i = 0; i < HERO; i++) { add(3); busy[(f - 1) * step % n] = 1e12; } for (let k = 3; k; k--) for (let i = Math.round(Q * SHARE[k] / SZ[k]); i > 0; i--) add(k); while (p < Q) add(0); return Q; },
    // d: 泳ぎ手 [from, from+count) の位置(前半)と速さ(後半)
    mix(d, from, count, t, dt, rate, k) { const v = count * 4, near = (c, r, ok) => { const l = [], p = c * 4, o = Math.floor(Math.random() * count); for (let j = 0; j < count && l.length < 40; j++) { const i = (o + j) % count, q = i * 4; if (i === c) continue; const X = d[q] - d[p], Y = d[q + 1] - d[p + 1], Z = d[q + 2] - d[p + 2]; if (X * X + Y * Y + Z * Z > r * r) continue;
          const A = d[v + q] - d[v + p], B = d[v + q + 1] - d[v + p + 1], C = d[v + q + 2] - d[v + p + 2]; if (A * A + B * B + C * C > .035 || (d[v + q + 3] >= 4) !== (d[v + p + 3] >= 4) || busy[from + i] > t || !ok(from + i)) continue; l.push(from + i); } return l; };
      // 大きい魚が集まる場所と、細かくほどける場所を、群れの中でゆっくり動かす。0なら細かく、1なら大きく
      const big = c => { const x = d[c * 4], y = d[c * 4 + 1], z = d[c * 4 + 2], f = Math.sin(x * 3.1 - t * .23 + 1.7 * Math.sin(z * 2.3 + t * .11)) + Math.sin(y * 5.3 + x * 1.9 + t * .17 + 2); return Math.min(.97, Math.max(.03, .5 + .55 * f)); };
      const pick = (ok, up) => { for (let i = 0; i < 900; i++) { const c = Math.floor(Math.random() * count); if (busy[from + c] <= t && ok(from + c) && (big(c) > Math.random()) === up) return c; } return -1; };
      const times = x => Math.floor(x) + (Math.random() < x % 1 ? 1 : 0), len = () => SPAN * (.8 + Math.random() * .5);
      { const goal = Q * SHARE[k] / SZ[k] * (1 + .35 * Math.sin(t * .11 + k * 2.1)), base = goal * dt * rate / [0, 34, 26, 20][k], lean = cnt[k] / goal;      // 多い大きさは分かれやすく、少ない大きさは集まりやすい
        for (let i = times(base * Math.min(3, lean * lean)); i > 0; i--) { const c = pick(s => held[s] && kind[s] === k, false); if (c < 0) break; const s = from + c, idle = x => !held[x]; let seats = near(c, .05 + .02 * k, idle); if (seats.length < SZ[k] - 1) seats = near(c, .10 + .03 * k, idle); seats.unshift(s);
          const part = [SZ[k], 0, 0], num = () => part[0] + part[1] + part[2]; if (k > 1 && Math.random() < .4) { part[0] -= 4; part[1]++; } while (num() > seats.length && part[0] >= 4) { part[0] -= 4; part[1]++; } while (k > 2 && num() > seats.length && part[1] >= 2 && part[0] >= 2) { part[1] -= 2; part[0] -= 2; part[2]++; } if (num() > seats.length || num() < 2) continue;
          const l = take(s, t), dd = len(); let z = 0; for (let e = 2; e >= 0; e--) for (let g = part[e]; g > 0; g--) give(seats[z++], e, l.splice(0, SZ[e]), t, dd); }
        for (let i = times(base * Math.min(3, 1 / Math.max(lean * lean, .1))); i > 0; i--) { const c = pick(s => held[s] && kind[s] < k, true); if (c < 0) break; const s = from + c, set = [s]; let sum = SZ[kind[s]]; for (const m of [.05 + .02 * k, .10 + .03 * k]) for (const x of sum === SZ[k] ? [] : near(c, m, x => held[x] && kind[x] < k)) if (sum + SZ[kind[x]] <= SZ[k] && !set.includes(x)) { set.push(x); sum += SZ[kind[x]]; if (sum === SZ[k]) break; }
          if (sum !== SZ[k]) continue; const l = set.flatMap(x => take(x, t)); give(s, k, l, t, len()); } } } };
}
