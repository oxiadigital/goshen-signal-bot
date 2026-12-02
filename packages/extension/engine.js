/* Goshen Signal Bot analysis engine (same code as the web app and the APK) */
const TH={low:3,medium:4,high:5.6};
function swings(c,k=3){const H=[],Lw=[];for(let i=k;i<c.length-k;i++){let a=1,b=1;for(let j=i-k;j<=i+k;j++){if(c[j].h>c[i].h)a=0;if(c[j].l<c[i].l)b=0}if(a)H.push(i);if(b)Lw.push(i)}return[H,Lw]}
function fvgs(c,look=40){const o=[];for(let i=Math.max(2,c.length-look);i<c.length;i++){const a=c[i-2],b=c[i];let k,lo,hi;
 if(a.h<b.l){k=1;lo=a.h;hi=b.l}else if(a.l>b.h){k=-1;lo=b.h;hi=a.l}else continue;
 const later=c.slice(i+1);if(k>0?later.some(x=>x.l<lo):later.some(x=>x.h>hi))continue;o.push({k,lo,hi,i:i-2})}return o}
function obs(c,look=40){const n=c.length,avg=c.slice(-look).reduce((s,x)=>s+Math.abs(x.c-x.o),0)/look,o=[];
 for(let i=n-look;i<n-1;i++){const b=c[i+1].c-c[i+1].o;if(Math.abs(b)>1.5*avg){
  if(b>0&&c[i].c<c[i].o)o.push({k:1,lo:c[i].l,hi:c[i].h});if(b<0&&c[i].c>c[i].o)o.push({k:-1,lo:c[i].l,hi:c[i].h})}}
 return{o:o.slice(-3),avg}}
const ema=(c,p)=>{const k=2/(p+1);let e=c[0].c;return c.map(x=>e=x.c*k+e*(1-k))};
const sma=(c,p)=>c.slice(-p).reduce((s,x)=>s+x.c,0)/Math.min(p,c.length);
function stoch(c,p=14,k=3){const n=c.length;if(n<2)return 50;const r=[];for(let i=Math.max(0,n-k);i<n;i++){const w=c.slice(Math.max(0,i-p+1),i+1),hi=Math.max(...w.map(x=>x.h)),lo=Math.min(...w.map(x=>x.l));r.push(hi>lo?(c[i].c-lo)/(hi-lo)*100:50)}return r.reduce((a,b)=>a+b,0)/r.length}
function analyze(c){const f=[],add=(n,v)=>f.push({n,v});
 const[H,Lw]=swings(c);if(H.length<2||Lw.length<2)return{score:0,f};
 const la=c[c.length-1],px=la.c,h1=c[H[H.length-2]].h,h2=c[H[H.length-1]].h,l1=c[Lw[Lw.length-2]].l,l2=c[Lw[Lw.length-1]].l;
 if(h2>h1&&l2>l1)add('Bullish structure (HH+HL)',2);else if(h2<h1&&l2<l1)add('Bearish structure (LH+LL)',-2);
 if(px>h2)add('Bullish break of structure',1);if(px<l2)add('Bearish break of structure',-1);
 if(la.l<l2&&px>l2)add('Sell-side liquidity sweep',2);
 if(la.h>h2&&px<h2)add('Buy-side liquidity sweep',-2);
 fvgs(c).forEach(g=>{if(px>=g.lo&&px<=g.hi)add(g.k>0?'Inside bullish FVG':'Inside bearish FVG',1.5*g.k)});
 const{o,avg}=obs(c);o.forEach(b=>{if(px>=b.lo&&px<=b.hi)add(b.k>0?'At bullish order block':'At bearish order block',1.5*b.k)});
 const w=c.slice(-50),hi=Math.max(...w.map(x=>x.h)),lo=Math.min(...w.map(x=>x.l)),dc=px<(hi+lo)/2;
 add(dc?'Discount zone':'Premium zone',dc?1:-1);
 const bd=la.c-la.o;if(Math.abs(bd)>1.5*avg)add(bd>0?'Bullish displacement':'Bearish displacement',bd>0?1:-1);
 const e9=ema(c,9),e21=ema(c,21),n=c.length-1,up=e9[n]>e21[n];add(up?'EMA 9 above 21':'EMA 9 below 21',up?.5:-.5);
 const s7=sma(c,7),s20=sma(c,20),s50=sma(c,50);
 if(px>s7&&s7>s20&&s20>s50)add('SMA7 Buy',1);else if(px<s7&&s7<s20&&s20<s50)add('SMA7 Sell',-1);
 else if(px>s7)add('SMA7 Buy',.5);else if(px<s7)add('SMA7 Sell',-.5);
  const st=stoch(c,14,3);if(st<20)add('Stoch '+st.toFixed(0),1);else if(st>80)add('Stoch '+st.toFixed(0),-1);
 return{score:f.reduce((s,x)=>s+x.v,0),f}}
function verdict(a){const s=a.score,conf=Math.min(100,Math.round(Math.abs(s)/8*100)),th=TH[S.minq],d=s>=th?1:s<=-th?-1:0;
 return{d,conf,q:conf>=70?'high':conf>=50?'medium':'low',f:a.f,agree:`${a.f.filter(x=>Math.sign(x.v)===Math.sign(s)).length}/${a.f.length}`}}
