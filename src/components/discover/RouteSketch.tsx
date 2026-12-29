import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { PersonalRoute } from '../../services/personalRoutes';

type Point = {x: number; y: number};

// A diagram of the itinerary, not road geometry. Fit the route without distorting its aspect ratio.
function layout(stops: PersonalRoute['stops'], width: number, height: number, pad: number): Point[] {
  const lat = stops.map(stop => stop.point.latitude);
  const lon = stops.map(stop => stop.point.longitude);
  const west = Math.min(...lon), east = Math.max(...lon);
  const north = Math.max(...lat), south = Math.min(...lat);
  const midLat = (north + south) / 2;
  const correction = Math.cos(midLat * Math.PI / 180);
  const scale = Math.min((width - pad * 2) / Math.max(1e-7, (east - west) * correction),
    (height - pad * 2) / Math.max(1e-7, north - south));
  return stops.map(({point}) => ({
    x: width / 2 + (point.longitude - (east + west) / 2) * scale * correction,
    y: height / 2 + (midLat - point.latitude) * scale,
  }));
}

export const RouteSketch = memo(function RouteSketch({stops}: {stops: PersonalRoute['stops']}) {
  if (stops.length < 2) return null;
  const width = 114, height = 74;
  const points = layout(stops, width, height, 11);
  if (!points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) return null;
  const radius = 5;
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
    style={[{width, height}, styles.diagram]}>
    <View style={styles.grid}>
      {[1,2,3,4].map(i => <View key={i} style={[styles.gridLine,{height:1, width:'100%',top:i*15}]}/>)}
      {[1,2,3,4,5,6,7].map(i => <View key={i} style={[styles.gridLine,{width:1, height:'100%',left:i*14}]}/>)}
    </View>
    {points.slice(1).map((b, i) => {
      const a = points[i];
      const dx = b.x - a.x, dy = b.y - a.y;
      const span = Math.hypot(dx, dy);
      return <View key={i} style={[styles.line, {
        left: (a.x + b.x - span) / 2, top: (a.y + b.y) / 2 - 1, width: span,
        transform: [{rotate: Math.atan2(dy, dx) + 'rad'}],
      }]}/>;
    })}
    {points.map((p, i) => <View key={i} style={[styles.dot, {
      left: p.x - radius, top: p.y - radius, width: radius * 2, height: radius * 2,
      borderColor: i === 0 ? '#16846B' : '#603AC0',
      backgroundColor: i === stops.length - 1 ? '#603AC0' : 'white',
    }]}/>)}
  </View>;
});

const styles = StyleSheet.create({
  diagram: {direction:'ltr', borderRadius:14, backgroundColor:'#F4F1FF', overflow:'hidden'},
  grid: {...StyleSheet.absoluteFill, opacity:.48},
  gridLine: {position:'absolute', backgroundColor:'#DFD9F7'},
  line: {position:'absolute', height:2, borderRadius:1, backgroundColor:'#7B59D1'},
  dot: {position:'absolute', borderWidth:2, borderRadius:8, boxShadow:'0 0 0 1px #FFFFFF'},
});
