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

export const SIM_VS = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 P; // xyz, 色
layout(location=1) in vec4 V; // xyz, 所属+離れ具合
layout(location=2) in vec4 S; // 個体差
uniform sampler2D grid,cnt;uniform float time,dt,hold,rho0;uniform vec4 want;uniform float cdf[17];uniform vec3 ro,rd;uniform float push,flow;
out vec4 oP;out vec4 oV;${BODY}${GRID}${NOISE}
vec4 slice(vec2 xy,int z){z=clamp(z,0,GN.z-1);vec2 o=vec2(z%GC.x,z/GC.x)*vec2(GN.xy);xy=clamp(xy,vec2(.5),vec2(GN.xy)-.5);return textureLod(grid,(o+xy)/vec2(GN.xy*GC),0.);}
vec4 cell(vec3 c){float z=c.z-.5;int i=int(floor(z));return mix(slice(c.xy,i),slice(c.xy,i+1),z-floor(z));}
vec3 cn(int k){return texelFetch(cnt,ivec2(k,0),0).rgb+texelFetch(cnt,ivec2(k,1),0).rgb+texelFetch(cnt,ivec2(k,2),0).rgb+texelFetch(cnt,ivec2(k,3),0).rgb;}
void main(){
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
  along*=min(1.,mix(1.2,.42,slowly)/max(length(along),1e-3));                 // 集まる間は、普段の泳ぎの速さを超えない
  vec3 held=body+along-n*clamp(er*7.,-.35,mix(.42,.25,far))*(1.-.35*smoothstep(.05,.02,er)*smoothstep(.0,.02,er))-gt*(part==0?.24:.30);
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
  oP=vec4(p,mix(P.w,tone,1.-exp(-dt*2.2)));oV=vec4(v,float(core&&part==0?4:part)+away);gl_Position=vec4(0.);}`;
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

// 粒で描く魚。型は1つ、くねりは描画側
export const DRAW_VS = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec4 P;layout(location=1) in vec4 V;layout(location=2) in vec4 S;layout(location=3) in vec4 M; // M: 型の点 xyz, 種類
uniform mat4 VP;uniform vec3 eye;uniform float time,sz,vary,px,cruise,peek;uniform vec2 fog;uniform vec3 bg,ink,mid,pale,hero;uniform int heroes,bigs,mids;uniform vec3 dot3;
out vec4 col;
void main(){
  bool he=gl_InstanceID<heroes;vec3 w=V.xyz+vec3(cruise,0.,0.);vec3 f=normalize(w),si=normalize(cross(f,vec3(0.,1.,.02))),up=cross(si,f);
  // 大きさは3つの群れ。ほとんどがとても小さい魚で、前からの大きさの魚と、大きい魚が少し混ざる
  bool big=gl_InstanceID<bigs,midf=gl_InstanceID<mids;float r=fract(S.w*37.31+S.z*11.7),k3=fract(r*41.);float b=big?1.6+.5*k3:midf?(r<.7?.60+.20*k3:1.+.25*k3):.29+.15*k3;b=mix(midf?.52:.34+.08*k3,b,vary);if(he)b=2.;
  float s=sz*b;vec3 m=M.xyz;m.y*=.80+.55*fract(S.w*13.7);float tl=.5-m.x;m.z+=.085*tl*tl*sin(m.x*6.+time*(7.+3.*S.w)/sqrt(b)+S.w*60.);
  vec3 wp=P.xyz+(f*m.x+up*m.y+si*m.z)*s;gl_Position=VP*vec4(wp,1.);float d=length(wp-eye);
  float tone=P.w,k=M.y/.105;vec3 c=mix(mix(ink,mid,smoothstep(.25,.9,k)*.42),mix(mid,pale,.25+.6*tone),smoothstep(.0,-.35,k));c=mix(c,pale,smoothstep(.35,.75,tone)*(k>.45?.45:1.));
  bool core=V.w>=4.;if(core)c=mix(c,mix(mix(ink,mid,.45),mix(bg,pale,.45),tone),.6);if(peek>0.&&core)he=true;if(he)c=mix(hero,vec3(1.),smoothstep(.0,-.4,k));
  if(M.w>.5&&M.w<1.5)c=mix(c,tone>.5?ink:pale,.95);
  c*=.94+.12*fract(S.w*71.+M.x*37.);
  float fg=smoothstep(fog.x,fog.y,d);col=vec4(mix(c,bg,fg),1.);float dens=big?dot3.z:midf?dot3.y:dot3.x;if(!core&&V.w<1.&&fract(S.z*13.1)>1.-.78*peek)gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=clamp(px*s/d*dens*(M.w>.5&&M.w<1.5?1.25:1.),1.,40.);}`;
