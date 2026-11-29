import { createElement, useCallback, useEffect, useMemo, useRef } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";

export interface RouteMapGeometry {
  destination_latitude: number | null;
  destination_longitude: number | null;
  encoded_polyline?: string | null;
  pickup_latitude: number | null;
  pickup_longitude: number | null;
}

interface RouteMapProps {
  currentLocation?: { latitude: number; longitude: number } | null;
  destinationLabel?: string;
  geometry?: RouteMapGeometry | null;
  onLoad: () => void;
  originLabel?: string;
  originName?: string;
  title: string;
  tone?: "calm" | "default";
  url?: string;
}

const OPEN_FREE_MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

export function RouteMap({
  currentLocation,
  destinationLabel,
  geometry,
  onLoad,
  originLabel,
  originName,
  title,
  tone = "default",
  url,
}: RouteMapProps) {
  const nativeMapRef = useRef<{ injectJavaScript: (script: string) => void } | null>(
    null,
  );
  const webFrameRef = useRef<HTMLIFrameElement>(null);
  const document = useMemo(
    () => {
      const fallback = __DEV__
        ? routeAddresses(url)
        : { destination: "", origin: "" };
      return mapLibreDocument({
        currentLocation: null,
        destinationAddress: fallback.destination,
        destinationLabel: destinationLabel ?? "Destination",
        geometry: geometry ?? null,
        originAddress: fallback.origin,
        originLabel: originLabel ?? "Route start",
        originName: originName ?? "",
        title,
        tone,
      });
    },
    [
      destinationLabel,
      geometry,
      originLabel,
      originName,
      title,
      tone,
      url,
    ],
  );
  const nativeSource = useMemo(
    () => ({ baseUrl: "https://openfreemap.org/", html: document }),
    [document],
  );
  const sendLiveLocation = useCallback(() => {
    const live = currentLocation
      ? [currentLocation.longitude, currentLocation.latitude]
      : null;
    const payload = JSON.stringify(live);
    nativeMapRef.current?.injectJavaScript(
      `window.__ONYA_UPDATE_LIVE__?.(${payload}); true;`,
    );
    webFrameRef.current?.contentWindow?.postMessage(
      { live, type: "onya:update-live" },
      "*",
    );
  }, [currentLocation]);

  useEffect(() => {
    sendLiveLocation();
  }, [sendLiveLocation]);

  const handleLoad = useCallback(() => {
    sendLiveLocation();
    onLoad();
  }, [onLoad, sendLiveLocation]);

  if (Platform.OS === "web") {
    return createElement("iframe", {
      "aria-label": title,
      onLoad: handleLoad,
      ref: webFrameRef,
      srcDoc: document,
      style: {
        border: 0,
        height: "100%",
        inset: 0,
        position: "absolute",
        width: "100%",
      },
      title,
    });
  }

  return (
    <View style={styles.nativeFrame}>
      <WebView
        allowsBackForwardNavigationGestures={false}
        javaScriptEnabled
        onLoadEnd={handleLoad}
        originWhitelist={["https://*", "http://*"]}
        ref={(node) => {
          nativeMapRef.current = node;
        }}
        setSupportMultipleWindows={false}
        source={nativeSource}
        startInLoadingState={false}
        style={styles.webView}
      />
    </View>
  );
}

