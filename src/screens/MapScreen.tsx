import { TravelOrb } from '../components/OrvianMotion';
import { preloadNavigationSponsor } from '../data/houseAds';
import { preloadVoice, warmVoice } from '../services/modelSpeech';
import { arrivalTime, durationDelta, formatDistance, formatDuration, routeLabel } from '../i18n/routeUnits';
import { isRTL, physicalIcon, railX } from '../i18n/direction';
import { shortDate, weekday } from '../i18n/dates';
import { navText } from '../i18n/navigation';
import { latitudeIndex } from '../services/latitudeIndex';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { holdTheme, isDark } from '../appearance/appearance';
import { PinnedStatusBar as StatusBar } from '../appearance/pinned';
import { Children, cloneElement, isValidElement, memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, startTransition } from 'react';
import type { ComponentProps, ComponentRef, ReactElement, ReactNode } from 'react';
import {
  ActivityIndicator,Animated, BackHandler, FlatList, Image, Linking, PanResponder, PermissionsAndroid, Platform, ScrollView, Share, StyleSheet, Switch, Text, useWindowDimensions, View,
} from 'react-native';
import { Alert } from '../services/appAlert';
import { Pressable } from '../components/Pressable';
import type { GestureResponderEvent, StyleProp, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import MapView, { Polygon, PROVIDER_GOOGLE, type MKPointOfInterestCategoryType, type Region } from 'react-native-maps';
import { Accuracy, getForegroundPermissionsAsync, requestForegroundPermissionsAsync, watchHeadingAsync, type LocationSubscription } from 'expo-location';
import { useRouteTraffic } from '../services/traffic';
import { maneuverArrow, routeFitCoordinates, routeOverview, simplifyForDisplay } from '../services/routeDisplay';
import { AdaptiveMarker as Marker, AdaptivePolyline as Polyline, AdaptiveTile as UrlTile, OpenMapSurface, setSnapshotMarkers, type LineSpan, type MapArrow, type MapCamera, type MapFocus, type MapImmersive, type MapImmersiveLight } from '../components/OpenMapSurface';
import { ImmersiveOverlay } from '../components/map/ImmersiveOverlay';
import { ModelViewer } from '../components/models3d/ModelViewer';
import { modelSiteOf } from '../data/placeModels';
import { CityStaysSheet } from '../components/map/CityStaysSheet';
import { HistoricFoodSheet } from '../components/map/HistoricFoodSheet';
import { insideProvince, provinceShape } from '../data/provinceLocation';
import { provinces } from '../data/provinces';
import type { ProvinceShape } from '../data/provinceLocation';
import { defaultStayRequest } from '../services/stayRates';
import type { StayRequest } from '../services/stayRates';
import { catalogTrails, detailedTrailSpan, getAreaLodging, getPaths, markedTrailSpan, pathStyle, peakVisorTurkeyGuide, tileLayers } from '../services/mapLayers';
import type { MapPath } from '../services/mapLayers';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddDiscoveryModal } from '../components/AddDiscoveryModal';
import { DayPlanSheet } from '../components/DayPlanSheet';
import { CityBadgeNotice } from '../components/CityBadge';
import { ButtonMaterial, useGlassMode } from '../components/Glass';
import { liquid } from '../components/liquid';
import { EmptyGlass, GlassButton, GlassCapsule, GlassIconButton, ListRow, PlaceImage } from '../components/glass/GlassKit';
import { SpringPressable, useReduceMotion } from '../components/motion';
import { useVisitCelebration } from '../components/PassportStamp';
import { useVisitToggle } from '../components/useVisit';
import { offlinePlacesForMap, offlinePlacesIn, prepareMapCatalog, reconcileLivePlaces } from '../data/turkeyPlaces';
import { PhotoCredit } from '../components/PhotoCredit';
import { JellyGlyph, SaveGlyph } from '../components/JellyIcon';
import type { JellyName } from '../data/jellyNames';
import { MuseumCardRow } from '../components/place/MuseumCardRow';
import { PlaceBadges } from '../components/PlaceBadges';
import { CartoonIcon, cartoonIcons, type CartoonIconName } from '../components/CartoonIcon';
import { cartoonPlaceIcon } from '../data/cartoonPlaceIcon';
import { PlaceInsights, usePlaceSummary } from '../components/PlaceInsights';
import { FriendsHere } from '../components/social/FriendsHere';
import { SearchResultRow, SearchSheet } from '../components/SearchSheet';
import { Sheet } from '../components/Sheet';
import { TravelButton, TravelIconButton, TravelMaterial, travel } from '../components/TravelUI';
import { useAuth } from '../context/AuthContext';
import { windowLayout } from '../components/windowLayout';
import { useDiscovery } from '../context/DiscoveryContext';
import { useUndo } from '../context/UndoContext';
import { spotAge, spotKinds, spotMeta, useSavedSpots } from '../services/savedSpots';
import type { SpotKind } from '../services/savedSpots';
import { NavigationHUD } from '../components/NavigationHUD';
import type { AheadCamera } from '../components/navigation/RouteAhead';
import { TrafficLight } from '../components/navigation/TrafficLight';
import { trafficSignalsAlongRoute } from '../services/trafficSignals';
import { addReport, refreshReports, reportMeta, reportsAlongRoute, subscribeReports, voteReport } from '../services/roadReports';
import type { ReportKind, RoadReport } from '../services/roadReports';
import type { TrafficSignal } from '../services/trafficSignals';
import { routePinImages } from '../data/routePinImages';
import { clearManualLocation, collapseTwins, loadCoordinateRefinements, locationStatus, onCoordinatesRefined, refinePlaces, setManualLocation, waitForRouteCoordinate } from '../services/coordinateRefine';
import { RouteTowns } from '../components/RouteTowns';
import { RouteChoices } from '../components/route/RouteChoices';
import { RouteComposer } from '../components/route/RouteComposer';
import { RouteIdeas } from '../components/route/RouteIdeas';
import { sameStop, stopFromLocation } from '../services/stopSearch';
import { RouteExtras, useDestinationAdvice } from '../features/journey/RouteExtras';
import { TripPlanCard } from '../components/map/TripPlanCard';
import { timeProfile } from '../services/tripInsights';
import { mapLookPaint, useMapLook } from '../components/map/mapLooks';
import { VehicleMarker } from '../components/VehicleMarker';
import type { VehicleKind } from '../components/VehicleMarker';
import { townsAlongRoute } from '../services/routeTowns';
import { aheadBucket, aheadSlice, sliceRoute, tilesAlong } from '../services/routeAhead';
import { isInTurkey } from '../data/turkeyBorder';
import { DECLUTTER, declutterMask, filterInTurkey, stickyPinIndexes } from '../core';
import { currentPosition as deviceFix, lastKnownPosition, watchPosition } from '../services/deviceLocation';
import { MapDock, dockHeight } from '../components/map/MapDock';
import { MapPlaceList } from '../components/map/MapPlaceList';
import { MapExploreHeader, MapSideStack, sideStackHeight } from '../components/map/MapExploreHeader';
import type { MapSideAction } from '../components/map/MapExploreHeader';
import type { RouteTown } from '../services/routeTowns';
import { nativeTabs, setMapBarHidden, setMapDockMounted, setNavigationRunning } from '../navigation/chrome';
import { getLastLocation, getLocationInTurkey, isAbroad, isFresh, isUsableFix, nearestProvince, reportLocation, subscribeLocation } from '../services/currentLocation';
import type { LocationFix } from '../services/currentLocation';
import { startNavigationActivity, watchBackgroundNavigationLocation } from '../services/liveActivity';
import type { NavigationActivitySession } from '../services/liveActivity';
import { buildNav, followZoom, locate } from '../services/navigation';
import type { NavProgress } from '../services/navigation';
import { camerasAlongRoute, chooseArrival, isArrivalCue, learnPace, NavigationSession, orderStops, previewStep } from '../routing';
import type { RouteHazard, SessionState } from '../routing';
import { getRoadServices, mergeServices, onDrivingSide, pickHighlights, reprojectServices, serviceMeta, servicesForMap, upcoming } from '../services/roadServices';
import type { RoadService, ServiceKind } from '../services/roadServices';
import { navDay, navNight } from '../components/navigation/navTheme';
import { ServiceCard } from '../components/navigation/ServiceCard';
import { usePlacePhoto } from '../components/usePlacePhoto';
import { getPlaceCoordinates, places as allSeedPlaces } from '../data/places';
import type { Place, PlaceCategory } from '../data/places';
import { acceptsMuseumCard } from '../data/museumCard';
import { popularityOf } from '../data/popularity';
import { getBundledNearbyPhoto } from '../data/placeGalleryPhotos';
import { routeExamples } from '../data/routes';
import type { IconName } from '../icons';
import { useSceneFocused } from '../navigation/sceneFocus';
import type { RootTabParamList, DayPlanRequest } from '../navigation/types';
import { placeMatches, placesNear, resolvePlanOrigin, type PlanOrigin } from '../services/placeScope';
import { addDays, parseISODate, toISODate } from '../services/dates';
import { PlaceDetailSheet } from '../components/place/PlaceDetailSheet';
import { reverseAddress, searchGlobalLocations } from '../services/geocoding';
import type { SearchLocation } from '../services/searchIndex';
import type { GeoPoint } from '../services/geocoding';
import { searchLocations } from '../services/searchIndex';
import { normalizeSearch } from '../data/searchCatalog';
import { clusterPlaces, declutter, distanceMeters, inViewport, pickSpread, turkeyRegion, worldRegion } from '../services/mapGeometry';

import { findNearbyPlaces } from '../services/nearbyPlaces';
import { downloadArea, forgetOfflineArea, listOfflineAreas, MAX_OFFLINE_SPAN } from '../services/offlineArea';
import type { OfflineArea } from '../services/offlineArea';
import { containsArea, useAreaLoader } from '../services/scanAreas';
import type { ScanArea } from '../services/scanAreas';
import { calculateRoutes, stepIcon, findMoreRoutes, labelRoutes, mergeRoutes, recommendedRouteIndex } from '../services/routing';
import type { CalculatedRoute } from '../services/routing';
import { parkingNear } from '../services/arrivalAccess';
import { useStored } from '../features/storage';
import { accountNeeded, canDriveAsGuest, guestDrivesLeft, isGuest, withGuestDrive } from '../services/accountGate';
import { plusNeededFor, plusOnly } from '../services/plusGate';
import { PlusNudge } from '../components/plus/vitrin/PlusSpot';
import type { GuestDrive } from '../services/accountGate';
import { useDriveLog, usePersonalPace } from '../services/driveLog';
import { carName, driveFuel } from '../services/garage';
import { haptics } from '../services/haptics';
import { openWebUrl } from '../services/safeUrl';
import { placeLink, routeLink, shareLink } from '../services/shareLinks';
import { tripDatesLabel } from '../services/tripExport';
import { useAppForeground } from '../services/appForeground';
import { useRenderReasons } from '../services/perfProbe';
import { useKeepMounted } from '../components/useKeepMounted';
import { pinLimitFor, routeColors, useMapDensity, useNavPreferences, useNavTheme, useNavThemeShake, useRouteColor, useVehicle } from '../services/navPreferences';
import { setAvoidUnpaved as applyAvoidUnpaved } from '../routing/roads';
import { useDoubleShake } from '../services/useDoubleShake';
import { isNightDriving } from '../services/drivingAdvisories';
import { isLittleKnown } from '../services/littleKnown';
import { useSponsoredPlaces, withSponsored } from '../services/sponsoredPlaces';
import { snapAlongRoute } from '../routing';
import { countSponsor } from '../services/sponsorStats';
import { SPONSOR_FORM_URL } from '../data/houseAds';
import { useExternalLink } from '../components/ExternalLinkDialog';
import { SponsoredTag, SponsorOffer } from '../components/sponsor/SponsorParts';
import { usePremium } from '../context/PremiumContext';
import { colors, spacing, systemFont } from '../theme';

import { t, tArea, tx, currentLanguage, tn, tType, tParts } from '../i18n';
import { placeDescription } from '../i18n/places';
// Harita dünyaya kadar uzaklaşabiliyor ama yer işaretleri yalnız Türkiye'de: hazır listede yurt dışı yerler de var
// (İtalya, İsviçre, Norveç); onlar haritaya hiç girmez. Bir kez, açılışta süzülür.
const seedPlaces = filterInTurkey(allSeedPlaces.filter((place) => getPlaceCoordinates(place) || place.country === 'Türkiye'),
  getPlaceCoordinates, 10);

/** current: rota hesaplanırken canlı konumla çözülen "Mevcut konum" ucu. */
type Endpoint = { name: string; point?: GeoPoint; current?: boolean; place?: Place; afterParking?: Endpoint };
type RoutePhase = 'verifying' | 'location' | 'routing';
type Field = 'origin' | 'destination' | 'stop';
/** Rota sonucu sayfaları: yol seçenekleri, yolculuk planı (kalkış, hava, yakıt), yol üstü, adım adım tarif. */
type RouteTab = 'yollar' | 'plan' | 'yolustu' | 'adimlar';
const routeTabs: ReadonlyArray<{ id: RouteTab; label: string }> = [
  { id: 'yollar', label: 'Yollar' }, { id: 'plan', label: 'Yolculuk' }, { id: 'yolustu', label: 'Yol üstü' }, { id: 'adimlar', label: 'Tarif' },
];
const emptyEndpoint: Endpoint = { name: '' };
const currentEndpoint: Endpoint = { name: 'Mevcut konum', current: true };
const routeLocationMaxAge = 2 * 60_000;
const noPlannedStops: { place: Place; point: GeoPoint }[] = [];
const modes = [
  { label: 'Araç', icon: 'car-outline' },
  { label: 'Bisiklet', icon: 'bicycle-outline' },
  { label: 'Yaya', icon: 'walk-outline' },
  { label: 'Trekking', icon: 'trail-sign-outline' },
] as const;

const travelModes = [
  { mode: 'Araç', label: 'Araç', icon: 'car' },
  { mode: 'Bisiklet', label: 'Bisiklet', icon: 'bicycle' },
  // Planlama panelindeki adla aynı ("Yaya"): aynı mod iki panelde farklı adla geçiyordu.
  { mode: 'Yaya', label: 'Yaya', icon: 'walk' },
] as const;

const mapSettingsTabs = [
  { id: 'appearance', label: 'Görünüm', icon: 'map-outline' },
  { id: 'layers', label: 'Katmanlar', icon: 'layers-outline' },
  { id: 'offline', label: 'Çevrimdışı', icon: 'cloud-download-outline' },
] as const;
type MapSettingsTab = (typeof mapSettingsTabs)[number]['id'];

/** Rota kenarlığı için rengin koyu tonu (#RRGGBB). */
function shade(hex: string, factor = 0.62) {
  const match = /^#([0-9a-f]{6})/i.exec(hex);
  if (!match) return '#161A17';
  const value = parseInt(match[1], 16);
  const channel = (shift: number) => Math.round(((value >> shift) & 255) * factor).toString(16).padStart(2, '0');
  return '#' + channel(16) + channel(8) + channel(0);
}

type MapFilter = 'Müze' | 'MüzeKart' | 'Tümü' | 'Az bilinen' | 'Tarih' | 'İbadet' | 'Doğa' | 'Manzara' | 'Kaydedilen' | 'Gittiğim' | 'Notlarım';
const mapFilters: Array<{ value: MapFilter; label: string; icon: IconName; jelly?: JellyName }> = [
  { value: 'Tümü', label: 'Öne çıkanlar', icon: 'star-outline' },
  { value: 'Müze', label: 'Müze', icon: 'library-outline' },
  { value: 'MüzeKart', label: 'MüzeKart', icon: 'ticket-outline' },
  { value: 'Tarih', label: 'Tarih', icon: 'business-outline', jelly: 'Knowledge' },
  { value: 'Doğa', label: 'Doğa', icon: 'leaf-outline' },
  { value: 'Manzara', label: 'Manzara', icon: 'eye-outline', jelly: 'Image' },
  { value: 'Az bilinen', label: 'Saklı köşeler', icon: 'sparkles-outline', jelly: 'Gem' },
  { value: 'İbadet', label: 'Cami ve türbe', icon: 'moon-outline' },
  { value: 'Kaydedilen', label: 'Kaydettiklerim', icon: 'bookmark-outline' },
  { value: 'Gittiğim', label: 'Gittiklerim', icon: 'flag-outline' },
  { value: 'Notlarım', label: 'Notlarım', icon: 'create-outline' },
];

/**
 * DİNÎ YAPILAR AYRI (1 Aralık 2026): Türkiye'de her mahallede cami, mescit, türbe var; "Tümü"nde haritayı
 * kaplıyorlardı. Artık genel görünümlerde (Öne çıkanlar, Tarih, Saklı köşeler) yalnız gerçekten ünlü olanlar
 * (UNESCO ya da çok gidilen: Sultanahmet, Süleymaniye, Selimiye…) görünür; hepsi "Cami ve türbe" filtresinde.
 */
const religiousType = /cami|mescit|külliye|türbe|kilise|sinagog|tekke|zaviye|manastır|şapel|katedral/i;
const religiousName = /\b(cami(i|si)?|mescid(i)?|külliyesi|türbesi|tekkesi|zaviyesi)\b/i;
function isReligious(place: Place) {
  return religiousType.test(place.typeLabel ?? '') || religiousName.test(place.name);
}
function isFamous(place: Place) {
  return Boolean(place.details?.unesco) || popularityOf(place) >= 48;
}

function matchesPlaceFilter(place: Place, filter: MapFilter, saved: boolean, visited: boolean, selected = false) {
  if (filter === 'Tarih' || filter === 'Doğa' || filter === 'Manzara' || filter === 'Müze') return placeMatches(place, filter);
  if (filter === 'MüzeKart') return acceptsMuseumCard(place);
  if (filter === 'Az bilinen' && !isLittleKnown(place)) return false;
  if (filter === 'Kaydedilen') return saved;
  if (filter === 'Gittiğim') return visited;
  if (filter === 'Notlarım') return Boolean(place.author);
  if (filter === 'İbadet') return isReligious(place);
  return selected || saved || visited || (filter !== 'Tümü' && filter !== 'Az bilinen')
    || !isReligious(place) || isFamous(place);
}

// Harita işaretleriyle (assets/pins) aynı renkler.
const categoryTone: Record<PlaceCategory, string> = {
  Tarih: '#9A5420',
  'Mimari miras': '#9A5420',
  Doğa: '#17775C',
  Yürüyüş: '#17775C',
  Manzara: '#E46A1C',
  Konaklama: '#5B48B0',
  Lezzet: '#B4462B',
};
/** Damla işaretin ucu: görsel 36×46 pt, uç y=42. Apple'da centerOffset, Google/Android'de anchor kullanılır. */
const PIN_TIP = { anchor: { x: 0.5, y: 42 / 46 }, centerOffset: { x: 0, y: -19 } };
/** Keşif işaretinin ekranda kapladığı kutu (34 pt simge; birkaç pt değmesine izin var). Bundan yakın iki işaret çizilmez. */
const PIN_BOX = 31;
/** Apple/Google haritasında şehir odağı örtüsünün dış kutusu (Türkiye ve çevresi). */
const FOCUS_BOX = [{ latitude: 30, longitude: 20 }, { latitude: 30, longitude: 50 }, { latitude: 46, longitude: 50 }, { latitude: 46, longitude: 20 }];
/** Yol üstü hizmet işareti 40 px; aralarında birkaç piksel boşluk. */
const SERVICE_BOX = 42;

const explorePoi: MKPointOfInterestCategoryType[] = ['museum', 'castle', 'fortress', 'landmark', 'nationalMonument', 'nationalPark', 'park', 'beach', 'hiking', 'marina',
  'airport', 'publicTransport', 'campground', 'zoo', 'aquarium', 'theater', 'winery'];
const routePoi: MKPointOfInterestCategoryType[] = [...explorePoi, 'gasStation', 'evCharger'];
const navigationPoi: MKPointOfInterestCategoryType[] = ['gasStation', 'evCharger', 'parking', 'hospital'];

const worshipLabel = /cami|mescit|kilise|sinagog|tekke/i;
const CARD_WIDTH = 286;
const CARD_HEIGHT = 104;
/** Navigasyonda rotanın iç çizgisi (beyaz kenarın içi) ve geride kalan kısmın rengi. */
const ROUTE_CORE = 8.5;
const TRAVELLED = { night: '#8C95AB', light: '#A7ABB3' };
/** Navigasyonda çizilen çizginin yoldan en çok sapması (m): virajlar yolun üstünde kalsın. */
const NAV_LINE_M = 1.2;
// Yürüyüş: kısa sık kesikler (eskiden [2, 8]: çizginin %80'i boşluktu, gri alternatiflerin altında kayboluyordu).
const WALK_ROUTE_DASH = [3, 3];
const TREK_ROUTE_DASH = [10, 6];
const CARD_GAP = 10;
/** Tablette kart şeridinin sol boşluğu. */
const WIDE_EDGE = 13;
/** Yatay geniş ekranda rota kartlarının durduğu yan sütun. */
const SIDE_ROUTE_WIDTH = 400;

const orderIndex = (order: readonly string[], id: string) => { const at = order.indexOf(id); return at < 0 ? order.length : at; };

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
    && a.region === b.region && a.district === b.district && a.description === b.description
    && a.regionKeys.length === b.regionKeys.length && a.regionKeys.every((key, index) => key === b.regionKeys[index])
    && a.details?.unesco === b.details?.unesco && a.details?.sitelinks === b.details?.sitelinks && a.verificationLabel === b.verificationLabel;
}

function toneFor(place: Place) {
  return place.author ? '#5A3C8D' : categoryTone[place.category] ?? colors.green;
}

type MapTabProps = BottomTabScreenProps<RootTabParamList, 'Harita'>;

