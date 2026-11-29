import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { campaignCoverageJSON, type CoverageArea } from '@onya/shared';
import { palette, type } from '../lib/theme';

/** Read-only. Mount only after a user requests a map, not for every saved campaign. */
export function CampaignCoverageMap({ areas }: { areas: CoverageArea[] }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const geometry = campaignCoverageJSON(areas);
  const document = useMemo(() => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link href="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css" rel="stylesheet"><style>html,body,#map{margin:0;height:100%;font-family:system-ui}button{min-width:44px;min-height:44px}.maplibregl-ctrl button{width:44px;height:44px}.area-label{background:white;color:#17181a;border:1px solid #dddedA;border-radius:20px;padding:7px 11px;font-size:12px;font-weight:700;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;box-shadow:0 2px 5px #17181a18}</style></head><body><div id="map" aria-label="Saved campaign area boundaries"></div><script src="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js"></script><script>
const coverage=${geometry};
function report(state){const message=JSON.stringify({type:'campaign-coverage',state});if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(message);else parent.postMessage(message,'*')}
try{
 const points=coverage.features.flatMap(feature=>feature.geometry.coordinates[0]);
 if(!points.length)throw new Error('No boundaries');
 const bounds=points.reduce((value,point)=>value.extend(point),new maplibregl.LngLatBounds(points[0],points[0]));
 const map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/positron',bounds,fitBoundsOptions:{padding:50,maxZoom:16},attributionControl:true});
 map.addControl(new maplibregl.NavigationControl({showCompass:false}),'bottom-right');
 map.scrollZoom.disable();
 map.on('load',()=>{
   map.addSource('coverage',{type:'geojson',data:coverage});
   map.addLayer({id:'coverage-fill',type:'fill',source:'coverage',paint:{'fill-color':'#2455e6','fill-opacity':0.12}});
   map.addLayer({id:'coverage-line',type:'line',source:'coverage',paint:{'line-color':'#2455e6','line-width':3}});
   coverage.features.forEach(feature=>{
     const ring=feature.geometry.coordinates[0];
     const areaBounds=ring.reduce((value,point)=>value.extend(point),new maplibregl.LngLatBounds(ring[0],ring[0]));
     const label=document.createElement('div');label.className='area-label';label.textContent=feature.properties.name;
     new maplibregl.Marker({element:label}).setLngLat(areaBounds.getCenter()).addTo(map);
   });
   map.once('idle',()=>report('ready'));
 });
 map.on('error',()=>report('error'));
 window.addEventListener('beforeunload',()=>map.remove(),{once:true});
}catch(error){report('error')}
</script></body></html>`, [geometry]);

  useEffect(() => {
    setState('loading');
    const timeout = setTimeout(() => setState(current => current === 'loading' ? 'error' : current), 20_000);
    if (Platform.OS !== 'web') return () => clearTimeout(timeout);
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'campaign-coverage' && (data.state === 'ready' || data.state === 'error')) setState(data.state);
      } catch { /* Ignore unrelated messages. */ }
    };
    window.addEventListener('message', receive);
    return () => { clearTimeout(timeout); window.removeEventListener('message', receive); };
  }, [document, attempt]);

  return <View style={styles.container}>
    {Platform.OS === 'web'
      ? createElement('iframe', { ref: frame, key: attempt, title: 'Campaign coverage preview', sandbox: 'allow-scripts', srcDoc: document, style: { border: 0, width: '100%', height: '100%' } })
      : <WebView key={attempt} source={{ html: document, baseUrl: 'https://openfreemap.org/' }} onMessage={event => {
        try { const data = JSON.parse(event.nativeEvent.data); if (data.type === 'campaign-coverage' && (data.state === 'ready' || data.state === 'error')) setState(data.state); } catch { /* Ignore invalid messages. */ }
      }} onError={() => setState('error')} />}
    {state !== 'ready' && <View style={styles.overlay} accessibilityLiveRegion="polite">
      {state === 'loading' ? <><ActivityIndicator color={palette.brand}/><Text style={styles.message}>Finding your neighbourhood…</Text></>
        : <><Text style={styles.title}>The map couldn’t load.</Text><Text style={styles.message}>Your saved boundaries are safe. Check your connection and try again.</Text><Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={({ pressed }) => [styles.retry, pressed && { opacity: 0.7 }]}><Text style={styles.retryText}>Retry map</Text></Pressable></>}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  container: { height: 320, borderRadius: 18, overflow: 'hidden', backgroundColor: palette.canvas, borderColor: palette.outline, borderWidth: 1 },
  overlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: palette.canvas, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 12 },
  title: { fontFamily: type.strong, fontSize: 18, color: palette.ink },
  message: { fontFamily: type.body, fontSize: 14, lineHeight: 22, color: palette.muted, textAlign: 'center', maxWidth: 330 },
  retry: { minHeight: 44, paddingVertical: 12, paddingHorizontal: 20, backgroundColor: palette.ink, borderRadius: 24 },
  retryText: { fontFamily: type.strong, fontSize: 14, color: palette.white },
});
