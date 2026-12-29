import { Ionicons } from '@react-native-vector-icons/ionicons';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Keyboard, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { countPlus, plusNeeded, plusOnly } from '../../services/plusGate';
import { Pressable } from '../Pressable';
import { usePremium } from '../../context/PremiumContext';
import { useDiscovery } from '../../context/DiscoveryContext';
import type { Trip } from '../../context/DiscoveryContext';
import type { Place } from '../../data/places';
import { getPlaceCoordinates } from '../../data/places';
import { offlinePlacesIn } from '../../data/turkeyPlaces';
import { insideProvince, provincePlateAt } from '../../data/provinceLocation';
import { findProvince, provinces } from '../../data/provinces';
import { isInTurkey } from '../../data/turkeyBorder';
import { locationStatus } from '../../services/coordinateRefine';
import { planDay, planStopNameKey, refinePlanWithRoads } from '../../services/dayPlanner';
import type { DayPlan } from '../../services/dayPlanner';
import type { GeoPoint } from '../../services/geocoding';
import { countdownLabel, shortDate, weekday } from '../../i18n/dates';
import { addDays, parseISODate } from '../../services/dates';
import { haptics } from '../../services/haptics';
import { tripDatesLabel, tripPlanText, tripWaypointsGpx } from '../../services/tripExport';
import { TravelButton, TravelMaterial, TravelPanel, travel } from '../TravelUI';
import { TripActionRow } from './TripControls';
import { addedByName, StopVote, TripMembersCard } from './TripMembers';
import { useSharedTrips } from '../../context/SharedTripsContext';
import { tripStopCount } from './TripCover';
import { PartnerRow } from '../sponsor/SponsorParts';


import { t, tArea, tx, tn, tType } from '../../i18n';
type Props = {
  trip: Trip;
  all: Map<string, Place>;
  dayIndex: number;
  onDay: (index: number) => void;
  onEdit: () => void;
  onAddPlace: () => void;
  onDelete: () => void;
  onRoute: () => void;
  onPlace: (place: Place) => void;
  /** Gezinin ili haritada (dışı gri); `stays`: otel listesi ve karşılaştırmayla aç. */
  onExploreCity: (plate: number, stays: boolean) => void;
};

/** Gezinin ili: seçilen yerin konumundan, yoksa adından ("İzmir", "İzmir, Türkiye"). */
function tripProvince(trip: Trip) {
  const plate = trip.destinationPoint ? provincePlateAt(trip.destinationPoint) : undefined;
  if (plate) return provinces.find((item) => item.plate === plate);
  return trip.destination.split(',').map(findProvince).find(Boolean);
}

type StopEdit = { day: number; index: number; id: string; showDays?: boolean };
type AutoPlanResult = { count: number; days: number; undo: () => void };

const sameStops = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((id, index) => id === right[index]);
const sameTripDestination = (left: Trip, right: Trip) => left.id === right.id && left.startDate === right.startDate
  && left.destination === right.destination && left.destinationPoint?.latitude === right.destinationPoint?.latitude
  && left.destinationPoint?.longitude === right.destinationPoint?.longitude;
const yieldToUi = () => new Promise<void>((resolve) => { setTimeout(resolve, 0); });

