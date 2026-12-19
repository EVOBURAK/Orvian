import { useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import * as Picker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { WebView } from 'react-native-webview';
import { useDiscovery } from '../../context/DiscoveryContext';
import { getPlaceCoordinates, places } from '../../data/places';
import { Button, Copy, Panel, Tabs } from './UI';
import { movieHtml } from './movieHtml';

export function Movie() {
  const { trips, visitedPlaceIds, catalogPlaces, userPlaces } = useDiscovery();
  const [idx, pick] = useState(0),
    [photos, set] = useState<string[]>([]),
    [file, save] = useState(''),
    [error, fail] = useState('');
  const trip = trips[idx];
  const data = useMemo(() => {
    const all = new Map([...places, ...catalogPlaces, ...userPlaces].map((p) => [p.id, p]));
    const list = trip?.days.flatMap((d) => d.placeIds) ?? visitedPlaceIds;
    const stops = list.slice(0, 40).flatMap((id) => {
      const p = all.get(id),
        point = p && getPlaceCoordinates(p);
      return p && point ? [{ name: p.name, visited: visitedPlaceIds.includes(id), ...point }] : [];
    });
    return { html: movieHtml(photos, trip?.title ?? 'Keşiflerim', stops) };
  }, [photos, trip, visitedPlaceIds, userPlaces, catalogPlaces]);
  useEffect(
    () => () => {
      if (file)
        try {
          new File(file).delete();
        } catch {}
    },
    [file],
  );
  async function choose() {
    const selected = await Picker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      base64: true,
      quality: 0.55,
      allowsMultipleSelection: true,
      selectionLimit: 6,
    });
    if (selected.canceled) return;
    const images = selected.assets.map((a) => a.base64 ?? '');
    if (images.some((p) => !p) || images.join('').length > 12500000)
      throw Error('Daha az veya daha küçük fotoğraf seç.');
    save('');
    fail('');
    set(images);
  }
  function receive(message: string) {
    const match = /^data:video\/(mp4|webm)[^,]*;base64,([a-zA-Z0-9+/=]+)$/.exec(message);
    if (!match || match[2].length < 1000) {
      fail('Bu cihazdaki web motoru sesli video dışa aktaramadı.');
      return;
    }
    try {
      const clip = new File(Paths.cache, 'Orvian-' + Date.now() + '.' + match[1]);
      clip.write(match[2], { encoding: 'base64' });
      save(clip.uri);
      fail('');
    } catch {
      fail('Film kaydedilemedi. Depolama alanını kontrol et.');
    }
  }
  async function share() {
    if (await isAvailableAsync()) await shareAsync(file, { dialogTitle: 'Anı filmini kaydet veya paylaş' });
    else Alert.alert('Bu cihazda paylaşım desteklenmiyor.');
  }
  return (
    <Panel title="Yolculuğundan bir film">
      <Copy>
        1–6 fotoğraf seç. Durakların, ziyaretlerin ve özgün müzik cihazında bir araya gelir. Film kendiliğinden
        yayımlanmaz.
      </Copy>
      {trips.length > 0 && (
        <Tabs
          value={idx + 1 + ' · ' + trip?.title}
          items={trips.map((t, i) => i + 1 + ' · ' + t.title)}
          onChange={(s) => {
            pick(parseInt(s) - 1);
            save('');
            set([]);
            fail('');
          }}
        />
      )}
      <Button
        icon="images-outline"
        title={photos.length ? 'Fotoğrafları değiştir' : 'Fotoğraf seç'}
        onPress={() => void choose().catch((e) => Alert.alert(e.message))}
      />
      {photos.length > 0 && (
        <WebView
          originWhitelist={['*']}
          source={data}
          scrollEnabled={false}
          allowFileAccess={false}
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          style={{ height: 434, borderRadius: 18 }}
          onMessage={(e) => receive(e.nativeEvent.data)}
        />
      )}
      {!!error && <Copy>{error}</Copy>}
      {!!file && (
        <Button
          title="Filmi kaydet veya paylaş"
          onPress={() => void share().catch(() => Alert.alert('Film dışa aktarılamadı.'))}
          icon="share-outline"
        />
      )}
    </Panel>
  );
}
