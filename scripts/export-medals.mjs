// Source for the web exports. Art coordinates run from -60 to 60 around the optical centre.
// The player receives only the raster assets, never this drawing code.
import { mkdir } from "node:fs/promises";
import { crewAwards, crewSeries } from "../src/lib/crew-rewards.ts";
import sharp from "sharp";
import { playerMedals } from "../src/lib/player-rewards.ts";

const grades = ["bronze", "silver", "gold", "platinum", "diamond", "graphite"];
const alloys = [
  ["#713c27", "#ab623b", "#d78852", "#efae75", "#ffd9b1", "#512b20"],
  ["#485565", "#8592a4", "#b2becd", "#dee7f1", "#ffffff", "#242a34"],
  ["#774014", "#cc8420", "#ffbc41", "#ffda74", "#fff3bb", "#4a280e"],
  ["#434c58", "#8b99a7", "#c7d2db", "#e9f4f9", "#ffffff", "#25282f"],
  ["#42475c", "#88949d", "#dae2ed", "#f5feff", "#fff", "#343845"],
  ["#333841", "#56606b", "#798490", "#b6c3ce", "#e7f2fa", "#181c22"],
];
const lime = "url(#lime)", metal = "url(#metal)", edge = "url(#edge)", enamel = "url(#enamel)";
const dark = "#121417", pearl = "#fbffc5";

const path = (d, color) => `<path d="${d}" fill="${color}" fill-rule="evenodd"/>`;
const poly = (pts,c) => `<polygon points="${pts.join(" ")}" fill="${c}"/>`;
const circle = (r,c,x=0,y=0) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const group = (art,t) => `<g transform="${t}">${art}</g>`;
const scale = (art,k) => group(art, `scale(${k})`);
const move = (art,x,y) => group(art,`translate(${x} ${y})`);
const pair = art => art + group(art,"scale(-1 1)");
const ring = (count,fn) => Array.from({length:count},(_,i)=>fn(i)).join("");
const star = c => path("M0-12L3-3L11 0L3 3L0 12L-3 3L-11 0L-3-3Z",c);
const logo = c => scale(move(path("M48 350 L178 163 L247 163 L273 218 L367 163 L464 163 L387 268 L326 293 L455 293 L398 347 L200 347 L263 293 L304 293 L368 207 L240 296 L205 220 L154 294 Z", c),-256,-256),.107);

function gradient(id,colors,x=0.76){
  const stops=colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join("");
  return `<linearGradient id="${id}" x1="0" x2="${x}" y1="0" y2="1">${stops}</linearGradient>`;
}

function facets(outer,inner,colors,split=false){
  return ring(outer.length,i=>{
    const j=(i+1)%outer.length,c=colors[i%colors.length];
    if(!split)return poly([outer[i],outer[j],inner[j],inner[i]],c);
    return poly([outer[i],outer[j],inner[j]],c)+poly([outer[i],inner[j],inner[i]],colors[(i+2)%colors.length]);
  });
}

// Wide step cut with flat ends. The central table stays visible at avatar size.
function emerald(x,y,size=1) {
  const shape=[[-8,-7],[8,-7],[14,0],[8,7],[-8,7],[-14,0]];
  const table=[[-5,-3],[5,-3],[8,0],[5,3],[-5,3],[-8,0]];
  return move(scale(poly(shape,"#88aa08")+facets(shape,table,[pearl,"#cbfa18","#759615","#526800","#a9db03","#efff88"])+poly(table,lime),size),x,y);
}

