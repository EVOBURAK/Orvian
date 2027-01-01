import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { setThemeChoice } from '../src/appearance/appearance';
import { Sheet } from '../src/components/Sheet';
import { closeGateCard } from '../src/components/account/GateCard';
import { openPlus, plusMoments } from '../src/services/plusGate';
import { startAt } from '../src/services/plusSpots';

/** Mac'teki küçük sunucudan (sim/sunucu.py) sıradaki komutu alır. */
let son = '';
const gun = 86_400_000;
export function SimSurucu() {
  const [pencere, setPencere] = useState(false);
  useEffect(() => {
    const magaza = () => (globalThis as any).sahteMagaza;
    const komutlar: Record<string, () => void> = {
      plus: () => openPlus(), harita: () => { startAt('map'); openPlus(); }, garaj: () => { startAt('garage'); openPlus(); }, yol: () => { startAt('road'); openPlus(); },
      sinir: () => openPlus('newTrip'), kapat: () => { closeGateCard(); setPencere(false); },
      pencere: () => { setPencere(true); setTimeout(() => openPlus(), 1500); },
      uye: () => { magaza().setActive(true); magaza().setMembership({ renews: true, until: Date.now() + 14 * gun, trial: true }); },
      uyeDegil: () => { magaza().setActive(false); magaza().setMembership({ renews: false }); },
      yukleniyor: () => magaza().setStatus('loading'), hazir: () => magaza().setStatus('ready'), hata: () => magaza().setStatus('error'), yakinda: () => magaza().setStatus('preview'),
      lpgYok: () => { (globalThis as any).lpgYok = true; }, denemeYok: () => { (globalThis as any).denemeYok = true; }, karanlik: () => setThemeChoice('dark'), aydinlik: () => setThemeChoice('light'),
      ayrinti: () => (globalThis as any).plusSim.setDetails(true), ayrintiKapat: () => (globalThis as any).plusSim.setDetails(false),
      kosul: () => (globalThis as any).plusSim.setLegal('terms'), kosulKapat: () => (globalThis as any).plusSim.setLegal(null), satinal: () => (globalThis as any).plusSim.buy(),
      eski: () => { (globalThis as any).eskiAcilis = true; openPlus(); }, yeni: () => { (globalThis as any).eskiAcilis = false; openPlus(); },
      hosgeldin: () => plusMoments.show('welcome'), iptal: () => plusMoments.show('cancelled'),
    };
    const saat = setInterval(() => {
      void fetch('http://localhost:9999/komut').then((yanit) => yanit.text()).then((metin) => {
        if (!metin || metin === son) return;
        son = metin;
        komutlar[metin.split(':')[1]]?.();
      }).catch(() => undefined);
    }, 300);
    return () => clearInterval(saat);
  }, []);
  return <Sheet title="Deneme penceresi" appearance="minimal" visible={pencere} onClose={() => setPencere(false)}><Text>Pencere içi</Text></Sheet>;
}
