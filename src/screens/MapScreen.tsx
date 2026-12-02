import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, FlatList, Image, Linking, PanResponder, PermissionsAndroid, Platform, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';
import MapView, { PROVIDER_GOOGLE, type MKPointOfInterestCategoryType, type Region } from 'react-native-maps';
import { Accuracy, getCurrentPositionAsync, getLastKnownPositionAsync, requestForegroundPermissionsAsync, watchHeadingAsync, watchPositionAsync, type LocationSubscription } from 'expo-location';
import { simplifyForDisplay, splitDisplayLine } from '../services/routeDisplay';
import { AdaptiveMarker as Marker, AdaptivePolyline as Polyline, AdaptiveTile as UrlTile, OpenMapSurface, setSnapshotMarkers, type MapCamera } from '../components/OpenMapSurface';
import { catalogTrails, detailedTrailSpan, getLodging, getPaths, markedTrailSpan, pathStyle, peakVisorTurkeyGuide, tileLayers } from '../services/mapLayers';
import type { MapPath } from '../services/mapLayers';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { DayPlanSheet } from '../components/DayPlanSheet';
import { CityBadgeNotice } from '../components/CityBadge';
import { Glass } from '../components/Glass';
import { Rise, SpringPressable } from '../components/motion';
import { useVisitCelebration } from '../components/PassportStamp';
import { offlinePlacesIn } from '../data/turkeyPlaces';
import { PhotoCredit } from '../components/PhotoCredit';
import { PlaceBadges } from '../components/PlaceBadges';
import { CartoonIcon, cartoonIcons, type CartoonIconName } from '../components/CartoonIcon';
import { cartoonPlaceIcon } from '../data/cartoonPlaceIcon';
import { PlaceInsights, placeImage, usePlaceSummary } from '../components/PlaceInsights';
import { ActionButton, Choice, IconButton, StatusCard, ui } from '../components/ScreenKit';
import { SearchResultRow, SearchSheet } from '../components/SearchSheet';
import { Sheet } from '../components/Sheet';
import { useDiscovery } from '../context/DiscoveryContext';
import { useUndo } from '../context/UndoContext';
import { NavigationHUD } from '../components/NavigationHUD';
import type { AheadCamera } from '../components/navigation/RouteAhead';
import { TrafficLight } from '../components/navigation/TrafficLight';
import { trafficSignalsAlongRoute } from '../services/trafficSignals';
import type { TrafficSignal } from '../services/trafficSignals';
import { routePinImages } from '../data/routePinImages';
import { clearManualLocation, collapseTwins, loadCoordinateRefinements, locationStatus, onCoordinatesRefined, refinePlaces, setManualLocation } from '../services/coordinateRefine';
import { RouteTowns } from '../components/RouteTowns';
import { VehicleMarker } from '../components/VehicleMarker';
import type { VehicleKind } from '../components/VehicleMarker';
import { townsAlongRoute } from '../services/routeTowns';
import { isInTurkey } from '../data/turkeyBorder';
import { MapDock, animateDock, dockHeight } from '../components/map/MapDock';
import type { RouteTown } from '../services/routeTowns';
import { setTabBarHidden } from '../navigation/chrome';
import { getLastLocation, isFresh, isUsableFix, nearestProvince, reportLocation, subscribeLocation } from '../services/currentLocation';
import { buildNav, followZoom, locate } from '../services/navigation';
import type { NavProgress } from '../services/navigation';
import { camerasAlongRoute, NavigationSession } from '../routing';
import type { SessionState } from '../routing';
import { getRoadServices, mergeServices, pickHighlights, reprojectServices, serviceMeta, servicesForMap, upcoming } from '../services/roadServices';
import type { RoadService, ServiceKind } from '../services/roadServices';
import { ServiceCard } from '../components/navigation/ServiceCard';
import { usePlacePhoto } from '../components/usePlacePhoto';
import { getPlaceCoordinates, places as allSeedPlaces } from '../data/places';
import type { Place, PlaceCategory } from '../data/places';
import { routeExamples } from '../data/routes';
import type { IconName } from '../icons';
import type { RootTabParamList } from '../navigation/types';
import { addDays, parseISODate, shortDate, weekday } from '../services/dates';
import { reverseAddress, searchGlobalLocations } from '../services/geocoding';
import type { GeoPoint } from '../services/geocoding';
import { searchLocations } from '../services/searchIndex';
import { normalizeSearch } from '../data/searchCatalog';
import { clusterPlaces, createCollider, declutter, distanceMeters, inViewport, mergeClusters, pickSpread, stopsAlongRoute, turkeyRegion, worldRegion } from '../services/mapGeometry';
import { getScenicAlongRoute } from '../services/corridor';

import { findNearbyPlaces } from '../services/nearbyPlaces';
import { downloadArea, forgetOfflineArea, listOfflineAreas, MAX_OFFLINE_SPAN } from '../services/offlineArea';
import type { OfflineArea } from '../services/offlineArea';
import { containsArea, useAreaLoader } from '../services/scanAreas';
import type { ScanArea } from '../services/scanAreas';
import { arrivalTime, calculateRoutes, durationDelta, formatDistance, formatDuration, stepIcon, findMoreRoutes } from '../services/routing';
import type { CalculatedRoute } from '../services/routing';
import { haptics } from '../services/haptics';
import { useRenderReasons } from '../services/perfProbe';
import { isNightDriving } from '../services/drivingAdvisories';
import { cardShadow, colors, radius, spacing, systemFont, type } from '../theme';

// Harita dünyaya kadar uzaklaşabiliyor ama yer işaretleri yalnız Türkiye'de: hazır listede yurt dışı yerler de var
// (İtalya, İsviçre, Norveç); onlar haritaya hiç girmez. Bir kez, açılışta süzülür.
const seedPlaces = allSeedPlaces.filter((place) => {
  const point = getPlaceCoordinates(place);
  return point ? isInTurkey(point, 10) : place.country === 'Türkiye';
});

/** current: rota hesaplanırken canlı konumla çözülen "Mevcut konum" ucu. */
type Endpoint = { name: string; point?: GeoPoint; current?: boolean };
type Field = 'origin' | 'destination';
const emptyEndpoint: Endpoint = { name: '' };
const currentEndpoint: Endpoint = { name: 'Mevcut konum', current: true };
const noCorridorPlaces: Place[] = [];
const modes = [
  { label: 'Araç', icon: 'car-outline' },
  { label: 'Bisiklet', icon: 'bicycle-outline' },
  { label: 'Yaya', icon: 'walk-outline' },
  { label: 'Trekking', icon: 'trail-sign-outline' },
] as const;

const travelModes = [
  { mode: 'Araç', label: 'Araç', icon: 'car' },
  { mode: 'Bisiklet', label: 'Bisiklet', icon: 'bicycle' },
  { mode: 'Yaya', label: 'Yürüyüş', icon: 'walk' },
] as const;

/** Rota kenarlığı için rengin koyu tonu (#RRGGBB). */
function shade(hex: string, factor = 0.62) {
  const match = /^#([0-9a-f]{6})/i.exec(hex);
  if (!match) return '#161A17';
  const value = parseInt(match[1], 16);
  const channel = (shift: number) => Math.round(((value >> shift) & 255) * factor).toString(16).padStart(2, '0');
  return '#' + channel(16) + channel(8) + channel(0);
}

type MapFilter = 'Tümü' | 'Az bilinen' | 'Tarih' | 'İbadet' | 'Doğa' | 'Manzara' | 'Kaydedilen' | 'Gittiğim' | 'Notlarım';
const mapFilters: Array<{ value: MapFilter; label: string; icon: IconName }> = [
  { value: 'Tümü', label: 'Öne çıkanlar', icon: 'star-outline' },
  { value: 'Tarih', label: 'Tarih', icon: 'business-outline' },
  { value: 'Doğa', label: 'Doğa', icon: 'leaf-outline' },
  { value: 'Manzara', label: 'Manzara', icon: 'eye-outline' },
  { value: 'Az bilinen', label: 'Saklı köşeler', icon: 'sparkles-outline' },
  { value: 'İbadet', label: 'Cami ve türbe', icon: 'moon-outline' },
  { value: 'Kaydedilen', label: 'Kaydettiklerim', icon: 'bookmark-outline' },
  { value: 'Gittiğim', label: 'Gittiklerim', icon: 'flag-outline' },
  { value: 'Notlarım', label: 'Notlarım', icon: 'create-outline' },
];

/**
 * DİNÎ YAPILAR AYRI (1 Aralık 2026): Türkiye'de her mahallede cami, mescit, türbe var; "Tümü"nde haritayı
 * kaplıyorlardı. Artık genel görünümlerde (Öne çıkanlar, Tarih, Saklı köşeler) yalnız gerçekten ünlü olanlar
 * (UNESCO ya da 8+ Vikipedi dili: Sultanahmet, Süleymaniye, Selimiye…) görünür; hepsi "Cami ve türbe" filtresinde.
 */
const religiousType = /cami|mescit|külliye|türbe|kilise|sinagog|tekke|zaviye|manastır|şapel|katedral/i;
const religiousName = /\b(cami(i|si)?|mescid(i)?|külliyesi|türbesi|tekkesi|zaviyesi)\b/i;
function isReligious(place: Place) {
  return religiousType.test(place.typeLabel ?? '') || religiousName.test(place.name);
}
function isFamous(place: Place) {
  return Boolean(place.details?.unesco) || (place.details?.sitelinks ?? 0) >= 8;
}

// Harita işaretleriyle (assets/pins) aynı renkler.
const categoryTone: Record<PlaceCategory, string> = {
  Tarih: '#9A5420',
  'Mimari miras': '#9A5420',
  Doğa: '#17775C',
  Yürüyüş: '#17775C',
  Manzara: '#E46A1C',
  Konaklama: '#5B48B0',
};
/** Damla işaretin ucu: görsel 36×46 pt, uç y=42. Apple'da centerOffset, Google/Android'de anchor kullanılır. */
const PIN_TIP = { anchor: { x: 0.5, y: 42 / 46 }, centerOffset: { x: 0, y: -19 } };
/** Keşif işaretinin ekranda kapladığı kutu (34 pt simge; birkaç pt değmesine izin var). Bundan yakın iki işaret çizilmez. */
const PIN_BOX = 31;

const explorePoi: MKPointOfInterestCategoryType[] = ['museum', 'castle', 'fortress', 'landmark', 'nationalMonument', 'nationalPark', 'park', 'beach', 'hiking', 'marina',
  'airport', 'publicTransport', 'campground', 'zoo', 'aquarium', 'theater', 'winery'];
const routePoi: MKPointOfInterestCategoryType[] = [...explorePoi, 'gasStation', 'evCharger'];
const navigationPoi: MKPointOfInterestCategoryType[] = ['gasStation', 'evCharger', 'parking', 'hospital'];

const worshipLabel = /cami|mescit|kilise|sinagog|tekke/i;
const CARD_WIDTH = 272;
/** Navigasyonda araç rotasının rengi (Yandex yeşili). */
const NAV_ROUTE_GREEN = '#5CCB2B';
const CARD_GAP = 10;

function regionCamera(name: string, point: GeoPoint): Region {
  if (name === 'Türkiye') return turkeyRegion;
  if (name === 'Tüm dünya') return worldRegion;
  return { ...point, latitudeDelta: 0.85, longitudeDelta: 0.95 };
}

function sameArea(a: Region, b: Region) {
  return Math.abs(a.latitude - b.latitude) < 0.005 && Math.abs(a.longitude - b.longitude) < 0.005
    && Math.abs(a.latitudeDelta - b.latitudeDelta) < 0.005 && Math.abs(a.longitudeDelta - b.longitudeDelta) < 0.005;
}

/** Haritada görünen her şeyi aynı mı? (Kaynak birleştirmesi aynı yeri her seferinde yeni nesne olarak verir.) */
function samePlaceContent(a: Place, b: Place) {
  return a.name === b.name && a.coordinateLabel === b.coordinateLabel && a.category === b.category && a.typeLabel === b.typeLabel
    && a.kind === b.kind && a.imageUrl === b.imageUrl && a.lesserKnown === b.lesserKnown && a.sourceUrl === b.sourceUrl
    && a.details?.unesco === b.details?.unesco && a.details?.sitelinks === b.details?.sitelinks && a.verificationLabel === b.verificationLabel;
}

function toneFor(place: Place) {
  return place.author ? '#3E8B4E' : categoryTone[place.category] ?? colors.green;
}

type MapTabProps = BottomTabScreenProps<RootTabParamList, 'Harita'>;

