// Reproduce the two packaged comparisons with the actual browser engine and coast.
// Run from the repository root after building the event. No network or fitting.
// Note: Where Node.js is not installed, run research/events/score_showcase.py (headless Chrome CDP).
import {readFileSync, writeFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {readEvent, hourOf} from "../../web/src/event-data.js";
import {readCoast, cells, corner, landIn} from "../../web/src/coast.js";
import {ENGINES, evenOdd} from "../../web/src/event-models.js";
import {angleBetween, EARTH_RADIUS_M} from "../../web/src/geo.js";

const dir = "web/data/events/dwh-2010/", path = dir + "event.json";
const head = JSON.parse(readFileSync(path)), bytes = Uint8Array.from(readFileSync(dir+"event.bin.gz"));
const event = await readEvent(head, bytes.buffer);
const coast = JSON.parse(readFileSync("web/data/shore/coast.json"));
const packed = readFileSync("web/data/shore/coast.bin.gz");
if (createHash("sha256").update(packed).digest("hex") !== coast.sha256) throw Error("Coast checksum");
const land = landIn(cells(readCoast(coast, gunzipSync(packed)), ...corner(event.at.lat, event.at.lon)));
const grid = [], radians = Math.PI/180, step = .05, cols = 200, rows = 120;
for (let row=0; row<rows; row++) for (let col=0; col<cols; col++) {
  const lat = 25+(row+.5)*step, lon = -93+(col+.5)*step;
  grid.push({lat, lon, area: (step*radians*EARTH_RADIUS_M/1000)**2*Math.cos(lat*radians)});
}
const outline = item => grid.map(p => evenOdd(item.rings,p.lat,p.lon));
function geometry(mask) {
  let area=0, y=0, x=0;
  grid.forEach((p,i) => { if (mask[i]) { area+=p.area; y+=p.lat*p.area; x+=p.lon*p.area; } });
  if (!area) throw Error("Empty footprint");
  return {area, centre:[y/area,x/area]};
}
function footprint(points, maxArea) {
  const counts = new Uint32Array(grid.length);
  for (const [lat,lon] of points) {
    const row=Math.floor((lat-25)/step), col=Math.floor((lon+93)/step);
    if (row>=0 && row<rows && col>=0 && col<cols) counts[row*cols+col]++;
  }
  const order=grid.map((_,i)=>i).filter(i=>counts[i]).sort((i,j)=>counts[j]/grid[j].area-counts[i]/grid[i].area);
  const mask=grid.map(()=>false);
  let area=0;
  for (const i of order) { if (area+grid[i].area>maxArea) break; mask[i]=true; area+=grid[i].area; }
  return mask;
}
const rounded = (x,digits=2)=>Number(x.toFixed(digits));
function describe(mask, target, initial, hour) {
  const predicted=geometry(mask), seen=geometry(target);
  const intersection=grid.reduce((a,p,i)=>a+(mask[i] && target[i] ? p.area : 0),0);
  const [lat,lon]=predicted.centre, dy=lat-initial[0], dx=(lon-initial[1])*Math.cos(initial[0]*radians);
  return {hour:rounded(hour), iou:rounded(intersection/(seen.area+predicted.area-intersection),4),
    centroid_km:rounded(angleBetween(predicted.centre,seen.centre)*EARTH_RADIUS_M/1000),
    area_km2:Math.round(predicted.area), bearing_deg:dx || dy ? rounded((360+Math.atan2(dx,dy)/radians)%360,1) : null};
}
for (const c of head.scenes.find(s=>s.type==="reconstruct").cases) {
  const item=([layer,i])=>event.layers[layer].items[i], start=item(c.begin), after=item(c.after), fc=item(c.forecast);
  const t0=hourOf(c.start), obsHour=after.h-t0, target=outline(after), stay=outline(start), initial=geometry(stay);
  const scores = {stay:describe(stay,target,initial.centre,0),theirs:describe(outline(fc),target,initial.centre,fc.h-t0)};
  for (const model of c.models) {
    const points=[];
    let hour;
    if (model.engine) {
      const {r}=ENGINES[model.engine]({begin:start.rings,from:event.source,t0,hours:c.hours,
        current:event.layers[c.current].film,wind:event.layers[c.wind].film,land,n:3000});
      hour=Math.round(obsHour);
      for (let i=0;i<r.n;i++) {
        const released = i<3000 || hour >= c.hours*(i-3000+.5)/(r.n-3000);
        if (released && r.when[i]>hour) points.push([r.lat[hour*r.n+i],r.lon[hour*r.n+i]]);
      }
    } else {
      const layer=event.layers[model.layer], k=Math.round(obsHour/layer.step_h);
      hour=k*layer.step_h;
      for (let i=0;i<layer.n;i++) { const point=layer.at(k,i); if (point) points.push(point); }
    }
    scores[model.id]=describe(footprint(points,initial.area),target,initial.centre,hour);
  }
  c.comparison={observation_hour:rounded(obsHour), observed:describe(target,target,initial.centre,obsHour),scores};
  console.log(c.name, JSON.stringify(c.comparison));
}
writeFileSync(path,JSON.stringify(head)+"\n");