function mapLibreDocument({
  currentLocation,
  destinationAddress,
  destinationLabel,
  geometry,
  originAddress,
  originLabel,
  originName,
  title,
  tone,
}: {
  currentLocation?: { latitude: number; longitude: number } | null;
  destinationAddress: string;
  destinationLabel: string;
  geometry: RouteMapGeometry | null;
  originAddress: string;
  originLabel: string;
  originName: string;
  title: string;
  tone: "calm" | "default";
}) {
  const decoded = geometry?.encoded_polyline
    ? decodePolyline(geometry.encoded_polyline)
    : [];
  const pickup = coordinate(
    geometry?.pickup_latitude ?? null,
    geometry?.pickup_longitude ?? null,
  );
  const destination = coordinate(
    geometry?.destination_latitude ?? null,
    geometry?.destination_longitude ?? null,
  );
  const route = decoded.length > 1 ? decoded : [pickup, destination].filter(isCoordinate);
  const live = currentLocation
    ? ([currentLocation.longitude, currentLocation.latitude] as [number, number])
    : null;
  const fallbackCenter = pickup ?? destination ?? live ?? [153.4, -28.1];
  const safeTitle = escapeHtmlAttribute(title);
  const routeJson = escapeJson(route);
  const liveJson = escapeJson(live);
  const centerJson = escapeJson(fallbackCenter);
  const originAddressJson = escapeJson(originAddress);
  const originLabelJson = escapeJson(originLabel);
  const originNameJson = escapeJson(originName);
  const destinationAddressJson = escapeJson(destinationAddress);
  const destinationLabelJson = escapeJson(destinationLabel);
  const mapSaturation = tone === "calm" ? "saturate(.84)" : "none";

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
    <link href="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css" rel="stylesheet" />
    <script src="https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js"></script>
    <style>
      html, body, #map { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #edf0ee; }
      #map { filter: ${mapSaturation}; }
      .onya-attribution { background: rgba(255,255,255,.78); border-radius: 0 8px 0 0; bottom: 0; color: #59605d; font: 7px/1.15 -apple-system, BlinkMacSystemFont, sans-serif; left: 0; padding: 3px 5px; position: absolute; z-index: 2; }
      .onya-attribution a { color: inherit; text-decoration: none; }
      .onya-marker { align-items: center; background: #184fe8; border: 3px solid #fff; border-radius: 50%; box-shadow: 0 3px 12px rgba(12,18,27,.24); color: #fff; display: flex; font: 800 10px/1 -apple-system, BlinkMacSystemFont, sans-serif; height: 24px; justify-content: center; width: 24px; }
      .onya-marker--destination { background: #11151a; }
      .onya-live-marker { background: #fff; border: 3px solid #184fe8; border-radius: 50%; box-shadow: 0 0 0 5px rgba(24,79,232,.16); height: 10px; width: 10px; }
      .maplibregl-popup { max-width: 180px !important; }
      .maplibregl-popup-content { border-radius: 10px; box-shadow: 0 4px 18px rgba(12,18,27,.16); color: #11151a; font: 700 11px/1.25 -apple-system, BlinkMacSystemFont, sans-serif; padding: 8px 10px; }
    </style>
  </head>
  <body aria-label="${safeTitle}">
    <div id="map"></div>
    <div class="onya-attribution"><a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a> · Data <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></div>
    <script>
      let route = ${routeJson};
      let live = ${liveJson};
      let liveMarker = null;
      const center = ${centerJson};
      const originAddress = ${originAddressJson};
      const originLabel = ${originLabelJson};
      const originName = ${originNameJson};
      const destinationAddress = ${destinationAddressJson};
      const destinationLabel = ${destinationLabelJson};
      const map = new maplibregl.Map({
        attributionControl: false,
        center,
        container: 'map',
        dragRotate: false,
        pitchWithRotate: false,
        style: '${OPEN_FREE_MAP_STYLE}',
        zoom: route.length > 1 ? 11 : 12.5,
      });

      function updateLiveLocation(nextLive) {
        live = Array.isArray(nextLive) && nextLive.length === 2 ? nextLive : null;
        if (!map.loaded()) return;
        if (!live) {
          if (liveMarker) liveMarker.remove();
          liveMarker = null;
          return;
        }
        const start = route.length ? route[0] : null;
        if (start && live[0] === start[0] && live[1] === start[1]) {
          if (liveMarker) liveMarker.remove();
          liveMarker = null;
          return;
        }
        if (liveMarker) {
          liveMarker.setLngLat(live);
          return;
        }
        const markerElement = document.createElement('div');
        markerElement.className = 'onya-live-marker';
        markerElement.setAttribute('aria-label', 'Current location');
        liveMarker = new maplibregl.Marker({ element: markerElement })
          .setLngLat(live)
          .addTo(map);
      }

      window.__ONYA_UPDATE_LIVE__ = updateLiveLocation;
      window.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'onya:update-live') {
          updateLiveLocation(event.data.live);
        }
      });

      async function geocode(query) {
        if (!query) return null;
        const response = await fetch('https://photon.komoot.io/api/?limit=1&q=' + encodeURIComponent(query));
        const payload = await response.json();
        return payload.features && payload.features[0] ? payload.features[0].geometry.coordinates : null;
      }

      async function reverseLocality(point) {
        try {
          const response = await fetch('https://photon.komoot.io/reverse?lon=' + point[0] + '&lat=' + point[1]);
          const payload = await response.json();
          const properties = payload.features && payload.features[0]
            ? payload.features[0].properties || {}
            : {};
          return properties.district || properties.locality || properties.suburb ||
            (properties.city && properties.city.toLowerCase() !== 'gold coast' ? properties.city : '') ||
            properties.name || '';
        } catch (_) {
          return '';
        }
      }

      async function resolveDevelopmentRoute() {
        if (route.length > 1 || !originAddress || !destinationAddress) return;
        try {
          const points = await Promise.all([geocode(originAddress), geocode(destinationAddress)]);
          if (!points[0] || !points[1]) return;
          const response = await fetch('https://router.project-osrm.org/route/v1/driving/' + points[0].join(',') + ';' + points[1].join(',') + '?overview=full&geometries=geojson');
          const payload = await response.json();
          route = payload.routes && payload.routes[0] ? payload.routes[0].geometry.coordinates : points;
        } catch (_) {
          route = [];
        }
      }

      map.on('load', async () => {
        const style = map.getStyle();
        (style.layers || []).forEach((layer) => {
          const id = layer.id.toLowerCase();
          const keepPlaceLabel = layer.type === 'symbol' && /place.*(city|town|village|suburb)/.test(id);
          const removeFeature = /(poi|shop|store|restaurant|cafe|airport|aeroway|transit|rail|bus|ferry|housenumber|road[-_ ]?label|road[-_ ]?shield)/.test(id);
          if ((layer.type === 'symbol' && !keepPlaceLabel) || removeFeature) {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
          }
        });

        await resolveDevelopmentRoute();
        if (route.length > 1) {
          map.addSource('onya-route', {
            type: 'geojson',
            data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route } },
          });
          map.addLayer({ id: 'onya-route-casing', type: 'line', source: 'onya-route', paint: { 'line-color': '#ffffff', 'line-opacity': .92, 'line-width': 9 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
          map.addLayer({ id: 'onya-route-line', type: 'line', source: 'onya-route', paint: { 'line-color': '#184fe8', 'line-width': 5 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
          const bounds = route.reduce((box, point) => box.extend(point), new maplibregl.LngLatBounds(route[0], route[0]));
          if (live) bounds.extend(live);
          map.fitBounds(bounds, { padding: { top: 38, right: 38, bottom: 38, left: 38 }, duration: 0, maxZoom: 14 });
        }

        const start = route.length ? route[0] : (live || center);
        const end = route.length ? route[route.length - 1] : center;
        const resolvedOriginLocality = await reverseLocality(start);
        const startTitle = originName
          ? originName + ' - ' + (resolvedOriginLocality || originLabel)
          : originLabel;
        const startMarker = document.createElement('div');
        startMarker.className = 'onya-marker';
        startMarker.textContent = 'A';
        startMarker.setAttribute('aria-label', startTitle);
        const startPopup = new maplibregl.Popup({
          anchor: 'right',
          closeButton: false,
          closeOnClick: false,
          offset: 16,
        }).setText(startTitle);
        new maplibregl.Marker({ element: startMarker })
          .setLngLat(start)
          .setPopup(startPopup)
          .addTo(map)
          .togglePopup();
        const destinationMarker = document.createElement('div');
        destinationMarker.className = 'onya-marker onya-marker--destination';
        destinationMarker.textContent = 'B';
        destinationMarker.setAttribute('aria-label', destinationLabel);
        const destinationPopup = new maplibregl.Popup({
          anchor: 'left',
          closeButton: false,
          closeOnClick: false,
          offset: 16,
        }).setText(destinationLabel);
        new maplibregl.Marker({ element: destinationMarker })
          .setLngLat(end)
          .setPopup(destinationPopup)
          .addTo(map)
          .togglePopup();
        updateLiveLocation(live);
      });
    </script>
  </body>
</html>`;
}

function routeAddresses(url?: string) {
  if (!url) return { destination: "", origin: "" };
  try {
    const parsed = new URL(url);
    return {
      destination: parsed.searchParams.get("daddr") ?? "",
      origin: parsed.searchParams.get("saddr") ?? "",
    };
  } catch {
    return { destination: "", origin: "" };
  }
}

function coordinate(
  latitude: number | null,
  longitude: number | null,
): [number, number] | null {
  return latitude == null || longitude == null ? null : [longitude, latitude];
}

function isCoordinate(value: [number, number] | null): value is [number, number] {
  return value != null;
}

function decodePolyline(value: string): [number, number][] {
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  const coordinates: [number, number][] = [];

  while (index < value.length) {
    const decodedLatitude = decodePolylineValue(value, index);
    index = decodedLatitude.index;
    latitude += decodedLatitude.delta;
    const decodedLongitude = decodePolylineValue(value, index);
    index = decodedLongitude.index;
    longitude += decodedLongitude.delta;
    coordinates.push([longitude / 1e5, latitude / 1e5]);
  }

  return coordinates;
}

function decodePolylineValue(value: string, start: number) {
  let index = start;
  let result = 0;
  let shift = 0;
  let byte: number;
  do {
    byte = value.charCodeAt(index++) - 63;
    result |= (byte & 0x1f) << shift;
    shift += 5;
  } while (byte >= 0x20 && index < value.length);
  return { delta: result & 1 ? ~(result >> 1) : result >> 1, index };
}

function escapeHtmlAttribute(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeJson(value: unknown) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

const styles = StyleSheet.create({
  nativeFrame: {
    backgroundColor: "#EDF0EE",
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  webView: { flex: 1 },
});
