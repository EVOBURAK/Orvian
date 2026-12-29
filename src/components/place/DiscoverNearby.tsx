import { ListReturn, type ListReturnHandle } from './ListReturn';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { type ComponentRef, type ReactNode, memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Modal } from '../Modal';
import { Pressable } from '../Pressable';
import { normalizeSearch } from '../../data/searchCatalog';
import { CartoonIcon, type CartoonIconName } from '../CartoonIcon';
import { cartoonPlaceIcon } from '../../data/cartoonPlaceIcon';
import { useReduceMotion } from '../motion';
import { TravelCanvas, journal as j } from '../TravelCanvas';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getBundledNearbyPhoto } from '../../data/placeGalleryPhotos';
import type { Place } from '../../data/places';
import { haptics } from '../../services/haptics';
import { formatDistance } from '../../i18n/routeUnits';
import { peekPlacePhoto } from '../../services/placePhotography';
import { PhotoCredit } from '../PhotoCredit';
import { TravelButton, TravelIconButton, TravelMaterial } from '../TravelUI';
import { usePlacePhoto } from '../usePlacePhoto';

import { t, tArea, tn, tx, currentLocale, tType } from '../../i18n';
export type NearbyFilter = 'forYou' | 'popular' | 'museums' | 'history' | 'views' | 'nature' | 'hidden';

type RankedPlace = { place: Place; distance: number };

type Props = {
  ranked: readonly RankedPlace[];
  title: string;
  activeFilter: NearbyFilter | 'saved';
  visible: boolean; onClose: () => void; onDismiss: () => void; children?: ReactNode;
  onFilter: (filter: NearbyFilter) => void;
  loading?: boolean;
  error?: boolean;
  showDistance?: boolean;
  loadPhotos: boolean;
  savedIds: ReadonlySet<string>;
  visitedIds?: ReadonlySet<string>;
  onOpen: (place: Place) => void;
  onSave: (place: Place) => void;
  onMap: () => void;
  onPlan?: () => void;
  onRetry: () => void;
};

const filters: {id: NearbyFilter; title: string; icon: CartoonIconName}[] = [
  {id:'forYou',title:'Tümü',icon:'compass'}, {id:'popular',title:'Popüler',icon:'spark'},
  {id:'history',title:'Tarih',icon:'temple'}, {id:'nature',title:'Doğa',icon:'mountain'},
  {id:'museums',title:'Müze',icon:'museum'}, {id:'views',title:'Manzara',icon:'viewpoint'},
  {id:'hidden',title:'Az bilinen',icon:'search'},
];

export function DiscoverNearby(props:Props) {
  const reduce = useReduceMotion();
  return <Modal visible={props.visible} animationType={reduce ? 'none':'slide'} onDismiss={props.onDismiss}
    onRequestClose={props.onClose} presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent>
    {props.visible && <Explorer {...props}/>}
  </Modal>;
}

function Themes({active,onChange}:{active:NearbyFilter; onChange:Props['onFilter']}) {
  const rail = useRef<ComponentRef<typeof ScrollView>>(null);
  const centers = useRef<Partial<Record<NearbyFilter,number>>>({});
  const [width,measure] = useState(0);
  const [total,measureTotal] = useState(0);
  useEffect(()=>{
    const frame = requestAnimationFrame(()=>{
      const mid = centers.current[active] ?? 0;
      rail.current?.scrollTo({x:Math.max(0,mid-width/2),animated:false});
    });
    return ()=>cancelAnimationFrame(frame);
  },[width,total,active]);
  return <ScrollView ref={rail} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist"
    style={styles.rail} contentContainerStyle={styles.filters} keyboardShouldPersistTaps="handled"
    onLayout={e=>measure(e.nativeEvent.layout.width)} onContentSizeChange={measureTotal}>
    {filters.map(({id,title,icon})=>{
      const selected = active===id;
      return <Pressable key={id} accessibilityRole="tab" accessibilityState={{selected}}
        onLayout={({nativeEvent:{layout}})=>{centers.current[id]=layout.x+layout.width/2;}}
        onPress={()=>{Keyboard.dismiss();haptics.selection();onChange(id);}}
        style={({pressed})=>[styles.filter,selected && styles.selected,pressed && styles.pressed]}>
        <CartoonIcon name={icon} size={26}/>
        <Text style={[styles.filterText,selected && styles.white]}>{t(title)}</Text>
      </Pressable>;
    })}
  </ScrollView>;
}