const silhouettes = {
  code: [[0,-44],[37,-24],[37,18],[0,49],[-37,18],[-37,-24]],
  race: [[-25,-39],[25,-39],[43,-17],[29,31],[0,46],[-29,31],[-43,-17]],
  frequency: [[-16,-41],[16,-41],[40,-19],[40,18],[15,41],[-15,41],[-40,18],[-40,-19]],
  field: [[-17,-41],[25,-41],[40,-26],[40,0],[17,41],[-25,41],[-40,26],[-40,0]],
  dash: [[-17,-39],[45,-39],[32,19],[15,39],[-45,39],[-33,-18]],
  tower: [[-36,-23],[0,-45],[36,-23],[36,30],[25,41],[-25,41],[-36,30]],
  clean: [[-35,-34],[0,-42],[35,-34],[35,14],[25,32],[0,46],[-25,32],[-35,14]],
  gate: [[-36,-38],[36,-38],[36,-13],[30,-7],[30,7],[36,13],[36,38],[-36,38],[-36,13],[-30,7],[-30,-7],[-36,-13]],
  route: [[-24,-38],[0,-30],[23,-40],[40,-24],[40,22],[22,39],[0,30],[-24,41],[-40,24],[-40,-22]],
  finish: [[-22,-38],[21,-38],[40,-20],[34,21],[0,46],[-34,21],[-40,-20]],
  cup: [[-43,-34],[0,-43],[43,-34],[36,15],[17,38],[0,44],[-17,38],[-36,15]],
  dial: [[0,-43],[25,-35],[41,-13],[41,13],[25,35],[0,44],[-25,35],[-41,13],[-41,-13],[-25,-35]],
  signal: [[0,-44],[40,-16],[40,17],[17,37],[-17,37],[-40,17],[-40,-16]],
};

const series = {
  "crew-games":["dial","wheel"], "crew-wins":["cup","laurel"],
  "crew-podiums":["tower","trident"], "crew-points":["race","arrows"],
  "Коды":["code","hash"],
  "Игры":["race","road"],
  "Загадки":["frequency","question"],
  "Класс E":["field","e"],
  "Классика":["route","map"],
  "Сафари":["dial","compass"],
  "Агентская":["signal","agent"],
  "Спринт":["dash","bolt"],
  "Финиши":["finish","flag"], "Победы":["cup","one"], "Подиумы":["tower","podium"],
  "Напарники":["signal","sync"], "Чистые финиши":["clean","check"], "Гостевые игры":["gate","ticket"],
};
const specials = {
  "first-trace":["code","scan"], "on-air":["frequency","wave"],

  spectrum:["dial","spectrum"], "three-e":["field","three"],
  "three-cities":["race","city"],
  "extra-signal":["code","plus"], "shum-signal":["signal","shum"],
  "final-pass":["cup","pass"], "cup-bronze":["cup","trophy"], "cup-silver":["cup","trophy"], "cup-gold":["cup","trophy"],
  "tempo-change":["race","switch"],
};