export function MapScreen({ navigation, route }: {
  navigation: Pick<MapTabProps['navigation'], 'navigate' | 'setParams'>;
  route: MapTabProps['route'];
}) {
  const {
    region, regionPoint, userPlaces, catalogPlaces, registerPlaces, plannedPlaceIds, togglePlanned, setPlannedPlaceIds,
    savedPlaceIds, toggleSaved, visitedPlaceIds, toggleVisited, routePreferences, setRoutePreferences, mapProvider, addSavedRoute, removeSavedRoute,
    savedUserRoutes, routeRequest, addDiscovery, trips, updateTrip, coordsVersion, autoCheckIn, markVisited, toggleVisited: undoVisited, importTravel,
  } = useDiscovery();
  // "Gittim" anında pasaport damgası (etkiden çağrılabilsin diye ref ile).
  const celebrateVisit = useVisitCelebration();
  const celebrateRef = useRef(celebrateVisit);
  celebrateRef.current = celebrateVisit;
  const { showUndo } = useUndo();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const map = useRef<MapCamera>(null);
  const attachMap = useCallback((instance: MapCamera | null) => { map.current = instance; }, []);
  const mapReady = useRef(false);
  const carousel = useRef<FlatList<{ place: Place; point: GeoPoint }>>(null);
  const routeTask = useRef<AbortController | null>(null);
  const handledRoute = useRef(0);
  const preferredAlternative = useRef(0);
  const pendingLocate = useRef(false);
  const initial = regionCamera(region, regionPoint);
  const [viewport, setViewport] = useState<Region>(initial);
  const [pendingCamera, setPendingCamera] = useState<Region>(initial);
  const [fetched, setFetched] = useState<Place[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [scope, setScope] = useState<'Keşif' | 'Rota'>('Keşif');
  // Alt sekme çubuğu (MapTabBar): harita sürüklenince sola tek düğmeye toplanır (iOS 26 sekme çubuğu gibi), dokununca açılır.
  const [tabCompact, setTabCompact] = useState(false);
  const tabCompactRef = useRef(false);
  tabCompactRef.current = tabCompact;
  const [creditOpen, setCreditOpen] = useState(false);
  const changeScope = useCallback((value: 'Keşif' | 'Rota') => { setScope(value); setSelected(null); setPanelOpen(true); }, []);
  const expandTabs = useCallback(() => { animateDock(); setTabCompact(false); }, []);
  const chooseFilter = useCallback((value: MapFilter) => { setFilter(value); setFocusedId(null); }, []);
  const routeScope = useCallback(() => changeScope('Rota'), [changeScope]);
  const goToTab = useCallback((name: keyof RootTabParamList) => navigation.navigate(name as never), [navigation]);
  const openPlaceSearch = useCallback(() => setPlaceSearch(true), []);
  const openDayPlan = useCallback(() => setDayPlanOpen(true), []);
  const [filter, setFilter] = useState<MapFilter>('Tümü');
  const [selected, setSelected] = useState<Place | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [draftPoint, setDraftPoint] = useState<GeoPoint>();
  // Haritaya basılı tutunca bırakılan iğne (Apple/Google Haritalar gibi): adres, yol tarifi, buradan başla.
  const [pin, setPin] = useState<{ point: GeoPoint; title?: string; subtitle?: string; loading: boolean } | null>(null);
  const pinTask = useRef<AbortController | null>(null);
  // Varsayılan: uygulamanın kendi haritası (Veyora; components/map). Apple/Google haritası Katmanlar'da seçilebilir.
  const [mapType, setMapType] = useState<'veyora' | 'standard' | 'vivid' | 'hybrid' | 'satellite' | 'terrain'>('veyora');
  const [layerNotice, setLayerNotice] = useState('');
  const [layersOpen, setLayersOpen] = useState(false);
  const [overlays, setOverlays] = useState({ trails: false, cycling: false, lodging: false, traffic: false });
  // Yoğun gösterim: ekranda 260'a kadar yer (sade: 120). Seçim ızgarayla yapılır; kaydırınca işaretler oynamaz.
  const [dense, setDense] = useState(true);
  // "Konumu düzelt": yer kartından açılır, haritada doğru noktaya dokununca yerin konumu kalıcı olarak taşınır.
  const [fixing, setFixing] = useState<Place | null>(null);
  const [pathScan, setPathScan] = useState<{ area: ScanArea; key: string; paths: MapPath[] }>();
  const [trailViewport, setTrailViewport] = useState<Region>();
  const [trailRetry, setTrailRetry] = useState(0);
  const [lodging, setLodging] = useState<Place[]>([]);
  const [pitched, setPitched] = useState(false);
  const [showsUser, setShowsUser] = useState(false);
  const [userPoint, setUserPoint] = useState<GeoPoint>();
  const [placeSearch, setPlaceSearch] = useState(false);
  const [tripPicker, setTripPicker] = useState<Place | null>(null);
  const [headerHeight, setHeaderHeight] = useState(140);
  const [bottomHeight, setBottomHeight] = useState(180);
  const [panelOpen, setPanelOpen] = useState(true);
  // Rota paneli üç kademe: küçük (yalnızca başlık), orta, geniş. Başlık sürüklenerek değiştirilir.
  const [panelTall, setPanelTall] = useState(false);
  const [endpointsOpen, setEndpointsOpen] = useState(false);
  const panelDrag = useRef(new Animated.Value(0)).current;
  const panelLevel = useRef({ open: true, tall: false });
  panelLevel.current = { open: panelOpen, tall: panelTall };
  const panelPan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) => Math.abs(gesture.dy) > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.2,
    onPanResponderMove: (_, gesture) => panelDrag.setValue(Math.max(-80, gesture.dy)),
    onPanResponderRelease: (_, gesture) => {
      const { open, tall } = panelLevel.current;
      const down = gesture.dy > 45 || gesture.vy > 0.7;
      const up = gesture.dy < -45 || gesture.vy < -0.7;
      if (down) {
        if (tall) setPanelTall(false); else if (open) setPanelOpen(false);
        haptics.selection();
      } else if (up) {
        if (!open) { setPanelOpen(true); setPanelTall(false); } else if (!tall) setPanelTall(true);
        haptics.selection();
      }
      Animated.spring(panelDrag, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    },
    onPanResponderTerminate: () => { Animated.spring(panelDrag, { toValue: 0, useNativeDriver: true }).start(); },
  }), [panelDrag]);
  const [trackMarkers, setTrackMarkers] = useState(true);
  const [origin, setOrigin] = useState<Endpoint>(currentEndpoint);
  const [destination, setDestination] = useState<Endpoint>(emptyEndpoint);
  const [searchField, setSearchField] = useState<Field | null>(null);
  const [routes, setRoutes] = useState<CalculatedRoute[]>([]);
  // Yol üstü hizmetler (akaryakıt, lezzet, mola, şarj) ve rotaya eklenen hizmet durakları.
  const [services, setServices] = useState<RoadService[]>([]);
  const [servicesStatus, setServicesStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const servicesRef = useRef<RoadService[]>([]);
  const servicesRoute = useRef<CalculatedRoute | undefined>(undefined);
  const servicesDone = useRef(false);
  const [servicesRetry, setServicesRetry] = useState(0);
  servicesRef.current = services;
  // Navigasyonda alt panelde seçilen hizmet türü: haritada sıradaki noktaları gösterir.
  const [navServiceKind, setNavServiceKind] = useState<ServiceKind | null>(null);
  // Araç işareti: gidiş yönü ve kameranın yönü (işaret ekrana göre döndürülür).
  const [vehicleHeading, setVehicleHeading] = useState(0);
  const [cameraHeading, setCameraHeading] = useState(0);
  // Navigasyon: kuzey yukarı / gidiş yönü yukarı ve yolculuk özeti (süre, gerçekte kat edilen yol).
  const [northUp, setNorthUp] = useState(false);
  const [trip, setTrip] = useState({ startedAt: 0, travelledMeters: 0 });
  const [cameraPitch, setCameraPitch] = useState(0);
  const [serviceKind, setServiceKind] = useState<ServiceKind>('fuel');
  const [serviceStops, setServiceStops] = useState<RoadService[]>([]);
  // Dokunulan yol üstü hizmetin kartı (durak ekle / buraya git / ara).
  const [serviceCard, setServiceCard] = useState<RoadService | null>(null);
  // Uygulama içi navigasyon
  const [navigating, setNavigating] = useState(false);
  const [following, setFollowing] = useState(true);
  const [rerouting, setRerouting] = useState(false);
  const [routeRevision, setRouteRevision] = useState(0);
  // Navigasyon oturumu (src/routing/session.ts): oturtma, rotadan çıkış, yeniden rota, varış, radar, daha hızlı yol.
  const sessionRef = useRef<NavigationSession | null>(null);
  const sessionRevision = useRef(0);
  const [navCamera, setNavCamera] = useState<SessionState['camera']>();
  // Rotadaki bütün radarlar (navigasyon ekranının "önündeki yol" şeridi).
  const [routeCameras, setRouteCameras] = useState<AheadCamera[]>([]);
  // Rota üstündeki trafik ışıkları (araç/bisiklet navigasyonu; services/trafficSignals).
  const [routeSignals, setRouteSignals] = useState<TrafficSignal[]>([]);
  const [fasterRoute, setFasterRoute] = useState<SessionState['fasterRoute']>();
  const [progress, setProgress] = useState<NavProgress | null>(null);
  const [userFix, setUserFix] = useState<{ speed?: number; heading?: number; accuracy?: number; at: number }>();
  const lastFollowCamera = useRef<{ point: GeoPoint; heading: number; zoom: number } | undefined>(undefined);
  const progressRef = useRef<NavProgress | null>(null);
  progressRef.current = progress;
  const arrivedOnce = useRef(false);
  const navigatingRef = useRef(false);
  navigatingRef.current = navigating;
  const [activeIndex, setActiveIndex] = useState(0);
  const [routeBusy, setRouteBusy] = useState(false);
  const [moreRoutesBusy, setMoreRoutesBusy] = useState(false);
  // Alternatif yolların adı ve ücret bilgisi ayrı tutulur: mevcut rota nesnesi değişmez, ona bağlı
  // hizmet/seyir noktası yüklemeleri baştan başlamaz.
  const [routeMeta, setRouteMeta] = useState<Record<string, { label: string; hasToll?: boolean }>>({});
  const [routeError, setRouteError] = useState('');
  const [showSteps, setShowSteps] = useState(false);
  const [stepLimit, setStepLimit] = useState(12);
  const [recalcRequest, setRecalcRequest] = useState(0);
  const [corridor, setCorridor] = useState<{ routeId: string; places: Place[]; status: 'loading' | 'ready' | 'error' } | null>(null);

  const mapsKeys = Constants.expoConfig?.extra?.googleMaps as { iosEnabled?: boolean; androidEnabled?: boolean } | undefined;
  const apple = Platform.OS === 'ios' && mapProvider === 'apple';
  const expoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  const openTiles = Platform.OS === 'android' && !mapsKeys?.androidEnabled && !expoGo;
  const google = Platform.OS === 'android' ? !openTiles : Boolean(mapProvider === 'google' && mapsKeys?.iosEnabled && !expoGo);
  const provider = google ? PROVIDER_GOOGLE : undefined;
  // Kendi harita (MapLibre, WebView) ya da Android'de anahtarsız Leaflet: ikisi de "web" yüzeyi (konum ayrı izlenir).
  const veyora = mapType === 'veyora';
  const webMap = openTiles || veyora;
  setSnapshotMarkers(google);
  // Navigasyon dışında konum olayları seyreltilir: Apple haritası dururken bile sık konum gönderir ve her olay
  // bu büyük ekranı baştan çizdiriyordu. Yalnızca 15 m'den fazla hareket ya da 4 sn'de bir güncelle.
  const lastAcceptedFix = useRef<{ point: GeoPoint; at: number } | null>(null);
  function receiveMapLocation(coordinate?: GeoPoint & { speed?: number | null; accuracy?: number | null; heading?: number | null }) {
    if (!coordinate || !isUsableFix(coordinate)) return;
    const point = { latitude: coordinate.latitude, longitude: coordinate.longitude };
    const now = Date.now();
    const last = lastAcceptedFix.current;
    if (!navigatingRef.current && !pendingLocate.current && last && now - last.at < 4_000 && distanceMeters(last.point, point) < 15) return;
    lastAcceptedFix.current = { point, at: now };
    const accuracy = coordinate.accuracy ?? undefined;
    const speed = coordinate.speed ?? undefined;
    const heading = coordinate.heading ?? undefined;
    setUserPoint(point);
    reportLocation({ ...point, accuracy, speed, heading });
    setUserFix({ speed, heading, accuracy, at: Date.now() });
    if (pendingLocate.current) {
      pendingLocate.current = false;
      center({ ...point, latitudeDelta: 0.04, longitudeDelta: 0.04 });
    }
  }

  const locationHandler = useRef(receiveMapLocation);
  locationHandler.current = receiveMapLocation;
  // Konum akışı: OpenStreetMap yüzeyinde her zaman, Apple/Google haritada navigasyon boyunca doğrudan konum servisinden.
  // Navigasyonda harita bileşeninin konum olayları kullanılmaz: iOS araç dururken olay göndermiyor, kırmızı ışıkta
  // 15 sn beklemek "GPS sinyali zayıf" uyarısına yol açıyordu; iki kaynak birden de konumları sırasız getiriyordu.
  const navWatch = useRef(false);
  useEffect(() => {
    if (!(webMap || navigating) || !showsUser || !focused) return;
    let active = true;
    let subscription: LocationSubscription | undefined;
    void watchPositionAsync(
      navigating ? { accuracy: Accuracy.BestForNavigation, timeInterval: 1_000, distanceInterval: 0 }
        : { accuracy: Accuracy.Balanced, timeInterval: 5_000, distanceInterval: 8 },
      ({ coords }) => { if (active) locationHandler.current(coords); },
    ).then((watcher) => {
      if (active) { subscription = watcher; navWatch.current = navigating; } else watcher.remove();
    }).catch(() => undefined);
    return () => { active = false; navWatch.current = false; subscription?.remove(); };
  }, [webMap, showsUser, focused, navigating]);

  const mapLabel = veyora ? 'Veyora' : openTiles ? 'OpenStreetMap' : google ? 'Google Maps' : 'Apple Maps';
  const zoomedOut = viewport.latitudeDelta > 3.6 || viewport.longitudeDelta > 5;
  // Alt dok (sekme çubuğu + arama + çipler) ve onun üstündeki kart/panel: dok toplanınca kartlar da aşağı iner.
  const dockBottom = Math.max(insets.bottom - 8, 10);
  const bottomOffset = dockBottom + dockHeight(tabCompact, scope === 'Keşif') + 12;
  const darkMap = (!openTiles && (mapType === 'hybrid' || mapType === 'satellite')) || (!openTiles && navigating && isNightDriving(new Date(), userPoint ?? regionPoint));
  // Apple Haritalar: klasik renkli "Standart" stil ("Sade" soluk stili kaldırıldı), uydu ve uydu + yollar.
  const layers = openTiles ? (['veyora', 'standard'] as const) : google ? (['veyora', 'standard', 'hybrid', 'satellite', 'terrain'] as const)
    : (['veyora', 'standard', 'hybrid', 'satellite'] as const);
  const layerNames = { veyora: 'Veyora', standard: google ? 'Google' : openTiles ? 'OSM' : 'Apple', vivid: 'Standart', hybrid: 'Uydu + yollar', satellite: 'Uydu', terrain: 'Arazi' } as const;
  const appleMap = !google && !openTiles;
  const nativeMapType = google ? (mapType === 'vivid' || mapType === 'veyora' ? 'standard' : mapType)
    : mapType === 'vivid' || mapType === 'terrain' || mapType === 'veyora' ? 'standard' : mapType;
  // Apple'ın kendi yer simgeleri: gezgine ilgisizleri (banka, mağaza…) gizle; navigasyonda yalnızca yolda işe yarayanlar.
  const poiFilter = navigating ? navigationPoi : scope === 'Rota' ? routePoi : explorePoi;
  const anyOverlay = overlays.trails || overlays.cycling || overlays.lodging || overlays.traffic;

  // Yaklaşık konumlar doğrulandıkça (services/coordinateRefine) işaretler gerçek yerine kayar.
  const [refinedTick, setRefinedTick] = useState(0);
  useEffect(() => {
    void loadCoordinateRefinements();
    return onCoordinatesRefined(() => setRefinedTick((value) => value + 1));
  }, []);
  const places = useMemo(() => [...new Map([...seedPlaces, ...userPlaces, ...catalogPlaces, ...fetched].map((place) => [place.id, place])).values()],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userPlaces, catalogPlaces, fetched, coordsVersion, refinedTick]);

  const searchablePlaces = useMemo(() => [...new Map([...catalogPlaces, ...fetched, ...userPlaces]
    .map((place) => [place.id, place])).values()], [catalogPlaces, fetched, userPlaces]);

  // Otomatik check-in: harita açıkken bir yerin 120 m yakınında ~1,5 dk kalınca "gittim" olarak eklenir;
  // yoldan geçerken eklenmez. Bulunduğun şehirler de (her ~5 km'de bir nokta) pasaportuna işlenir.
  const dwell = useRef<{ id: string; since: number } | null>(null);
  const lastTravelPoint = useRef<GeoPoint | null>(null);
  const [dwellTick, setDwellTick] = useState(0);
  // Kullanıcı yerinde dururken konum olayı gelmeyebilir; 30 sn'de bir yeniden değerlendir.
  useEffect(() => {
    if (!autoCheckIn || !showsUser || !focused) return undefined;
    const timer = setInterval(() => { if (dwell.current) setDwellTick((value) => value + 1); }, 30_000);
    return () => clearInterval(timer);
  }, [autoCheckIn, showsUser, focused]);
  useEffect(() => {
    if (!autoCheckIn || !userPoint) return;
    if (!lastTravelPoint.current || distanceMeters(lastTravelPoint.current, userPoint) > 5_000) {
      lastTravelPoint.current = userPoint;
      importTravel([{ latitude: Number(userPoint.latitude.toFixed(4)), longitude: Number(userPoint.longitude.toFixed(4)), at: new Date().toISOString() }], []);
    }
    let nearest: { place: Place; distance: number } | null = null;
    const visited = new Set(visitedPlaceIds);
    // ~0,002° ≈ 200 m: uzaktaki yerlere pahalı mesafe hesabı yapma.
    const latSpan = 0.002;
    const lonSpan = 0.002 / Math.max(0.2, Math.cos((userPoint.latitude * Math.PI) / 180));
    for (const place of places) {
      if (place.id.startsWith('g-') || visited.has(place.id)) continue;
      const point = getPlaceCoordinates(place);
      if (!point || Math.abs(point.latitude - userPoint.latitude) > latSpan || Math.abs(point.longitude - userPoint.longitude) > lonSpan) continue;
      const distance = distanceMeters(point, userPoint);
      if (distance <= 120 && (!nearest || distance < nearest.distance)) nearest = { place, distance };
    }
    if (!nearest) { dwell.current = null; return; }
    const now = Date.now();
    if (dwell.current?.id !== nearest.place.id) { dwell.current = { id: nearest.place.id, since: now }; return; }
    if (now - dwell.current.since < 90_000) return;
    const place = nearest.place;
    dwell.current = null;
    registerPlaces([place]);
    celebrateRef.current(place);
    markVisited(place.id);
    showUndo(place.name + ' pasaportuna eklendi', () => undoVisited(place.id));
  }, [userPoint, dwellTick, autoCheckIn, places, visitedPlaceIds, importTravel, markVisited, registerPlaces, showUndo, undoVisited]);
  const plannedStops = plannedPlaceIds.flatMap((id) => {
    const place = places.find((item) => item.id === id);
    const point = place && getPlaceCoordinates(place);
    return place && point ? [{ place, point }] : [];
  });
  // ROTA DOLANMASI DÜZELTMESİ: uygulamanın başka yerlerinde "plana eklenen" yerler eskiden HER rotaya ara durak olarak
  // giriyordu. "Yol tarifi" dediğin 15 km'lik yol, unuttuğun duraklardan geçip 54 km'ye çıkıyordu. Artık planlı duraklar
  // yalnızca rota planı açıldığında ya da panelde "Rotaya ekle" denince kullanılır; normal yol tarifi doğrudan A → B.
  const [useStops, setUseStops] = useState(false);
  // "Bugün ne gezeyim" planının ara durakları: kullanıcının kalıcı planına (plannedPlaceIds) dokunmadan rotaya girer.
  const [dayStops, setDayStops] = useState<Place[]>([]);
  const [dayPlanOpen, setDayPlanOpen] = useState(false);
  const dayStopPoints = useMemo(() => dayStops.flatMap((place) => {
    const point = getPlaceCoordinates(place);
    return point ? [{ place, point }] : [];
  }), [dayStops]);
  const stops = dayStopPoints.length ? dayStopPoints : useStops ? plannedStops : [];
  const lastTripKey = useRef('');

  /**
   * Seçili filtreye uyan ve görünür alandaki yerler.
   *  - markers: listeler ve sayaç için (yoğun: 260, sade: 120), harita merkezine yakınlığa göre sıralı.
   *  - pins: haritaya çizilen işaretler. Ekrana EŞİT yayılmış ve önem sırasına göre seçilir. Eskiden merkeze en yakın
   *    60 yer çiziliyordu: ekran kenarları boş kalıyor, harita kaydırıldıkça işaretler kaybolup beliriyordu ve
   *    "yoğun gösterim" ayarı hiçbir şeyi değiştirmiyordu.
   */
  // iOS'ta her işaret canlı bir görünüm (bkz. AdaptiveMarker): sayı Android'den düşük tutulur.
  const pinLimit = Platform.OS === 'ios' ? (dense ? 70 : 40) : (dense ? 100 : 50);
  const { markers, pins: spreadPins, visible: visibleAll, priority: pinPriority } = useMemo(() => {
    const pool = filter === 'Kaydedilen' || filter === 'Gittiğim' ? places
      : [...new Map([...seedPlaces, ...userPlaces, ...fetched, ...(selected ? [selected] : [])].map((place) => [place.id, place])).values()];
    const center = { latitude: viewport.latitude, longitude: viewport.longitude };
    const visible = pool.flatMap((place): Array<{ place: Place; point: GeoPoint; distance: number }> => {
      if (filter === 'Tarih' && place.category !== 'Tarih' && place.category !== 'Mimari miras') return [];
      if (filter === 'Doğa' && place.category !== 'Doğa' && place.category !== 'Yürüyüş') return [];
      if (filter === 'Manzara' && place.category !== 'Manzara') return [];
      if (filter === 'Az bilinen' && !place.lesserKnown) return [];
      if (filter === 'Kaydedilen' && !savedPlaceIds.includes(place.id)) return [];
      if (filter === 'Gittiğim' && !visitedPlaceIds.includes(place.id)) return [];
      if (filter === 'Notlarım' && !place.author) return [];
      if (filter === 'İbadet' && !isReligious(place)) return [];
      if ((filter === 'Tümü' || filter === 'Tarih' || filter === 'Az bilinen') && place.id !== selected?.id && isReligious(place) && !isFamous(place)
        && !savedPlaceIds.includes(place.id) && !visitedPlaceIds.includes(place.id)) return [];
      const point = getPlaceCoordinates(place);
      return point && inViewport(point, viewport) ? [{ place, point, distance: distanceMeters(center, point) }] : [];
    });
    const saved = new Set(savedPlaceIds);
    const visited = new Set(visitedPlaceIds);
    // Önem sırası: seçili > kaydedilen/gidilen > UNESCO > tescilli/bilinen > seyir noktası > diğerleri; sınıf içinde tanınırlık
    // (Vikipedi bağlantı sayısı) öne alır. İbadet yerleri aynı hücrede ancak belirgin şekilde daha tanınmışsa öne geçer:
    // eskiden Sultanahmet'te 70 işaretin 26'sı sıradan cami/mescitti, müzeler ve saraylar arkada kalıyordu.
    const priority = (place: Place) => {
      const base = place.id === selected?.id ? 0 : saved.has(place.id) || visited.has(place.id) || place.author ? 1
        : place.details?.unesco ? 2 : place.details?.heritageRef || (place.kind === 'Bilinen tarihî yer' && !place.lesserKnown) ? 3
          : place.kind === 'Gizli seyir noktası' ? 4 : place.lesserKnown ? 6 : 5;
      if (base <= 1) return base;
      const fame = Math.min(1, Math.log2(1 + (place.details?.sitelinks ?? 0)) / 7);
      return base - fame * 1.5 + (worshipLabel.test(place.typeLabel ?? '') ? 0.9 * (1 - fame) : 0);
    };
    // Uzaktan bakışta (kümeler) hepsi sayılır; yakında ızgarayla seçilir.
    if (zoomedOut) return { markers: visible, pins: visible, visible, priority };
    // Izgara hücreleri sabit (kaydırınca kaymaz), hücre içinde önem sırası: küçük kaydırmalarda aynı işaretler kalır.
    // Ardından ekranda birbirine binenler ayıklanır (önemlisi kalır): uzaklaşınca simgeler iç içe giriyordu.
    const spread = declutter(pickSpread<(typeof visible)[number]>(visible, viewport, pinLimit * 2, priority), viewport, screenWidth, screenHeight, PIN_BOX)
      .slice(0, pinLimit);
    const listed = pickSpread<(typeof visible)[number]>(visible, viewport, dense ? 260 : 120, priority).sort((a, b) => a.distance - b.distance);
    return { markers: listed, pins: spread, visible, priority };
  }, [places, userPlaces, fetched, selected, viewport, filter, savedPlaceIds, visitedPlaceIds, dense, zoomedOut, pinLimit, screenWidth, screenHeight]);

  // SABİT İŞARETLER (kasma düzeltmesi): yeni yerler geldikçe ya da harita biraz kayınca önem dağılımı değişiyor ve
  // ekrandaki işaretlerin bir kısmı kaybolup başka yerde beliriyordu ("karışık yükleniyor"). Her değişim iOS'ta yerel
  // görünümün baştan kurulması demek. Şimdi ekranda kalan işaretler korunur; boş yer olursa en önemliler eklenir,
  // daha önemli yerler geldiyse bir seferde en çok 12 işaret değiştirilir.
  // ÇAKIŞMA (1 Aralık 2026): eski işaretler de ekran kutusu denetiminden geçer. Uzaklaşınca birbirine yaklaşan eski
  // işaretlerden önemli olan kalır, binenler düşer; yakınlaşınca açılan yerlere yenileri gelir.
  const previousPins = useRef<string[]>([]);
  const pins = useMemo(() => {
    if (zoomedOut) return spreadPins;
    const byId = new Map(visibleAll.map((item) => [item.place.id, item]));
    const targetIds = new Set(spreadPins.map(({ place }) => place.id));
    const collider = createCollider(viewport, screenWidth, screenHeight, PIN_BOX, PIN_BOX);
    // 1) Ekranda kalan eski işaretler, önem sırasıyla (hedefte olanlar önce), birbirine binmiyorsa.
    const previous = previousPins.current.flatMap((id) => { const item = byId.get(id); return item ? [item] : []; })
      .sort((a, b) => Number(!targetIds.has(a.place.id)) - Number(!targetIds.has(b.place.id)) || pinPriority(a.place) - pinPriority(b.place));
    const result: typeof spreadPins = [];
    for (const item of previous) {
      if (result.length >= pinLimit) break;
      if (collider.tryAdd(item.place.id, item.point)) result.push(item);
    }
    // 2) Boş yerlere yeni hedef işaretler.
    const shown = new Set(result.map(({ place }) => place.id));
    const left: typeof spreadPins = [];
    for (const item of spreadPins) {
      if (shown.has(item.place.id)) continue;
      if (result.length < pinLimit && collider.tryAdd(item.place.id, item.point)) { result.push(item); shown.add(item.place.id); } else left.push(item);
    }
    // 3) Değiştirme yalnız gelen yer GERÇEKTEN daha önemliyse (ör. sonradan gelen UNESCO/bilinen yer, az bilinen bir
    // kaydın yerine). Eşit önemdeki yerleri değiştirmek yalnız görüntüyü karıştırıyordu. Bir seferde en çok 12.
    let swaps = 0;
    for (const item of left.sort((a, b) => pinPriority(a.place) - pinPriority(b.place))) {
      if (swaps >= 12) break;
      const rank = pinPriority(item.place);
      const blockers = collider.colliding(item.point);
      const blockerItems = blockers.length ? result.filter(({ place }) => blockers.includes(place.id))
        : result.length >= pinLimit ? result.filter(({ place }) => !targetIds.has(place.id)).sort((a, b) => pinPriority(b.place) - pinPriority(a.place)).slice(0, 1) : [];
      if (!blockerItems.length || blockerItems.some(({ place }) => pinPriority(place) <= rank)) continue;
      for (const old of blockerItems) {
        collider.remove(old.place.id);
        result.splice(result.indexOf(old), 1);
      }
      collider.add(item.place.id, item.point);
      result.push(item);
      swaps += 1;
    }
    previousPins.current = result.map(({ place }) => place.id);
    return result;
  }, [spreadPins, visibleAll, zoomedOut, pinLimit, pinPriority, viewport, screenWidth, screenHeight]);
  // Uzaktan bakışta kümeler; ekranda birbirine yakın balonlar birleşir.
  const clusters = useMemo(() => zoomedOut ? mergeClusters(clusterPlaces(markers, viewport), viewport, screenWidth, screenHeight) : [],
    [zoomedOut, markers, viewport, screenWidth, screenHeight]);
  const clusterKey = clusters.map((cluster) => cluster.id + ':' + cluster.count).join('|');

  const current = routes[activeIndex];
  // Gece navigasyonunda Apple haritası koyu temaya geçer (göz yormasın).
  const nightNavigation = navigating && isNightDriving(new Date(), userPoint ?? current?.coordinates[0] ?? regionPoint);
  // Araç navigasyonunda rota Yandex Navigator'daki gibi parlak yeşil (koyu haritada en iyi seçilen renk); planlamada marka moru.
  const routeTone = navigating && routePreferences.mode === 'Araç' ? NAV_ROUTE_GREEN : routePreferences.mode === 'Araç' ? colors.green : routePreferences.mode === 'Bisiklet' ? colors.coral : routePreferences.mode === 'Yaya' ? colors.blue : '#B5522F';
  const routeDash = routePreferences.mode === 'Araç' || routePreferences.mode === 'Bisiklet' ? undefined : routePreferences.mode === 'Yaya' ? [2, 8] : [10, 6];
  const routeMarkerKey = plannedPlaceIds.join('|') + ':' + (current?.id ?? '') + ':' + scope;
  const currentKey = current ? [current.id, current.coordinates.length, current.coordinates[0]?.latitude,
    current.coordinates[0]?.longitude, current.coordinates.at(-1)?.latitude, current.coordinates.at(-1)?.longitude].join(':') : '';
  const corridorPlaces = corridor?.routeId === currentKey ? corridor.places : noCorridorPlaces;
  const suggestions = useMemo(() => current && routePreferences.scenic && !navigating && scope === 'Rota'
    ? stopsAlongRoute(current.coordinates, [...places, ...corridorPlaces], new Set(plannedPlaceIds)) : [],
    [current, routePreferences.scenic, places, corridorPlaces, plannedPlaceIds, navigating, scope]);

  // Rota hesaplanınca yol boyunca (iki yanda ~1,5 km) seyir noktası, şelale, kale, ören yeri ve müze ara.
  useEffect(() => {
    if (!current || !routePreferences.scenic || navigating || !focused || scope !== 'Rota') return;
    const controller = new AbortController();
    setCorridor({ routeId: currentKey, places: [], status: 'loading' });
    let latest: Place[] = [];
    getScenicAlongRoute(current.coordinates, controller.signal, (partial) => {
      // Parça parça gelir: önce rotanın başındaki yerler görünür.
      if (controller.signal.aborted || partial.length === latest.length) return;
      latest = partial;
      setCorridor({ routeId: currentKey, places: partial, status: 'loading' });
    }).then((found) => {
      if (controller.signal.aborted) return;
      registerPlaces(found);
      setCorridor({ routeId: currentKey, places: found, status: 'ready' });
    }).catch(() => { if (!controller.signal.aborted) setCorridor({ routeId: currentKey, places: latest, status: latest.length ? 'ready' : 'error' }); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, currentKey, routePreferences.scenic, navigating, focused, scope]);
  const corridorStatus = corridor?.routeId === currentKey ? corridor.status : undefined;

  // Küme ve rota işaretleri: yalnızca içerikleri değişince kısa süre yeniden çizilir.
  useEffect(() => {
    setTrackMarkers(true);
    const timer = setTimeout(() => setTrackMarkers(false), 500);
    return () => clearTimeout(timer);
  }, [clusterKey, routeMarkerKey]);

  function center(target: Region) {
    setPendingCamera(target);
    if (mapReady.current) map.current?.animateToRegion(target, 420);
  }

  function panTo(point: GeoPoint) {
    if (mapReady.current) map.current?.animateCamera({ center: point }, { duration: 380 });
  }

  function select(place: Place | null, options: { pan?: boolean; zoom?: boolean } = {}) {
    setSelected(place);
    if (!place) return;
    setFocusedId(place.id);
    haptics.selection();
    const point = getPlaceCoordinates(place);
    if (!point) return;
    if (options.zoom) center({ ...point, latitudeDelta: 0.06, longitudeDelta: 0.06 });
    else if (options.pan) panTo(point);
  }

  function clearRoute() {
    if (navigatingRef.current) {
      navigatingRef.current = false;
      setNavigating(false);
      setProgress(null);
    }
    endSession();
    routeTask.current?.abort();
    routeTask.current = null;
    setRoutes([]);
    setRouteMeta({});
    setRouteBusy(false);
    setRouteError('');
    setShowSteps(false);
    setStepLimit(12);
  }

  // Bölge değişince haritayı oraya taşı. Aynı bölgede küçük nokta güncellemeleri (Yakınında modu) ve
  // navigasyon/rota sırasında kamera zıplamasın.
  const lastRegion = useRef({ name: region, point: regionPoint });
  useEffect(() => {
    const previous = lastRegion.current;
    lastRegion.current = { name: region, point: regionPoint };
    const minor = previous.name === region && distanceMeters(previous.point, regionPoint) < 15_000;
    if (navigatingRef.current || (minor && previous.point !== regionPoint) || (scope === 'Rota' && routes.length)) return;
    center(regionCamera(region, regionPoint));
    setSelected(null);
    if (!origin.point && !origin.name && region !== 'Türkiye' && region !== 'Tüm dünya') setOrigin({ name: region, point: regionPoint });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region, regionPoint]);

  // Uygulamanın her yerindeki "Yol tarifi" buraya gelir: rota Google/Apple Haritalar'da değil, burada hesaplanır.
  function routeInApp(target: { name: string; point: GeoPoint }) {
    if (navigatingRef.current) return;
    // Yol tarifi = doğrudan A → B: planlı duraklar, eski yol üstü durakları ve eski alternatif seçimi taşınmaz.
    setUseStops(false);
    setDayStops([]);
    setServiceStops([]);
    preferredAlternative.current = 0;
    setSelected(null);
    setFixing(null);
    setOrigin(currentEndpoint);
    setDestination({ name: target.name, point: target.point });
    setScope('Rota');
    setPanelOpen(true);
    setRecalcRequest((value) => value + 1);
  }

  useEffect(() => {
    const target = route.params?.directionsTo;
    if (!focused || !target) return;
    navigation.setParams({ directionsTo: undefined, focusPlace: undefined, focusRequest: undefined });
    routeInApp({ name: target.name, point: { latitude: target.latitude, longitude: target.longitude } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, route.params?.directionsTo]);

  useEffect(() => {
    const place = route.params?.focusPlace;
    const point = place && getPlaceCoordinates(place);
    if (!focused || !place || !point) return;
    setScope('Keşif');
    setFilter('Tümü');
    setSelected(place);
    center({ ...point, latitudeDelta: 0.06, longitudeDelta: 0.06 });
    navigation.setParams({ focusPlace: undefined, focusRequest: undefined });
  }, [focused, route.params, navigation]);

  useEffect(() => {
    if (!focused || !routeRequest.version || handledRoute.current === routeRequest.version) return;
    handledRoute.current = routeRequest.version;
    clearRoute();
    const savedRoute = routeRequest.saved;
    const preset = routeExamples.find((item) => item.id === routeRequest.presetId);
    preferredAlternative.current = savedRoute?.alternativeIndex ?? 0;
    // Rota planı / kayıtlı rota açıldı: duraklar bilinçli olarak bu rotanın parçası.
    setUseStops(true);
    setDayStops([]);
    if (savedRoute) {
      setOrigin({ name: savedRoute.origin, point: savedRoute.originPoint });
      setDestination({ name: savedRoute.destination, point: savedRoute.destinationPoint });
      if (savedRoute.stops) {
        registerPlaces(savedRoute.stops);
        setPlannedPlaceIds(savedRoute.stops.map((place) => place.id));
      } else setPlannedPlaceIds([]);
      setRoutePreferences({ mode: savedRoute.mode, avoidTolls: savedRoute.avoidTolls ?? false, scenic: savedRoute.scenic ?? true });
    } else {
      setOrigin(preset ? { name: preset.origin } : currentEndpoint);
      setDestination(preset ? { name: preset.destination } : emptyEndpoint);
    }
    setScope('Rota');
    setSelected(null);
    setPanelOpen(true);
  }, [focused, routeRequest, region, regionPoint, registerPlaces, setPlannedPlaceIds, setRoutePreferences]);

  // Taranan yerler birikir: haritayı kaydırınca önceki alanın yerleri kaybolmaz. En fazla 1500 yer tutulur.
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  // KASMA DÜZELTMESİ (1 Aralık): tarama sırasında kaynaklar her 350 ms'de bütün listeyi yeniden veriyor ve birleştirme
  // aynı yer için her seferinde YENİ nesne üretiyordu. Durum her seferinde "değişti" sayılıp koca ekran, işaret seçimi ve
  // bütün işaretler baştan hesaplanıyordu (yeni yer gelmese bile). Şimdi:
  //  - içeriği aynı olan yerin eski nesnesi korunur (gerçek değişiklik yoksa durum hiç değişmez),
  //  - gelenler bir tamponda toplanır, haritaya en sık ~1 sn'de bir işlenir (ilk parti hemen).
  const pendingFetched = useRef<Map<string, Place>>(new Map());
  const fetchedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFetchedFlush = useRef(0);
  useEffect(() => () => { if (fetchedTimer.current) clearTimeout(fetchedTimer.current); }, []);
  const flushFetched = useCallback(() => {
    fetchedTimer.current = null;
    lastFetchedFlush.current = Date.now();
    const items = Array.from(pendingFetched.current.values());
    pendingFetched.current = new Map();
    if (!items.length) return;
    setFetched((previous: Place[]) => {
      const byId = new Map<string, Place>(previous.map((place): [string, Place] => [place.id, place]));
      let changed = false;
      for (const place of items) {
        const old = byId.get(place.id);
        if (old === place || (old && samePlaceContent(old, place))) continue;
        byId.set(place.id, place);
        changed = true;
      }
      // Tarama aynı kayıtları tekrar tekrar verir (gömülü veri, önbellekten gelen karolar): hiçbir şey değişmediyse
      // durumu değiştirme, koca harita ekranı boşuna yeniden çizilmesin.
      if (!changed) return previous;
      // Aynı yerin başka kaynaktaki (çoğu zaman şehir merkezine yapışmış) kopyası, kesin konumlu kayıt gelince atılır.
      let next = collapseTwins(Array.from(byId.values()));
      if (next.length > 1500) {
        const center = viewportRef.current;
        next = next.map((place) => {
          const point = getPlaceCoordinates(place);
          return { place, distance: point ? distanceMeters(center, point) : Number.MAX_VALUE };
        }).sort((a, b) => a.distance - b.distance).slice(0, 1500).map(({ place }) => place);
      }
      return next;
    });
  }, []);
  const addFetched = useCallback((items: Place[]) => {
    if (!items.length) return;
    for (const place of items) pendingFetched.current.set(place.id, place);
    if (fetchedTimer.current) return;
    const wait = Math.max(0, 1_000 - (Date.now() - lastFetchedFlush.current));
    fetchedTimer.current = setTimeout(flushFetched, wait);
  }, [flushFetched]);
  // Açılışta: daha önce taranmış bölgelerin yerleri cihaz önbelleğinden anında haritaya düşer (ağı beklemeden).
  // (Eskiden burada bütün bölge önbelleği okunuyordu — telefonda 4–6 sn donma. Yerler artık gömülü setten ve karo
  // önbelleğinden anında geliyor; bkz. services/placeCache.pruneMapRegionCache.)
  // Google yerleri yalnızca Google haritasında gösterilebilir.
  useEffect(() => { if (!google) setFetched((previous) => previous.some((place) => place.id.startsWith('g-')) ? previous.filter((place) => !place.id.startsWith('g-')) : previous); }, [google]);

  const regionRef = useRef({ region, regionPoint });
  regionRef.current = { region, regionPoint };
  const loadStatus = useAreaLoader<Place[]>({
    enabled: focused && !zoomedOut,
    viewport,
    grow: 1.6,
    maxDelta: 3.6,
    resetKey: google ? 'google' : 'open',
    retryKey: refresh,
    delayMs: 300,
    // Karolar geldikçe yerler haritaya düşüyor; ilk ziyarette tüm karoların bitmesi biraz sürebilir.
    deadlineMs: 35_000,
    load: async (area, signal) => {
      const { region: name, regionPoint: point } = regionRef.current;
      const placeRegion = distanceMeters(area, point) <= 90_000 ? name : 'Harita keşfi';
      let osmOk = true;
      let osmSettled = false;
      let osmDone: (() => void) | undefined;
      const osmFinished = new Promise<void>((resolve) => { osmDone = resolve; });
      // 1) Gömülü Türkiye veri seti: ağ beklemeden, aynı anda haritaya düşer. OpenStreetMap sunucuları çökükken bile
      //    (bugün üçü de cevap vermiyordu) harita boş kalmaz.
      const offline = offlinePlacesIn(area, placeRegion);
      if (offline.length) addFetched(offline);
      let gotResults: (() => void) | undefined;
      const firstResults = new Promise<void>((resolve) => { gotResults = resolve; });
      if (offline.length) gotResults?.();
      // 2) Canlı kaynaklar üstüne ekler.
      const full = findNearbyPlaces(area, placeRegion, signal, {
        google: Boolean(google),
        // İlk cevap veren kaynağın sonuçları hemen haritaya düşer.
        onPartial: (partial) => { if (!signal.aborted) { addFetched(partial); if (partial.length) gotResults?.(); } },
        onSource: (source, ok) => { if (source === 'osm') { if (!ok) osmOk = false; osmSettled = true; osmDone?.(); } },
      });
      // Tarama durumu yavaş/çökük bir sunucuyu beklemesin: OpenStreetMap bittiğinde YA DA elde yer varsa 3 sn sonra
      // "bitti" sayılır. Geç gelen sonuçlar arka planda haritaya eklenmeye devam eder.
      const early = Promise.race([osmFinished, firstResults.then(() => new Promise<void>((resolve) => setTimeout(resolve, 3_000)))])
        .then(() => new Promise<null>((resolve) => setTimeout(() => resolve(null), 1_200)));
      const items = await Promise.race([full, early]);
      // (Tarama sonucu artık bölge önbelleğine yazılmıyor: 1.500 yerlik JSON her taramadan sonra JS'i 300–500 ms kilitliyordu;
      // OSM/Wikidata karoları zaten karo karo önbellekte.)
      if (items === null) {
        full.then((rest) => { if (!signal.aborted) { addFetched(rest); registerPlaces(rest); } }).catch(() => undefined);
        // OpenStreetMap düştüyse ve elde gömülü veri de yoksa diğer kaynakları bekle (hata ise yeniden denenir).
        if (!osmOk && !offline.length) await full;
      }
      // OpenStreetMap cevap vermediyse (ya da henüz bitmediyse) alan kısa süre sonra yeniden denenir;
      // biten karolar önbellekte olduğu için yeniden deneme yalnızca eksikleri ister.
      return { result: [...offline, ...(items ?? [])], ttlMs: osmOk && osmSettled ? 10 * 60 * 1000 : 60_000 };
    },
    onResult: (items) => { addFetched(items); registerPlaces(items); },
  });

  useEffect(() => {
    clearRoute();
  }, [origin, destination, routePreferences.mode, routePreferences.avoidTolls, plannedPlaceIds]);
  // Hizmet durakları (benzinlik, lokanta) bir rotaya özgü: başlangıç veya varış değişince temizlenir.
  useEffect(() => { setServiceStops([]); }, [origin, destination]);

  useEffect(() => () => routeTask.current?.abort(), []);

  // Rota üzerindeki öneriden durak eklenince rota silinip kalmasın, yeni durakla yeniden hesaplansın.
  useEffect(() => {
    if (recalcRequest) void calculate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recalcRequest]);

  useEffect(() => {
    if (!layerNotice) return;
    const timer = setTimeout(() => setLayerNotice(''), 1400);
    return () => clearTimeout(timer);
  }, [layerNotice]);

  const pathViewport = navigating && trailViewport ? trailViewport : viewport;
  const pathSpan = Math.max(pathViewport.latitudeDelta, pathViewport.longitudeDelta);
  const detailedPaths = pathSpan <= detailedTrailSpan;
  const pathsOn = focused && ((overlays.trails && pathSpan <= markedTrailSpan) || (overlays.cycling && detailedPaths));
  const pathKey = String(overlays.trails) + overlays.cycling + detailedPaths;
  const hasLivePaths = pathsOn && pathScan?.key === pathKey && containsArea(pathScan.area, pathViewport);
  const bundledPaths = useMemo(() => pathsOn && overlays.trails && !hasLivePaths ? catalogTrails(pathViewport) : [],
    [hasLivePaths, overlays.trails, pathViewport, pathsOn]);
  const visiblePaths = hasLivePaths ? pathScan.paths : bundledPaths;
  useEffect(() => {
    if (routePreferences.mode === 'Trekking') setOverlays((current) => current.trails ? current : { ...current, trails: true });
  }, [routePreferences.mode]);
  const pathStatus = useAreaLoader<MapPath[]>({
    enabled: pathsOn,
    viewport: pathViewport,
    grow: 1.5,
    maxDelta: detailedPaths ? detailedTrailSpan : markedTrailSpan,
    delayMs: 600,
    deadlineMs: 33_000,
    replayCached: true,
    retryKey: trailRetry,
    resetKey: pathKey,
    load: async (area, signal) => ({ result: await getPaths(area, { trails: overlays.trails, cycling: overlays.cycling }, signal) }),
    onResult: (paths, area) => setPathScan({ paths, area, key: pathKey }),
  });

  // Konaklama katmanı: oteller, pansiyonlar, hosteller, kamp alanları.
  const lodgingOn = focused && overlays.lodging && viewport.latitudeDelta <= 0.6;
  useEffect(() => { if (!lodgingOn) setLodging([]); }, [lodgingOn]);
  useAreaLoader<Place[]>({
    enabled: lodgingOn,
    viewport,
    grow: 1.5,
    maxDelta: 0.6,
    delayMs: 600,
    deadlineMs: 45_000,
    // Karolar geldikçe oteller haritaya düşer; hepsinin bitmesi beklenmez.
    load: async (area, signal) => ({ result: await getLodging(area, regionRef.current.region, signal, (partial) => {
      if (!signal.aborted) { setLodging(partial); registerPlaces(partial); }
    }) }),
    onResult: (found) => { setLodging(found); registerPlaces(found); },
  });

  // Çevrimdışı indirme (services/offlineArea.ts): ekrandaki bölgenin yer karoları + fotoğrafları.
  const [offlineJob, setOfflineJob] = useState<{ busy: boolean; text: string } | null>(null);
  const [offlineAreas, setOfflineAreas] = useState<OfflineArea[]>([]);
  const offlineTask = useRef<AbortController | null>(null);
  useEffect(() => { if (layersOpen) void listOfflineAreas().then(setOfflineAreas); }, [layersOpen]);
  useEffect(() => () => offlineTask.current?.abort(), []);

  function downloadVisibleArea() {
    if (offlineTask.current) {
      offlineTask.current.abort();
      offlineTask.current = null;
      setOfflineJob({ busy: false, text: 'İndirme durduruldu.' });
      return;
    }
    const span = Math.max(viewport.latitudeDelta, viewport.longitudeDelta);
    if (span > MAX_OFFLINE_SPAN) {
      haptics.warning();
      setOfflineJob({ busy: false, text: 'Bölge çok büyük: bir ilçe ya da şehir görünecek kadar yakınlaş.' });
      return;
    }
    haptics.medium();
    const center = { latitude: viewport.latitude, longitude: viewport.longitude };
    const name = nearestProvince(center)?.name ?? 'Harita bölgesi';
    const controller = new AbortController();
    offlineTask.current = controller;
    setOfflineJob({ busy: true, text: 'Hazırlanıyor…' });
    downloadArea(name, { ...center, latitudeDelta: viewport.latitudeDelta, longitudeDelta: viewport.longitudeDelta }, {
      signal: controller.signal,
      onProgress: ({ phase, done, total }) => {
        if (controller.signal.aborted || phase === 'done') return;
        setOfflineJob({ busy: true, text: (phase === 'places' ? 'Yerler iniyor' : 'Fotoğraflar iniyor') + ' · ' + done + '/' + total });
      },
    }).then((entry) => {
      if (controller.signal.aborted) return;
      haptics.success();
      setOfflineJob({ busy: false, text: entry.name + ' hazır: ' + entry.places + ' yer, ' + entry.photos + ' fotoğraf' });
      void listOfflineAreas().then(setOfflineAreas);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      haptics.error();
      setOfflineJob({ busy: false, text: error instanceof Error ? error.message : 'İndirilemedi. Tekrar dene.' });
    }).finally(() => { if (offlineTask.current === controller) offlineTask.current = null; });
  }

  function toggleOverlay(key: keyof typeof overlays) {
    haptics.selection();
    setOverlays((current) => ({ ...current, [key]: !current[key] }));
  }

  /** Konum izni: yoksa ister; kalıcı olarak reddedildiyse Ayarlar'a yönlendirir. */
  async function ensureLocationPermission() {
    try {
      const permission = await requestForegroundPermissionsAsync();
      if (permission.granted) return true;
      Alert.alert('Konum izni kapalı', 'Konumunu haritada göstermek ve oradan rota çizmek için Ayarlar’dan konum iznini aç.', [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Ayarları aç', onPress: () => { void Linking.openSettings().catch(() => undefined); } },
      ]);
    } catch { /* izin penceresi açılamadı */ }
    return false;
  }

  /** Hızlı konum: önce cihazın son bilinen konumu (anında), sonra kesin konum. */
  async function quickFix(maxAgeMs: number) {
    const last = await getLastKnownPositionAsync({ maxAge: maxAgeMs, requiredAccuracy: 500 }).catch(() => null);
    if (last && isUsableFix(last.coords)) return last.coords;
    const fresh = await Promise.race([
      getCurrentPositionAsync({ accuracy: Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 12_000)),
    ]).catch(() => null);
    return fresh && isUsableFix(fresh.coords) ? fresh.coords : null;
  }

  async function locateMe() {
    haptics.selection();
    if (userPoint) {
      center({ ...userPoint, latitudeDelta: 0.04, longitudeDelta: 0.04 });
      return;
    }
    if (!(await ensureLocationPermission())) return;
    pendingLocate.current = true;
    setShowsUser(true);
    // Haritanın kendi konum olayını beklemeden: son bilinen konuma hemen git; kesin konum gelince düzelir.
    const coords = await quickFix(10 * 60 * 1000);
    if (coords && pendingLocate.current) receiveMapLocation(coords);
  }

  function togglePitch() {
    haptics.selection();
    const next = !pitched;
    setPitched(next);
    map.current?.animateCamera({ pitch: next ? 60 : 0, heading: next ? 20 : 0 }, { duration: 500 });
  }

  function setEndpoint(field: Field, endpoint: Endpoint) {
    // Uçlar elle değişti: yeni bir yolculuk, gün planının durakları taşınmaz.
    setDayStops([]);
    if (field === 'origin') setOrigin(endpoint);
    else setDestination(endpoint);
    setSearchField(null);
  }

  /** Canlı konum: taze bir konum varsa onu, yoksa izin isteyip haritanın ilk konum olayını bekler. */
  async function currentPosition(signal?: AbortSignal): Promise<GeoPoint> {
    const known = getLastLocation();
    if (isFresh(known, 2 * 60 * 1000)) return { latitude: known.latitude, longitude: known.longitude };
    if (!(await ensureLocationPermission())) throw new Error('Mevcut konumdan rota için konum izni gerekli. Ayarlar’dan izin verebilir ya da başlangıcı elle seçebilirsin.');
    setShowsUser(true);
    // Doğrudan konum servisinden (2 dk'dan yeni son konum ya da kesin konum): haritanın olayını beklemez.
    const direct = await quickFix(2 * 60 * 1000);
    if (signal?.aborted) throw new Error('İptal edildi');
    if (direct) {
      reportLocation({ latitude: direct.latitude, longitude: direct.longitude, accuracy: direct.accuracy ?? undefined });
      return { latitude: direct.latitude, longitude: direct.longitude };
    }
    const requestedAt = Date.now();
    return new Promise<GeoPoint>((resolvePoint, reject) => {
      const timer = setTimeout(() => { unsubscribe(); reject(new Error('Konumun alınamadı. Konum servislerini açıp tekrar dene ya da başlangıcı elle seç.')); }, 15_000);
      const unsubscribe = subscribeLocation(() => {
        const fix = getLastLocation();
        if (fix && fix.at >= requestedAt - 1000) { clearTimeout(timer); unsubscribe(); resolvePoint({ latitude: fix.latitude, longitude: fix.longitude }); }
      });
      signal?.addEventListener('abort', () => { clearTimeout(timer); unsubscribe(); reject(new Error('İptal edildi')); });
    });
  }

  async function resolve(endpoint: Endpoint, signal: AbortSignal) {
    if (endpoint.current) return currentPosition(signal);
    if (endpoint.point) return endpoint.point;
    const key = normalizeSearch(endpoint.name);
    const local = searchLocations(endpoint.name).find((item) => normalizeSearch(item.name) === key || normalizeSearch(item.fullName) === key);
    if (local && local.kind === 'city') return local.point;
    const found = await searchGlobalLocations(endpoint.name, signal);
    if (!found[0]) throw new Error(endpoint.name + ' bulunamadı. Aramada bir sonuç seç.');
    return found[0].point;
  }

  /** Ara noktaları (kayıtlı duraklar + hizmet durakları) önceki rota boyunca sıraya koyar. */
  function orderedVia(previous?: CalculatedRoute) {
    const via: Array<{ point: GeoPoint; order: number }> = stops.map(({ point }, index) => ({ point, order: index }));
    for (const item of serviceStops) via.push({ point: item.point, order: Number.POSITIVE_INFINITY });
    if (!previous || previous.coordinates.length < 2 || !serviceStops.length) return via.map(({ point }) => point);
    const model = buildNav(previous);
    return via.map(({ point }) => ({ point, along: locate(model, point).along }))
      .sort((a, b) => a.along - b.along).map(({ point }) => point);
  }

  async function calculate() {
    const previous = current;
    clearRoute();
    if (!origin.name || !destination.name) {
      setRouteError('Başlangıç ve varış noktalarını seç.');
      return;
    }
    if (useStops && plannedStops.length !== plannedPlaceIds.length) {
      setRouteError('Bazı kayıtlı durakların konumu eksik. Eksik durakları çıkarıp yeniden dene.');
      return;
    }
    const controller = new AbortController();
    routeTask.current = controller;
    setRouteBusy(true);
    try {
      const start = await resolve(origin, controller.signal);
      const finish = await resolve(destination, controller.signal);
      if (!stops.length && distanceMeters(start, finish) < 10) throw new Error('Başlangıç ve varış birbirine çok yakın.');
      const via = orderedVia(previous);
      // Başka bir yolculukta seçilmiş "Alternatif 2" yeni yolculuğa taşınmasın: eskiden bir kez alternatife dokununca
      // sonraki BÜTÜN rotalarda en hızlı yol yerine o (çoğu zaman çok daha uzun) alternatif seçiliyordu.
      const tripKey = JSON.stringify([start, via, finish, routePreferences.mode, routePreferences.avoidTolls]);
      if (tripKey !== lastTripKey.current) { lastTripKey.current = tripKey; preferredAlternative.current = 0; }
      const results = await calculateRoutes([start, ...via, finish], routePreferences.mode, routePreferences.avoidTolls, controller.signal);
      if (controller.signal.aborted) return;
      resolvedEndpoints.current = { start, finish };
      const index = Math.min(preferredAlternative.current, results.length - 1);
      setRoutes(results);
      setActiveIndex(index);
      setSelected(null);
      fitRoute(results[index]);
      haptics.success();
      // Rota hemen görünür; alternatif yollar (Valhalla, ücretsiz yol) arka planda aranıp eklenir.
      if (!via.length && (routePreferences.mode === 'Araç' || routePreferences.mode === 'Bisiklet')) {
        setMoreRoutesBusy(true);
        findMoreRoutes([start, finish], routePreferences.mode, routePreferences.avoidTolls, results, controller.signal)
          .then((more) => {
            if (controller.signal.aborted || navigatingRef.current) return;
            setRouteMeta(Object.fromEntries(more.map((item) => [item.id, { label: item.label, hasToll: item.hasToll }])));
            // Var olan rotalar aynı nesne olarak kalır; yalnızca yeni yollar eklenir. Bu arada rota değiştiyse dokunma.
            setRoutes((existing) => (existing[0] === results[0]
              ? [...existing, ...more.filter((item) => !existing.some((route) => route.id === item.id))] : existing));
          })
          .catch(() => undefined)
          .finally(() => setMoreRoutesBusy(false));
      }
    } catch (error) {
      if (!controller.signal.aborted) haptics.error();
      if (!controller.signal.aborted) setRouteError(error instanceof Error && !/abort|network|servis yanıtı/i.test(error.message)
        ? error.message : 'Rota servisine ulaşılamadı. Tekrar deneyebilirsin.');
    } finally {
      if (routeTask.current === controller) {
        routeTask.current = null;
        setRouteBusy(false);
      }
    }
  }

  const resolvedEndpoints = useRef<{ start: GeoPoint; finish: GeoPoint } | null>(null);
  const points = current ? resolvedEndpoints.current : null;
  const currentId = current && points
    ? JSON.stringify([points.start, stops.map(({ point }) => point), points.finish, routePreferences.mode, routePreferences.avoidTolls, activeIndex]) : undefined;
  const isSaved = savedUserRoutes.some((item) => item.id === currentId);

  const vehicleKind: VehicleKind = routePreferences.mode === 'Araç' ? 'car' : routePreferences.mode === 'Bisiklet' ? 'bike' : routePreferences.mode === 'Trekking' ? 'hike' : 'walk';
  const routeKey = currentKey;
  const activeServiceKind = navigating ? navServiceKind ?? (routePreferences.mode === 'Araç' ? 'fuel' : 'food') : serviceKind;

  useEffect(() => { setServiceKind(routePreferences.mode === 'Araç' ? 'fuel' : 'food'); }, [routePreferences.mode]);
  // Yol üstü hizmetler: dört tür birlikte, rota başına bir kez yüklenir (sekme/panel değişince yeniden sorgu yok).
  // Navigasyonda bulunduğun yerden ileriye taranır; yeniden rota çıkınca eski noktalar yeni rotaya göre korunur.
  useEffect(() => {
    if (!current || routePreferences.mode === 'Trekking') {
      servicesRoute.current = undefined;
      servicesDone.current = false;
      setServices([]);
      setServicesStatus('idle');
      return;
    }
    if (servicesRoute.current !== current) {
      servicesRoute.current = current;
      servicesDone.current = false;
      const base = reprojectServices(servicesRef.current, current.coordinates);
      servicesRef.current = base;
      setServices(base);
    }
    if (!focused || scope !== 'Rota') return;
    if (servicesDone.current) {
      setServicesStatus('idle');
      return;
    }
    const controller = new AbortController();
    setServicesStatus('loading');
    const merge = (items: RoadService[]) => {
      if (!controller.signal.aborted) setServices((previous) => mergeServices(previous, items));
    };
    const fromAlong = navigatingRef.current ? progressRef.current?.along ?? 0 : 0;
    getRoadServices(current.coordinates, controller.signal, merge, fromAlong)
      .then((items) => {
        if (controller.signal.aborted) return;
        setServices((previous) => mergeServices(previous, items));
        servicesDone.current = true;
        setServicesStatus('idle');
      })
      .catch(() => { if (!controller.signal.aborted) setServicesStatus('error'); });
    return () => controller.abort();
  }, [current, focused, scope, routePreferences.mode, servicesRetry]);
  // Seçili türün bütün rota boyunca listesi (lezzette her 30 km'den en iyi 3'ü).
  const shownServices = useMemo(() => pickHighlights(services, serviceKind, 1000), [services, serviceKind]);
  // Haritada: ekrandaki noktaların hepsi + bütün rotaya yayılmış özet (eskiden yalnız ilk 25 nokta çiziliyordu).
  const mapServices = useMemo(() => servicesForMap(shownServices, viewport), [shownServices, viewport]);
  const [servicesExpanded, setServicesExpanded] = useState(false);
  useEffect(() => { setServicesExpanded(false); }, [serviceKind, currentKey]);

  // Yol üstündeki şehirler (internetsiz, uygulamadaki yerleşim kataloğundan).
  const routeTowns = useMemo(() => current && routePreferences.mode !== 'Trekking' && current.distanceMeters > 15_000 ? townsAlongRoute(current.coordinates) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [routeKey, routePreferences.mode]);
  // Yeni rota hesaplanınca panel orta boyda, üst kart tek satır açılır.
  useEffect(() => { if (routeKey) { setPanelOpen(true); setPanelTall(false); setEndpointsOpen(false); } }, [routeKey]);

  function showTown(town: RouteTown) {
    setOverlays((value) => (value.lodging ? value : { ...value, lodging: true }));
    setPanelOpen(false);
    center({ ...town.point, latitudeDelta: 0.07, longitudeDelta: 0.07 });
  }

  function showStay(place: Place) {
    const point = getPlaceCoordinates(place);
    if (!point) return;
    haptics.selection();
    registerPlaces([place]);
    setOverlays((value) => (value.lodging ? value : { ...value, lodging: true }));
    setPanelOpen(false);
    center({ ...point, latitudeDelta: 0.012, longitudeDelta: 0.012 });
  }

  function addStay(place: Place) {
    registerPlaces([place]);
    if (!plannedPlaceIds.includes(place.id)) {
      togglePlanned(place.id);
      setRecalcRequest((value) => value + 1);
      showUndo(place.name + ' rotaya durak olarak eklendi', () => { togglePlanned(place.id); setRecalcRequest((value) => value + 1); });
    }
  }

  function addServiceStop(item: RoadService) {
    if (serviceStops.some((stop) => stop.id === item.id)) return;
    haptics.light();
    setServiceStops((list) => [...list, item]);
    if (navigating) void sessionRef.current?.addStops([item.point]);
    else setRecalcRequest((value) => value + 1);
    showUndo(item.name + ' durak olarak eklendi', () => { setServiceStops((list) => list.filter((stop) => stop.id !== item.id)); if (!navigating) setRecalcRequest((value) => value + 1); });
  }

  // Navigasyon başlayınca/bitince açık hizmet kartı kapanır.
  useEffect(() => { setServiceCard(null); }, [navigating]);

  function focusService(item: RoadService) {
    haptics.selection();
    setServiceCard(item);
    if (navigating) setFollowing(false);
    center({ ...item.point, latitudeDelta: 0.01, longitudeDelta: 0.01 });
  }

  // ---- Uygulama içi navigasyon
  const navModel = useMemo(() => (current && navigating ? buildNav(current) : null), [current, navigating]);
  // Çizim için sadeleştirilmiş çizgiler (navigasyon hesapları tam geometriyle yapılır): harita hafifler.
  const overviewLines = useMemo(() => new Map(routes.map((item) => [item.id, simplifyForDisplay(item.coordinates)])), [routes]);
  const navLine = useMemo(() => (current && navigating ? simplifyForDisplay(current.coordinates, 3) : null), [current, navigating]);
  const routeSplit = navigating && progress ? progress.segment : 0;
  const routeLines = useMemo(() => {
    const overview = current ? overviewLines.get(current.id)?.points ?? current.coordinates : [];
    if (!navLine || !progress || routeSplit <= 0) return { casing: overview, remaining: navLine?.points ?? overview, travelled: [] as GeoPoint[] };
    const split = splitDisplayLine(navLine, routeSplit, progress.offset < 40 ? progress.snapped : undefined);
    return { casing: split.remaining, remaining: split.remaining, travelled: split.travelled };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, overviewLines, navLine, routeSplit, progress?.snapped]);

  /** Oturumdan gelen durumu ekrana yansıt (yeni rota, ilerleme, radar, daha hızlı yol, varış). */
  function applySession(state: SessionState) {
    progressRef.current = state.progress;
    setProgress(state.progress);
    setRerouting(state.rerouting);
    setTrip((value) => value.startedAt === state.startedAt && value.travelledMeters === state.travelledMeters ? value
      : { startedAt: state.startedAt, travelledMeters: state.travelledMeters });
    setVehicleHeading(state.heading);
    setNavCamera(state.camera);
    setFasterRoute(state.fasterRoute);
    if (state.revision !== sessionRevision.current) {
      sessionRevision.current = state.revision;
      setRoutes([state.route]);
      setActiveIndex(0);
      setRouteRevision(state.revision);
      if (routePreferences.mode === 'Araç') sessionRef.current?.setCameras(camerasAlongRoute(state.route));
      setRouteCameras(sessionRef.current?.cameraList ?? []);
    }
    if (state.arrived && !arrivedOnce.current) {
      arrivedOnce.current = true;
      haptics.success();
    }
  }
  const applySessionRef = useRef(applySession);
  applySessionRef.current = applySession;

  function endSession() {
    sessionRef.current?.stop();
    sessionRef.current = null;
    setRerouting(false);
    setNavCamera(undefined);
    setRouteCameras([]);
    setFasterRoute(undefined);
  }

  async function startNavigation() {
    if (!current || current.coordinates.length < 2 || navigatingRef.current) return;
    if (Platform.OS === 'android') {
      try {
        const permissions = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION, PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        ]);
        if (permissions[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert('Kesin konum gerekli', 'Adım adım navigasyon için Ayarlar’dan Veyora’ya kesin konum izni ver.');
          return;
        }
      } catch { return; }
    } else if (!(await ensureLocationPermission())) return;
    haptics.success();
    lastFollowCamera.current = undefined;
    arrivedOnce.current = false;
    sessionRevision.current = 0;
    endSession();
    const session = new NavigationSession({
      route: current,
      destination: resolvedEndpoints.current?.finish ?? current.coordinates[current.coordinates.length - 1],
      stops: orderedVia(current),
      mode: routePreferences.mode,
      avoidTolls: routePreferences.avoidTolls,
    });
    if (routePreferences.mode === 'Araç') session.setCameras(camerasAlongRoute(current));
    setRouteCameras(session.cameraList);
    session.subscribe((state) => applySessionRef.current(state));
    sessionRef.current = session;
    setTrip({ startedAt: session.snapshot.startedAt, travelledMeters: 0 });
    setRouteRevision(0);
    setProgress(null);
    setFollowing(true);
    setShowsUser(true);
    setSelected(null);
    setLayersOpen(false);
    navigatingRef.current = true;
    setNavigating(true);
    const fix = getLastLocation();
    if (isFresh(fix, 10_000)) {
      setUserPoint({ latitude: fix.latitude, longitude: fix.longitude });
      setUserFix(fix);
      map.current?.animateCamera({ center: fix, pitch: 55, heading: Math.max(0, fix.heading ?? 0), ...followZoom(fix.speed) }, { duration: 700 });
    } else {
      setUserFix(undefined);
      // "GPS bekleniyor" uzun sürmesin: konum servisinden doğrudan al.
      void quickFix(30_000).then((coords) => { if (coords && navigatingRef.current) receiveMapLocation(coords); });
    }
  }

  function stopNavigation() {
    navigatingRef.current = false;
    endSession();
    setNavigating(false);
    setNavServiceKind(null);
    setProgress(null);
    setTrailViewport(undefined);
    map.current?.animateCamera({ pitch: 0, heading: 0 }, { duration: 400 });
    if (current) setTimeout(() => fitRoute(current), 420);
  }

  // Harita odaktayken yerel sekme çubuğu gizlenir: yerine haritanın kendi, toplanabilen çubuğu (MapTabBar) çizilir;
  // navigasyonda ikisi de yok.
  useEffect(() => { setTabBarHidden(focused); return () => setTabBarHidden(false); }, [focused]);

  // Trafik ışıkları: navigasyon başlayınca ve her yeni rotada, bulunduğun yerden ileriye doğru çekilir.
  const signalMode = routePreferences.mode === 'Araç' || routePreferences.mode === 'Bisiklet';
  useEffect(() => {
    if (!navigating || !current || !signalMode) { setRouteSignals([]); return undefined; }
    const controller = new AbortController();
    setRouteSignals([]);
    void trafficSignalsAlongRoute(current.coordinates, controller.signal, (list) => { if (!controller.signal.aborted) setRouteSignals(list); },
      progressRef.current?.along ?? 0).catch(() => undefined);
    return () => controller.abort();
  }, [navigating, current, signalMode]);
  // Haritada yalnız önündeki 1,5 km'deki ışıklar (en çok 6); konum 50 m'lik adımlarla izlenir.
  const signalStep = navigating && progress ? Math.round(progress.along / 50) : -1;
  const signalMarkers = useMemo(() => {
    if (signalStep < 0 || !routeSignals.length) return [];
    const along = signalStep * 50;
    return routeSignals.filter((item) => item.along > along - 20 && item.along - along < 1_500).slice(0, 6);
  }, [signalStep, routeSignals]);
  useEffect(() => () => { sessionRef.current?.stop(); }, []);

  // YAYA / BİSİKLET KAMERASI (1 Aralık 2026): eskiden her modda araç ayarı (55° eğik, hıza göre uzak) kullanılıyordu.
  // Yürüyüşte yakın ve az eğik (sokak, merdiven, geçit seçilsin), bisiklette ikisinin arası.
  const walkingMode = routePreferences.mode === 'Yaya' || routePreferences.mode === 'Trekking';
  const cycling = routePreferences.mode === 'Bisiklet';
  const navPitch = walkingMode ? 35 : cycling ? 45 : 55;
  const followCamera = useCallback((speed?: number, toManeuver?: number) => walkingMode ? { zoom: 18, altitude: 260 }
    : cycling ? (toManeuver !== undefined && toManeuver <= 120 ? { zoom: 17.8, altitude: 290 } : { zoom: 17.2, altitude: 380 })
      : followZoom(speed, toManeuver), [walkingMode, cycling]);
  // Yaya pusulası: yavaş yürürken GPS yön vermez (harita dönmüyor ya da rastgele dönüyordu); telefonun pusulası kullanılır.
  const [compass, setCompass] = useState<number>();
  const compassRef = useRef<number | undefined>(undefined);
  compassRef.current = compass;
  useEffect(() => {
    if (!navigating || !walkingMode) { setCompass(undefined); return undefined; }
    let subscription: LocationSubscription | undefined;
    let cancelled = false;
    let last = -999;
    watchHeadingAsync((value) => {
      const heading = value.trueHeading >= 0 ? value.trueHeading : value.magHeading;
      if (!(heading >= 0) || Math.abs(((heading - last + 540) % 360) - 180) < 12) return;
      last = heading;
      setCompass(Math.round(heading));
    }).then((sub) => { if (cancelled) sub.remove(); else subscription = sub; }).catch(() => undefined);
    return () => { cancelled = true; subscription?.remove(); };
  }, [navigating, walkingMode]);
  // Dururken/yavaş yürürken pusula dönünce yalnız harita yönü güncellenir (konum beklenmez).
  useEffect(() => {
    if (!navigating || !following || northUp || compass === undefined || (userFix?.speed ?? 0) >= 1.4) return;
    const previous = lastFollowCamera.current;
    if (!previous || Math.abs(((compass - previous.heading + 540) % 360) - 180) < 12) return;
    lastFollowCamera.current = { ...previous, heading: compass };
    setCameraHeading(compass);
    map.current?.animateCamera({ heading: compass }, { duration: 400 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compass]);

  // Her konum güncellemesi oturuma gider (src/routing/session.ts); ekran yalnız kamerayı takip ettirir.
  useEffect(() => {
    const session = sessionRef.current;
    if (!navigating || !session || !userPoint || !userFix) return;
    const walking = routePreferences.mode === 'Yaya' || routePreferences.mode === 'Trekking';
    const state = session.update({ ...userPoint, accuracy: userFix.accuracy, speed: userFix.speed, heading: userFix.heading, at: userFix.at });
    const next = state.progress;
    if (!next || !following) return;
    // Kuzey yukarı: harita dönmez, yalnızca araç simgesi döner. Yavaş yürürken yön pusuladan.
    const slow = (userFix.speed ?? 0) < 1.4;
    const heading = northUp ? 0 : walking && slow && compassRef.current !== undefined ? compassRef.current : state.heading;
    const point = next.offset < 40 ? next.snapped : userPoint;
    // Kavşağa yaklaşırken kamera kendiliğinden yakınlaşır (routing/engine.followZoom); "+ / −" ile seçilen fark korunur.
    const base = followCamera(userFix.speed, next.next ? next.toManeuver : undefined);
    const offset = navZoomOffset.current;
    const camera = { zoom: base.zoom + offset, altitude: base.altitude * Math.pow(2, -offset) };
    const previous = lastFollowCamera.current;
    const turn = previous ? Math.abs(((heading - previous.heading + 540) % 360) - 180) : 0;
    if (!previous || distanceMeters(previous.point, point) >= (walking ? 4 : 9) || turn > 10 || previous.zoom !== camera.zoom) {
      lastFollowCamera.current = { point, heading, zoom: camera.zoom };
      setCameraHeading(heading);
      map.current?.animateCamera({ center: point, heading, pitch: northUp ? 0 : navPitch, ...camera }, { duration: 650 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userPoint, userFix, navigating]);

  // Navigasyonda "+ / −": kamerayı hemen yakınlaştırır ve takip kamerasına fark olarak eklenir (−4 … +2 basamak).
  const navZoomOffset = useRef(0);
  // Navigasyonda haritaya dokunma/sürükleme: sürüşte gizlenen düğmeleri bir süre geri getirir.
  const [navReveal, setNavReveal] = useState(0);
  const lastReveal = useRef(0);
  const revealNav = useCallback(() => {
    if (!navigatingRef.current || Date.now() - lastReveal.current < 2_000) return;
    lastReveal.current = Date.now();
    setNavReveal((value) => value + 1);
  }, []);
  useEffect(() => { navZoomOffset.current = 0; }, [navigating]);
  const zoomNav = useCallback((delta: number) => {
    const before = navZoomOffset.current;
    navZoomOffset.current = Math.max(-4, Math.min(2, before + delta));
    const step = navZoomOffset.current - before;
    if (!step) return;
    void map.current?.getCamera().then((camera) => {
      const zoom = typeof camera?.zoom === 'number' ? { zoom: camera.zoom + step } : null;
      const altitude = typeof camera?.altitude === 'number' ? { altitude: camera.altitude * Math.pow(2, -step) } : null;
      if (zoom || altitude) map.current?.animateCamera({ ...zoom, ...altitude }, { duration: 260 });
    }).catch(() => undefined);
  }, []);

  // Varılan yer keşif noktalarından biriyse varış kartında "Gittim" olarak işaretlenebilir.
  const arrivalPlace = useMemo(() => {
    if (!progress?.arrived || !destination.point) return undefined;
    const target = destination.point;
    const name = destination.name.toLocaleLowerCase('tr-TR');
    return places.find((place) => {
      const point = getPlaceCoordinates(place);
      if (!point || place.id.startsWith('g-')) return false;
      const gap = distanceMeters(point, target);
      return gap < 40 || (gap < 400 && place.name.toLocaleLowerCase('tr-TR') === name);
    });
  }, [progress?.arrived, destination, places]);

  function toggleNorthUp() {
    const next = !northUp;
    setNorthUp(next);
    lastFollowCamera.current = undefined;
    const point = progressRef.current && progressRef.current.offset < 40 ? progressRef.current.snapped : userPoint;
    const heading = next ? 0 : vehicleHeading;
    setCameraHeading(heading);
    if (point) map.current?.animateCamera({ center: point, heading, pitch: next ? 0 : 55 }, { duration: 450 });
  }

  function shareEta() {
    if (!progress) return;
    const eta = arrivalTime(progress.remainingSeconds);
    const message = destination.name + ' yolundayım. Tahmini varış ' + eta + ' (' + formatDistance(progress.remainingMeters) + ' kaldı, '
      + formatDuration(progress.remainingSeconds) + ').' + (userPoint ? '\nŞu anki konumum: https://maps.apple.com/?ll=' + userPoint.latitude.toFixed(5)
      + ',' + userPoint.longitude.toFixed(5) : '');
    void Share.share({ message }).catch(() => undefined);
  }

  function fitRoute(target: CalculatedRoute) {
    if (target.coordinates.length < 2) return;
    map.current?.fitToCoordinates(target.coordinates, {
      edgePadding: { top: headerHeight + 30, right: 60, bottom: bottomHeight + 30, left: 30 }, animated: true,
    });
  }

  function moveStop(index: number) {
    if (index < 1) return;
    const ids = [...plannedPlaceIds];
    [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
    setPlannedPlaceIds(ids);
  }

  function saveRoute() {
    if (!current || !currentId || !points) return;
    haptics.light();
    if (isSaved) { removeSavedRoute(currentId); return; }
    // "Mevcut konum" kayıtta sabit bir noktaya dönüşür: o noktanın il adıyla saklanır.
    const originName = origin.current ? nearestProvince(points.start)?.name ?? 'Başlangıç' : origin.name;
    addSavedRoute({
      id: currentId,
      title: originName + ' → ' + destination.name,
      origin: originName,
      destination: destination.name,
      originPoint: points.start,
      destinationPoint: points.finish,
      mode: routePreferences.mode,
      avoidTolls: routePreferences.avoidTolls,
      scenic: routePreferences.scenic,
      stops: stops.map(({ place }) => place),
      alternativeIndex: activeIndex,
      duration: formatDuration(current.durationSeconds),
      distance: formatDistance(current.distanceMeters),
    });
  }

  async function openNavigation() {
    if (!points) return;
    const coordinate = (point: GeoPoint) => point.latitude + ',' + point.longitude;
    const from = encodeURIComponent(coordinate(points.start));
    const to = encodeURIComponent(coordinate(points.finish));
    const via = stops.map(({ point }) => coordinate(point));
    const mode = routePreferences.mode === 'Araç' ? 'driving' : routePreferences.mode === 'Bisiklet' ? (apple ? 'cycling' : 'bicycling') : 'walking';
    if (!apple && via.length > 3) {
      Alert.alert('Google Maps bağlantısı', 'Google Maps bağlantısında tüm durakların korunması için en fazla üç ara durak kullan.');
      return;
    }
    const url = apple
      ? 'https://maps.apple.com/directions?source=' + from + '&destination=' + to + '&mode=' + mode
        + via.map((point) => '&waypoint=' + encodeURIComponent(point)).join('')
        + (mode === 'driving' && routePreferences.avoidTolls ? '&avoid=tolls' : '')
      : 'https://www.google.com/maps/dir/?api=1&origin=' + from + '&destination=' + to + '&travelmode=' + mode
        + (via.length ? '&waypoints=' + encodeURIComponent(via.join('|')) : '');
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Harita açılamadı', 'Tekrar dene veya rota noktalarını elle gir.');
    }
  }

  async function shareRoute() {
    if (!current || !points) return;
    const coordinate = (point: GeoPoint) => point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5);
    const link = 'https://www.google.com/maps/dir/?api=1&origin=' + coordinate(points.start) + '&destination=' + coordinate(points.finish)
      + (stops.length ? '&waypoints=' + encodeURIComponent(stops.slice(0, 8).map(({ point }) => coordinate(point)).join('|')) : '')
      + '&travelmode=' + (routePreferences.mode === 'Araç' ? 'driving' : routePreferences.mode === 'Bisiklet' ? 'bicycling' : 'walking');
    const lines = [
      origin.name + ' → ' + destination.name,
      formatDuration(current.durationSeconds) + ' · ' + formatDistance(current.distanceMeters) + ' · ' + routePreferences.mode,
      ...(stops.length ? ['Duraklar: ' + stops.map(({ place }) => place.name).join(' → ')] : []),
      link,
      'Veyora ile planlandı',
    ];
    try { await Share.share({ message: lines.join('\n') }); } catch { /* vazgeçildi */ }
  }

  // Gün planının başlangıcı: konumun varsa orası, yoksa haritanın ortası.
  const dayPlanStart = useMemo(() => userPoint ?? { latitude: viewport.latitude, longitude: viewport.longitude },
    // Plan sayfası açıkken harita kımıldasa da plan yeniden kurulmasın (yalnız açılışta alınır).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayPlanOpen]);

  /** Gün planını rotaya çevir: son durak varış, diğerleri sırayla ara durak; başlangıç konumun (ya da harita ortası). */
  function startDayPlan(plan: { stops: Array<{ place: Place; point: GeoPoint }> }, mode: 'Araç' | 'Yaya') {
    const last = plan.stops.at(-1);
    if (!last) return;
    haptics.success();
    registerPlaces(plan.stops.map(({ place }) => place));
    setDayStops(plan.stops.slice(0, -1).map(({ place }) => place));
    setUseStops(false);
    setServiceStops([]);
    preferredAlternative.current = 0;
    setRoutePreferences({ mode });
    setOrigin(userPoint ? currentEndpoint : { name: 'Harita merkezi', point: dayPlanStart });
    setDestination({ name: last.place.name, point: last.point });
    setSelected(null);
    setDayPlanOpen(false);
    setScope('Rota');
    setPanelOpen(true);
    setRecalcRequest((value) => value + 1);
  }

  async function directionsTo(place: Place) {
    if (!getPlaceCoordinates(place)) return;
    haptics.light();
    // Konumu yaklaşıksa (köy/ilçe merkezine yapışmış) rotayı oraya çizme: önce gerçek konumu bul (en çok 3 sn).
    // Eskiden dağdaki kaleye rota, kilometrelerce ötedeki köy meydanına çiziliyordu.
    if (locationStatus(place) === 'approximate' || locationStatus(place) === 'unchecked') {
      await Promise.race([refinePlaces([place]).catch(() => 0), new Promise((resolve) => setTimeout(resolve, 3_000))]);
    }
    const point = getPlaceCoordinates(place);
    if (point) routeInApp({ name: place.name, point });
  }

  async function sharePlace(place: Place) {
    const point = getPlaceCoordinates(place);
    const link = point ? 'https://maps.apple.com/?ll=' + point.latitude + ',' + point.longitude + '&q=' + encodeURIComponent(place.name) : '';
    try { await Share.share({ message: [place.name, place.district, place.description, link].filter(Boolean).join('\n') }); } catch { /* vazgeçildi */ }
  }

  function addToTripDay(tripId: string, dayIndex: number, place: Place) {
    haptics.success();
    updateTrip(tripId, (trip) => ({
      ...trip,
      days: trip.days.map((day, index) => index === dayIndex && !day.placeIds.includes(place.id) ? { ...day, placeIds: [...day.placeIds, place.id] } : day),
    }));
    setTripPicker(null);
  }

  /** Şeritte kaydırma bir yeri "odaklar": işaret büyür, harita oraya kayar, ayrıntı kartı açılmaz. */
  function focusFromCarousel(index: number) {
    const item = carouselItems[index];
    if (!item || item.place.id === focusedId) return;
    carouselLock.current = true;
    haptics.selection();
    setFocusedId(item.place.id);
    panTo(item.point);
  }

  function distanceLabel(point?: GeoPoint) {
    if (!point) return undefined;
    if (userPoint) return formatDistance(distanceMeters(userPoint, point)) + ' uzakta';
    return undefined;
  }

  const selectedPoint = selected ? getPlaceCoordinates(selected) : undefined;
  const nearbySelected = useMemo(() => {
    if (!selected || !selectedPoint) return [];
    return places.flatMap((place) => {
      if (place.id === selected.id) return [];
      const point = getPlaceCoordinates(place);
      const distance = point ? distanceMeters(selectedPoint, point) : Infinity;
      return distance < 15_000 ? [{ place, distance }] : [];
    }).sort((a, b) => a.distance - b.distance).slice(0, 8).map(({ place }) => place);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, places]);
  // İşaret dokunuşları için sabit geri çağırmalar: işaretler gereksiz yere yeniden çizilmez.
  const latest = useRef({ markers, suggestions, select, togglePlanned });
  latest.current = { markers, suggestions, select, togglePlanned };
  const selectById = useCallback((id: string) => {
    const item = latest.current.markers.find(({ place }) => place.id === id);
    if (item) latest.current.select(item.place, { pan: true });
  }, []);
  const lodgingRef = useRef(lodging);
  lodgingRef.current = lodging;
  const selectLodging = useCallback((id: string) => {
    const place = lodgingRef.current.find((item) => item.id === id);
    if (place) latest.current.select(place, { pan: true });
  }, []);
  const askAddStop = useCallback((id: string) => {
    const place = latest.current.suggestions.find((item) => item.place.id === id)?.place;
    if (!place) return;
    Alert.alert(place.name, (place.typeLabel ?? place.category) + ' · rotaya durak olarak eklensin mi?', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Durak ekle', onPress: () => { haptics.light(); latest.current.togglePlanned(place.id); setRecalcRequest((value) => value + 1); } },
    ]);
  }, []);
  // Haritadaki işaretler (ekrana yayılmış, yoğun: 100 / sade: 50): seçili/odaklı olan her zaman dahil.
  const visibleMarkers = useMemo(() => {
    const ids = new Set(pins.map(({ place }) => place.id));
    const pinned = markers.filter(({ place }) => (place.id === selected?.id || place.id === focusedId) && !ids.has(place.id));
    return pinned.length ? [...pins, ...pinned] : pins;
  }, [pins, markers, selected, focusedId]);

  // Kart şeridi: kartlar arasında kaydırırken harita o yere kayıyor, bu da listeyi merkeze göre yeniden sıralıyordu.
  // Kaydırdığın kartın yerine başka kart geliyor, şerit zıplıyordu. Şeritten gezinirken sıra dondurulur; haritayı
  // elle kaydırınca (ya da filtre değişince) yeniden sıralanır.
  const carouselLock = useRef(false);
  const carouselSnapshot = useRef<typeof markers>([]);
  const carouselItems = useMemo(() => {
    if (carouselLock.current && carouselSnapshot.current.length) return carouselSnapshot.current;
    carouselSnapshot.current = markers.slice(0, 60);
    return carouselSnapshot.current;
  }, [markers]);
  useEffect(() => { carouselLock.current = false; }, [filter, scope]);

  const focusedIndex = focusedId ? carouselItems.findIndex(({ place }) => place.id === focusedId) : -1;

  // Görünen yaklaşık konumlu yerleri OpenStreetMap'teki gerçek kayıtlarıyla eşleştir (harita durunca, 1,5 sn sonra).
  // Konum düzeltme, alan taraması bittikten sonra başlar (tarama hep önceliklidir).
  const refineKey = scope === 'Keşif' && !zoomedOut && focused && loadStatus !== 'loading' ? visibleMarkers.map(({ place }) => place.id).join('|') : '';
  useEffect(() => {
    if (!refineKey) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void refinePlaces(latest.current.markers.slice(0, 140).map(({ place }) => place), controller.signal).catch(() => undefined);
    }, 1_500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [refineKey]);
  // Seçilen yerin konumu yaklaşıksa hemen düzelt.
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    void refinePlaces([selected], controller.signal).catch(() => undefined);
    return () => controller.abort();
  }, [selected]);

  // Tarama göstergesi (Corner'ın "harita hazırlanıyor" kalıbı, 60fps.design): tek, donuk bir "taranıyor" yazısı yerine
  // sırayla neye bakıldığını ve o ana kadar bulunan yer sayısını gösterir; bitince kısa bir "N yer bulundu" onayı.
  const [scanStep, setScanStep] = useState(0);
  const [foundFlash, setFoundFlash] = useState<number | null>(null);
  const wasScanning = useRef(false);
  const scanning = scope === 'Keşif' && !zoomedOut && loadStatus === 'loading';
  useEffect(() => {
    if (!scanning) { setScanStep(0); return; }
    const timer = setInterval(() => setScanStep((step) => step + 1), 1300);
    return () => clearInterval(timer);
  }, [scanning]);
  useEffect(() => {
    if (scanning) { wasScanning.current = true; setFoundFlash(null); return; }
    if (!wasScanning.current) return;
    wasScanning.current = false;
    if (loadStatus !== 'idle' || !markers.length) return;
    setFoundFlash(markers.length);
    haptics.selection();
    const timer = setTimeout(() => setFoundFlash(null), 1800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning]);
  const scanMessages = ['Çevre taranıyor', 'Tarihî yerler aranıyor', 'Müzeler ve manzaralar', 'Saklı köşelere bakılıyor', 'Canlı kaynaklar bekleniyor'];
  const status = scope !== 'Keşif' ? null
    : zoomedOut ? { icon: 'search-outline' as IconName, text: 'Yerleri görmek için yakınlaş' }
      : loadStatus === 'loading' ? { icon: undefined, text: scanMessages[Math.min(scanStep, scanMessages.length - 1)] + '…'
        + (markers.length ? ' · ' + markers.length + ' yer' : '') }
        : loadStatus === 'error' ? { icon: 'refresh-outline' as IconName, text: 'Bağlantı zayıf · dokun, tekrar deneyelim' }
          : foundFlash ? { icon: 'checkmark-circle' as IconName, text: foundFlash + ' yer bulundu' }
            : { icon: 'location-outline' as IconName, text: markers.length ? markers.length + ' yer bu alanda' : 'Burada henüz yer yok · basılı tut, sen ekle' };

  function onMapReady() {
    mapReady.current = true;
    map.current?.animateToRegion(pendingCamera, 0);
  }

  // Rota/navigasyon başlayınca kamera yönünü bir kez oku (keşifte döndürülmüş harita için araç işareti doğru dönsün).
  const cameraNeeded = !openTiles && (navigating || (scope === 'Rota' && Boolean(current)));
  useEffect(() => {
    if (!cameraNeeded) return;
    map.current?.getCamera().then((camera) => {
      if (Number.isFinite(camera.heading)) setCameraHeading(Math.round(camera.heading));
      if (Number.isFinite(camera.pitch)) setCameraPitch(Math.round(camera.pitch));
    }).catch(() => undefined);
  }, [cameraNeeded]);

  function onRegionChange(next: Region) {
    if (!navigatingRef.current) setViewport((previous) => sameArea(previous, next) ? previous : next);
    else if (overlays.trails || overlays.cycling) setTrailViewport((previous) => previous && sameArea(previous, next) ? previous : next);
    // Kamera yönü yalnızca araç işareti için gerekir (rota/navigasyon). Keşifte her kaydırmada kamerayı sorup
    // ondalık farklarla koca ekranı yeniden çizdirmeye gerek yok; değerler tam dereceye yuvarlanır.
    const needsCamera = navigating || (scope === 'Rota' && Boolean(current));
    if (!openTiles && needsCamera && (!navigating || !following)) {
      map.current?.getCamera().then((camera) => {
        if (Number.isFinite(camera.heading)) setCameraHeading(Math.round(camera.heading));
        if (Number.isFinite(camera.pitch)) setCameraPitch(Math.round(camera.pitch));
      }).catch(() => undefined);
    }
  }

  function applyLocationFix(point: GeoPoint) {
    const place = fixing;
    if (!place) return;
    const previous = getPlaceCoordinates(place);
    setManualLocation(place.id, point);
    setFixing(null);
    haptics.success();
    showUndo(place.name + ' konumu düzeltildi', () => clearManualLocation(place.id, previous));
  }

  function onMapLongPress(point: GeoPoint) {
    if (fixing) { applyLocationFix(point); return; }
    if (navigating) return;
    // Şimdilik yalnız Türkiye: sınır dışına raptiye bırakılmaz.
    if (!isInTurkey(point)) { haptics.light(); setLayerNotice('Şimdilik yalnız Türkiye'); return; }
    haptics.medium();
    setSelected(null);
    dropPin(point);
  }

  function dropPin(point: GeoPoint) {
    pinTask.current?.abort();
    const controller = new AbortController();
    pinTask.current = controller;
    setPin({ point, loading: true });
    const settle = (label: { title: string; subtitle: string } | null) => {
      if (controller.signal.aborted) return;
      setPin((current) => current && current.point === point ? { ...current, loading: false, title: label?.title, subtitle: label?.subtitle } : current);
    };
    reverseAddress(point, controller.signal).then(settle, () => settle(null));
  }

  function clearPin() {
    pinTask.current?.abort();
    setPin(null);
  }

  /** İğnenin adı: bulunan adres ya da koordinat. */
  function pinEndpoint(target: NonNullable<typeof pin>): Endpoint {
    return { name: target.title || target.point.latitude.toFixed(5) + ', ' + target.point.longitude.toFixed(5), point: target.point };
  }

  function pinDirections() {
    if (!pin) return;
    haptics.light();
    const endpoint = pinEndpoint(pin);
    clearPin();
    routeInApp({ name: endpoint.name, point: pin.point });
  }

  function pinAsOrigin() {
    if (!pin) return;
    haptics.light();
    setOrigin(pinEndpoint(pin));
    clearPin();
    setScope('Rota');
    setPanelOpen(true);
    if (destination.point || destination.current) setRecalcRequest((value) => value + 1);
  }

  function pinAsDestination() {
    if (!pin) return;
    haptics.light();
    setDestination(pinEndpoint(pin));
    clearPin();
    setScope('Rota');
    setPanelOpen(true);
    setRecalcRequest((value) => value + 1);
  }

  function pinDiscovery() {
    if (!pin) return;
    haptics.selection();
    setDraftPoint(pin.point);
    clearPin();
  }

  async function sharePin() {
    if (!pin) return;
    const name = pinEndpoint(pin).name;
    const link = 'https://maps.apple.com/?ll=' + pin.point.latitude.toFixed(6) + ',' + pin.point.longitude.toFixed(6) + '&q=' + encodeURIComponent(name);
    try { await Share.share({ message: [name, pin.subtitle, link].filter(Boolean).join('\n') }); } catch { /* vazgeçildi */ }
  }

  function onMapDrag() {
    // Harita elle kaydırıldı: kart şeridi yeni görünüme göre yeniden sıralanabilir; alt sekme çubuğu sola toplanır.
    carouselLock.current = false;
    if (!navigating && !tabCompactRef.current) { tabCompactRef.current = true; animateDock(); setTabCompact(true); }
    if (navigating && following) setFollowing(false);
    revealNav();
  }

  // Geliştirme ölçümü: hangi durum değişikliği ekranı yeniden çizdiriyor (services/perfProbe.tsx).
  useRenderReasons('Harita', { viewport, fetched, places, markers, pins, selected, focusedId, loadStatus, scanStep, foundFlash, userPoint, userFix,
    refinedTick, catalogPlaces, userPlaces, savedPlaceIds, visitedPlaceIds, trackMarkers, cameraHeading, cameraPitch, headerHeight, bottomHeight,
    lodging, pathScan, offlineJob, focused, layersOpen, trip, progress, dwellTick, coordsVersion, region, regionPoint, routeRequest, plannedPlaceIds,
    trips, routes, scope, filter, pin, showsUser, insets, screenWidth, screenHeight, mapType, overlays, dense, corridor, services, panelOpen, routePreferences });

  const mapContent = <>
        {overlays.trails ? <UrlTile urlTemplate={tileLayers.hikingRoutes.url} maximumZ={17} zIndex={2} tileSize={256} shouldReplaceMapContent={false} /> : null}
        {overlays.cycling ? <UrlTile urlTemplate={tileLayers.cycleInfra.url} maximumZ={18} zIndex={2} tileSize={256} shouldReplaceMapContent={false} /> : null}
        {overlays.cycling ? <UrlTile urlTemplate={tileLayers.cyclingRoutes.url} maximumZ={17} zIndex={3} tileSize={256} shouldReplaceMapContent={false} /> : null}
        {visiblePaths.map((path) => <Polyline key={path.id} coordinates={path.coordinates} strokeColor={pathStyle[path.kind].color}
          strokeWidth={pathStyle[path.kind].width} lineDashPattern={pathStyle[path.kind].dash} zIndex={path.kind === 'hiking-route' ? 5 : 4} />)}
        {overlays.lodging && !zoomedOut ? lodging.slice(0, 60).map((place) => {
          const point = getPlaceCoordinates(place);
          return point ? <PinMarker key={place.id} place={place} point={point} active={place.id === selected?.id} saved={savedPlaceIds.includes(place.id)}
            visited={false} onPressId={selectLodging} /> : null;
        }) : null}
        {current ? <>
          {navigating ? null : routes.map((item, index) => index === activeIndex ? null : <Polyline key={'alt-' + item.id} coordinates={overviewLines.get(item.id)?.points ?? item.coordinates} strokeColor="#8A9690AA" strokeWidth={5}
            tappable onPress={() => { haptics.selection(); setActiveIndex(index); preferredAlternative.current = index; }} zIndex={5} />)}
          {/* İnce, koyu kenarlık (rotanın kendi renginin koyusu): eskiden kalın beyaz kenarlık mavi çizginin iki yanında
              beyaz şerit gibi görünüyordu; kesikli yürüyüş rotasında kesik aralarından beyaz çıkıyordu. */}
          {routeDash ? null : <Polyline coordinates={routeLines.casing} strokeColor={shade(routeTone)} strokeWidth={navigating ? 9 : 7} zIndex={6} />}
          <Polyline coordinates={routeLines.remaining}
            strokeColor={routeTone} strokeWidth={navigating ? 7 : 5} lineDashPattern={routeDash} zIndex={7} />
          {routeLines.travelled.length > 1 ? <Polyline coordinates={routeLines.travelled}
            strokeColor="#9AA39F" strokeWidth={navigating ? 7 : 5} zIndex={7} /> : null}
        </> : null}
        {scope === 'Rota' ? stops.map(({ place, point }, index) => routePinImages['stop-' + (index + 1)]
          ? <Marker key={'stop-' + place.id} coordinate={point} title={place.name} webGlyph={String(index + 1)} webColor={colors.coral}
            image={routePinImages['stop-' + (index + 1)]} {...PIN_TIP} tracksViewChanges={false} zIndex={8} />
          : <Marker key={'stop-' + place.id} coordinate={point} title={place.name} webGlyph={String(index + 1)} webColor={colors.coral} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={trackMarkers}>
            <View style={[styles.stopPin, { backgroundColor: colors.coral }]}><Text style={styles.stopPinText}>{index + 1}</Text></View>
          </Marker>) : null}
        {scope === 'Rota' && points ? <>
          <Marker coordinate={points.start} title={origin.name} webColor={colors.greenDark} image={routePinImages['route-start']} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} zIndex={8} />
          <Marker coordinate={points.finish} title={destination.name} webGlyph="⚑" webColor={colors.greenDark} image={routePinImages['route-finish']} {...PIN_TIP} tracksViewChanges={false} zIndex={9} />
        </> : null}
        {scope === 'Rota' && current ? [...serviceStops, ...(navigating
          ? (navServiceKind && progress ? upcoming(services, navServiceKind, progress.along, 8) : [])
          : mapServices).filter((item) => !serviceStops.some((stop) => stop.id === item.id))]
          .map((item) => <ServiceMarker key={item.id} service={item} added={serviceStops.some((stop) => stop.id === item.id)} onPress={() => focusService(item)} />) : null}
        {signalMarkers.map((item) => <Marker key={item.key} coordinate={item.point} webGlyph={veyora ? 'signal' : '•'} anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false} tappable={false} zIndex={8} title="Trafik ışığı">
          <View style={styles.signalPin}><TrafficLight size={20} /></View>
        </Marker>)}
        {scope === 'Rota' && current && !navigating ? suggestions.map(({ place }) => {
          const point = getPlaceCoordinates(place);
          return point ? <PinMarker key={'along-' + place.id} place={place} point={point} active={false} saved={savedPlaceIds.includes(place.id)} visited={visitedPlaceIds.includes(place.id)}
            onPressId={askAddStop} /> : null;
        }) : null}
        {scope === 'Keşif' && zoomedOut ? clusters.map((cluster) => <Marker key={'cluster-' + cluster.id} coordinate={cluster.point} webGlyph={String(cluster.count)} tracksViewChanges={trackMarkers}
          onPress={() => {
            haptics.selection();
            const coordinates = cluster.places.flatMap((place) => { const point = getPlaceCoordinates(place); return point ? [point] : []; });
            if (coordinates.length > 1) map.current?.fitToCoordinates(coordinates, { edgePadding: { top: headerHeight + 40, right: 60, bottom: bottomHeight + 40, left: 60 }, animated: true });
            else center({ ...cluster.point, latitudeDelta: 0.3, longitudeDelta: 0.3 });
          }}>
          <View style={[styles.cluster, cluster.count > 9 && styles.clusterLarge]}><Text style={styles.clusterCount}>{cluster.count}</Text></View>
        </Marker>) : null}
        {scope === 'Keşif' && !zoomedOut ? visibleMarkers.map(({ place, point }) => <PinMarker key={place.id} place={place} point={point}
          active={place.id === selected?.id || place.id === focusedId} saved={savedPlaceIds.includes(place.id)} visited={visitedPlaceIds.includes(place.id)}
          onPressId={selectById} />) : null}
        {userPoint && (navigating || (scope === 'Rota' && current)) ? <VehicleMarker kind={vehicleKind}
          point={navigating && progress && progress.offset < 40 ? progress.snapped : userPoint}
          heading={navigating ? vehicleHeading : userFix?.heading !== undefined && userFix.heading >= 0 ? userFix.heading : vehicleHeading}
          mapHeading={cameraHeading} mapPitch={openTiles ? 0 : navigating && following ? (northUp ? 0 : navPitch) : cameraPitch}
          night={nightNavigation} smooth={!openTiles} /> : null}
        {webMap && showsUser && userPoint && !navigating && !(scope === 'Rota' && current) ? <Marker coordinate={userPoint} title="Konumun" webGlyph={veyora ? 'me' : undefined}
          webColor={colors.blue} tappable={false} zIndex={20} /> : null}
        {draftPoint ? <Marker coordinate={draftPoint} anchor={{ x: 0.5, y: 1 }} tracksViewChanges={false} pinColor={colors.coral} /> : null}
        {pin ? <Marker key={'pin-' + pin.point.latitude + ',' + pin.point.longitude} coordinate={pin.point} pinColor={colors.coral}
          title={pin.title || 'İşaretli konum'} onPress={() => haptics.selection()} /> : null}
  </>;

  return (
    <View style={styles.root}>
      {focused ? <StatusBar style={darkMap ? 'light' : 'dark'} /> : null}
      {webMap ? <OpenMapSurface key={veyora ? 'veyora' : 'leaflet'} ref={attachMap} initialRegion={pendingCamera} engine={veyora ? 'veyora' : 'leaflet'}
        theme={nightNavigation ? 'night' : 'day'}
        padding={navigating ? { top: insets.top + 200, right: 0, bottom: 150, left: 0 } : { top: headerHeight, right: 0, bottom: Math.max(0, bottomHeight - insets.bottom), left: 0 }}
        onMapReady={onMapReady} onRegionChange={onRegionChange} onPress={() => { revealNav(); if (pin) clearPin(); else if (selected && !fixing) setSelected(null); }}
        onLongPress={onMapLongPress} onDrag={onMapDrag}>{mapContent}</OpenMapSurface> : <MapView
        ref={attachMap}
        style={StyleSheet.absoluteFill}
        provider={provider}
        initialRegion={pendingCamera}
        mapType={nativeMapType}
        userInterfaceStyle={nightNavigation ? 'dark' : 'light'}
        pointsOfInterestFilter={appleMap ? poiFilter : undefined}
        mapPadding={navigating ? { top: insets.top + 200, right: 0, bottom: 150, left: 0 } : { top: headerHeight, right: 0, bottom: Math.max(0, bottomHeight - insets.bottom), left: 0 }}
        onMapReady={onMapReady}
        onRegionChangeComplete={onRegionChange}
        onPress={(event) => {
          if (event.nativeEvent.action === 'marker-press') return;
          if (fixing) applyLocationFix(event.nativeEvent.coordinate);
          else if (pin) clearPin();
          else if (selected) setSelected(null);
          revealNav();
        }}
        onLongPress={(event) => onMapLongPress(event.nativeEvent.coordinate)}
        onPanDrag={onMapDrag}
        userLocationUpdateInterval={navigating ? 1000 : 5000}
        userLocationFastestInterval={navigating ? 1000 : 3000}
        userLocationPriority={navigating ? 'high' : 'balanced'}
        onUserLocationChange={(event) => { if (!(navigatingRef.current && navWatch.current)) receiveMapLocation(event.nativeEvent.coordinate); }}
        showsTraffic={overlays.traffic}
        showsUserLocation={showsUser}
        showsMyLocationButton={false}
        showsCompass={false}
        showsScale={false}
        showsBuildings={!navigating}
        pitchEnabled
        rotateEnabled
        toolbarEnabled={false}
        moveOnMarkerPress={false}
        accessibilityLabel="Keşif haritası"
      >
        {mapContent}
      </MapView>}

      {/* Harita verisi kaynağı: haritanın üstünde sürekli yazı yerine küçük "i" düğmesi; dokununca kaynak açılır.
          (OpenStreetMap lisansı kaynağın gösterilmesini istiyor; tamamen kaldırmak lisansa aykırı olur.) */}
      {webMap || overlays.trails || overlays.cycling ? <View pointerEvents="box-none" style={[styles.mapAttribution, { bottom: navigating ? insets.bottom + 155 : bottomHeight + 28 }]}>
        {creditOpen ? <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined); }}
          style={styles.mapAttributionCard}>
          <Text style={styles.mapAttributionText}>{veyora ? '© OpenFreeMap © OpenMapTiles © OpenStreetMap katkıcıları' : '© OpenStreetMap katkıcıları'}</Text>
        </Pressable> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={creditOpen ? 'Harita kaynağını gizle' : 'Harita kaynağı'} hitSlop={10}
          onPress={() => { haptics.selection(); setCreditOpen((value) => !value); }} style={styles.mapAttributionButton}>
          <Ionicons name={creditOpen ? 'close' : 'information'} size={13} color={colors.muted} />
        </Pressable>
      </View> : null}

      {navigating ? <NavigationHUD progress={progress} tone={routeTone} destination={destination.name} speedMs={userFix?.speed}
        following={following} rerouting={rerouting} waitingForGps={!progress} services={services} servicesLoading={servicesStatus === 'loading'}
        routeStart={current?.coordinates[0]}
        servicesError={servicesStatus === 'error'} onRetryServices={() => setServicesRetry((value) => value + 1)}
        driving={routePreferences.mode === 'Araç'} routeRevision={routeRevision} fixAt={userFix?.at}
        onExit={stopNavigation}
        onRecenter={() => { haptics.selection(); lastFollowCamera.current = undefined; setFollowing(true); if (userPoint) map.current?.animateCamera({ center: userPoint, pitch: northUp ? 0 : navPitch, ...(northUp ? { heading: 0 } : null), ...followCamera(userFix?.speed) }, { duration: 500 }); }}
        onOverview={() => { haptics.selection(); setFollowing(false); map.current?.animateCamera({ pitch: 0, heading: 0 }, { duration: 300 }); if (current) setTimeout(() => fitRoute(current), 320); }}
        onFocusService={focusService} onAddService={addServiceStop} onPanelChange={setNavServiceKind}
        walking={routePreferences.mode === 'Yaya' || routePreferences.mode === 'Trekking'}
        model={navModel} northUp={northUp} onToggleNorthUp={toggleNorthUp} onShareEta={shareEta} trip={trip}
        camera={navCamera} fasterRoute={fasterRoute} onAcceptFaster={() => sessionRef.current?.acceptFasterRoute()}
        onDismissFaster={() => sessionRef.current?.dismissFasterRoute()} onZoom={zoomNav} revealRequest={navReveal}
        visited={arrivalPlace ? visitedPlaceIds.includes(arrivalPlace.id) : false}
        onMarkVisited={arrivalPlace ? () => { if (!visitedPlaceIds.includes(arrivalPlace.id)) { celebrateVisit(arrivalPlace); markVisited(arrivalPlace.id); } } : undefined}
        night={nightNavigation} towns={routeTowns} cameras={routeCameras} signals={routeSignals}
        onExplore={destination.point ? () => {
          const target = destination.point;
          stopNavigation();
          setScope('Keşif');
          setPanelOpen(true);
          // stopNavigation rotayı sığdırır (420 ms); ardından varış çevresine yaklaş.
          if (target) setTimeout(() => map.current?.animateCamera({ center: target, pitch: 0, heading: 0, zoom: 15, altitude: 1800 }, { duration: 600 }), 650);
        } : undefined} /> : <>
      {/* Üst katman: bölüm seçici, arama, filtreler veya rota uçları */}
      <View pointerEvents="box-none" style={[styles.top, { paddingTop: insets.top + 6 }]} onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
        {/* ÜST KISIM SADE: Keşif'te yalnız durum hapı (arama, filtreler ve rota alttaki dokta, başparmak yakınında).
            Rota bölümünde: geri + başlangıç/varış. */}
        {scope === 'Keşif' ? <>
          {layerNotice ? <View pointerEvents="none" style={styles.statusRow}>
            <Glass style={styles.statusGlass}><View style={styles.statusHit}><Ionicons name="layers" size={14} color={colors.green} /><Text style={styles.statusText}>{layerNotice}</Text></View></Glass>
          </View> : status ? <View pointerEvents="box-none" style={styles.statusRow}>
            <Glass interactive={loadStatus === 'error'} style={styles.statusGlass}>
              <Pressable accessibilityRole={loadStatus === 'error' ? 'button' : 'text'} accessibilityLiveRegion="polite" disabled={loadStatus !== 'error'}
                onPress={() => setRefresh((value) => value + 1)} style={styles.statusHit}>
                {status.icon ? <Ionicons name={status.icon} size={14} color={loadStatus === 'error' ? colors.coral : colors.green} /> : <ActivityIndicator size="small" color={colors.green} />}
                <Rise key={loadStatus === 'loading' ? 'scan-' + Math.min(scanStep, 4) : foundFlash ? 'found' : 'idle'}>
                  <Text style={styles.statusText}>{status.text}</Text>
                </Rise>
              </Pressable>
            </Glass>
          </View> : null}
        </> : <View style={styles.routeTop}>
          <Glass interactive style={styles.roundGlass}>
            <Pressable accessibilityRole="button" accessibilityLabel="Keşfe dön" onPress={() => { haptics.selection(); changeScope('Keşif'); }} style={styles.roundHit}>
              <Ionicons name="chevron-back" size={22} color={colors.ink} />
            </Pressable>
          </Glass>
          {current && !endpointsOpen ? <Pressable accessibilityRole="button" accessibilityLabel={(origin.name || 'Başlangıç') + ' – ' + (destination.name || 'Varış') + '. Düzenlemek için dokun'}
          onPress={() => { haptics.selection(); setEndpointsOpen(true); }} style={[styles.panel, styles.endpointsCompact, styles.inRow]}>
          <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
          <View style={[styles.compactDot, { borderColor: routeTone }]} />
          <Text style={styles.compactText} numberOfLines={1}>{origin.current ? 'Konumun' : origin.name}</Text>
          <Ionicons name="arrow-forward" size={14} color={colors.muted} />
          <Text style={[styles.compactText, styles.compactDestination]} numberOfLines={1}>{destination.name}</Text>
          <Ionicons name="create-outline" size={16} color={colors.muted} />
        </Pressable> : <View style={[styles.panel, styles.endpointsCard, styles.inRow]}>
          <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
          <View style={styles.flex}>
            <View pointerEvents="none" style={styles.timeline} />
            <EndpointRow kind="origin" label="Nereden" value={origin.name} onPress={() => setSearchField('origin')} />
            <EndpointRow kind="destination" label="Nereye" value={destination.name} onPress={() => setSearchField('destination')} />
          </View>
          <View>
            <IconButton icon="swap-vertical" label="Başlangıç ve varışı değiştir" onPress={() => { haptics.selection(); setOrigin(destination); setDestination(origin); }} />
            {current ? <IconButton icon="chevron-up" label="Kartı küçült" onPress={() => { haptics.selection(); setEndpointsOpen(false); }} /> : null}
          </View>
        </View>}
        </View>}
      </View>

      {/* Sağ üst — Apple Haritalar düzeni: tek cam kapsül (harita/katmanlar · konumum). Bölge, dünya ve 3B görünüm
          katmanlar panelinin "Görünüm" satırında. */}
      <Glass interactive style={[styles.controls, styles.controlStack, { top: headerHeight + 8 }]}>
        <MapControl icon={layersOpen ? 'close' : 'map-outline'} label={layersOpen ? 'Harita ayarlarını kapat' : 'Harita, katmanlar ve görünüm'}
          active={layersOpen} onPress={() => { haptics.selection(); setLayersOpen((value) => !value); }} />
        <View style={styles.controlDivider} />
        <MapControl icon={userPoint ? 'navigate' : 'navigate-outline'} label="Konumuma git" onPress={() => { void locateMe(); }} />
      </Glass>

      {layersOpen ? <View style={[styles.layersAnchor, { top: headerHeight + 8, width: Math.min(272, screenWidth - spacing.sm * 2 - 52) }]}>
        <Glass style={styles.layersPanel}>
          <View style={styles.layersHead}>
            <Text style={styles.layersTitle}>Harita</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Katmanları kapat" hitSlop={10} onPress={() => setLayersOpen(false)} style={styles.close}>
              <Ionicons name="close" size={16} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView style={{ maxHeight: Math.max(168, screenHeight - headerHeight - insets.bottom - 104) }}
            contentContainerStyle={styles.layersBody} showsVerticalScrollIndicator={false} nestedScrollEnabled>
            <View style={styles.viewRow}>
              <ViewAction icon="home-outline" label={current && scope === 'Rota' ? 'Rota' : 'Bölgem'}
                onPress={() => { haptics.selection(); setLayersOpen(false); if (current && scope === 'Rota') fitRoute(current); else center(regionCamera(region, regionPoint)); }} />
              <ViewAction icon="earth-outline" label="Dünya" onPress={() => { haptics.selection(); setLayersOpen(false); setSelected(null); center(worldRegion); }} />
              {!openTiles ? <ViewAction icon="cube-outline" label={pitched ? 'Düz' : '3B'} active={pitched} onPress={togglePitch} /> : null}
            </View>
            <View style={styles.baseRow}>{layers.map((kind) => {
              const active = mapType === kind;
              return <Pressable key={kind} accessibilityRole="radio" accessibilityState={{ checked: active }} onPress={() => { haptics.selection(); setMapType(kind); setLayerNotice(layerNames[kind]); }}
                style={[styles.baseTile, active && styles.baseTileActive]}>
                <View style={[styles.baseSwatch, { backgroundColor: kind === 'veyora' ? '#F4F0E7' : kind === 'standard' ? '#F2E3B8' : kind === 'terrain' ? '#D9E2C8' : '#3E4B3A' }]}>
                  {kind === 'hybrid' || kind === 'veyora' ? <View style={[styles.baseRoad, kind === 'veyora' && { backgroundColor: '#F39A4E' }]} /> : null}
                </View>
                <Text style={[styles.baseLabel, active && styles.baseLabelActive]} numberOfLines={1}>{layerNames[kind]}</Text>
              </Pressable>;
            })}</View>
            <Text style={styles.layersSub}>KATMANLAR</Text>
            <LayerToggle icon="apps-outline" color={colors.greenDark} label="Yoğun gösterim" detail={dense ? 'Haritada ' + pinLimit + ' işarete kadar' : 'Sade: en önemli ' + pinLimit + ' işaret'}
              value={dense} onPress={() => { haptics.selection(); setDense((value) => !value); }} />
            <LayerToggle icon="trail-sign-outline" color={pathStyle['hiking-route'].color} label="Patikalar" detail="İşaretli yürüyüş rotaları ve yakın patikalar" value={overlays.trails} onPress={() => toggleOverlay('trails')} />
            <LayerToggle icon="bicycle-outline" color={pathStyle.cycleway.color} label="Bisiklet" detail="Bisiklet yolları, şeritleri ve rotaları" value={overlays.cycling} onPress={() => toggleOverlay('cycling')} />
            <LayerToggle icon="bed-outline" color="#6A55B0" label="Oteller" detail="Otel, pansiyon, hostel, kamp" value={overlays.lodging} onPress={() => toggleOverlay('lodging')} />
            {!webMap ? <LayerToggle icon="car-outline" color={colors.coral} label="Trafik" detail="Canlı trafik yoğunluğu" value={overlays.traffic} onPress={() => toggleOverlay('traffic')} last /> : null}
            {overlays.trails || overlays.cycling ? <View style={styles.legend}>
              {([...(overlays.trails ? ['hiking-route', 'trail', 'track'] : []), ...(overlays.cycling ? ['cycleway'] : [])] as Array<keyof typeof pathStyle>).map((kind) => <View key={kind} style={styles.legendItem}>
                <View style={[styles.legendLine, { backgroundColor: pathStyle[kind].color }, pathStyle[kind].dash ? styles.legendDashed : null]} />
                <Text style={styles.legendText}>{pathStyle[kind].label}</Text>
              </View>)}
              {pathStatus === 'error' ? <View>
                {bundledPaths.length ? <Text style={styles.legendNote}>Kayıtlı yürüyüş rotaları gösteriliyor.</Text> : null}
                <Pressable accessibilityRole="button" onPress={() => setTrailRetry((value) => value + 1)}>
                  <Text style={styles.layersLink}>Canlı patikaları yeniden yükle</Text>
                </Pressable>
              </View> : <Text accessibilityLiveRegion="polite" style={styles.legendNote}>
                {pathStatus === 'loading' ? bundledPaths.length ? 'Kayıtlı rotalar gösteriliyor. Çevredeki patikalar yükleniyor…' : 'Yürüyüş yolları yükleniyor…'
                  : !pathsOn ? 'Yerel yollar için yakınlaş.'
                    : detailedPaths ? visiblePaths.length + ' yol parçası' : 'Tekil patikaları görmek için yakınlaş.'}
              </Text>}
            </View> : null}
            {overlays.lodging && viewport.latitudeDelta > 0.6 ? <Text style={styles.legendNote}>Otelleri görmek için yakınlaş.</Text> : null}
            <Text style={styles.layersSub}>ÇEVRİMDIŞI</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={offlineJob?.busy ? 'İndirmeyi durdur' : 'Bu bölgeyi çevrimdışı kullanmak için indir'}
              onPress={downloadVisibleArea} style={[styles.toggleRow, styles.toggleDivider]}>
              <View style={[styles.toggleIcon, { backgroundColor: colors.green + '1F' }]}>
                {offlineJob?.busy ? <ActivityIndicator size="small" color={colors.green} /> : <Ionicons name="cloud-download-outline" size={17} color={colors.green} />}
              </View>
              <View style={styles.flex}>
                <Text style={styles.toggleLabel}>{offlineJob?.busy ? 'İndiriliyor · durdurmak için dokun' : 'Bu bölgeyi indir'}</Text>
                <Text style={styles.toggleDetail} numberOfLines={2}>{offlineJob?.text ?? 'Yerler ve fotoğraflar internetsiz görünsün (harita altlığı hariç)'}</Text>
              </View>
            </Pressable>
            {offlineAreas.map((item) => <View key={item.id} style={styles.toggleRow}>
              <Ionicons name="checkmark-circle" size={17} color={colors.green} />
              <Pressable style={styles.flex} accessibilityRole="button" accessibilityLabel={item.name + ' bölgesine git'}
                onPress={() => { haptics.selection(); setLayersOpen(false); center(item.area); }}>
                <Text style={styles.toggleLabel} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.toggleDetail} numberOfLines={1}>{item.places + ' yer · ' + item.photos + ' fotoğraf · ' + shortDate(new Date(item.at))}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={item.name + ' kaydını listeden kaldır'} hitSlop={10}
                onPress={() => { void forgetOfflineArea(item.id).then(listOfflineAreas).then(setOfflineAreas); }}>
                <Ionicons name="close" size={16} color={colors.muted} />
              </Pressable>
            </View>)}
            {overlays.trails || overlays.cycling ? <Text style={styles.layersCredit}>
              {['OpenStreetMap katkıcıları (ODbL)', overlays.trails ? tileLayers.hikingRoutes.credit : '', overlays.cycling ? tileLayers.cycleInfra.credit : ''].filter(Boolean).join(' · ')}
            </Text> : null}
            {overlays.trails ? <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(peakVisorTurkeyGuide).catch(() => undefined); }}>
              <Text style={styles.layersLink}>PeakVisor Türkiye yürüyüş rehberi</Text>
            </Pressable> : null}
          </ScrollView>
        </Glass>
      </View> : null}

      {/* Alt katman: yer şeridi, yer kartı veya rota paneli */}
      <View pointerEvents="box-none" style={[styles.bottom, { bottom: bottomOffset }]} onLayout={(event) => setBottomHeight(event.nativeEvent.layout.height + bottomOffset)}>
        {fixing ? <Glass style={[styles.panel, styles.fixBanner]}>
          <Ionicons name="locate" size={20} color={colors.greenDark} />
          <View style={styles.flex}>
            <Text style={ui.itemTitle} numberOfLines={1}>{fixing.name}</Text>
            <Text style={ui.muted}>{openTiles ? 'Doğru konuma basılı tut' : 'Haritada doğru konuma dokun'}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => setFixing(null)} style={styles.fixCancel}><Text style={styles.link}>Vazgeç</Text></Pressable>
        </Glass> : null}
        {pin && !fixing && !navigating ? <Glass style={[styles.panel, styles.pinCard]}>
          <View style={styles.pinHead}>
            <View style={styles.pinBadge}><Ionicons name="location" size={20} color={colors.onDark} /></View>
            <View style={styles.flex}>
              <Text style={ui.itemTitle} numberOfLines={2}>{pin.loading ? 'Adres bulunuyor…' : pin.title || 'İşaretli konum'}</Text>
              <Text style={ui.muted} numberOfLines={1}>{[pin.subtitle || pin.point.latitude.toFixed(5) + ', ' + pin.point.longitude.toFixed(5),
                distanceLabel(pin.point)].filter(Boolean).join(' · ')}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Paylaş" hitSlop={8} onPress={() => { void sharePin(); }} style={styles.pinIcon}>
              <Ionicons name="share-outline" size={20} color={colors.ink} /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Kapat" hitSlop={8} onPress={clearPin} style={styles.pinIcon}>
              <Ionicons name="close" size={22} color={colors.muted} /></Pressable>
          </View>
          <View style={styles.pinActions}>
            {scope === 'Rota' ? <>
              <SpringPressable accessibilityRole="button" onPress={pinAsDestination} style={[styles.pinPrimary, { backgroundColor: routeTone }]}>
                <Ionicons name="flag" size={17} color={colors.onDark} /><Text style={styles.pinPrimaryText}>Varış yap</Text>
              </SpringPressable>
              <Pressable accessibilityRole="button" onPress={pinAsOrigin} style={styles.pinSecondary}>
                <Ionicons name="radio-button-on" size={16} color={colors.ink} /><Text style={styles.pinSecondaryText}>Başlangıç yap</Text>
              </Pressable>
            </> : <>
              <SpringPressable accessibilityRole="button" onPress={pinDirections} style={[styles.pinPrimary, { backgroundColor: routeTone }]}>
                <Ionicons name="navigate" size={17} color={colors.onDark} /><Text style={styles.pinPrimaryText}>Yol tarifi</Text>
              </SpringPressable>
              <Pressable accessibilityRole="button" onPress={pinAsOrigin} style={styles.pinSecondary}>
                <Ionicons name="radio-button-on" size={16} color={colors.ink} /><Text style={styles.pinSecondaryText}>Buradan başla</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Keşif olarak ekle" onPress={pinDiscovery} style={styles.pinSquare}>
                <Ionicons name="add" size={20} color={colors.ink} />
              </Pressable>
            </>}
          </View>
        </Glass> : null}
        {scope === 'Keşif' && selected && !fixing && !pin ? <PlaceDetail place={selected} point={selectedPoint} distance={distanceLabel(selectedPoint)}
          onFixLocation={() => { haptics.selection(); setFixing(selected); }}
          saved={savedPlaceIds.includes(selected.id)} visited={visitedPlaceIds.includes(selected.id)} planned={plannedPlaceIds.includes(selected.id)}
          onClose={() => setSelected(null)} onSave={() => { haptics.light(); toggleSaved(selected.id); }} onVisited={() => {
            if (visitedPlaceIds.includes(selected.id)) haptics.light(); else celebrateVisit(selected);
            toggleVisited(selected.id);
          }}
          onPlan={() => { haptics.light(); togglePlanned(selected.id); }} onDirections={() => { void directionsTo(selected); }}
          onShare={() => { void sharePlace(selected); }} onTrip={() => setTripPicker(selected)}
          nearby={nearbySelected} onNearby={(place) => select(place, { pan: true })} /> : null}

        {scope === 'Keşif' && !selected && !pin && !zoomedOut && carouselItems.length ? <FlatList
          ref={carousel}
          key={filter}
          data={carouselItems}
          horizontal
          keyExtractor={({ place }) => place.id}
          showsHorizontalScrollIndicator={false}
          snapToInterval={CARD_WIDTH + CARD_GAP}
          decelerationRate="fast"
          initialScrollIndex={focusedIndex > 0 ? focusedIndex : undefined}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          getItemLayout={(_, index) => ({ length: CARD_WIDTH + CARD_GAP, offset: (CARD_WIDTH + CARD_GAP) * index, index })}
          onScrollToIndexFailed={() => undefined}
          contentContainerStyle={{ paddingHorizontal: (screenWidth - CARD_WIDTH) / 2 - CARD_GAP / 2 }}
          onMomentumScrollEnd={(event) => focusFromCarousel(Math.round(event.nativeEvent.contentOffset.x / (CARD_WIDTH + CARD_GAP)))}
          renderItem={({ item }) => <MiniCard place={item.place} focused={item.place.id === focusedId} saved={savedPlaceIds.includes(item.place.id)}
            visited={visitedPlaceIds.includes(item.place.id)} distance={distanceLabel(item.point)} onPress={() => select(item.place, { pan: true })} />}
        /> : null}

        {scope === 'Rota' && !pin ? <Animated.View style={[styles.panel, styles.routePanel, {
          transform: [{ translateY: panelDrag.interpolate({ inputRange: [-80, 0, 600], outputRange: [-24, 0, 600], extrapolate: 'clamp' }) }],
        }]}>
          <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
          <View {...panelPan.panHandlers}>
          <Pressable accessibilityRole="button" accessibilityLabel={!panelOpen ? 'Paneli aç' : panelTall ? 'Paneli küçült' : 'Paneli kapat'}
            accessibilityHint="Yukarı ya da aşağı sürükleyerek de boyutunu değiştirebilirsin"
            onPress={() => { haptics.selection(); if (!panelOpen) { setPanelOpen(true); setPanelTall(false); } else if (panelTall) setPanelTall(false); else setPanelOpen(false); }} style={styles.panelHead}>
            <View style={styles.grabber} />
            <View style={styles.panelTitleRow}>
              {current ? <View style={styles.flex}>
                <View style={styles.summaryLine}>
                  <Text style={[styles.duration, { color: routeTone }]}>{formatDuration(current.durationSeconds)}</Text>
                  <Text style={styles.summaryDistance}>{formatDistance(current.distanceMeters)}</Text>
                </View>
                <Text style={ui.muted}>Varış {arrivalTime(current.durationSeconds)} · {routePreferences.mode === 'Trekking' ? 'Patika' : routePreferences.mode}{stops.length ? ' · ' + stops.length + ' durak' : ''}</Text>
              </View> : <View style={styles.flex}>
                <Text style={styles.panelTitle}>Rota seçenekleri</Text>
                <Text style={ui.muted}>{stops.length ? stops.length + ' ara durak · ' : ''}{routePreferences.mode}</Text>
              </View>}
              {current ? <IconButton icon={isSaved ? 'bookmark' : 'bookmark-outline'} label={isSaved ? 'Rotayı kayıtlardan çıkar' : 'Rotayı kaydet'} selected={isSaved} onPress={saveRoute} /> : null}
              <Ionicons name={panelOpen ? 'chevron-down' : 'chevron-up'} size={20} color={colors.muted} />
            </View>
          </Pressable>
          </View>
          {panelOpen ? <ScrollView style={{ maxHeight: panelTall ? Math.round(screenHeight * 0.6) : Math.min(290, Math.round(screenHeight * 0.33)) }}
            contentContainerStyle={styles.panelBody} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
            {!current ? <>
              <View style={styles.inlineChoices}>{modes.map(({ label, icon }) => <Choice key={label} label={label} icon={icon}
                selected={routePreferences.mode === label} onPress={() => { preferredAlternative.current = 0; setRoutePreferences({ mode: label }); }} />)}</View>
              {dayStops.length ? <View style={styles.stopsToggle}>
                <Ionicons name="sparkles" size={17} color={routeTone} />
                <Text style={[ui.muted, styles.flex]}>{'Gün planı · ' + dayStops.length + ' ara durak'}</Text>
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { haptics.selection(); setDayStops([]); }}>
                  <Text style={styles.link}>Çıkar</Text>
                </Pressable>
              </View> : null}
              {plannedPlaceIds.length && !dayStops.length ? <View style={styles.stopsToggle}>
                <Ionicons name="flag-outline" size={17} color={useStops ? routeTone : colors.muted} />
                <Text style={[ui.muted, styles.flex]}>{useStops ? plannedPlaceIds.length + ' planlı durak bu rotaya dahil'
                  : plannedPlaceIds.length + ' planlı durağın var · rota doğrudan hesaplanır'}</Text>
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { haptics.selection(); setUseStops((value) => !value); }}>
                  <Text style={styles.link}>{useStops ? 'Çıkar' : 'Rotaya ekle'}</Text>
                </Pressable>
              </View> : null}
              {(useStops ? plannedPlaceIds : []).map((id, index) => <View style={styles.stopRow} key={id}>
                <Text style={styles.stopNumber}>{index + 1}</Text>
                <Text style={[ui.itemTitle, styles.flex]} numberOfLines={1}>{stops.find(({ place }) => place.id === id)?.place.name ?? 'Konumu eksik durak'}</Text>
                {index > 0 ? <IconButton icon="chevron-up" label="Durağı yukarı taşı" onPress={() => moveStop(index)} /> : null}
                <IconButton icon="close" label="Durağı çıkar" onPress={() => togglePlanned(id)} />
              </View>)}
              {serviceStops.map((item) => <View style={styles.stopRow} key={item.id}>
                <View style={[styles.alongIcon, { backgroundColor: serviceMeta[item.kind].color + '1F' }]}><Ionicons name={serviceMeta[item.kind].icon} size={16} color={serviceMeta[item.kind].color} /></View>
                <Text style={[ui.itemTitle, styles.flex]} numberOfLines={1}>{item.name}</Text>
                <IconButton icon="close" label="Durağı çıkar" onPress={() => setServiceStops((list) => list.filter((stop) => stop.id !== item.id))} />
              </View>)}
              <View style={styles.inlineChoices}>
                <Choice icon="eye-outline" label="Manzaralı durak öner" selected={routePreferences.scenic} onPress={() => setRoutePreferences({ scenic: !routePreferences.scenic })} />
                {routePreferences.mode === 'Araç' ? <Choice icon="card-outline" label="Ücretli yoldan kaçın"
                  selected={routePreferences.avoidTolls} onPress={() => setRoutePreferences({ avoidTolls: !routePreferences.avoidTolls })} /> : null}
              </View>
              {routePreferences.mode === 'Trekking' ? <Text style={ui.muted}>Uygun patikalar yürüyüş ağına göre seçilir. Zemin ve erişim bilgisi yerel kayıtlara bağlıdır.</Text> : null}
              <ActionButton icon="navigate" title={routeBusy ? 'Rota hesaplanıyor' : 'Rota hesapla'} onPress={calculate} busy={routeBusy} />
            </> : <>
              {/* Rota hazırken ulaşım türü değiştirilebilir: seçince rota o türe göre hemen yeniden hesaplanır. */}
              <View style={styles.travelModes}>{travelModes.map(({ mode, label, icon }) => {
                const active = routePreferences.mode === mode;
                return <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={label + ' ile git'}
                  onPress={() => {
                    if (active || routeBusy) return;
                    haptics.selection();
                    preferredAlternative.current = 0;
                    setRoutePreferences({ mode });
                    setRecalcRequest((value) => value + 1);
                  }}
                  style={[styles.travelMode, active && { backgroundColor: routeTone, borderColor: routeTone }]}>
                  <Ionicons name={icon} size={17} color={active ? colors.onDark : colors.ink} />
                  <Text style={[styles.travelModeText, active && { color: colors.onDark }]}>{label}</Text>
                </Pressable>;
              })}</View>
              {stops.length ? <View style={styles.stopsToggle}>
                <Ionicons name="flag" size={17} color={routeTone} />
                <Text style={[ui.muted, styles.flex]}>{stops.length + ' ara durak dahil · ' + formatDistance(current.distanceMeters)}</Text>
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { haptics.selection(); setUseStops(false); setDayStops([]); setRecalcRequest((value) => value + 1); }}>
                  <Text style={styles.link}>Duraksız hesapla</Text>
                </Pressable>
              </View> : null}
              <View style={styles.routeActions}>
                <SpringPressable accessibilityRole="button" accessibilityLabel="Navigasyonu başlat" onPress={() => { void startNavigation(); }} style={[styles.startButton, { backgroundColor: routeTone }]}>
                  <Ionicons name="navigate" size={18} color={colors.onDark} />
                  <Text style={styles.startText}>Başlat</Text>
                </SpringPressable>
                <IconButton icon="open-outline" label={apple ? 'Apple Haritalar’da aç' : 'Google Maps’te aç'} onPress={() => { void openNavigation(); }} />
                <IconButton icon="share-outline" label="Rotayı paylaş" onPress={() => { void shareRoute(); }} />
                <IconButton icon="options-outline" label="Rotayı düzenle" onPress={clearRoute} />
              </View>
              {routes.length === 1 && moreRoutesBusy ? <View style={styles.moreRoutes}><ActivityIndicator size="small" color={routeTone} /><Text style={ui.muted}>Alternatif yollar aranıyor…</Text></View> : null}
              {routes.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.altRow}>{routes.map((item, index) => {
                const active = index === activeIndex;
                return <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ checked: active }}
                  onPress={() => { haptics.selection(); setActiveIndex(index); preferredAlternative.current = index; fitRoute(item); }}
                  style={[styles.altCard, active && { borderColor: routeTone, backgroundColor: routeTone + '12' }]}>
                  <Text style={[styles.altLabel, active && { color: routeTone }]}>{routeMeta[item.id]?.label ?? item.label ?? (index === 0 ? 'Önerilen' : 'Alternatif ' + index)}</Text>
                  <Text style={styles.altTime}>{formatDuration(item.durationSeconds)}</Text>
                  <Text style={styles.altMeta}>{formatDistance(item.distanceMeters)}{index ? ' · ' + durationDelta(item.durationSeconds, routes[0].durationSeconds) : ''}</Text>
                  {(routeMeta[item.id]?.hasToll ?? item.hasToll) !== undefined && routePreferences.mode === 'Araç'
                    ? <Text style={[styles.altMeta, { color: (routeMeta[item.id]?.hasToll ?? item.hasToll) ? colors.coral : colors.greenDark }]}>{(routeMeta[item.id]?.hasToll ?? item.hasToll) ? 'Ücretli kesim var' : 'Ücretsiz'}</Text> : null}
                </Pressable>;
              })}</ScrollView> : null}
              {routePreferences.mode === 'Araç' ? <Text style={ui.muted}>{routePreferences.avoidTolls
                ? 'Bilinen ücretli kesimler dışlandı. Ücret bilgisi harita kayıtlarına bağlıdır.'
                : 'Önizlemede canlı trafik ve geçiş ücretleri gösterilmez.'}</Text> : null}
              {routePreferences.mode === 'Araç' ? <View style={styles.drivingNote}>
                <Ionicons name="shield-checkmark-outline" size={19} color={colors.greenDark} />
                <View style={styles.flex}>
                  <Text style={ui.itemTitle}>{isNightDriving(new Date(), current.coordinates[0]) ? 'Gece sürüşü' : 'Sürüş bilgisi'}</Text>
                  <Text style={ui.muted}>Yoldaki levha, ışık ve görevli talimatları önceliklidir.</Text>
                  {current.durationSeconds >= 3600 ? <Text style={ui.muted}>Navigasyonda her saatte mola hatırlatılır.</Text> : null}
                </View>
              </View> : null}
              {routeTowns.length > 1 ? <RouteTowns towns={routeTowns} durationSeconds={current.durationSeconds} distanceMeters={current.distanceMeters} tone={routeTone}
                onShowTown={showTown} onShowPlace={showStay} onAddStay={addStay} /> : null}
              {routePreferences.scenic ? <>
                <View style={styles.alongHead}>
                  <Text style={[ui.eyebrow, styles.panelLabel, styles.flex]}>YOL ÜSTÜNDE DURAKLAR</Text>
                  {corridorStatus === 'loading' ? <ActivityIndicator size="small" color={colors.green} /> : null}
                </View>
                {suggestions.map(({ place, distance }) => <View style={styles.stopRow} key={place.id}>
                  <View style={[styles.alongIcon, { backgroundColor: toneFor(place) + '1F' }]}><Ionicons name={place.icon} size={16} color={toneFor(place)} /></View>
                  <View style={styles.flex}>
                    <Text style={ui.itemTitle} numberOfLines={1}>{place.name}</Text>
                    <Text style={ui.muted} numberOfLines={1}>{[place.typeLabel ?? place.category, distance < 150 ? 'yolun hemen kenarında' : 'yoldan ' + formatDistance(distance), place.lesserKnown ? 'az bilinen' : ''].filter(Boolean).join(' · ')}</Text>
                  </View>
                  <IconButton icon="add" label={place.name + ' durağını ekle'} onPress={() => { haptics.light(); setUseStops(true); togglePlanned(place.id); setRecalcRequest((value) => value + 1); }} />
                </View>)}
                {!suggestions.length && corridorStatus !== 'loading' ? <Text style={ui.muted}>{corridorStatus === 'error' ? 'Yol üstü yerler yüklenemedi.' : 'Bu rotanın yakınında kayıtlı seyir noktası ya da tarihî yer bulunamadı.'}</Text> : null}
              </> : null}
              {routePreferences.mode !== 'Trekking' ? <>
                <View style={styles.alongHead}>
                  <Text style={[ui.eyebrow, styles.panelLabel, styles.flex]}>YOL ÜSTÜ HİZMETLER</Text>
                  {servicesStatus === 'loading' ? <ActivityIndicator size="small" color={colors.green} /> : null}
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.serviceTabs}>
                  {(['fuel', 'food', 'rest', 'ev'] as ServiceKind[]).map((kind) => {
                    const count = services.filter((item) => item.kind === kind).length;
                    const active = serviceKind === kind;
                    return <Pressable key={kind} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => { haptics.selection(); setServiceKind(kind); }}
                      style={[styles.serviceTab, active && { backgroundColor: serviceMeta[kind].color, borderColor: serviceMeta[kind].color }]}>
                      <Ionicons name={serviceMeta[kind].icon} size={14} color={active ? colors.onDark : serviceMeta[kind].color} />
                      <Text style={[styles.serviceTabText, active && { color: colors.onDark }]}>{serviceMeta[kind].short}{count ? ' · ' + count : ''}</Text>
                    </Pressable>;
                  })}
                </ScrollView>
                {(servicesExpanded ? shownServices.slice(0, 60) : shownServices.slice(0, 6)).map((item) => {
                  const added = serviceStops.some((stop) => stop.id === item.id);
                  return <Pressable key={item.id} accessibilityRole="button" onPress={() => focusService(item)} style={styles.stopRow}>
                    <View style={[styles.alongIcon, { backgroundColor: serviceMeta[item.kind].color + '1F' }]}><Ionicons name={serviceMeta[item.kind].icon} size={16} color={serviceMeta[item.kind].color} /></View>
                    <View style={styles.flex}>
                      <Text style={ui.itemTitle} numberOfLines={1}>{item.name}{item.brand ? ' · ' + item.brand : ''}</Text>
                      <Text style={ui.muted} numberOfLines={1}>{[formatDistance(item.alongMeters) + ' sonra', item.offsetMeters < 120 ? 'yol kenarında' : 'rotadan ' + formatDistance(item.offsetMeters),
                        item.local ? 'yöresel' : item.cuisine, item.fuels?.join('/')].filter(Boolean).join(' · ')}</Text>
                    </View>
                    <IconButton icon={added ? 'checkmark' : 'add'} label={added ? item.name + ' eklendi' : item.name + ' durağını ekle'} selected={added} onPress={() => { if (!added) addServiceStop(item); }} />
                  </Pressable>;
                })}
                {shownServices.length > 6 ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setServicesExpanded((value) => !value); }} style={styles.moreRoutes}>
                  <Ionicons name={servicesExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.green} />
                  <Text style={styles.link}>{servicesExpanded ? 'Daha az göster' : 'Rota boyunca tümü (' + shownServices.length + ')'}</Text>
                </Pressable> : null}
                {servicesStatus === 'error' ? <ActionButton secondary icon="refresh-outline" title="Yol üstü hizmetleri yeniden yükle"
                  onPress={() => setServicesRetry((value) => value + 1)} /> : null}
                {!shownServices.length && servicesStatus === 'idle' ? <Text style={ui.muted}>Bu rota çevresinde kayıtlı {serviceMeta[serviceKind].short.toLocaleLowerCase('tr-TR')} noktası bulunamadı.</Text> : null}
              </> : null}
              <Choice icon="list-outline" label={showSteps ? 'Yol tarifini gizle' : 'Adım adım yol tarifi'} selected={showSteps} onPress={() => setShowSteps((value) => !value)} />
              {showSteps ? current.steps.slice(0, stepLimit).map((step, index) => <View key={index} style={styles.stepRow}>
                <View style={[styles.stepIcon, { backgroundColor: routeTone + '1A' }]}><Ionicons name={stepIcon(step.instruction)} size={16} color={routeTone} /></View>
                <View style={[styles.stepBody, index < Math.min(stepLimit, current.steps.length) - 1 && styles.stepDivider]}>
                  <Text style={styles.stepText}>{step.instruction}</Text>
                  {step.distanceMeters > 0 ? <Text style={styles.stepMeta}>{formatDistance(step.distanceMeters)}{step.durationSeconds >= 60 ? ' · ' + formatDuration(step.durationSeconds) : ''}</Text> : null}
                </View>
              </View>) : null}
              {showSteps && current.steps.length > stepLimit ? <ActionButton secondary title="Sonraki adımlar" icon="chevron-down" onPress={() => setStepLimit(stepLimit + 12)} /> : null}
              <Text style={styles.credit}>Rota · {current.source ?? 'OSRM'} · {mapLabel}</Text>
            </>}
            {routeError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{routeError}</Text> : null}
          </ScrollView> : null}
        </Animated.View> : null}
      </View>
      <View pointerEvents="box-none" style={[styles.dockWrap, { bottom: dockBottom }]}>
        <MapDock width={screenWidth - 32} compact={tabCompact} explore={scope === 'Keşif'} badge={plannedPlaceIds.length}
          filter={filter} filters={mapFilters} onFilter={chooseFilter} onSearch={openPlaceSearch} onRoute={routeScope} onDayPlan={openDayPlan}
          onExpand={expandTabs} onNavigate={goToTab} />
      </View>
      </>}

      {/* Yol üstü hizmet kartı: navigasyonda alt panelin üstünü kaplar, planlamada kartların yerinde. */}
      {serviceCard && (navigating || scope === 'Rota') ? <View pointerEvents="box-none" style={[styles.serviceOverlay, { bottom: navigating ? insets.bottom + 8 : bottomOffset }]}>
        <ServiceCard service={serviceCard} added={serviceStops.some((stop) => stop.id === serviceCard.id)} along={navigating ? progress?.along : undefined}
          night={nightNavigation} onAdd={() => addServiceStop(serviceCard)} onClose={() => setServiceCard(null)}
          onDestination={navigating ? undefined : () => {
            setDestination({ name: serviceCard.brand ?? serviceCard.name, point: serviceCard.point });
            setServiceCard(null);
            setRecalcRequest((value) => value + 1);
          }} />
      </View> : null}

      {searchField ? <SearchSheet key={searchField} title={searchField === 'origin' ? 'Başlangıç noktası' : 'Varış noktası'} visible
        region={region} places={searchablePlaces} placeholder="Adres, mahalle, dükkân, şehir veya koordinat" near={userPoint ?? regionPoint}
        initialQuery={searchField === 'origin' && origin.current ? '' : (searchField === 'origin' ? origin.name : destination.name)}
        onClose={() => setSearchField(null)}
        onPlace={(place) => { const point = getPlaceCoordinates(place); if (point) setEndpoint(searchField, { name: place.name, point }); }}
        onLocation={(result) => setEndpoint(searchField, { name: result.name, point: result.point })}
        leadingAction={searchField === 'origin' ? <SearchResultRow title="Mevcut konum" detail={origin.current ? 'Başlangıç noktası seçili' : 'Buradan yola çık'}
          icon="navigate-outline" onPress={() => setEndpoint('origin', currentEndpoint)} /> : undefined} /> : null}
      <DayPlanSheet visible={dayPlanOpen} start={dayPlanStart} startLabel={userPoint ? 'Bulunduğun yer' : region === 'Türkiye' || region === 'Tüm dünya' ? 'Harita merkezi' : region}
        places={places} visitedIds={visitedPlaceIds} onClose={() => setDayPlanOpen(false)} onStart={startDayPlan} />
      <SearchSheet title="Haritada ara" visible={placeSearch} region={region} places={searchablePlaces} onClose={() => setPlaceSearch(false)}
        near={userPoint ?? (viewport ? { latitude: viewport.latitude, longitude: viewport.longitude } : regionPoint)}
        placeholder="Yer, adres, mahalle, dükkân veya koordinat"
        onPlace={(place) => { setPlaceSearch(false); setScope('Keşif'); setFilter('Tümü'); select(place, { zoom: true }); }}
        onLocation={({ point, span }) => { setPlaceSearch(false); setScope('Keşif'); setFilter('Tümü'); setSelected(null); center({ ...point, latitudeDelta: span, longitudeDelta: span }); }} />
      <TripPickerSheet place={tripPicker} trips={trips} onClose={() => setTripPicker(null)} onPick={(tripId, day) => { if (tripPicker) addToTripDay(tripId, day, tripPicker); }}
        onCreate={() => { setTripPicker(null); navigation.navigate('Geziler'); }} />
      <AddDiscoveryModal visible={Boolean(draftPoint)} region={region} initialPoint={draftPoint} onClose={() => setDraftPoint(undefined)} onSubmit={addDiscovery} />
    </View>
  );
}

