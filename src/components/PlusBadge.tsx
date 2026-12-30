import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { ImageSourcePropType, StyleProp, TextStyle } from 'react-native';
import { Image, StyleSheet, Text, View } from 'react-native';
import { JellyIcon } from './JellyIcon';
import { dual, pin } from '../appearance/darkColors';
import { t } from '../i18n';
import type { IconName } from '../icons';
import { Alert } from '../services/appAlert';
import { haptics } from '../services/haptics';
import { type AccountMark, businessKind } from '../services/social/accounts';
import { Pressable } from './Pressable';

/*
 * HESAP ROZETLERİ (30 Aralık 2026; çizimler scripts/build-badges.mjs). Her hesap türünün rengi ve şekli ayrı:
 *   Plus altın artı · onaylı hesap mavi tik · influencer mercan yıldız · işletme yeşil dükkân · Plus işletmesi lacivert-altın dükkân.
 * Adın yanında tek rozet durur: işletme > influencer > onaylı > Plus. Plus dışındakileri yalnız Orvian ekibi verir.
 */
export const businessGreen = pin('#12805C');
/** Üyelik sayfasının ve kartlarının zemini: iki temada da aynı lacivert. */
export const plusCover = [pin('#0A1A3C'), pin('#123F8F'), pin('#1D7FE0')] as const;

/** Rozeti belirleyen alanlar; sunucudaki her kişi görünümünde vardır (server/api/plus.js plusOf). */
export type Marked = { plus?: boolean; biz?: string; mark?: AccountMark };
type Badge = 'plus' | 'verified' | 'creator' | 'business' | 'businessPlus';
const badges: Record<Badge, { art: ImageSourcePropType; title: string; detail: string }> = {
  plus: { art: require('../../assets/badges/plus.webp'), title: 'Orvian Plus üyesi', detail: 'Altın rozet bu hesabın Orvian Plus üyesi olduğunu gösterir. Kimlik doğrulaması değildir.' },
  verified: { art: require('../../assets/badges/verified.webp'), title: 'Onaylı hesap', detail: 'Orvian ekibi bu hesabın adını taşıdığı kişiye ya da kuruma ait olduğunu doğruladı.' },
  creator: { art: require('../../assets/badges/creator.webp'), title: 'Influencer', detail: 'Orvian ekibi bu hesabı gezi içerikleri üreten, tanınan bir hesap olarak onayladı.' },
  business: { art: require('../../assets/badges/business.webp'), title: 'İşletme hesabı', detail: 'Bu hesabın bilgilerini Orvian ekibi inceledi ve işletme olarak onayladı.' },
  businessPlus: { art: require('../../assets/badges/business-plus.webp'), title: 'Orvian Plus işletmesi', detail: 'Orvian ekibinin onayladığı işletme hesabı ve Orvian Plus üyesi.' },
};
export function badgeOf({ plus, biz, mark }: Marked): Badge | undefined {
  if (biz) return plus ? 'businessPlus' : 'business';
  return mark === 'creator' || mark === 'verified' ? mark : plus ? 'plus' : undefined;
}
function explainBadge(badge: Badge) {
  haptics.selection();
  Alert.alert(t(badges[badge].title), t(badges[badge].detail));
}

function BadgeArt({ badge, size, explain }: { badge: Badge; size: number; explain?: boolean }) {
  const { art, title } = badges[badge];
  const mark = <Image source={art} fadeDuration={0} accessible={false} style={{ width: size, height: size }} />;
  if (!explain) return <View accessible accessibilityLabel={t(title)}>{mark}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={t(title)} hitSlop={12} onPress={() => explainBadge(badge)}>{mark}</Pressable>;
}
/** Hesabın rozeti; yoksa hiçbir şey çizmez. `explain`: dokununca ne anlama geldiğini söyler. */
export function AccountBadge({ of, size = 16, explain }: { of: Marked; size?: number; explain?: boolean }) {
  const badge = badgeOf(of);
  return badge ? <BadgeArt badge={badge} size={size} explain={explain} /> : null;
}
/** Orvian Plus işareti: üyelik ekranları ve yalnız Plus'ta olan seçenekler. */
export function PlusBadge({ size = 16, explain }: { size?: number; explain?: boolean }) {
  // Büyük boyda aynı mühür hareketli gelir: ekrana girince bir kez esner.
  if (size >= 26 && !explain) return <View accessible accessibilityLabel={t(badges.plus.title)}><JellyIcon name="PlusSeal" size={Math.round(size * 1.08)} autoPlay delay={420} /></View>;
  return <BadgeArt badge="plus" size={size} explain={explain} />;
}

const labels: Record<Exclude<Badge, 'plus'>, { icon: IconName; ink: string; back: string }> = {
  business: { icon: 'storefront', ink: dual('#0E6B4C', '#6FD6AE'), back: dual('#DFF3EA', '#17382D') },
  businessPlus: { icon: 'storefront', ink: dual('#7A4B06', '#FFD25A'), back: dual('#FFF0CC', '#3A2E12') },
  creator: { icon: 'star', ink: dual('#A8174A', '#FF9DB4'), back: dual('#FFE6EC', '#42202B') },
  verified: { icon: 'checkmark-circle', ink: dual('#0F5CAD', '#8CC8FF'), back: dual('#E1F0FF', '#17324D') },
};
/** Profilde adın altındaki etiket: "İşletme hesabı · Kafe", "Influencer", "Onaylı hesap". Yalnız Plus üyesinde etiket yoktur. */
export function AccountLabel({ of }: { of: Marked }) {
  const badge = badgeOf(of);
  if (!badge || badge === 'plus') return null;
  const { icon, ink, back } = labels[badge];
  const text = of.biz ? t('İşletme hesabı') + ' · ' + t(businessKind(of.biz).label) : t(badges[badge].title);
  return <Pressable accessibilityRole="button" accessibilityLabel={text} hitSlop={8} onPress={() => explainBadge(badge)} style={({ pressed }) => [styles.label, { backgroundColor: back }, pressed && styles.pressed]}>
    <Ionicons name={icon} size={15} color={ink} />
    <Text style={[styles.labelText, { color: ink }]}>{text}</Text>
  </Pressable>;
}

/** Kişi adı ve yanında hesabının rozeti. */
export function PersonName({ name, plus, biz, mark, style, size = 16, lines = 1 }: Marked & { name: string; style?: StyleProp<TextStyle>; size?: number; lines?: number }) {
  const badge = badgeOf({ plus, biz, mark });
  const text = <Text style={[style, badge && styles.shrink]} numberOfLines={lines}>{name}</Text>;
  return badge ? <View style={styles.row}>{text}<BadgeArt badge={badge} size={size} /></View> : text;
}

/** Yalnız Plus'ta seçilen görünümün köşesindeki küçük işaret. */
export function PlusCorner() {
  return <View pointerEvents="none" style={styles.corner}><PlusBadge size={20} /></View>;
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', right: 1, top: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0, flexShrink: 1 },
  shrink: { flexShrink: 1 },
  label: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 7, minHeight: 32, paddingHorizontal: 13, paddingVertical: 5, borderRadius: 16, borderCurve: 'continuous' },
  labelText: { flexShrink: 1, fontSize: 14.5, lineHeight: 19, fontWeight: '700' },
  pressed: { opacity: 0.65 },
});