function Explorer({ranked,title,activeFilter,onFilter,loading,error,showDistance=true,loadPhotos,savedIds,visitedIds,
  onOpen,onSave,onClose,onMap,onPlan,onRetry,children}:Props) {
  const {width,fontScale,height}=useWindowDimensions();
  const {top,bottom,left,right}=useSafeAreaInsets();
  const [query,setQuery]=useState('');
  const savedOnly=activeFilter==='saved';
  const compact = width-left-right < 390 || fontScale > 1.2;
  const short = height - top - bottom < 490;
  const columns=width-left-right>=710 && fontScale<1.4 ? 2:1;
  const search = useDeferredValue(normalizeSearch(query.trim()));
  const list = useRef<FlatList<RankedPlace>>(null);
  const returnButton = useRef<ListReturnHandle>(null);
  const reduceMotion = useReduceMotion();
  const goToStart = () => {
    Keyboard.dismiss();
    haptics.selection();
    list.current?.scrollToOffset({offset: 0, animated: !reduceMotion});
  };
  const rows = useMemo(()=>{
    if(!search) return ranked;
    const words=search.split(/\s+/);
    return ranked.filter(({place})=>{
      const key=normalizeSearch([place.name,place.district,place.region,place.category,place.typeLabel,place.typeLabel&&tType(place.typeLabel)].join(' '));
      return words.every(word=>key.includes(word));
    });
  },[ranked,search]);
  const featured=useMemo(()=>{
    if (search || !rows.length || savedOnly) return undefined;
    const candidates = rows.slice(0,24);
    // Prefer a recent photograph to an archive scan without inventing a photo for the place.
    return candidates.find(({place})=>{
      const picture=getBundledNearbyPhoto(place);
      return place.photoUri || (picture?.source && !picture.archival);
    }) ?? candidates.find(({place})=>getBundledNearbyPhoto(place)?.source)
      ?? candidates.find(({place})=>peekPlacePhoto(place)?.source);
  },[rows,search,savedOnly]);
  const others=useMemo(()=>featured ? rows.filter(r=>r.place.id!==featured.place.id) : rows,[featured,rows]);
  useEffect(()=>{list.current?.scrollToOffset({offset:0,animated:false});},[title,search,activeFilter]);
  const tile=(item:RankedPlace,hero=false)=><PlaceTile key={item.place.id} item={item} hero={hero}
    saved={savedIds.has(item.place.id)} visited={!!visitedIds?.has(item.place.id)}
    showDistance={showDistance} load={loadPhotos} onOpen={onOpen} onSave={onSave}/>;
  const bigHeader = savedOnly ? 'Kaydedilenler' : 'Yerleri keşfet';
  const edge=Math.max(bottom,9);
  return <KeyboardAvoidingView style={{flex:1,backgroundColor:'#F4F1FB'}} behavior={Platform.OS==='ios'?'padding':undefined}>
    <TravelCanvas/>
    <View style={{flex:1,marginLeft:left,marginRight:right,paddingTop:top+5}}>
      <View style={styles.canvas}>
        <View style={[styles.head,short && {minHeight:44,marginBottom:3}]}>
          <Text accessibilityRole="header" style={[styles.heading, compact && {fontSize:29}]}>{t(bigHeader)}</Text>
          {rows.length > 5 && <ListReturn key={JSON.stringify([title,activeFilter,search])}
            ref={returnButton} onPress={goToStart}/>}
          <TravelIconButton floating icon="close" label={t('Kapat')} color={j.ink} onPress={onClose}/>
        </View>
        <View style={styles.search}>
          <View style={styles.city}>
            <Ionicons name="location" size={17} color={j.accent}/>
            <Text numberOfLines={1} style={styles.cityText}>{tx(title)}</Text>
          </View>
          <Ionicons name="search" size={19} color={j.muted}/>
          <TextInput value={query} onChangeText={setQuery}
            accessibilityLabel={t('Yer ara')} placeholder={t(compact?'Yer ara':'Yer veya ilçe ara')}
            placeholderTextColor={j.muted} autoCorrect={false} returnKeyType="search" style={styles.field}/>
          {!!query && <Pressable accessibilityRole="button" accessibilityLabel={t('Arama metnini temizle')} style={styles.clear} onPress={()=>setQuery('')}>
            <Ionicons name="close-circle" size={20} color={j.muted}/>
          </Pressable>}
        </View>
        <>
          {!savedOnly && !short && <Themes active={activeFilter} onChange={onFilter}/>}
          <FlatList ref={list} key={columns}
            onScroll={event=>returnButton.current?.scroll(event.nativeEvent)} scrollEventThrottle={64}
            data={others} numColumns={columns} keyExtractor={r=>r.place.id}
            columnWrapperStyle={columns===2?{gap:12}:undefined} contentContainerStyle={[styles.list,{paddingBottom:edge+(query.trim()?14:80)}]}
            style={{flex:1}} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag" initialNumToRender={6} windowSize={5} maxToRenderPerBatch={6}
            ListHeaderComponent={<>
              {short && !savedOnly && <Themes active={activeFilter} onChange={onFilter}/>}
              {featured && tile(featured,true)}
              <View style={styles.summary}>
                <Text accessibilityRole="header" style={styles.subhead}>{search?t('Arama sonuçları'):savedOnly?tx(title):activeFilter==='forYou'?t('Tüm yerler'):t(filters.find(f=>f.id===activeFilter)?.title ?? 'Yerler')}</Text>
                {loading && <ActivityIndicator size="small" color={j.accent}/>}
                <Text accessibilityLiveRegion="polite" style={styles.count}>{tn('{n} yer',rows.length)}</Text>
              </View>
            </>}
            renderItem={({item})=><View style={{flex:1}}>{tile(item)}</View>}
            ListEmptyComponent={featured?undefined:<View style={styles.blank}>
              <CartoonIcon name={savedOnly?'bookmark':'search'} size={62}/>
              <Text style={styles.empty}>{t(loading?'Yakındaki yerler aranıyor':search?'Sonuç bulunamadı':error?'Yerler yüklenemedi':
                savedOnly?'Bu bölgede kaydettiğin yer yok':'Bu kategoride yer bulunamadı')}</Text>
              {!loading && (search || error || activeFilter!=='forYou' && !savedOnly) &&
                <TravelButton secondary title={t(search?'Aramayı temizle':error?'Tekrar dene':'Tümü')}
                  onPress={()=>search?setQuery(''):error?onRetry():onFilter('forYou')}/>}
            </View>}/>
          {/* Çubuk listenin üstünde yüzer: kartlar camın altından ekranın dibine kadar kayar. */}
          {!query.trim() && <View style={[styles.dock,{bottom:edge}]}>
            <TravelMaterial radius={30} floating/>
            <Pressable onPress={onMap} accessibilityRole="button" style={({pressed})=>[styles.action,pressed&&styles.pressed]}>
              <Ionicons name="map-outline" size={21} color={j.accent}/>
              <Text style={styles.actionText}>{t('Haritada gör')}</Text>
            </Pressable>
            {!savedOnly && onPlan && <Pressable onPress={onPlan} accessibilityRole="button"
              style={({pressed})=>[styles.action,styles.selected,pressed&&styles.pressed]}>
              <Ionicons name="git-network-outline" size={20} color="white"/>
              <Text style={[styles.actionText,styles.white]}>{t('Rota planla')}</Text>
            </Pressable>}
          </View>}
        </>
      </View>
    </View>
    {children}
  </KeyboardAvoidingView>;
}

