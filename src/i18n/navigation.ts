import { currentLanguage } from './index';
import west from './navigation-west.json';
import east from './navigation-east.json';

const lexicon = { ...west, ...east };
const separator = () => currentLanguage() === 'ar' ? '، ' : ', ';
export function navText(key: string, value?: number | string) {
  const words: Record<string, string> = lexicon[currentLanguage()];
  const comma = separator();
  if (/^roundabout-\d+$/.test(key)) return words.circle.replace('#', key.split('-')[1]);
  if (key.startsWith('break-')) return words.break;
  if (key.startsWith('continue-')) return words.continue + comma + key.slice(9).replace('km', currentLanguage() === 'ar' ? ' كم' : ' km');
  if (key === 'merge-left' || key === 'merge-right') return words[key.replace('merge', 'keep')] + comma + words.merge;
  return words[key]?.replace('#', String(value ?? '')) ?? '';
}

// A future step is a place, not an announcement that we already reached it.
const targetLabels = {
  tr: ['Varış noktası', 'Ara durak'], en: ['Destination', 'Stop'],
  de: ['Ziel', 'Zwischenziel'], fr: ['Destination', 'Étape'], es: ['Destino', 'Parada'],
  it: ['Destinazione', 'Tappa'], ru: ['Пункт назначения', 'Остановка'],
  az: ['Təyinat nöqtəsi', 'Ara dayanacaq'], ja: ['目的地', '経由地'],
  zh: ['目的地', '途经点'], ko: ['목적지', '경유지'], ar: ['الوجهة', 'محطة توقف'],
};
export function navigationTarget(waypoint = false) {
  return targetLabels[currentLanguage()][waypoint ? 1 : 0];
}

export function turnSentence(cue: string, meters?: number, road?: string, toward?: string) {
  const ahead = meters === undefined ? '' : navText('distance', Math.max(1, Math.round(meters / 5) * 5));
  return [ahead, navText(cue), road?.trim().slice(0, 72), toward?.split(/[,;]/)[0]?.trim().slice(0, 42)]
    .filter((text, i, all) => text && all.indexOf(text) === i).join(separator());
}
