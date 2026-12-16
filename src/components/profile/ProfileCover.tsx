import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import { t } from '../../i18n';

const covers = [
  { title: 'Kapadokya', image: require('../../../assets/experience/orvian-discover-cappadocia.webp') },
  { title: 'İstanbul', image: require('../../../assets/experience/entry-istanbul.webp') },
  { title: 'Bafa Gölü', image: require('../../../assets/experience/orvian-route-bafa.webp') },
  { title: 'Ege', image: require('../../../assets/experience/veyora-road-trip.webp') },
];

export function ProfileCover({ index, accent, onEdit }: {index: number; accent: string; onEdit?: () => void}) {
  const cover = covers[index] ?? covers[0];
  return <View style={styles.banner}>
    <Image style={styles.image} source={cover.image} resizeMode="cover" accessible={false} />
    <LinearGradient colors={['#22143E09', accent+'60', '#22143EC9']} locations={[0,.68,1]} style={StyleSheet.absoluteFill} />
    <View style={styles.place}>
      <Ionicons name="location-outline" color="#FFF" size={15}/>
      <Text style={styles.name}>{t(cover.title)}</Text>
    </View>
    {onEdit ? <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel={t('Profili düzenle')} style={styles.edit}>
      <Ionicons name="create-outline" size={21} color="#fff" />
    </Pressable> : null}
  </View>;
}

export function CoverChoices({ index, accent, onChange }: {index:number;accent:string;onChange:(index:number)=>void}) {
  return <View style={styles.options}>{covers.map((item,i) =>
    <Pressable key={item.title} accessibilityLabel={t(item.title)} accessibilityRole="radio" accessibilityState={{ checked:index===i }}
      onPress={()=>onChange(i)} style={[styles.option,{ borderColor:index===i ? accent : '#FFFFFF' }]}>
      <Image source={item.image} style={styles.image} resizeMode="cover" />
      {index===i && <Ionicons style={styles.check} name="checkmark-circle" size={21} color="#fff" />}
    </Pressable>)}</View>;
}

const styles=StyleSheet.create({
  banner:{height:134,borderRadius:24,overflow:'hidden',backgroundColor:'#DBCFFA',justifyContent:'flex-end',alignItems:'flex-end',padding:13},
  // Yalnız dört kenara yapışma: '100%' genişlik/yükseklik kutunun iç boşluğunu (padding 13) düşüyor, resim sağda ve altta
  // 26 pt kısa kalıyordu (16 Aralık 2026, telefondaki profil kapağı).
  image:{...StyleSheet.absoluteFill},
  place:{flexDirection:'row',alignItems:'center',gap:4},name:{fontSize:13,fontWeight:'700',color:'white'},
  edit:{position:'absolute',right:10,top:10,width:44,height:44,borderRadius:22,backgroundColor:'#2217389C',alignItems:'center',justifyContent:'center'},
  options:{flexDirection:'row',gap:6},option:{flex:1,height:56,borderWidth:3,borderRadius:16,overflow:'hidden'},
  check:{position:'absolute',right:3,top:3,backgroundColor:'#38224E88',borderRadius:12}
});
