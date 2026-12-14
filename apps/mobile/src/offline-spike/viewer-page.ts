// The self-contained page loaded into the WebView (and, unchanged, into the desktop verification harness). It contains NO URL that is fetched
// from the network: every tile is requested through the `walkie://` protocol, answered by React Native from device storage via the bridge.
// `maplibreJs` / `maplibreCss` are inlined by the caller (scripts/f8-spike/build-viewer-assets.mjs generates them), so the page also loads in airplane mode.
export type ViewerInit = {
  route: [number, number][]; cumulative: number[]; bounds: [number, number, number, number]; manifest: {zooms: number[]; source: {attribution: string}};   // structural: any pack format (spike or F8) that can name its zooms and attribution
  exaggeration: number; maxZoom: number; /** DEM tile edge in px: 256 for the spike's AWS tiles, 512 for Mapterhorn. */ tileSize?: number; labels: {attribution: string; limits: string};
};
const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

export function viewerHtml(assets: {maplibreJs: string; maplibreCss: string}, init: ViewerInit): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; connect-src blob: data:; worker-src blob:; child-src blob:">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<style>${assets.maplibreCss}
html,body,#map{margin:0;height:100%;background:#0f2a1c;overflow:hidden;touch-action:none}
#attr{position:fixed;left:6px;bottom:6px;right:6px;font:10px/1.3 -apple-system,sans-serif;color:#fff;background:rgba(15,42,28,.72);padding:3px 6px;border-radius:6px;pointer-events:none}
.maplibregl-ctrl-bottom-left,.maplibregl-ctrl-bottom-right{display:none}
</style></head><body><div id="map"></div><div id="attr"></div>
<script>${assets.maplibreJs}</script>
<script>
(function(){
  var INIT=${safeJson(init)};
  var post=function(m){try{window.ReactNativeWebView.postMessage(JSON.stringify(m));}catch(e){}};
  var pending={},nextId=1,missed={};
  // Tile bridge: walkie://terrain/z/x/y -> React Native reads the file from device storage and answers with base64.
  maplibregl.addProtocol('walkie',function(params){
    return new Promise(function(resolve,reject){
      var m=/^walkie:\\/\\/terrain\\/(\\d+)\\/(\\d+)\\/(\\d+)$/.exec(params.url);
      if(!m){reject(new Error('bad tile url'));return;}
      var id=nextId++;pending[id]={z:+m[1],x:+m[2],y:+m[3],resolve:resolve,reject:reject};
      post({type:'tile-request',id:id,z:+m[1],x:+m[2],y:+m[3]});
    });
  });
  function b64ToBuf(b){var s=atob(b),n=s.length,a=new Uint8Array(n);for(var i=0;i<n;i++)a[i]=s.charCodeAt(i);return a.buffer;}
  var ROUTE={type:'Feature',properties:{},geometry:{type:'LineString',coordinates:INIT.route}};
  var EMPTY={type:'FeatureCollection',features:[]};
  // Camera from behind the start looking along the route (uphill slopes then face the camera instead of hiding the line behind a ridge).
  var ROUTE_BEARING=(function(){var a=INIT.route[0],b=INIT.route[INIT.route.length-1],dx=(b[0]-a[0])*Math.cos(a[1]*Math.PI/180),dy=b[1]-a[1];return (Math.atan2(dx,dy)*180/Math.PI+360)%360;})();
  var map;
  try{
    map=new maplibregl.Map({container:'map',hash:false,attributionControl:false,maxPitch:80,pitch:50,bearing:ROUTE_BEARING,
      bounds:INIT.bounds,fitBoundsOptions:{padding:{top:70,bottom:230,left:40,right:40},pitch:50,bearing:ROUTE_BEARING},fadeDuration:0,
      style:{version:8,sources:{
        dem:{type:'raster-dem',tiles:['walkie://terrain/{z}/{x}/{y}'],tileSize:INIT.tileSize||256,encoding:'terrarium',minzoom:Math.min.apply(null,INIT.manifest.zooms),maxzoom:Math.max.apply(null,INIT.manifest.zooms)},
        // MapLibre recommends separate sources for terrain and hillshade (same files; the second one costs extra bridge reads).
        shade:{type:'raster-dem',tiles:['walkie://terrain/{z}/{x}/{y}'],tileSize:INIT.tileSize||256,encoding:'terrarium',minzoom:Math.min.apply(null,INIT.manifest.zooms),maxzoom:Math.max.apply(null,INIT.manifest.zooms)},
        route:{type:'geojson',data:ROUTE},walked:{type:'geojson',data:EMPTY},pos:{type:'geojson',data:EMPTY},'pos-o':{type:'geojson',data:EMPTY},'pos-i':{type:'geojson',data:EMPTY},acc:{type:'geojson',data:EMPTY}},
      layers:[
        {id:'bg',type:'background',paint:{'background-color':'#dfe8d6'}},
        {id:'hill',type:'hillshade',source:'shade',paint:{'hillshade-exaggeration':0.6,'hillshade-shadow-color':'#33422f','hillshade-highlight-color':'#ffffff','hillshade-accent-color':'#5a6b50'}},
        {id:'route-casing',type:'line',source:'route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':9}},
        {id:'route',type:'line',source:'route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#e0561b','line-width':5}},
        {id:'walked',type:'line',source:'walked',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#193d29','line-width':6}},
        // The position is drawn with DRAPED layers (fill + line), like the route: circle layers are placed by their own elevation sample and drifted
        // visibly from the draped route on steep terrain in the desktop test (see the report).
        {id:'acc',type:'fill',source:'acc',paint:{'fill-color':'#1f7a3d','fill-opacity':0.16,'fill-outline-color':'#1f7a3d'}},
        {id:'pos-ring',type:'fill',source:'pos-o',paint:{'fill-color':'#e0561b'}},
        {id:'pos',type:'fill',source:'pos-i',paint:{'fill-color':'#ffffff'}}]}
    });
  }catch(e){post({type:'engine-error',message:String(e&&e.message||e)});return;}
  document.getElementById('attr').textContent=INIT.labels.attribution+' · '+INIT.labels.limits;
  var mode='3d';
  function apply3d(on){
    mode=on?'3d':'2d';
    if(on){map.setTerrain({source:'dem',exaggeration:INIT.exaggeration});map.easeTo({pitch:50,duration:reduce()?0:600});}
    else{map.setTerrain(null);map.easeTo({pitch:0,bearing:0,duration:reduce()?0:600});}
  }
  var reduce=function(){return window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;};
  map.on('load',function(){map.setZoom(map.getZoom()-0.5);apply3d(true);post({type:'ready'});});
  map.on('error',function(e){
    var u=e&&e.error&&e.error.message||'';
    var t=e&&e.tile;
    if(t&&t.tileID){var c=t.tileID.canonical;var k=c.z+'/'+c.x+'/'+c.y;if(!missed[k]){missed[k]=1;post({type:'tile-miss',z:c.z,x:c.x,y:c.y});}}
    else post({type:'engine-error',message:String(u).slice(0,200)});
  });
  var canvas=map.getCanvas();
  canvas.addEventListener('webglcontextlost',function(ev){ev.preventDefault();post({type:'context-lost'});});
  // Frame statistics every 2 s: average fps and the worst frame time (jank). Measured in the page, so they include the page's own work only.
  var frames=0,last=performance.now(),worst=0,prev=last;
  (function tick(now){frames++;worst=Math.max(worst,now-prev);prev=now;
    if(now-last>=2000){post({type:'fps',fps:Math.round(frames*1000/(now-last)*10)/10,worstFrameMs:Math.round(worst),frames:frames,mode:mode,pitch:Math.round(map.getPitch())});frames=0;worst=0;last=now;}
    requestAnimationFrame(tick);})(performance.now());
  var cum=INIT.cumulative;
  function walkedTo(along){
    if(along==null||along<=0)return EMPTY;
    var i=0;while(i<cum.length-1&&cum[i]<along)i++;
    return {type:'Feature',properties:{},geometry:{type:'LineString',coordinates:INIT.route.slice(0,Math.max(1,i)).concat([lerpAlong(along)])}};
  }
  function lerpAlong(a){var i=1;while(i<cum.length-1&&cum[i]<a)i++;var s=cum[i]-cum[i-1],t=s>0?(a-cum[i-1])/s:0;var p=INIT.route[i-1],q=INIT.route[i];return [p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];}
  var follow=true,lastPos=null,lastAcc=5;map.on('dragstart',function(){follow=false;});
  // The page only DISPLAYS what React Native sends (F7 snapshot); it never computes or feeds back any navigation figure.
  var loaded=false,queue=[];
  map.on('load',function(){loaded=true;queue.splice(0).forEach(function(q){window.__walkie.receive(q);});});
  window.__walkie={receive:function(m){
    if(!loaded&&m.type!=='tile'){queue.push(m);return;}
    if(m.type==='tile'){var p=pending[m.id];if(!p)return;delete pending[m.id];
      if(m.ok){p.resolve({data:b64ToBuf(m.base64)});}else{post({type:'tile-miss',z:p.z,x:p.x,y:p.y});p.reject(new Error('tile missing'));}}
    else if(m.type==='position'){
      lastPos=[m.lng,m.lat];window.__walkiePos=lastPos;
      drawPos();
      lastAcc=Math.max(5,m.accuracyM);map.getSource('acc').setData(disc(m.lng,m.lat,lastAcc));
      map.getSource('walked').setData(walkedTo(m.alongMeters));
      if(follow){map.easeTo({center:[m.lng,m.lat],duration:reduce()?0:400});}
    }else if(m.type==='mode'){apply3d(m.mode==='3d');}
    else if(m.type==='recenter'){follow=true;if(lastPos)map.easeTo({center:lastPos,duration:reduce()?0:400});}
    else if(m.type==='camera'){
      var d=reduce()?0:250;
      if(m.action==='rotate-left')map.easeTo({bearing:map.getBearing()-30,duration:d});
      if(m.action==='rotate-right')map.easeTo({bearing:map.getBearing()+30,duration:d});
      if(m.action==='zoom-in')map.easeTo({zoom:map.getZoom()+1,duration:d});
      if(m.action==='zoom-out')map.easeTo({zoom:map.getZoom()-1,duration:d});
      if(m.action==='pitch-up'&&mode==='3d')map.easeTo({pitch:Math.min(80,map.getPitch()+10),duration:d});
      if(m.action==='pitch-down'&&mode==='3d')map.easeTo({pitch:Math.max(0,map.getPitch()-10),duration:d});
    }
  }};
  // The dot is a draped polygon whose radius is a constant number of SCREEN pixels (recomputed on zoom), so it stays visible and stays on the route.
  function mpp(lat){return 78271.517*Math.cos(lat*Math.PI/180)/Math.pow(2,map.getZoom());}
  function drawPos(){if(!lastPos)return;var u=mpp(lastPos[1]);map.getSource('pos-o').setData(disc(lastPos[0],lastPos[1],13*u));map.getSource('pos-i').setData(disc(lastPos[0],lastPos[1],7*u));}
  map.on('zoom',drawPos);
  // Accuracy disc as a metric polygon (64 vertices), so it is draped and stays correct while zooming.
  function disc(lng,lat,r){var c=[],k=64,dLat=r/111194.9,dLng=r/(111194.9*Math.cos(lat*Math.PI/180));for(var i=0;i<=k;i++){var a=2*Math.PI*i/k;c.push([lng+dLng*Math.cos(a),lat+dLat*Math.sin(a)]);}return {type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[c]}};}
  window.__walkieMap=map;
})();
</script></body></html>`;
}
