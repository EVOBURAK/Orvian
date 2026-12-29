import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { getPlaceCoordinates, type Place } from '../../data/places';
import { offlinePlacesForMap } from '../../data/turkeyPlaces';
import { sampleRoute, projectOnRoute } from '../../services/corridor';
import { calculateRoutes, type CalculatedRoute, type RouteMode } from '../../services/routing';
import { distanceMeters } from '../../services/mapGeometry';
import { parkingNear } from '../../services/arrivalAccess';
import { getWeatherReport } from '../../services/weather';
import type { GeoPoint } from '../../services/geocoding';
import { openInTurkey } from './logic';
import { t, tType } from '../../i18n';
import { localRouteText } from '../../i18n/routeUnits';
type Props = {
  route: CalculatedRoute;
  target?: Place;
  mode: RouteMode;
  region: string;
  avoid: boolean;
  tone: string;
  via: () => GeoPoint[];
  onAdd: (p: Place) => void;
  onAlternative: (p: Place) => void;
  onPark: (p: GeoPoint) => void;
  finish?: GeoPoint;
};
export function useDestinationAdvice(
  goal: GeoPoint | undefined,
  target: Place | undefined,
  region: string,
  seconds: number,
) {
  const remaining = useRef(seconds);
  remaining.current = seconds;
  const [result, show] = useState<{ why: string; alternative?: Place }>();
  useEffect(() => {
    show(undefined);
    if (!goal) return;
    const controller = new AbortController(),
      { signal } = controller;
    const point = goal;
    async function check() {
      const report = await getWeatherReport(point, signal).catch(() => undefined);
      if (signal.aborted) return;
      const eta = new Date(Date.now() + remaining.current * 1000);
      const hours = (p?: Place) =>
        point.latitude >= 35.8 && point.latitude <= 42.2 && point.longitude >= 25.6 && point.longitude <= 45
          ? openInTurkey(p?.details?.openingHours, eta)
          : undefined;
      const closed = hours(target) === false;
      const bad = ['rainy', 'stormy', 'snowy'].includes(report?.current?.kind ?? '');
      const why = closed
        ? t('Varış saatinde kapalı görünüyor')
        : bad
          ? t('Hedefte {weather}', { weather: tType(report?.current?.label ?? '') }) + ' · ' + t('kapalı alan önerisi')
          : '';
      if (!why) {
        show({ why: report?.current ? t('Hedefte {weather}', { weather: tType(report.current.label) }) : t('Hava bilgisi alınamadı') });
        return;
      }
      const found = await offlinePlacesForMap(
        { ...point, latitudeDelta: 0.16, longitudeDelta: 0.16 },
        region,
        signal,
        120,
      );
      const options = found
        .flatMap((place) => {
          const p = getPlaceCoordinates(place);
          if (
            !p ||
            place.id === target?.id ||
            place.name === target?.name ||
            distanceMeters(p, point) < 35 ||
            hours(place) === false ||
            (bad &&
              !/müze|galeri|saray|konak|kilise|cami|hanı/.test(
                (place.name + ' ' + place.typeLabel).toLocaleLowerCase('tr'),
              ))
          )
            return [];
          return [{ place, distance: distanceMeters(p, point) }];
        })
        .sort((a, b) => a.distance - b.distance);
      if (!signal.aborted) show({ why, alternative: options[0]?.place });
    }
    const run = () => {
      void check().catch(() => {});
    };
    const delay = setTimeout(run, 800),
      timer = setInterval(run, 300000);
    return () => {
      controller.abort();
      clearTimeout(delay);
      clearInterval(timer);
    };
  }, [goal?.latitude, goal?.longitude, target, region]);
  return result;
}
type Option = { place: Place; extra?: number };
function useAdvice({ route, target, mode, region, avoid, via, finish }: Props, open: boolean) {
  const [idea, setIdea] = useState<Option | null>();
  const weather = useDestinationAdvice(
    open ? (finish ?? route.coordinates[route.coordinates.length - 1]) : undefined,
    target,
    region,
    route.durationSeconds,
  );
  const [parking, setParking] = useState<GeoPoint[]>();
  useEffect(() => {
    setIdea(undefined);
    setParking(undefined);
    if (!open || route.coordinates.length < 2) return;
    const controller = new AbortController(),
      { signal } = controller;
    const coords = route.coordinates,
      end = coords[coords.length - 1],
      goal = finish ?? end;
    const sample = sampleRoute(coords, 70);
    const near = (point: GeoPoint, delta: number) =>
      offlinePlacesForMap({ ...point, latitudeDelta: delta, longitudeDelta: delta }, region, signal, 120);
    if (mode === 'Araç')
      parkingNear(goal, signal)
        .then((points) => {
          if (!signal.aborted)
            setParking(points.sort((a, b) => distanceMeters(goal, a) - distanceMeters(goal, b)).slice(0, 3));
        })
        .catch(() => {
          if (!signal.aborted) setParking([]);
        });
    async function scenic() {
      const stops = via();
      const candidates = new Map<string, Place>();
      for (const f of [0.5, 0.25, 0.75]) {
        const area = sample.points[Math.floor((sample.points.length - 1) * f)];
        const items = await near(area, 0.23);
        if (signal.aborted) return;
        for (const p of items) candidates.set(p.id, p);
      }
      const pick = [...candidates.values()]
        .flatMap((place) => {
          const point = getPlaceCoordinates(place);
          if (
            !point ||
            !['Doğa', 'Manzara', 'Yürüyüş'].includes(place.category) ||
            [coords[0], ...stops, goal].some((p) => distanceMeters(point, p) < 250)
          )
            return [];
          const { along, offset } = projectOnRoute(point, sample);
          if (offset > (mode === 'Araç' ? 5000 : 900) || along <= 0 || along >= sample.total) return [];
          return [{ place, point, along, score: offset - (/şelale/i.test(place.name) ? 500 : 0) }];
        })
        .sort((a, b) => a.score - b.score)[0];
      if (!pick) {
        setIdea(null);
        return;
      }
      setIdea({ place: pick.place });
      const points = [...stops, pick.point]
        .map((point) => ({ point, at: projectOnRoute(point, sample).along }))
        .sort((a, b) => a.at - b.at)
        .map((it) => it.point);
      const [alt] = await calculateRoutes([coords[0], ...points, end], mode, avoid, signal, { alternatives: false });
      if (alt && !signal.aborted)
        setIdea({
          place: pick.place,
          extra: Math.max(0, Math.round((alt.durationSeconds - route.durationSeconds) / 60)),
        });
    }
    void scenic().catch(() => {
      if (!signal.aborted) setIdea((prev) => prev ?? null);
    });
    return () => {
      controller.abort();
    };
    // The active route owns its ordered via points. Map camera changes must not restart requests.
  }, [route, open, target, mode, region, avoid, finish]);
  return { weather, idea, parking };
}
export function RouteExtras(props: Props) {
  const [open, toggle] = useState(false);
  const { weather, idea, parking } = useAdvice(props, open);
  const goal = props.finish ?? props.route.coordinates[props.route.coordinates.length - 1];
  function action(title: string, run: () => void) {
    return (
      <Pressable
        key={title}
        accessibilityRole="button"
        onPress={run}
        style={{
          minHeight: 46,
          justifyContent: 'center',
          borderRadius: 14,
          paddingHorizontal: 12,
          backgroundColor: '#F0EFF9',
        }}
      >
        <Text style={{ color: '#413477', fontWeight: '700' }}>{title}</Text>
      </Pressable>
    );
  }
  function replace(title: string, run: () => void) {
    Alert.alert(title, t('Mevcut planın yerine yeni bir rota hesaplanacak.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Rotayı değiştir'), onPress: run },
    ]);
  }
  return (
    <View style={{ gap: 8, marginVertical: 8 }}>
      {action((open ? '−  ' : '+  ') + t('Yol üstü keşif · hava') + (props.mode === 'Araç' ? ' · ' + t('otopark') : ''), () =>
        toggle(!open),
      )}
      {open && (
        <>
          <Text style={{ color: props.tone }}>{weather?.why ?? t('Hedef kontrol ediliyor…')}</Text>
          {weather?.alternative &&
            action(t('Alternatif') + ' · ' + weather.alternative.name, () =>
              replace(weather.alternative!.name, () => props.onAlternative(weather.alternative!)),
            )}
          {idea ? (
            action(
              idea.place.name + ' · ' + (idea.extra == null ? t('Durak ekle') : t('+{n} dk yol · Ekle', { n: idea.extra })),
              () => props.onAdd(idea.place),
            )
          ) : (
            <Text style={{ color: props.tone }}>
              {idea === null ? t('Yakın bir doğa durağı bulunamadı.') : t('Yol üstü taranıyor…')}
            </Text>
          )}
          {props.mode === 'Araç' && (
            <Text style={{ color: props.tone }}>
              {!parking
                ? t('Otoparklar aranıyor…')
                : parking.length
                  ? t('Hedefe kuş uçuşu mesafe · doluluk bilinmiyor')
                  : t('Yakında kayıtlı otopark yok.')}
            </Text>
          )}
          {parking?.map((p, i) =>
            action(t('Otopark {n}', { n: i + 1 }) + ' · ' + localRouteText(Math.round(distanceMeters(p, goal)) + ' m'), () =>
              replace(t('Önce otoparka git'), () => props.onPark(p)),
            ),
          )}
        </>
      )}
    </View>
  );
}
