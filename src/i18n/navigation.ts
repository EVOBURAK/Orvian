import { currentLanguage } from './index';
import west from './navigation-west.json';
import east from './navigation-east.json';

const lexicon = { ...west, ...east };
export function navText(key: string, value?: number | string) {
  const words: Record<string, string> = lexicon[currentLanguage()];
  if (/^roundabout-\d+$/.test(key)) return words.circle.replace('#', key.split('-')[1]);
  if (key.startsWith('break-')) return words.break;
  if (key.startsWith('continue-')) return words.continue + ', ' + key.slice(9).replace('km',' km');
  if (key === 'merge-left' || key === 'merge-right') return words[key.replace('merge', 'keep')] + ', ' + words.merge;
  return words[key]?.replace('#', String(value ?? '')) ?? '';
}

export function turnSentence(cue: string, meters?: number, road?: string, toward?: string) {
  const ahead = meters === undefined ? '' : navText('distance', Math.max(1, Math.round(meters / 5) * 5));
  return [ahead, navText(cue), road?.trim().slice(0, 72), toward?.split(/[,;]/)[0]?.trim().slice(0, 42)]
    .filter((text, i, all) => text && all.indexOf(text) === i).join(', ');
}