type PinProps = { place: Place; point: GeoPoint; active: boolean; saved: boolean; visited: boolean; onPressId: (id: string) => void };

function useMarkerArtworkTracking(needsOverlay: boolean, artwork: CartoonIconName) {
  const [tracking, setTracking] = useState(needsOverlay);
  useEffect(() => {
    if (!needsOverlay) return;
    setTracking(true);
    const timer = setTimeout(() => setTracking(false), 500);
    return () => clearTimeout(timer);
  }, [needsOverlay, artwork]);
  return needsOverlay && tracking;
}

/**
 * Yer işareti. Normalde hazır görsel (hızlı, dondurulmuş); yalnızca seçili yer büyük canlı görünümle çizilir.
 * Ucu tam yerin üstüne oturur (Apple'da centerOffset; eskiden Apple anchor'u yok saydığı için pin aşağı kayıyordu).
 */
const PinMarker = memo(function PinMarker({ place, point, active, saved, visited, onPressId }: PinProps) {
  const icon = saved && !active ? 'bookmark' : place.details?.unesco ? 'spark' : cartoonPlaceIcon(place);
  const tracking = useMarkerArtworkTracking(active || visited, icon);
  // Apple Haritalar ölçüsünde, daha az kalabalık: 34 pt (seçili 46 pt).
  const size = active ? 46 : 34;
  const artwork = { name: icon, size, checked: visited };
  const anchor = { x: 0.5, y: 0.96 };
  const centerOffset = { x: 0, y: -Math.round(size * (anchor.y - 0.5)) };
  const press = (event: { stopPropagation?: () => void }) => { event.stopPropagation?.(); onPressId(place.id); };
  if (!active && !visited) {
    return <Marker coordinate={point} image={cartoonIcons[icon]} artwork={artwork} anchor={anchor} centerOffset={centerOffset} title={place.name}
      tracksViewChanges={false} zIndex={1} onPress={press} accessibilityLabel={place.name} />;
  }
  return <Marker coordinate={point} title={place.name} artwork={artwork} anchor={anchor} centerOffset={centerOffset}
    tracksViewChanges={active || tracking} zIndex={active ? 10 : 2} onPress={press} accessibilityLabel={place.name}>
    <View style={styles.pinWrap}>
      <CartoonIcon name={icon} size={size} />
      {visited ? <View style={styles.pinCheck}><Ionicons name="checkmark" size={9} color={colors.onDark} /></View> : null}
    </View>
  </Marker>;
}, (prev, next) => prev.place.id === next.place.id && prev.active === next.active && prev.saved === next.saved && prev.visited === next.visited
  && prev.place.name === next.place.name && prev.place.details?.unesco === next.place.details?.unesco
  && prev.place.typeLabel === next.place.typeLabel && prev.place.category === next.place.category && prev.place.author === next.place.author
  && prev.point.latitude === next.point.latitude && prev.point.longitude === next.point.longitude && prev.onPressId === next.onPressId);