function getRating(place: Place) {
  const parsed = place.details?.rating?.match(/^([1-5](?:[.,]\d+)?)\s*★/);
  if (!parsed) return undefined;
  const rating = Number(parsed[1].replace(',', '.'));
  return rating >= 1 && rating <= 5 ? rating.toLocaleString(currentLocale(), { maximumFractionDigits: 1 }) : undefined;
}


type TileProps = Pick<Props,'onOpen'|'onSave'> & {
  item:RankedPlace; hero:boolean; saved:boolean; visited:boolean; showDistance:boolean; load:boolean;
};

const PlaceTile = memo(function PlaceTile({item:{place,distance},hero,saved,visited,showDistance,load,onOpen,onSave}:TileProps){
  const {source,credit} = usePlacePhoto(place,load);
  const [failed,setFailed]=useState<string>();
  const [attribution,expand]=useState(false);
  const uri=source ? Image.resolveAssetSource(source)?.uri : undefined;
  const photo=source && uri && failed!==uri;
  const range=showDistance && Number.isFinite(distance) ? formatDistance(distance):undefined;
  const tag=tType(place.typeLabel || place.category);
  const rating=getRating(place);
  const district=tArea((place.district || place.region || '').replace(/ Province$/i,''));
  const label=[place.name,district,tag,range,rating && rating+' · Google',visited && t('Gidildi')].filter(Boolean).join(', ');
  const bookmark=<Pressable accessibilityRole="button" accessibilityState={{selected:saved}}
    accessibilityLabel={place.name+', '+t(saved?'Kayıttan çıkar':'Kaydet')}
    style={({pressed})=>[styles.book,hero && styles.floating,pressed&&styles.pressed]}
    onPress={()=>{haptics.selection();onSave(place);}}>
    <Ionicons name={saved?'bookmark':'bookmark-outline'} size={21} color={saved?j.accent:j.ink}/>
  </Pressable>;
  const art=photo?<Image source={source} style={styles.fill} accessible={false} onError={()=>setFailed(uri)}/>
    : <LinearGradient colors={place.category==='Doğa'?['#D7F3E6','#EDFAF0']:['#F5E8DA','#EFE5FF']}
        start={{x:0,y:0}} end={{x:1,y:1}} style={[styles.placeholder,hero&&styles.heroArt]}>
      <CartoonIcon name={cartoonPlaceIcon(place)} size={hero?92:52}/>
    </LinearGradient>;
  const info=photo && credit && <Pressable accessibilityRole="button" accessibilityLabel={t('Fotoğraf kaynakları')}
    accessibilityState={{expanded:attribution}} hitSlop={4} onPress={()=>expand(v=>!v)}
    style={hero?styles.heroInfo:styles.info}>
    <Ionicons name="information-circle-outline" size={hero?23:16} color="white"/>
  </Pressable>;
  const attributionRow=photo && credit && attribution && <View style={styles.credit}><PhotoCredit photo={credit} showSubject/></View>;
  if(hero) return <View style={styles.feature}>
    <View style={styles.hero}>
      <View style={StyleSheet.absoluteFill}>{art}</View>
      {photo && <LinearGradient pointerEvents="none" colors={['#140E2D00','#100B2550','#100B25E6']} locations={[0,.43,1]} style={StyleSheet.absoluteFill}/>}
      <Pressable accessibilityRole="button" accessibilityLabel={tx(label)} onPress={()=>{Keyboard.dismiss();onOpen(place);}}
        style={({pressed})=>[styles.heroTap,pressed && styles.pressed]}>
        <View style={styles.badge}>
          <Ionicons name={rating?'star':visited?'checkmark-circle':'sparkles'} size={15} color={j.accent}/>
          <Text style={styles.badgeText}>{rating?rating+' · Google':visited?t('Gidildi'):place.details?.unesco?'UNESCO':t('Öne çıkan')}</Text>
        </View>
        <View style={[styles.featureCopy,!photo&&styles.illustratedCopy]}>
          <Text style={[styles.heroTitle,!photo&&styles.illustratedTitle]} numberOfLines={photo?2:3}>{tx(place.name)}</Text>
          <Text style={[styles.detail,!photo&&{color:j.muted}]} numberOfLines={2}><Ionicons name="location-outline" size={14} color={photo?"white":j.accent}/> {[district,tag,range].filter(Boolean).join('  ·  ')}</Text>
        </View>
      </Pressable>
      {bookmark}{info}
    </View>
    {attributionRow}
  </View>;
  return <View style={styles.card}>
    <View style={styles.row}>
      <Pressable accessibilityLabel={tx(label)} accessibilityRole="button" onPress={()=>{Keyboard.dismiss();onOpen(place);}}
        style={({pressed})=>[styles.cell,pressed&&styles.pressed]}>
        <View style={styles.thumb}>{art}</View>
        <View style={styles.copy}>
          <Text style={styles.name}>{tx(place.name)}</Text>
          <Text style={styles.category} numberOfLines={2}>{[tag,district].filter(Boolean).join(' · ')}</Text>
          {(range || rating || visited) && <View style={styles.metadata}>
            {range && <Text style={styles.range}><Ionicons name="navigate" size={12}/> {range}</Text>}
            {rating && <Text style={styles.range}>★ {rating} · Google</Text>}
            {visited && <Text style={styles.range}>✓ {t('Gidildi')}</Text>}
          </View>}
        </View>
      </Pressable>
      {info}{bookmark}
    </View>
    {attributionRow}
  </View>;
});

