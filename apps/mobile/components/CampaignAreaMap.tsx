import { createElement, useEffect, useMemo, useRef } from 'react';
import { Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';

export function CampaignAreaMap({ initialPoints, onChange }: { initialPoints: [number, number][]; onChange: (points: [number, number][]) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const callback = useRef(onChange);
  callback.current = onChange;
  const document = useMemo(() => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link href="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css" rel="stylesheet"><style>html,body,#map{margin:0;height:100%;font-family:system-ui}#tools{position:absolute;z-index:2;top:10px;left:10px;background:white;padding:10px;border-radius:12px}button{padding:10px;margin:2px;border:1px solid #ddd;border-radius:8px;background:white}#error{background:white;padding:20px}</style></head><body><div id="map"></div><div id="tools"><button onclick="undo()">Undo point</button><span>Tap map to outline · drag pins to adjust</span></div><script src="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js"></script><script>
let points=${JSON.stringify(initialPoints)}, markers=[];
function send(){const data=JSON.stringify({type:'coverage-points',points});if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(data);else parent.postMessage(data,'*')}
function undo(){points.pop();draw()}
try {
const map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/positron',center:points[0]||[153.36,-29.44],zoom:13});
map.addControl(new maplibregl.NavigationControl(),'bottom-right');
window.draw=function(){markers.forEach(m=>m.remove());markers=[];points.forEach((p,i)=>{const marker=new maplibregl.Marker({draggable:true}).setLngLat(p).addTo(map);marker.on('dragend',()=>{const p=marker.getLngLat();points[i]=[p.lng,p.lat];draw()});markers.push(marker)});const geometry=points.length>=3?{type:'Polygon',coordinates:[[...points,points[0]]]}:{type:'LineString',coordinates:points};map.getSource('area').setData({type:'Feature',properties:{},geometry});send()};
map.on('load',()=>{map.addSource('area',{type:'geojson',data:{type:'FeatureCollection',features:[]}});map.addLayer({id:'fill',type:'fill',source:'area',paint:{'fill-color':'#2455e6','fill-opacity':0.15},filter:['==',['geometry-type'],'Polygon']});map.addLayer({id:'line',type:'line',source:'area',paint:{'line-color':'#2455e6','line-width':3}});draw();map.on('click',e=>{points.push([e.lngLat.lng,e.lngLat.lat]);draw()})});
}catch(e){document.getElementById('map').innerHTML='<p id="error">Map unavailable. Check your connection and reopen this area.</p>'}
</script></body></html>`, []);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      try { const data = JSON.parse(event.data); if (data.type === 'coverage-points' && Array.isArray(data.points)) callback.current(data.points); } catch { /* Ignore unrelated messages. */ }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);
  return <View style={{ height: 420, overflow: 'hidden', borderRadius: 16 }}>{Platform.OS === 'web' ? createElement('iframe', { ref: frame, title: 'Draw delivery area', srcDoc: document, style: { border: 0, width: '100%', height: '100%' } }) : <WebView source={{ html: document, baseUrl: 'https://openfreemap.org/' }} onMessage={event => { try { const data = JSON.parse(event.nativeEvent.data); if (data.type === 'coverage-points') callback.current(data.points); } catch { /* Ignore invalid messages. */ } }} />}</View>;
}
