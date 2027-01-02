// Original landscape plates for the portrait header. Render once, keep the PWA static.
import sharp from "sharp";

const art = {};
const repeat = (count, draw) => Array.from({length:count}, (_,i)=>draw(i)).join("");
let seed = 1349;
function random() {
  seed = seed * 16807 % 2147483647;
  return seed / 2147483647;
}
const path = (d,fill,opacity=1)=>`<path d="${d}" fill="${fill}" opacity="${opacity}"/>`;
const line = (d,c,w=1,opacity=1)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" opacity="${opacity}"/>`;
const dot = (x,y,r,c,opacity=1)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity="${opacity}"/>`;
const gradient = (id,colors,horiz=false)=>`<linearGradient id="${id}" x2="${+horiz}" y2="${+!horiz}">${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join("")}</linearGradient>`;
const fill = (id,colors)=>gradient(id,colors)+path("M0 0H960V360H0Z","url(#"+id+")");
const stars = repeat(310, ()=>dot(random()*960,random()*200,.35+random()*.83,"#e4faff",random()*.9));
function flare(x,y,size,c) {
  return `<g transform="translate(${x} ${y})">${dot(0,0,size*.35,c,.13)+dot(0,0,size*.16,c,.22)+
    path("M0-"+size+"L1.7-1L"+size*.6+" 0L1.7 1L0 "+size+"L-1.7 1L-"+size*.6+" 0L-1.7-1Z",c)}</g>`;
}
function hills(peaks,shadow,mid,light,hi) {
  let prev = [0,240];
  return peaks.map(([x,y],i)=>{
    const end = peaks[i+1]?.[0] ?? 1000;
    const a=prev[0]-60, b=x+(end-x)*.84;
    prev=[x,y];
    const h=248-y;
    return path(`M${a} 248L${x} ${y}L${b} 248Z`,shadow)
      +path(`M${a} 248L${x} ${y}l-9 ${h*.37} 8 ${h*.25} -36 ${h*.38}Z`,mid)
      +path(`M${x} ${y}L${x-44} ${y+44*h/(x-a)}l21 -2 -5 19 14 -14 5 12Z`,light)
      +path(`M${x} ${y}l9 ${h*.33} 11 4 -1 13 30 10Z`,hi,.68)
      +path(`M${a+23} 248L${x-20} ${y+h*.52}l-25 ${h*.48}Z`,shadow,.66);
  }).join("");
}
const peaks = [[45,182],[130,128],[172,146],[261,79],[345,159],[408,141],[534,153],[640,119],[701,138],[776,85],[817,111],[895,149],[1015,80]];
const ice = hills(peaks,"#10263d","#244f77","#c2faff","#6bacc4");
art.polar=fill("sky",["#10172d","#21476f","#edb7ad","#101931"])+stars
  +flare(672,66,21,"#e9ffff")+dot(230,124,68,"#ffc9a9",.8)
  +`<g id="ice">${ice}</g>`
  +gradient("lake",["#618eb1","#163655","#071223"])+path("M0 242H960V360H0Z","url(#lake)")
  +'<use href="#ice" transform="translate(0 414) scale(1 -.69)" opacity=".55"/>'
  +repeat(190,()=>line(`M${960*random()} ${243+88*random()}h${32*random()+2}`,"#acebff",1,random()*.6))
  +path("M0 212L133 244L219 250L0 279ZM960 218L810 237L723 243L960 263Z","#081523");
const trees=repeat(153,i=>{
  const x=i*6.4,y=253+Math.sin(x*.021)*13+Math.cos(x*.033)*7;
  const h=12+random()*50;
  return path(`M${x} ${y-h}l-6 ${h*.6}h3l-7 ${h*.53}h20l-7 -${h*.53}h3Z`,"#09181c");
});
art.aurora=fill("dusk",["#090f27","#152749","#21918e","#112128"])+stars
  +repeat(130,i=>{
    const f=i/130;
    return line(`M-20 ${47-i*.77}C112 ${260-i*1.6} 211 ${33-i} 334 ${134-i*.52}S552 ${254-i} 685 ${127-i*.9}S848 ${190-i} 980 ${15-i}`,
      f<.36?"#42ffc5":f<.53?"#42c6ff":"#a378fa",3,.42*(1-f)**2);
  })
  +repeat(290,i=>line(`M${i*3.4} 0l-37 ${85+random()*66}`,"#0a1e35",1+random()*3,random()*.19))
  +path("M0 215L176 180L219 202L289 185L410 234L530 222L680 192L720 206L792 165L932 199L960 179V360H0Z","#0e3039")
  +trees+path("M0 232Q75 250 130 238T311 247T500 252T692 247T823 236T960 245V360H0Z","#09181c");

// A long exposure through two bends on a mountain pass.
const bend="M-50 386C90 195 495 338 655 221S424 193 300 153S144 89 20 142";
art.apex=fill("night",["#141426","#58314b","#d57347","#13131e"])+stars
  +path("M0 100L150 129L211 100L333 153L570 107L666 121L784 73L846 104L960 61V360H0Z","#322436")
  +path("M0 70L80 96L208 140L356 163L501 177L699 132L832 102L960 116V360H0Z","#161420")
  +repeat(120,()=>dot(random()*960,139+random()*40,random()*1.7,"#ffaf62",.89))
  +path("M0 106L200 128L309 182L636 178L960 82V360H0Z","#100f16")
  +line(bend,"#21202a",68)+line(bend,"#0b0c13",63)
  +repeat(6,i=>`<g transform="translate(0 ${i<3?-12+i*4:4+(i-3)*5})">${line(bend,i<3?"#ff3114":"#ff8b38",14,.12)+line(bend,i<3?"#ff391a":"#ffb952",2+i*.38)+line(bend,i===2?"#ffcf99":"#fff7dd",1,.86)}</g>`)
  +path("M0 155L109 163L253 205L438 228L231 264L0 290ZM960 93L865 120L753 203L706 248L509 312L960 324Z","#0a0c12")
  +repeat(11,i=>line(`M${725-i*34} ${254+8*i}l3 -13`,"#ff5938",2,.84));
const beams=["#ff7450","#42ddff"];
art.duet=fill("ink",["#181323","#141828","#090e17"])
  +repeat(28,i=>{
    const w=i*4;
    return line(`M0 ${55+w}Q240 ${260-w} 480 180T960 ${305-w}`,"#8a8ca7",.9,.13);
  })+beams.map((color,j)=>{
    const wave=`M-10 ${j?280:80}C125 ${j?258:102} 164 ${j?42:318} 286 ${j?122:238}S579 ${j?320:40} 708 ${j?209:151}S850 ${j?74:286} 975 ${j?99:261}`;
    return repeat(16,i=>line(wave,color,86-i*5,.027+i*.0018))+
      repeat(6,i=>`<g transform="translate(0 ${(i-3)*4})">${line(wave,color,i===3?5:1.5,.9)}</g>`)+line(wave,"#fff9f0",1.9);
  }).join("")+flare(280,119,15,"#c0faff")+flare(700,156,15,"#fff0cc");

art.prism=fill("night",["#161728","#131727","#0a0a13"])
  +gradient("mineral",["#abcaff","#3753b6","#181a34","#6b4bc3","#edb4ff"],true)
  +gradient("edge",["#f2ffff","#c8fdff","#48b9fd","#8272f2","#ffa7ff"],true)
  +repeat(2,j=>`<g transform="${j?"translate(960 360) scale(-1 -1)":""}">`+
    path("M-20 247L356 29L190 279Z","url(#mineral)")+
    path("M-20 247L260 144L356 29Z","#162744",.84)+
    path("M96 296L375 130L190 282Z","url(#edge)")+
    path("M212 327L409 46L340 314Z","url(#mineral)")+
    path("M239 284L409 46L326 213Z","#17192c",.7)+
    path("M151 263L409 46L326 213Z","url(#edge)",.48)+
    path("M239 284L409 46L245 283Z","#ecfaff")+
    line("M22 257L356 29L260 144M142 273L375 130L190 282","url(#edge)",1.4)+
    flare(290,186,22,"#fafaff")+"</g>");
for(const [id,drawing] of Object.entries(art)){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="360" viewBox="0 0 960 360">${drawing}</svg>`;
  await sharp(Buffer.from(svg)).webp({quality:77,effort:5}).toFile(`public/images/profile-${id}.webp`);
}