function emblem(icon,c) {
  const draw=d=>path(d,c);
  switch (icon) {
    case "wheel": return draw("M0-23A23 23 0 1 1 0 23A23 23 0 1 1 0-23ZM-17-5Q0-10 17-5A18 18 0 0 0-17-5ZM-18 1Q-5 2-4 17A18 18 0 0 1-18 1ZM18 1Q5 2 4 17A18 18 0 0 0 18 1ZM-3 0A3 3 0 1 0 3 0A3 3 0 1 0-3 0Z");
    case "laurel":return draw("M-12-19H12V-8Q12 4 4 6V13H12L16 20H-16L-12 13H-4V6Q-12 4-12-8ZM-6-12L0-4L6-12Z")+pair(draw("M-15-16H-23Q-23 1-11 5L-13-2Q-17-5-17-11H-15Z"));
    case "trident":return draw("M-21-9L-10-1L0-20L10-1L21-9L17 10H-17ZM-16 14H16V20H-16Z");
    case "arrows":return group(draw("M-21 1V-10L0-23L21-10V1L0-11ZM-21 20V9L0-4L21 9V20L0 8Z"),"skewX(-9)");
    case "hash": return group(draw("M-13-22H-4V22H-13ZM4-22H13V22H4Z")+draw("M-22-12H22L18-4H-22ZM-18 4H22V12H-22Z"),"skewX(-11)");
    case "road": return draw("M-7-21H-1L-4 21H-24ZM1-21H7L24 21H4ZM-1-18H1L1.3-11H-1.3ZM-1.5-6H1.5L2 2H-2ZM-2.3 8H2.3L3 21H-3Z");
    case "question": return group(draw("M-18-8Q-15-23 2-23C21-23 24-5 11 2L5 6V10H-6V5Q-6 1-1-2L5-6C10-10 7-14 1-14Q-5-14-7-8ZM-6 14H5V23H-6Z"),"skewX(-9)");
    case "e": return group(draw("M-16-21H21L17-12H-6V-5H14L10 4H-6V12H20L16 21H-16Z"),"skewX(-13)");
    case "scan": return pair(draw("M-22-7V-21H-7V-15H-16V-7ZM-22 7V21H-7V15H-16V7Z"))+draw("M-21-3H21L17 3H-21Z");
    case "wave": return circle(6,c)+pair(draw("M-12-14Q-23 0-12 14L-8 10Q-15 0-8-10ZM-19-20Q-35 0-19 20L-15 16Q-27 0-15-16Z"));
    case "flag": return draw("M-19-20H-13V23H-19ZM-9-20H1V-10H-9ZM11-20H21V-10H11ZM1-10H11V0H1ZM-9 0H1V10H-9ZM11 0H21V10H11Z");
    case "podium": return draw("M-22 1H-10V17H-22ZM-6-10H6V17H-6ZM10 7H22V17H10Z")+move(scale(star(c),.56),0,-20);
    case "one": return group(draw("M-13-13L2-22H9V12H18V21H-16V12H-3V-8L-13-3Z"),"skewX(-9)");
    case "spectrum":return group(draw("M-22-4H-15V18H-22ZM-10-13H-3V18H-10ZM2-21H9V18H2ZM14-9H21V18H14Z"),"skewX(-11)");
    case "three":return draw("M-14-20H16V-12L7-4Q20-2 17 10Q15 23-5 20L-17 16L-13 8Q5 16 7 7Q8 1-8 3V-4L2-12H-14Z");
    case "check":return draw("M-23 1L-16-6L-5 5L17-17L24-10L-5 19Z");
    case "ticket":return group(draw("M-23-15H23V-5Q14 0 23 5V15H-23V5Q-14 0-23-5ZM-4-10V-3H-11V3H-4V10H4V3H11V-3H4V-10Z"),"rotate(-15)");
    case "city":return draw("M-22-2L-11-8V17H-22ZM-7-12L6-23V17H-7ZM10-12L22-5V17H10Z");
    case "plus":return draw("M-6-21H6V-6H21V6H6V21H-6V6H-21V-6H-6Z");
    case "shum":return draw("M-22-9L-12-17H10L17-26H22L15-14L22-8V12L12 19H-13L-22 12ZM-16-6L0-2L16-6L15 4L0 10L-15 4Z")+pair(draw("M-13-2L-3 1L-5 5L-11 3Z"));
    case "pass":return group(draw("M-17-24H17V23H-17ZM-9-19V-14H9V-19ZM-11 0L-2 12L12-5L8-9L-2 3L-7-4Z"),"rotate(11)");
    case "trophy":return draw("M-14-21H14V-17H24Q24 1 11 4Q10 9 4 11V16H13V22H-13V16H-4V11Q-10 9-11 4Q-24 1-24-17H-14ZM-14-12H-18Q-18-5-13-3ZM14-12H18Q18-5 13-3Z");
    case "map":return draw("M-23-13L-10-20V13L-23 20ZM-6-20L6-13V20L-6 13ZM10-13L23-20V13L10 20Z");
    case "compass":return draw("M-20 21L-9-8L20-21L9 8ZM-4-4L3-4L4 4L-3 4Z");
    case "agent":return draw("M-22-4L-16-10L-10-22L0-18L11-22L17-10L23-4ZM-22 1H22L16 15L5 16L0 10L-5 16L-16 15ZM-16 5L-7 11L-6 6ZM16 5L7 11L6 6Z");
    case "bolt":return draw("M1-24H20L5-5H21L-12 25L-5 5H-21Z");
    case "switch":return draw("M-22-13H5V-22L23-9L5 4V-5H-22ZM22 13H-5V22L-23 9L-5-4V5H22Z");
    case "sync":return draw("M-24-4H-15L-7-21L2 4L8-11L15-4H25V4H12L10 2L1 22L-8-3L-11 4H-24Z");
    default:throw Error("Missing medal symbol: "+icon);
  }
}