export function TripWorkspace({ trip, all, dayIndex, onDay, onEdit, onAddPlace, onDelete, onRoute, onPlace, onExploreCity }: Props) {
  const { updateTrip, requestTripDayRoute, visitedPlaceIds, registerPlaces } = useDiscovery();
  const { limited: freePlan } = usePremium();
  const sharedTrips = useSharedTrips();
  // Ortak gezide "Sadece bakar" üye planı değiştiremez (sunucu da reddeder); düzenleme düğmeleri gizlenir.
  const readOnly = trip.shared?.role === 'viewer';
  const owner = !trip.shared || trip.shared.role === 'owner';
  useEffect(() => {
    sharedTrips.watch(trip.shared ? trip.id : undefined);
    return () => sharedTrips.watch(undefined);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip.id, Boolean(trip.shared)]);
  const exporting = useRef(false);
  const planRequest = useRef<AbortController>(undefined);
  const refinementRequest = useRef<AbortController>(undefined);
  const latestTrip = useRef(trip);
  latestTrip.current = trip;
  const [planning, setPlanning] = useState(false);
  const [autoResult, setAutoResult] = useState<AutoPlanResult>();
  const [stopMenu, setStopMenu] = useState<StopEdit>();
  const dayScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const dayWidths = useRef(0);
  const dayLayouts = useRef(new Map<number, { x: number; width: number }>());
  const revealDay = useCallback((index: number, animated: boolean) => {
    const layout = dayLayouts.current.get(index);
    if (!layout) return;
    dayScroll.current?.scrollTo({ x: Math.max(0, layout.x - (dayWidths.current - layout.width) / 2), animated });
  }, []);
  useEffect(() => { revealDay(dayIndex, true); }, [dayIndex, revealDay]);
  useEffect(() => {
    setPlanning(false);
    setAutoResult(undefined);
    setStopMenu(undefined);
    return () => {
      planRequest.current?.abort();
      refinementRequest.current?.abort();
      planRequest.current = undefined;
      refinementRequest.current = undefined;
    };
  }, [trip.id]);

  const start = parseISODate(trip.startDate);
  const day = trip.days[dayIndex];
  const selectedDate = start ? addDays(start, dayIndex) : undefined;
  const entries = (day?.placeIds ?? []).map((id) => {
    const place = all.get(id);
    return { id, place, point: place ? getPlaceCoordinates(place) : undefined };
  });
  const located = entries.flatMap(({ place, point }) => place && point ? [{ place, point }] : []);
  // Harita ve rota yalnız Türkiye'de: yurt dışı duraklar rotaya girmez (telefonun harita uygulamasında açılır).
  const routeStops = located.filter(({ point }) => isInTurkey(point));

  function patch(update: (current: Trip) => Trip) {
    if (readOnly) return;
    updateTrip(trip.id, update);
  }

  function editDay(update: (value: Trip['days'][number]) => Trip['days'][number]) {
    patch((current) => {
      const value = current.days[dayIndex];
      if (!value) return current;
      const next = update(value);
      return value === next ? current : { ...current, days: current.days.map((item, index) => index === dayIndex ? next : item) };
    });
  }

  function editStop(stop: StopEdit, action: 'up' | 'down' | 'remove' | number) {
    if (planRequest.current) return;
    setStopMenu(undefined);
    patch((current) => {
      const from = current.days[stop.day];
      if (from?.placeIds[stop.index] !== stop.id) return current;
      const ids = [...from.placeIds];
      const days = [...current.days];
      if (typeof action === 'number') {
        const to = current.days[action];
        if (!to || action === stop.day || to.placeIds.includes(stop.id)) return current;
        ids.splice(stop.index, 1);
        days[action] = { ...to, placeIds: [...to.placeIds, stop.id] };
      } else if (action === 'remove') ids.splice(stop.index, 1);
      else {
        const target = stop.index + (action === 'up' ? -1 : 1);
        if (target < 0 || target >= ids.length) return current;
        [ids[stop.index], ids[target]] = [ids[target], ids[stop.index]];
      }
      days[stop.day] = { ...from, placeIds: ids };
      return { ...current, days };
    });
    haptics.selection();
  }

  function openRoute() {
    if (!routeStops.length) return;
    requestTripDayRoute(routeStops);
    haptics.success();
    onRoute();
  }

  async function autoPlan(onlyToday: boolean) {
    if (planRequest.current) return;
    const city = tripProvince(trip);
    const origin = trip.destinationPoint ?? city?.point
      ?? trip.days.flatMap(({ placeIds }) => placeIds).map((id) => {
        const place = all.get(id);
        return place ? getPlaceCoordinates(place) : undefined;
      }).find(Boolean);
    if (!origin) {
      Alert.alert(t('Gezinin yeri belli değil'), t('Otomatik plan için geziyi düzenleyip bir varış noktası seç.'));
      return;
    }
    const targets = trip.days.flatMap((value, index) => !value.placeIds.length && (!onlyToday || index === dayIndex) ? [index] : []);
    if (!targets.length || plusNeeded('dayPlan')) return;

    const controller = new AbortController();
    planRequest.current = controller;
    refinementRequest.current?.abort();
    setPlanning(true);
    setStopMenu(undefined);
    const stale = () => controller.signal.aborted || !sameTripDestination(trip, latestTrip.current);
    try {
      await yieldToUi();
      if (stale()) return;
      const offline = offlinePlacesIn({ ...origin, latitudeDelta: 0.9, longitudeDelta: 1.15 }, trip.destination, 3000);
      // Bazı kıyı ve ada kayıtları sınırı aşar ama gömülü katalogda doğru il ile eşleştirilir.
      const eligible = new Map<string, Place>();
      for (const place of offline) if (!city || place.region === city.name) eligible.set(place.id, place);
      for (const place of all.values()) {
        const point = getPlaceCoordinates(place);
        if (!city || (point && insideProvince(point, city.plate)) || eligible.has(place.id)) eligible.set(place.id, place);
      }
      const offlineById = new Map(offline.map((place) => [place.id, place]));
      const used = new Set(trip.days.flatMap((value) => value.placeIds));
      const usedNames = new Set<string>();
      const usedPoints: GeoPoint[] = [];
      for (const id of used) {
        const place = all.get(id) ?? offlineById.get(id);
        if (!place) continue;
        usedNames.add(planStopNameKey(place.name));
        const point = getPlaceCoordinates(place);
        if (point) usedPoints.push(point);
      }
      const pool = [...eligible.values()].map((place) => ({ place, key: planStopNameKey(place.name) }));
      const plans = new Map<number, DayPlan>();
      const visited = new Set(visitedPlaceIds);
      for (const index of targets) {
        if (stale()) return;
        if (latestTrip.current.days[index]?.placeIds.length !== 0) continue;
        const plan = planDay(origin, pool.filter(({ place, key }) => !used.has(place.id) && !usedNames.has(key)).map(({ place }) => place), {
          hours: 7, mode: 'Araç', interest: 'Karışık', visited, maxStops: 6, excludedPoints: usedPoints,
          approximate: (place) => locationStatus(place) === 'approximate',
        });
        if (!plan.stops.length) break;
        for (const { place, point } of plan.stops) {
          used.add(place.id);
          usedNames.add(planStopNameKey(place.name));
          usedPoints.push(point);
        }
        plans.set(index, plan);
        await yieldToUi();
      }
      if (stale()) return;
      if (!plans.size) {
        Alert.alert(t('Plan çıkmadı'), t(isInTurkey(origin) ? 'Bu bölgede uygun durak bulunamadı. Haritada bölgeyi gezip tekrar dene.'
          : 'Yurt dışında yalnız Dünya Mirası yerleri kendiliğinden eklenir. “Durak ekle” ile istediğin yeri arayıp ekle.'));
        return;
      }
      const currentTrip = latestTrip.current;
      const alreadyUsed = new Set(currentTrip.days.flatMap(({ placeIds }) => placeIds));
      const proposed = new Map<number, string[]>();
      const chosen: Place[] = [];
      for (const [index, plan] of plans) {
        if (currentTrip.days[index]?.placeIds.length !== 0) continue;
        const places = plan.stops.map(({ place }) => place).filter((place) => !alreadyUsed.has(place.id));
        if (!places.length) continue;
        chosen.push(...places);
        proposed.set(index, places.map((place) => place.id));
      }
      if (!chosen.length) return;
      registerPlaces(chosen);
      countPlus('dayPlan');
      patch((current) => {
        if (!sameTripDestination(trip, current)) return current;
        const assigned = new Set(current.days.flatMap(({ placeIds }) => placeIds));
        return { ...current, days: current.days.map((value, index) => {
          const ids = proposed.get(index);
          if (!ids || value.placeIds.length) return value;
          const placeIds = ids.filter((id) => !assigned.has(id));
          return placeIds.length ? { ...value, placeIds } : value;
        }) };
      });
      haptics.success();
      const roadController = new AbortController();
      refinementRequest.current = roadController;
      setAutoResult({
        count: chosen.length,
        days: proposed.size,
        undo: () => {
          roadController.abort();
          setAutoResult(undefined);
          patch((current) => ({ ...current, days: current.days.map((value, index) => {
            const added = proposed.get(index);
            if (!added) return value;
            const placeIds = value.placeIds.filter((id) => !added.includes(id));
            return placeIds.length === value.placeIds.length ? value : { ...value, placeIds };
          }) }));
        },
      });
      void (async () => {
        for (const [index, ids] of proposed) {
          const plan = plans.get(index);
          if (roadController.signal.aborted) break;
          if (!plan || ids.length < 2 || plan.stops.length !== ids.length) continue;
          const better = await refinePlanWithRoads(origin, plan, { mode: 'Araç', hours: 7 }, roadController.signal).catch(() => plan);
          if (roadController.signal.aborted) break;
          const ordered = better.stops.map(({ place }) => place.id);
          if (!better.roads || sameStops(ordered, ids) || new Set(ordered).size !== ids.length || ordered.some((id) => !ids.includes(id))) continue;
          patch((current) => {
            const value = current.days[index];
            if (!sameTripDestination(trip, current) || !value || !sameStops(value.placeIds, ids)) return current;
            return { ...current, days: current.days.map((item, at) => at === index ? { ...item, placeIds: ordered } : item) };
          });
        }
        if (refinementRequest.current === roadController) refinementRequest.current = undefined;
      })();
    } catch {
      if (!stale()) Alert.alert(t('Plan hazırlanamadı'), t('Biraz sonra tekrar deneyebilirsin.'));
    } finally {
      if (planRequest.current === controller) {
        planRequest.current = undefined;
        if (!controller.signal.aborted) setPlanning(false);
      }
    }
  }

  async function shareFile(format: 'txt' | 'gpx') {
    if (plusOnly(true, 'files')) return;
    if (exporting.current) return;
    const content = format === 'txt' ? tripPlanText(trip, all) : tripWaypointsGpx(trip, all);
    if (!content) {
      Alert.alert(t('GPX durakları yok'), t('Önce geziye konumu bulunan bir yer ekle.'));
      return;
    }
    exporting.current = true;
    try {
      if (!await Sharing.isAvailableAsync()) throw new Error(t('Bu cihaz dosya paylaşımını desteklemiyor.'));
      const id = trip.id.replace(/[^a-zA-Z0-9_-]/g, '-');
      const file = new File(Paths.cache, 'Orvian-gezi-' + id + '.' + format);
      file.create({ overwrite: true });
      file.write(content);
      await Sharing.shareAsync(file.uri, {
        dialogTitle: format === 'txt' ? t('Gezi dosyasını paylaş') : t('GPX duraklarını paylaş'),
        mimeType: format === 'txt' ? 'text/plain' : 'application/gpx+xml',
        UTI: format === 'txt' ? 'public.plain-text' : 'com.topografix.gpx',
      });
    } catch (error) {
      Alert.alert(t('Dosya paylaşılamadı'), error instanceof Error ? tx(error.message) : t('Tekrar deneyebilirsin.'));
    } finally {
      exporting.current = false;
    }
  }

  async function sharePlan() {
    try {
      await Share.share({ title: trip.title, message: tripPlanText(trip, all) });
    } catch {
      Alert.alert(t('Plan paylaşılamadı'), t('Tekrar deneyebilirsin.'));
    }
  }

  const emptyDays = trip.days.filter((value) => !value.placeIds.length).length;
  const city = tripProvince(trip);
  const destination = trip.title !== trip.destination ? trip.destination : undefined;
  const tripStatus = start ? countdownLabel(start, Math.max(1, trip.days.length)) : undefined;

  return (
    <View style={styles.workspace}>
      <TravelPanel style={styles.summary}>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.title}>{tx(trip.title)}</Text>
          <Text style={styles.meta}>{[destination, tripDatesLabel(trip)].filter(Boolean).join(' · ')}</Text>
          <Text style={styles.status}>{[tripStatus, tn('{n} gün', trip.days.length), tn('{n} durak', tripStopCount(trip))].filter(Boolean).join(' · ')}</Text>
        </View>
        <View style={styles.toolbar}>
          <TravelMaterial />
          {readOnly ? null : <Pressable accessibilityRole="button" accessibilityLabel={t('Geziyi düzenle')} onPress={onEdit}
            style={({ pressed }) => [styles.toolbarButton, pressed && styles.pressed]}>
            <Ionicons name="create-outline" size={20} color={travel.ink} />
          </Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel={t('Gezi planını paylaş')} onPress={() => { void sharePlan(); }}
            style={({ pressed }) => [styles.toolbarButton, pressed && styles.pressed]}>
            <Ionicons name="share-outline" size={20} color={travel.ink} />
          </Pressable>
        </View>
      </TravelPanel>
      <TripMembersCard trip={trip} />
      {city ? <View style={styles.cityActions}>
        <TravelButton icon="map" title={t('{city} haritası', { city: city.name })} style={styles.cityButton}
          onPress={() => { haptics.light(); onExploreCity(city.plate, false); }} />
        <TravelButton icon="bed-outline" title={t('Konaklama')} secondary style={styles.cityButton}
          onPress={() => { haptics.light(); onExploreCity(city.plate, true); }} />
      </View> : null}

      {/* Sadeleştirme (3 Aralık 2026): Bavul ve Notlar sekmeleri kaldırıldı; gezi ekranı yalnız plan. */}
      <View style={styles.section}>
        {trip.days.length ? <>
          <View style={styles.daySelector} onLayout={(event) => { dayWidths.current = event.nativeEvent.layout.width; revealDay(dayIndex, false); }}>
            <TravelMaterial />
            <ScrollView ref={dayScroll} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              onContentSizeChange={() => revealDay(dayIndex, false)} contentContainerStyle={styles.days}>
              {trip.days.map((value, index) => {
                const date = start ? addDays(start, index) : undefined;
                const selected = index === dayIndex;
                return <Pressable key={index} accessibilityRole="tab" accessibilityState={{ selected }}
                  accessibilityLabel={t('{n}. gün', { n: index + 1 }) + (date ? ', ' + shortDate(date) : '') + ', ' + tn('{n} durak', value.placeIds.length)}
                  onLayout={(event) => {
                    dayLayouts.current.set(index, event.nativeEvent.layout);
                    if (selected) revealDay(index, false);
                  }}
                  onPress={() => { if (!selected) Keyboard.dismiss(); haptics.selection(); setStopMenu(undefined); onDay(index); }}
                  style={({ pressed }) => [styles.day, selected && styles.selectedDay, pressed && styles.pressed]}>
                  <Text style={[styles.dayLabel, selected && styles.daySelectedText]}>{t('{n}. gün', { n: index + 1 })}</Text>
                  <Text style={[styles.dayDate, selected && styles.daySelectedText]}>{date ? shortDate(date) : tn('{n} durak', value.placeIds.length)}</Text>
                </Pressable>;
              })}
            </ScrollView>
          </View>

          <TravelPanel style={styles.dayPlan}>
            <View style={styles.dayHead}>
              <View style={styles.flex}>
                <Text accessibilityRole="header" style={styles.heading}>{t('{n}. gün', { n: dayIndex + 1 })}</Text>
                <Text style={styles.meta}>{selectedDate ? weekday(selectedDate) + ' · ' : ''}{tn('{n} durak', entries.length)}</Text>
              </View>
              {routeStops.length ? <TravelButton icon="navigate-outline" title={t('Rotayı aç')} onPress={openRoute} /> : null}
            </View>

            {entries.length > located.length ? <Text style={styles.meta}>
              {tn('{n} durağın konumu yok. Bu duraklar rotaya eklenmez.', entries.length - located.length)}
            </Text> : null}
            {entries.length ? <View style={styles.list}>{entries.map(({ id, place, point }, index) => {
              const title = place?.name ?? t('Kayıtlı durak bulunamadı');
              const visited = visitedPlaceIds.includes(id);
              const stop = { day: dayIndex, index, id };
              const menu = stopMenu?.day === dayIndex && stopMenu.index === index && stopMenu.id === id ? stopMenu : undefined;
              return <Fragment key={id + ':' + index}>
                <View style={[styles.stop, (menu || index < entries.length - 1) && styles.divided]}>
                  <Text accessible={false} style={styles.stopIndex}>{index + 1}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={title + (visited ? ', ' + t('ziyaret edildi') : '') + (point ? ', ' + t('haritada aç') : '')}
                    accessibilityState={{ disabled: !point }} disabled={!point} onPress={() => { if (place) onPlace(place); }}
                    style={({ pressed }) => [styles.stopBody, pressed && styles.pressed]}>
                    <View style={styles.flex}>
                      <Text style={styles.stopTitle}>{tx(title)}</Text>
                      {place || trip.shared ? <Text style={styles.meta}>{[place && tType(place.typeLabel ?? place.category), place && tArea(place.district), addedByName(trip, id, sharedTrips.me?.id)].filter(Boolean).join(' · ')}</Text> : null}
                    </View>
                    {visited ? <Ionicons name="checkmark-circle-outline" size={17} color={travel.ink} /> : null}
                  </Pressable>
                  <StopVote trip={trip} placeId={id} />
                  {readOnly ? null : <Pressable accessibilityRole="button" accessibilityLabel={title + ', ' + t('durak seçenekleri')}
                    accessibilityState={{ expanded: Boolean(menu), disabled: planning }} disabled={planning}
                    onPress={() => setStopMenu(menu ? undefined : stop)} style={({ pressed }) => [styles.smallAction, pressed && styles.pressed]}>
                    <Ionicons name="ellipsis-horizontal" size={21} color={travel.ink} />
                  </Pressable>}
                </View>
                {menu ? <View style={styles.stopMenu}>
                  {menu.showDays ? <>
                    <Text accessibilityRole="header" style={styles.stopTitle}>{t('Taşınacak günü seç')}</Text>
                    <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.dayChoices}>
                      {trip.days.map((value, target) => target === dayIndex ? null : <TravelButton key={target} secondary
                        title={t('{n}. gün', { n: target + 1 }) + (start ? ' · ' + shortDate(addDays(start, target)) : '') + (value.placeIds.includes(id) ? ' · ' + t('Kayıtlı') : '')}
                        disabled={value.placeIds.includes(id)} onPress={() => editStop(menu, target)} />)}
                    </ScrollView>
                    <TravelButton secondary title={t('Durak seçeneklerine dön')} onPress={() => setStopMenu(stop)} />
                  </> : <View style={styles.stopOptions}>
                    {index > 0 ? <TravelButton secondary icon="chevron-up" title={t('Yukarı taşı')} onPress={() => editStop(menu, 'up')} /> : null}
                    {index < entries.length - 1 ? <TravelButton secondary icon="chevron-down" title={t('Aşağı taşı')} onPress={() => editStop(menu, 'down')} /> : null}
                    {trip.days.length > 1 ? <TravelButton secondary icon="calendar-outline" title={t('Başka güne taşı')} onPress={() => setStopMenu({ ...menu, showDays: true })} /> : null}
                    <TravelButton secondary icon="close" title={t('Durağı çıkar')} onPress={() => editStop(menu, 'remove')} />
                  </View>}
                </View> : null}
              </Fragment>;
            })}</View> : <View style={styles.emptyDay}>
              <Text style={styles.meta}>{t('Bu güne henüz durak eklenmedi.')}</Text>
              {readOnly ? null : <TravelButton secondary title={t('Bu günü otomatik planla')} disabled={planning} onPress={() => { void autoPlan(true); }} />}
            </View>}

            {readOnly ? null : <View style={styles.planActions}>
              <TravelButton secondary icon="add" title={t('Durak ekle')} disabled={planning} onPress={onAddPlace} style={styles.planAction} />
              {emptyDays > (entries.length ? 0 : 1) ? <TravelButton secondary title={tn('{n} boş günü doldur', emptyDays)} disabled={planning}
                onPress={() => { void autoPlan(false); }} style={styles.planAction} /> : null}
            </View>}
            {planning ? <Text accessibilityLiveRegion="polite" style={styles.meta}>{t('Otomatik plan hazırlanıyor…')}</Text> : null}
            {autoResult ? <View style={styles.result} accessibilityLiveRegion="polite">
              <Text style={styles.meta}>{tn('{days} güne {count} durak eklendi.', autoResult.days, { days: autoResult.days, count: autoResult.count })}</Text>
              <TravelButton secondary title={t('Otomatik planı geri al')} disabled={planning} onPress={autoResult.undo} />
            </View> : null}
          </TravelPanel>

          <TravelPanel style={styles.noteGroup}>
            <Text style={styles.label}>{t('Gün notu')}</Text>
            <TextInput key={dayIndex} accessibilityLabel={t('{n}. gün notu', { n: dayIndex + 1 })} value={day?.note ?? ''} maxLength={240} multiline editable={!readOnly}
              placeholder={t('Bilet saati, mola veya hatırlatma')} placeholderTextColor={travel.muted}
              onChangeText={(note) => editDay((value) => ({ ...value, note }))} style={styles.note} />
          </TravelPanel>
        </> : readOnly ? null : <TravelButton secondary title={t('Geziyi düzenle')} onPress={onEdit} />}

        <PartnerRow active city={trip.destination.split(',')[0].trim()} point={trip.destinationPoint} />
        <TravelPanel style={styles.actionGroup}>
          <TripActionRow icon="document-text-outline" title={t('Planı dosya olarak paylaş')} plus={freePlan} divided onPress={() => { void shareFile('txt'); }} />
          <TripActionRow icon="location-outline" title={t('GPX duraklarını paylaş')} plus={freePlan} onPress={() => { void shareFile('gpx'); }} />
        </TravelPanel>
      </View>

      <TravelPanel style={styles.actionGroup}>
        {owner ? <TripActionRow icon="trash-outline" title={t('Geziyi sil')} onPress={() => Alert.alert(t('Gezi silinsin mi?'),
          trip.shared && trip.shared.members.length > 1 ? t('{title} herkes için silinir.', { title: trip.title }) : trip.title, [
          { text: t('Vazgeç'), style: 'cancel' },
          { text: t('Sil'), style: 'destructive', onPress: onDelete },
        ])} /> : <TripActionRow icon="exit-outline" title={t('Geziden ayrıl')} onPress={() => Alert.alert(t('Geziden ayrılsın mı?'),
          t('Plan bu telefondan kalkar; tekrar görmek için seni yeniden eklemeleri gerekir.'), [
          { text: t('Vazgeç'), style: 'cancel' },
          { text: t('Ayrıl'), style: 'destructive', onPress: onDelete },
        ])} />}
      </TravelPanel>
    </View>
  );
}