/** Yol üstü hizmet işareti: hazır görsel rozet (akaryakıt, lezzet, mola, şarj); durak olarak eklenince büyür. */
const ServiceMarker = memo(function ServiceMarker({ service, added, onPress }: { service: RoadService; added: boolean; onPress: () => void }) {
  const icon = service.kind;
  const tracking = useMarkerArtworkTracking(added, icon);
  const size = added ? 44 : 40;
  return <Marker coordinate={service.point} image={added ? undefined : cartoonIcons[icon]} anchor={{ x: 0.5, y: 0.5 }}
    artwork={{ name: icon, size, checked: added }}
    tracksViewChanges={tracking} zIndex={added ? 9 : 4} title={service.name} description={service.brand}
    onPress={(event) => { event.stopPropagation?.(); onPress(); }}>
    {added ? <View style={styles.pinWrap}><CartoonIcon name={icon} size={size} />
      <View style={styles.pinCheck}><Ionicons name="checkmark" size={9} color={colors.onDark} /></View>
    </View> : null}
  </Marker>;
});

function Thumb({ place, size }: { place: Place; size: number }) {
  const [failed, setFailed] = useState(false);
  const image = placeImage(place);
  const tone = toneFor(place);
  const frame = { width: size, height: size, borderRadius: size * 0.28 };
  if (image && !failed) return <Image source={image} style={[styles.thumb, frame]} onError={() => setFailed(true)} />;
  return <View style={[styles.thumb, frame, { backgroundColor: tone + '1F' }]}><CartoonIcon name={cartoonPlaceIcon(place)} size={size * 0.65} /></View>;
}