const styles=StyleSheet.create({
  canvas:{alignSelf:'center',flex:1,width:'100%',maxWidth:924},
  head:{paddingHorizontal:17,flexDirection:'row',gap:10,alignItems:'center',minHeight:55,marginBottom:8},
  heading:{flex:1,color:j.ink,fontSize:33,fontWeight:'900',letterSpacing:-1.25},
  search:{flexDirection:'row',gap:7,alignItems:'center',marginHorizontal:16,paddingHorizontal:10,minHeight:54,borderRadius:27,
    backgroundColor:j.paper,borderWidth:1,borderColor:'white',boxShadow:'0 5px 15px #4434700B'},
  city:{maxWidth:'48%',minHeight:44,borderRadius:22,paddingHorizontal:8,marginLeft:-5,flexDirection:'row',alignItems:'center',gap:4,backgroundColor:j.mist},
  cityText:{fontSize:14,color:j.accent,fontWeight:'800',flexShrink:1},
  field:{flex:1,minHeight:46,minWidth:0,padding:0,fontSize:15,color:j.ink},
  clear:{width:38,height:44,justifyContent:'center',alignItems:'center'},
  rail:{flexGrow:0,flexShrink:0,marginTop:10},
  filters:{paddingHorizontal:16,gap:7,alignItems:'center'},
  filter:{minHeight:46,borderRadius:18,flexDirection:'row',backgroundColor:'#FFFFFFD9',alignItems:'center',gap:5,paddingLeft:9,paddingRight:13},
  selected:{backgroundColor:j.accent},
  white:{color:'white'},
  filterText:{color:j.ink,fontWeight:'700',fontSize:14},
  list:{paddingHorizontal:16,paddingTop:14,paddingBottom:18,gap:10},
  summary:{flexDirection:'row',alignItems:'center',gap:9,marginTop:4,minHeight:32},
  subhead:{flex:1,fontWeight:'900',color:j.ink,fontSize:21,letterSpacing:-.6},
  count:{color:j.muted,fontSize:14,fontWeight:'600'},
  feature:{gap:4,marginBottom:12},
  hero:{backgroundColor:j.mist,borderRadius:28,borderCurve:'continuous',overflow:'hidden'},
  heroTap:{justifyContent:'space-between',alignItems:'flex-start',minHeight:198,padding:16,gap:40},
  badge:{flexDirection:'row',gap:5,alignItems:'center',backgroundColor:'#FFFDF5F2',paddingHorizontal:11,paddingVertical:7,borderRadius:17,maxWidth:'80%'},
  badgeText:{fontWeight:'800',fontSize:12,color:j.ink,flexShrink:1},
  featureCopy:{gap:4,paddingRight:29},
  heroArt:{alignItems:'flex-end',paddingRight:14,paddingTop:32},
  illustratedCopy:{alignSelf:'stretch',paddingRight:98},
  illustratedTitle:{color:j.ink,fontSize:23},
  heroTitle:{color:'white',fontWeight:'900',fontSize:26,letterSpacing:-.65},
  detail:{fontSize:13,color:'#FFFFFF',fontWeight:'600'},
  card:{backgroundColor:'#FFFFFFEF',borderRadius:23,borderCurve:'continuous',borderWidth:1,borderColor:'#FFFFFF',padding:7},
  row:{flexDirection:'row',alignItems:'center'},
  cell:{flex:1,flexDirection:'row',alignItems:'center',gap:12},
  thumb:{borderRadius:17,overflow:'hidden',width:80,height:82,backgroundColor:j.mist},
  fill:{width:'100%',height:'100%'},
  placeholder:{flex:1,alignItems:'center',justifyContent:'center'},
  copy:{flex:1,gap:4,paddingVertical:4},
  name:{color:j.ink,fontSize:16,fontWeight:'800',letterSpacing:-.25,flexShrink:1},
  category:{fontSize:13,color:j.muted,lineHeight:18},
  metadata:{flexDirection:'row',flexWrap:'wrap',gap:7},
  range:{color:j.accent,fontSize:12,fontWeight:'700'},
  book:{alignSelf:'flex-start',height:44,width:44,borderRadius:22,alignItems:'center',justifyContent:'center'},
  floating:{position:'absolute',top:11,right:12,backgroundColor:'#FFFEFFF0'},
  info:{position:'absolute',left:1,bottom:1,width:29,height:29,borderRadius:15,backgroundColor:'#1E173298',alignItems:'center',justifyContent:'center'},
  heroInfo:{position:'absolute',right:6,bottom:5,alignItems:'center',justifyContent:'center',width:44,height:44},
  credit:{paddingHorizontal:10,paddingVertical:6},
  dock:{position:'absolute',left:14,right:14,flexDirection:'row',alignItems:'center',gap:6,borderRadius:30,borderCurve:'continuous',padding:5,boxShadow:'0px 6px 22px #38266126'},
  action:{flex:1,minHeight:50,paddingVertical:8,paddingHorizontal:6,borderRadius:26,alignItems:'center',justifyContent:'center',gap:6,flexDirection:'row'},
  actionText:{color:j.accent,fontSize:15,fontWeight:'800',textAlign:'center',flexShrink:1},
  blank:{padding:22,gap:14,alignItems:'center'},
  empty:{color:j.muted,textAlign:'center',fontSize:16,fontWeight:'600'},
  pressed:{opacity:.68},
});