// Distinct structural pieces for each family, visible in silhouette even without colour.
function rails(body,k) {
  if (k<2) return "";
  const d=(shape,fill=metal)=>path(shape,fill);
  let base="";
  switch(body){
    case "code":
      base=d("M24-15L48-35L44 0L29 17Z")+d("M48-35L38-2L29 17L44 0Z",edge);
      if(k>2)base+=d("M22-26L55-46L49-12L32 10Z")+d("M55-46L49-12L32 10Z",edge)
        +d("M55-46L27-12L22-26Z","#fcffff")+d("M43 6L53-7L48 15L26 32Z",edge)+d("M48-32L42-14L32-4Z",lime);
      if(k===4)base+=d("M4-39L36-56L26-19Z",edge)+d("M36-56L24-28L4-39Z",lime)
        +d("M38 26L26 43L5 52Z")+d("M38 26L26 43L18 42Z",lime);
      break;
    case "race":
      base=d("M10-44L26-48L53-18L44-7Z")+d("M53-18L38-21L27-43Z",edge);
      if(k>2) base+=d("M48-6L57-14L40 25L26 40Z")+d("M53-9L36 24L45-13Z",lime);
      if(k===4) base+=d("M5-51L19-57L49-40L32-43Z",lime)+d("M50 12L37 39L15 51Z",edge)+d("M50 12L37 39L32 32Z",lime);
      break;
    case "frequency":
      base=d("M43-15L50-7V8L43 16Z");
      if(k>2) base+=d("M53-8L58-3V4L53 9Z",lime)+d("M5-43L32-46L39-25Z")+d("M32-46L39-25L29-34Z",edge);
      if(k===4) base+=d("M7-50L22-57L45-33L30-49Z",lime)+d("M40 23L26 49L9 52Z")+d("M35 32L26 49L9 52Z",lime);
      break;
    case "field":
      // Interlocking corners, cut from one shell.
      base=d("M-12-36L21-46L46-30L46-5L34 16L26-22Z")
        +d("M21-46L46-30L36-25Z",edge);
      if(k>2)base+=d("M32-29L51-26L49 2L22 40L30 8Z",edge)
        +d("M38-19L47-23L42 4L30 19Z",lime);
      if(k===4)base+=d("M-21-46L14-49L41-34L10-28Z",lime)
        +d("M49-16L55 7L34 33L16 43Z")
        +d("M55 7L34 33L48 7Z",lime);
      return base+group(base,"rotate(180)");
    case "tower":
      base=d("M33-14L44-23V32L31 38Z")+d("M40-19L44-23V32L40 34Z",edge);
      if(k>2)base+=d("M47-4L52-12V28L47 33Z",lime);
      if(k===4)base+=d("M9-42L19-52L38-31Z",lime)+d("M21 45L45 37L33 47Z");
      break;
    case "gate":
      base=d("M38-35L48-25V24L38 35L33 0Z")+d("M38-17L47-26V25L38 17Z",edge);
      if(k>2)base+=d("M43-14L53-7V7L43 14Z",lime);
      if(k===4)base+=d("M8-42L19-50L39-42Z M8 42L19 50L39 42Z",lime);
      break;
    case "route":
      base=d("M20-41L45-34L48 24L28 34Z")+d("M45-34L48 24L39 26Z",edge);
      if(k>2)base+=d("M49-24L55-17V13L49 21Z",lime);
      if(k===4)base+=d("M1-36L20-53L43-40L24-44Z M8 35L24 46L42 34L22 53Z",lime);
      break;
    case "clean":
      base=d("M17 42L39 7L42 24Z")+d("M39-31L49-42L39 8Z",edge);
      if(k>2)base+=d("M36 29L54-18L52 7Z",lime);
      if(k===4)base+=d("M5-42L29-51L45-41L21-40Z",lime)+d("M13 46L36 33L31 43Z",metal);
      break;
    case "dash": {
      base=d("M36-27L54-33L40 11L23 34L29 3Z")
        +d("M54-33L40 11L29 21Z",edge);
      if(k>2)base+=d("M46-20L55-15L37 21L42 0Z",lime)+d("M0-34L23-48L47-41L34-33Z");
      if(k===4)base+=d("M24-48L47-54L37-41L12-34Z",lime)+d("M16 43L46 16L30 40Z",metal);
      return base+group(base,"rotate(180)");
    }
    case "finish":
      base=d("M6-41L20-48L49-18L34-23Z")+d("M27 27L45 14L21 42Z",edge);
      if(k>2) base+=d("M45-18L55-16L45 7L42-5Z",lime)+d("M17 48L42 26L34 41Z");
      if(k===4) base+=d("M30-44L37-51L58-20L44-28Z",lime)+d("M48 13L57-7L50 26L35 35Z",metal);
      break;
    case "cup":
      base=d("M37-26L54-24L49 4L31 16Z")+d("M43-18L49-17L42 2L35 5Z",dark);
      if(k>2)base+=d("M43 18L56 2L48 24L15 43Z",lime);
      if(k===4)base+=d("M3-40L24-54L22-36L45-43L38-25Z",lime);
      break;
    case "signal":
      base=d("M18-34L43-32L50-14Z")+d("M42-31L50-14L35-23Z",edge);
      if(k>2)base+=d("M44-5L54-14L51 14L44 21Z",lime);
      if(k===4)base+=d("M37 24L54 19L23 43Z M10-41L37-47L34-31Z",lime);
      break;
    default:
      base=d("M34-31L52-16L44-2Z")+d("M43 8L52 18L29 32Z",edge);
  }
  return pair(base);
}