function MiniCard({ place, focused, saved, visited, distance, onPress }: {
  place: Place; focused: boolean; saved: boolean; visited: boolean; distance?: string; onPress: () => void;
}) {
  // Liquid Glass kart: harita camın arkasından seçilir; üstte küçük aralıklı tür etiketi, altında ad ve uzaklık.
  return <SpringPressable accessibilityRole="button" accessibilityLabel={place.name + ', ' + place.category + (distance ? ', ' + distance : '')} scaleTo={0.97}
    onPress={onPress} style={[styles.mini, focused && styles.miniFocused]}>
    <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
    <Thumb place={place} size={60} />
    <View style={styles.flex}>
      <Text style={styles.miniEyebrow} numberOfLines={1}>{(place.typeLabel ?? place.category).toLocaleUpperCase('tr-TR')}</Text>
      <Text style={styles.miniTitle} numberOfLines={2}>{place.name}</Text>
      <Text style={ui.muted} numberOfLines={1}>{distance ? distance + (place.district ? ' · ' + place.district : '') : place.district}</Text>
      <View style={styles.miniBadges}>
        {saved ? <Ionicons name="bookmark" size={13} color={colors.coral} /> : null}
        {visited ? <Ionicons name="checkmark-circle" size={14} color={colors.green} /> : null}
        {place.author ? <Text style={styles.miniTag}>Notun</Text> : null}
        <PlaceBadges place={place} max={2} />
      </View>
    </View>
    <Ionicons name="chevron-forward" size={16} color={colors.muted} />
  </SpringPressable>;
}

