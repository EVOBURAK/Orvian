import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation, useScrollToTop } from '@react-navigation/native';
import { useEffect } from 'react';
import type { ComponentRef, RefObject } from 'react';
import type { FlatList, ScrollView } from 'react-native';
import { nativeTabs } from './chrome';
import type { RootTabParamList } from './types';

type ScrollInstance = ComponentRef<typeof ScrollView>;
type NativeTabPress = { data?: { origin?: string; behavior?: { scrollToTop?: boolean } } };

/**
 * Açık olan sekmeye yeniden dokununca listeyi başa sarar. iOS 26'nın yerel çubuğunda sistem bunu ancak listeyi kendisi
 * bulursa yapıyor ve kütüphane o dokunuşu JS'e bırakmıyor (`origin: 'native'`); bulamadığı ekranlarda da çalışsın diye
 * aynı kaydırma burada da istenir (ikisi birden olursa sonuç değişmez).
 */
export function useTabScrollToTop(ref: RefObject<ScrollInstance | FlatList<any> | null>) {
  useScrollToTop(ref as RefObject<ScrollInstance>);
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  useEffect(() => {
    if (!nativeTabs) return;
    return navigation.addListener('tabPress', (event) => {
      const { data } = event as NativeTabPress;
      if (data?.origin !== 'native' || !data.behavior?.scrollToTop) return;
      const list = ref.current;
      if (!list) return;
      if ('scrollToOffset' in list) list.scrollToOffset({ offset: 0, animated: true });
      else list.scrollTo({ y: 0, animated: true });
    });
  }, [navigation, ref]);
}