export function MapScreen({ navigation, route }: {
  navigation: Pick<MapTabProps['navigation'], 'navigate' | 'setParams'>;
  route: MapTabProps['route'];
}) {
  const {
    region, regionPoint, userPlaces, catalogPlaces, registerPlaces, plannedPlaceIds, togglePlanned, setPlannedPlaceIds,
    savedPlaceIds, toggleSaved, visitedPlaceIds, routePreferences, setRoutePreferences, mapProvider, addSavedRoute, removeSavedRoute,
    savedUserRoutes, routeRequest, addDiscovery, trips, updateTrip, coordsVersion, autoCheckIn: checkInWanted, markVisited, toggleVisited: undoVisited, importTravel,
  } = useDiscovery();
  // Üye olmadan: harita, rota ve üç yolculuk (services/accountGate.ts).
  const guest = useAuth().status === 'guest';
  const autoCheckIn = checkInWanted && !guest;
  const [guestDrives, setGuestDrives] = useStored<GuestDrive[]>('guest.drives', []);
  // "Gittim" anında pasaport damgası (etkiden çağrılabilsin diye ref ile).
  const celebrateVisit = useVisitCelebration();
  const toggleVisit = useVisitToggle();
  const celebrateRef = useRef(celebrateVisit);
  celebrateRef.current = celebrateVisit;
  const { showUndo } = useUndo();
  // Ev, İş ve Aracım (park yeri): services/savedSpots.
  const { spots, save: saveSpot, clear: clearSpot } = useSavedSpots();
  const [arrivalNote, setArrivalNote] = useState<string | undefined>();
  const { record: recordDrive } = useDriveLog();
  const { paces, learn: learnPersonalPace } = usePersonalPace();
  // Tünel modu: GPS susunca konum rota boyunca tahmin ediliyor (routing/session.estimate).
  const [navEstimated, setNavEstimated] = useState(false);
  const focused = useSceneFocused();
  // Stop the renderer and scans as soon as we leave. Guidance uses its own
  // watcher and continues while the map is hidden.
  const onScreen = focused;
  const foreground = useAppForeground();
  const mapVisible = foreground && onScreen;
  useEffect(() => {
    if (!foreground || onScreen) return;
    // Use the hidden map's quiet time. A foreground scan takes over the
    // cursor if the user opens the map halfway through this work.
    const controller = new AbortController();
    const timer = setTimeout(() => { void prepareMapCatalog(controller.signal).catch(() => {}); }, 600);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [foreground, onScreen]);
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const map = useRef<MapCamera>(null);
  const attachMap = useCallback((instance: MapCamera | null) => { map.current = instance; }, []);
  const mapReady = useRef(false);
  /** Harita ili kendisi sığdırıyor: harita sonradan hazır olursa ilk kamera bunu ezmesin. */
  const focusFits = useRef(false);
  const pendingPerspective = useRef<(GeoPoint & { zoom?: number }) | null>(null);
  const carouselLock = useRef(false);
  const routeTask = useRef<AbortController | null>(null);
  const handledRoute = useRef(0);
  // Seçili alternatif: -1 = kullanıcı seçmedi, "güvenli ve kısa" öneri kendiliğinden seçilir (recommendedRouteIndex).
  const preferredAlternative = useRef(-1);
  const pendingLocate = useRef(false);
  const [viewport, setViewport] = useState<Region>(() => regionCamera(region, regionPoint));
  const [pendingCamera, setPendingCamera] = useState<Region>(viewport);
  const [fetched, setFetched] = useState<Place[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [scope, setScope] = useState<'Keşif' | 'Rota'>('Keşif');
  // ŞEHİR ODAĞI (3 Aralık 2026): Geziler'den bir il seçilince haritada yalnız o il; dışı gri, kamera ille sınırlı.
  const [cityFocus, setCityFocus] = useState<{ plate: number; name: string; center: GeoPoint; tripId?: string; shape: ProvinceShape } | null>(null);
  // 'auto': gezi duraklarının (yoksa il merkezinin) çevresi; aşağıdaki staysArea.
  const [staysView, setStaysView] = useState<{ latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number } | 'auto' | null>(null);
  // Tarihî ve yöresel lezzetler (10 Aralık 2026): açıldığı andaki görünüm (çok genişse merkez çevresi ~15 km).
  const [foodView, setFoodView] = useState<{ latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number } | null>(null);
  const [foodMounted, setFoodMounted] = useState(false);
  const insideCityCache = useRef(new Map<string, boolean>());
  const [creditOpen, setCreditOpen] = useState(false);
  // Harita listesi: sağ sütundaki düğmeyle açılır; görünür alandaki bütün yerler.
  const [listOpen, setListOpen] = useState(false);
  // Kaynak kartı açık kalıp haritayı örtmesin: 6 sn sonra ve navigasyon başlayınca kapanır.
  useEffect(() => {
    if (!creditOpen) return undefined;
    const timer = setTimeout(() => setCreditOpen(false), 6_000);
    return () => clearTimeout(timer);
  }, [creditOpen]);
  const changeScope = useCallback((value: 'Keşif' | 'Rota') => {
    setScope(value);
    setSelected(null);
    setPanelOpen(true);
  }, []);
  const chooseFilter = useCallback((value: MapFilter) => {
    haptics.selection();
    carouselLock.current = false;
    setFilter(value);
    setFocusedId(null);
    // Otel kipinde diğer yerler gizli: bir süzgece (Tarih, Doğa…) basınca otel kipi kapanır, seçilen yerler görünür.
    setOverlays((current) => (current.lodging ? { ...current, lodging: false } : current));
  }, []);
  const goToTab = useCallback((name: keyof RootTabParamList) => navigation.navigate(name as never), [navigation]);
  const openPlaceSearch = useCallback(() => { haptics.selection(); setPlaceSearch(true); }, []);
  const [filter, setFilter] = useState<MapFilter>('Tümü');
  const [selected, setSelected] = useState<Place | null>(null);
  const markerPressCutoff = useRef(0);
  const closePlacePreview = useCallback((event: GestureResponderEvent) => {
    const now = Date.now();
    const at = performance.timeOrigin + event.nativeEvent.timestamp;
    markerPressCutoff.current = Math.abs(at - now) < 5_000 ? Math.min(at, now) : now;
    setSelected(null);
  }, []);
  const [fullPlace, setFullPlace] = useState<Place | null>(null);
  // Sürükleyici görünüm (16 Aralık 2026): yalnız Orvian haritasında; harita arayüzü kaybolur, kamera yeri döner ya da rotada uçar.
  const [immersive, setImmersive] = useState<(MapImmersive & { title: string; subtitle?: string }) | null>(null);
  const liquidChrome = useGlassMode() === 'liquid';
  const chromeFade = useRef(new Animated.Value(1)).current;
  useEffect(() => { if (!onScreen) setFullPlace(null); }, [onScreen]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [draftPoint, setDraftPoint] = useState<GeoPoint>();
  // Haritaya basılı tutunca bırakılan iğne (Apple/Google Haritalar gibi): adres, yol tarifi, buradan başla.
  const [pin, setPin] = useState<{ point: GeoPoint; title?: string; subtitle?: string; loading: boolean; spot?: SpotKind } | null>(null);
  const pinTask = useRef<AbortController | null>(null);
  // Varsayılan: uygulamanın kendi haritası (Orvian; components/map). Apple/Google haritası Katmanlar'da seçilebilir.
  const [mapType, setMapType] = useState<'veyora' | 'standard' | 'vivid' | 'hybrid' | 'satellite' | 'terrain'>('veyora');
  const [layerNotice, setLayerNotice] = useState('');
  const [layersOpen, setLayersOpen] = useState(false);
  const [mapSettingsTab, setMapSettingsTab] = useState<MapSettingsTab>('appearance');
  const [overlays, setOverlays] = useState({ trails: false, cycling: false, lodging: false, traffic: false });
  // İşaret yoğunluğu kalıcı (Ayarlar › Harita ile ortak): sade / normal / yoğun.
  const [density, setDensity] = useMapDensity();
  const dense = density === 'yogun';
  const navPrefs = useNavPreferences();
  // "Konumu düzelt": yer kartından açılır, haritada doğru noktaya dokununca yerin konumu kalıcı olarak taşınır.
  const [fixing, setFixing] = useState<Place | null>(null);
  const [pathScan, setPathScan] = useState<{ area: ScanArea; key: string; paths: MapPath[] }>();
  const [trailViewport, setTrailViewport] = useState<Region>();
  const [trailRetry, setTrailRetry] = useState(0);
  const [lodging, setLodging] = useState<Place[]>([]);
  const [showsUser, setShowsUser] = useState(false);
  const [userPoint, setUserPoint] = useState<GeoPoint>();
  const [placeSearch, setPlaceSearch] = useState(false);
  const [tripPicker, setTripPicker] = useState<Place | null>(null);
  const newTripAfterDismiss = useRef<Place | null>(null);
  const [headerHeight, setHeaderHeight] = useState(140);
  const [bottomHeight, setBottomHeight] = useState(180);
  const bottomResize = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (bottomResize.current) clearTimeout(bottomResize.current); }, []);
  const [panelOpen, setPanelOpen] = useState(true);
  // Rota paneli üç kademe: küçük (yalnızca başlık), orta, geniş. Başlık sürüklenerek değiştirilir.
  const [panelTall, setPanelTall] = useState(false);
  const [endpointsOpen, setEndpointsOpen] = useState(false);
  const [routeTab, setRouteTab] = useState<RouteTab>('yollar');
  // Durak sırası: boşken yola göre en kısa sıra; kullanıcı elle dizince bu liste (yer ya da "service:" kimlikleri).
  const [stopOrder, setStopOrder] = useState<string[] | null>(null);
  const [editStop, setEditStop] = useState<string | null>(null);
  // Durak satırı sürüklenirken panelin kendi çekme hareketi beklesin.
  const panelLocked = useRef(false);
  /*
   * Rota paneli Apple Haritalar gibi (11 Aralık 2026): gövde yüksekliği parmağı birebir izler, bırakınca hıza göre en
   * yakın kademeye (kapalı / orta / geniş) yaylanır. Tutamaktan ya da içerik en üstteyken aşağı çekince küçülür;
   * geniş değilken içerikte yukarı kaydırma önce paneli büyütür. Durum (panelOpen/panelTall) kademeyle eşitlenir.
   */
  const panelBody = useRef(new Animated.Value(0)).current;
  const panelScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const panelGeometry = useRef({ medium: 240, tall: 420, content: 9999, start: 0, current: 0, scrollY: 0, level: 1 as 0 | 1 | 2 });
  const panelDetents = () => {
    const g = panelGeometry.current;
    return [0, Math.min(g.medium, g.content), Math.min(g.tall, g.content)] as const;
  };
  const springPanel = useCallback((level: 0 | 1 | 2, velocity = 0) => {
    panelGeometry.current.level = level;
    // Hız sınırlı ve sönüm yüksek: hızlı fırlatmada panel hedefi aşıp geri sekmesin (12 Aralık 2026).
    const limited = Math.max(-2500, Math.min(2500, velocity));
    Animated.spring(panelBody, { toValue: panelDetents()[level], velocity: -limited, useNativeDriver: false,
      damping: 30, stiffness: 280, mass: 0.9, overshootClamping: level === 0 }).start();
  }, [panelBody]); // eslint-disable-line react-hooks/exhaustive-deps
  const settlePanel = useCallback((level: 0 | 1 | 2, velocity = 0) => {
    springPanel(level, velocity);
    // Tam boydan çıkınca içerik başa döner (kaydırma yalnız tam boyda açık; aşağı çekiş yine paneli küçültsün).
    if (level < 2 && panelGeometry.current.scrollY > 0) {
      panelScroll.current?.scrollTo({ y: 0, animated: true });
      panelGeometry.current.scrollY = 0;
    }
    setPanelOpen(level > 0);
    setPanelTall(level === 2);
  }, [springPanel]);
  /*
   * 12 Aralık 2026 hatası: iPhone'da aşağı çekerken içerideki kaydırma alanı hareketi devralıyordu (sürükleme
   * "sonlandırılıyordu"); sonlanınca panel ESKİ kademesine (tam boy) yaylanıyor, sonra sürükleme yeniden başlıyor,
   * panel ileri geri gidip geliyordu. Şimdi: sürükleme başlayınca bırakılmaz, kaydırma alanı yalnız tam boyda
   * kayar ve üstte esneyip sekmez; yine de sonlanırsa panel bulunduğu yere en yakın kademede kalır.
   */
  const nearestLevel = (value: number) => {
    const detents = panelDetents();
    let level: 0 | 1 | 2 = 0;
    for (const candidate of [1, 2] as const) if (Math.abs(detents[candidate] - value) < Math.abs(detents[level] - value)) level = candidate;
    return level;
  };
  const panelGesture = (fromContent: boolean) => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) => {
      if (panelLocked.current || Math.abs(gesture.dy) < 8 || Math.abs(gesture.dy) < Math.abs(gesture.dx) * 1.2) return false;
      if (!fromContent) return true;
      const g = panelGeometry.current;
      // İçerikte: en üstteyken aşağı çekiş paneli küçültür; geniş değilken yukarı çekiş paneli büyütür.
      return (gesture.dy > 0 && g.scrollY <= 1) || (gesture.dy < 0 && g.level < 2 && g.content > panelDetents()[g.level] + 4);
    },
    onPanResponderGrant: () => {
      panelBody.stopAnimation((value) => { panelGeometry.current.start = value; panelGeometry.current.current = value; });
    },
    onPanResponderMove: (_, gesture) => {
      const top = panelDetents()[2];
      const next = panelGeometry.current.start - gesture.dy;
      // Sınırların ötesinde lastik gibi direnç.
      const value = next > top ? top + (next - top) * 0.25 : Math.max(0, next);
      panelGeometry.current.current = value;
      panelBody.setValue(value);
    },
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_, gesture) => {
      const level = nearestLevel(panelGeometry.current.start - gesture.dy - gesture.vy * 180);
      if (level !== panelGeometry.current.level) haptics.selection();
      settlePanel(level, gesture.vy * 1000);
    },
    onPanResponderTerminate: () => settlePanel(nearestLevel(panelGeometry.current.current)),
  });
  const panelPan = useMemo(() => panelGesture(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  const panelContentPan = useMemo(() => panelGesture(true), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [trackMarkers, setTrackMarkers] = useState(true);
  const [origin, setOrigin] = useState<Endpoint>(currentEndpoint);
  const [destination, setDestination] = useState<Endpoint>(emptyEndpoint);
  const [searchField, setSearchField] = useState<Field | null>(null);
  const [routes, setRoutes] = useState<CalculatedRoute[]>([]);
  const routesRef = useRef(routes);
  routesRef.current = routes;
  const recommendedIndex = useMemo(() => recommendedRouteIndex(routes, routePreferences.mode), [routes, routePreferences.mode]);
  // Öneri en kısa rota değilse "kısa" demek yanıltıcı (Manisa'da 2,9 km'lik öneri 2,4 km'lik rotanın yanında "Güvenli ve
  // kısa" yazıyordu): o durumda öneri daha az dönüşlü/düzgün yol olduğu için seçilmiştir.
  const recommendedLabel = useMemo(() => {
    const shortest = Math.min(...routes.map((route) => route.distanceMeters));
    const pick = routes[recommendedIndex];
    if (pick?.endsAt) return 'Önerilen · toprağa girmez';
    return pick && pick.distanceMeters <= shortest * 1.03 ? 'Güvenli ve kısa' : 'Önerilen · daha sade yol';
  }, [routes, recommendedIndex]);
  // Yol üstü hizmetler (akaryakıt, lezzet, mola, şarj) ve rotaya eklenen hizmet durakları.
  const [services, setServices] = useState<RoadService[]>([]);
  const [servicesStatus, setServicesStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const servicesRef = useRef<RoadService[]>([]);
  const servicesRoute = useRef<CalculatedRoute | undefined>(undefined);
  const servicesDone = useRef(false);
  const [servicesRetry, setServicesRetry] = useState(0);
  const servicesAttempt = useRef(0);
  servicesRef.current = services;
  // Navigasyonda alt panelde seçilen hizmet türü: haritada sıradaki noktaları gösterir.
  const [navServiceKind, setNavServiceKind] = useState<ServiceKind | null>(null);
  // Araç işareti: gidiş yönü ve kameranın yönü (işaret ekrana göre döndürülür).
  const [vehicleHeading, setVehicleHeading] = useState(0);
  const [cameraHeading, writeCameraHeading] = useState(0);
  // Aynı değer yeniden yazılınca React bütün harita ekranını bir tur daha çalıştırıyordu (navigasyonda her konumda; ölçüldü).
  const cameraHeadingRef = useRef(0);
  const setCameraHeading = useCallback((value: number) => {
    if (cameraHeadingRef.current === value) return;
    cameraHeadingRef.current = value;
    writeCameraHeading(value);
  }, []);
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
  useLayoutEffect(() => {
    setNavigationRunning(navigating);
    return () => { setNavigationRunning(false); };
  }, [navigating]);
  const [following, setFollowing] = useState(true);
  // Navigasyonda "genel bakış" açık mı; açıkken aynı düğme araca döndürür.
  const [overview, setOverview] = useState(false);
  const overviewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [rerouting, setRerouting] = useState(false);
  const [routeRevision, setRouteRevision] = useState(0);
  // Navigasyon oturumu (src/routing/session.ts): oturtma, rotadan çıkış, yeniden rota, varış, radar, daha hızlı yol.
  const sessionRef = useRef<NavigationSession | null>(null);
  /** Navigasyon asfaltın bittiği yere mi gidiyor? (Yeniden rotada rota nesnesi değişir; son ayak yürüyüşü bunu kullanır.) */
  const pavedEnd = useRef<GeoPoint | undefined>(undefined);
  const navigationActivity = useRef<NavigationActivitySession | undefined>(undefined);
  const lastNavigationFix = useRef<LocationFix | undefined>(undefined);
  const sessionRevision = useRef(0);
  const [navCamera, setNavCamera] = useState<SessionState['camera']>();
  // Rotadaki bütün radarlar (navigasyon ekranının "önündeki yol" şeridi).
  const [routeCameras, setRouteCameras] = useState<AheadCamera[]>([]);
  // Rota üstündeki trafik ışıkları (araç/bisiklet navigasyonu; services/trafficSignals).
  const [routeSignals, setRouteSignals] = useState<TrafficSignal[]>([]);
  // Hemzemin geçit, kasis ve toprak yola giriş (aynı istekten; routing/hazards).
  const [routeHazards, setRouteHazards] = useState<RouteHazard[]>([]);
  const [fasterRoute, setFasterRoute] = useState<SessionState['fasterRoute']>();
  const [progress, setProgress] = useState<NavProgress | null>(null);
  const [walkingArOpen, setWalkingArOpen] = useState(false);
  const walkingArAvailable = Platform.OS !== 'web' && focused && navigating && routePreferences.mode === 'Yaya' && !progress?.arrived;
  const walkingArActive = walkingArOpen && walkingArAvailable;
  const mapRendering = mapVisible && !walkingArActive;
  useEffect(() => {
    if (!walkingArAvailable) setWalkingArOpen(false);
  }, [walkingArAvailable]);
  const [userFix, setUserFix] = useState<{ speed?: number; heading?: number; accuracy?: number; at: number }>();
  const lastFollowCamera = useRef<{ point: GeoPoint; heading: number; zoom: number; at?: number } | undefined>(undefined);
  const progressRef = useRef<NavProgress | null>(null);
  progressRef.current = progress;
  const arrivedOnce = useRef(false);
  const navigatingRef = useRef(false);
  navigatingRef.current = navigating;
  // YURT DIŞI GÖSTERİMİ: Türkiye dışındaki kullanıcı (ör. Apple'ın inceleyeni) Başlat'a basınca navigasyon GPS olmadan, rotanın
  // üstünde ilerleyerek açılır (routing/preview). Türkiye'de böyle bir düğme yoktur (29 Aralık 2026'da kaldırıldı).
  // Gerçek yolculuk sayılmaz: check-in, sürüş günlüğü, park yeri, tempo, bildirim ve trafik örneği çalışmaz.
  const [previewing, setPreviewing] = useState(false);
  const previewRef = useRef(false);
  const beforePreview = useRef<GeoPoint | undefined>(undefined);
  const [activeIndex, setActiveIndex] = useState(0);
  const [routePhase, setRoutePhase] = useState<RoutePhase | null>(null);
  const routeBusy = routePhase !== null;
  const routeBusyLabel = routePhase === 'verifying' ? t('Varış noktası doğrulanıyor…')
    : routePhase === 'location' ? t('Başlangıç konumu alınıyor…') : t('Rota hesaplanıyor…');
  const routePreparing = useRef(false);
  const [moreRoutesBusy, setMoreRoutesBusy] = useState(false);
  // Alternatif yolların adı ve ücret bilgisi ayrı tutulur: mevcut rota nesnesi değişmez, ona bağlı
  // hizmet/seyir noktası yüklemeleri baştan başlamaz.
  const [routeMeta, setRouteMeta] = useState<Record<string, { label: string; hasToll?: boolean }>>({});
  const [routeError, setRouteError] = useState('');
  const [stepLimit, setStepLimit] = useState(12);
  const [recalcRequest, setRecalcRequest] = useState(0);

  useEffect(() => {
    if (!mapVisible || scope !== 'Rota' || !origin.current || isFresh(getLastLocation(), routeLocationMaxAge)) return;
    let active = true;
    void getForegroundPermissionsAsync().then(({ granted }) => {
      if (active && granted) return lastKnownPosition({ maxAge: routeLocationMaxAge, requiredAccuracy: 500 });
    }).then((cached) => {
      if (!active || !cached || !isUsableFix(cached.coords) || isFresh(getLastLocation(), routeLocationMaxAge)) return;
      const { latitude, longitude, accuracy } = cached.coords;
      reportLocation({ latitude, longitude, accuracy: accuracy ?? undefined, at: cached.timestamp });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [mapVisible, scope, origin.current]);

  const mapsKeys = Constants.expoConfig?.extra?.googleMaps as { iosEnabled?: boolean; androidEnabled?: boolean } | undefined;
  const apple = Platform.OS === 'ios' && mapProvider === 'apple';
  const expoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  const openTiles = Platform.OS === 'android' && !mapsKeys?.androidEnabled && !expoGo;
  // 8 Aralık 2026: yalnız kendi haritamız (Orvian). Apple/Google haritası ve uydu katmanları kaldırıldı; Google yerleri de
  // (şartları gereği yalnız Google haritasında gösterilebildiği için) artık yüklenmez.
  const google = false;
  const provider = google ? PROVIDER_GOOGLE : undefined;
  // Kendi harita (MapLibre, WebView) ya da Android'de anahtarsız Leaflet: ikisi de "web" yüzeyi (konum ayrı izlenir).
  const veyora = mapType === 'veyora';
  const webMap = openTiles || veyora;
  /** Yedek raster harita (Leaflet): eğim ve akıcı araç yok. Orvian haritası Android'de de bu kipe düşmez. */
  const flatMap = openTiles && !veyora;
  setSnapshotMarkers(google);
  // Navigasyon dışında konum olayları seyreltilir: Apple haritası dururken bile sık konum gönderir ve her olay
  // bu büyük ekranı baştan çizdiriyordu. Yalnızca 15 m'den fazla hareket ya da 4 sn'de bir güncelle.
  const lastAcceptedFix = useRef<{ point: GeoPoint; at: number } | null>(null);
  /*
   * Hız (12 Aralık 2026, kullanıcı: "hızı doğru hesaplat"): iPhone yürürken ve zayıf sinyalde GPS hızı sık sık -1/boş
   * gönderiyor; gösterge kayboluyor ya da son değerde donuyordu. GPS hızı geçersizse son ~4–12 sn'lik konumların
   * mesafe / süresinden hesaplanır (kısa aralıkta konum gürültüsü yürüme hızını bastırır). Alınan yol iki konumun
   * doğruluğundan kısaysa yerinde sayılır.
   */
  const speedTrack = useRef<{ point: GeoPoint; at: number; accuracy?: number }[]>([]);
  function fixSpeed(point: GeoPoint, at: number, gpsSpeed: number | undefined, accuracy: number | undefined) {
    const track = speedTrack.current.filter((item) => at - item.at <= 12_000 && item.at < at);
    track.push({ point, at, accuracy });
    speedTrack.current = track.slice(-16);
    const gpsValid = gpsSpeed !== undefined && Number.isFinite(gpsSpeed) && gpsSpeed >= 0;
    // GPS'in Doppler hızı doğrudur; ama bazı cihazlar/ağ konumu hareket hâlinde 0 gönderiyor: 0'ı konumlarla sına.
    if (gpsValid && gpsSpeed > 0.3) return gpsSpeed;
    const fallback = gpsValid ? gpsSpeed : undefined;
    // Pencere: en az 4 sn önceki en yeni konum; yoksa en eskisi (en az 1,5 sn).
    const base = [...track].reverse().find((item) => at - item.at >= 4_000) ?? track[0];
    const seconds = (at - base.at) / 1000;
    if (base === track[track.length - 1] || seconds < 1.5) return fallback;
    const meters = distanceMeters(base.point, point);
    const noise = Math.min(30, ((accuracy ?? 10) + (base.accuracy ?? 10)) * 0.35);
    if (meters <= noise) return 0;
    return Math.min(70, meters / seconds);
  }
  function receiveMapLocation(coordinate?: GeoPoint & { speed?: number | null; accuracy?: number | null; heading?: number | null; at?: number }) {
    if (!coordinate || !isUsableFix(coordinate) || previewRef.current) return;
    const point = { latitude: coordinate.latitude, longitude: coordinate.longitude };
    const now = Date.now();
    const at = coordinate.at !== undefined && Number.isFinite(coordinate.at) ? Math.min(now, coordinate.at) : now;
    // Türkiye'den uzaktaki konum haritada kullanılmaz: rota ve yerler oraya kadar uzanmıyor.
    if (isAbroad(point)) {
      reportLocation({ ...point, accuracy: coordinate.accuracy ?? undefined, at });
      if (navigatingRef.current) { stopNavigation({ skipFit: true }); setTimeout(() => startPreviewRef.current(), 80); }
      if (pendingLocate.current) { pendingLocate.current = false; tellAbroad(); }
      return;
    }
    const last = lastAcceptedFix.current;
    if (!navigatingRef.current && !pendingLocate.current && last && now - last.at < 4_000 && distanceMeters(last.point, point) < 15) return;
    const accuracy = coordinate.accuracy ?? undefined;
    const speed = fixSpeed(point, at, coordinate.speed ?? undefined, accuracy);
    const heading = coordinate.heading ?? undefined;
    const fix = { ...point, accuracy, speed, heading, at };
    if (navigatingRef.current) {
      if (now - at >= 15_000 || (lastNavigationFix.current && at <= lastNavigationFix.current.at)) return;
      lastNavigationFix.current = fix;
      sessionRef.current?.update(fix);
    }
    lastAcceptedFix.current = { point, at: now };
    setUserPoint(point);
    reportLocation(fix);
    setUserFix(fix);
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
  const trackNavigation = navigating && !previewing && !progress?.arrived;
  // Rota planlarken başlangıç "Konumun" ise konum da dinlenir (hafif akış): eskiden yalnız cihazın son bilinen konumu
  // (2 dk'ya kadar eski) kullanılıyor, uygulama yeniden açılınca rota yüzlerce metre geriden çiziliyordu (9 Aralık).
  const trackExploration = !navigating && webMap && mapVisible && (showsUser || (scope === 'Rota' && Boolean(origin.current)));
  const drivingNavigation = routePreferences.mode === 'Araç';
  useEffect(() => {
    if (!trackNavigation && !trackExploration) return;
    let active = true;
    let foreground: LocationSubscription | undefined;
    let background: { remove(): void } | undefined;
    let fallbackRequested = false;

    function watchForeground() {
      if (!active || fallbackRequested) return;
      fallbackRequested = true;
      navWatch.current = false;
      void watchPosition(
        trackNavigation ? { accuracy: Accuracy.BestForNavigation, timeInterval: 1_000, distanceInterval: 0 }
          : { accuracy: Accuracy.Balanced, timeInterval: 5_000, distanceInterval: 8 },
        ({ coords, timestamp }) => { if (active) locationHandler.current({ ...coords, at: timestamp }); },
      ).then((watcher) => {
        if (active) { foreground = watcher; navWatch.current = trackNavigation; } else watcher.remove();
      }).catch(() => undefined);
    }

    const activity = navigationActivity.current;
    if (trackNavigation && Platform.OS === 'ios' && activity) {
      void watchBackgroundNavigationLocation(activity.id, drivingNavigation, (fix) => {
        if (active) { navWatch.current = true; locationHandler.current(fix); }
      }, watchForeground).then((watcher) => {
        if (!active) watcher?.remove();
        else if (watcher) { background = watcher; navWatch.current = true; }
        else watchForeground();
      }).catch(watchForeground);
    } else watchForeground();

    return () => { active = false; navWatch.current = false; background?.remove(); foreground?.remove(); };
  }, [trackNavigation, trackExploration, drivingNavigation]);

  const mapLabel = veyora ? 'Orvian' : openTiles ? 'OpenStreetMap' : google ? 'Google Maps' : 'Apple Maps';
  const zoomedOut = viewport.latitudeDelta > 3.6 || viewport.longitudeDelta > 5;
  // Alttaki çubuk, yer kartları ve süzgeçler haritaya dokununca da yerinde durur (29 Aralık 2026; eskiden toplanıyordu).
  const dockBottom = Math.max(insets.bottom - 8, 10);
  const bottomOffset = dockBottom + dockHeight + 10;
  // iOS 26+: alttaki çubuk Apple'ın kendisi. Navigasyonda ve sürükleyici görünümde çekilir.
  const barAway = navigating || Boolean(immersive);
  useLayoutEffect(() => {
    if (!nativeTabs) return;
    setMapBarHidden(barAway);
    return () => setMapBarHidden(false);
  }, [barAway]);
  // Rota paneli kademeleri ekrana göre; durum değişince (başka yerden açılıp kapanınca da) panel yaylanarak oturur.
  const composing = !routes.length || endpointsOpen;
  const panelCap = Math.max(90, screenHeight - bottomOffset - headerHeight - 154);
  // Yatay iPad ve açık katlanır telefon: rota kartları yanda bir sütunda durur, harita yanında bütün kalır.
  const sideRoute = scope === 'Rota' && screenWidth > screenHeight && windowLayout(screenWidth - insets.left - insets.right, 1).split;
  const sideSpace = 14 + SIDE_ROUTE_WIDTH + 14;
  const routeEdges = sideRoute
    ? { top: insets.top + 12, bottom: bottomOffset, left: isRTL ? 0 : insets.left + sideSpace, right: isRTL ? insets.right + sideSpace : 0 }
    : { top: headerHeight, bottom: bottomHeight, left: 0, right: 0 };
  useEffect(() => {
    const g = panelGeometry.current;
    // Rota kurarken panel daha uzun açılır (durak listesi + öneriler); sonuçta harita ve çizilen yol görünsün diye kısa.
    g.medium = sideRoute ? panelCap : Math.min(Math.round(screenHeight * (composing ? 0.46 : 0.3)), panelCap);
    g.tall = sideRoute ? panelCap : Math.min(Math.round(screenHeight * 0.62), panelCap);
    springPanel(!panelOpen ? 0 : panelTall ? 2 : 1);
    if (!panelTall && g.scrollY > 0) { panelScroll.current?.scrollTo({ y: 0, animated: false }); g.scrollY = 0; }
  }, [panelOpen, panelTall, panelCap, screenHeight, springPanel, composing, sideRoute]);
  const explorePadding = scope === 'Keşif' && !pin && !fixing;
  // Fotoğraf ve kart boyutu değişse de dokunulabilen harita hedefleri yerinde kalır.
  const cameraBottom = explorePadding ? bottomOffset + (zoomedOut ? 0 : CARD_HEIGHT + 8) : bottomHeight;
  const mapInset = navigating ? { top: insets.top + 200, right: 0, bottom: 150, left: 0 }
    : sideRoute ? { ...routeEdges, bottom: Math.max(0, routeEdges.bottom - insets.bottom) }
    : { top: headerHeight, right: 0, bottom: Math.max(0, cameraBottom - insets.bottom), left: 0 };
  // Haritanın sağındaki cam sütun: gün planı, katmanlar, konum. Açık kart yüzünden yer daralınca üstten eksilir, konum hep kalır.
  const sideBottom = screenHeight - Math.max(bottomHeight, cameraBottom) - 10;
  const sideCount = [4, 3, 2].find((count) => sideBottom - sideStackHeight(count) >= headerHeight + 8) ?? 1;
  const sideTop = Math.max(headerHeight + 8, sideBottom - sideStackHeight(sideCount));
  const openListRef = useRef<() => void>(() => undefined);
  const sideHandlers = useRef<{ list: () => void; plan: () => void; locate: () => void }>(undefined);
  const located = Boolean(userPoint);
  const sideActions = useMemo<MapSideAction[]>(() => ([
    { id: 'list', icon: 'list', label: t('Bu alandaki yerlerin listesi'), onPress: () => sideHandlers.current?.list() },
    { id: 'plan', icon: 'calendar-outline', label: t('Bugün ne gezeyim? Gün planı'), onPress: () => sideHandlers.current?.plan() },
    { id: 'layers', icon: 'layers-outline', label: t('Harita katmanları'), onPress: () => { haptics.selection(); setLayersOpen(true); } },
    { id: 'locate', icon: located ? 'locate' : 'locate-outline', label: t('Konumuma git'), onPress: () => sideHandlers.current?.locate() },
  ] satisfies MapSideAction[]).slice(-sideCount), [located, sideCount]);
  const settingsBottom = bottomOffset;
  const settingsInset = Math.max(14, (screenWidth - 560) / 2);
  const settingsBodyMaxHeight = Math.max(108, Math.min(336, Math.round(screenHeight * 0.46),
    screenHeight - settingsBottom - headerHeight - 122));
  // Navigasyon haritası koyudur (2 Aralık 2026: gündüz de); telefon iki kez sallanınca açık temaya geçer ve geri döner.
  const [navTheme, setNavTheme] = useNavTheme();
  const [themeShake] = useNavThemeShake();
  const nightNavigation = navigating && navTheme === 'koyu';
  // Uygulama karanlıkken keşif haritası da koyudur. Navigasyon sürerken telefonun teması değişse de arayüz baştan kurulmaz.
  const [mapLook] = useMapLook();
  const [car] = useVehicle();
  const nightMap = nightNavigation || (!navigating && (isDark() || mapLook === 'gece'));
  useEffect(() => { holdTheme(navigating); return () => holdTheme(false); }, [navigating]);
  const switchNavTheme = useCallback(() => { haptics.medium(); setNavTheme((theme) => theme === 'acik' ? 'koyu' : 'acik'); }, [setNavTheme]);
  useDoubleShake(navigating && themeShake && mapRendering, switchNavTheme);
  const darkMap = (!openTiles && (mapType === 'hybrid' || mapType === 'satellite')) || (!flatMap && nightMap);
  // Apple Haritalar: klasik renkli "Standart" stil ("Sade" soluk stili kaldırıldı), uydu ve uydu + yollar.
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
  const placesById = useMemo(() => {
    const index = new Map<string, Place>();
    for (const list of [seedPlaces, userPlaces, catalogPlaces, fetched]) {
      for (const place of list) index.set(place.id, place);
    }
    return index;
  }, [userPlaces, catalogPlaces, fetched]);
  const places = useMemo(() => Array.from(placesById.values()), [placesById, coordsVersion, refinedTick]);
  const checkInBand = useMemo(() => autoCheckIn
    ? latitudeIndex(places, place => getPlaceCoordinates(place)?.latitude) : null, [places, autoCheckIn]);
  const visitedMapPlaces = useMemo(() => new Set(visitedPlaceIds), [visitedPlaceIds]);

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
    if (!mapVisible || !checkInBand || !userPoint || previewing) return;
    // Yoldan geçilen il sayılmaz: navigasyon sürerken ve araçla giderken nokta işlenmez, durunca işlenir.
    const passing = navigatingRef.current || (getLastLocation()?.speed ?? 0) > 4;
    if (!passing && (!lastTravelPoint.current || distanceMeters(lastTravelPoint.current, userPoint) > 5_000)) {
      lastTravelPoint.current = userPoint;
      importTravel([{ latitude: Number(userPoint.latitude.toFixed(4)), longitude: Number(userPoint.longitude.toFixed(4)), at: new Date().toISOString() }], []);
    }
    let nearest: { place: Place; distance: number } | null = null;
    const visited = visitedMapPlaces;
    // ~0,002° ≈ 200 m: uzaktaki yerlere pahalı mesafe hesabı yapma.
    const latSpan = 0.002;
    const lonSpan = 0.002 / Math.max(0.2, Math.cos((userPoint.latitude * Math.PI) / 180));
    for (const place of checkInBand(userPoint.latitude, latSpan)) {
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
    const undo = () => undoVisited(place.id);
    const notice = () => showUndo(t('{name} pasaportuna eklendi', { name: place.name }), undo);
    // Yol tarifi sürerken yalnız kısa bildirim: keşif kartı sürücünün önüne çıkmaz.
    const celebrated = !navigatingRef.current && celebrateRef.current(place, { teaser: true, onUndo: undo, onIgnored: notice });
    markVisited(place.id);
    if (!celebrated) notice();
  }, [mapVisible, userPoint, previewing, dwellTick, checkInBand, visitedMapPlaces, importTravel, markVisited, registerPlaces, showUndo, undoVisited]);
  const plannedStops = useMemo(() => plannedPlaceIds.flatMap((id) => {
    const place = placesById.get(id);
    const point = place && getPlaceCoordinates(place);
    return place && point ? [{ place, point }] : [];
  }), [placesById, plannedPlaceIds, coordsVersion, refinedTick]);
  // ROTA DOLANMASI DÜZELTMESİ: uygulamanın başka yerlerinde "plana eklenen" yerler eskiden HER rotaya ara durak olarak
  // giriyordu. "Yol tarifi" dediğin 15 km'lik yol, unuttuğun duraklardan geçip 54 km'ye çıkıyordu. Artık planlı duraklar
  // yalnızca rota planı açıldığında ya da panelde "Rotaya ekle" denince kullanılır; normal yol tarifi doğrudan A → B.
  const [useStops, setUseStops] = useState(false);
  // "Bugün ne gezeyim" planının ara durakları: kullanıcının kalıcı planına (plannedPlaceIds) dokunmadan rotaya girer.
  const [dayStops, setDayStops] = useState<Place[]>([]);
  const [dayPlanOpen, setDayPlanOpen] = useState(false);
  const [dayPlanPreset, setDayPlanPreset] = useState<DayPlanRequest>();
  const openDayPlan = useCallback(() => {
    if (accountNeeded('plan') || plusOnly(true, 'dayPlan')) return;
    haptics.selection();
    const interest = filter === 'Tarih' || filter === 'Doğa' || filter === 'Manzara' || filter === 'Müze' ? filter : 'Karışık';
    setDayPlanPreset({interest, request: Date.now()});
    setLayersOpen(false);
    setDayPlanOpen(true);
  }, [filter]);
  const dayStopPoints = useMemo(() => dayStops.flatMap((place) => {
    const point = getPlaceCoordinates(place);
    return point ? [{ place, point }] : [];
  }), [dayStops]);
  const stops = dayStopPoints.length ? dayStopPoints : useStops ? plannedStops : noPlannedStops;
  const lastTripKey = useRef('');

  /**
   * Seçili filtreye uyan ve görünür alandaki yerler.
   *  - markers: listeler ve sayaç için (yoğun: 260, sade: 120), harita merkezine yakınlığa göre sıralı.
   *  - pins: haritaya çizilen işaretler. Ekrana EŞİT yayılmış ve önem sırasına göre seçilir. Eskiden merkeze en yakın
   *    60 yer çiziliyordu: ekran kenarları boş kalıyor, harita kaydırıldıkça işaretler kaybolup beliriyordu ve
   *    "yoğun gösterim" ayarı hiçbir şeyi değiştirmiyordu.
   */
  // iOS'ta her işaret canlı bir görünüm (bkz. AdaptiveMarker): sayı Android'den düşük tutulur.
  const pinLimit = pinLimitFor(density, Platform.OS === 'ios');
  // Yoğunda işaretler biraz daha sık dizilebilir (kutu 31 → 25 px; simgeler hâlâ okunur).
  const pinBox = dense ? 25 : PIN_BOX;
  // Süzgeçten geçen yerler ve konumları: harita kaydıkça DEĞİŞMEZ. Eskiden her kaydırmada binlerce yer baştan
  // birleştirilip süzülüyordu (emülatörde ~100 ms/kaydırma, 2 Aralık ölçümü); artık kaydırmada yalnız ekran denetimi.
  const plate = cityFocus?.plate;
  const inCity = useCallback((id: string, point: GeoPoint) => {
    if (plate === undefined) return true;
    const key = plate + ':' + id + ':' + point.latitude + ',' + point.longitude;
    let inside = insideCityCache.current.get(key);
    if (inside === undefined) { inside = insideProvince(point, plate); insideCityCache.current.set(key, inside); }
    return inside;
  }, [plate]);
  const savedMapPlaces = useMemo(() => new Set(savedPlaceIds), [savedPlaceIds]);
  // Birleştirme sırasında bakılır (flushFetched): kaydedilen ya da gidilen kayıt ikizi yüzünden gizlenmez.
  const markedIds = useRef({ saved: savedMapPlaces, visited: visitedMapPlaces });
  markedIds.current = { saved: savedMapPlaces, visited: visitedMapPlaces };
  const mapCatalogue = useMemo(() => [...new Map([...seedPlaces, ...userPlaces, ...fetched].map((place) => [place.id, place])).values()],
    [userPlaces, fetched]);
  const filterCatalogue = filter === 'Kaydedilen' || filter === 'Gittiğim' ? places : mapCatalogue;
  const filteredPlaces = useMemo(() => {
    // Rota planlarken de yerler haritada kalır (eskiden "Rota planla" deyince hepsi kayboluyordu); yalnız navigasyonda gizli.
    if (navigating) return [];
    // Koordinat düzeltmeleri aynı nesneye yeni bir nokta verebilir.
    const pool = filterCatalogue;
    return pool.flatMap((place): Array<{ place: Place; point: GeoPoint }> => {
      if (!matchesPlaceFilter(place, filter, savedMapPlaces.has(place.id), visitedMapPlaces.has(place.id))) return [];
      const point = getPlaceCoordinates(place);
      return point && inCity(place.id, point) ? [{ place, point }] : [];
    });
  }, [filterCatalogue, coordsVersion, refinedTick, filter, savedMapPlaces, visitedMapPlaces, inCity, navigating]);
  const viewportBand = useMemo(() => latitudeIndex(filteredPlaces, item => item.point.latitude), [filteredPlaces]);
  const { markers, pins: spreadPins, visible: visibleAll, priority: pinPriority } = useMemo(() => {
    const center = { latitude: viewport.latitude, longitude: viewport.longitude };
    const visible = viewportBand(viewport.latitude, viewport.latitudeDelta * 0.56).flatMap(({ place, point }): Array<{ place: Place; point: GeoPoint; distance: number }> =>
      inViewport(point, viewport) ? [{ place, point, distance: distanceMeters(center, point) }] : []);
    // Önem sırası: kaydedilen/gidilen > UNESCO > tescilli/bilinen > seyir noktası > diğerleri; sınıf içinde tanınırlık
    // (Vikipedi bağlantı sayısı) öne alır. İbadet yerleri aynı hücrede ancak belirgin şekilde daha tanınmışsa öne geçer:
    // eskiden Sultanahmet'te 70 işaretin 26'sı sıradan cami/mescitti, müzeler ve saraylar arkada kalıyordu.
    // Puan yer başına bir kez hesaplanır (sıralamalar aynı yeri onlarca kez soruyordu).
    const priorityCache = new Map<string, number>();
    const priority = (place: Place) => {
      const cached = priorityCache.get(place.id);
      if (cached !== undefined) return cached;
      const value = rawPriority(place);
      priorityCache.set(place.id, value);
      return value;
    };
    const rawPriority = (place: Place) => {
      const base = savedMapPlaces.has(place.id) || visitedMapPlaces.has(place.id) || place.author ? 1
        : place.details?.unesco ? 2 : place.details?.heritageRef || (place.kind === 'Bilinen tarihî yer' && !place.lesserKnown) ? 3
          : place.kind === 'Gizli seyir noktası' ? 4 : place.lesserKnown ? 6 : 5;
      if (base <= 1) return base;
      // Çok gidilen yer türü ne olursa olsun öne geçer (Taksim, Kapalıçarşı küçük bir caminin arkasında kalmasın).
      const fame = popularityOf(place) / 100;
      return Math.max(1.1, Math.min(base, 5 - fame * 2) - fame * 1.5) + (worshipLabel.test(place.typeLabel ?? '') ? 0.9 * (1 - fame) : 0);
    };
    // Uzaktan bakışta (kümeler) hepsi sayılır; yakında ızgarayla seçilir.
    if (zoomedOut) return { markers: visible, pins: visible, visible, priority };
    // Izgara hücreleri sabit (kaydırınca kaymaz), hücre içinde önem sırası: küçük kaydırmalarda aynı işaretler kalır.
    // Ardından ekranda birbirine binenler ayıklanır (önemlisi kalır): uzaklaşınca simgeler iç içe giriyordu.
    const spread = declutter(pickSpread<(typeof visible)[number]>(visible, viewport, pinLimit * 2, priority), viewport, screenWidth, screenHeight, pinBox)
      .slice(0, pinLimit);
    const listed = pickSpread<(typeof visible)[number]>(visible, viewport, dense ? 300 : density === 'normal' ? 200 : 120, priority).sort((a, b) => a.distance - b.distance);
    return { markers: listed, pins: spread, visible, priority };
  }, [viewportBand, viewport, savedMapPlaces, visitedMapPlaces, dense, density, zoomedOut, pinLimit, pinBox, screenWidth, screenHeight]);

  // SABİT İŞARETLER (kasma düzeltmesi): yeni yerler geldikçe ya da harita biraz kayınca önem dağılımı değişiyor ve
  // ekrandaki işaretlerin bir kısmı kaybolup başka yerde beliriyordu ("karışık yükleniyor"). Her değişim iOS'ta yerel
  // görünümün baştan kurulması demek. Şimdi ekranda kalan işaretler korunur; boş yer olursa en önemliler eklenir,
  // daha önemli yerler geldiyse bir seferde en çok 12 işaret değiştirilir.
  // ÇAKIŞMA (1 Aralık 2026): eski işaretler de ekran kutusu denetiminden geçer. Uzaklaşınca birbirine yaklaşan eski
  // işaretlerden önemli olan kalır, binenler düşer; yakınlaşınca açılan yerlere yenileri gelir.
  const previousPins = useRef<string[]>([]);
  const pins = useMemo(() => {
    if (scope !== 'Keşif' || zoomedOut) return spreadPins;
    // Hesap Rust çekirdeğinde (core/orvian-core/src/markers.rs sticky_pins): 1) ekranda kalan eski işaretler, önem
    // sırasıyla (hedefte olanlar önce), birbirine binmiyorsa; 2) boş yerlere yeni hedef işaretler; 3) değiştirme yalnız
    // gelen yer GERÇEKTEN daha önemliyse (ör. sonradan gelen UNESCO/bilinen yer, az bilinen bir kaydın yerine), bir
    // seferde en çok 12. Eşit önemdeki yerleri değiştirmek yalnız görüntüyü karıştırıyordu.
    const indexOf = new Map(visibleAll.map((item, index) => [item.place.id, index]));
    const previous = previousPins.current.flatMap((id) => { const index = indexOf.get(id); return index === undefined ? [] : [index]; });
    const target = spreadPins.flatMap(({ place }) => { const index = indexOf.get(place.id); return index === undefined ? [] : [index]; });
    const chosen = stickyPinIndexes(viewport, screenWidth, screenHeight, pinBox, pinLimit, visibleAll.map(({ point }) => point),
      Float64Array.from(visibleAll, ({ place }) => pinPriority(place)), previous, target);
    const result = Array.from(chosen, (index) => visibleAll[index]);
    previousPins.current = result.map(({ place }) => place.id);
    return result;
  }, [spreadPins, visibleAll, zoomedOut, pinLimit, pinBox, pinPriority, viewport, screenWidth, screenHeight, scope]);
  // Uzaktan bakışta kümeler; ekranda birbirine yakın balonlar birleşir.
  const clusters = useMemo(() => zoomedOut ? clusterPlaces(markers, viewport, screenWidth, screenHeight) : [],
    [zoomedOut, markers, viewport, screenWidth, screenHeight]);
  const clusterKey = clusters.map((cluster) => cluster.id + ':' + cluster.count).join('|');

  const current = routes[activeIndex];
  // Sesli yönlendirme kayıtları sunucudan bir kez iner (services/modelSpeech); hesap açılmamış olsa da.
  useEffect(()=>{ const timer=setTimeout(()=>preloadVoice(),4000); return ()=>clearTimeout(timer); },[]);
  useEffect(()=>{
    if(!current)return;
    warmVoice(['start','walk-start','bike-start','left','right',...current.steps.map(step=>step.cue||'continue')]);
    if(current.coordinates[0])preloadNavigationSponsor(nearestProvince(current.coordinates[0])?.name);
  },[current]);
  // Rota çizgisi her ulaşım türünde ayarlardaki renkte (standart mavi; services/navPreferences routeColors).
  const [routeColor] = useRouteColor();
  const routeTone = routeColors[routeColor][nightMap ? 'night' : 'day'];
  const travelled = nightNavigation ? TRAVELLED.night : TRAVELLED.light;
  const routeDash = routePreferences.mode === 'Yaya' ? WALK_ROUTE_DASH : routePreferences.mode === 'Trekking' ? TREK_ROUTE_DASH : undefined;
  // Rota akışı (16 Aralık 2026): yeni rota, seçilen alternatif ve navigasyonun başlaması çizgiyi baştan akıtır.
  // Navigasyonda yalnız ilk rota akar. Yeniden rotada çizgi baştan akmaz: yenisi eskisinin üstünde belirir (veyoraMapHtml startSwap).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const navFlow = useMemo(() => (navigating && current ? current.id + ':nav' : ''), [navigating]);
  const routeReveal = navigating ? navFlow : current && scope === 'Rota' ? current.id + ':plan' : '';
  const routeMarkerKey = plannedPlaceIds.join('|') + ':' + (current?.id ?? '') + ':' + scope;
  const currentKey = current ? [current.id, current.coordinates.length, current.coordinates[0]?.latitude,
    current.coordinates[0]?.longitude, current.coordinates.at(-1)?.latitude, current.coordinates.at(-1)?.longitude].join(':') : '';
  const [enrichedRouteKey, setEnrichedRouteKey] = useState('');
  const showingRoute = mapVisible && scope === 'Rota' && Boolean(current);
  const allowRouteEnrichment = (navigating && Boolean(current)) || (showingRoute && enrichedRouteKey === currentKey);
  useEffect(() => {
    if (!showingRoute || navigating || enrichedRouteKey === currentKey) return;
    // Önce rota çizgisi ve ana kontroller görünür. Çevre taramaları ve öneriler sonraki karelerde başlar.
    const timer = setTimeout(() => setEnrichedRouteKey(currentKey), 600);
    return () => clearTimeout(timer);
  }, [showingRoute, navigating, currentKey, enrichedRouteKey]);
  // Küme ve rota işaretleri: yalnızca içerikleri değişince kısa süre yeniden çizilir.
  useEffect(() => {
    setTrackMarkers(true);
    const timer = setTimeout(() => setTrackMarkers(false), 500);
    return () => clearTimeout(timer);
  }, [clusterKey, routeMarkerKey]);

  function center(target: Region) {
    focusFits.current = false;
    setPendingCamera(target);
    if (mapReady.current) map.current?.animateToRegion(target, 420);
  }

  function panTo(point: GeoPoint) {
    if (mapReady.current) map.current?.animateCamera({ center: point }, { duration: 380 });
  }

  // Yere yakından bakış: şehirdeki yapılar için yakın, dağ/göl/kanyon gibi doğa yerleri için uzak.
  // 3B eğik bakış kaldırıldı (8 Aralık 2026): harita hep yukarıdan; binalar yukarıdan da hacimli görünüyor.
  function showPerspective(point: GeoPoint & { zoom?: number }) {
    const zoom = point.zoom ?? 16;
    const wide = zoom < 15;
    map.current?.animateCamera({ center: { latitude: point.latitude, longitude: point.longitude }, pitch: 0, heading: 0, zoom,
      altitude: wide ? 9000 : 1000 }, { duration: wide ? 1000 : 550 });
  }

  function focusPerspective(point: GeoPoint, place?: Place | null) {
    const target = { ...point, zoom: place && (place.category === 'Doğa' || place.category === 'Manzara' || place.category === 'Yürüyüş') ? 13.2 : 16 };
    const needsVectorMap = openTiles && !veyora;
    if (!mapReady.current || needsVectorMap) pendingPerspective.current = target;
    else showPerspective(target);
    if (needsVectorMap) {
      mapReady.current = false;
      setMapType('veyora');
    }
  }

  // Kart şeridi için sabit işlev (MiniCard memo'su bozulmasın); her zaman güncel select'i çağırır.
  const selectRef = useRef(select);
  selectRef.current = select;
  const selectFromCard = useCallback((place: Place) => selectRef.current(place, { pan: true }), []);
  function select(place: Place | null, options: { pan?: boolean; zoom?: boolean } = {}) {
    setSelected(place);
    if (!place) return;
    setFocusedId(place.id);
    haptics.selection();
    const point = getPlaceCoordinates(place);
    if (!point) return;
    if (options.zoom) center({ ...point, latitudeDelta: 0.06, longitudeDelta: 0.06 });
    else if (options.pan) panTo(point);
    else revealAboveCard(point);
  }

  /**
   * İşarete dokununca harita o yere kayar ve yer, açılan kartın ÜSTÜNDE kalır (Apple Haritalar gibi). Eskiden dokunulan
   * yere gidilmiyordu; kart çoğu zaman işaretin üstüne açılıp onu kapatıyordu. Kart henüz çizilmediği için yüksekliği
   * tahminidir (kapalı yer kartı ~290 pt). Haritanın iç boşluğu (mapPadding) hesaba katılır.
   */
  function revealAboveCard(point: GeoPoint) {
    if (!mapReady.current || !(viewport.latitudeDelta > 0)) return;
    const padTop = headerHeight;
    const padBottom = Math.max(0, cameraBottom - insets.bottom);
    const centerY = padTop + (screenHeight - padTop - padBottom) / 2;
    const cardTop = Math.max(headerHeight + 80, screenHeight - bottomOffset - 290);
    const targetY = (headerHeight + cardTop) / 2;
    const latitudePerPoint = viewport.latitudeDelta / screenHeight;
    map.current?.animateCamera({ center: { latitude: point.latitude + (targetY - centerY) * latitudePerPoint, longitude: point.longitude } }, { duration: 380 });
  }

  function routeScope() {
    haptics.selection();
    const point = selected && getPlaceCoordinates(selected);
    const endpoint = selected && point ? { name: selected.name, point, place: selected } : pin ? pinEndpoint(pin) : undefined;
    if (endpoint) {
      clearRoute();
      resetStops();
      setDestination(endpoint);
      setRecalcRequest((value) => value + 1);
    } else if (!current && !destination.point && !destination.name) {
      // Boş "Rota planla": önceki planın durakları (numaralı işaretler) taşınmaz.
      resetStops();
    }
    if (pin) clearPin();
    setPanelOpen(true);
    changeScope('Rota');
  }

  /** Bu yolculuğun bütün duraklarını bırak. Kalıcı plan (Geziler, planlı yerler) olduğu gibi kalır. */
  function resetStops() {
    setUseStops(false);
    setDayStops([]);
    setServiceStops([]);
    setStopOrder(null);
  }

  /**
   * Nereden / Nereye'deki X (12 Aralık 2026): eskiden yalnız arama yazısı siliniyordu, varış rotada kalıyordu.
   * Varış silinince hesaplanmış rota, gün planı ve hizmet durakları da kalkar; başlangıç silinince mevcut konuma döner.
   */
  function clearEndpoint(field: 'origin' | 'destination') {
    haptics.selection();
    clearRoute();
    preferredAlternative.current = -1;
    if (field === 'origin') {
      setOrigin(currentEndpoint);
      if (destination.name) setRecalcRequest((value) => value + 1);
      return;
    }
    resetStops();
    setDestination(emptyEndpoint);
  }

  /** Rotayı tamamen sil: varış, ara duraklar, hizmet durakları ve hesaplanmış rota. Kalıcı plan (Geziler) korunur. */
  function deleteRoute() {
    haptics.medium();
    const previous = { destination, dayStops, serviceStops, useStops, stopOrder };
    clearRoute();
    resetStops();
    preferredAlternative.current = -1;
    setDestination(emptyEndpoint);
    // Rota silinince keşfe dön (10 Aralık 2026): rota kipinde kalınca bir yere dokunmak "Varış yap / Rotaya durak
    // ekle" soruyordu, sanki rota hâlâ varmış gibi. Geri alınırsa rota ekranı da geri gelir.
    changeScope('Keşif');
    showUndo(t('Rota silindi'), () => {
      changeScope('Rota');
      setDestination(previous.destination);
      setDayStops(previous.dayStops);
      setUseStops(previous.useStops);
      setServiceStops(previous.serviceStops);
      setStopOrder(previous.stopOrder);
      if (previous.destination.name) setRecalcRequest((value) => value + 1);
    });
  }

  /** Yolculuğun durakları, kurucuda ve sonuçta görünen sırayla. */
  function tripStops(): Array<{ id: string; name: string; place: Place; service?: RoadService }> {
    const places = (current && !stopOrder ? stopsInRouteOrder : stops).map(({ place }) => ({ id: place.id, name: place.name, place }));
    const services = serviceStops.map((service) => ({ id: 'service:' + service.id, name: service.name, service, place: pointPlace({ name: service.name, point: service.point }, serviceMeta[service.kind].icon)! }));
    const list = [...places, ...services];
    return stopOrder ? list.sort((a, b) => orderIndex(stopOrder, a.id) - orderIndex(stopOrder, b.id)) : list;
  }

  /** Durakları değiştir ve rotayı yeniden hesapla: yalnız bu yolculuk için, kalıcı plana dokunmadan. */
  function commitStops(places: Place[], order: string[] | null) {
    setDayStops(places);
    setUseStops(false);
    setStopOrder(order);
    if (destination.name) setRecalcRequest((value) => value + 1);
  }

  function removeTripPoint(index: number) {
    const list = tripStops();
    haptics.light();
    if (index < list.length) {
      const target = list[index];
      const order = stopOrder?.filter((id) => id !== target.id) ?? null;
      if (target.service) {
        setServiceStops((items) => items.filter((stop) => 'service:' + stop.id !== target.id));
        commitStops(stops.map(({ place }) => place), order);
      } else commitStops(stops.map(({ place }) => place).filter((place) => place.id !== target.id), order);
      return;
    }
    // Varış çıkarıldı: durak varsa sonuncusu varış olur, yoksa kurucu boş varışla kalır.
    const last = list.pop();
    if (!last) { clearEndpoint('destination'); return; }
    applyTrip(list.map(({ place }) => place), last.place, stopOrder?.filter((id) => id !== last.id) ?? null);
  }

  function reorderTrip(from: number, to: number) {
    const list = tripStops();
    const rows = [...list.map(({ id, place }) => ({ id, place: place as Place | null })), { id: 'varis', place: pointPlace(destination) }];
    const [moved] = rows.splice(from, 1);
    rows.splice(to, 0, moved);
    if (rows[rows.length - 1].id === 'varis') {
      setStopOrder(rows.slice(0, -1).map(({ id }) => id));
      setRecalcRequest((value) => value + 1);
      return;
    }
    const places = rows.flatMap(({ place }) => place ? [place] : []);
    const last = places.pop();
    if (last) applyTrip(places, last, places.map(({ id }) => id));
  }

  /** Varış da değişti (hizmet durakları yeni varışta silindiği için hepsi sıradan durağa çevrilir). */
  function applyTrip(places: Place[], last: Place, order: string[] | null) {
    clearRoute();
    preferredAlternative.current = -1;
    setServiceStops([]);
    setDayStops(places);
    setUseStops(false);
    setStopOrder(order);
    setDestination({ name: last.name, point: getPlaceCoordinates(last), place: last.id.startsWith('stop:') ? undefined : last });
    setRecalcRequest((value) => value + 1);
  }

  function pointPlace(endpoint: Endpoint, icon?: string): Place | null {
    if (endpoint.place) return endpoint.place;
    const point = endpoint.point ?? (endpoint.current ? userPoint : undefined);
    return point ? stopFromLocation({ id: 'stop:' + point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5), name: endpoint.current ? t('Konumun') : endpoint.name,
      subtitle: '', fullName: endpoint.name, country: 'Türkiye', point, icon }) : null;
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
    routePreparing.current = false;
    setRoutes((previous) => previous.length ? [] : previous);
    setRouteMeta({});
    setRoutePhase(null);
    setMoreRoutesBusy(false);
    setRouteError('');
    setRouteTab('yollar');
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
  function routeInApp(target: Endpoint) {
    if (navigatingRef.current) return;
    clearRoute();
    // Yol tarifi = doğrudan A → B: planlı duraklar, eski yol üstü durakları ve eski alternatif seçimi taşınmaz.
    resetStops();
    preferredAlternative.current = -1;
    setSelected(null);
    setFixing(null);
    setOrigin(currentEndpoint);
    setDestination(target);
    setScope('Rota');
    setPanelOpen(true);
    setRecalcRequest((value) => value + 1);
  }

  useEffect(() => {
    const target = route.params?.directionsTo;
    if (!focused || !target) return;
    pendingPerspective.current = null;
    navigation.setParams({ directionsTo: undefined, focusPlace: undefined, focusRequest: undefined, focusIn3D: undefined });
    routeInApp({ name: target.name, point: { latitude: target.latitude, longitude: target.longitude } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, route.params?.directionsTo]);

  // Geziler → "İl haritası" / "Konaklama": şehir odağını aç (isteğe bağlı otel listesiyle).
  useEffect(() => {
    const request = route.params?.focusCity;
    if (!focused || !request) return;
    navigation.setParams({ focusCity: undefined });
    const shape = provinceShape(request.plate);
    const province = provinces.find((item) => item.plate === request.plate);
    if (!shape || !province || navigatingRef.current) return;
    clearPin();
    setSelected(null);
    setScope('Keşif');
    setFilter('Tümü');
    setLayersOpen(false);
    setCityFocus({ plate: province.plate, name: province.name, center: province.point, tripId: request.tripId, shape });
    // Orvian haritası ili kendisi sığdırır; Apple/Google'da bölgeye git.
    focusFits.current = veyora;
    const [west, south, east, north] = shape.bounds;
    if (!veyora) center({ latitude: (south + north) / 2, longitude: (west + east) / 2, latitudeDelta: (north - south) * 1.15, longitudeDelta: (east - west) * 1.15 });
    if (request.stays) {
      // Gezinin varış yeri ildeyse harita da oraya iner (Bodrum gezisinde Muğla'nın tamamı değil).
      const destination = request.center ?? trips.find((item) => item.id === request.tripId)?.destinationPoint;
      setTimeout(() => {
        if (destination && insideProvince(destination, province.plate)) center({ ...destination, latitudeDelta: 0.12, longitudeDelta: 0.12 });
        openCityStays(true);
      }, 900);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, route.params?.focusCity]);

  /**
   * Otel listesi: harita bir ilçeye yakınsa görünen bölge, değilse gezi duraklarının (yoksa il merkezinin) çevresi.
   * 15 Aralık 2026: eskiden ilin TAMAMI tek sorguyla isteniyordu; Overpass il genişliğinde 40 sn'de bile cevap
   * vermiyor (Manisa, İstanbul ölçüldü), uygulama 12 sn'de vazgeçip boş liste gösteriyordu. Şehir büyüklüğünde 1–8 sn.
   */
  function openCityStays(fromTrips = false) {
    haptics.selection();
    const near = !fromTrips && viewport.latitudeDelta <= 0.6 && Boolean(cityFocus && insideProvince(viewport, cityFocus.plate));
    setStaysView(near ? { latitude: viewport.latitude, longitude: viewport.longitude,
      latitudeDelta: Math.min(0.4, viewport.latitudeDelta), longitudeDelta: Math.min(0.5, viewport.longitudeDelta) } : 'auto');
  }

  function openHistoricFood() {
    haptics.selection();
    setLayersOpen(false);
    const wide = viewport.latitudeDelta > 0.25;
    setFoodView(wide ? { latitude: viewport.latitude, longitude: viewport.longitude, latitudeDelta: 0.14, longitudeDelta: 0.18 }
      : { latitude: viewport.latitude, longitude: viewport.longitude, latitudeDelta: viewport.latitudeDelta, longitudeDelta: viewport.longitudeDelta });
    setFoodMounted(true);
  }

  function exitCityFocus() {
    haptics.selection();
    setStaysView(null);
    setCityFocus(null);
  }

  useEffect(() => {
    const place = route.params?.focusPlace;
    const point = place && getPlaceCoordinates(place);
    if (!focused || !place || !point) return;
    setScope('Keşif');
    setCityFocus(null);
    setOverlays(prev => prev.lodging ? {...prev, lodging:false} : prev);
    setFilter('Tümü');
    setSelected(place);
    if (route.params?.focusIn3D) {
      focusPerspective(point, place);
    } else {
      pendingPerspective.current = null;
      center({ ...point, latitudeDelta: 0.06, longitudeDelta: 0.06 });
    }
    navigation.setParams({ focusPlace: undefined, focusRequest: undefined, focusIn3D: undefined });
  }, [focused, route.params, navigation, openTiles, veyora]);

  useEffect(() => {
    if (!focused || !route.params?.openOffline) return;
    setMapSettingsTab('offline');
    setLayersOpen(true);
    navigation.setParams({ openOffline: undefined });
  }, [focused, navigation, route.params?.openOffline]);

  // Ana ekran widget'ı → "Yer ara" / "Rota".
  useEffect(() => {
    const tool = route.params?.openTool;
    if (!focused || !tool) return;
    navigation.setParams({ openTool: undefined });
    if (navigatingRef.current) return;
    setLayersOpen(false);
    setCityFocus(null);
    if (tool === 'route') { routeScope(); return; }
    setScope('Keşif');
    openPlaceSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, navigation, route.params?.openTool]);

  // Keşfet → "Rota Önerileri" (Tarihi Rota / Doğa Rotası / Şehir Turu): gün planı o ilgiyle açılır.
  useEffect(() => {
    const request = route.params?.dayPlan;
    if (!focused || !request) return;
    navigation.setParams({ dayPlan: undefined });
    if (navigatingRef.current || accountNeeded('plan') || plusOnly(true, 'dayPlan')) return;
    setScope('Keşif');
    setSelected(null);
    setLayersOpen(false);
    setPin(null);
    setCityFocus(null);
    setDayPlanPreset(request);
    setDayPlanOpen(true);
  }, [focused, navigation, route.params?.dayPlan]);

  // Keşfet'teki arama: bulunan şehir, ilçe ya da adres haritada açılır; Keşfet'in konumu değişmez.
  useEffect(() => {
    const found = route.params?.showLocation;
    if (!focused || !found) return;
    navigation.setParams({ showLocation: undefined });
    if (navigatingRef.current) return;
    pendingPerspective.current = null;
    setScope('Keşif');
    setCityFocus(null);
    setFilter('Tümü');
    showFound(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, route.params?.showLocation]);

  // Paylaşım linki (orvian…/p?ll=…): nokta raptiye olarak açılır; ad linkte varsa başlık o olur.
  useEffect(() => {
    const target = route.params?.pinAt;
    if (!focused || !target) return;
    navigation.setParams({ pinAt: undefined });
    if (navigatingRef.current) return;
    pendingPerspective.current = null;
    setSelected(null);
    const point = { latitude: target.latitude, longitude: target.longitude };
    center({ ...point, latitudeDelta: 0.02, longitudeDelta: 0.02 });
    if (!target.name) { dropPin(point); return; }
    pinTask.current?.abort();
    const controller = new AbortController();
    pinTask.current = controller;
    setPin({ point, title: target.name, loading: true });
    reverseAddress(point, controller.signal).then((label) => {
      if (!controller.signal.aborted) setPin((current) => current && current.point === point ? { ...current, loading: false, subtitle: label?.title } : current);
    }, () => { if (!controller.signal.aborted) setPin((current) => current && current.point === point ? { ...current, loading: false } : current); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, route.params?.pinAt]);

  useEffect(() => {
    if (!focused || !route.params?.browseNearby) return;
    navigation.setParams({ browseNearby: undefined, browseLens: undefined });
    if (navigatingRef.current) return;
    pendingPerspective.current = null;
    setScope('Keşif');
    setCityFocus(null);
    chooseFilter(route.params.browseLens ?? 'Tümü');
    setSelected(null);
    setPin(null);
    setFixing(null);
    setLayersOpen(false);
    center(regionCamera(region, regionPoint));
  }, [focused, navigation, region, regionPoint, route.params?.browseNearby, route.params?.browseLens, chooseFilter]);

  useEffect(() => {
    if (!focused || !routeRequest.version || handledRoute.current === routeRequest.version) return;
    handledRoute.current = routeRequest.version;
    clearRoute();
    const itinerary = routeRequest.tripDay;
    const last = itinerary?.at(-1);
    const savedRoute = routeRequest.saved;
    const preset = routeExamples.find((item) => item.id === routeRequest.presetId);
    preferredAlternative.current = last ? -1 : savedRoute?.alternativeIndex ?? 0;
    // Rota planı / kayıtlı rota açıldı: duraklar bilinçli olarak bu rotanın parçası.
    setUseStops(!last);
    setStopOrder(null);
    setDayStops(itinerary?.slice(routeRequest.fromHere ? 0 : 1, -1).map(({ place }) => place) ?? []);
    if (itinerary && last) {
      const first = itinerary.length > 1 && !routeRequest.fromHere ? itinerary[0] : undefined;
      setOrigin(first ? { name: first.place.name, point: first.point, place: first.place } : currentEndpoint);
      setDestination({ name: last.place.name, point: last.point, place: last.place });
      setServiceStops([]);
      setPin(null);
      setFixing(null);
      setLayersOpen(false);
      setEndpointsOpen(false);
      setRecalcRequest((value) => value + 1);
    } else if (savedRoute) {
      setOrigin({ name: savedRoute.origin, point: savedRoute.originPoint });
      setDestination({ name: savedRoute.destination, point: savedRoute.destinationPoint });
      if (savedRoute.stops) {
        registerPlaces(savedRoute.stops);
        setPlannedPlaceIds(savedRoute.stops.map((place) => place.id));
      } else setPlannedPlaceIds([]);
      setRoutePreferences({ mode: savedRoute.mode, avoidTolls: savedRoute.avoidTolls ?? false, scenic: savedRoute.scenic ?? true });
    } else {
      // Hazır rota da mevcut konumdan başlar (Bafa: eskiden hep İzmir'den çıkıyordu). Konum yoksa rotanın kendi başlangıcı.
      setOrigin(preset && !getLocationInTurkey() ? { name: preset.origin } : currentEndpoint);
      setDestination(preset ? { name: preset.destination } : emptyEndpoint);
      // Hazır rotanın ara durakları da yüklenir (3 Aralık 2026): eskiden yalnız uçlar alınıyordu; "Manisa · dağ ve
      // miras döngüsü" Manisa → Manisa (0 km) açılıyordu. Rota da kendiliğinden hesaplanır.
      const variant = !preset ? undefined : routePreferences.mode === 'Trekking' && preset.trekking ? preset.trekking
        : routePreferences.avoidTolls || !preset.tollRoad ? preset.tollFree : preset.tollRoad;
      const presetStops = (variant?.stopIds ?? []).flatMap((id) => { const place = allSeedPlaces.find((item) => item.id === id); return place ? [place] : []; });
      setPlannedPlaceIds(presetStops.map((place) => place.id));
      // Hazır rotalar sürüş rotası ("≈ 75 km · 2 sa sürüş"): son seçilen yaya/bisiklet modu taşınmaz (Patika kalır).
      if (preset && routePreferences.mode !== 'Trekking' && routePreferences.mode !== 'Araç') setRoutePreferences({ mode: 'Araç' });
      if (preset) setRecalcRequest((value) => value + 1);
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
  const placeScan = useRef<AbortController | null>(null);
  const scanPlaces = mapVisible && !zoomedOut && !navigating;
  const pauseNewScans = Boolean(dayPlanOpen || selected || fullPlace || pin || placeSearch);
  const publishScannedPlaces = scanPlaces && !pauseNewScans;
  const publishScannedPlacesRef = useRef(publishScannedPlaces);
  publishScannedPlacesRef.current = publishScannedPlaces;
  useEffect(() => {
    if (scanPlaces) return;
    placeScan.current?.abort();
    placeScan.current = null;
  }, [scanPlaces]);
  useEffect(() => () => placeScan.current?.abort(), []);
  useEffect(() => () => { if (fetchedTimer.current) clearTimeout(fetchedTimer.current); }, []);
  const flushFetched = useCallback(() => {
    fetchedTimer.current = null;
    if (!publishScannedPlacesRef.current) return;
    lastFetchedFlush.current = Date.now();
    const items = Array.from(pendingFetched.current.values());
    pendingFetched.current = new Map();
    if (!items.length) return;
    // Tarama sonuçları kesilebilir güncelleme: sekme dokunuşu ya da sürükleme gelirse React önce onu işler.
    // (Sekmeye dönünce tarama yeniden başlıyor; 60–110 ms'lik çizimler sıradaki sekme dokunuşunu bekletiyordu.)
    startTransition(() => {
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
      let next = collapseTwins(Array.from(byId.values()), (id) => markedIds.current.saved.has(id) || markedIds.current.visited.has(id));
      // Elenen kopya her taramada yeniden gelir: geriye aynı liste kaldıysa harita yeniden çizilmesin.
      if (next.length === previous.length && next.every((place, index) => place === previous[index])) return previous;
      if (next.length > 1500) {
        const center = viewportRef.current;
        next = next.map((place) => {
          const point = getPlaceCoordinates(place);
          return { place, distance: point ? distanceMeters(center, point) : Number.MAX_VALUE };
        }).sort((a, b) => a.distance - b.distance).slice(0, 1500).map(({ place }) => place);
      }
      return next;
    });
    });
  }, []);
  // Publish only committed changes. A cache hit used to refresh the global
  // catalogue even when no marker changed, invalidating every visited tab.
  const lastPublished = useRef(new Map<string, Place>());
  useEffect(() => {
    if (!fetched.length) { lastPublished.current.clear(); return; }
    const next = new Map<string, Place>();
    const changed: Place[] = [];
    for (const place of fetched) {
      next.set(place.id, place);
      if (lastPublished.current.get(place.id) !== place) changed.push(place);
    }
    lastPublished.current = next;
    if (changed.length) startTransition(() => registerPlaces(changed));
  }, [fetched, registerPlaces]);
  const scheduleFetched = useCallback(() => {
    if (!publishScannedPlacesRef.current || fetchedTimer.current || !pendingFetched.current.size) return;
    const wait = Math.max(0, 1_000 - (Date.now() - lastFetchedFlush.current));
    fetchedTimer.current = setTimeout(flushFetched, wait);
  }, [flushFetched]);
  const addFetched = useCallback((items: Place[]) => {
    for (const place of items) pendingFetched.current.set(place.id, place);
    scheduleFetched();
  }, [scheduleFetched]);
  useEffect(() => {
    if (publishScannedPlaces) scheduleFetched();
  }, [publishScannedPlaces, scheduleFetched]);
  // Açılışta: daha önce taranmış bölgelerin yerleri cihaz önbelleğinden anında haritaya düşer (ağı beklemeden).
  // (Eskiden burada bütün bölge önbelleği okunuyordu — telefonda 4–6 sn donma. Yerler artık gömülü setten ve karo
  // önbelleğinden anında geliyor; bkz. services/placeCache.pruneMapRegionCache.)
  // Google yerleri yalnızca Google haritasında gösterilebilir.
  useEffect(() => {
    if (google) return;
    for (const id of pendingFetched.current.keys()) {
      if (id.startsWith('g-')) pendingFetched.current.delete(id);
    }
    setFetched((previous) => previous.some((place) => place.id.startsWith('g-')) ? previous.filter((place) => !place.id.startsWith('g-')) : previous);
  }, [google]);

  const regionRef = useRef({ region, regionPoint });
  regionRef.current = { region, regionPoint };
  const loadStatus = useAreaLoader<Place[]>({
    enabled: scanPlaces,
    paused: pauseNewScans,
    viewport,
    grow: 1.6,
    maxDelta: 3.6,
    resetKey: google ? 'google' : 'open',
    retryKey: refresh,
    delayMs: 300,
    // Karolar geldikçe yerler haritaya düşüyor; ilk ziyarette tüm karoların bitmesi biraz sürebilir.
    deadlineMs: 35_000,
    load: async (area, areaSignal) => {
      // Arayüz ilk sonuçları gösterdikten sonra açık kalan kaynaklar da rota planlayıcısına geçince durur.
      placeScan.current?.abort();
      const controller = new AbortController();
      placeScan.current = controller;
      const stopScan = () => controller.abort();
      areaSignal.addEventListener('abort', stopScan, { once: true });
      if (areaSignal.aborted) stopScan();
      const { signal } = controller;
      const { region: name, regionPoint: point } = regionRef.current;
      const placeRegion = distanceMeters(area, point) <= 90_000 ? name : 'Harita keşfi';
      let osmOk = true;
      let osmSettled = false;
      let osmDone: (() => void) | undefined;
      const osmFinished = new Promise<void>((resolve) => { osmDone = resolve; });
      const finishScan = () => {
        areaSignal.removeEventListener('abort', stopScan);
        if (placeScan.current === controller) placeScan.current = null;
      };
      const offline = await offlinePlacesForMap(area, placeRegion, signal).catch((error) => {
        finishScan();
        throw error;
      });
      if (signal.aborted) {
        finishScan();
        return { result: [], ttlMs: 0 };
      }
      if (offline.length) addFetched(offline);
      let latest: Place[] = [];
      let gotResults: (() => void) | undefined;
      const firstResults = new Promise<void>((resolve) => { gotResults = resolve; });
      if (offline.length) gotResults?.();
      // 2) Canlı kaynaklar üstüne ekler.
      const full = findNearbyPlaces(area, placeRegion, signal, {
        google: Boolean(google),
        // İlk cevap veren kaynağın sonuçları hemen haritaya düşer.
        onPartial: (partial) => {
          if (signal.aborted) return;
          latest = reconcileLivePlaces(partial);
          addFetched(latest);
          if (partial.length) gotResults?.();
        },
        onSource: (source, ok) => { if (source === 'osm') { if (!ok) osmOk = false; osmSettled = true; osmDone?.(); } },
      }).then((items) => signal.aborted ? [] : reconcileLivePlaces(items));
      void full.then(finishScan, finishScan);
      // Tarama durumu yavaş/çökük bir sunucuyu beklemesin: OpenStreetMap bittiğinde YA DA elde yer varsa 3 sn sonra
      // "bitti" sayılır. Geç gelen sonuçlar arka planda haritaya eklenmeye devam eder.
      const early = Promise.race([osmFinished, firstResults.then(() => new Promise<void>((resolve) => setTimeout(resolve, 3_000)))])
        .then(() => new Promise<null>((resolve) => setTimeout(() => resolve(null), 1_200)));
      const items = await Promise.race([full, early]);
      // (Tarama sonucu artık bölge önbelleğine yazılmıyor: 1.500 yerlik JSON her taramadan sonra JS'i 300–500 ms kilitliyordu;
      // OSM/Wikidata karoları zaten karo karo önbellekte.)
      if (items === null) {
        full.then((rest) => { if (!signal.aborted) addFetched(rest); }).catch(() => undefined);
        // OpenStreetMap düştüyse ve elde gömülü veri de yoksa diğer kaynakları bekle (hata ise yeniden denenir).
        if (!osmOk && !offline.length) await full;
      }
      // OpenStreetMap cevap vermediyse (ya da henüz bitmediyse) alan kısa süre sonra yeniden denenir;
      // biten karolar önbellekte olduğu için yeniden deneme yalnızca eksikleri ister.
      return { result: [...offline, ...(items ?? latest)], ttlMs: osmOk && osmSettled ? 10 * 60 * 1000 : 60_000 };
    },
    onResult: addFetched,
  });

  useEffect(() => {
    clearRoute();
  }, [origin, destination, routePreferences.mode, routePreferences.avoidTolls, plannedPlaceIds]);
  useEffect(() => {
    if (scope === 'Keşif' && routePreparing.current) clearRoute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);
  // Hizmet durakları (benzinlik, lokanta) bir rotaya özgü: başlangıç veya varış değişince temizlenir.
  useEffect(() => { setServiceStops([]); }, [origin, destination]);

  useEffect(() => () => routeTask.current?.abort(), []);

  // BAYAT ROTA (9 Aralık): başlangıç "Konumun" iken kullanıcı rotanın başından 300 m'den fazla uzaklaşınca rota
  // kendiliğinden yeniden hesaplanır. Eskiden önceki yolculuğun rotası (ör. varıştaki 20–30 m) panelde kalıyor,
  // Başlat'a basınca navigasyon eski rotayla açılıp anında "Vardın · 0 m" diyordu (emülatörde görüldü).
  // Aynı noktadan tekrar tekrar hesaplanmasın diye son yenilemenin yapıldığı konum hatırlanır (yolu uzak yerler).
  const staleRecalcAt = useRef<GeoPoint | null>(null);
  useEffect(() => {
    if (navigating || previewing || scope !== 'Rota' || !origin.current || !current || !userPoint || routePreparing.current) return undefined;
    if (distanceMeters(userPoint, current.coordinates[0]) < 300) return undefined;
    if (staleRecalcAt.current && distanceMeters(userPoint, staleRecalcAt.current) < 300) return undefined;
    const timer = setTimeout(() => {
      staleRecalcAt.current = userPoint;
      setRecalcRequest((value) => value + 1);
    }, 1_200);
    return () => clearTimeout(timer);
  }, [userPoint, navigating, previewing, scope, origin.current, current]);

  // Rota üzerindeki öneriden durak eklenince rota silinip kalmasın, yeni durakla yeniden hesaplansın.
  useEffect(() => {
    if (recalcRequest) void calculate(true);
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
  const pathsOn = onScreen && ((overlays.trails && pathSpan <= markedTrailSpan) || (overlays.cycling && detailedPaths));
  const pathKey = String(overlays.trails) + overlays.cycling + detailedPaths;
  const hasLivePaths = pathsOn && pathScan?.key === pathKey && containsArea(pathScan.area, pathViewport);
  const bundledPaths = useMemo(() => pathsOn && overlays.trails && !hasLivePaths ? catalogTrails(pathViewport) : [],
    [hasLivePaths, overlays.trails, pathViewport, pathsOn]);
  const visiblePaths = hasLivePaths ? pathScan.paths : bundledPaths;
  useEffect(() => {
    if (routePreferences.mode === 'Trekking') setOverlays((current) => current.trails ? current : { ...current, trails: true });
  }, [routePreferences.mode]);
  const pathStatus = useAreaLoader<MapPath[]>({
    enabled: mapRendering && pathsOn,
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
  const lodgingOn = onScreen && overlays.lodging && viewport.latitudeDelta <= 0.6;
  useEffect(() => { if (!lodgingOn) setLodging([]); }, [lodgingOn]);
  const lodgingStatus = useAreaLoader<Place[]>({
    enabled: mapRendering && lodgingOn,
    viewport,
    grow: 1.5,
    maxDelta: 0.6,
    delayMs: 600,
    deadlineMs: 45_000,
    // 16 Aralık 2026: taranmış alanın otelleri yeniden verilir. Eskiden oteller kapatılıp açılınca, sekme değişince ya da
    // başka bölgeye gidip dönünce alan "taranmış" sayıldığı için 10 dk boyunca haritada hiç otel görünmüyordu.
    replayCached: true,
    // Karolar geldikçe oteller haritaya düşer; hepsinin bitmesi beklenmez.
    load: async (area, signal) => ({ result: await getAreaLodging(area, regionRef.current.region, signal, (partial) => {
      if (!signal.aborted) { setLodging(partial); registerPlaces(partial); }
    }) }),
    onResult: (found) => { setLodging(found); registerPlaces(found); },
  });

  // Haritadaki otel işaretleri (10 Aralık 2026): eskiden listenin ilk 60'ı (OSM sırası, rastgele) gösteriliyordu;
  // Sultanahmet'te görünümdeki 431 otelden 50'si çıkıyor, ekranın bir köşesi dolup öbürü boş kalıyordu, kaydırınca da
  // değişmiyordu. Şimdi yalnız görünümdekiler, ekrana yayılarak (dünyaya sabit ızgara) ve önem sırasıyla (yıldızlı,
  // web sitesi olan otel önce); birbirine binenler ayıklanır. Şehir odağında yalnız ildeki oteller.
  const { pins: lodgingPins, total: lodgingInView, items: lodgingItems } = useMemo(() => {
    if (!overlays.lodging || zoomedOut || !lodging.length) return { pins: [], total: 0, items: [] };
    const items = lodging.flatMap((place) => {
      const point = getPlaceCoordinates(place);
      if (!point || !inViewport(point, viewport)) return [];
      if (cityFocus && (place.typeLabel !== 'Otel' || !insideProvince(point, cityFocus.plate))) return [];
      return [{ place, point }];
    });
    const priority = (place: Place) => (place.typeLabel === 'Otel' ? 0 : 2) - (place.details?.stars ? 3 + parseInt(place.details.stars, 10) / 10 : 0)
      - (place.details?.website ? 1 : 0);
    return { pins: declutter(pickSpread(items, viewport, 90, priority), viewport, screenWidth, screenHeight, PIN_BOX).slice(0, 60), total: items.length, items };
  }, [overlays.lodging, zoomedOut, lodging, viewport, cityFocus, screenWidth, screenHeight]);
  // Otel kipi (16 Aralık 2026, emülatörde görüldü): "Oteller" seçilince otel işaretleri aynı mor damla biçimindeki onlarca
  // tarihî/doğa yerinin arasında kayboluyordu, başlık da "88 yer bu alanda" diyordu. Artık yalnız oteller (ve seçili yer)
  // görünür, başlık otel durumunu söyler.
  const hotelMode = overlays.lodging && scope === 'Keşif' && !navigating;
  const hotelStatus = !hotelMode ? undefined
    : viewport.latitudeDelta > 0.6 ? t('Otelleri görmek için yakınlaş')
      : lodgingInView ? tn('{n} konaklama yeri bu alanda', lodgingInView)
        : lodgingStatus === 'loading' || (lodgingOn && !lodging.length && lodgingStatus === 'idle') ? 'Oteller aranıyor…'
          : lodgingStatus === 'error' ? t('Otellere ulaşılamadı · biraz sonra yeniden dene')
            : t('Bu alanda kayıtlı otel yok · başka bir yere kaydır');

  // Çevrimdışı indirme (services/offlineArea.ts): ekrandaki bölgenin yer karoları + fotoğrafları.
  const [offlineJob, setOfflineJob] = useState<{ busy: boolean; text: string } | null>(null);
  const [offlineAreas, setOfflineAreas] = useState<OfflineArea[]>([]);
  const offlineTask = useRef<AbortController | null>(null);
  useEffect(() => { if (layersOpen) void listOfflineAreas().then(setOfflineAreas); }, [layersOpen]);
  useEffect(() => () => offlineTask.current?.abort(), []);

  function downloadVisibleArea() {
    if (accountNeeded('offline')) return;
    if (offlineTask.current) {
      offlineTask.current.abort();
      offlineTask.current = null;
      setOfflineJob({ busy: false, text: t('İndirme durduruldu.') });
      return;
    }
    const span = Math.max(viewport.latitudeDelta, viewport.longitudeDelta);
    if (span > MAX_OFFLINE_SPAN) {
      haptics.warning();
      setOfflineJob({ busy: false, text: t('Bölge çok büyük: bir ilçe ya da şehir görünecek kadar yakınlaş.') });
      return;
    }
    // Aynı bölgeyi tazelemek yeni bölge sayılmaz.
    if (plusNeededFor('offline', offlineAreas.filter(({ area }) => Math.hypot(area.latitude - viewport.latitude, area.longitude - viewport.longitude) > 0.05).length)) return;
    haptics.medium();
    const center = { latitude: viewport.latitude, longitude: viewport.longitude };
    const name = nearestProvince(center)?.name ?? t('Harita bölgesi');
    const controller = new AbortController();
    offlineTask.current = controller;
    setOfflineJob({ busy: true, text: t('Hazırlanıyor…') });
    downloadArea(name, { ...center, latitudeDelta: viewport.latitudeDelta, longitudeDelta: viewport.longitudeDelta }, {
      signal: controller.signal,
      onProgress: ({ phase, done, total }) => {
        if (controller.signal.aborted || phase === 'done') return;
        setOfflineJob({ busy: true, text: (phase === 'places' ? t('Yerler iniyor') : t('Fotoğraflar iniyor')) + ' · ' + done + '/' + total });
      },
    }).then((entry) => {
      if (controller.signal.aborted) return;
      haptics.success();
      setOfflineJob({ busy: false, text: t('{name} hazır: {places} yer, {photos} fotoğraf', { name: entry.name, places: entry.places, photos: entry.photos }) });
      void listOfflineAreas().then(setOfflineAreas);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      haptics.error();
      setOfflineJob({ busy: false, text: error instanceof Error ? tx(error.message) : t('İndirilemedi. Tekrar dene.') });
    }).finally(() => { if (offlineTask.current === controller) offlineTask.current = null; });
  }

  /** Üst şeritteki "Oteller" çipi: açınca uzaksa şehir ölçeğine yaklaşır (oteller 0,6°'den yakında yüklenir). */
  function toggleHotels() {
    const turningOn = !overlays.lodging;
    toggleOverlay('lodging');
    if (turningOn && viewport.latitudeDelta > 0.3) {
      const target = userPoint && inViewport(userPoint, viewport) ? userPoint : { latitude: viewport.latitude, longitude: viewport.longitude };
      center({ ...target, latitudeDelta: 0.12, longitudeDelta: 0.12 });
    }
  }

  function toggleOverlay(key: keyof typeof overlays) {
    haptics.selection();
    setOverlays((current) => ({ ...current, [key]: !current[key] }));
  }

  /** Konum izni: yoksa ister; kalıcı olarak reddedildiyse Ayarlar'a yönlendirir. */
  async function ensureLocationPermission(signal?: AbortSignal) {
    try {
      const permission = await requestForegroundPermissionsAsync();
      if (signal?.aborted) return false;
      if (permission.granted) return true;
      Alert.alert(t('Konum izni kapalı'), t('Konumunu haritada göstermek ve oradan rota çizmek için Ayarlar’dan konum iznini aç.'), [
        { text: t('Vazgeç'), style: 'cancel' },
        { text: t('Ayarları aç'), onPress: () => { void Linking.openSettings().catch(() => undefined); } },
      ]);
    } catch { /* izin penceresi açılamadı */ }
    return false;
  }

  /** Hızlı konum: önce cihazın son bilinen konumu (anında), sonra kesin konum. */
  async function quickFix(maxAgeMs: number) {
    const last = await lastKnownPosition({ maxAge: maxAgeMs, requiredAccuracy: 500 });
    if (last && isUsableFix(last.coords)) return last.coords;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const fresh = await Promise.race([
        deviceFix({ accuracy: Accuracy.Balanced }),
        new Promise<null>((resolve) => { timeout = setTimeout(() => resolve(null), 12_000); }),
      ]);
      return fresh && isUsableFix(fresh.coords) ? fresh.coords : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  function tellAbroad() {
    center(regionCamera(region, regionPoint));
    Alert.alert(t('Şu an Türkiye dışındasın'), t('Orvian haritası şimdilik Türkiye’yi kapsıyor. Üstteki aramadan istediğin yere gidebilirsin.'));
  }

  sideHandlers.current = { list: () => { haptics.selection(); openListRef.current(); }, plan: openDayPlan, locate: () => { void locateMe(); } };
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

  function setEndpoint(field: Field, endpoint: Endpoint) {
    setSearchField(null);
    if (field === 'stop') {
      const place = pointPlace(endpoint);
      if (!place) return;
      const list = tripStops();
      const at = list.findIndex(({ id }) => id === editStop);
      setEditStop(null);
      if (list.some(({ id }) => id === place.id)) return;
      // Var olan bir durağın yerine seçildiyse aynı sıraya girer; değilse sona eklenir ve sıra yola göre bulunur.
      const replaced = at < 0 ? undefined : list[at];
      if (replaced?.service) setServiceStops((items) => items.filter((stop) => 'service:' + stop.id !== replaced.id));
      const places = stops.map((stop) => stop.place);
      const next = replaced && !replaced.service ? places.map((item) => item.id === replaced.id ? place : item) : [...places, place];
      commitStops(next, stopOrder ? replaced ? stopOrder.map((id) => id === replaced.id ? place.id : id) : [...stopOrder, place.id] : null);
      return;
    }
    clearRoute();
    // İki uç da belliyse rota kendiliğinden hesaplanır (30 Aralık 2026): "Rota hesapla" düğmesine gerek kalmadı.
    // Duraklar kurucuda göründüğü için uç değişince de kalır.
    if (serviceStops.length) { setDayStops(tripStops().map(({ place }) => place)); setUseStops(false); setServiceStops([]); }
    if (field === 'origin') setOrigin(endpoint);
    else setDestination(endpoint);
    if (field === 'destination' || destination.name) setRecalcRequest((value) => value + 1);
  }

  async function currentPosition(signal: AbortSignal): Promise<GeoPoint> {
    const known = getLastLocation();
    if (isFresh(known, routeLocationMaxAge)) return { latitude: known.latitude, longitude: known.longitude };
    if (!(await ensureLocationPermission(signal))) throw new Error(t('Mevcut konumdan rota için konum izni gerekli. Ayarlar’dan izin verebilir ya da başlangıcı elle seçebilirsin.'));
    if (signal.aborted) throw new Error('İptal edildi');
    setShowsUser(true);
    // Tek bekleme süresi içinde hem haritanın konum olayı hem cihaz konumu denenir.
    return new Promise<GeoPoint>((resolvePoint, reject) => {
      let settled = false;
      function cleanUp() {
        settled = true;
        clearTimeout(timer);
        unsubscribe();
        signal.removeEventListener('abort', cancel);
      }
      function cancel() {
        cleanUp();
        reject(new Error('İptal edildi'));
      }
      function finish(point: GeoPoint) {
        cleanUp();
        resolvePoint({ latitude: point.latitude, longitude: point.longitude });
      }
      function onLocation() {
        const fix = getLastLocation();
        if (isFresh(fix, routeLocationMaxAge)) finish(fix);
      }
      const timer = setTimeout(() => {
        cleanUp();
        reject(new Error(t('Konumun alınamadı. Başlangıcı elle seçebilir ya da tekrar deneyebilirsin.')));
      }, 14_000);
      const unsubscribe = subscribeLocation(onLocation);
      signal.addEventListener('abort', cancel, { once: true });
      onLocation();
      if (!settled) void quickFix(routeLocationMaxAge).then((direct) => {
        if (!direct || settled) return;
        finish(direct);
        reportLocation({ latitude: direct.latitude, longitude: direct.longitude, accuracy: direct.accuracy ?? undefined });
      }).catch(() => undefined);
    });
  }

  function needsRefinement(place?: Place) {
    return Boolean(place && locationStatus(place) === 'approximate');
  }

  async function resolve(endpoint: Endpoint, signal: AbortSignal) {
    if (endpoint.current) {
      const here = await currentPosition(signal);
      if (!isAbroad(here)) return here;
      // Türkiye dışından planlanan rota, varışın bulunduğu ilin merkezinden başlar; başlangıç elle değiştirilebilir.
      const city = nearestProvince(destination.point ?? regionPoint);
      const start = city && (!destination.point || distanceMeters(city.point, destination.point) > 1_000) ? city : { name: region, point: regionPoint };
      if (!signal.aborted) {
        // Başlangıç değişince süren hesap silinir (aşağıdaki etki); aynı çizimde yenisi başlar.
        setOrigin({ name: start.name, point: start.point });
        setRecalcRequest((value) => value + 1);
        routeTask.current?.abort();
      }
      throw new Error('İptal edildi');
    }
    if (endpoint.place && endpoint.point && !signal.aborted && needsRefinement(endpoint.place)) {
      return waitForRouteCoordinate(endpoint.place, endpoint.point, signal);
    }
    if (endpoint.point) return (endpoint.place && getPlaceCoordinates(endpoint.place)) ?? endpoint.point;
    const key = normalizeSearch(endpoint.name);
    const local = searchLocations(endpoint.name).find((item) => normalizeSearch(item.name) === key || normalizeSearch(item.fullName) === key);
    if (local && local.kind === 'city') return local.point;
    const found = await searchGlobalLocations(endpoint.name, signal);
    if (!found[0]) throw new Error(t('{name} bulunamadı. Aramada bir sonuç seç.', { name: endpoint.name }));
    return found[0].point;
  }

  /**
   * Ara noktaları (kayıtlı duraklar + hizmet durakları) verilen rota boyunca sıraya koyar. Navigasyon oturumu da
   * buradan alır: hesaplanan rota durakları en kısa sırayla dolaştığı için oturumun sırası da o olur.
   */
  function orderedVia(previous?: CalculatedRoute) {
    if (stopOrder) return tripStops().flatMap(({ place, service }) => { const point = service?.point ?? getPlaceCoordinates(place); return point ? [point] : []; });
    const via: Array<{ point: GeoPoint; order: number }> = stops.map(({ point }, index) => ({ point, order: index }));
    for (const item of serviceStops) via.push({ point: item.point, order: Number.POSITIVE_INFINITY });
    if (!previous || previous.coordinates.length < 2 || via.length < 2) return via.map(({ point }) => point);
    const model = buildNav(previous);
    return via.map(({ point }) => ({ point, along: locate(model, point).along }))
      .sort((a, b) => a.along - b.along).map(({ point }) => point);
  }

  async function calculate(replacePending = false) {
    if (!replacePending && routePreparing.current) return;
    const previous = current;
    clearRoute();
    if (!origin.name || !destination.name) {
      setRouteError(t('Başlangıç ve varış noktalarını seç.'));
      return;
    }
    if (useStops && plannedStops.length !== plannedPlaceIds.length) {
      setRouteError(t('Bazı kayıtlı durakların konumu eksik. Eksik durakları çıkarıp yeniden dene.'));
      return;
    }
    const controller = new AbortController();
    routeTask.current = controller;
    routePreparing.current = true;
    let keepingAlternatives = false;
    let destinationPending = needsRefinement(destination.place);
    setRoutePhase(origin.current ? 'location' : destinationPending ? 'verifying' : 'routing');
    try {
      const finishResult = resolve(destination, controller.signal).then((point) => { destinationPending = false; return point; });
      const startResult = resolve(origin, controller.signal).then((point) => {
        if (!controller.signal.aborted && destinationPending) setRoutePhase('verifying');
        return point;
      });
      const [start, finish] = await Promise.all([startResult, finishResult]);
      if (controller.signal.aborted) return;
      setRoutePhase('routing');
      if (!stops.length && distanceMeters(start, finish) < 10) throw new Error(t('Başlangıç ve varış birbirine çok yakın.'));
      // Duraklar eklendiği sırayla değil, gerçek yol süresine göre en kısa sırayla (OSRM süre tablosu, ~0,3 sn).
      // Hizmet durağı eklenmişse önceki rota zaten sıralıdır, o rota boyunca dizilir.
      const via = stopOrder || serviceStops.length ? orderedVia(previous)
        : await orderStops(start, stops.map(({ point }) => point), finish, routePreferences.mode, controller.signal);
      if (controller.signal.aborted) return;
      // Başka bir yolculukta seçilmiş "Alternatif 2" yeni yolculuğa taşınmasın: eskiden bir kez alternatife dokununca
      // sonraki BÜTÜN rotalarda en hızlı yol yerine o (çoğu zaman çok daha uzun) alternatif seçiliyordu.
      const tripKey = JSON.stringify([start, via, finish, routePreferences.mode, routePreferences.avoidTolls]);
      if (tripKey !== lastTripKey.current) { lastTripKey.current = tripKey; preferredAlternative.current = -1; }
      // Araçta duraklı rota da iki motorla karşılaştırılıp yol kayıtlarıyla doğrulanır (24 Aralık 2026).
      const loadAlternativesSeparately = routePreferences.mode === 'Araç' || (!via.length && routePreferences.mode === 'Bisiklet');
      // OSRM alternatifleri ilk istekle gelir (sunucuda aynı süre, ~0,2 sn); yalnız Valhalla seçenekleri sonradan
      // aranır. Eskiden OSRM ikinci kez soruluyordu ve alternatifler ~3 sn sonra geliyordu (6 Aralık 2026 ölçümü).
      // Yola çıkmış kullanıcıda başlangıç gidiş yönündeki şeride oturtulur (yönsüz istekte karşı şeride oturup
      // "U dönüşü yap" diye başlıyordu; rota denetimi 8 Aralık 2026: Taksim → Ankara).
      const fix = origin.current ? getLastLocation() : null;
      const heading = fix && isFresh(fix, 15_000) && (fix.speed ?? 0) > 3 && fix.heading !== undefined && fix.heading >= 0 ? fix.heading : undefined;
      let results = labelRoutes(await calculateRoutes([start, ...via, finish], routePreferences.mode, routePreferences.avoidTolls,
        controller.signal, { alternatives: true, heading }));
      if (controller.signal.aborted) return;
      // Varış yolun ulaşmadığı bir yerdeyse (ören yeri, saray, göl) rotayı en uygun erişim noktasına (ziyaretçi otoparkı ya da
      // diğer motorun oturduğu yol) bitir: bkz. routing/arrival.ts. En çok ~5 sn; bulunamazsa doğrudan rota kalır.
      let arrival: GeoPoint | undefined;
      if (!destination.afterParking && !via.length && routePreferences.mode === 'Araç' && !routePreferences.avoidTolls) {
        const choice = await chooseArrival(start, finish, results[0], routePreferences.mode, controller.signal,
          (signal) => parkingNear(finish, signal)).catch(() => null);
        if (controller.signal.aborted) return;
        if (choice) {
          results = labelRoutes(choice.routes);
          arrival = choice.point;
          setLayerNotice(choice.kind === 'otopark' ? t('Varış: yere en yakın otopark') : t('Varış: yere en uygun yol'));
        }
      }
      resolvedEndpoints.current = { start, finish, arrival };
      const index = preferredAlternative.current < 0 ? recommendedRouteIndex(results, routePreferences.mode)
        : Math.min(preferredAlternative.current, results.length - 1);
      setRoutes(results);
      setActiveIndex(index);
      setSelected(null);
      fitRoute(results[index]);
      haptics.success();
      // Rota hemen görünür; alternatif yollar (Valhalla, ücretsiz yol) arka planda aranıp eklenir.
      if (loadAlternativesSeparately) {
        keepingAlternatives = true;
        setMoreRoutesBusy(true);
        // Harita ilk rotayı gösterirken alternatif sağlayıcıların çözümleme işini aynı kareye yığma.
        const timer = setTimeout(() => {
          if (controller.signal.aborted) return;
          void findMoreRoutes([start, ...via, arrival ?? finish], routePreferences.mode, routePreferences.avoidTolls, results, controller.signal, { osrmAlternativesIncluded: true, heading })
            .then((more) => {
              if (routeTask.current !== controller || controller.signal.aborted || navigatingRef.current || !more.length) return;
              setRouteMeta(Object.fromEntries(more.map((item) => [item.id, { label: item.label, hasToll: item.hasToll }])));
              // Değişmeyen rota aynı nesne kalır; gerçek yol kaydıyla ölçülünce süresi ya da toprak yolu değişen yenilenir.
              const merged = mergeRoutes(results, more);
              const existing = routesRef.current;
              if (!merged || existing[0] !== results[0] || existing.length !== results.length) return;
              setRoutes(merged);
              // Kullanıcı henüz seçmediyse yeni gelen seçeneklerle "güvenli ve kısa" öneri yeniden seçilir; seçtiyse kendi rotasında kalır.
              const picked = preferredAlternative.current;
              const best = picked < 0 ? recommendedRouteIndex(merged, routePreferences.mode) : Math.max(0, merged.findIndex((item) => item.id === results[picked]?.id));
              if (picked >= 0) preferredAlternative.current = best;
              setActiveIndex(best);
              if (merged[best].id !== results[picked < 0 ? index : picked]?.id) fitRoute(merged[best]);
            })
            .catch(() => undefined)
            .finally(() => {
              if (routeTask.current !== controller) return;
              routeTask.current = null;
              setMoreRoutesBusy(false);
            });
        }, 150);
        controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
      }
    } catch (error) {
      if (!controller.signal.aborted) haptics.error();
      if (!controller.signal.aborted) setRouteError(error instanceof Error && !/abort|network|servis yanıtı/i.test(error.message)
        ? error.message : t('Rota servisine ulaşılamadı. Tekrar deneyebilirsin.'));
    } finally {
      if (routeTask.current === controller) {
        routePreparing.current = false;
        if (!keepingAlternatives) {
          controller.abort();
          routeTask.current = null;
        }
        setRoutePhase(null);
      }
    }
  }

  // finish: yerin kendisi; arrival: rotanın gerçekte bittiği erişim noktası (otopark/yol), yoksa finish.
  const resolvedEndpoints = useRef<{ start: GeoPoint; finish: GeoPoint; arrival?: GeoPoint } | null>(null);
  const points = current ? resolvedEndpoints.current : null;
  const latestDestination = destination.place && getPlaceCoordinates(destination.place);
  const approximateFinish = Boolean(points && latestDestination &&
    (needsRefinement(destination.place) || distanceMeters(points.finish, latestDestination) > 40));
  const currentId = useMemo(() => points
    ? JSON.stringify([points.start, stops.map(({ point }) => point), points.finish, routePreferences.mode, routePreferences.avoidTolls, activeIndex]) : undefined,
    [points, stops, routePreferences.mode, routePreferences.avoidTolls, activeIndex]);
  const isSaved = useMemo(() => savedUserRoutes.some((item) => item.id === currentId), [savedUserRoutes, currentId]);

  const vehicleKind: VehicleKind = routePreferences.mode === 'Araç' ? 'car' : routePreferences.mode === 'Bisiklet' ? 'bike' : routePreferences.mode === 'Trekking' ? 'hike' : 'walk';
  const routeKey = currentKey;
  const activeServiceKind = navigating ? navServiceKind ?? (routePreferences.mode === 'Araç' ? 'fuel' : 'food') : serviceKind;

  useEffect(() => { setServiceKind(routePreferences.mode === 'Araç' ? 'fuel' : 'food'); }, [routePreferences.mode]);
  // YOL ÜSTÜ HİZMETLER ELLE AÇILIR (15 Aralık 2026, kullanıcı isteği): akaryakıt/mola/şarj artık her rotada kendiliğinden
  // aranıp sayılmıyor ve haritaya dökülmüyor. Rota panelinde "Göster"e ya da navigasyonda bir hizmet çipine basınca
  // yüklenir. Ayarlar › Navigasyon'da "Rotada kendiliğinden göster" ve sesli hizmet anonsu açılırsa eskisi gibi.
  const [servicesOpen, setServicesOpen] = useState(false);
  useEffect(() => { setServicesOpen(false); }, [currentKey]);
  const servicesWanted = servicesOpen || navPrefs.routeServices || (navigating && (navPrefs.serviceAlerts || navServiceKind !== null));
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
    if (!allowRouteEnrichment || !servicesWanted) return;
    // Araçla yalnız gidiş yönünün sağındaki tesisler (soldakine karşıdan geçilmez).
    const keep = (items: RoadService[]) => (routePreferences.mode === 'Araç' ? items.filter(onDrivingSide) : items);
    if (servicesRoute.current !== current) {
      servicesRoute.current = current;
      servicesDone.current = false;
      servicesAttempt.current = 0;
      const base = keep(reprojectServices(servicesRef.current, current.coordinates));
      servicesRef.current = base;
      setServices(base);
    }
    if (servicesDone.current) {
      setServicesStatus('idle');
      return;
    }
    const controller = new AbortController();
    setServicesStatus('loading');
    const merge = (items: RoadService[]) => {
      if (!controller.signal.aborted) setServices((previous) => mergeServices(previous, keep(items)));
    };
    // OTOMATİK YENİDEN DENEME: yüklenemeyen parça kalırsa 3, 8 ve 20 sn sonra yalnız eksik parçalar yeniden istenir
    // (biten parçalar önbellekte). Eskiden kullanıcı "Yeniden yükle"ye basmak zorundaydı.
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const retryLater = () => {
      const attempt = servicesAttempt.current;
      if (attempt >= 3) return false;
      servicesAttempt.current = attempt + 1;
      retryTimer = setTimeout(() => { servicesDone.current = false; setServicesRetry((value) => value + 1); }, [3_000, 8_000, 20_000][attempt]);
      return true;
    };
    const fromAlong = navigatingRef.current ? progressRef.current?.along ?? 0 : 0;
    getRoadServices(current.coordinates, controller.signal, merge, fromAlong)
      .then(({ items, missing }) => {
        if (controller.signal.aborted) return;
        setServices((previous) => mergeServices(previous, keep(items)));
        servicesDone.current = true;
        setServicesStatus('idle');
        if (missing) retryLater();
      })
      .catch(() => { if (!controller.signal.aborted) setServicesStatus(retryLater() ? 'loading' : 'error'); });
    return () => { controller.abort(); if (retryTimer) clearTimeout(retryTimer); };
  }, [current, allowRouteEnrichment, routePreferences.mode, servicesRetry, servicesWanted]);
  // Seçili türün bütün rota boyunca listesi (lezzette her 30 km'den en iyi 3'ü).
  const showServiceList = servicesOpen || navPrefs.routeServices;
  const shownServices = useMemo(() => showServiceList ? pickHighlights(services, serviceKind, 1000) : [], [services, serviceKind, showServiceList]);
  // Haritada: ekrandaki noktaların hepsi + bütün rotaya yayılmış özet (eskiden yalnız ilk 25 nokta çiziliyordu).
  // 2 Aralık: uzak görünümde (rota önizlemesi) akaryakıt işaretleri ekranda üst üste yığılıyordu (yol boyunca
  // mesafeye göre yayılıyor ama ekran pikseline bakılmıyordu). Ekranda kutusu başkasına binen işaret çizilmez;
  // rotaya eklenmiş duraklar her zaman kalır.
  const mapServices = useMemo(() => {
    // Çakışma Rust çekirdeğinde: önce duraklar (koşulsuz), sonra işaretler sırayla; durak olan işaret hep kalır.
    const candidates = servicesForMap(shownServices, viewport);
    const stopIds = new Set(serviceStops.map((stop) => stop.id));
    const modes = Uint8Array.from([...serviceStops.map(() => DECLUTTER.force), ...candidates.map((item) => stopIds.has(item.id) ? DECLUTTER.keep : DECLUTTER.tryAdd)]);
    const keep = declutterMask(viewport, screenWidth, screenHeight, SERVICE_BOX, SERVICE_BOX, [...serviceStops.map((stop) => stop.point), ...candidates.map((item) => item.point)], modes);
    return candidates.filter((_, index) => keep[serviceStops.length + index] === 1);
  }, [shownServices, viewport, screenWidth, screenHeight, serviceStops]);
  const [servicesExpanded, setServicesExpanded] = useState(false);
  useEffect(() => { setServicesExpanded(false); }, [serviceKind, currentKey]);

  // Yol üstündeki şehirler (internetsiz, uygulamadaki yerleşim kataloğundan).
  const routeTowns = useMemo(() => allowRouteEnrichment && current && routePreferences.mode !== 'Trekking' && current.distanceMeters > 15_000 ? townsAlongRoute(current.coordinates) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allowRouteEnrichment, routeKey, routePreferences.mode]);
  // Rota boyunca zaman profili (adım süreleriyle): yol üstü şehirlerin saati ve yolculuk planı aynı hesabı kullanır.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const routeTimeAt = useMemo(() => current ? timeProfile(current) : undefined, [routeKey]);
  // Yeni rota hesaplanınca panel orta boyda, üst kart tek satır açılır.
  useEffect(() => { if (routeKey) { setPanelOpen(true); setPanelTall(false); setEndpointsOpen(false); } }, [routeKey]);

  /** Şehre dokununca: rotanın o şehirden GEÇTİĞİ nokta açılır; oradaki tarihî yerler ve konaklamalar haritada. */
  // Yolculuk planındaki bir noktayı (hava uyarısı, mola şehri) haritada göster; panel küçülür.
  function focusRoutePoint(point: GeoPoint) {
    haptics.selection();
    setPanelOpen(false);
    center({ ...point, latitudeDelta: 0.12, longitudeDelta: 0.12 });
  }

  function showTown(town: RouteTown) {
    haptics.selection();
    setOverlays((value) => (value.lodging ? value : { ...value, lodging: true }));
    setFilter('Tümü');
    setPanelOpen(false);
    const target = town.routePoint ?? town.point;
    const span = town.population >= 500_000 ? 0.09 : 0.06;
    center({ ...target, latitudeDelta: span, longitudeDelta: span });
  }

  /** Rotaya durak ekle (konaklama, haritadaki yer): yalnız bu yolculuğa; kalıcı plana dokunmaz. Rota yeniden hesaplanır. */
  function addRouteStop(place: Place) {
    const places = stops.map((stop) => stop.place);
    if (places.some((item) => item.id === place.id)) return;
    registerPlaces([place]);
    haptics.light();
    const order = stopOrder;
    commitStops([...places, place], order ? [...order, place.id] : null);
    showUndo(t('{name} rotaya durak olarak eklendi', { name: place.name }), () => {
      setDayStops((list) => list.filter((item) => item.id !== place.id));
      setStopOrder(order);
      setRecalcRequest((value) => value + 1);
    });
  }

  /** Rota ekranında haritadaki bir yere dokununca: varış yap, durak ekle ya da ayrıntılara bak. */
  function routePlaceOptions(place: Place) {
    haptics.selection();
    const point = getPlaceCoordinates(place);
    if (!point) return;
    const hasDestination = Boolean(current || destination.point || destination.name);
    Alert.alert(place.name, [tType(place.typeLabel ?? place.category), tArea(place.district)].filter(Boolean).join(' · '), [
      { text: hasDestination ? t('Yeni varış yap') : t('Varış yap'), onPress: () => {
        registerPlaces([place]);
        clearRoute();
        setDestination({ name: place.name, point, place });
        setPanelOpen(true);
        setRecalcRequest((value) => value + 1);
      } },
      ...(hasDestination ? [{ text: t('Rotaya durak ekle'), onPress: () => addRouteStop(place) }] : []),
      { text: t('Ayrıntılar'), onPress: () => { changeScope('Keşif'); select(place, { pan: true }); } },
      { text: t('Vazgeç'), style: 'cancel' as const },
    ]);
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
    addRouteStop(place);
  }

  function addServiceStop(item: RoadService) {
    if (serviceStops.some((stop) => stop.id === item.id)) return;
    haptics.light();
    setServiceStops((list) => [...list, item]);
    if (navigating) void sessionRef.current?.addStops([item.point]);
    else setRecalcRequest((value) => value + 1);
    showUndo(t('{name} durak olarak eklendi', { name: item.name }), () => { setServiceStops((list) => list.filter((stop) => stop.id !== item.id)); if (!navigating) setRecalcRequest((value) => value + 1); });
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
  const navModel = navigating ? sessionRef.current?.snapshot.model ?? null : null;
  // Navigasyondaki ara duraklar (alt kartta listelenir, tek tek çıkarılabilir). Planlı duraklar burada kalıcı plandan
  // silinmez (plannedPlaceIds değişince rota temizleniyor, navigasyon kapanırdı): yalnız bu yolculuktan çıkarılır.
  const [navSkipped, setNavSkipped] = useState<string[]>([]);
  const navStopItems = useMemo(() => {
    if (!navModel) return [];
    return [
      ...stops.map(({ place, point }) => ({ id: 'place:' + place.id, name: place.name, point })),
      ...serviceStops.map((item) => ({ id: 'service:' + item.id, name: item.name, point: item.point })),
    ].filter((item) => !navSkipped.includes(item.id))
      .map((item) => ({ ...item, along: locate(navModel, item.point).along }))
      .sort((a, b) => a.along - b.along);
  }, [navModel, stops, serviceStops, navSkipped]);

  function removeNavStop(item: { id: string; name: string; point: GeoPoint }) {
    haptics.medium();
    const service = item.id.startsWith('service:') ? serviceStops.find((stop) => 'service:' + stop.id === item.id) : undefined;
    setNavSkipped((list) => [...list, item.id]);
    if (service) setServiceStops((list) => list.filter((stop) => stop.id !== service.id));
    void sessionRef.current?.removeStop(item.point);
    showUndo(t('{name} rotadan çıkarıldı', { name: item.name }), () => {
      setNavSkipped((list) => list.filter((id) => id !== item.id));
      if (service) setServiceStops((list) => list.some((stop) => stop.id === service.id) ? list : [...list, service]);
      void sessionRef.current?.addStops([item.point]);
    });
  }
  // Önündeki 5 km (sinyal giderse diye): her 1 km'de pencere kayar; harita karoları ve hız sınırları önceden indirilir.
  const aheadKm = progress && !previewing ? aheadBucket(progress.along) : 0;
  const ahead = useMemo(() => (navModel ? aheadSlice(navModel, aheadKm, routeRevision) : undefined), [navModel, aheadKm, routeRevision]);
  // Rota hazırken (Başlat'a basılmadan) yolun ilk 4 km'sinin karoları indirilir: navigasyon açılınca harita hemen dolu.
  const startAhead = useMemo(() => {
    if (navigating || !current || current.coordinates.length < 2) return undefined;
    const coords = current.coordinates;
    const cumulative = [0];
    for (let index = 1; index < coords.length && cumulative[index - 1] < 4_500; index += 1) cumulative.push(cumulative[index - 1] + distanceMeters(coords[index - 1], coords[index]));
    const line = sliceRoute(coords.slice(0, cumulative.length), cumulative, 0, 4_000);
    return line.length > 1 ? { key: 'start:' + current.id, line, tiles: tilesAlong(line) } : undefined;
  }, [navigating, current]);
  // Çizim için sadeleştirilmiş çizgiler (navigasyon hesapları tam geometriyle yapılır): harita hafifler.
  const overviewLines = useMemo(() => new Map(routes.map((item) => [item.id, routeOverview(item.coordinates)])), [routes]);
  const navLine = useMemo(() => (current && navigating ? simplifyForDisplay(current.coordinates, NAV_LINE_M) : null), [current, navigating]);
  // Rota çizgisi sürüş boyunca değişmez; geride kalan kısmı harita kendi boyar (veyoraMapHtml "ROTA BOYASI").
  const routeLine = navLine?.points ?? (current ? overviewLines.get(current.id)?.points ?? current.coordinates : []);
  // Sıradaki dönüşün oku: araçta 650 m, yürürken 120 m kala belirir; dönüş geçilince bir sonrakine geçer.
  const arrowCue = progress?.next?.cue;
  const arrowWalking = routePreferences.mode === 'Yaya' || routePreferences.mode === 'Trekking';
  const arrowStep = navigating && progress && !progress.arrived && !progress.offRoute && !rerouting && arrowCue
    && arrowCue !== 'continue' && !arrowCue.startsWith('continue-') && !isArrivalCue(arrowCue)
    && progress.toManeuver <= (arrowWalking ? 120 : 650) ? progress.stepIndex + 1 : -1;
  const arrowAlong = arrowStep >= 0 && progress ? Math.round(progress.along + progress.toManeuver) : 0;
  const mapArrow = useMemo<MapArrow | null>(() => {
    if (arrowStep < 0 || !navModel) return null;
    const turnAlong = navModel.stepStarts[arrowStep] ?? arrowAlong;
    const shape = maneuverArrow(navModel, turnAlong, Boolean(arrowCue?.startsWith('roundabout')));
    return shape ? { key: routeRevision + ':' + arrowStep, ...shape } : null;
    // Yalnız adım değişince yeniden hesaplanır (her GPS anında değil).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navModel, arrowStep, routeRevision]);

  /** Oturumdan gelen durumu ekrana yansıt (yeni rota, ilerleme, radar, daha hızlı yol, varış). */
  function applySession(state: SessionState) {
    const gpsWeak = (lastNavigationFix.current?.accuracy ?? 0) > 80;
    navigationActivity.current?.update(state.progress, gpsWeak ? 'gps' : state.estimated ? 'tunnel' : state.rerouting ? 'reroute' : state.offRoute ? 'offRoute' : undefined, state.route.coordinates);
    progressRef.current = state.progress;
    setProgress(state.progress);
    setRerouting(state.rerouting);
    setTrip((value) => value.startedAt === state.startedAt && value.travelledMeters === state.travelledMeters ? value
      : { startedAt: state.startedAt, travelledMeters: state.travelledMeters });
    setVehicleHeading(state.heading);
    setNavEstimated(state.estimated);
    // Yön-yukarı takipte kamera yönü konumla aynı çizimde yazılır (takip kamerası aynı değeri yazınca React çizmez):
    // eskiden her GPS anında ekran iki kez çiziliyordu.
    const walkingMode = routePreferences.mode === 'Yaya' || routePreferences.mode === 'Trekking';
    if (following && !northUp && !walkingMode) setCameraHeading(Math.round(state.heading));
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
      if (previewRef.current) { setArrivalNote(undefined); return; }
      recordDrive({ to: destination.name, mode: routePreferences.mode, startedAt: state.startedAt, endedAt: Date.now(), meters: state.travelledMeters,
        ...(routePreferences.mode === 'Araç' && { ...driveFuel(car, state.travelledMeters, (Date.now() - state.startedAt) / 1000), car: carName(car) || undefined }) });
      // Kişisel tempo: bu yolculuğun ölçülen temposuyla (en az ~10 dk'lık tahmini yol) yavaşça güncellenir.
      const tripPace = sessionRef.current?.tripPace;
      if (tripPace) learnPersonalPace(routePreferences.mode, learnPace(paces[routePreferences.mode], tripPace));
      // Araçla varınca park yeri kendiliğinden kaydedilir (haritada "P"; dönüşte "Aracıma yürü").
      const parkedAt = lastNavigationFix.current ?? state.progress?.snapped;
      if (routePreferences.mode === 'Araç' && parkedAt && !isGuest()) {
        const { latitude, longitude } = parkedAt;
        saveSpot('car', { point: { latitude, longitude }, name: t('{name} yakını', { name: destination.name }), at: Date.now() });
        setArrivalNote(t('Park yerin kaydedildi: dönüşte haritadaki P işaretine dokun.'));
      } else setArrivalNote(undefined);
    }
  }
  const applySessionRef = useRef(applySession);
  applySessionRef.current = applySession;

  function endSession() {
    navigationActivity.current?.stop();
    navigationActivity.current = undefined;
    lastNavigationFix.current = undefined;
    sessionRef.current?.stop();
    sessionRef.current = null;
    setRerouting(false);
    setNavCamera(undefined);
    setRouteCameras([]);
    setFasterRoute(undefined);
  }

  /** `continued`: aynı yolculuğun son yürüyüşü; üyesizken yeni yolculuk sayılmaz. */
  async function startNavigation(continued = false) {
    if (!current || current.coordinates.length < 2 || navigatingRef.current) return;
    // Türkiye dışındayken sürülecek yol yok: Başlat, rotanın önizlemesini açar.
    const known = getLastLocation();
    if (known && isAbroad(known)) { startPreview(); return; }
    const finish = points?.finish ?? current.coordinates[current.coordinates.length - 1];
    if (!continued && guest && !canDriveAsGuest(guestDrives, finish) && accountNeeded('navigation')) return;
    if (Platform.OS === 'android') {
      try {
        const permissions = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION, PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        ]);
        if (permissions[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert(t('Kesin konum gerekli'), t('Adım adım navigasyon için Ayarlar’dan Orvian’a kesin konum izni ver.'));
          return;
        }
      } catch { return; }
    } else if (!(await ensureLocationPermission())) return;
    if (navigatingRef.current) return;
    beginSession(current);
    if (!continued && guest) setGuestDrives((drives) => withGuestDrive(drives, finish));
    setShowsUser(true);
    const fix = getLastLocation();
    if (isFresh(fix, 10_000)) {
      receiveMapLocation(fix);
      map.current?.animateCamera({ center: fix, pitch: 55, heading: Math.max(0, fix.heading ?? 0), ...followZoom(fix.speed) }, { duration: 700 });
    } else {
      setUserFix(undefined);
      // "GPS bekleniyor" uzun sürmesin: konum servisinden doğrudan al.
      void quickFix(30_000).then((coords) => { if (coords && navigatingRef.current) receiveMapLocation(coords); });
    }
  }

  function startPreview() {
    if (!current || current.coordinates.length < 2 || navigatingRef.current) return;
    previewRef.current = true;
    beforePreview.current = userPoint;
    beginSession(current, true);
    setPreviewing(true);
  }
  const startPreviewRef = useRef(startPreview);
  startPreviewRef.current = startPreview;

  /** Navigasyon oturumunu ve ekranını açar; önizlemede arka plan konumu ve kilit ekranı bildirimi başlamaz. */
  function beginSession(route: CalculatedRoute, preview = false) {
    routeTask.current?.abort();
    routeTask.current = null;
    setMoreRoutesBusy(false);
    haptics.success();
    lastFollowCamera.current = undefined;
    arrivedOnce.current = false;
    sessionRevision.current = 0;
    endSession();
    const session = new NavigationSession({
      route,
      destination: route.endsAt ?? resolvedEndpoints.current?.arrival ?? resolvedEndpoints.current?.finish ?? route.coordinates[route.coordinates.length - 1],
      stops: orderedVia(route),
      mode: routePreferences.mode,
      avoidTolls: routePreferences.avoidTolls,
      pacePrior: paces[routePreferences.mode],
      checkFasterRoutes: !preview && routePreferences.mode === 'Araç' && navPrefs.fasterRoutes,
      autoArrive: navPrefs.autoArrive,
    });
    if (routePreferences.mode === 'Araç') session.setCameras(camerasAlongRoute(route));
    setRouteCameras(session.cameraList);
    setNavSkipped([]);
    session.subscribe((state) => applySessionRef.current(state));
    sessionRef.current = session;
    pavedEnd.current = route.endsAt;
    if (!preview) navigationActivity.current = startNavigationActivity(destination.name, routePreferences.mode === 'Yaya' || routePreferences.mode === 'Trekking', routePreferences.mode === 'Araç');
    setTrip({ startedAt: session.snapshot.startedAt, travelledMeters: 0 });
    setNorthUp(navPrefs.northUpDefault);
    setRouteRevision(0);
    setProgress(null);
    setFollowing(true);
    setSelected(null);
    setLayersOpen(false);
    navigatingRef.current = true;
    setNavigating(true);
  }

  // Önizleme saniyede bir ilerler: araç simgesi, kamera, manevra kartı ve anonslar gerçek sürüşteki yoldan geçer.
  useEffect(() => {
    if (!previewing) return undefined;
    const mode = routePreferences.mode;
    let along = 0;
    let speed = 0;
    let ticks = 0;
    let finish: ReturnType<typeof setTimeout> | undefined;
    const advance = () => {
      const session = sessionRef.current;
      if (!session || !navigatingRef.current) return;
      // İlk iki saniye başlangıçta durur: kamera yerine otursun.
      if ((ticks += 1) > 2) ({ along, speed } = previewStep(session.snapshot.model, along, mode));
      const pose = session.preview(along);
      if (!pose) return;
      setUserPoint(pose.point);
      setUserFix({ ...pose.point, speed, heading: pose.heading, accuracy: 5, at: Date.now() });
      if (session.snapshot.arrived) { clearInterval(timer); finish = setTimeout(() => stopNavigationRef.current(), 4_000); }
    };
    const timer = setInterval(advance, 1_000);
    advance();
    return () => { clearInterval(timer); clearTimeout(finish); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewing]);
  // Önizleme bitince gerçek konuma dönülür.
  useEffect(() => {
    if (!previewing || navigating) return;
    previewRef.current = false;
    setUserPoint(beforePreview.current);
    setUserFix(undefined);
    setPreviewing(false);
  }, [previewing, navigating]);

  const advice = useDestinationAdvice(focused && navigating && !previewing && !progress?.arrived && !destination.afterParking ?
    destination.point ?? resolvedEndpoints.current?.finish : undefined, destination.place, region, progress?.remainingSeconds ?? 0);
  const alternative = advice?.alternative;
  const pendingWalk = useRef<Endpoint | null>(null);
  useEffect(() => {
    if (!pendingWalk.current) return;
    if (pendingWalk.current !== destination || routePreferences.mode !== 'Yaya' || !focused || !!routeError || scope !== 'Rota') {
      pendingWalk.current = null;
    } else if (current && !navigating && !routePreparing.current) {
      pendingWalk.current = null;
      void startNavigation(true);
    }
  });
  function stopNavigation(options?: { skipFit?: boolean }) {
    navigatingRef.current = false;
    endSession();
    setNavigating(false);
    setNavServiceKind(null);
    setProgress(null);
    setTrailViewport(undefined);
    map.current?.animateCamera({ pitch: 0, heading: 0 }, { duration: 400 });
    if (current && !pendingWalk.current && !options?.skipFit) setTimeout(() => fitRoute(current), 420);
  }
  const stopNavigationRef = useRef(stopNavigation);
  stopNavigationRef.current = stopNavigation;

  useLayoutEffect(() => {
    setMapDockMounted(true);
    return () => setMapDockMounted(false);
  }, []);

  // Trafik ışıkları: rota hazır olunca (önizlemede de, 10 Aralık 2026) ve her yeni rotada; navigasyonda bulunduğun
  // yerden ileriye doğru çekilir.
  const signalMode = routePreferences.mode === 'Araç' || routePreferences.mode === 'Bisiklet';
  const signalsWanted = Boolean(current) && signalMode && (navigating || scope === 'Rota');
  useEffect(() => {
    if (!signalsWanted || !current) { setRouteSignals([]); setRouteHazards([]); return undefined; }
    const controller = new AbortController();
    setRouteSignals([]);
    void trafficSignalsAlongRoute(current, controller.signal, (list) => { if (!controller.signal.aborted) setRouteSignals(list); },
      progressRef.current?.along ?? 0, ({ hazards, cameras }) => {
        if (controller.signal.aborted) return;
        setRouteHazards(hazards);
        // Gömülü sette olmayan kamera bulundu: sürüşteki uyarılara eklenir.
        const session = cameras && routePreferences.mode === 'Araç' ? sessionRef.current : null;
        if (session) { session.setCameras(camerasAlongRoute(session.snapshot.route)); setRouteCameras(session.cameraList); }
      }).catch(() => undefined);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signalsWanted, current]);
  // ---- Sürücü bildirimleri (kaza, hız kontrolü): rota üstündekiler haritada ve HUD'da; navigasyonda 2 dk'da bir tazelenir.
  const [roadReports, setRoadReports] = useState<RoadReport[]>([]);
  useEffect(() => subscribeReports(setRoadReports), []);
  useEffect(() => {
    if (!current || scope !== 'Rota') return;
    const controller = new AbortController();
    const coords = current.coordinates;
    void refreshReports(coords, controller.signal);
    // Navigasyonda dakikada bir: başka sürücülerin yeni bildirimleri yolda kalırken gelir.
    const timer = navigating ? setInterval(() => { void refreshReports(coords, controller.signal); }, 60_000) : undefined;
    return () => { controller.abort(); if (timer) clearInterval(timer); };
  }, [current, navigating, scope]);
  // Duraklar en kısa sırayla dolaşılıyor (orderStops); listede de rotadaki sırayla görünsünler.
  const stopsInRouteOrder = useMemo(() => {
    if (!current || stops.length < 2) return stops;
    const model = buildNav(current);
    return stops.map((stop) => ({ stop, along: locate(model, stop.point).along })).sort((a, b) => a.along - b.along).map(({ stop }) => stop);
  }, [current, stops]);
  // Araç yolu yere kadar gitmiyorsa (kale tepesi, koy, ören yeri) rota en yakın yolda biter: kalan yürüme mesafesi.
  const finishWalkMeters = current && resolvedEndpoints.current && (routePreferences.mode === 'Araç' || routePreferences.mode === 'Bisiklet')
    ? distanceMeters(current.coordinates[current.coordinates.length - 1], resolvedEndpoints.current.finish) : 0;
  const reportsOnRoute = useMemo(() => (current && scope === 'Rota' ? reportsAlongRoute(current.coordinates, roadReports) : []),
    [current, roadReports, scope]);
  // Trafik: navigasyonda önündeki 12 km, rota önizlemesinde baştan 12 km (services/traffic).
  const previewModel = useMemo(() => (current && !navigating && scope === 'Rota' ? buildNav(current) : null), [current, navigating, scope]);
  const jamAlongs = useMemo(() => reportsOnRoute.filter((item) => item.report.kind === 'jam').map((item) => item.along), [reportsOnRoute]);
  const trafficSpans = useRouteTraffic(navModel ?? previewModel, navigating && !previewing && progress ? progress.along : 0, jamAlongs);
  const trafficStep = navigating && progress ? Math.round(progress.along / 50) : -1;
  const trafficAhead = useMemo(() => {
    if (trafficStep < 0) return undefined;
    const span = trafficSpans.find((item) => item.level === 2 && item.from > trafficStep * 50 - 60);
    return span ? { key: span.key, distance: Math.max(0, span.from - trafficStep * 50) } : undefined;
  }, [trafficSpans, trafficStep]);
  const spanModel = navModel ?? previewModel;
  const routeSpans = useMemo<LineSpan[] | undefined>(() => (spanModel && trafficSpans.length ? trafficSpans.map(({ level, from, to, start, end }) => ({
    from: from / spanModel.total, to: to / spanModel.total, start: [start.longitude, start.latitude], end: [end.longitude, end.latitude],
    color: level === 2 ? '#F0443A' : '#FF9F1C' })) : undefined), [spanModel, trafficSpans]);
  const reportStep = navigating && progress ? Math.round(progress.along / 25) : -1;
  const nextReport = useMemo(() => {
    if (reportStep < 0) return undefined;
    const along = reportStep * 25;
    const ahead = reportsOnRoute.find((item) => item.along > along - 30 && item.along - along < 2_000);
    return ahead ? { id: ahead.report.id, kind: ahead.report.kind, distance: Math.max(0, ahead.along - along) } : undefined;
  }, [reportStep, reportsOnRoute]);
  const drivingMode = routePreferences.mode === 'Araç' || routePreferences.mode === 'Bisiklet';
  function reportHere(kind: ReportKind) {
    const point = userPoint ?? progress?.snapped;
    if (!point) return;
    // Gidiş yönü: oturumun yönü (GPS yönü güvenilir değilse rotanın yönü). Karşı şeritteki sürücülere gösterilmez.
    void addReport(kind, point, sessionRef.current?.snapshot.heading ?? progress?.bearing);
  }

  // Navigasyonda önündeki 3 km'deki bütün kavşak ışıkları (en çok 30; karşı şerit dahil); konum 50 m'lik adımlarla
  // izlenir. Rota önizlemesinde rotanın bütün ışıkları (en çok 160). Ses ve hız kümesi yalnız rotadaki ışıkları sayar
  // (`onRoute`, services/trafficSignals).
  const signalStep = navigating && progress ? Math.round(progress.along / 50) : -1;
  const signalMarkers = useMemo(() => {
    if (!routeSignals.length) return [];
    // Önizlemede yalnız yakınlaşınca (şehir ölçeği): bütün rotaya bakarken yüzlerce lamba yolu örtmesin.
    if (!navigating) return viewport.latitudeDelta < 0.09 ? routeSignals.slice(0, 160) : [];
    if (signalStep < 0) return [];
    const along = signalStep * 50;
    return routeSignals.filter((item) => item.along > along - 20 && item.along - along < 3_000).slice(0, 30);
  }, [navigating, signalStep, routeSignals, viewport.latitudeDelta]);
  const countedSignals = useMemo(() => routeSignals.filter((item) => item.onRoute), [routeSignals]);
  // Önündeki 5 km'nin hız kameraları ve hemzemin geçitleri haritada da görünür.
  const roadSignMarkers = useMemo(() => {
    if (signalStep < 0) return [];
    const near = (item: { along: number }) => item.along > signalStep * 50 - 20 && item.along - signalStep * 50 < 5_000;
    return [...routeCameras.filter(near).flatMap((item) => (item.point ? [{ key: item.key, point: item.point, glyph: 'camera' }] : [])),
      ...routeHazards.filter((item) => item.kind === 'crossing' && near(item)).map((item) => ({ key: item.key, point: item.point, glyph: 'crossing' }))].slice(0, 16);
  }, [signalStep, routeCameras, routeHazards]);
  useEffect(() => () => {
    navigationActivity.current?.stop();
    sessionRef.current?.stop();
  }, []);
  // TÜNEL MODU (15 Aralık 2026): GPS susunca saniyede bir oturumdan tahmini konum istenir; araç simgesi ve kamera rota
  // boyunca son hızla ilerler, manevra kartı ve anonslar sürer. Gerçek konum gelince (receiveMapLocation) ona döner.
  // Tahmini konum oturuma geri verilmez (yalnız ekrana); son gerçek konum kaydı da değişmez.
  useEffect(() => {
    if (!navigating || previewing || !drivingMode || !navPrefs.tunnelMode) { setNavEstimated(false); return undefined; }
    const timer = setInterval(() => {
      const guess = sessionRef.current?.estimate();
      if (!guess || !navigatingRef.current) return;
      setUserPoint(guess.point);
      setUserFix({ ...guess.point, speed: guess.speed, heading: guess.heading, accuracy: undefined, at: Date.now() });
    }, 1_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigating, previewing, drivingMode, navPrefs.tunnelMode]);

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
    if (!navigating || !walkingMode || walkingArActive || !mapVisible) { setCompass(undefined); return undefined; }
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
  }, [navigating, walkingMode, walkingArActive, mapVisible]);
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

  // Oturum konum geri çağırmasında ilerler. Uygulama arka plandayken harita kamerası çalışmaz.
  useEffect(() => {
    const session = sessionRef.current;
    if (!navigating || !mapVisible || walkingArActive || !session || !userPoint || !userFix) return;
    const walking = routePreferences.mode === 'Yaya' || routePreferences.mode === 'Trekking';
    const state = session.snapshot;
    const next = state.progress;
    if (!next || !following) return;
    // Kuzey yukarı: harita dönmez, yalnızca araç simgesi döner. Yavaş yürürken yön pusuladan.
    const slow = (userFix.speed ?? 0) < 1.4;
    const heading = northUp ? 0 : walking && slow && compassRef.current !== undefined ? compassRef.current : state.heading;
    const point = next.matched ? next.snapped : userPoint;
    // Kavşağa yaklaşırken kamera kendiliğinden yakınlaşır (routing/engine.followZoom); "+ / −" ile seçilen fark korunur.
    const base = followCamera(userFix.speed, next.next ? next.toManeuver : undefined);
    const offset = navZoomOffset.current;
    const camera = { zoom: base.zoom + offset, altitude: base.altitude * Math.pow(2, -offset) };
    const previous = lastFollowCamera.current;
    const turn = previous ? Math.abs(((heading - previous.heading + 540) % 360) - 180) : 0;
    // AKICI TAKİP (8 Aralık 2026): araç hareket ederken her konumda kamera, bir sonraki konuma kadar geçecek süre boyunca
    // (son aralık, 0,4–1,2 sn) sabit hızla kayar; araç simgesi de aynı süreyle kaydığı için ikisi birlikte akar. Eskiden
    // 9 m'den kısa adımlar atlanıyor (şehir içinde 2 sn'de bir sıçrama) ve kamera 650 ms'de yavaşlayıp duruyordu.
    const now = Date.now();
    const moved = previous ? distanceMeters(previous.point, point) : Infinity;
    if (!previous || moved >= (walking ? 4 : 1.5) || turn > (walking ? 10 : 2) || previous.zoom !== camera.zoom) {
      const interval = previous?.at ? Math.max(400, Math.min(1_200, now - previous.at)) : 650;
      const gliding = Boolean(previous && moved < 120 && previous.zoom === camera.zoom && !walking);
      lastFollowCamera.current = { point, heading, zoom: camera.zoom, at: now };
      // Tam dereceye yuvarlanır: kesirli yön her GPS anında ekranı ikinci kez çizdiriyordu (araç simgesi için 1° yeter).
      setCameraHeading(Math.round(heading));
      map.current?.animateCamera({ center: point, heading, pitch: northUp ? 0 : navPitch, ...camera },
        { duration: gliding ? interval : 650, linear: gliding } as { duration: number });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userPoint, userFix, navigating, walkingArActive, mapVisible]);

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
  useEffect(() => { navZoomOffset.current = 0; if (navigating) setCreditOpen(false); }, [navigating]);
  // Art arda basışta kamera daha yoldadır: ölçülen anlık değere değil, varacağı değere eklenir (yoksa basışlar kayboluyordu).
  const zoomGoal = useRef<{ zoom?: number; altitude?: number; at: number } | null>(null);
  const zoomNav = useCallback((delta: number) => {
    let step = delta;
    // Takipteyken fark korunur ve sınırlıdır; genel bakışta ya da harita elle gezdirilirken yakınlaştırma serbesttir (eskiden
    // iki basıştan sonra düğme hiçbir şey yapmıyordu).
    if (followingRef.current) {
      const before = navZoomOffset.current;
      navZoomOffset.current = Math.max(-5, Math.min(3, before + delta));
      step = navZoomOffset.current - before;
    }
    if (!step) return;
    const go = (from: { zoom?: number; altitude?: number }) => {
      const zoom = typeof from.zoom === 'number' ? { zoom: Math.max(4, Math.min(20, from.zoom + step)) } : null;
      const altitude = typeof from.altitude === 'number' ? { altitude: from.altitude * Math.pow(2, -step) } : null;
      if (!zoom && !altitude) return;
      zoomGoal.current = { ...zoom, ...altitude, at: Date.now() };
      if (lastFollowCamera.current && zoom && followingRef.current) lastFollowCamera.current = { ...lastFollowCamera.current, zoom: zoom.zoom };
      map.current?.animateCamera({ ...zoom, ...altitude }, { duration: 260 });
    };
    const goal = zoomGoal.current;
    if (goal && Date.now() - goal.at < 700) { go(goal); return; }
    void map.current?.getCamera().then((camera) => go(camera ?? {})).catch(() => undefined);
  }, []);
  const followingRef = useRef(following);
  followingRef.current = following;

  /** Kamera araca döner ve onu izler. */
  function recenterNav() {
    clearTimeout(overviewTimer.current);
    setOverview(false);
    lastFollowCamera.current = undefined;
    setFollowing(true);
    const next = progressRef.current;
    const point = next?.matched ? next.snapped : userPoint;
    const base = followCamera(userFix?.speed, next?.next ? next.toManeuver : undefined);
    const offset = navZoomOffset.current;
    if (point) map.current?.animateCamera({ center: point, heading: northUp ? 0 : vehicleHeading, pitch: northUp ? 0 : navPitch,
      zoom: base.zoom + offset, altitude: base.altitude * Math.pow(2, -offset) }, { duration: 500 });
  }

  /** Rotanın kalan kısmı, manevra kartı ile alt panel arasında bütün görünür. */
  function overviewNav(edges: { top: number; bottom: number }) {
    if (overview && !following) { recenterNav(); return; }
    const line = sessionRef.current?.snapshot.route.coordinates ?? current?.coordinates;
    if (!line || line.length < 2) return;
    const next = progressRef.current;
    const ahead = next ? [next.matched ? next.snapped : userPoint ?? next.snapped, ...line.slice(next.segment + 1)] : line;
    setFollowing(false);
    setOverview(true);
    setCameraHeading(0);
    map.current?.animateCamera({ pitch: 0, heading: 0 }, { duration: 300 });
    clearTimeout(overviewTimer.current);
    // Araca dön düğmesine hemen basılırsa bu sığdırma iptal edilir (yoksa kamera takip ederken geri uzaklaşıyordu).
    overviewTimer.current = setTimeout(() => map.current?.fitToCoordinates(routeFitCoordinates(ahead.length > 1 ? ahead : line), {
      edgePadding: { top: edges.top + 36, right: 48, bottom: edges.bottom + 36, left: 40 }, animated: true,
    }), 320);
  }
  useEffect(() => { if (!navigating) { clearTimeout(overviewTimer.current); setOverview(false); } }, [navigating]);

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
    // Pusula her zaman araca döndürür: genel bakıştayken kamera aracın üstüne gelip takip etmiyor, araç ekrandan çıkıyordu.
    clearTimeout(overviewTimer.current);
    setOverview(false);
    setFollowing(true);
    lastFollowCamera.current = undefined;
    const point = progressRef.current?.matched ? progressRef.current.snapped : userPoint;
    const heading = next ? 0 : vehicleHeading;
    setCameraHeading(heading);
    const base = followCamera(userFix?.speed, progressRef.current?.next ? progressRef.current.toManeuver : undefined);
    if (point) map.current?.animateCamera({ center: point, heading, pitch: next ? 0 : navPitch, zoom: base.zoom + navZoomOffset.current,
      altitude: base.altitude * Math.pow(2, -navZoomOffset.current) }, { duration: 450 });
  }

  function shareEta() {
    if (!progress) return;
    const eta = arrivalTime(progress.remainingSeconds);
    // Link: şu anki konumdan varışa rota sayfası (alan kişi haritada görür); not satırında tahmini varış.
    const note = t('{name} yolundayım. Tahmini varış {eta} ({distance} kaldı).', { name: destination.name, eta, distance: formatDistance(progress.remainingMeters) });
    if (!destination.point) return;
    const link = routeLink({ to: destination.point, from: userPoint ?? undefined, name: destination.name,
      subtitle: t('Tahmini varış {eta} · {distance} kaldı', { eta, distance: formatDistance(progress.remainingMeters) }), walking: routePreferences.mode === 'Yaya' });
    void shareLink(link, { title: t('Tahmini varış'), note });
  }

  // Rota çıkınca panel büyüyor (alternatifler, şehirler): ilk sığdırma eski alt boşlukla yapılıp rota panelin altında
  // kalıyordu ("rotanın konumlandırması yanlış"). Rota hesaplandıktan sonraki 2 sn içinde panel boyu değişirse yeniden sığdırılır.
  const refitUntil = useRef(0);
  const refitTarget = useRef<CalculatedRoute | null>(null);
  useEffect(() => {
    if (Date.now() > refitUntil.current || !refitTarget.current || navigatingRef.current) return;
    const target = refitTarget.current;
    const timer = setTimeout(() => fitRoute(target, false), 160);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bottomHeight]);
  function fitRoute(target: CalculatedRoute, arm = true) {
    if (target.coordinates.length < 2) return;
    if (arm) { refitUntil.current = Date.now() + 2000; refitTarget.current = target; }
    map.current?.fitToCoordinates(routeFitCoordinates(target.coordinates), {
      edgePadding: { top: routeEdges.top + 30, right: routeEdges.right + 60, bottom: routeEdges.bottom + 30, left: routeEdges.left + 30 }, animated: true,
    });
  }

  function changeRouteMode(mode: typeof routePreferences.mode) {
    if (routeBusy && current) return;
    preferredAlternative.current = -1;
    setRoutePreferences({ mode });
    if (destination.name) setRecalcRequest((value) => value + 1);
  }

  const routeOptionChips = routePreferences.mode === 'Araç' ? <>
    <OptionChip icon="card-outline" label={t('Ücretsiz yol')} hint={t('Otoyol ve köprü geçişleri dışlanır')} on={routePreferences.avoidTolls}
      onPress={() => { preferredAlternative.current = -1; setRoutePreferences({ avoidTolls: !routePreferences.avoidTolls }); if (destination.name) setRecalcRequest((value) => value + 1); }} />
    <OptionChip icon="trail-sign-outline" label={t('Asfalt yol')} hint={t('Stabilize ve tarla yolları yalnız başka yol yoksa kullanılır')} on={navPrefs.avoidUnpaved}
      onPress={() => { navPrefs.setAvoidUnpaved(!navPrefs.avoidUnpaved); applyAvoidUnpaved(!navPrefs.avoidUnpaved); if (destination.name) setRecalcRequest((value) => value + 1); }} />
  </> : null;
  // Önerilen yol hep en üstte, gerisi süreye göre; rota nesnelerinin kendi sırası (seçim, kayıt) değişmez.
  const routeOrder = routes.map((_, index) => index).sort((a, b) => Number(b === recommendedIndex) - Number(a === recommendedIndex) || routes[a].durationSeconds - routes[b].durationSeconds);
  const savedRoutePlaces = useMemo(() => (scope === 'Rota' ? savedPlaceIds.flatMap((id) => { const place = placesById.get(id); return place ? [place] : []; }) : []),
    [scope, savedPlaceIds, placesById]);

  function saveRoute() {
    if (!current || !currentId || !points) return;
    if (!isSaved && accountNeeded('save')) return;
    haptics.light();
    if (isSaved) { removeSavedRoute(currentId); return; }
    // "Mevcut konum" kayıtta sabit bir noktaya dönüşür: o noktanın il adıyla saklanır.
    const originName = origin.current ? nearestProvince(points.start)?.name ?? t('Başlangıç') : origin.name;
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
      Alert.alert(t('Google Maps bağlantısı'), t('Google Maps bağlantısında tüm durakların korunması için en fazla üç ara durak kullan.'));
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
      Alert.alert(t('Harita açılamadı'), t('Tekrar dene veya rota noktalarını elle gir.'));
    }
  }

  async function shareRoute() {
    if (!current || !points) return;
    const subtitle = [origin.name + ' → ' + destination.name,
      formatDuration(current.durationSeconds) + ' · ' + formatDistance(current.distanceMeters) + ' · ' + t(routePreferences.mode),
      stops.length ? t('Duraklar: {list}', { list: stops.map(({ place }) => place.name).join(' → ') }) : ''].filter(Boolean).join(' · ');
    await shareLink(routeLink({ from: points.start, to: points.finish, name: destination.name, subtitle,
      walking: routePreferences.mode === 'Yaya' || routePreferences.mode === 'Trekking' }), { title: t('{name} rotası', { name: destination.name }) });
  }

  // Plan açıldığı andaki başlangıcı sabitle. Ekran açıkken GPS ve harita değişse de önizleme aynı kalır.
  const planner = useMemo(() => {
    if (!dayPlanOpen) return;
    const fix = getLastLocation();
    const here = isFresh(fix, routeLocationMaxAge) ? { latitude:fix.latitude, longitude:fix.longitude } : undefined;
    const fallback = region === 'Türkiye' || region === 'Tüm dünya'
      ? { name:t('Harita merkezi'), point:{ latitude:viewport.latitude, longitude:viewport.longitude } }
      : { name:region, point:regionPoint };
    return {
      initial: resolvePlanOrigin({selected:dayPlanPreset?.origin, focus:cityFocus ?? undefined, current:here, fallback}),
      current: here ? {name:t('Konumum'), point:here, current:true} : undefined,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayPlanOpen, dayPlanPreset]);

  function startDayPlan(plan: { stops: Array<{ place: Place; point: GeoPoint }> }, mode: 'Araç' | 'Yaya', start: PlanOrigin) {
    const last = plan.stops.at(-1);
    if (!last || navigatingRef.current) return;
    haptics.success();
    clearRoute();
    setPin(null);
    setCityFocus(null);
    setEndpointsOpen(false);
    registerPlaces(plan.stops.map(({ place }) => place));
    setDayStops(plan.stops.slice(0, -1).map(({ place }) => place));
    setUseStops(false);
    setServiceStops([]);
    setStopOrder(null);
    preferredAlternative.current = -1;
    setRoutePreferences({ mode });
    setOrigin(start.current ? currentEndpoint : { name: start.name, point: start.point });
    setDestination({ name: last.place.name, point: last.point, place: last.place });
    setSelected(null);
    setDayPlanOpen(false);
    setScope('Rota');
    setPanelOpen(true);
    setRecalcRequest((value) => value + 1);
  }

  function directionsTo(place: Place) {
    const point = getPlaceCoordinates(place);
    if (!point) return;
    haptics.light();
    routeInApp({ name: place.name, point, place });
  }

  async function sharePlace(place: Place) {
    const point = getPlaceCoordinates(place);
    if (!point) return;
    await shareLink(placeLink({ name: place.name, subtitle: [place.district, place.region].filter(Boolean).join(', ') || place.description,
      point, image: place.imageUrl }), { title: place.name });
  }

  function addToTripDay(tripId: string, dayIndex: number, place: Place) {
    registerPlaces([place]);
    haptics.success();
    updateTrip(tripId, (trip) => {
      const days = trip.days.length ? trip.days : [{ placeIds: [], note: '' }];
      const target = days[dayIndex];
      if (!target || target.placeIds.includes(place.id)) return trip;
      return { ...trip, days: days.map((day, index) => index === dayIndex ? { ...day, placeIds: [...day.placeIds, place.id] } : day) };
    });
    setTripPicker(null);
  }

  function createTripWithPlace() {
    if (!tripPicker) return;
    const place = tripPicker;
    if (Platform.OS === 'ios') newTripAfterDismiss.current = place;
    setTripPicker(null);
    if (Platform.OS !== 'ios') navigation.navigate('Geziler', { newTripPlace: place });
  }

  function afterTripPickerDismiss() {
    const place = newTripAfterDismiss.current;
    newTripAfterDismiss.current = null;
    if (place) navigation.navigate('Geziler', { newTripPlace: place });
  }

  /** Şeritte kaydırma bir yeri "odaklar": işaret büyür, harita oraya kayar, ayrıntı kartı açılmaz. */
  const focusFromCarousel = useCallback((place: Place, point: GeoPoint) => {
    carouselLock.current = true;
    haptics.selection();
    setFocusedId(place.id);
    if (mapReady.current) map.current?.animateCamera({ center: point }, { duration: 380 });
  }, []);

  function distanceLabel(point?: GeoPoint) {
    if (!point) return undefined;
    if (userPoint) return t('{d} uzakta', { d: formatDistance(distanceMeters(userPoint, point)) });
    return undefined;
  }

  const selectedPoint = selected ? getPlaceCoordinates(selected) : undefined;
  const fullPlacePoint = fullPlace ? getPlaceCoordinates(fullPlace) : undefined;
  const deferredFullPlace = useDeferredValue(fullPlace);
  const nearbyFullPlace = useMemo(() => deferredFullPlace && deferredFullPlace === fullPlace
    ? placesNear(deferredFullPlace, places) : undefined, [deferredFullPlace, fullPlace, places]);

  // Kart değiştirmek, çevredeki pinleri yeniden dağıtmaz. Yalnız odaklanan veya dışarıdan açılan pin eklenir.
  const visibleMarkers = useMemo(() => {
    const focusedMarker = focusedId ? markers.find(({ place }) => place.id === focusedId) : undefined;
    const selectedMarker = selected && !selected.sponsored && selectedPoint && inViewport(selectedPoint, viewport) && inCity(selected.id, selectedPoint)
      && matchesPlaceFilter(selected, filter, savedMapPlaces.has(selected.id), visitedMapPlaces.has(selected.id), true)
      ? { place: selected, point: selectedPoint } : undefined;
    const selectedMissing = selectedMarker && !pins.some(({ place }) => place.id === selectedMarker.place.id);
    const focusedMissing = focusedMarker && focusedMarker.place.id !== selectedMarker?.place.id
      && !pins.some(({ place }) => place.id === focusedMarker.place.id);
    if (!selectedMissing && !focusedMissing) return pins;
    return [...pins, ...(focusedMissing ? [focusedMarker] : []), ...(selectedMissing ? [selectedMarker] : [])];
  }, [pins, markers, selected, selectedPoint, focusedId, viewport, inCity, filter, savedMapPlaces, visitedMapPlaces]);

  // İşaret dokunuşları için sabit geri çağırmalar: işaretler gereksiz yere yeniden çizilmez.
  const latest = useRef({ markers, visibleMarkers, select, togglePlanned, routePlaceOptions });
  latest.current = { markers, visibleMarkers, select, togglePlanned, routePlaceOptions };
  const routePlacePress = useCallback((id: string) => {
    const item = latest.current.visibleMarkers.find(({ place }) => place.id === id);
    if (item) latest.current.routePlaceOptions(item.place);
  }, []);
  const selectById = useCallback((id: string) => {
    const item = latest.current.visibleMarkers.find(({ place }) => place.id === id);
    if (item) latest.current.select(item.place);
  }, []);
  const lodgingRef = useRef(lodging);
  lodgingRef.current = lodging;
  const selectLodging = useCallback((id: string) => {
    const place = lodgingRef.current.find((item) => item.id === id);
    if (place) latest.current.select(place);
  }, []);
  // Kart şeridi: kartlar arasında kaydırırken harita o yere kayıyor, bu da listeyi merkeze göre yeniden sıralıyordu.
  // Kaydırdığın kartın yerine başka kart geliyor, şerit zıplıyordu. Şeritten gezinirken sıra dondurulur; haritayı
  // elle kaydırınca (ya da filtre değişince) yeniden sıralanır.
  const carouselSnapshot = useRef<typeof markers>([]);
  const carouselItems = useMemo(() => {
    if (carouselLock.current && carouselSnapshot.current.length) return carouselSnapshot.current;
    // Otel kipinde alttaki kartlar da otellerdir (haritadaki işaretlerle aynı sıra).
    if (hotelMode) {
      const center = { latitude: viewport.latitude, longitude: viewport.longitude };
      return (carouselSnapshot.current = lodgingPins.map((item) => ({ ...item, distance: distanceMeters(center, item.point) })));
    }
    const visibleCards = markers.slice(0, 60);
    const lead = filter === 'Tümü' ? visibleCards.slice(0, 18).find(({ place }) => {
      const photo = getBundledNearbyPhoto(place);
      return Boolean(place.photoUri || (photo && !photo.archival));
    }) : undefined;
    carouselSnapshot.current = lead ? [lead, ...visibleCards.filter((item) => item !== lead)] : visibleCards;
    return carouselSnapshot.current;
  }, [filter, markers, hotelMode, lodgingPins, viewport]);
  useEffect(() => { carouselLock.current = false; }, [filter, scope, hotelMode]);
  // Sponsorlu işletmeler: görünen alandakiler (merkeze yakın olan önce). Kendi listelerinde (kaydedilen, gidilen, not) görünmez.
  // Haritadaki işletme bir yer kaydıdır, Plus'ta da görünür; Plus yalnız banner ve sesli reklamı kaldırır.
  const sponsored = useSponsoredPlaces(mapVisible && !navigating && (scope === 'Keşif' || Boolean(current)));
  // Vitrin paketindekiler rota önizlemesinde de görünür: yola 1,5 km'den yakınsa. Sürüş sırasında hiçbiri çizilmez.
  const roadside = useMemo(() => scope === 'Rota' && current && !navigating
    ? snapAlongRoute(current.coordinates, sponsored.filter(({ tier }) => tier >= 3), ({ point }) => point, 1500).slice(0, 6).map(({ item }) => item) : [], [scope, current, navigating, sponsored]);
  const visibleSponsored = useMemo(() => scope === 'Rota' ? roadside : zoomedOut || filter === 'Kaydedilen' || filter === 'Gittiğim' || filter === 'Notlarım' ? []
    : sponsored.filter(({ point }) => inViewport(point, viewport))
      .map((item) => ({ ...item, distance: distanceMeters(viewport, item.point) })).sort((a, b) => a.distance - b.distance).slice(0, 12),
  [sponsored, viewport, zoomedOut, filter, scope, roadside]);
  useEffect(() => { for (const { place } of visibleSponsored) countSponsor(place.id, 'view'); }, [visibleSponsored]);
  const carouselCards = useMemo(() => withSponsored(carouselItems as Array<{ place: Place; point: GeoPoint }>, visibleSponsored), [carouselItems, visibleSponsored]);
  const selectSponsored = useCallback((id: string) => {
    const item = latestSponsored.current.find(({ place }) => place.id === id);
    if (item && latestScope.current === 'Rota') latest.current.routePlaceOptions(item.place);
    else if (item) latest.current.select(item.place);
  }, []);
  const latestScope = useRef(scope);
  latestScope.current = scope;
  const latestSponsored = useRef(visibleSponsored);
  latestSponsored.current = visibleSponsored;



  // Görünen yaklaşık konumlu yerleri OpenStreetMap'teki gerçek kayıtlarıyla eşleştir (harita durunca, 1,5 sn sonra).
  // Konum düzeltme, alan taraması bittikten sonra başlar (tarama hep önceliklidir).
  const refineKey = scope === 'Keşif' && !zoomedOut && mapVisible && !selected && !fullPlace && loadStatus !== 'loading'
    ? pins.map(({ place }) => place.id).join('|') : '';
  useEffect(() => {
    if (!refineKey) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void refinePlaces(latest.current.markers.slice(0, 140).map(({ place }) => place), controller.signal).catch(() => undefined);
    }, 1_500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [refineKey]);
  // Hızla geçilen kartlar için konum taraması başlatma.
  useEffect(() => {
    if (!mapVisible || !selected || selected.sponsored) return;
    const controller = new AbortController();
    const timer = setTimeout(() => { void refinePlaces([selected], controller.signal).catch(() => undefined); }, 600);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [mapVisible, selected]);

  // Tarama göstergesinin adım sayacı ve "N yer bulundu" onayı ScanStatusHeader'da (dosya sonu): kendi durumu olduğu için
  // 1,3 sn'lik hap animasyonu koca harita ekranını yeniden çizdirmez (9 Aralık ölçümü: çizim başına 40–80 ms).
  const scanning = scanPlaces && !pauseNewScans && loadStatus === 'loading';
  // Kapalı sayfalar ağaçta durmaz (kapanma animasyonu bitince çıkar): her harita çiziminde boşuna çiziliyorlardı.
  const dayPlanMounted = useKeepMounted(dayPlanOpen);
  const lastPlanner = useRef(planner);
  if (planner) lastPlanner.current = planner;
  const shownPlanner = planner ?? lastPlanner.current;
  const placeSearchMounted = useKeepMounted(placeSearch);
  const tripPickerMounted = useKeepMounted(Boolean(tripPicker));
  const needsSearchIndex = Boolean(searchField) || placeSearchMounted;
  const searchablePlaces = useMemo(() => {
    if (!needsSearchIndex) return [];
    const index = new Map<string, Place>();
    for (const list of [catalogPlaces, fetched, userPlaces]) {
      for (const place of list) index.set(place.id, place);
    }
    return Array.from(index.values());
  }, [needsSearchIndex, catalogPlaces, fetched, userPlaces]);
  const fullPlaceMounted = useKeepMounted(onScreen && Boolean(fullPlace));
  const draftMounted = useKeepMounted(Boolean(draftPoint));

  function onMapReady() {
    mapReady.current = true;
    const point = pendingPerspective.current;
    pendingPerspective.current = null;
    if (point) showPerspective(point);
    else if (!focusFits.current) map.current?.animateToRegion(pendingCamera, 0);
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
    showUndo(t('{name} konumu düzeltildi', { name: place.name }), () => clearManualLocation(place.id, previous));
  }

  function onMapLongPress(point: GeoPoint) {
    if (fixing) { applyLocationFix(point); return; }
    if (navigating) return;
    // Şimdilik yalnız Türkiye: sınır dışına raptiye bırakılmaz.
    if (!isInTurkey(point)) { haptics.light(); setLayerNotice(t('Şimdilik yalnız Türkiye')); return; }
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

  /** Aramada seçilen yer. Adres ve işletme (lokanta, market) raptiye kartıyla açılır: eskiden harita oraya kayıyor, yer işaretsiz kalıyordu. */
  function showFound(found: SearchLocation) {
    const { kind, name, subtitle, point, span } = found;
    clearPin();
    // Adres sonucu uygulamanın bildiği bir yerse (Celsus Kütüphanesi) raptiye değil o yerin kartı açılır: fotoğraf, kaydet, 3D.
    const stop = kind === 'address' ? stopFromLocation(found) : undefined;
    const known = stop && offlinePlacesIn({ ...point, latitudeDelta: 0.01, longitudeDelta: 0.012 }, region, 120).find((place) => sameStop(place, stop));
    if (known) { select(known, { zoom: true }); return; }
    setSelected(null);
    center({ ...point, latitudeDelta: span, longitudeDelta: span });
    if (kind === 'coordinate') dropPin(point);
    else if (kind === 'address') setPin({ point, title: tx(name), subtitle: subtitle ? tParts(subtitle) : undefined, loading: false });
  }

  /** Raptiyeyi Ev / İş / Aracım olarak kaydet (öncekinin üzerine yazar; geri alınabilir). */
  function pinAsSpot(kind: SpotKind) {
    if (!pin || accountNeeded('spots')) return;
    const previous = spots[kind];
    saveSpot(kind, { point: pin.point, name: pin.title || (kind === 'car' ? t('Park yeri') : t(spotMeta[kind].label)), at: Date.now() });
    haptics.success();
    clearPin();
    showUndo(t('{label} kaydedildi', { label: t(spotMeta[kind].label) }), () => { if (previous) saveSpot(kind, previous); else clearSpot(kind); });
  }

  /** Haritadaki Ev / İş / P işaretine dokununca: o noktanın kartı. */
  function openSpot(kind: SpotKind) {
    const spot = spots[kind];
    if (!spot) return;
    haptics.selection();
    pinTask.current?.abort();
    setSelected(null);
    setPin({ point: spot.point, title: t(spotMeta[kind].label), loading: false, spot: kind,
      subtitle: kind === 'car' ? t('Park edildi · {when}', { when: spotAge(spot.at) }) : spot.name });
  }

  function forgetSpot(kind: SpotKind) {
    const previous = spots[kind];
    if (!previous) return;
    haptics.selection();
    clearSpot(kind);
    clearPin();
    showUndo(t('{label} kaydı silindi', { label: t(spotMeta[kind].label) }), () => saveSpot(kind, previous));
  }

  /** Park yerine rota: yakınsa (≤ 3 km) yaya; uzaktaysan yürümek anlamsız, seçili ulaşım moduyla. */
  const carNearby = Boolean(spots.car && userPoint && distanceMeters(userPoint, spots.car.point) <= 3_000);
  function walkToCar() {
    const spot = spots.car;
    if (!spot) return;
    haptics.light();
    clearPin();
    if (carNearby) setRoutePreferences({ mode: 'Yaya' });
    routeInApp({ name: t('Aracım'), point: spot.point });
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
    clearRoute();
    setOrigin(pinEndpoint(pin));
    clearPin();
    setScope('Rota');
    setPanelOpen(true);
    if (destination.point || destination.current) setRecalcRequest((value) => value + 1);
  }

  function pinAsDestination() {
    if (!pin) return;
    haptics.light();
    clearRoute();
    setDestination(pinEndpoint(pin));
    clearPin();
    setScope('Rota');
    setPanelOpen(true);
    setRecalcRequest((value) => value + 1);
  }

  function pinDiscovery() {
    if (!pin) return;
    haptics.selection();
    if (accountNeeded('share')) return;
    setDraftPoint(pin.point);
    clearPin();
  }

  async function sharePin() {
    if (!pin) return;
    const name = pinEndpoint(pin).name;
    await shareLink(placeLink({ name, subtitle: pin.subtitle, point: pin.point }), { title: name });
  }

  function onMapDrag() {
    carouselLock.current = false;
    if (navigating && following) setFollowing(false);
    if (navigating && overview) setOverview(false);
    revealNav();
  }

  // Android geri tuşu (3 Aralık 2026): eskiden açık kart, panel ya da rota ekranı varken doğrudan önceki sekmeye
  // gidiliyordu (navigasyondayken de). Sıra: katman paneli → raptiye → yer kartı → konum düzeltme → rota ekranı →
  // şehir odağı; navigasyonda tuş yutulur (yanlışlıkla navigasyondan çıkılmasın, "Rotayı Bitir" ile çıkılır).
  function openImmersivePlace(place: Place, point: GeoPoint | undefined) {
    if (!point || !veyora || navigating) return;
    haptics.medium();
    // Doğa yerleri geniş açıyla (dağ, vadi görünsün); yapılar 3B binaların göründüğü ama kırsalda boş kalmayan yakınlıkta.
    const zoom = place.category === 'Doğa' || place.category === 'Yürüyüş' ? 13.3 : place.category === 'Manzara' ? 14.2 : 15.6;
    setImmersive({ key: place.id + ':' + Date.now(), center: [point.longitude, point.latitude], zoom,
      light: immersive?.light ?? 'day', paused: false, title: place.name,
      subtitle: [tType(place.typeLabel ?? place.category), place.district || place.region].filter(Boolean).join(' · ') });
  }
  function closeImmersive() { setImmersive(null); }
  useEffect(() => {
    if (liquidChrome) return;
    Animated.timing(chromeFade, { toValue: immersive ? 0 : 1, duration: immersive ? 220 : 320, useNativeDriver: true }).start();
  }, [Boolean(immersive), chromeFade, liquidChrome]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sekmeden çıkınca, navigasyon başlayınca ya da harita değişince sürükleyici görünüm kapanır.
  useEffect(() => { if (immersive && (!onScreen || navigating || !veyora)) setImmersive(null); }, [immersive, onScreen, navigating, veyora]);

  const backRef = useRef<() => boolean>(() => false);
  backRef.current = () => {
    if (navigatingRef.current) { if (previewRef.current) stopNavigationRef.current(); return true; }
    if (immersive) { closeImmersive(); return true; }
    if (layersOpen) { setLayersOpen(false); return true; }
    if (pin) { clearPin(); return true; }
    if (selected) { setSelected(null); return true; }
    if (fixing) { setFixing(null); return true; }
    if (scope === 'Rota') { changeScope('Keşif'); return true; }
    if (cityFocus) { exitCityFocus(); return true; }
    return false;
  };
  useEffect(() => {
    if (!focused || Platform.OS !== 'android') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => backRef.current());
    return () => subscription.remove();
  }, [focused]);

  // Şehir odağı: Orvian haritasına il sınırı (navigasyonda kapalı: araç ilden çıkınca kamera sınırda takılmasın).
  const mapFocus = useMemo<MapFocus | null>(() => cityFocus && !navigating
    ? { key: 'il-' + cityFocus.plate, rings: cityFocus.shape.rings, bounds: cityFocus.shape.bounds } : null, [cityFocus, navigating]);
  // Apple/Google haritasında aynı örtü: Türkiye'yi kapsayan kutu, il parçaları delik.
  const focusHoles = useMemo(() => !webMap && mapFocus
    ? mapFocus.rings.map((ring) => ring.map(([longitude, latitude]) => ({ latitude, longitude }))) : null, [webMap, mapFocus]);
  const focusTrip = cityFocus?.tripId ? trips.find((item) => item.id === cityFocus.tripId) : undefined;
  // Otel listesi için: gezinin bu ildeki durakları ve tarihleri.
  const cityStops = useMemo(() => {
    if (!cityFocus || !focusTrip) return [];
    const byId = placesById;
    return [...new Set(focusTrip.days.flatMap((day) => day.placeIds))].flatMap((id) => {
      const place = byId.get(id);
      const point = place && getPlaceCoordinates(place);
      return place && point && insideProvince(point, cityFocus.plate) ? [{ name: place.name, point }] : [];
    });
  }, [cityFocus, focusTrip, placesById, coordsVersion, refinedTick]);
  // Gezinin varış yeri bu ildeyse (ör. Muğla'da Bodrum) otel listesi oraya bakar; il merkezine değil.
  // 15 Aralık 2026 ölçümü: Muğla merkezinde OSM'de 7 otel, Bodrum'da 228.
  const staysPlace = useMemo(() => {
    if (!cityFocus) return null;
    const point = focusTrip?.destinationPoint;
    if (point && insideProvince(point, cityFocus.plate)) {
      const name = focusTrip.destination.split(',')[0].trim() || cityFocus.name;
      return { name, center: point };
    }
    return { name: cityFocus.name, center: cityFocus.center };
  }, [cityFocus, focusTrip]);
  const staysArea = useMemo(() => {
    if (!cityFocus || !staysPlace) return null;
    if (!cityStops.length) return { ...staysPlace.center, latitudeDelta: 0.28, longitudeDelta: 0.36 };
    const lats = cityStops.map((stop) => stop.point.latitude), lons = cityStops.map((stop) => stop.point.longitude);
    const south = Math.min(...lats), north = Math.max(...lats), west = Math.min(...lons), east = Math.max(...lons);
    return { latitude: (south + north) / 2, longitude: (west + east) / 2,
      latitudeDelta: Math.min(0.5, Math.max(0.24, north - south + 0.08)), longitudeDelta: Math.min(0.6, Math.max(0.3, east - west + 0.1)) };
  }, [cityFocus, cityStops, staysPlace]);
  const cityStay = useMemo<StayRequest>(() => {
    const start = focusTrip ? parseISODate(focusTrip.startDate) : undefined;
    if (!focusTrip || !start) return defaultStayRequest();
    return { ...defaultStayRequest(), checkin: toISODate(start), checkout: toISODate(addDays(start, Math.max(1, focusTrip.days.length))) };
  }, [focusTrip]);

  // Geliştirme ölçümü: hangi durum değişikliği ekranı yeniden çizdiriyor (services/perfProbe.tsx).
  useRenderReasons('Harita', { viewport, fetched, places, markers, pins, selected, focusedId, loadStatus, userPoint, userFix,
    refinedTick, catalogPlaces, userPlaces, savedPlaceIds, visitedPlaceIds, trackMarkers, cameraHeading, cameraPitch, headerHeight, bottomHeight,
    lodging, pathScan, offlineJob, focused, layersOpen, trip, progress, dwellTick, coordsVersion, region, regionPoint, routeRequest, plannedPlaceIds,
    trips, routes, scope, filter, pin, showsUser, insets, screenWidth, screenHeight, mapType, overlays, dense, services, panelOpen, routePreferences });

  // The pin layer can contain dozens of native views. Keep its React nodes
  // intact when unrelated controls, scan feedback or GPS samples change.
  const onMarkerPress = scope === 'Rota' && (current || destination.point || destination.name) ? routePlacePress : selectById;
  const selectedId = selected?.id;
  const placePins = useMemo(() => {
    if (zoomedOut || navigating) return null;
    const items = hotelMode ? visibleMarkers.filter(({ place }) => place.id === selectedId || place.id === focusedId) : visibleMarkers;
    return items.map(({ place, point }) => <PinMarker key={place.id} place={place} point={point}
      active={place.id === selectedId || place.id === focusedId} saved={savedMapPlaces.has(place.id)}
      visited={visitedMapPlaces.has(place.id)} onPressId={onMarkerPress} />);
  }, [zoomedOut, navigating, hotelMode, visibleMarkers, selectedId, focusedId, savedMapPlaces, visitedMapPlaces, onMarkerPress]);
  const lastMapLayers = useRef<ReactNode>(null);
  const mapContent = !mapRendering ? lastMapLayers.current : <>
        {overlays.trails ? <UrlTile urlTemplate={tileLayers.hikingRoutes.url} maximumZ={17} zIndex={2} tileSize={256} shouldReplaceMapContent={false} /> : null}
        {overlays.cycling ? <UrlTile urlTemplate={tileLayers.cycleInfra.url} maximumZ={18} zIndex={2} tileSize={256} shouldReplaceMapContent={false} /> : null}
        {overlays.cycling ? <UrlTile urlTemplate={tileLayers.cyclingRoutes.url} maximumZ={17} zIndex={3} tileSize={256} shouldReplaceMapContent={false} /> : null}
        {visiblePaths.map((path) => <Polyline key={path.id} coordinates={path.coordinates} strokeColor={pathStyle[path.kind].color}
          strokeWidth={pathStyle[path.kind].width} lineDashPattern={pathStyle[path.kind].dash} zIndex={path.kind === 'hiking-route' ? 5 : 4} />)}
        {lodgingPins.map(({ place, point }) => <PinMarker key={place.id} place={place} point={point} active={place.id === selected?.id}
          saved={savedMapPlaces.has(place.id)} visited={false} onPressId={selectLodging} />)}
        {current ? <>
          {navigating ? null : routes.map((item, index) => index === activeIndex ? null : <Polyline key={'alt-' + item.id} coordinates={overviewLines.get(item.id)?.points ?? item.coordinates}
            strokeColor={routeDash ? '#8A969066' : '#8A9690AA'} strokeWidth={routeDash ? 4 : 5}
            tappable onPress={() => { haptics.selection(); setActiveIndex(index); preferredAlternative.current = index; fitRoute(item); }} zIndex={5} />)}
          {/* İnce, koyu kenarlık (rotanın kendi renginin koyusu): eskiden kalın beyaz kenarlık mavi çizginin iki yanında
              beyaz şerit gibi görünüyordu; kesikli yürüyüş rotasında kesik aralarından beyaz çıkıyordu. */}
          {/* Kesikli rotada (yaya/trekking) altta açık tonlu düz şerit: rota kesik aralarında da kesintisiz okunur ve
              aynı yoldan geçen gri alternatifleri örter (11 Aralık 2026). */}
          {/* Kenar koyu haritada beyaz, açık haritada rotanın koyu tonu. Aracın geride bıraktığı yol soluklaşır (`passed`),
              trafik aynı çizginin içinde renk değiştirir (`spans`). */}
          {routeDash ? <Polyline coordinates={routeLine} strokeColor={nightMap ? '#FFFFFFCB' : routeTone + '47'}
            passed={navigating ? (nightNavigation ? '#FFFFFF' : travelled) + '38' : undefined} strokeWidth={navigating ? 12 : 9} zIndex={6} />
            : <Polyline coordinates={routeLine} strokeColor={nightMap ? '#FFFFFF' : shade(routeTone)}
              passed={navigating ? nightNavigation ? '#FFFFFF5C' : travelled + '66' : undefined} strokeWidth={navigating ? 13 : 7} zIndex={6} />}
          <Polyline coordinates={routeLine} strokeColor={routeDash ? shade(routeTone, 0.85) : routeTone} passed={navigating && !routeDash ? travelled : undefined}
            spans={routeDash ? undefined : routeSpans} strokeWidth={navigating ? ROUTE_CORE : routeDash ? 6 : 5} lineDashPattern={routeDash} zIndex={7} />
          {/* Kesikli çizgi renk geçişi taşıyamaz: yürünen kısmı üstündeki düz şerit örter. */}
          {navigating && routeDash ? <Polyline coordinates={routeLine} strokeColor={travelled + '00'} passed={travelled} strokeWidth={ROUTE_CORE} zIndex={7.05} /> : null}
        </> : null}
        {scope === 'Rota' && (current || destination.point || destination.name) ? stops.map(({ place, point }, index) => routePinImages['stop-' + (index + 1)]
          ? <Marker key={'stop-' + place.id} coordinate={point} title={place.name} webGlyph={String(index + 1)} webColor={colors.coral}
            image={routePinImages['stop-' + (index + 1)]} {...PIN_TIP} tracksViewChanges={false} zIndex={8} />
          : <Marker key={'stop-' + place.id} coordinate={point} title={place.name} webGlyph={String(index + 1)} webColor={colors.coral} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={trackMarkers}>
            <View style={[styles.stopPin, { backgroundColor: colors.coral }]}><Text style={styles.stopPinText}>{index + 1}</Text></View>
          </Marker>) : null}
        {scope === 'Rota' && points ? <>
          {/* Navigasyonda başlangıç işareti gizli: yeniden rotadan sonra aracın hemen arkasında mor nokta kalıyordu. */}
          {navigating ? null : <Marker coordinate={points.start} title={origin.name} webGlyph="●" webColor={colors.greenDark} image={routePinImages['route-start']} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} zIndex={8} />}
          <Marker coordinate={points.finish} title={destination.name} webGlyph="⚑" webColor={colors.greenDark} image={routePinImages['route-finish']} {...PIN_TIP} tracksViewChanges={false} zIndex={9} />
        </> : null}
        {scope === 'Rota' && current ? [...serviceStops, ...(navigating
          ? (navServiceKind && progress ? upcoming(services, navServiceKind, progress.along, 8) : [])
          : mapServices).filter((item) => !serviceStops.some((stop) => stop.id === item.id))]
          .map((item) => <ServiceMarker key={item.id} service={item} added={serviceStops.some((stop) => stop.id === item.id)} onPress={() => focusService(item)} />) : null}
        {focusHoles ? <Polygon coordinates={FOCUS_BOX} holes={focusHoles} fillColor="rgba(217,213,224,0.86)" strokeColor="#522AA2" strokeWidth={2}
          tappable={false} zIndex={1} /> : null}
        {/* Kayıtlı noktalar: Ev, İş, Aracım (P). Navigasyonda gizli. */}
        {navigating ? null : spotKinds.map((kind) => {
          const spot = spots[kind];
          return spot ? <Marker key={'spot-' + kind} coordinate={spot.point} title={t(spotMeta[kind].label)} webGlyph={currentLanguage() === 'tr' ? spotMeta[kind].glyph : spotMeta[kind].symbol}
            webColor={spotMeta[kind].color} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={trackMarkers} zIndex={7}
            onPress={(event) => { event.stopPropagation?.(); openSpot(kind); }}>
            <View style={[styles.spotPin, { backgroundColor: spotMeta[kind].color }]}>
              <Ionicons name={spotMeta[kind].icon} size={15} color={colors.onDark} />
            </View>
          </Marker> : null;
        })}
        {reportsOnRoute.map(({ report }) => <Marker key={'report-' + report.id} coordinate={report.point} webGlyph={reportMeta[report.kind].glyph}
          webColor={reportMeta[report.kind].color} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} tappable={false} zIndex={9} title={t(reportMeta[report.kind].label)}>
          <View style={[styles.reportPin, { backgroundColor: reportMeta[report.kind].color }]}><Ionicons name={reportMeta[report.kind].icon} size={15} color={colors.onDark} /></View>
        </Marker>)}
        {signalMarkers.map((item) => <Marker key={item.key} coordinate={item.point} webGlyph={veyora ? 'signal' : '•'} anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false} tappable={false} zIndex={8} title={t('Trafik ışığı')}>
          <View style={styles.signalPin}><TrafficLight size={20} /></View>
        </Marker>)}
        {roadSignMarkers.map((item) => <Marker key={'road-' + item.key} coordinate={item.point} webGlyph={item.glyph} anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false} tappable={false} zIndex={8} title={item.glyph === 'camera' ? t('Hız kamerası') : t('Hemzemin geçit')} />)}
        {scope === 'Keşif' && zoomedOut && !hotelMode ? clusters.map((cluster) => <Marker key={'cluster-' + cluster.id} coordinate={cluster.point} webGlyph={String(cluster.count)} tracksViewChanges={trackMarkers}
          onPress={() => {
            haptics.selection();
            const coordinates = cluster.places.flatMap((place) => { const point = getPlaceCoordinates(place); return point ? [point] : []; });
            if (coordinates.length > 1) map.current?.fitToCoordinates(coordinates, { edgePadding: { top: headerHeight + 40, right: 60, bottom: bottomHeight + 40, left: 60 }, animated: true });
            else center({ ...cluster.point, latitudeDelta: 0.3, longitudeDelta: 0.3 });
          }}>
          <View style={[styles.cluster, cluster.count > 9 && styles.clusterLarge]}><Text style={styles.clusterCount}>{tx(cluster.count)}</Text></View>
        </Marker>) : null}
        {placePins}
        {visibleSponsored.map(({ place, point, glyph }) => <SponsorMarker key={place.id} place={place} point={point} glyph={glyph}
          active={place.id === selected?.id || place.id === focusedId} onPressId={selectSponsored} />)}
        {userPoint && (navigating || (scope === 'Rota' && current)) ? <VehicleMarker kind={vehicleKind} car={car}
          point={navigating && progress?.matched ? progress.snapped : userPoint}
          heading={navigating ? vehicleHeading : userFix?.heading !== undefined && userFix.heading >= 0 ? userFix.heading : vehicleHeading}
          mapHeading={cameraHeading} mapPitch={flatMap ? 0 : navigating && following ? (northUp ? 0 : navPitch) : cameraPitch}
          night={nightNavigation} smooth={!flatMap} rail={navigating && Boolean(progress?.matched)} /> : null}
        {webMap && showsUser && userPoint && !navigating && !(scope === 'Rota' && current) ? <Marker coordinate={userPoint} title={t('Konumun')} webGlyph={veyora ? 'me' : undefined}
          webColor={colors.blue} tappable={false} zIndex={20} /> : null}
        {draftPoint ? <Marker coordinate={draftPoint} anchor={{ x: 0.5, y: 1 }} tracksViewChanges={false} pinColor={colors.coral} /> : null}
        {pin ? <Marker key={'pin-' + pin.point.latitude + ',' + pin.point.longitude} coordinate={pin.point} pinColor={colors.coral}
          title={pin.title || t('İşaretli konum')} onPress={() => haptics.selection()} /> : null}
  </>;
  useLayoutEffect(() => {
    if (mapRendering) lastMapLayers.current = mapContent;
  }, [mapContent, mapRendering]);
  const WalkingArView = walkingArActive
    ? (require('../components/navigation/WalkingArView') as typeof import('../components/navigation/WalkingArView')).WalkingArView
    : undefined;

  // Sol üst bölge kartı: görünen alanın en yakın ili (uzaktayken Türkiye).
  const areaName = zoomedOut ? 'Türkiye' : nearestProvince({ latitude: viewport.latitude, longitude: viewport.longitude })?.name ?? (region || 'Harita');
  // Listede görünür alandaki yerler (otel kipinde oteller). Açıldığı anki liste dondurulur: harita arkada kayınca
  // (ör. yer seçilince) satırlar yer değiştirmez.
  const listItems: Array<{ place: Place; point: GeoPoint }> = hotelMode ? lodgingItems : visibleAll;
  const [listSnapshot, setListSnapshot] = useState<Array<{ place: Place; point: GeoPoint }>>([]);
  const [listHotels, setListHotels] = useState(false);
  const [listOrigin, setListOrigin] = useState<GeoPoint>({ latitude: 39, longitude: 35 });
  const [listMounted, setListMounted] = useState(false);
  const openList = useCallback(() => {
    setListSnapshot(listItems);
    setListHotels(hotelMode);
    setListOrigin(userPoint ?? { latitude: viewport.latitude, longitude: viewport.longitude });
    setListMounted(true);
    setListOpen(true);
  }, [listItems, hotelMode, userPoint, viewport]);
  openListRef.current = openList;
  return (
    <View style={styles.root}>
      {focused ? <StatusBar style={darkMap ? 'light' : 'dark'} /> : null}
      {webMap ? <OpenMapSurface key={veyora ? 'veyora' : 'leaflet'} ref={attachMap} initialRegion={pendingCamera} engine={veyora ? 'veyora' : 'leaflet'}
        renderingEnabled={mapRendering} navigating={navigating} arrow={veyora ? mapArrow : null} reveal={routeReveal}
        theme={nightMap ? 'night' : navigating ? 'drive' : 'day'} look={mapLookPaint(mapLook)} prefetch={veyora ? ahead ?? startAhead : undefined} focus={veyora ? mapFocus : null}
        padding={mapInset}
        onMapReady={onMapReady} onRegionChange={onRegionChange} onPress={() => { revealNav(); if (pin) clearPin(); else if (selected && !fixing) setSelected(null); }}
        onLongPress={onMapLongPress} onDrag={onMapDrag} markerPressCutoff={markerPressCutoff}
        immersive={veyora ? immersive : null}>{mapContent}</OpenMapSurface> : <MapView
        ref={attachMap}
        style={StyleSheet.absoluteFill}
        provider={provider}
        initialRegion={pendingCamera}
        mapType={nativeMapType}
        userInterfaceStyle={nightMap ? 'dark' : 'light'}
        pointsOfInterestFilter={appleMap ? poiFilter : undefined}
        mapPadding={mapInset}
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
        showsUserLocation={showsUser && (mapRendering || trackNavigation)}
        showsMyLocationButton={false}
        showsCompass={false}
        showsScale={false}
        showsBuildings={!navigating}
        pitchEnabled
        rotateEnabled
        toolbarEnabled={false}
        moveOnMarkerPress={false}
        accessibilityLabel={t('Keşif haritası')}
      >
        {mapContent}
      </MapView>}
      <Animated.View pointerEvents={immersive ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, liquidChrome ? (immersive ? {display:'none'} : null) : { opacity: chromeFade }]}
        importantForAccessibility={immersive ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={Boolean(immersive)}>

      {/* Navigasyonda hiç gösterilmez (10 Aralık 2026, ekran görüntüsü: açılan kart hız göstergesi ve levhanın üstüne
          biniyordu). Kaynak gösterimi keşif haritasında ⓘ ve Ayarlar › Hakkında'da (ODbL, OpenFreeMap). */}
      {!navigating && (webMap || overlays.trails || overlays.cycling) ? <View pointerEvents="box-none" style={[styles.mapAttribution, {
        left: (sideRoute ? routeEdges.left : insets.left) + 14, bottom: (sideRoute ? bottomOffset : bottomHeight) + 8,
      }]}>
        {creditOpen ? <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined); }}
          style={styles.mapAttributionCard}>
          <Text style={styles.mapAttributionText}>{veyora ? t('© OpenFreeMap © OpenMapTiles © OpenStreetMap katkıcıları') : t('© OpenStreetMap katkıcıları')}</Text>
        </Pressable> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={t('Harita kaynağı')} accessibilityState={{ expanded: creditOpen }}
          onPress={() => { haptics.selection(); setCreditOpen((value) => !value); }} style={styles.mapAttributionButton}>
          {/* Yalnız küçük bir ⓘ (10 Aralık 2026): "© OSM" yazısı navigasyonda hız göstergesinin üstüne biniyordu. Lisans
              (ODbL, OpenFreeMap) kaynak gösterimini şart koşar: dokununca tam metin açılır, Ayarlar › Hakkında'da da var. */}
          <View style={styles.mapAttributionPill}>
            <Ionicons name={creditOpen ? 'close' : 'information-circle-outline'} size={15} color={travel.muted} />
          </View>
        </Pressable>
      </View> : null}

      {navigating ? <NavigationHUD progress={progress} tone={routeTone} destination={destination.name} speedMs={userFix?.speed} arrivalNote={arrivalNote}
        following={following} rerouting={rerouting} waitingForGps={!progress} services={services} servicesLoading={servicesStatus === 'loading'}
        routeStart={current?.coordinates[0]}
        servicesError={servicesStatus === 'error'} onRetryServices={() => { servicesAttempt.current = 0; setServicesRetry((value) => value + 1); }}
        driving={routePreferences.mode === 'Araç'} routeRevision={routeRevision} fixAt={userFix?.at} estimated={navEstimated}
        onExit={stopNavigation}
        preview={previewing} onOpenWalkingAr={walkingArAvailable && !previewing ? () => { if (!accountNeeded('ar')) setWalkingArOpen(true); } : undefined}
        onRecenter={() => { haptics.selection(); recenterNav(); }}
        onOverview={overviewNav} overview={overview && !following}
        onFocusService={focusService} onPanelChange={setNavServiceKind}
        onAddService={previewing ? (item) => {
          // Önizlemede durak eklenince rota durakla yeniden çizilir.
          stopNavigation({ skipFit: true });
          setServiceStops((list) => list.some((stop) => stop.id === item.id) ? list : [...list, item]);
          setRecalcRequest((value) => value + 1);
        } : addServiceStop}
        stops={navStopItems} onRemoveStop={previewing ? undefined : removeNavStop}
        report={nextReport} traffic={trafficAhead} onReport={drivingMode && !previewing && !guest ? reportHere : undefined} onVoteReport={previewing ? undefined : (id, still) => { void voteReport(id, still); }}
        walking={routePreferences.mode === 'Yaya' || routePreferences.mode === 'Trekking'}
        model={navModel} northUp={northUp} onToggleNorthUp={toggleNorthUp} onShareEta={previewing ? () => { void shareRoute(); } : shareEta} trip={trip}
        camera={navCamera} fasterRoute={fasterRoute} onAcceptFaster={() => sessionRef.current?.acceptFasterRoute()}
        onDismissFaster={() => sessionRef.current?.dismissFasterRoute()} onZoom={zoomNav} revealRequest={navReveal}
        visited={arrivalPlace ? visitedPlaceIds.includes(arrivalPlace.id) : false}
        onMarkVisited={arrivalPlace && !previewing ? () => { if (!visitedPlaceIds.includes(arrivalPlace.id)) void toggleVisit(arrivalPlace, { arrived: true }); } : undefined}
        night={nightNavigation} onToggleTheme={switchNavTheme} towns={routeTowns} cameras={routeCameras} signals={countedSignals} hazards={routeHazards}
        alternative={alternative && advice ? {why:advice.why,place:alternative,accept:()=>{
          Alert.alert(alternative.name,t('Mevcut navigasyon kapanacak ve yeni rota önizlemesi açılacak.'),[
            {text:t('Vazgeç'),style:'cancel'},{text:t('Rotayı göster'),onPress:()=>{
              stopNavigation({ skipFit:true }); routeInApp({name:alternative.name,point:getPlaceCoordinates(alternative),place:alternative});
            }}
          ]);
        }}:undefined}
        onWalkLastLeg={!previewing && routePreferences.mode === 'Araç' && (destination.afterParking || resolvedEndpoints.current?.arrival || pavedEnd.current) ? () => {
          const target = destination.afterParking ?? { ...destination, point: resolvedEndpoints.current?.finish ?? destination.point };
          if (!target.point) return;
          pendingWalk.current = target;
          stopNavigation();
          setRoutePreferences({ mode: 'Yaya' });
          routeInApp(target);
        } : undefined}
        onExplore={destination.point ? () => {
          const target = destination.point;
          stopNavigation();
          setScope('Keşif');
          setPanelOpen(true);
          // stopNavigation rotayı sığdırır (420 ms); ardından varış çevresine yaklaş.
          if (target) setTimeout(() => map.current?.animateCamera({ center: target, pitch: 0, heading: 0, zoom: 15, altitude: 1800 }, { duration: 600 }), 650);
        } : undefined} /> : <>
      <View pointerEvents="box-none" style={[styles.top, {
        paddingTop: insets.top + (Platform.OS === 'android' ? 15 : 7), paddingLeft: insets.left + 14, paddingRight: insets.right + 14,
      }]} onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
        {/* Yalnız durum çubuğu okunsun diye: harita üst kenara kadar görünür. */}
        <LinearGradient pointerEvents="none" style={[styles.topFade, { height: insets.top + 34 }]} locations={[0, 0.55, 1]}
          colors={darkMap ? ['#251C37E6', '#2F244373', '#2F244300'] : ['#F4EFFFE6', '#F5F0FF8C', '#F5F0FF00']} />
        {scope === 'Keşif' ? <ScanStatusHeader scanning={scanning} loadStatus={loadStatus} zoomedOut={zoomedOut && !cityFocus} markerCount={markers.length}
          visibleCount={cityFocus && zoomedOut ? filteredPlaces.length : visibleAll.length} notice={layerNotice} hotelStatus={hotelStatus} regionLabel={cityFocus && zoomedOut ? cityFocus.name : areaName}
          plannedStopCount={plannedPlaceIds.length}
          lenses={mapFilters} selectedLens={filter} onLens={chooseFilter} hotelsOn={overlays.lodging} onHotels={toggleHotels}
          onRetry={() => { haptics.selection(); setRefresh((value) => value + 1); }} onSearch={openPlaceSearch}
          onRoute={routeScope} /> : <View pointerEvents="box-none" style={[styles.routeTop, sideRoute && styles.routeSide]}>
          <View pointerEvents="box-none" style={styles.routeToolbar}>
            <TravelIconButton icon="chevron-back" label={t('Keşfe dön')} floating color={travel.pine} onPress={() => changeScope('Keşif')} />
            {current ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: endpointsOpen }}
              accessibilityLabel={t('{from} – {to}. Düzenlemek için dokun', { from: origin.current ? t('Konumun') : tx(origin.name) || t('Başlangıç'), to: tx(destination.name) || t('Varış') })}
              onPress={() => { haptics.selection(); setEndpointsOpen((value) => !value); setPanelOpen(true); }} style={({ pressed }) => [styles.endpointsPill, pressed && styles.pressed]}>
              <TravelMaterial radius={23} floating />
              <View style={styles.pillLines}>
                <Text style={styles.pillFrom} numberOfLines={1}>{origin.current ? t('Konumun') : tx(origin.name)}{stops.length + serviceStops.length ? ' · ' + tn('{n} durak', stops.length + serviceStops.length) : ''}</Text>
                <Text style={styles.pillTo} numberOfLines={1}>{tx(destination.name)}</Text>
              </View>
              <Ionicons name={endpointsOpen ? 'close' : 'create-outline'} size={18} color={travel.pine} />
            </Pressable> : <View pointerEvents="none" style={styles.flex} />}
            <TravelIconButton icon={userPoint ? 'locate' : 'locate-outline'} label={t('Konumuma git')} floating color={travel.pine} onPress={() => { void locateMe(); }} />
            <TravelIconButton icon={layersOpen ? 'close' : 'layers-outline'} label={layersOpen ? t('Harita katmanlarını kapat') : t('Harita katmanları')}
              floating color={travel.pine} selected={layersOpen} onPress={() => { haptics.selection(); setLayersOpen((value) => !value); }} />
          </View>
        </View>}
        {/* Şehir odağı çubuğu: hangi il, kaç yer, oteller, odaktan çık. */}
        {scope === 'Keşif' && cityFocus ? <View style={styles.cityBar}>
          <TravelMaterial radius={26} floating />
          <View style={styles.cityBadge}><JellyGlyph name="business" size={19} color={travel.pine} /></View>
          <View style={styles.flex}>
            <Text accessibilityRole="header" style={styles.cityTitle} numberOfLines={1}>{tx(cityFocus.name)}</Text>
            <Text style={styles.citySubtitle} numberOfLines={1}>{[focusTrip && focusTrip.title.toLocaleLowerCase('tr-TR') !== cityFocus.name.toLocaleLowerCase('tr-TR')
              ? focusTrip.title : focusTrip ? tripDatesLabel(focusTrip, false) : undefined, tn('{n} yer', filteredPlaces.length)].filter(Boolean).join(' · ')}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('{name} konaklama yerleri ve karşılaştırma', { name: cityFocus.name })} onPress={() => openCityStays()}
            style={[styles.cityStays, liquid.selected]}>
            <JellyGlyph name="bed-outline" size={16} color={travel.pine} />
            <Text style={styles.cityStaysText}>{t('Oteller')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('{name} tarihî ve yöresel lezzetler', { name: cityFocus.name })} onPress={openHistoricFood}
            style={[styles.cityStays, liquid.quiet, styles.cityFood]}>
            <Ionicons name="restaurant-outline" size={16} color="#863C29" />
          </Pressable>
          <TravelIconButton icon="close" label={t('Şehir odağını kapat')} color={travel.pine} onPress={exitCityFocus} />
        </View> : null}
      </View>

      {scope === 'Keşif' && !layersOpen ? <MapSideStack top={sideTop} right={insets.right + 14} actions={sideActions} /> : null}

      {layersOpen ? <View accessibilityViewIsModal style={[styles.layersSheet, { bottom: settingsBottom, left: settingsInset, right: settingsInset }]}>
        <TravelMaterial radius={30} floating />
        <LinearGradient pointerEvents="none" colors={['#FFFFFF8C', '#F1E8FB99']} style={styles.settingsTint} />
        <View style={styles.layersHead}>
          <View style={styles.settingsHeaderIcon}><JellyGlyph name="options-outline" size={21} color={travel.pine} /></View>
          <Text accessibilityRole="header" style={styles.layersTitle}>{t('Harita ayarları')}</Text>
          <TravelIconButton icon="close" label={t('Harita ayarlarını kapat')} color={travel.pine} onPress={() => { haptics.selection(); setLayersOpen(false); }} />
        </View>
        <View accessibilityRole="tablist" style={styles.settingsTabs}>
          {mapSettingsTabs.map(({ id, label, icon }) => {
            const selected = mapSettingsTab === id;
            return <Pressable key={id} accessibilityRole="tab" accessibilityLabel={tx(label)} accessibilityState={{ selected }}
              onPress={() => { if (!selected) { haptics.selection(); setMapSettingsTab(id); } }}
              style={({ pressed }) => [styles.settingsTab, selected && liquid.selected, selected && styles.flat, pressed && styles.pressed]}>
              <JellyGlyph name={icon} size={17} color={selected ? travel.pine : travel.muted} play={selected} />
              <Text style={[styles.settingsTabText, selected && styles.settingsTabTextActive]}>{tx(label)}</Text>
            </Pressable>;
          })}
        </View>
        <ScrollView key={mapSettingsTab} style={[styles.settingsScroll, { maxHeight: settingsBodyMaxHeight }]}
          contentContainerStyle={styles.layersBody} showsVerticalScrollIndicator={false} nestedScrollEnabled>
          {mapSettingsTab === 'appearance' ? <>
            <View style={styles.viewRow}>
              <MapAreaButton icon="home-outline" title={current && scope === 'Rota' ? t('Rotaya sığdır') : t('Bölgem')}
                onPress={() => { haptics.selection(); setLayersOpen(false); if (current && scope === 'Rota') fitRoute(current); else center(regionCamera(region, regionPoint)); }} />
              <MapAreaButton icon="earth-outline" title={t('Dünya')} onPress={() => { haptics.selection(); setLayersOpen(false); setSelected(null); center(worldRegion); }} />
              <MapAreaButton icon="flag-outline" title={t('Türkiye')} onPress={() => { haptics.selection(); setLayersOpen(false); setSelected(null); center(turkeyRegion); }} />
            </View>
            <Text style={styles.layersCredit}>{t('{name} haritası', { name: mapLabel })}</Text>
          </> : null}

          {mapSettingsTab === 'layers' ? <>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Tarihî ve yöresel lezzetler, bu bölgede')} onPress={openHistoricFood}
              style={({ pressed }) => [styles.foodEntry, pressed && styles.pressed]}>
              <View style={styles.foodEntryIcon}><Ionicons name="restaurant" size={18} color="#FFFFFF" /></View>
              <View style={styles.flex}>
                <Text style={styles.foodEntryTitle}>{t('Tarihî ve yöresel lezzetler')}</Text>
                <Text style={styles.foodEntryText}>{t('Asırlık esnaf ve bu yörenin yemekleri')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#B4462B" />
            </Pressable>
            <RowGroup style={styles.settingsGroup}>
              <LayerToggle icon="apps" color={colors.greenDark} label={t('Yoğun gösterim')} detail={dense ? t('Haritada {n} işarete kadar', { n: pinLimit }) : t('{mode}: en önemli {n} işaret · Ayarlar › Harita', { mode: t(density === 'sade' ? 'Sade' : 'Normal'), n: pinLimit })}
                value={dense} onPress={() => { haptics.selection(); setDensity(dense ? 'normal' : 'yogun'); }} />
              <LayerToggle icon="trail-sign" color={pathStyle['hiking-route'].color} label={t('Patikalar')} detail={t('İşaretli yürüyüş rotaları ve yakın patikalar')} value={overlays.trails} onPress={() => toggleOverlay('trails')} />
              <LayerToggle icon="bicycle" color={pathStyle.cycleway.color} label={t('Bisiklet')} detail={t('Bisiklet yolları, şeritleri ve rotaları')} value={overlays.cycling} onPress={() => toggleOverlay('cycling')} />
              <LayerToggle icon="bed" color="#6A55B0" label={t('Oteller')} detail={t('Otel, pansiyon, hostel, kamp')} value={overlays.lodging} onPress={() => toggleOverlay('lodging')} />
              {!webMap ? <LayerToggle icon="car" color={colors.coral} label={t('Trafik')} detail={t('Canlı trafik yoğunluğu')} value={overlays.traffic} onPress={() => toggleOverlay('traffic')} /> : null}
            </RowGroup>
            {overlays.trails || overlays.cycling ? <View style={styles.legend}>
              {([...(overlays.trails ? ['hiking-route', 'trail', 'track'] : []), ...(overlays.cycling ? ['cycleway'] : [])] as Array<keyof typeof pathStyle>).map((kind) => <View key={kind} style={styles.legendItem}>
                <View style={[styles.legendLine, { backgroundColor: pathStyle[kind].color }, pathStyle[kind].dash ? styles.legendDashed : null]} />
                <Text style={styles.legendText}>{tType(pathStyle[kind].label)}</Text>
              </View>)}
              {pathStatus === 'error' ? <View>
                {bundledPaths.length ? <Text style={styles.legendNote}>{t('Kayıtlı yürüyüş rotaları gösteriliyor.')}</Text> : null}
                <Pressable accessibilityRole="button" style={styles.layersAction} onPress={() => setTrailRetry((value) => value + 1)}>
                  <Text style={styles.layersLink}>{t('Canlı patikaları yeniden yükle')}</Text>
                </Pressable>
              </View> : <Text accessibilityLiveRegion="polite" style={styles.legendNote}>
                {pathStatus === 'loading' ? bundledPaths.length ? t('Kayıtlı rotalar gösteriliyor. Çevredeki patikalar yükleniyor…') : t('Yürüyüş yolları yükleniyor…')
                  : !pathsOn ? t('Yerel yollar için yakınlaş.')
                    : detailedPaths ? tn('{n} yol parçası', visiblePaths.length) : t('Tekil patikaları görmek için yakınlaş.')}
              </Text>}
            </View> : null}
            {overlays.lodging && viewport.latitudeDelta > 0.6 ? <Text style={styles.legendNote}>{t('Otelleri görmek için yakınlaş.')}</Text> : null}
            {overlays.trails || overlays.cycling ? <Text style={styles.layersCredit}>
              {[t('OpenStreetMap katkıcıları (ODbL)'), overlays.trails ? t(tileLayers.hikingRoutes.credit) : '', overlays.cycling ? t(tileLayers.cycleInfra.credit) : ''].filter(Boolean).join(' · ')}
            </Text> : null}
            {overlays.trails ? <Pressable accessibilityRole="link" style={styles.layersAction} onPress={() => { void Linking.openURL(peakVisorTurkeyGuide).catch(() => undefined); }}>
              <Text style={styles.layersLink}>{t('PeakVisor Türkiye yürüyüş rehberi')}</Text>
            </Pressable> : null}
          </> : null}

          {mapSettingsTab === 'offline' ? <>
            <View style={styles.offlineCard}>
              <View style={styles.offlineHeader}>
                <View style={styles.offlineIcon}><JellyGlyph name="cloud-download-outline" size={23} color={travel.pine} /></View>
                <View style={styles.flex}>
                  <Text accessibilityRole="header" style={styles.offlineTitle}>{tx(areaName)}</Text>
                  <Text accessibilityLiveRegion="polite" style={styles.offlineCopy}>
                    {offlineJob?.text ?? t('Ekrandaki yerleri ve fotoğrafları çevrimdışı kullanmak için kaydet. Harita zemini bağlantı gerektirir.')}
                  </Text>
                </View>
              </View>
              <TravelButton icon={offlineJob?.busy ? 'pause-outline' : 'download-outline'}
                title={offlineJob?.busy ? t('İndirmeyi durdur') : t('Bu bölgeyi indir')} secondary={Boolean(offlineJob?.busy)} onPress={downloadVisibleArea} />
            </View>
            {offlineAreas.length ? <>
              <Text accessibilityRole="header" style={styles.layersSub}>{t('İndirilen bölgeler')}</Text>
              <View style={styles.settingsGroup}>{offlineAreas.map((item, index) => <View key={item.id}
                style={[styles.offlineArea, index > 0 && styles.settingsDivider]}>
                <Pressable accessibilityRole="button" accessibilityHint={t('Bu bölgeyi haritada açar')}
                  onPress={() => { haptics.selection(); setLayersOpen(false); center(item.area); }}
                  style={({ pressed }) => [styles.offlineAreaHit, pressed && styles.pressed]}>
                  <View style={styles.settingsRowIcon}><Ionicons name="checkmark-circle-outline" size={19} color={travel.pine} /></View>
                  <View style={styles.flex}>
                    <Text style={styles.settingsRowTitle}>{tx(item.name)}</Text>
                    <Text style={styles.settingsRowText}>{t('{places} yer · {photos} fotoğraf · {date}', { places: item.places, photos: item.photos, date: shortDate(new Date(item.at)) })}</Text>
                  </View>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={t('{name} kaydını listeden kaldır', { name: item.name })}
                  onPress={() => { haptics.selection(); void forgetOfflineArea(item.id).then(listOfflineAreas).then(setOfflineAreas); }}
                  style={({ pressed }) => [styles.rowRemove, pressed && styles.pressed]}>
                  <Ionicons name="close" size={18} color={travel.muted} />
                </Pressable>
              </View>)}</View>
              <PlusNudge id="offline" feature="offline" text={t('Plus’ta istediğin kadar bölge indir')} />
            </> : null}
          </> : null}
        </ScrollView>
      </View> : null}

      {/* ALT — yer şeridi, yer kartı, raptiye kartı ya da rota paneli. Harita sayfası açıkken aşağı itilir (yerleşim değişmez,
          harita boşluğu oynamaz). */}
      <View pointerEvents="box-none" accessibilityElementsHidden={layersOpen} importantForAccessibility={layersOpen ? 'no-hide-descendants' : 'auto'}
        style={[styles.bottom, { bottom: bottomOffset }, layersOpen && styles.offscreen]}
        onLayout={(event) => {
          const size = Math.round(event.nativeEvent.layout.height + bottomOffset);
          if (bottomResize.current) clearTimeout(bottomResize.current);
          bottomResize.current = setTimeout(() => setBottomHeight(previous => Math.abs(previous-size)>1 ? size : previous), 72);
        }}>
        {fixing ? <View style={[styles.sheetCard, styles.placeCardSurface, styles.fixBanner]}>
          <PlaceCardBackdrop />
          <View style={styles.pinBadge}><JellyGlyph name="locate-outline" size={22} color={travel.pine} /></View>
          <View style={styles.flex}>
            <Text accessibilityRole="header" style={styles.pinTitle} numberOfLines={2}>{tx(fixing.name)}</Text>
            <Text style={styles.pinSubtitle}>{openTiles ? t('Doğru konuma basılı tut') : t('Haritada doğru konuma dokun')}</Text>
          </View>
          <TravelButton title={t('Vazgeç')} secondary onPress={() => { haptics.selection(); setFixing(null); }} />
        </View> : null}

        {pin && !fixing && !navigating ? <View style={[styles.sheetCard, styles.placeCardSurface, styles.pinCard]}>
          <PlaceCardBackdrop />
          <View style={styles.pinHead}>
            <View style={styles.pinBadge}><JellyGlyph name={pin.spot ? spotMeta[pin.spot].icon : 'location'} size={22} color={travel.pine} autoPlay /></View>
            <View style={styles.flex}>
              <Text accessibilityRole="header" style={styles.pinTitle} numberOfLines={2}>{pin.loading ? t('Adres bulunuyor…') : pin.title || t('İşaretli konum')}</Text>
              <Text style={styles.pinSubtitle} numberOfLines={2}>{[pin.subtitle || pin.point.latitude.toFixed(5) + ', ' + pin.point.longitude.toFixed(5),
                distanceLabel(pin.point)].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={styles.placeTools}>
              <TravelIconButton icon="share-outline" label={t('Konumu paylaş')} onPress={() => { haptics.selection(); void sharePin(); }} />
              <TravelIconButton icon="close" label={t('Konum kartını kapat')} onPress={() => { haptics.selection(); clearPin(); }} />
            </View>
          </View>
          <View style={styles.pinActions}>
            {scope === 'Rota' ? <>
              <TravelButton icon="flag-outline" title={t('Varış yap')} style={styles.pinAction}
                onPress={() => { haptics.light(); pinAsDestination(); }} />
              <TravelButton icon="radio-button-on" title={t('Başlangıç yap')} secondary style={styles.pinAction}
                onPress={() => { haptics.selection(); pinAsOrigin(); }} />
            </> : <>
              {pin.spot === 'car' ? <TravelButton icon={carNearby ? 'walk-outline' : 'navigate-outline'} title={carNearby ? t('Aracıma yürü') : t('Aracıma git')}
                style={styles.pinAction} onPress={walkToCar} />
                : <TravelButton icon="navigate-outline" title={t('Yol tarifi')} style={styles.pinAction}
                  onPress={() => { haptics.light(); pinDirections(); }} />}
              <TravelButton icon="radio-button-on" title={t('Buradan başla')} secondary style={styles.pinAction}
                onPress={() => { haptics.selection(); pinAsOrigin(); }} />
              <TravelIconButton icon="add" label={t('Keşif olarak ekle')} size={50} onPress={() => { haptics.selection(); pinDiscovery(); }} />
            </>}
          </View>
          {/* Ev / İş / Park yerim olarak kaydet; kayıtlı noktanın kartında "kaydı sil". */}
          {pin.spot ? <Pressable accessibilityRole="button" onPress={() => forgetSpot(pin.spot!)} style={({ pressed }) => [styles.spotForget, pressed && styles.pressed]}>
            <Ionicons name="trash-outline" size={16} color={travel.muted} />
            <Text style={styles.spotForgetText}>{t('{label} kaydını sil', { label: t(spotMeta[pin.spot].label) })}</Text>
          </Pressable> : pin.loading ? null : <View style={styles.spotRow}>
            {spotKinds.map((kind) => <Pressable key={kind} accessibilityRole="button"
              accessibilityLabel={t(spots[kind] ? '{label} olarak kaydet (öncekinin yerine)' : '{label} olarak kaydet', { label: t(spotMeta[kind].label) })}
              onPress={() => pinAsSpot(kind)} style={({ pressed }) => [styles.spotChip, pressed && styles.pressed]}>
              <JellyGlyph name={(spotMeta[kind].icon + '-outline') as IconName} size={17} color={travel.pine} />
              <Text style={styles.spotChipText} numberOfLines={1}>{tx(spotMeta[kind].saveLabel)}</Text>
            </Pressable>)}
          </View>}
        </View> : null}

        {scope === 'Keşif' && selected && !fixing && !pin ? <PlaceDetail place={selected} point={selectedPoint} distance={distanceLabel(selectedPoint)}
          maxHeight={Math.round(screenHeight * 0.58)}
          onFixLocation={() => { haptics.selection(); setFixing(selected); }}
          saved={savedPlaceIds.includes(selected.id)} visited={visitedPlaceIds.includes(selected.id)} planned={plannedPlaceIds.includes(selected.id)}
          onOpenDetails={selected.sponsored ? undefined : () => { haptics.selection(); setFullPlace(selected); }}
          onImmersive={veyora && selectedPoint && !selected.sponsored && ['Doğa', 'Manzara', 'Yürüyüş'].includes(selected.category) ? () => openImmersivePlace(selected, selectedPoint) : undefined}
          onClose={closePlacePreview} onSave={() => { haptics.light(); registerPlaces([selected]); toggleSaved(selected.id); }} onVisited={() => { void toggleVisit(selected, { onDirections: () => { void directionsTo(selected); } }); }}
          onPlan={() => { haptics.light(); registerPlaces([selected]); togglePlanned(selected.id); }} onDirections={() => { void directionsTo(selected); }}
          onShare={() => { void sharePlace(selected); }} onTrip={() => { if (!accountNeeded('trips')) setTripPicker(selected); }}
          places={places} onNearby={(place) => select(place, { pan: true })} /> : null}

        {scope === 'Keşif' && !selected && !pin && !zoomedOut && carouselCards.length ? <PlaceCarousel
          key={filter} items={carouselCards} width={screenWidth} focusedId={focusedId} saved={savedMapPlaces}
          visited={visitedMapPlaces} location={userPoint} onSelect={selectFromCard} onFocus={focusFromCarousel} /> : null}

        {scope === 'Rota' && !pin ? <Animated.View style={[styles.sheetCard, styles.routePanel, {
          width: sideRoute ? SIDE_ROUTE_WIDTH : Math.min(screenWidth - insets.left - insets.right - 28, 660),
        }, sideRoute && [styles.routeSide, { marginStart: 14 + (isRTL ? insets.right : insets.left) }]]}>
          <LinearGradient pointerEvents="none" colors={['#FEFCFF', '#F2EBFC']} start={{ x: 0.15, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={styles.routePanelHeader} {...panelPan.panHandlers}>
            <View pointerEvents="none" style={styles.routeGrabber} />
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: panelOpen }}
              accessibilityHint={panelOpen ? (panelTall ? t('Paneli küçültür') : t('Paneli kapatır')) : t('Paneli açar')}
              onPress={() => { haptics.selection(); settlePanel(!panelOpen ? 1 : panelTall ? 1 : 0); }}
              style={({ pressed }) => [styles.panelHead, pressed && styles.pressed]}>
              <View style={styles.flex}>
                {current && !endpointsOpen ? <>
                  <View style={styles.durationRow}>
                    <Text style={styles.duration}>{currentLanguage() === 'tr' ? formatDuration(current.durationSeconds) : formatDuration(current.durationSeconds).replace(' sa', ' h').replace(' dk', ' min')}</Text>
                    <Text style={styles.durationSide}>{formatDistance(current.distanceMeters)}</Text>
                  </View>
                  <Text style={styles.routePanelSub} numberOfLines={1}>{navText('eta')} {arrivalTime(current.durationSeconds)} · {tx(routePreferences.mode === 'Trekking' ? 'Patika' : routePreferences.mode)}{stops.length + serviceStops.length ? ' · ' + tn('{n} durak', stops.length + serviceStops.length) : ''}</Text>
                </> : <>
                  <Text accessibilityRole="header" style={styles.panelTitle}>{current ? t('Rotayı düzenle') : t('Rota planla')}</Text>
                  <Text accessibilityLiveRegion="polite" style={styles.routePanelSub} numberOfLines={1}>{routeBusy ? tx(routeBusyLabel) : !destination.name ? t('Varışını seç, gerisi kendiliğinden')
                    : stops.length + serviceStops.length > 1 ? stopOrder ? t('Duraklar senin sıranla') : t('Duraklar en kısa sırada') : t('Durak ekle ya da ulaşım türünü değiştir')}</Text>
                </>}
              </View>
              {current && endpointsOpen ? null : <Ionicons name={panelOpen ? 'chevron-down' : 'chevron-up'} size={19} color={travel.muted} />}
            </Pressable>
            {current && endpointsOpen ? <TextAction label={t('Bitti')} onPress={() => setEndpointsOpen(false)} /> : null}
            {current && !endpointsOpen ? <TravelIconButton icon={isSaved ? 'bookmark' : 'bookmark-outline'} label={isSaved ? t('Rotayı kayıtlardan çıkar') : t('Rotayı kaydet')}
              color={travel.pine} selected={isSaved} onPress={() => { haptics.selection(); saveRoute(); }} /> : null}
          </View>
          <>
            <Animated.View style={{ height: panelBody, overflow: 'hidden' }} {...panelContentPan.panHandlers}>
            <ScrollView ref={panelScroll} style={styles.flex} scrollEventThrottle={16} bounces={false} overScrollMode="never" scrollEnabled={panelTall}
              onScroll={(event) => { panelGeometry.current.scrollY = event.nativeEvent.contentOffset.y; }}
              onContentSizeChange={(_, height) => {
                const g = panelGeometry.current;
                if (Math.abs(g.content - height) < 1) return;
                g.content = height;
                springPanel(g.level);
              }}
              contentContainerStyle={styles.panelBody} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
              {!current || endpointsOpen ? <>
                <RouteComposer origin={{ name: origin.name, current: origin.current }} hasDestination={Boolean(destination.name)}
                  points={[...tripStops().map(({ id, name, service }) => ({ id, name, icon: service ? serviceMeta[service.kind].icon : undefined })),
                    ...(destination.name ? [{ id: 'varis', name: destination.current ? t('Konumun') : destination.name }] : [])]}
                  onOrigin={() => setSearchField('origin')} onResetOrigin={() => clearEndpoint('origin')}
                  onPoint={(index) => {
                    const stop = tripStops()[index];
                    haptics.selection();
                    if (stop) { setEditStop(stop.id); setSearchField('stop'); } else setSearchField('destination');
                  }}
                  onRemove={removeTripPoint} onReorder={reorderTrip}
                  onAddStop={() => { haptics.selection(); setEditStop(null); setSearchField('stop'); }}
                  onSwap={() => { haptics.selection(); setOrigin(destination); setDestination(origin); setRecalcRequest((value) => value + 1); }}
                  onDragging={(active) => { panelLocked.current = active; }} />
                <ModeSegment items={travelModes.map(({ mode, label, icon }) => ({ value: mode, label, icon }))} value={routePreferences.mode} onChange={changeRouteMode} />
                {destination.name && (routePreferences.mode === 'Araç' || (stopOrder && stops.length + serviceStops.length > 1)) ? <View style={styles.optionChips}>
                  {routeOptionChips}
                  {stopOrder && stops.length + serviceStops.length > 1 ? <OptionChip icon="git-compare-outline" label={t('En kısa sıraya diz')} onPress={() => { setStopOrder(null); setRecalcRequest((value) => value + 1); }} /> : null}
                </View> : null}
                {destination.name && plannedPlaceIds.length > 0 && !stops.length ? <RowGroup style={styles.routeGroup}>
                  <ListRow icon="flag" color={routeTone} title={tn('{n} planlı durağın var', plannedPlaceIds.length)} subtitle={t('İstersen bu yolculuğa da eklerim')}
                    trailing={<TextAction label={t('Rotaya ekle')} onPress={() => commitStops(plannedStops.map(({ place }) => place), null)} />} />
                </RowGroup> : null}
                {routePreferences.mode === 'Trekking' ? <Text style={styles.note}>{t('Uygun patikalar yürüyüş ağına göre seçilir. Zemin ve erişim bilgisi yerel kayıtlara bağlıdır.')}</Text> : null}
                {!destination.name ? <RouteIdeas spots={spots} saved={savedRoutePlaces} near={userPoint} plannedCount={plannedStops.length}
                  onChoose={(target) => setEndpoint('destination', target)}
                  onPlanned={() => {
                    const list = plannedStops.map(({ place }) => place);
                    const last = list.pop();
                    if (last) applyTrip(list, last, null);
                  }} /> : null}
              </> : <>
                {/* Rota hazırken ulaşım türü değiştirilebilir: seçince rota o türe göre hemen yeniden hesaplanır. */}
                <ModeSegment items={travelModes.map(({ mode, label, icon }) => ({ value: mode, label, icon }))} value={routePreferences.mode}
                  onChange={changeRouteMode} />
                <RouteTabBar value={routeTab} onChange={(tab) => { setRouteTab(tab); if (tab !== 'yollar' && !panelTall) settlePanel(2); }} />
                {routeTab === 'yollar' ? <>
                <RouteChoices active={routeOrder.indexOf(activeIndex)} busy={routes.length === 1 && moreRoutesBusy}
                  onSelect={(at) => { const index = routeOrder[at]; setActiveIndex(index); preferredAlternative.current = index; fitRoute(routes[index]); }}
                  items={routeOrder.map((index, at) => ({ item: routes[index], index, at })).map(({ item, index, at }) => ({
                    id: item.id, seconds: item.durationSeconds, meters: item.distanceMeters,
                    label: choiceLabel(item, routeMeta[item.id]?.label ?? item.label, at),
                    delta: at ? durationDelta(item.durationSeconds, routes[routeOrder[0]].durationSeconds) : undefined,
                    recommended: index === recommendedIndex && routes.length > 1 ? recommendedLabel : undefined,
                    toll: routePreferences.mode === 'Araç' ? routeMeta[item.id]?.hasToll ?? item.hasToll : undefined,
                    unpaved: (item.roads?.unpavedMeters ?? 0) >= 300 ? item.roads!.unpavedMeters : undefined,
                    walk: item.endsAt && resolvedEndpoints.current ? distanceMeters(item.endsAt, resolvedEndpoints.current.finish) : undefined,
                  }))} />
                {routePreferences.mode === 'Araç' ? <View style={styles.optionChips}>{routeOptionChips}</View> : null}
                <RowGroup style={styles.routeGroup}>
                  {(current.roads?.unpavedMeters ?? 0) >= 300 ? <ListRow icon="trail-sign" color={colors.coral} title={t('{d} toprak yol', { d: formatDistance(current.roads!.unpavedMeters) })}
                    subtitle={t('Daha düzgün ve makul bir yol bulunamadı; yavaş git.')} /> : null}
                  {finishWalkMeters >= 250 ? <ListRow icon="walk" color={colors.coral} title={t('Son {distance} yürüyerek', { distance: formatDistance(finishWalkMeters) })}
                    subtitle={t(current.endsAt ? 'Buradan sonrası toprak yol; rota asfaltın bittiği yerde biter.' : 'Araç yolu yere kadar gitmiyor; rota en yakın yolda biter.')} /> : null}
                  {routePreferences.mode === 'Araç' ? <ListRow icon="shield-checkmark" color={colors.greenDark}
                    title={isNightDriving(new Date(), current.coordinates[0]) ? navText('nightTitle') : navText('route')}
                    subtitle={navText('caution')} /> : null}
                </RowGroup>
                {approximateFinish ? <Text style={styles.note}>{t('Rota yaklaşık varış noktasına çizildi.')}</Text> : null}
                {routePreferences.mode === 'Araç' ? <Text style={styles.note}>{routePreferences.avoidTolls
                  ? t('Bilinen ücretli kesimler dışlandı. Ücret bilgisi harita kayıtlarına bağlıdır.')
                  : navText('previewNote')}</Text> : null}
                <Text style={styles.routeCredit}>{t('Rota')} · {current.source ?? 'OSRM'} · {mapLabel}</Text>
                </> : null}
                {routeTab === 'plan' ? <>
                  {current.distanceMeters < 15_000 && routePreferences.mode !== 'Araç' ? <Text style={styles.note}>{t('Kısa bir yol: yükseklik ve hava planı uzun rotalarda çıkar.')}</Text> : null}
                {allowRouteEnrichment ? <TripPlanCard route={current} mode={routePreferences.mode} towns={routeTowns} tone={routeTone}
                  onShowPoint={focusRoutePoint} /> : null}
                </> : null}
                {routeTab === 'yolustu' ? <>
                {allowRouteEnrichment && !destination.afterParking && <RouteExtras route={current} region={region} mode={routePreferences.mode}
                  tone={routeTone} avoid={routePreferences.avoidTolls} target={destination.place} finish={resolvedEndpoints.current?.finish}
                  via={() => orderedVia(current)} onAdd={addRouteStop}
                  onAlternative={place => routeInApp({name:place.name, place, point:getPlaceCoordinates(place)})}
                  onPark={point => routeInApp({name:t('Otopark · {name}', { name: destination.name }),point,afterParking:{...destination,point:resolvedEndpoints.current?.finish ?? destination.point}})} />}
                {routeTowns.length > 1 ? <RouteTowns towns={routeTowns} durationSeconds={current.durationSeconds} distanceMeters={current.distanceMeters} timeAt={routeTimeAt} tone={routeTone}
                  onShowTown={showTown} onShowPlace={showStay} onAddStay={addStay} /> : null}

                {routePreferences.mode !== 'Trekking' ? <>
                  <View style={styles.sectionHead}>
                    <Text accessibilityRole="header" style={styles.sectionLabel}>{t('Yol üstü hizmetler')}</Text>
                    {servicesStatus === 'loading' && showServiceList ? <TravelOrb state="searching" color={travel.pine} /> : null}
                  </View>
                  {!showServiceList ? <RowGroup style={styles.routeGroup}>
                    <ListRow icon="car-sport" color={serviceMeta.fuel.color} title={t('Akaryakıt, lezzet, mola ve şarj')}
                      subtitle={t('Rota boyunca aranır; elle açılır (Ayarlar › Rota tercihleri)')} value={t('Göster')}
                      onPress={() => { haptics.selection(); setServicesOpen(true); }} />
                  </RowGroup> : <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.serviceTabs}>
                    {(['fuel', 'food', 'rest', 'ev'] as ServiceKind[]).map((kind) => {
                      const count = services.filter((item) => item.kind === kind).length;
                      const active = serviceKind === kind;
                      return <Pressable key={kind} accessibilityRole="tab" accessibilityState={{ selected: active }}
                        onPress={() => { haptics.selection(); setServiceKind(kind); }}
                        style={({ pressed }) => [styles.serviceTab, active && styles.serviceTabActive, pressed && styles.pressed]}>
                        <Ionicons name={serviceMeta[kind].icon} size={16} color={active ? travel.pine : travel.muted} />
                        <Text style={[styles.serviceTabText, active && styles.routeAccent]}>{t(serviceMeta[kind].short)}{count ? ' · ' + count : ''}</Text>
                      </Pressable>;
                    })}
                  </ScrollView>
                  <RowGroup style={styles.routeGroup}>
                    {(servicesExpanded ? shownServices.slice(0, 60) : shownServices.slice(0, 6)).map((item) => {
                      const added = serviceStops.some((stop) => stop.id === item.id);
                      return <ListRow key={item.id} icon={serviceMeta[item.kind].icon} color={serviceMeta[item.kind].color}
                        title={item.name + (item.brand ? ' · ' + item.brand : '')} onPress={() => focusService(item)}
                        subtitle={[t('{distance} sonra', { distance: formatDistance(item.alongMeters) }), item.offsetMeters < 120 ? t('yol kenarında') : t('rotadan {distance}', { distance: formatDistance(item.offsetMeters) }),
                          item.local ? t('yöresel') : item.cuisine, item.fuels?.join('/')].filter(Boolean).join(' · ')}
                        trailing={<SmallIcon icon={added ? 'checkmark' : 'add'} label={added ? t('{name} eklendi', { name: item.name }) : t('{name} durağını ekle', { name: item.name })} tone={added ? colors.green : routeTone}
                          filled={added} onPress={() => { if (!added) addServiceStop(item); }} />} />;
                    })}
                  </RowGroup>
                  {shownServices.length > 6 ? <TextAction label={servicesExpanded ? t('Daha az göster') : t('Rota boyunca tümü ({n})', { n: shownServices.length })}
                    onPress={() => setServicesExpanded((value) => !value)} /> : null}
                  {servicesStatus === 'error' ? <TravelButton secondary icon="refresh-outline" title={t('Yol üstü hizmetleri yeniden yükle')}
                    onPress={() => { haptics.selection(); servicesAttempt.current = 0; setServicesRetry((value) => value + 1); }} /> : null}
                    {allowRouteEnrichment && !shownServices.length && servicesStatus === 'idle' ? <Text style={styles.note}>{t('Bu rota çevresinde kayıtlı nokta bulunamadı.')}</Text> : null}
                  </>}
                </> : null}

                </> : null}
                {routeTab === 'adimlar' ? <>
                <View style={[styles.routeGroup, styles.steps]}>{current.steps.slice(0, stepLimit).map((step, index) => <View key={index} style={styles.stepRow}>
                  <View style={styles.stepIcon}><Ionicons name={physicalIcon(stepIcon(step.instruction))} size={16} color={travel.pine} /></View>
                  <View style={[styles.stepBody, index < Math.min(stepLimit, current.steps.length) - 1 && styles.stepDivider]}>
                    <Text style={styles.stepText}>{step.cue && navText(step.cue) ? [navText(step.cue),step.road].filter(Boolean).join(' · ') : tx(step.instruction)}</Text>
                    {step.distanceMeters > 0 ? <Text style={styles.stepMeta}>{formatDistance(step.distanceMeters)}{step.durationSeconds >= 60 ? ' · ' + formatDuration(step.durationSeconds) : ''}</Text> : null}
                  </View>
                </View>)}</View>
                {current.steps.length > stepLimit ? <TravelButton secondary title={t('Sonraki adımlar')} icon="chevron-down"
                  onPress={() => { haptics.selection(); setStepLimit(stepLimit + 12); }} /> : null}
                </> : null}
              </>}
            </ScrollView>
            </Animated.View>
            {current || routeBusy || routeError || destination.name ? <View style={styles.routeFooter}>
              {routeError ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.routeError}>{tx(routeError)}</Text> : null}
              {current ? <RouteReadyActions key={currentKey} apple={apple} onStart={() => { void startNavigation(); }}
                onOpenMaps={() => { void openNavigation(); }} onShare={() => { void shareRoute(); }} onEdit={() => { setEndpointsOpen(true); setPanelOpen(true); }} onDelete={deleteRoute}
                note={guest ? guestDrivesLeft(guestDrives) ? tn('Üye olmadan {n} yolculuk daha yapabilirsin.', guestDrivesLeft(guestDrives))
                  : t('Üye olmadan üç yolculuk hakkın doldu.') : undefined} />
                : routeBusy ? <View style={styles.routeActions}>
                <TravelButton icon="navigate" title={routeBusyLabel} busy onPress={() => undefined} style={styles.routeStart} />
                <TravelIconButton icon="close" label={t('Rota hesaplamayı iptal et')} onPress={clearRoute} />
              </View> : <View style={styles.routeActions}>
                <TravelButton icon="navigate" title={routeError ? t('Yeniden dene') : t('Rota hesapla')} onPress={() => { haptics.light(); void calculate(); }} style={styles.routeStart} />
                {destination.name || stops.length || serviceStops.length ? <TravelIconButton icon="trash-outline" label={t('Rotayı sil')} color={colors.coral} onPress={deleteRoute} /> : null}
              </View>}
            </View> : <View style={styles.routeFooterGap} />}
          </>
        </Animated.View> : null}
      </View>
      <View pointerEvents="box-none" style={[styles.dockWrap, { bottom: dockBottom, left: insets.left + 14, right: insets.right + 14 }]}>
        <MapDock width={Math.min(screenWidth - insets.left - insets.right - 28, 560)} badge={plannedPlaceIds.length} onNavigate={goToTab} />
      </View>
      </>}

      {/* Yol üstü hizmet kartı: navigasyonda alt panelin üstünü kaplar, planlamada kartların yerinde. */}
      {serviceCard && (navigating || scope === 'Rota') ? <View pointerEvents="box-none" style={[styles.serviceOverlay, { bottom: navigating ? insets.bottom + 8 : bottomOffset }]}>
        <ServiceCard service={serviceCard} added={serviceStops.some((stop) => stop.id === serviceCard.id)} along={navigating ? progress?.along : undefined}
          palette={navigating ? nightNavigation ? navNight : navDay : undefined} onAdd={() => addServiceStop(serviceCard)} onClose={() => setServiceCard(null)}
          onDestination={navigating ? undefined : () => {
            setDestination({ name: serviceCard.brand ?? serviceCard.name, point: serviceCard.point });
            setServiceCard(null);
            setRecalcRequest((value) => value + 1);
          }} />
      </View> : null}

      {searchField ? <SearchSheet key={searchField} title={searchField === 'stop' ? editStop ? t('Durağı değiştir') : t('Durak ekle') : navText(searchField === 'origin' ? 'from' : 'to')} visible appearance="minimal"
        region={region} places={searchablePlaces} placeholder={t('Adres, mahalle, dükkân, şehir veya koordinat')} near={userPoint ?? regionPoint} turkeyOnly
        initialQuery={searchField === 'stop' || (searchField === 'origin' && origin.current) ? '' : (searchField === 'origin' ? origin.name : destination.name)}
        onClose={() => { setSearchField(null); setEditStop(null); }}
        onClear={() => { if (searchField !== 'stop' && (searchField === 'destination' ? destination.point : !origin.current)) clearEndpoint(searchField); }}
        onPlace={(place) => { const point = getPlaceCoordinates(place); if (point) setEndpoint(searchField, { name: place.name, point, place: searchField === 'stop' ? place : undefined }); }}
        onLocation={(result) => setEndpoint(searchField, { name: result.name, point: result.point })}
        leadingAction={<>
          {searchField === 'origin' ? <SearchResultRow title={t('Mevcut konum')} detail={origin.current ? t('Başlangıç noktası seçili') : t('Buradan yola çık')}
            icon="navigate-outline" onPress={() => setEndpoint('origin', currentEndpoint)} /> : null}
          {spotKinds.some((kind) => spots[kind]) ? <View style={styles.spotRow}>
            {spotKinds.map((kind) => {
              const spot = spots[kind];
              return spot ? <Pressable key={kind} accessibilityRole="button" accessibilityLabel={t(spotMeta[kind].label) + ', ' + spot.name}
                onPress={() => { haptics.selection(); setEndpoint(searchField, { name: t(spotMeta[kind].label), point: spot.point }); }}
                style={({ pressed }) => [styles.spotChip, pressed && styles.pressed]}>
                <JellyGlyph name={spotMeta[kind].icon} size={17} color={travel.pine} />
                <Text style={styles.spotChipText} numberOfLines={1}>{tx(spotMeta[kind].label)}</Text>
              </Pressable> : null;
            })}
          </View> : searchField === 'destination' ? <Text style={styles.spotHint}>{t('İpucu: haritada bir yere basılı tut, “Ev yap” ya da “İş yap” de; burada tek dokunuşla çıkar.')}</Text> : null}
        </>} /> : null}
      {dayPlanMounted && shownPlanner ? <DayPlanSheet visible={dayPlanOpen} initial={shownPlanner.initial} current={shownPlanner.current} onLocate={currentPosition}
        places={places} visitedIds={visitedPlaceIds} preset={dayPlanPreset} onClose={() => setDayPlanOpen(false)}
        onManual={() => { setDayPlanOpen(false); routeScope(); }} onStart={startDayPlan} /> : null}
      {cityFocus ? <CityStaysSheet visible={Boolean(staysView)} onClose={() => setStaysView(null)}
        city={{ name: staysPlace?.name ?? cityFocus.name, plate: cityFocus.plate, center: staysPlace?.center ?? cityFocus.center }}
        area={(staysView === 'auto' ? staysArea : staysView) ?? staysArea ?? { ...cityFocus.center, latitudeDelta: 0.28, longitudeDelta: 0.36 }} stops={cityStops} stay={cityStay}
        onShow={(place) => { setStaysView(null); showStay(place); setSelected(place); }} /> : null}
      </Animated.View>
      {veyora ? <ImmersiveOverlay visible={Boolean(immersive)} title={immersive?.title ?? ''} subtitle={immersive?.subtitle}
        light={immersive?.light ?? 'day'} paused={Boolean(immersive?.paused)}
        onLight={(light: MapImmersiveLight) => setImmersive((value) => (value ? { ...value, light } : value))}
        onTogglePause={() => setImmersive((value) => (value ? { ...value, paused: !value.paused } : value))}
        onClose={closeImmersive} /> : null}
      {listMounted ? <MapPlaceList visible={listOpen} onClose={() => setListOpen(false)} title={areaName} items={listSnapshot}
        hotels={listHotels} origin={listOrigin} fromUser={Boolean(userPoint)} saved={savedMapPlaces} visited={visitedMapPlaces}
        onOpen={(place) => { setListOpen(false); registerPlaces([place]); select(place); }}
        onSave={(place) => { registerPlaces([place]); toggleSaved(place.id); }}
        onDirections={(place) => { setListOpen(false); registerPlaces([place]); void directionsTo(place); }} /> : null}
      {foodMounted ? <HistoricFoodSheet visible={Boolean(foodView)} onClose={() => setFoodView(null)}
        area={foodView ?? { latitude: viewport.latitude, longitude: viewport.longitude, latitudeDelta: 0.14, longitudeDelta: 0.18 }}
        from={userPoint ?? { latitude: (foodView ?? viewport).latitude, longitude: (foodView ?? viewport).longitude }} fromLabel={userPoint ? 'uzakta' : 'merkeze'}
        onShow={(place) => { setFoodView(null); registerPlaces([place]); setScope('Keşif'); setFilter('Tümü'); select(place, { zoom: true }); }} /> : null}
      {placeSearchMounted ? <SearchSheet title={t('Haritada ara')} visible={placeSearch} appearance="minimal" region={region} places={searchablePlaces} onClose={() => setPlaceSearch(false)} turkeyOnly
        near={userPoint ?? (viewport ? { latitude: viewport.latitude, longitude: viewport.longitude } : regionPoint)}
        placeholder={t('Yer, adres, mahalle, dükkân veya koordinat')}
        onPlace={(place) => { setPlaceSearch(false); setScope('Keşif'); setFilter('Tümü'); select(place, { zoom: true }); }}
        onLocation={(found) => { setPlaceSearch(false); setScope('Keşif'); setFilter('Tümü'); showFound(found); }} /> : null}
      {tripPickerMounted ? <TripPickerSheet place={tripPicker} trips={trips.filter((trip) => trip.shared?.role !== 'viewer')} onClose={() => setTripPicker(null)} onDismiss={afterTripPickerDismiss}
        onPick={(tripId, day) => { if (tripPicker) addToTripDay(tripId, day, tripPicker); }} onCreate={createTripWithPlace} /> : null}
      {fullPlaceMounted ? <PlaceDetailSheet place={fullPlace} visible={focused && Boolean(fullPlace)} onClose={() => setFullPlace(null)}
        distance={fullPlacePoint && userPoint ? distanceMeters(userPoint, fullPlacePoint) : undefined}
        saved={Boolean(fullPlace && savedPlaceIds.includes(fullPlace.id))} visited={Boolean(fullPlace && visitedPlaceIds.includes(fullPlace.id))}
        planned={Boolean(fullPlace && plannedPlaceIds.includes(fullPlace.id))} nearby={nearbyFullPlace}
        onSave={() => { if (fullPlace) { haptics.light(); registerPlaces([fullPlace]); toggleSaved(fullPlace.id); } }}
        onVisited={() => {
          if (!fullPlace) return;
          const place = fullPlace;
          void toggleVisit(place, { onDirections: () => { setFullPlace(null); void directionsTo(place); } });
        }} onPlan={() => { if (fullPlace) { haptics.selection(); registerPlaces([fullPlace]); togglePlanned(fullPlace.id); } }}
        onMap={() => { if (fullPlace) { setFullPlace(null); select(fullPlace, { pan: true }); } }}
        onDirections={() => { if (fullPlace) { setFullPlace(null); void directionsTo(fullPlace); } }}
        onOpenNearby={(place) => { select(place, { pan: true }); setFullPlace(place); }} /> : null}
      {draftMounted ? <AddDiscoveryModal visible={Boolean(draftPoint)} region={region} initialPoint={draftPoint} onClose={() => setDraftPoint(undefined)} onSubmit={addDiscovery} /> : null}
      {WalkingArView ? <WalkingArView destination={destination.name} progress={progress} model={navModel} position={userPoint} fixAt={userFix?.at}
        accuracy={userFix?.accuracy} rerouting={rerouting} onClose={() => { lastFollowCamera.current = undefined; setWalkingArOpen(false); }} /> : null}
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
    return <Marker coordinate={point} image={cartoonIcons[icon]} artwork={artwork} caption={tx(place.name)} anchor={anchor} centerOffset={centerOffset} title={place.name}
      tracksViewChanges={false} zIndex={1} onPress={press} accessibilityLabel={place.name} />;
  }
  return <Marker coordinate={point} title={place.name} artwork={artwork} caption={tx(place.name)} anchor={anchor} centerOffset={centerOffset}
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

/** Sponsorlu işletmenin işareti: damla değil turuncu tabela, altında adı ve "Sponsorlu" yazar. */
const SponsorMarker = memo(function SponsorMarker({ place, point, glyph, active, onPressId }: {
  place: Place; point: GeoPoint; glyph: string; active: boolean; onPressId: (id: string) => void;
}) {
  return <Marker coordinate={point} title={place.name} webGlyph={glyph} caption={place.name} tag={t('Sponsorlu')} tracksViewChanges={false} zIndex={active ? 10 : 6}
    onPress={(event) => { event.stopPropagation?.(); onPressId(place.id); }} accessibilityLabel={t('Sponsorlu') + ', ' + place.name}>
    <View style={[styles.spotPin, { backgroundColor: '#D9560F' }]}><Ionicons name={place.icon} size={15} color={colors.onDark} /></View>
  </Marker>;
});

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

const switchTrack = { true: colors.green, false: '#78788029' } as const;
const switchOff = '#78788029';
/** Android'in anahtar topu yoksa yeşil çıkıyor. */
const switchThumb = Platform.OS === 'android' ? '#FFFFFF' : undefined;

/**
 * Haritanın üstündeki kartların zemini: Liquid Glass + hafif ton (3 Aralık 2026). Eskiden camın üstüne %80–92 opak
 * beyaz çekiliyordu, cam hiç görünmüyordu. Ton yazının yoğun haritada okunması için kalır (HIG: metinli yüzeyde
 * "regular" cam). "Saydamlığı azalt" açıkken TravelMaterial zaten opak.
 */
function PlaceCardBackdrop() {
  return <>
    <TravelMaterial floating radius={30} />
    <LinearGradient pointerEvents="none" colors={['#FFFFFF6B', '#F2EAFC85']} style={StyleSheet.absoluteFill} />
  </>;
}

// memo: kart şeridi her harita çiziminde (tarama, kaydırma) baştan çiziliyordu; kart yalnız kendi bilgisi değişince çizilir.
const PlaceCarousel = memo(function PlaceCarousel({ items, width, focusedId, saved, visited, location, onSelect, onFocus }: {
  items: Array<{ place: Place; point: GeoPoint }>; width: number; focusedId: string | null;
  saved: Set<string>; visited: Set<string>; location?: GeoPoint;
  onSelect: (place: Place) => void; onFocus: (place: Place, point: GeoPoint) => void;
}) {
  const focusedIndex = focusedId ? items.findIndex(({ place }) => place.id === focusedId) : -1;
  const stride = CARD_WIDTH + CARD_GAP, total = items.length * stride;
  // Tablette birden çok kart sığar: sığan şerit ortada durur, sığmayan soldan başlar. Telefonda seçili kart ortadadır.
  const wide = width >= 700, still = wide && total + 2 * WIDE_EDGE <= width;
  const lead = still ? (width - total) / 2 : wide ? WIDE_EDGE : (width - stride) / 2;
  return <FlatList data={items} horizontal keyExtractor={({ place }) => place.id} scrollEnabled={!still}
    showsHorizontalScrollIndicator={false} snapToInterval={stride} decelerationRate="fast"
    initialScrollIndex={focusedIndex > 0 ? focusedIndex : undefined}
    initialNumToRender={wide ? 6 : 3} maxToRenderPerBatch={3} windowSize={5}
    removeClippedSubviews={Platform.OS === 'android'}
    getItemLayout={(_, index) => ({ length: stride, offset: stride * index, index })}
    onScrollToIndexFailed={() => undefined}
    contentContainerStyle={{ paddingStart: lead, paddingEnd: still ? lead : width - stride - lead, paddingVertical: 4 }}
    onMomentumScrollEnd={(event) => {
      const item = items[Math.round(railX(event.nativeEvent.contentOffset.x, items.length * stride + width - stride, width) / stride)];
      if (item && item.place.id !== focusedId) onFocus(item.place, item.point);
    }}
    renderItem={({ item }) => <MiniCard place={item.place} focused={item.place.id === focusedId}
      saved={saved.has(item.place.id)} visited={visited.has(item.place.id)}
      distance={location ? t('{d} uzakta', { d: formatDistance(distanceMeters(location, item.point)) }) : undefined} onSelect={onSelect} />}
  />;
});

const MiniCard = memo(function MiniCard({ place, focused, saved, visited, distance, onSelect }: {
  place: Place; focused: boolean; saved: boolean; visited: boolean; distance?: string; onSelect: (place: Place) => void;
}) {
  const type = tType(place.typeLabel ?? place.category);
  const hidden = isLittleKnown(place);
  const name = [place.sponsored ? t('Sponsorlu') : null, place.name, type, distance, hidden ? t('Az bilinen') : null, saved ? t('Kayıtlı') : null, visited ? t('Ziyaret edildi') : null]
    .filter(Boolean).join(', ');
  return <SpringPressable accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: focused }} scaleTo={0.97}
    onPress={() => onSelect(place)} style={[styles.mini, focused && styles.miniFocused, place.sponsored && styles.miniSponsored]}>
    <PlaceImage place={place} style={styles.miniPhoto} iconSize={30} />
    <View style={styles.miniBody}>
      <View style={styles.miniTop}>
        <Text style={[styles.miniEyebrow, place.sponsored && styles.miniEyebrowAd]} numberOfLines={1}>{type}</Text>
        {place.sponsored ? <SponsoredTag /> : hidden ? <View style={styles.miniHidden}><Ionicons name="sparkles" size={10} color="#B4540F" /><Text style={styles.miniHiddenText}>{t('Az bilinen')}</Text></View> : null}
      </View>
      <Text style={styles.miniTitle} numberOfLines={2}>{tx(place.name)}</Text>
      <View style={styles.miniMeta}>
        {distance ? <Text style={styles.miniDistanceText} numberOfLines={1}>{tx(distance)}</Text>
          : <Text style={styles.miniDistanceText} numberOfLines={1}>{tArea(place.district || place.region)}</Text>}
        {saved ? <Ionicons name="bookmark" size={13} color={travel.pine} /> : null}
        {visited ? <Ionicons name="checkmark-circle" size={14} color={travel.accent} /> : null}
      </View>
    </View>
  </SpringPressable>;
});

/** Ücretli tanıtım etiketi: kartta, yer kartında ve haritada aynı turuncu. */

function PlaceDetail({ place, point, distance, saved, visited, planned, places, maxHeight, onNearby, onClose, onSave, onVisited, onPlan,
  onDirections, onShare, onTrip, onFixLocation, onOpenDetails, onImmersive }: {
  place: Place; point?: GeoPoint; distance?: string; saved: boolean; visited: boolean; planned: boolean; places: Place[]; maxHeight: number; onNearby: (place: Place) => void;
  onFixLocation: () => void; onOpenDetails?: () => void; onImmersive?: () => void;
  onClose: (event: GestureResponderEvent) => void; onSave: () => void; onVisited: () => void; onPlan: () => void; onDirections: () => void; onShare: () => void; onTrip: () => void;
}) {
  const { width } = useWindowDimensions();
  return <View style={[styles.sheetCard, styles.placeCardSurface, styles.detailCard, width >= 744 && { width: 700, alignSelf: 'center' }]}>
    <PlaceDetailContents key={place.id} place={place} point={point} distance={distance} saved={saved} visited={visited} planned={planned}
      places={places} maxHeight={maxHeight} onNearby={onNearby} onSave={onSave} onVisited={onVisited} onPlan={onPlan}
      onDirections={onDirections} onShare={onShare} onTrip={onTrip} onFixLocation={onFixLocation} onOpenDetails={onOpenDetails} onImmersive={onImmersive} />
    <Pressable accessibilityRole="button" accessibilityLabel={t('Yer kartını kapat')} hitSlop={8}
      onPress={(event) => { onClose(event); haptics.selection(); }} style={styles.detailClose}>
      <Ionicons name="close" size={19} color={travel.muted} />
    </Pressable>
  </View>;
}

function PlaceDetailContents({ place, point, distance, saved, visited, planned, places, maxHeight, onNearby, onSave, onVisited, onPlan,
  onDirections, onShare, onTrip, onFixLocation, onOpenDetails, onImmersive }: Omit<React.ComponentProps<typeof PlaceDetail>, 'onClose'>) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lookupPhoto, setLookupPhoto] = useState(false);
  const openSponsorForm = useExternalLink();
  useEffect(() => { if (place.sponsored) countSponsor(place.id, 'open'); }, [place.id, place.sponsored]);
  useEffect(() => {
    const timer = setTimeout(() => setLookupPhoto(true), 180);
    return () => clearTimeout(timer);
  }, []);
  const { source: image, credit: photo } = usePlacePhoto(place, lookupPhoto);
  const showImage = image !== undefined && !failed;
  const area = tArea(place.district || place.region);
  const model = useMemo(() => modelSiteOf(place), [place]);
  const [modelOpen, setModelOpen] = useState(false);
  // Yalnız türü tekrarlayan yazı ("Hamam.") bilgi vermez, gösterilmez.
  const about = place.description && place.description.replace(/\.$/, '') !== place.typeLabel ? placeDescription(place.description) : '';
  const phone = place.sponsored ? place.details?.phone : undefined;
  const website = place.sponsored ? place.details?.website : undefined;
  function toggleMore() {
    haptics.selection();
    setExpanded(!expanded);
    if (expanded) scroll.current?.scrollTo({ y: 0, animated: false });
  }

  return (
    <ScrollView ref={scroll} style={[styles.detailScroll, { maxHeight }]} contentContainerStyle={styles.detailBody} nestedScrollEnabled showsVerticalScrollIndicator={expanded}
      keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole={onOpenDetails ? 'button' : undefined} disabled={!onOpenDetails} accessibilityHint={onOpenDetails ? t('Yer detayları') : undefined}
        onPress={onOpenDetails} style={styles.detailHead}>
        <View style={styles.detailThumb}>
          {showImage ? <Image source={image} style={styles.detailPhoto} resizeMode="cover" accessible={false} onError={() => setFailed(true)} />
            : <Ionicons name={place.icon} size={32} color={place.sponsored ? '#C2500F' : travel.accent} />}
        </View>
        <View style={styles.detailCopy}>
          <View style={styles.detailKind}>
            <Text style={[styles.detailType, place.sponsored && styles.miniEyebrowAd]} numberOfLines={1}>{tType(place.typeLabel ?? place.category)}</Text>
            {place.sponsored ? <SponsoredTag /> : null}
          </View>
          <Text accessibilityRole="header" style={styles.detailTitle} numberOfLines={2}>{tx(place.name)}</Text>
          <Text style={styles.detailSub} numberOfLines={1}>{[area, distance].filter(Boolean).join(' · ')}</Text>
          {place.sponsored ? null : <PlaceBadges place={place} max={2} card={false} />}
        </View>
      </Pressable>
      {about ? <Text style={styles.detailAbout} numberOfLines={expanded ? undefined : 2}>{about}</Text> : null}
      <MuseumCardRow place={place} compact />
      {place.sponsored ? <SponsorOffer place={place} /> : <FriendsHere placeId={place.id} />}

      <View style={styles.detailActions}>
        <DetailAction primary icon="navigate" title={t('Yol tarifi')} label={t('Yol tarifi al')} onPress={() => { haptics.light(); countSponsor(place.id, 'route'); onDirections(); }} />
        {website ? <DetailAction icon="globe-outline" title={t('Web sitesi')} onPress={() => { countSponsor(place.id, 'web'); openWebUrl(website); }} /> : null}
        {phone ? <DetailAction icon="call-outline" title={t('Ara')} onPress={() => { countSponsor(place.id, 'call'); void Linking.openURL('tel:' + phone.replace(/[^+\d]/g, '')).catch(() => undefined); }} /> : null}
        {place.sponsored ? null : <DetailAction icon="bookmark-outline" glyph={<SaveGlyph saved={saved} size={21} color={travel.pine} />} title={saved ? t('Kayıtlı') : t('Kaydet')}
          label={saved ? t('Yeri kayıtlardan çıkar') : t('Yeri kaydet')} selected={saved} onPress={onSave} />}
        {/* "3D" yalnız gerçek modeli olan yerde yazar; doğa yerlerinde arazi havadan gezilir. */}
        {model ? <DetailAction icon="cube-outline" glyph={<Ionicons name="cube-outline" size={21} color={travel.pine} />} title={t('3D gez')} onPress={() => { haptics.medium(); setModelOpen(true); }} />
          : onImmersive ? <DetailAction icon="earth-outline" title={t('Havadan bak')} onPress={onImmersive} /> : null}
        {onOpenDetails ? <DetailAction icon="document-text-outline" title={t('Detaylar')} label={t('Yer detayları')} onPress={onOpenDetails} /> : null}
        {place.sponsored ? null : <DetailAction icon={expanded ? 'chevron-up' : 'ellipsis-horizontal'} title={expanded ? t('Kapat') : t('Diğer')} label={t('Diğer işlemler')} selected={expanded} onPress={toggleMore} />}
      </View>

      {model ? <ModelViewer site={model} visible={modelOpen} onClose={() => setModelOpen(false)} /> : null}

      {expanded ? <PlaceDetailOptions place={place} point={point} visited={visited} planned={planned} places={places} onNearby={onNearby}
        onVisited={onVisited} onPlan={onPlan} onShare={onShare} onTrip={onTrip} onFixLocation={onFixLocation} /> : null}
      {place.sponsored ? <Pressable accessibilityRole="button" onPress={() => openSponsorForm(SPONSOR_FORM_URL)} style={styles.sponsorInvite}>
        <Text style={styles.detailCreditText}>{t('Senin de işletmen mi var? Haritada göster')}</Text></Pressable> : null}
      {showImage && photo ? <PhotoCredit photo={photo} short />
        : showImage && place.details?.photoCredit ? <Text style={styles.detailCreditText} numberOfLines={1}>{tx(place.details.photoCredit)}</Text> : null}
    </ScrollView>
  );
}

/** Yer kartının eylemi: üstte simge, altta kısa ad (29 Aralık 2026). İlki dolu renktedir. */
function DetailAction({ icon, glyph, title, label, primary, selected, onPress }: {
  icon: IconName; glyph?: ReactNode; title: string; label?: string; primary?: boolean; selected?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={selected === undefined ? undefined : { selected }}
    onPress={onPress} style={[styles.detailAction, primary && styles.detailActionPrimary]}>
    <ButtonMaterial radius={19} tone={primary ? 'primary' : selected ? 'selected' : 'quiet'} />
    {glyph ?? (primary ? <Ionicons name={icon} size={21} color={travel.inverse} /> : <JellyGlyph name={icon} size={20} color={travel.pine} />)}
    <Text style={[styles.detailActionText, primary && styles.detailActionTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.15}>{title}</Text>
  </Pressable>;
}

function PlaceDetailOptions({ place, point, visited, planned, places, onNearby, onVisited, onPlan, onShare, onTrip, onFixLocation }: {
  place: Place; point?: GeoPoint; visited: boolean; planned: boolean; places: Place[]; onNearby: (place: Place) => void;
  onVisited: () => void; onPlan: () => void; onShare: () => void; onTrip: () => void; onFixLocation: () => void;
}) {
  const summary = usePlaceSummary(place);
  const nearby = useMemo(() => placesNear(place, places), [place, places]);
  const status = locationStatus(place);
  const trust = status === 'approximate' ? t('Yaklaşık') : status === 'refined' ? t('Düzeltildi')
    : status === 'manual' ? t('Senin') : status === 'exact' ? t('Doğrulandı') : t('Kontrol edilmedi');

  return <View style={styles.detailOptions}>
      <View style={styles.actionRow}>
        <ActionTile icon={visited ? 'checkmark-circle' : 'flag-outline'} title={visited ? t('Gidildi') : t('Gittim')}
          label={visited ? t('Ziyaret işaretini kaldır') : t('Ziyaret olarak işaretle')} active={visited} onPress={onVisited} />
        <ActionTile icon={planned ? 'checkmark-done' : 'add-circle-outline'} title={planned ? t('Rotada') : t('Rotaya ekle')}
          label={planned ? t('Rotadan çıkar') : t('Rotaya ekle')} active={planned} onPress={onPlan} />
      </View>
      <View style={styles.placeMenu}>
        <RowGroup>
          <ListRow icon="airplane-outline" color={travel.accent} title={t('Geziye ekle')} subtitle={t('Bir gezinin gününe yerleştir')} onPress={onTrip} />
          <ListRow icon="locate-outline" color={travel.accent} title={t('Konumu düzelt')}
            subtitle={point ? point.latitude.toFixed(5) + ', ' + point.longitude.toFixed(5) + ' · ' + trust : trust} onPress={onFixLocation} />
          <ListRow icon="share-outline" color={travel.accent} title={t('Yeri paylaş')} onPress={onShare} />
          {place.sourceUrl ? <ListRow icon="link-outline" color={travel.accent} title={t('Kaynak')} subtitle={tParts(place.verificationLabel, true)} onPress={() => {
            if (place.sourceUrl) openWebUrl(place.sourceUrl);
          }} /> : null}
        </RowGroup>
      </View>
      {!place.sourceUrl && place.verificationLabel ? <Text style={styles.verify} numberOfLines={2}>{tParts(place.verificationLabel, true)}</Text> : null}
      {status === 'approximate' ? <Text style={styles.verify}>{t('Konum yaklaşık: kaynak yakındaki yerleşimi gösteriyor olabilir.')}</Text> : null}
      {place.description && (!summary.value || place.author) ? <Text style={styles.detailText} numberOfLines={5}>{placeDescription(place.description)}</Text> : null}
      <CityBadgeNotice place={place} visited={visited} />
      <PlaceInsights appearance="minimal" place={place} summary={summary.value} summaryLoading={summary.loading} nearby={nearby} onOpenNearby={onNearby} />
  </View>;
}

function ActionTile({ icon, title, label, onPress, active }: { icon: IconName; title: string; label: string; onPress: () => void; active: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={tx(label)} accessibilityState={{ selected: active }}
    onPress={onPress} style={({ pressed }) => [styles.tile, active && styles.tileSelected, pressed && styles.pressed]}>
    <JellyGlyph name={icon} size={21} color={travel.pine} play={active} />
    <Text style={styles.tileText} numberOfLines={2}>{tx(title)}</Text>
  </Pressable>;
}

/** Beyaz gruplu liste: son satırın ayırıcı çizgisi kendiliğinden kalkar; boşsa hiç çizilmez. */
function RowGroup({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const items = Children.toArray(children).filter(isValidElement) as Array<ReactElement<{ last?: boolean }>>;
  if (!items.length) return null;
  return <View style={[styles.whiteGroup, style]}>{items.map((item, index) => index === items.length - 1 ? cloneElement(item, { last: true }) : item)}</View>;
}

/** Kart düğmesi: tonlu olan marka moru cam (birincil), tonsuz olan açık cam. */
function CardButton({ icon, title, label, onPress, tone, busy, style }: {
  icon: IconName; title?: string; label?: string; onPress: () => void; tone?: string; busy?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const content = <>
    {busy ? <ActivityIndicator size="small" color={tone ? colors.onDark : colors.green} /> : <Ionicons name={icon} size={18} color={tone ? colors.onDark : colors.ink} />}
    {title ? <Text style={[styles.cardButtonText, tone ? styles.onDarkText : null]} numberOfLines={1}>{tx(title)}</Text> : null}
  </>;
  if (tone) return <SpringPressable accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={busy ? { busy: true } : undefined} scaleTo={0.97}
    onPress={() => { if (busy) return; haptics.light(); onPress(); }} style={[styles.cardButton, style]}><ButtonMaterial radius={26} />{content}</SpringPressable>;
  return <View style={[styles.cardButtonGlass, style]}>
    <ButtonMaterial tone="quiet" radius={26} />
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? title} onPress={() => { haptics.selection(); onPress(); }} style={styles.cardButtonHit}>{content}</Pressable>
  </View>;
}

/** Satır sonundaki küçük yuvarlak düğme (ekle, çıkar, taşı). */
function SmallIcon({ icon, label, onPress, tone, filled }: { icon: IconName; label: string; onPress: () => void; tone?: string; filled?: boolean }) {
  const color = tone ?? travel.pine;
  return <Pressable accessibilityRole="button" accessibilityLabel={tx(label)} onPress={() => { haptics.selection(); onPress(); }}
    style={({ pressed }) => [styles.smallIcon, filled ? { ...liquid.primary, backgroundColor: color, boxShadow: undefined } : { backgroundColor: color + '1A' }, pressed && styles.pressed]}>
    <Ionicons name={icon} size={16} color={filled ? colors.onDark : color} />
  </Pressable>;
}

function TextAction({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [styles.textAction, pressed && styles.pressed]}>
    <Text style={styles.routeLink}>{tx(label)}</Text>
  </Pressable>;
}

function ModeSegment<T extends string>({ items, value, onChange }: {
  items: ReadonlyArray<{ value: T; label: string; icon: IconName }>; value: string; onChange: (value: T) => void;
}) {
  return <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel={t('Ulaşım türü')}>
    {items.map((item) => {
      const active = item.value === value;
      return <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={tx(item.label)}
        onPress={() => { if (active) return; haptics.selection(); onChange(item.value); }}
        style={({ pressed }) => [styles.segmentItem, active && liquid.selected, active && styles.flat, pressed && styles.pressed]}>
        <Ionicons name={item.icon} size={19} color={active ? travel.pine : travel.muted} />
        <Text style={[styles.segmentText, active && styles.segmentTextSelected]} numberOfLines={1}>{tx(item.label)}</Text>
      </Pressable>;
    })}
  </View>;
}

/** Yol seçeneğinin adı: neden farklı olduğu (asfalt, kapıya kadar), yoksa üstünden gittiği ana yol ("D565 üzerinden"). */
function choiceLabel(route: CalculatedRoute, label: string | undefined, at: number) {
  if (route.endsAt) return routeLabel('Asfalt yol');
  if (label === 'Kapıya kadar') return routeLabel(label);
  const roads = new Map<string, number>();
  for (const step of route.steps) if (step.road) roads.set(step.road, (roads.get(step.road) ?? 0) + step.distanceMeters);
  const main = [...roads].sort((a, b) => b[1] - a[1])[0];
  if (main && main[1] >= route.distanceMeters * 0.18) return t('{road} üzerinden', { road: main[0].split(/ · |;/)[0] });
  return routeLabel(at === 0 ? 'Önerilen' : 'Alternatif ' + at);
}

/** Rota sonucunun sayfaları: içerik uzun tek listeydi, artık dört kısa sayfa. */
function RouteTabBar({ value, onChange }: { value: RouteTab; onChange: (tab: RouteTab) => void }) {
  return <View accessibilityRole="tablist" style={styles.routeTabs}>
    {routeTabs.map(({ id, label }) => {
      const active = id === value;
      return <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => { if (active) return; haptics.selection(); onChange(id); }}
        style={({ pressed }) => [styles.routeTab, pressed && styles.pressed]}>
        <Text style={[styles.routeTabText, active && styles.routeTabTextOn]} numberOfLines={1}>{t(label)}</Text>
        <View style={[styles.routeTabMark, active && styles.routeTabMarkOn]} />
      </Pressable>;
    })}
  </View>;
}

function OptionChip({ icon, label, hint, on, onPress }: { icon: IconName; label: string; hint?: string; on?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole={on === undefined ? 'button' : 'switch'} accessibilityState={on === undefined ? undefined : { checked: on }} accessibilityLabel={label} accessibilityHint={hint}
    onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [styles.optionChip, on && styles.optionChipOn, pressed && styles.pressed]}>
    <JellyGlyph name={on ? 'checkmark-circle' : icon} size={16} color={on ? travel.pine : travel.muted} />
    <Text style={[styles.optionChipText, on && styles.optionChipTextOn]} numberOfLines={1}>{label}</Text>
  </Pressable>;
}

function LayerToggle({ icon, color, label, detail, value, onPress, last }: { icon: IconName; color: string; label: string; detail: string; value: boolean; onPress: () => void; last?: boolean }) {
  return <Pressable accessibilityRole="switch" accessibilityLabel={tx(label)} accessibilityHint={tx(detail)} accessibilityState={{ checked: value }}
    onPress={onPress} style={({ pressed }) => [styles.settingsRow, !last && styles.settingsRowDivider, pressed && styles.pressed]}>
    <View style={styles.settingsRowIcon}><JellyGlyph name={icon} size={20} color={color} play={value} /></View>
    <View style={styles.flex}>
      <Text style={styles.settingsRowTitle}>{tx(label)}</Text>
      <Text style={styles.settingsRowText}>{tx(detail)}</Text>
    </View>
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Switch value={value} trackColor={switchTrack} ios_backgroundColor={switchOff} thumbColor={switchThumb} />
    </View>
  </Pressable>;
}

function MapAreaButton({ icon, title, onPress }: { icon: IconName; title: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={tx(title)} onPress={onPress}
    style={({ pressed }) => [styles.settingsAreaButton, pressed && styles.pressed]}>
    <JellyGlyph name={icon} size={17} color={travel.pine} />
    <Text style={styles.settingsAreaText}>{tx(title)}</Text>
  </Pressable>;
}

function RouteReadyActions({ apple, note, onStart, onOpenMaps, onShare, onEdit, onDelete }: {
  apple: boolean; onStart: () => void; onOpenMaps: () => void; onShare: () => void; onEdit: () => void; onDelete: () => void;
  note?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const actions: { icon: IconName; label: string; title: string; onPress: () => void; destructive?: boolean }[] = [
    { icon: 'map-outline', label: apple ? t('Apple Haritalar’da aç') : t('Google Maps’te aç'), title: t('Haritalar'), onPress: onOpenMaps },
    { icon: 'share-outline', label: t('Rotayı paylaş'), title: t('Paylaş'), onPress: onShare },
    { icon: 'options-outline', label: t('Rotayı düzenle'), title: t('Düzenle'), onPress: onEdit },
    { icon: 'trash-outline', label: t('Rotayı sil'), title: t('Sil'), onPress: onDelete, destructive: true },
  ];
  return <>
    {expanded ? <View style={styles.routeMoreActions}>
      {actions.map(({ icon, label, title, onPress, destructive }) => <Pressable key={icon} accessibilityRole="button" accessibilityLabel={tx(label)}
        onPress={() => { haptics.selection(); setExpanded(false); onPress(); }}
        style={({ pressed }) => [styles.routeMoreAction, pressed && styles.pressed]}>
        <JellyGlyph name={icon} size={18} color={destructive ? '#922C48' : travel.pine} />
        <Text style={[styles.routeMoreLabel, destructive && styles.routeErrorColor]} numberOfLines={1}>{tx(title)}</Text>
      </Pressable>)}
    </View> : null}
    <View style={styles.routeActions}>
      <CardButton icon="navigate" title={t('Başlat')} tone={travel.pine} onPress={onStart} style={styles.routeStart} label={t('Navigasyonu başlat')} />
      <Pressable accessibilityRole="button" accessibilityLabel={t('Rota işlemleri')} accessibilityState={{ expanded }}
        onPress={() => { haptics.selection(); setExpanded((value) => !value); }}
        style={styles.routeMoreToggle}>
        <ButtonMaterial radius={25} tone={expanded ? 'selected' : 'quiet'} />
        <Ionicons name={expanded ? 'close' : 'ellipsis-horizontal'} size={22} color={travel.pine} />
      </Pressable>
    </View>
    {note ? <Text style={styles.routeNote}>{note}</Text> : null}
  </>;
}

/** Geziye ekleme sayfası: her gezi beyaz bir kart; günler cam kapsül, eklenmiş gün marka renginde. */
function TripPickerSheet({ place, trips, onClose, onDismiss, onPick, onCreate }: {
  place: Place | null; trips: ReturnType<typeof useDiscovery>['trips']; onClose: () => void; onDismiss: () => void;
  onPick: (tripId: string, day: number) => void; onCreate: () => void;
}) {
  return <Sheet title={place ? t('{name} · geziye ekle', { name: place.name }) : t('Geziye ekle')} visible={Boolean(place)} onClose={onClose} onDismiss={onDismiss} appearance="minimal">
    <View style={styles.tripList}>
      {trips.length ? trips.map((trip) => {
        const start = parseISODate(trip.startDate) ?? new Date();
        const days: typeof trip.days = trip.days.length ? trip.days : [{ placeIds: [], note: '' }];
        return <View key={trip.id} style={styles.tripCard}>
          <View style={styles.tripHead}>
            <View style={[styles.tripDot, { backgroundColor: trip.color }]}><Ionicons name="airplane" size={15} color={colors.onDark} /></View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle} numberOfLines={1}>{tx(trip.title)}</Text>
              <Text style={styles.cardSub} numberOfLines={1}>{tn('{place} · {n} gün', days.length, { place: trip.destination })}</Text>
            </View>
          </View>
          <View style={styles.tripDays}>{days.map((day, index) => {
            const added = Boolean(place && day.placeIds.includes(place.id));
            return <GlassCapsule key={index} icon={added ? 'checkmark' : 'add'} prominent={added}
              text={t('{n}. gün · {weekday} {date}', { n: index + 1, weekday: weekday(addDays(start, index)), date: shortDate(addDays(start, index)) })}
              onPress={() => { if (!added) onPick(trip.id, index); }} />;
          })}</View>
        </View>;
      }) : <EmptyGlass icon="airplane-outline" title={t('Henüz gezin yok')} body={t('Bir gezi oluşturduğunda bu yer ilk durağın olacak.')}
        action={<GlassButton icon="add" title={t('Gezi oluştur')} onPress={onCreate} />} />}
      {trips.length ? <GlassButton icon="add" title={t('Yeni gezi oluştur')} onPress={onCreate} /> : null}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  reportPin: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF',
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  signalPin: { padding: 2, borderRadius: 6, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  mapAttribution: { position: 'absolute', maxWidth: '74%', alignItems: 'flex-start', gap: 2 },
  mapAttributionButton: { minHeight: 44, justifyContent: 'center' },
  mapAttributionPill: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', opacity: 0.85,
    borderRadius: 12, backgroundColor: '#FCFAFFCC' },
  mapAttributionCard: { minHeight: 44, justifyContent: 'center', backgroundColor: '#FCFAFFF7', paddingHorizontal: 11, paddingVertical: 5, borderRadius: 14 },
  mapAttributionText: { color: travel.muted, fontSize: 10, fontWeight: '700' },
  root: { flex: 1, backgroundColor: colors.mint },
  serviceOverlay: { position: 'absolute', left: spacing.sm, right: spacing.sm, zIndex: 30 },
  dockWrap: { position: 'absolute', alignItems: 'center', zIndex: 5 },
  pinWrap: { alignItems: 'center' },
  pinCheck: { position: 'absolute', top: 2, right: 0, width: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green, borderWidth: 1.5, borderColor: colors.onDark },
  cluster: { minWidth: 40, height: 40, paddingHorizontal: 8, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.greenDark, borderWidth: 3, borderColor: '#FFFFFFE6' },
  clusterLarge: { minWidth: 52, height: 52, borderRadius: 26 },
  clusterCount: { fontFamily: systemFont, color: colors.onDark, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  stopPin: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: colors.onDark },
  stopPinText: { color: colors.onDark, fontSize: 12, fontWeight: '800' },
  // ── HARİTA ARAYÜZÜ (2 Aralık 2026, sıfırdan; Apple Liquid Glass) ──
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  onDarkText: { color: colors.onDark },
  offscreen: { transform: [{ translateY: 1400 }] },
  // Üst
  top: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 3 },
  topFade: { position: 'absolute', top: 0, left: 0, right: 0 },
  routeTop: { width: '100%', maxWidth: 660, alignSelf: 'center', gap: 8 },
  routeSide: { maxWidth: SIDE_ROUTE_WIDTH, alignSelf: 'flex-start' },
  routeToolbar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  endpointsPill: { flex: 1, minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 15, paddingRight: 13, borderRadius: 23, borderCurve: 'continuous', boxShadow: '0px 4px 18px #25144321' },
  pillLines: { flex: 1, minWidth: 0 },
  pillFrom: { fontSize: 11.5, lineHeight: 15, fontWeight: '600', color: travel.muted },
  pillTo: { fontSize: 15, lineHeight: 19, fontWeight: '800', letterSpacing: -0.2, color: travel.ink },
  // Zemin rengi verme: düğmenin camı arkasındaki haritayı göremez, iOS 26'da düz beyaz daireye dönerdi.
  // Harita sayfası
  layersSheet: { position: 'absolute', zIndex: 6, borderRadius: 30, borderCurve: 'continuous', borderWidth: 1, borderColor: '#FFFFFFE8', boxShadow: '0px 10px 32px #25144326' },
  settingsTint: { ...StyleSheet.absoluteFill, borderRadius: 30, borderCurve: 'continuous' },
  layersHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, gap: 10 },
  settingsHeaderIcon: { width: 40, height: 40, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  layersTitle: { flex: 1, color: travel.ink, fontSize: 23, lineHeight: 28, fontWeight: '800', letterSpacing: -0.6 },
  settingsTabs: { flexDirection: 'row', alignItems: 'stretch', marginHorizontal: 14, marginBottom: 11, padding: 3, gap: 3,
    borderRadius: 23, backgroundColor: '#FFFFFEE6', borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  settingsTab: { flex: 1, minHeight: 47, alignItems: 'center', justifyContent: 'center', gap: 2,
    paddingHorizontal: 4, paddingVertical: 5, borderRadius: 19, borderCurve: 'continuous' },
  /** Şeridin içindeki seçim gölgesizdir: zemini zaten yüzüyor. */
  flat: { boxShadow: undefined },
  settingsTabText: { textAlign: 'center', color: travel.muted, fontSize: 12, fontWeight: '700' },
  settingsTabTextActive: { color: travel.pine, fontWeight: '800' },
  settingsScroll: { flexGrow: 0 },
  layersBody: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  settingsSectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 3 },
  layersSub: { fontSize: 16, fontWeight: '800', color: travel.ink },
  settingsCurrent: { flexShrink: 1, color: travel.pine, backgroundColor: travel.mint, fontSize: 12, fontWeight: '800',
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  layersAction: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  layersLink: { fontSize: 14, fontWeight: '700', color: travel.pine, paddingHorizontal: 4 },
  layersCredit: { fontSize: 11, lineHeight: 15, color: travel.muted, paddingHorizontal: 4 },
  viewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 1 },
  settingsAreaButton: { flexGrow: 1, flexBasis: 76, minHeight: 44, paddingHorizontal: 6, paddingVertical: 6, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 4, borderRadius: 17, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line, backgroundColor: '#FFFFFEE8' },
  settingsAreaText: { flexShrink: 1, textAlign: 'center', color: travel.pine, fontSize: 12, fontWeight: '700' },
  whiteGroup: { borderRadius: 18, backgroundColor: '#FFFFFFE6', overflow: 'hidden' },
  settingsGroup: { borderRadius: 22, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line,
    overflow: 'hidden', backgroundColor: '#FFFFFFDA' },
  settingsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 11, paddingVertical: 8 },
  settingsRowIcon: { width: 35, height: 35, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  settingsRowTitle: { color: travel.ink, fontSize: 15, fontWeight: '800' },
  settingsRowText: { color: travel.muted, fontSize: 12, lineHeight: 16, marginTop: 2 },
  settingsRowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  settingsDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  offlineArea: { flexDirection: 'row', alignItems: 'center', paddingRight: 7, gap: 4 },
  offlineAreaHit: { flex: 1, minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 9, paddingVertical: 6 },
  rowRemove: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  offlineCard: { padding: 12, gap: 10, backgroundColor: '#FFFFFFDA', borderRadius: 22, borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line },
  offlineHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  offlineIcon: { width: 43, height: 43, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  offlineTitle: { fontSize: 17, fontWeight: '800', lineHeight: 22, color: travel.ink },
  offlineCopy: { fontSize: 13, lineHeight: 18, color: travel.muted },
  legend: { gap: 6, paddingHorizontal: 8, paddingTop: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendLine: { width: 28, height: 4, borderRadius: 2 },
  legendDashed: { opacity: 0.75 },
  legendText: { fontSize: 12, color: colors.ink, fontWeight: '600' },
  legendNote: { fontSize: 12, color: colors.muted, paddingHorizontal: 8 },
  // Alt
  bottom: { position: 'absolute', left: 0, right: 0, zIndex: 2, gap: 8 },
  sheetCard: { marginHorizontal: 8, borderRadius: 30, overflow: 'hidden' },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
  cardSub: { fontSize: 14, color: colors.muted, marginTop: 1 },
  placeCardSurface: { borderWidth: 1, borderColor: '#FFFFFF9E', borderCurve: 'continuous' },
  fixBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13 },
  pinCard: { padding: 14, gap: 13 },
  cityBar: { width: '100%', maxWidth: 660, alignSelf: 'center', marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 7,
    padding: 5, paddingLeft: 8, borderRadius: 26, borderCurve: 'continuous', boxShadow: '0px 4px 18px #25144321' },
  cityBadge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  cityTitle: { color: travel.ink, fontSize: 17, fontWeight: '800' },
  citySubtitle: { color: travel.muted, fontSize: 13 },
  cityFood: { width: 44, paddingHorizontal: 0, justifyContent: 'center' },
  foodEntry: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 20, backgroundColor: '#FBEFE6', marginBottom: 12 },
  foodEntryIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#B4462B' },
  foodEntryTitle: { color: '#7A3E2A', fontSize: 15, fontWeight: '800' },
  foodEntryText: { color: '#7A3E2A', fontSize: 13, opacity: 0.8, marginTop: 1 },
  cityStays: { minHeight: 44, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 22, borderCurve: 'continuous', boxShadow: undefined },
  cityStaysText: { flexShrink: 1, color: travel.pine, fontSize: 13, fontWeight: '800' },
  spotPin: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: colors.onDark },
  spotRow: { flexDirection: 'row', gap: 8 },
  spotChip: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8,
    borderRadius: 22, borderCurve: 'continuous', backgroundColor: travel.mint },
  spotChipText: { color: travel.pine, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  spotForget: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  spotForgetText: { color: travel.muted, fontSize: 14, fontWeight: '600' },
  // İç boşluk: arama sayfasında yuvarlak kutunun içinde duruyor, kenarlardan taşıyordu (11 Aralık).
  spotHint: { color: travel.muted, fontSize: 13, lineHeight: 18, paddingHorizontal: 16, paddingVertical: 11 },
  pinHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pinBadge: { width: 42, height: 42, borderRadius: 15, backgroundColor: travel.mint, alignItems: 'center', justifyContent: 'center' },
  pinTitle: { color: travel.ink, fontSize: 17, fontWeight: '800', lineHeight: 22 },
  pinSubtitle: { color: travel.muted, fontSize: 13, lineHeight: 18, marginTop: 3 },
  pinActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pinAction: { flexGrow: 1, flexBasis: '34%', minWidth: 96, paddingHorizontal: 8 },
  cardButton: { minHeight: 52, borderRadius: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 16 },
  cardButtonGlass: { minHeight: 52, borderRadius: 26 },
  cardButtonHit: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 16 },
  cardButtonText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  // Yer şeridi
  mini: { width: CARD_WIDTH, height: CARD_HEIGHT, marginHorizontal: CARD_GAP / 2, flexDirection: 'row', borderRadius: 24,
    borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line },
  miniFocused: { borderColor: travel.accent, borderWidth: 1.5 },
  miniSponsored: { borderColor: '#E9A273', borderWidth: 1.5 },
  miniPhoto: { width: 98, alignSelf: 'stretch', overflow: 'hidden' },
  miniBody: { flex: 1, minWidth: 0, justifyContent: 'center', paddingLeft: 12, paddingRight: 11, gap: 3 },
  miniTop: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 17 },
  miniEyebrow: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '700', color: travel.accent },
  miniEyebrowAd: { color: '#B4540F' },
  miniTitle: { fontSize: 16, lineHeight: 20, fontWeight: '800', letterSpacing: -0.25, color: travel.ink },
  miniMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniDistanceText: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '600', color: travel.muted, fontVariant: ['tabular-nums'] },
  miniHidden: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 7, backgroundColor: '#FBE9DC' },
  miniHiddenText: { fontSize: 10.5, lineHeight: 14, fontWeight: '700', color: '#B4540F' },
  sponsorInvite: { minHeight: 36, justifyContent: 'center' },
  // Yer sayfası
  grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: '#3C3C434D', marginTop: 8, marginBottom: 6 },
  detailCard: { backgroundColor: travel.surface, borderColor: travel.line, boxShadow: '0px 10px 28px #1C10352B' },
  detailScroll: { flexGrow: 0 },
  detailBody: { padding: 14, gap: 12 },
  detailHead: { flexDirection: 'row', gap: 13, paddingRight: 34 },
  detailThumb: { width: 94, minHeight: 104, borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  detailPhoto: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  detailCopy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 4 },
  detailKind: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  detailType: { flexShrink: 1, fontSize: 13, lineHeight: 17, fontWeight: '700', color: travel.accent },
  detailClose: { position: 'absolute', top: 12, right: 12, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  placeTools: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  detailTitle: { fontSize: 21, lineHeight: 25, fontWeight: '800', letterSpacing: -0.5, color: travel.ink },
  detailSub: { fontSize: 13, lineHeight: 18, color: travel.muted, fontWeight: '600', fontVariant: ['tabular-nums'] },
  detailAbout: { fontSize: 14, lineHeight: 20, color: travel.ink },
  detailCreditText: { color: travel.muted, fontSize: 10, lineHeight: 14 },
  detailActions: { flexDirection: 'row', gap: 7 },
  detailAction: { flex: 1, minWidth: 0, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 3, borderRadius: 19, borderCurve: 'continuous' },
  detailActionPrimary: { flex: 1.55 },
  detailActionText: { fontSize: 12, lineHeight: 15, fontWeight: '700', color: travel.pine },
  detailActionTextOn: { color: travel.inverse },
  detailOptions: { gap: 10, paddingTop: 3, paddingBottom: 4 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tile: { flex: 1, minWidth: 70, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 6,
    borderRadius: 17, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  tileSelected: { backgroundColor: travel.mint, borderColor: '#CDB8EC' },
  tileText: { fontSize: 12, fontWeight: '700', textAlign: 'center', color: travel.ink },
  detailText: { fontSize: 15, lineHeight: 22, color: travel.ink },
  placeMenu: { borderRadius: 19, borderWidth: 1, borderColor: travel.line, overflow: 'hidden' },
  verify: { fontSize: 12, color: colors.muted, fontStyle: 'italic', paddingHorizontal: 4 },
  // Rota paneli
  routePanel: { alignSelf: 'center', marginHorizontal: 0, borderRadius: 28, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#FFFFFFE9', backgroundColor: '#F8F3FE' },
  routePanelHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 13, paddingBottom: 6, gap: 10 },
  routeGrabber: { position: 'absolute', top: 6, left: '50%', marginLeft: -16,
    width: 32, height: 4, borderRadius: 2, backgroundColor: '#A799BC' },
  panelHead: { flex: 1, minWidth: 0, minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  panelTitle: { fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.6, color: travel.ink },
  duration: { fontFamily: systemFont, color: travel.ink, fontWeight: '800', fontSize: 30, lineHeight: 35, letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  durationRow: { flexDirection: 'row', alignItems: 'baseline', gap: 9 },
  durationSide: { fontSize: 17, fontWeight: '700', color: travel.muted, fontVariant: ['tabular-nums'] },
  routeTabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  routeTab: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  routeTabText: { fontSize: 14.5, fontWeight: '700', color: travel.muted },
  routeTabTextOn: { color: travel.pine, fontWeight: '800' },
  routeTabMark: { position: 'absolute', bottom: 0, height: 3, width: 34, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  routeTabMarkOn: { backgroundColor: travel.pine },
  optionChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionChip: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, borderRadius: 20, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  optionChipOn: { backgroundColor: travel.mint, borderColor: '#BCA5E7' },
  optionChipText: { fontSize: 14, fontWeight: '700', color: travel.muted },
  optionChipTextOn: { color: travel.pine },
  routeFooterGap: { height: 10 },
  steps: { overflow: 'hidden' },
  routePanelSub: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  panelBody: { paddingHorizontal: 14, paddingTop: 3, paddingBottom: 9, gap: 11 },
  routeGroup: { borderRadius: 20, backgroundColor: '#FFFFFFD9', borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line, overflow: 'hidden' },
  segment: { flexDirection: 'row', padding: 3, gap: 3, borderRadius: 23, backgroundColor: '#FFFDFDFC', borderWidth: 1, borderColor: travel.line },
  segmentItem: { flex: 1, minHeight: 48, borderRadius: 19, alignItems: 'center', justifyContent: 'center', gap: 3 },
  segmentText: { fontSize: 12, fontWeight: '600', color: travel.muted },
  segmentTextSelected: { color: travel.pine, fontWeight: '800' },
  routeAccent: { color: travel.pine },
  routeFooter: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 12, gap: 7 },
  routeError: { color: '#922C48', fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
  routeErrorColor: { color: '#922C48' },
  routeActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  routeNote: { color: travel.muted, fontSize: 13, lineHeight: 17, textAlign: 'center', marginTop: 7 },
  routeStart: { flex: 1, minWidth: 0, minHeight: 50, borderRadius: 25, paddingHorizontal: 12 },
  routeMoreToggle: { width: 50, height: 50, borderRadius: 25, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  routeMoreActions: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 18, borderCurve: 'continuous', backgroundColor: '#FFFFFFAC' },
  routeMoreAction: { flex: 1, minHeight: 50, minWidth: 44, alignItems: 'center', justifyContent: 'center', gap: 3 },
  routeMoreLabel: { color: travel.pine, fontSize: 12, fontWeight: '700' },
  smallIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  textAction: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 4 },
  routeLink: { color: travel.pine, fontWeight: '700', fontSize: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, paddingHorizontal: 4 },
  sectionLabel: { fontSize: 16, fontWeight: '800', color: travel.ink },
  serviceTabs: { gap: 8, paddingVertical: 2 },
  serviceTab: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12,
    borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line, backgroundColor: travel.surface },
  serviceTabActive: { backgroundColor: travel.mint, borderColor: '#BCA5E7' },
  serviceTabText: { fontSize: 13, fontWeight: '700', color: travel.muted },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingLeft: 14 },
  stepIcon: { width: 30, height: 30, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 10, backgroundColor: travel.mint },
  stepBody: { flex: 1, paddingVertical: 10, paddingRight: 14, gap: 2 },
  stepDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  stepText: { color: travel.ink, fontSize: 15, lineHeight: 20 },
  stepMeta: { color: travel.muted, fontSize: 12 },
  note: { fontSize: 13, lineHeight: 18, color: travel.muted, paddingHorizontal: 4 },
  routeCredit: { color: travel.muted, fontSize: 11, paddingHorizontal: 4 },
  error: { fontSize: 14, lineHeight: 20, color: colors.coral },
  link: { color: colors.green, fontWeight: '700', fontSize: 15 },
  credit: { color: colors.muted, fontSize: 11, paddingHorizontal: 4 },
  // Geziye ekle
  tripList: { gap: 12, paddingBottom: 12 },
  tripCard: { borderRadius: 20, backgroundColor: '#FFFFFF', padding: 14, gap: 12 },
  tripHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tripDot: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tripDays: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});

/**
 * Keşif başlığı + tarama göstergesi (Corner'ın "harita hazırlanıyor" kalıbı, 60fps.design): tek, donuk bir "taranıyor"
 * yazısı yerine sırayla neye bakıldığını ve o ana kadar bulunan yer sayısını gösterir; bitince kısa bir "N yer bulundu"
 * onayı. Adım sayacı burada tutulur ki her adımda bütün harita ekranı yeniden çizilmesin.
 */
const MemoExploreHeader = memo(MapExploreHeader) as typeof MapExploreHeader;
const scanMessages = ['Çevre taranıyor', 'Tarihî yerler aranıyor', 'Müzeler ve manzaralar', 'Saklı köşelere bakılıyor', 'Canlı kaynaklar bekleniyor'];
function ScanStatusHeader<T extends string>({ scanning, loadStatus, zoomedOut, markerCount, visibleCount, notice, hotelStatus, regionLabel, ...header }:
  Omit<ComponentProps<typeof MapExploreHeader<T>>, 'status' | 'statusActive' | 'busy' | 'failed'> & {
    regionLabel: string; scanning: boolean; loadStatus: string; zoomedOut: boolean; markerCount: number; visibleCount: number; notice: string;
    /** Otel kipinde başlık satırı (yer sayısı yerine). */
    hotelStatus?: string;
  }) {
  const [scanStep, setScanStep] = useState(0);
  const [foundFlash, setFoundFlash] = useState<number | null>(null);
  const wasScanning = useRef(false);
  const markerCountRef = useRef(markerCount);
  markerCountRef.current = markerCount;
  useEffect(() => {
    if (!scanning) { setScanStep(0); return; }
    const timer = setInterval(() => setScanStep((step) => step + 1), 1300);
    return () => clearInterval(timer);
  }, [scanning]);
  useEffect(() => {
    if (scanning) { wasScanning.current = true; setFoundFlash(null); return; }
    if (!wasScanning.current) return;
    wasScanning.current = false;
    if (loadStatus !== 'idle' || !markerCountRef.current) return;
    setFoundFlash(markerCountRef.current);
    haptics.selection();
    const timer = setTimeout(() => setFoundFlash(null), 1800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning]);
  const status = hotelStatus ? hotelStatus : zoomedOut ? t('Yerleri görmek için yakınlaş')
    : loadStatus === 'loading' ? t(scanMessages[Math.min(scanStep, scanMessages.length - 1)]) + '…'
      + (markerCount ? ' · ' + tn('{n} yer', markerCount) : '')
      : loadStatus === 'error' ? t('Yerler yüklenemedi')
        : foundFlash ? tn('{n} yer bulundu', foundFlash)
          : tArea(regionLabel) + ' · ' + (visibleCount ? tn('{n} yer bu alanda', visibleCount) : t('Henüz yer yok'));
  // Başlık yalnız içeriği değişince çizilir (cam katmanları pahalı, 9 Aralık ölçümü ~30 ms): geri çağırmalar sabit,
  // her zaman en güncel işlevi çağırır.
  const latest = useRef(header);
  latest.current = header;
  const callbacks = useMemo(() => ({
    onLens: (value: T) => latest.current.onLens(value), onRetry: () => latest.current.onRetry(), onSearch: () => latest.current.onSearch(),
    onRoute: () => latest.current.onRoute(), onHotels: () => latest.current.onHotels?.(),
  }), []);
  // Geçici durumlar ve yer sayısı aynı satırda kalır; harita konumu durum değişiminde oynamaz.
  const active = Boolean(notice) || (!hotelStatus && ((!zoomedOut && (loadStatus === 'loading' || loadStatus === 'error')) || Boolean(foundFlash)));
  return <MemoExploreHeader {...header} {...callbacks} status={notice || status} statusActive={active} failed={!zoomedOut && loadStatus === 'error'}
    busy={hotelStatus ? hotelStatus === 'Oteller aranıyor…' : scanning && !notice} />;
}