function badge(body,icon,k,a) {
  const size=[.82,.9,.98,1,1][k], rim=silhouettes[body];
  const points=r=>rim.map(row=>row.map(coord=>coord*size*r));
  const top=points(1), middle=points(.875), inner=points(.82);
  const c=k<3?metal:lime;
  let art=rails(body,k)+poly(top,edge)+facets(top,middle,[a[4],a[1],a[0],a[3],a[1],a[4],a[2]],k>0);
  art+=poly(middle,k===4?lime:metal);
  if(k) art+=poly(inner,enamel);
  if(k===4)art+=facets(inner,points(.74),["#faffd1","#86ad00","#d9ff43","#536d02","#abdc00","#fbffb0"],true);
  const symbol=emblem(icon,k?c:dark);
  if(k)art+=move(scale(emblem(icon,"#08090c"),.97),0,1.3);
  art+=scale(symbol,k?.97:.91);
  if(k>=2){
    if(body==="code"||body==="finish")art+=path("M-13 30L0 36L13 30L0 43Z",k>2?lime:edge);
    if(body==="race")art+=pair(path("M10 38L35 22L31 34L22 42Z",edge));
    if(k===3)art+=emerald(0,-38,.62);
    if(k===4){
      art+=emerald(0,body==="field"?38:44,.91);
      art+=emerald(0,body==="field"?-41:-45,1.02);
    }
  }
  return art;
}