function PlaceDetail({ place, point, distance, saved, visited, planned, nearby, onNearby, onClose, onSave, onVisited, onPlan, onDirections, onShare, onTrip, onFixLocation }: {
  place: Place; point?: GeoPoint; distance?: string; saved: boolean; visited: boolean; planned: boolean; nearby: Place[]; onNearby: (place: Place) => void;
  onFixLocation: () => void;
  onClose: () => void; onSave: () => void; onVisited: () => void; onPlan: () => void; onDirections: () => void; onShare: () => void; onTrip: () => void;
}) {
  const summary = usePlaceSummary(place);
  const status = locationStatus(place);
  const [failed, setFailed] = useState<string>();
  const { source: image, credit: photo } = usePlacePhoto(place);
  const showImage = image && failed !== place.id;
  // APPLE HARİTALAR YER KARTI (2 Aralık 2026): cam sayfa, tutamak; büyük ad + tür · ilçe; eylem sırası — geniş "Yol tarifi"
  // (marka renginde, altında uzaklık) ve kare cam düğmeler (Kaydet · Gittim · Paylaş); ardından büyük fotoğraf, açıklama
  // ve ikincil eylemler liste hâlinde (Rotaya ekle · Geziye ekle · Konumu düzelt).
  return <View style={[styles.panel, styles.detail]}>
    <Glass pointerEvents="none" style={StyleSheet.absoluteFill} />
    <View style={styles.grabber} />
    <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailBody} nestedScrollEnabled showsVerticalScrollIndicator={false}>
      <View style={styles.detailHead}>
        <View style={styles.flex}>
          <Text style={styles.detailTitle} numberOfLines={2}>{place.name}</Text>
          <Text style={styles.detailSub} numberOfLines={1}>{[place.typeLabel ?? place.category, place.district, place.lesserKnown ? 'saklı köşe' : ''].filter(Boolean).join(' · ')}</Text>
        </View>
        <Glass interactive style={styles.closeGlass}>
          <Pressable accessibilityRole="button" accessibilityLabel="Kartı kapat" hitSlop={10} onPress={onClose} style={styles.closeHit}>
            <Ionicons name="close" size={17} color={colors.muted} />
          </Pressable>
        </Glass>
      </View>
      <View style={styles.actionRow}>
        <SpringPressable accessibilityRole="button" accessibilityLabel={'Yol tarifi' + (distance ? ', ' + distance : '')} scaleTo={0.96} onPress={onDirections} style={styles.directions}>
          <Ionicons name="navigate" size={19} color={colors.onDark} />
          <View>
            <Text style={styles.directionsTitle}>Yol tarifi</Text>
            {distance ? <Text style={styles.directionsSub}>{distance}</Text> : null}
          </View>
        </SpringPressable>
        <SquareAction icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Kayıtlı' : 'Kaydet'} active={saved} onPress={onSave} />
        <SquareAction icon={visited ? 'checkmark-circle' : 'flag-outline'} label="Gittim" active={visited} onPress={onVisited} />
        <SquareAction icon="share-outline" label="Paylaş" onPress={onShare} />
      </View>
      {showImage ? <Image source={image} style={styles.detailPhoto} accessibilityLabel={place.name} onError={() => setFailed(place.id)} /> : null}
      {place.description && (!summary.value || place.author) ? <Text style={styles.detailText} numberOfLines={4}>{place.description}</Text> : null}
      <View style={styles.listGroup}>
        <ListAction icon={planned ? 'checkmark-circle' : 'add-circle-outline'} label={planned ? 'Rotada' : 'Rotaya ekle'} active={planned} onPress={onPlan} />
        <ListAction icon="airplane-outline" label="Geziye ekle" onPress={onTrip} />
        <ListAction icon="locate-outline" label="Konumu düzelt" onPress={onFixLocation} last />
      </View>
      <View style={styles.detailFoot}>
        <Text style={styles.verify} numberOfLines={1}>{place.verificationLabel}</Text>
        {place.sourceUrl ? <Text accessibilityRole="link" style={styles.link} onPress={() => { Linking.openURL(place.sourceUrl!).catch(() => undefined); }}>Kaynak ↗</Text> : null}
      </View>
      {photo && showImage ? <PhotoCredit photo={photo} /> : null}
      <CityBadgeNotice place={place} visited={visited} />
      <PlaceInsights place={place} summary={summary.value} summaryLoading={summary.loading} nearby={nearby} onOpenNearby={onNearby} />
      {point ? <View style={styles.coordRow}>
        <Ionicons name={status === 'approximate' ? 'alert-circle-outline' : status === 'unchecked' ? 'locate-outline' : 'checkmark-circle-outline'} size={13}
          color={status === 'approximate' ? colors.coral : status === 'unchecked' ? colors.muted : colors.green} />
        <Text style={[styles.coords, styles.flex]} selectable>{point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}
          {status === 'approximate' ? ' · konum yaklaşık, kaynak yakındaki yerleşimi gösteriyor olabilir'
            : status === 'refined' ? ' · konum OpenStreetMap ile düzeltildi' : status === 'manual' ? ' · konumu sen düzelttin'
              : status === 'exact' ? ' · konum doğrulandı' : ''}</Text>
      </View> : null}
    </ScrollView>
  </View>;
}