export const DRAW_FS = `#version 300 es
precision mediump float;in vec4 col;out vec4 o;void main(){vec2 q=gl_PointCoord-.5;if(dot(q,q)>.26)discard;o=col;}`;
// 海に漂う粒。クジラが進むぶん後ろへ流れる
export const DUST_VS = `#version 300 es
precision highp float;precision highp int;uniform mat4 VP;uniform vec3 eye,mid,bg;uniform float travel,px,time;uniform vec2 fog;out vec4 col;
float h(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){float i=float(gl_VertexID);vec3 r=vec3(h(i+.1),h(i+91.7),h(i+37.3));vec3 b=vec3(5.,3.4,4.2);
  vec3 p=vec3(fract(r.x-travel/b.x),fract(r.y+.01*sin(time*.3+i)),r.z)*b-b*.5;gl_Position=VP*vec4(p,1.);float d=length(p-eye);
  float a=smoothstep(.25,.7,d)*(1.-smoothstep(fog.y*.8,fog.y*1.6,d))*smoothstep(.5,.44,abs(p.x/b.x));col=vec4(mix(bg,mid,.55*a),1.);gl_PointSize=clamp(px*.0022*(1.+2.*h(i+5.))/d,1.,6.)*step(.02,a);}`;

// 魚の型。横から見て魚に見えるよう、輪郭と背びれ尾びれに点を置く
export const TINY = 16, MID = .075, SAMPLE = 16000; // 小さい魚の点の数、前からの大きさの魚の割合、群れの密度を測るのに使う匹数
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
export function camera(t, w, h, dy = 0, dp = 0) {
  const as = w / h, tall = as < .8, D = tall ? 8.1 : as < 1.35 ? 4.6 : 3.75;
  const yaw = .34 * Math.sin(t * .085) + .10 * Math.sin(t * .13 + 1) + dy, pit = Math.max(-1.1, Math.min(1.1, -.10 + .10 * Math.sin(t * .071 + 2) + dp));
  const st = Math.sin(t * BEAT + 2.2);                                                    // カメラは少し遅れて追うので、クジラは画面の中でも進んだり浮き沈みしたりする
  const at = [(tall ? -.06 : -.22) + .11 * Math.sin(t * .21) - .022 * st, (tall ? -.32 : -.14) + .07 * Math.sin(t * .27) + .022 * Math.sin(t * BEAT + .9), 0];
  const eye = [at[0] + D * Math.sin(yaw + .22) * Math.cos(pit), at[1] + D * Math.sin(pit), at[2] + D * Math.cos(yaw + .22) * Math.cos(pit)];
  const z = nrm(sub(eye, at)), roll = -.10 + .07 * Math.sin(t * .19), x = nrm(cross([Math.sin(roll), Math.cos(roll), 0], z)), y = cross(z, x);
  const Vw = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
  const f = 1 / Math.tan(FOV / 2), n = .05, r = 30, Pj = [f / as, 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0];
  return { VP: mul(Pj, Vw), eye, x, y, z, as, fog: [D - .20, D + 1.55], px: h * f / 2 };
}

export const fishSize = n => .062 * Math.pow(60000 / Math.min(n, 60000), .4);                 // 魚が少ない時は、すき間が空かないよう少し大きく
export const BIG = .010, MORE = 104;                                          // 大きい魚の割合と、大きい魚だけに足す粒の数