function graphite(body,icon,id) {
  const shape=silhouettes[body], inset=shape.map(row=>row.map(coord=>coord*.86));
  const stone=alloys[5];
  let art=poly(shape,edge)+facets(shape,inset,[stone[4],stone[2],stone[0],stone[3],stone[1],stone[2]])
    +poly(inset,enamel)+scale(emblem(icon,"#e1e9ee"),.94);
  const stripes={
    "cup-bronze":3,"cup-silver":2,"cup-gold":1,"liaison":1,"our-contact":2,"azimuth":1,"own-order":2
  }[id]??1;
  art+=ring(stripes,i=>move(path("M-5-2H5L3 2H-7Z",lime),(i-(stripes-1)/2)*11,29));
  return art;
}

// Original cohort keepsake. The founders keep their existing pin.
function oldGuard() {
  // A lapel pin inspired by the hood badge and headlights of a night rally car.
  const shield = [[-46,-34],[0,-50],[46,-34],[46,10],[34,30],[0,52],[-34,30],[-46,10]];
  const inner = shield.map(([x,y])=>[x*.9,y*.9]);
  const rim = ["#9da6ae","#e7edf3","#636e79","#49525c","#889099","#c5cdd1","#7e8795","#545c68"];
  const crest = facets(shield,inner,rim) + poly(inner,enamel)
    + path("M-33-29L0-40L33-29L0-35Z","url(#sun)")
    + move(scale(logo(metal),1.31),0,-11);
  const lights = path("M4 10L37 5L33 17L9 16Z","#070b0e")
    +path("M12 11L35 7L31 13L16 14Z","url(#sun)")
    +path("M16 11L34 8L32 10Z",pearl);
  return crest + pair(lights)
    + path("M-10 10H10L6 18H-6Z","#0b0c0d")
    + path("M-22 23L0 29L22 23L0 38Z",edge)
    + path("M-19 24L0 29L19 24L0 32Z","#d2ab67");
}

export function medalSvg({id,group:family,tier}) {
  const k=grades.indexOf(tier), a=alloys[k];
  const definitions=gradient("metal",k===0?[a[1],a[3],a[2],a[1]]:[a[0],a[3],a[4],a[2],a[1],a[3],a[4],a[2]])
    +gradient("edge",[a[4],a[2],a[0],a[2],a[3]],.23)
    +gradient("enamel",["#43464b","#202327","#0d0e10","#191c20"],.25)
    +gradient("sun",["#fff6bb","#ffdb76","#ffa55a"],0)
    +gradient("lime",["#faffb6","#e1ff44","#aff000","#82ae00","#e3ff31"]);
  const [body,icon] = (k===5 ? specials[id] : undefined) ?? series[family] ?? [];
  const drawing=id==="old-guard"?oldGuard():k===5?graphite(body,icon,id):badge(body,icon,k,a);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="-61 -61 122 122"><defs>${definitions}</defs>${drawing}</svg>`;
}

if (process.argv.includes("--crew")) {
  await mkdir("public/images/rewards/crews", { recursive: true });
  for (const { key, goals } of crewSeries) {
    for (const [index, threshold] of goals.entries()) {
      const medal = crewAwards({ [key]: threshold }).find(m => m.key === key);
      const svg = medalSvg({ id: medal.id, group: "crew-" + key, tier: grades[index] });
      for (const [file, size] of [[medal.image, 128], [medal.largeImage, 512]]) {
        await sharp(Buffer.from(svg)).resize(size).webp({ quality: 87, effort: 5 }).toFile("public" + file);
      }
    }
  }
} else for (const medal of playerMedals) {
  for (const [file,size] of [[medal.image,256],[medal.largeImage,512]]) {
    const source=Buffer.from(medalSvg(medal));
    await sharp(source).resize(size).webp({quality: size===256?87:80, effort:5}).toFile("public"+file);
  }
}