/** Yer kartındaki kare cam düğme (simge üstte, etiket altta); seçiliyse marka renginde cam. */
function SquareAction({ icon, label, onPress, active }: { icon: IconName; label: string; onPress: () => void; active?: boolean }) {
  return <Glass interactive prominent={active} tint={active ? colors.green : undefined} style={styles.square}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={active === undefined ? undefined : { selected: active }}
      onPress={() => { haptics.selection(); onPress(); }} style={styles.squareHit}>
      <Ionicons name={icon} size={20} color={active ? colors.onDark : colors.green} />
      <Text style={[styles.squareText, active && styles.onDarkText]} numberOfLines={1}>{label}</Text>
    </Pressable>
  </Glass>;
}

/** Yer kartında ikincil eylem satırı (Apple Haritalar'daki liste düzeni). */
function ListAction({ icon, label, onPress, active, last }: { icon: IconName; label: string; onPress: () => void; active?: boolean; last?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptics.selection(); onPress(); }}
    style={({ pressed }) => [styles.listRow, !last && styles.listDivider, pressed && ui.pressed]}>
    <Ionicons name={icon} size={20} color={active ? colors.green : colors.ink} />
    <Text style={[styles.listText, active && { color: colors.green }]}>{label}</Text>
    <Ionicons name="chevron-forward" size={15} color={colors.muted} />
  </Pressable>;
}