const styles = StyleSheet.create({
  workspace: { gap: 15 },
  section: { gap: 10 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 27, padding: 14 },
  cityActions: { flexDirection: 'row', gap: 8 },
  cityButton: { flex: 1 },
  status: { marginTop: 3, color: travel.ink, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  toolbar: { flexDirection: 'row', borderRadius: 24, padding: 1 },
  toolbarButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0, gap: 4 },
  title: { color: travel.ink, fontSize: 26, lineHeight: 30, fontWeight: '800', letterSpacing: -0.6 },
  heading: { color: travel.ink, fontSize: 19, lineHeight: 24, fontWeight: '800' },
  label: { color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  meta: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.6 },
  daySelector: { borderRadius: 24, overflow: 'hidden' },
  days: { gap: 5, padding: 4 },
  day: { minWidth: 68, minHeight: 53, paddingHorizontal: 10, paddingVertical: 6, justifyContent: 'center', alignItems: 'center',
    gap: 2, borderWidth: 1, borderColor: 'transparent', borderRadius: 20 },
  selectedDay: { backgroundColor: travel.mint, borderColor: '#FFFFFFD9' },
  daySelectedText: { color: travel.ink },
  dayLabel: { color: travel.ink, fontWeight: '700', fontSize: 14 },
  dayDate: { color: travel.muted, fontSize: 12 },
  dayPlan: { borderRadius: 25, padding: 12, gap: 11 },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionGroup: { borderRadius: 23, paddingHorizontal: 12, paddingVertical: 2 },
  noteGroup: { borderRadius: 23, padding: 12, gap: 8 },
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  stop: { flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: 61, paddingVertical: 6 },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  stopIndex: { width: 22, color: travel.muted, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'center' },
  stopBody: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center' },
  stopTitle: { color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  smallAction: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  stopMenu: { gap: 8, padding: 8, marginVertical: 5, borderRadius: 14, backgroundColor: travel.subtle },
  stopOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dayChoices: { gap: 6 },
  emptyDay: { gap: 8, backgroundColor: travel.subtle, borderRadius: 17, padding: 10 },
  planActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  planAction: { flexGrow: 1 },
  // Yan yana değil alt alta: uzun düğme adı (Almanca) yazıyı harf harf sıkıştırıyordu.
  result: { gap: 8, borderRadius: 14, padding: 10, backgroundColor: travel.subtle },
  note: { minHeight: 84, padding: 11, color: travel.ink, fontSize: 16, lineHeight: 22, textAlignVertical: 'top',
    borderWidth: 1, borderColor: travel.line, borderRadius: 14, backgroundColor: '#FFFFFFB3' },
});
