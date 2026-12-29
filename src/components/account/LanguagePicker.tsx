import { MotionGlyph } from '../OrvianMotion';
import { Orvian } from '../Orvian';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { haptics } from '../../services/haptics';
import { EnterRow, SpringPressable } from '../motion';
import { TravelBackdrop, travel } from '../TravelUI';
import { languages, tx, useLanguage } from '../../i18n';
import type { Language } from '../../i18n';

// Seçilen dilde "Dilini seç / Devam et" (sözlük yüklenmeden, seçim anında değişsin diye burada).
const copy: Record<Language, { title: string; text: string; go: string }> = {
  tr: { title: 'Dilini seç', text: 'Orvian’ı hangi dilde kullanmak istersin? Sonra Ayarlar’dan değiştirebilirsin.', go: 'Devam et' },
  en: { title: 'Choose your language', text: 'Which language would you like to use Orvian in? You can change it later in Settings.', go: 'Continue' },
  de: { title: 'Sprache wählen', text: 'In welcher Sprache möchtest du Orvian nutzen? Du kannst sie später in den Einstellungen ändern.', go: 'Weiter' },
  fr: { title: 'Choisis ta langue', text: 'Dans quelle langue veux-tu utiliser Orvian ? Tu pourras la changer dans les Réglages.', go: 'Continuer' },
  es: { title: 'Elige tu idioma', text: '¿En qué idioma quieres usar Orvian? Puedes cambiarlo luego en Ajustes.', go: 'Continuar' },
  it: { title: 'Scegli la lingua', text: 'In quale lingua vuoi usare Orvian? Puoi cambiarla più tardi nelle Impostazioni.', go: 'Continua' },
  ru: { title: 'Выберите язык', text: 'На каком языке вы хотите пользоваться Orvian? Его можно изменить позже в Настройках.', go: 'Продолжить' },
  az: { title: 'Dilini seç', text: 'Orvian-dan hansı dildə istifadə etmək istəyirsən? Sonra Ayarlardan dəyişə bilərsən.', go: 'Davam et' },
  ja: { title: '言語を選択', text: 'Orvian を使う言語を選んでください。あとで設定から変更できます。', go: '続ける' },
  zh: { title: '选择语言', text: '你想用哪种语言使用 Orvian？之后可以在设置中更改。', go: '继续' },
  ar: { title: 'اختر لغتك', text: 'بأي لغة تريد استخدام Orvian؟ يمكنك تغييرها لاحقًا من الإعدادات.', go: 'متابعة' },
  ko: { title: '언어 선택', text: 'Orvian을 어떤 언어로 사용하시겠어요? 나중에 설정에서 바꿀 수 있어요.', go: '계속' },
};

/** Uygulama ilk açılışta (ya da dil hiç seçilmediyse) giriş ekranından önce dili sorar (12 Aralık 2026). */
export function LanguagePicker({onDone}:{onDone?:()=>void}={}) {
  const { setLanguage,language } = useLanguage();
  const [choice, setChoice] = useState<Language>(language);
  const [opened]=useState(Date.now);
  const text = copy[choice];
  return <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
    <TravelBackdrop />
    <View style={styles.column}>
      <View style={styles.head}>
        <Orvian width={120} />
        <Text accessibilityRole="header" style={styles.title}>{tx(text.title)}</Text>
        <Text style={styles.text}>{tx(text.text)}</Text>
      </View>
      <ScrollView style={styles.flex} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        {languages.map((item, index) => {
          const selected = item.code === choice;
          return <EnterRow key={item.code} index={index} since={opened}>
            <Pressable accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={item.name + ', ' + item.english}
              onPress={() => { haptics.selection(); setChoice(item.code); }}
              style={({ pressed }) => [styles.row, selected && styles.rowSelected, pressed && styles.pressed]}>
              <Text style={styles.flag}>{tx(item.flag)}</Text>
              <View style={styles.flex}>
                <Text style={[styles.name, selected && styles.nameSelected]}>{tx(item.name)}</Text>
                {item.code !== 'tr' && item.code !== 'en' ? <Text style={styles.english}>{tx(item.english)}</Text> : null}
              </View>
              <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={selected ? travel.pine : travel.line} />
            </Pressable>
          </EnterRow>;
        })}
      </ScrollView>
      <SpringPressable accessibilityRole="button" accessibilityLabel={text.go} onPress={() => { haptics.success(); void setLanguage(choice).then(onDone); }} style={styles.go}>
        <Text style={styles.goText}>{tx(text.go)}</Text>
        <MotionGlyph name="ArrowRight" repeatMs={4200} size={20} color="#FFFFFF" />
      </SpringPressable>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f2f7ff' },
  column: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 12 },
  flex: { flex: 1, minWidth: 0 },
  head: { alignItems: 'center', gap: 8, paddingTop: 24, paddingBottom: 16 },
  badge: { width: 64, height: 64, borderRadius: 22, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine, marginBottom: 6 },
  title: { color: travel.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.8, textAlign: 'center' },
  text: { color: travel.muted, fontSize: 15.5, lineHeight: 21, textAlign: 'center', paddingHorizontal: 8 },
  list: { gap: 8, paddingBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 58, paddingHorizontal: 14, borderRadius: 18, borderCurve: 'continuous',
    backgroundColor: travel.surface, borderWidth: 1.5, borderColor: 'transparent' },
  rowSelected: { borderColor: '#1852bc', backgroundColor: '#e4efff' },
  pressed: { opacity: 0.7 },
  flag: { fontSize: 26 },
  name: { color: travel.ink, fontSize: 17, fontWeight: '700' },
  nameSelected: { color: travel.pine, fontWeight: '800' },
  english: { color: travel.faint, fontSize: 13, fontWeight: '600' },
  go: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 56, borderRadius: 28, backgroundColor: '#143da8', marginTop: 4 },
  goText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
});
