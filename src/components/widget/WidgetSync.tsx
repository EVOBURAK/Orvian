import { useEffect } from 'react';
import { useDiscovery } from '../../context/DiscoveryContext';
import { useLanguage } from '../../i18n';
import { useAppForeground } from '../../services/appForeground';
import { updateHomeWidget, widgetsAvailable } from '../../services/homeWidget';
import { whenQuiet } from '../../services/quietTime';
import { useMyVisits } from '../social/VisitSync';

/** Ana ekran widget'larını güncel tutar: gezi, ziyaret ya da dil değişince ve uygulama öne gelince. Ekranda bir şey çizmez. */
function Sync() {
  const { trips, travelPoints, visitedPlaceIds } = useDiscovery();
  const { language } = useLanguage();
  const foreground = useAppForeground();
  const collect = useMyVisits();
  useEffect(() => {
    if (!foreground) return undefined;
    return whenQuiet(2_500, () => { void updateHomeWidget({ trips, plates: collect().plates }); });
  }, [collect, foreground, language, travelPoints, trips, visitedPlaceIds]);
  return null;
}
export const WidgetSync = widgetsAvailable ? Sync : () => null;