/** Katmanlar panelindeki "Görünüm" düğmesi. */
function ViewAction({ icon, label, onPress, active }: { icon: IconName; label: string; onPress: () => void; active?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={active === undefined ? undefined : { selected: active }} onPress={onPress}
    style={({ pressed }) => [styles.viewAction, active && styles.viewActionActive, pressed && ui.pressed]}>
    <Ionicons name={icon} size={20} color={active ? colors.onDark : colors.green} />
    <Text style={[styles.viewActionText, active && styles.onDarkText]} numberOfLines={1}>{label}</Text>
  </Pressable>;
}

function LayerToggle({ icon, color, label, detail, value, onPress, last }: { icon: IconName; color: string; label: string; detail: string; value: boolean; onPress: () => void; last?: boolean }) {
  return <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label} onPress={onPress} style={[styles.toggleRow, !last && styles.toggleDivider]}>
    <View style={[styles.toggleIcon, { backgroundColor: value ? color : color + '1F' }]}><Ionicons name={icon} size={17} color={value ? colors.onDark : color} /></View>
    <View style={styles.flex}><Text style={styles.toggleLabel}>{label}</Text><Text style={styles.toggleDetail} numberOfLines={1}>{detail}</Text></View>
    <View style={[styles.switch, value && { backgroundColor: color }]}><View style={[styles.knob, value && styles.knobOn]} /></View>
  </Pressable>;
}

type MapControlSymbol = { icon: IconName; artwork?: undefined } | { artwork: CartoonIconName; icon?: undefined };

function MapControl({ icon, artwork, label, onPress, active }: MapControlSymbol & { label: string; onPress: () => void; active?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={active === undefined ? undefined : { selected: active }}
    onPress={onPress} style={({ pressed }) => [styles.control, active && styles.controlActive, pressed && ui.pressed]}>
    {artwork ? <CartoonIcon name={artwork} size={30} /> : <Ionicons name={icon} size={20} color={active ? colors.green : colors.ink} />}
  </Pressable>;
}

function EndpointRow({ kind, label, value, onPress }: { kind: 'origin' | 'destination'; label: string; value: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + (value || 'konum seçilmedi')} onPress={onPress}
    style={({ pressed }) => [styles.endpointRow, kind === 'origin' && styles.endpointDivider, pressed && ui.pressed]}>
    <View style={[styles.endpointDot, kind === 'destination' && styles.endpointDotEnd]} />
    <View style={styles.flex}>
      <Text style={styles.endpointLabel}>{label}</Text>
      <Text style={[ui.itemTitle, !value && styles.placeholder]} numberOfLines={1}>{value || 'Konum seç'}</Text>
    </View>
  </Pressable>;
}

function TripPickerSheet({ place, trips, onClose, onPick, onCreate }: {
  place: Place | null; trips: ReturnType<typeof useDiscovery>['trips']; onClose: () => void; onPick: (tripId: string, day: number) => void; onCreate: () => void;
}) {
  return <Sheet title={place ? place.name + ' · geziye ekle' : 'Geziye ekle'} visible={Boolean(place)} onClose={onClose}>
    {trips.length ? trips.map((trip) => {
      const start = parseISODate(trip.startDate) ?? new Date();
      return <View key={trip.id} style={styles.tripBlock}>
        <View style={styles.tripHead}>
          <View style={[styles.tripDot, { backgroundColor: trip.color }]} />
          <Text style={[ui.itemTitle, styles.flex]} numberOfLines={1}>{trip.title}</Text>
          <Text style={ui.muted}>{trip.destination}</Text>
        </View>
        <View style={styles.inlineChoices}>{trip.days.map((day, index) => {
          const added = Boolean(place && day.placeIds.includes(place.id));
          return <Choice key={index} icon={added ? 'checkmark' : undefined} label={(index + 1) + '. gün · ' + weekday(addDays(start, index)) + ' ' + shortDate(addDays(start, index))}
            selected={added} onPress={() => { if (!added) onPick(trip.id, index); }} />;
        })}</View>
      </View>;
    }) : <StatusCard icon="airplane-outline" title="Henüz gezin yok" detail="Bir gezi oluştur, sonra yerleri günlere ekle."
      action={<ActionButton icon="add" title="Gezi oluştur" onPress={onCreate} />} />}
  </Sheet>;
}

const styles = StyleSheet.create({
  signalPin: { padding: 2, borderRadius: 6, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  layersLink: { ...type.caption, fontWeight: '700', color: colors.green, paddingVertical: spacing.xs },
  drivingNote: { padding: spacing.sm, backgroundColor: colors.paleMint, borderRadius: radius.md, flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start' },
  mapAttribution: { position: 'absolute', left: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
  mapAttributionButton: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.85)' },
  mapAttributionCard: { backgroundColor: 'rgba(255,255,255,0.94)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  mapAttributionText: { color: colors.ink, fontSize: 10, fontWeight: '600' },
  root: { flex: 1, backgroundColor: colors.mint },
  serviceTabs: { gap: 6, paddingVertical: 2 },
  serviceTab: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface },
  serviceTabText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  flex: { flex: 1, minWidth: 0 },
  // Üst katman
  top: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2, paddingHorizontal: spacing.sm, gap: spacing.xs },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  serviceOverlay: { position: 'absolute', left: spacing.sm, right: spacing.sm, zIndex: 30 },
  dockWrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 5 },
  searchGlass: { flex: 1, height: 50, borderRadius: 25 },
  searchHit: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.md },
  searchText: { flex: 1, fontSize: 16, fontWeight: '500', color: colors.muted },
  roundGlass: { width: 50, height: 50, borderRadius: 25 },
  roundHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  routeTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  inRow: { flex: 1, marginHorizontal: 0 },
  // Evo kapsülü: beyaz yüzey + ince mor çizgi, seçili olan koyu mor.
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, paddingHorizontal: 13, borderRadius: 17,
    backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    shadowColor: '#161A17', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  chipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  filterScroll: { marginHorizontal: -spacing.sm, flexGrow: 0 },
  filterRow: { gap: 6, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  filterText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  filterTextActive: { color: colors.onDark },
  // Başlığın yüksekliğini etkilemesin diye süzülür: eskiden tarama hapı belirip kayboldukça başlık yüksekliği → haritanın
  // üst boşluğu → harita bölgesi → işaretler zinciri her seferinde yeniden hesaplanıyordu (telefonda 10 sn'de 5 kez).
  statusRow: { alignItems: 'center', position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 4 },
  statusGlass: { borderRadius: radius.pill },
  statusHit: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7 },
  statusText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  // Sağ kontroller
  controls: { position: 'absolute', right: spacing.sm },
  controlStack: { borderRadius: 24, width: 48, overflow: 'hidden' },
  controlDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 10, backgroundColor: '#00000026' },
  control: { width: 48, height: 46, alignItems: 'center', justifyContent: 'center' },
  controlActive: { backgroundColor: colors.green + '1F' },
  // İşaretler
  pinWrap: { alignItems: 'center' },
  pinCheck: { position: 'absolute', top: 2, right: 0, width: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green, borderWidth: 1.5, borderColor: colors.onDark },
  cluster: { minWidth: 40, height: 40, paddingHorizontal: 8, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.greenDark, borderWidth: 3, borderColor: '#FFFFFFE6' },
  clusterLarge: { minWidth: 52, height: 52, borderRadius: 26 },
  clusterCount: { fontFamily: systemFont, color: colors.onDark, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  stopPin: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: colors.onDark },
  stopPinText: { color: colors.onDark, fontSize: 12, fontWeight: '800' },
  endpointStart: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.onDark, borderWidth: 5, borderColor: colors.green },
  // Alt katman
  bottom: { position: 'absolute', left: 0, right: 0, zIndex: 2 },
  // Liquid Glass paneller: harita camın içinden görünür (eski iOS'ta bulanık cam, Android'de opak).
  panel: { marginHorizontal: spacing.sm, borderRadius: radius.xl, overflow: 'hidden' },
  mini: { width: CARD_WIDTH, marginHorizontal: CARD_GAP / 2, minHeight: 88, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 10, overflow: 'hidden',
    borderRadius: 20, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
    shadowColor: '#161A17', shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  miniFocused: { borderColor: colors.green, borderWidth: 2, padding: 9 },
  miniEyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, color: colors.coral, marginBottom: 2 },
  miniTitle: { ...type.headline, fontSize: 15, lineHeight: 19, color: colors.ink },
  miniBadges: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, minHeight: 4 },
  miniTag: { overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: colors.paleCoral, color: colors.coral, fontSize: 11, fontWeight: '700' },
  thumb: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.line },
  detail: { overflow: 'hidden' },
  detailPhoto: { width: '100%', aspectRatio: 16 / 9, borderRadius: 16, backgroundColor: colors.line },
  detailScroll: { maxHeight: 420 },
  detailBody: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.sm },
  detailHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  detailTitle: { fontSize: 24, lineHeight: 29, fontWeight: '800', letterSpacing: -0.5, color: colors.ink },
  detailSub: { fontSize: 15, fontWeight: '500', color: colors.muted, marginTop: 2 },
  closeGlass: { width: 32, height: 32, borderRadius: 16 },
  closeHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  actionRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  directions: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.green },
  directionsTitle: { fontSize: 16, fontWeight: '800', color: colors.onDark },
  directionsSub: { fontSize: 12, fontWeight: '600', color: colors.onDarkMuted, marginTop: 1 },
  square: { width: 62, borderRadius: 16 },
  squareHit: { minHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 4 },
  squareText: { fontSize: 11, fontWeight: '700', color: colors.ink },
  onDarkText: { color: colors.onDark },
  listGroup: { borderRadius: 16, backgroundColor: colors.surface + 'B3', paddingHorizontal: 14 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  listDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  listText: { flex: 1, fontSize: 16, fontWeight: '500', color: colors.ink },
  viewRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  viewAction: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 60, borderRadius: 14, backgroundColor: colors.surface + 'B3' },
  viewActionActive: { backgroundColor: colors.green },
  viewActionText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  detailText: { ...type.body, color: colors.ink },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paperDeep },
  detailFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  verify: { flex: 1, ...type.caption, fontSize: 12, color: colors.muted, fontStyle: 'italic' },
  coords: { fontSize: 11, color: colors.muted, fontVariant: ['tabular-nums'] },
  coordRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  fixBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  pinCard: { padding: spacing.md, gap: spacing.md },
  stopsToggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 },
  pinHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pinBadge: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center' },
  pinIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  pinActions: { flexDirection: 'row', gap: spacing.sm },
  pinPrimary: { flex: 1.3, minHeight: 48, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pinPrimaryText: { color: colors.onDark, fontSize: 16, fontWeight: '700' },
  pinSecondary: { flex: 1, minHeight: 48, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  pinSecondaryText: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  pinSquare: { width: 48, minHeight: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  fixCancel: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  // Rota
  endpointsCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginHorizontal: 0, paddingHorizontal: spacing.md, paddingVertical: 2 },
  timeline: { position: 'absolute', left: 5, top: 30, bottom: 30, width: 2, borderRadius: 1, backgroundColor: colors.line },
  endpointRow: { minHeight: 54, paddingVertical: spacing.xs, gap: spacing.sm, flexDirection: 'row', alignItems: 'center' },
  endpointDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  endpointDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 3, borderColor: colors.green, backgroundColor: colors.surface },
  endpointDotEnd: { borderColor: colors.coral, backgroundColor: colors.coral },
  endpointLabel: { ...type.eyebrow, fontSize: 10, color: colors.muted, marginBottom: 2 },
  placeholder: { color: colors.muted, fontWeight: '500' },
  routePanel: { overflow: 'hidden' },
  panelHead: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.line, marginTop: 8, marginBottom: 8 },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  panelTitle: { ...type.title, fontSize: 19, color: colors.ink },
  duration: { ...type.display, fontFamily: systemFont, fontWeight: '800', fontSize: 28, lineHeight: 32, letterSpacing: -0.6, color: colors.ink },
  panelScroll: { maxHeight: 340 },
  endpointsCompact: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  compactDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2.5 },
  compactText: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: colors.ink },
  compactDestination: { flex: 1 },
  panelBody: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.sm },
  panelLabel: { color: colors.muted, marginTop: spacing.xs },
  inlineChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  stopRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: spacing.xs },
  stopNumber: { width: 26, height: 26, lineHeight: 26, textAlign: 'center', overflow: 'hidden', borderRadius: 13, backgroundColor: colors.coral, color: colors.onDark, fontWeight: '800', fontSize: 12 },
  error: { fontSize: 14, lineHeight: 20, color: colors.coral },
  link: { color: colors.green, fontWeight: '700', fontSize: 14 },
  credit: { color: colors.muted, fontSize: 11 },
  // Sayfalar
  tripBlock: { gap: spacing.xs, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  tripHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  tripDot: { width: 12, height: 12, borderRadius: 6 },
  summaryLine: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  summaryDistance: { ...type.headline, color: colors.muted },
  travelModes: { flexDirection: 'row', gap: 6 },
  travelMode: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 40, borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface },
  travelModeText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  routeActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  startButton: { flex: 1, minHeight: 50, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  startText: { color: colors.onDark, fontSize: 17, fontWeight: '700' },
  moreRoutes: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 32 },
  altRow: { gap: spacing.xs, paddingRight: spacing.xs },
  altCard: { minWidth: 124, padding: spacing.sm, gap: 2, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  altLabel: { fontSize: 11, fontWeight: '800', color: colors.muted, letterSpacing: 0.4 },
  altTime: { ...type.headline, fontSize: 18, color: colors.ink },
  altMeta: { fontSize: 12, color: colors.muted },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  stepIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  stepBody: { flex: 1, paddingVertical: spacing.xs + 2, gap: 2 },
  stepDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  stepText: { color: colors.ink, fontSize: 15, lineHeight: 20 },
  stepMeta: { color: colors.muted, fontSize: 12 },
  layersAnchor: { position: 'absolute', right: spacing.sm + 52 },
  layersPanel: { borderRadius: radius.xl, padding: spacing.sm, gap: spacing.xs },
  layersBody: { gap: spacing.xs },
  layersHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  layersTitle: { ...type.headline, fontSize: 17, color: colors.ink },
  layersSub: { ...type.eyebrow, fontSize: 10, color: colors.muted, marginTop: 4, marginLeft: 4 },
  baseRow: { flexDirection: 'row', gap: 6 },
  baseTile: { flex: 1, alignItems: 'center', gap: 4, padding: 4, borderRadius: radius.md, borderWidth: 2, borderColor: 'transparent' },
  baseTileActive: { borderColor: colors.green, backgroundColor: '#FFFFFF66' },
  baseSwatch: { width: '100%', height: 40, borderRadius: 10, overflow: 'hidden', justifyContent: 'center' },
  baseRoad: { height: 3, backgroundColor: '#F4C95D', transform: [{ rotate: '-18deg' }] },
  baseLabel: { fontSize: 11, color: colors.muted, fontWeight: '600' },
  baseLabelActive: { color: colors.ink, fontWeight: '800' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: 4 },
  toggleDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#00000018' },
  toggleIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  toggleLabel: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  toggleDetail: { color: colors.muted, fontSize: 11 },
  switch: { width: 40, height: 24, borderRadius: 12, padding: 2, backgroundColor: '#0000001F' },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#FFFFFF' },
  knobOn: { transform: [{ translateX: 16 }] },
  legend: { gap: 6, paddingHorizontal: 4, paddingTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendLine: { width: 28, height: 4, borderRadius: 2 },
  legendDashed: { opacity: 0.75 },
  legendText: { fontSize: 12, color: colors.ink, fontWeight: '600' },
  legendNote: { fontSize: 11, color: colors.muted, paddingHorizontal: 4 },
  layersCredit: { fontSize: 10, color: colors.muted, paddingHorizontal: 4 },
  alongHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  alongIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
