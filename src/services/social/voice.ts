import { AudioModule, createAudioPlayer } from 'expo-audio';
import { applyAudioMode } from '../audioMode';
import type { AudioPlayer, AudioRecorder, RecordingOptions } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { runtimeVersion } from 'expo-updates';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/*
 * SESLİ MESAJ (28 Aralık 2026): kayıt, dinleme ve dalga çizimi.
 * Ses tek kanal AAC (M4A), 32 kbit/sn: bir dakikası yaklaşık 250 KB. İnen ve kaydedilen sesler yalnız önbellekte,
 * Mesajlar kapanınca silinir (`clearVoiceFiles`).
 */
export const voiceMaxMs = 180_000;
/** Bundan kısa kayıt yanlış dokunuştur, gönderilmez. */
export const voiceMinMs = 700;
const BARS = 40;

/**
 * Mikrofon izni bu derlemelerin içinde yok ve kod güncellemesiyle gelmez: iPhone sormadan "reddedildi" döner, Ayarlar'da
 * mikrofon satırı da çıkmaz. Orada mikrofon düğmesi gösterilmez. Gelen sesi dinlemek her sürümde çalışır.
 */
const withoutMicrophone = new Set([
  '374c67b23026f009d39877c7ff2e07ceafd1be03', 'c495fda53b470fc51f7c2408030aa6421f0fc557', 'd33374609bcfd30c7de26fee9d34ca7c5b31defc', // Android
  '1e0d66b642cc4d2321ffcbb0e48b93057585cd54', '929423388468b6bd19af19225cb1a25c5c84ab78', 'ed88c308477ca41b43b2c77dbd1b296dd0783547', // iPhone
]);
export const canRecordVoice = !withoutMicrophone.has(runtimeVersion ?? '');

// ---------- dalga: 40 sütun, her biri bir harf (0–9, a–z)
const loudness = (db: number | undefined) => Math.pow(Math.max(0, Math.min(1, ((db ?? -60) + 52) / 46)), 1.25);
export function encodeWave(levels: readonly number[]) {
  if (!levels.length) return '';
  const peak = Math.max(0.12, ...levels);
  return Array.from({ length: BARS }, (_, index) => {
    const from = Math.floor(index * levels.length / BARS);
    const part = levels.slice(from, Math.max(from + 1, Math.floor((index + 1) * levels.length / BARS)));
    return Math.round(Math.max(...part) / peak * 35).toString(36);
  }).join('');
}
/** Sütun yükseklikleri, 0–1. Dalgası olmayan ses düz çizgi olur. */
export function decodeWave(wave: string) {
  const bars = [...wave].map((letter) => (Number.parseInt(letter, 36) || 0) / 35);
  return bars.length ? bars : Array.from({ length: BARS }, () => 0);
}
export const voiceTime = (ms: number) => Math.floor(ms / 60_000) + ':' + String(Math.floor(ms / 1_000) % 60).padStart(2, '0');

// ---------- kayıt
const common = { extension: '.m4a', sampleRate: 24_000, numberOfChannels: 1, bitRate: 32_000, isMeteringEnabled: true, directory: 'cache' as const };
const options = { ...common, ...Platform.select({ ios: { outputFormat: 'aac ', audioQuality: 64 }, default: { outputFormat: 'mpeg4', audioEncoder: 'aac' } }) } as unknown as Partial<RecordingOptions>;

export async function microphoneAllowed(ask: boolean) {
  const now = await AudioModule.getRecordingPermissionsAsync();
  if (now.granted || !ask) return { granted: now.granted, asked: false, canAskAgain: now.canAskAgain };
  const answer = await AudioModule.requestRecordingPermissionsAsync();
  return { granted: answer.granted, asked: true, canAskAgain: answer.canAskAgain };
}

export type VoiceDraft = { uri: string; ms: number; wave: string };
/** Süren kayıt. `level`: o anki ses yüksekliği (0–1), ekrandaki dalga için. */
export type VoiceRecording = { read: () => { ms: number; level: number }; finish: () => Promise<VoiceDraft | undefined>; cancel: () => Promise<void> };

const kept = new Set<string>();
function remove(uri: string | null | undefined) {
  if (!uri) return;
  try { const file = new File(uri); if (file.exists) file.delete(); } catch { /* sistem zaten silmiş */ }
  kept.delete(uri);
}

/** Kayıt sürerken ses açılmaz: açılan ses mikrofonu kapatır ve kayda karışır. */
let recording = false;
export async function startVoiceRecording(): Promise<VoiceRecording> {
  stopVoice();
  recording = true;
  let recorder: AudioRecorder;
  try {
    await applyAudioMode({ playsInSilentMode: true, interruptionMode: 'doNotMix', allowsRecording: true });
    recorder = new AudioModule.AudioRecorder(options);
  } catch (error) {
    recording = false;
    throw error;
  }
  const levels: number[] = [];
  let ended = false;
  let ms = 0;
  const end = async () => {
    if (ended) return;
    ended = true;
    recording = false;
    clearInterval(meter);
    ms = Math.max(ms, recorder.getStatus().durationMillis || 0);
    await recorder.stop().catch(() => undefined);
    void applyAudioMode().catch(() => undefined);
  };
  const free = () => { try { recorder.release(); } catch { /* zaten bırakılmış */ } };
  const started = Date.now();
  const meter = setInterval(() => {
    const state = recorder.getStatus();
    ms = state.durationMillis || Date.now() - started;
    levels.push(loudness(state.metering));
  }, 60);
  try {
    await recorder.prepareToRecordAsync();
    recorder.record();
  } catch (error) {
    await end();
    free();
    throw error;
  }
  return {
    read: () => ({ ms, level: levels.at(-1) ?? 0 }),
    finish: async () => {
      await end();
      const uri = recorder.uri;
      free();
      if (!uri || ms < voiceMinMs) { remove(uri); return undefined; }
      kept.add(uri);
      return { uri, ms: Math.min(ms, voiceMaxMs), wave: encodeWave(levels) };
    },
    cancel: async () => {
      await end();
      const uri = recorder.uri;
      free();
      remove(uri);
    },
  };
}

// ---------- dinleme: aynı anda tek ses
export type VoiceTrack = { id: string; ms: number; load: () => Promise<string>; next?: () => VoiceTrack | undefined };
type Playback = { id: string; state: 'loading' | 'playing' | 'paused' | 'failed'; seconds: number };
const speeds = [1, 1.5, 2];
let speed = 1;
let current: Playback | undefined;
let track: VoiceTrack | undefined;
let player: AudioPlayer | undefined;
let session = 0;
const listeners = new Set<() => void>();
function set(next: Playback | undefined) { current = next; listeners.forEach((listener) => listener()); }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** Yalnız çalan baloncuk yeniden çizilir. */
export function useVoicePlayback(id: string) { return useSyncExternalStore(subscribe, () => current?.id === id ? current : undefined); }
export function useVoiceSpeed() { return useSyncExternalStore(subscribe, () => speed); }

function unload() {
  session += 1;
  // iPhone'da remove() sesi durdurmaz: önce duraklat (services/navigationAudio).
  try { player?.pause(); } catch { /* zaten kapanmış */ }
  try { player?.remove(); } catch { /* zaten kapanmış */ }
  player = undefined;
}
export function stopVoice() { unload(); track = undefined; if (current) set(undefined); }

export async function toggleVoice(next: VoiceTrack, from = 0) {
  if (recording) return;
  if (current?.id === next.id && player) {
    if (current.state === 'playing') { player.pause(); set({ ...current, state: 'paused' }); } else { player.play(); set({ ...current, state: 'playing' }); }
    return;
  }
  unload();
  const mine = session;
  track = next;
  set({ id: next.id, state: 'loading', seconds: from });
  try {
    await applyAudioMode().catch(() => undefined);
    const uri = await next.load();
    if (mine !== session) return;
    const opened = createAudioPlayer({ uri }, { updateInterval: 100 });
    player = opened;
    opened.addListener('playbackStatusUpdate', (status) => {
      if (mine !== session || !current) return;
      if (status.didJustFinish) {
        const following = track?.next?.();
        stopVoice();
        if (following) void toggleVoice(following);
        return;
      }
      if (current.state === 'playing' && Math.abs(status.currentTime - current.seconds) > 0.04) set({ ...current, seconds: status.currentTime });
    });
    if (from > 0) await opened.seekTo(from).catch(() => undefined);
    if (mine !== session) return;
    if (speed !== 1) opened.setPlaybackRate(speed);
    opened.play();
    set({ id: next.id, state: 'playing', seconds: from });
  } catch {
    if (mine !== session) return;
    unload();
    set({ id: next.id, state: 'failed', seconds: 0 });
  }
}
/** Dalgada dokunulan yerden (0–1) çal. */
export function seekVoice(next: VoiceTrack, fraction: number) {
  const seconds = Math.max(0, Math.min(0.98, fraction)) * next.ms / 1_000;
  if (current?.id !== next.id || !player) { void toggleVoice(next, seconds); return; }
  void player.seekTo(seconds).catch(() => undefined);
  set({ ...current, seconds });
}
export function cycleVoiceSpeed() {
  speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
  try { player?.setPlaybackRate(speed); } catch { /* ses kapanmış */ }
  set(current ? { ...current } : undefined);
}

// ---------- inen sesler
const folder = () => new Directory(Paths.cache, 'orvian-voice');
export async function voiceFile(messageId: string, source: { uri: string; headers: Record<string, string> }) {
  const directory = folder();
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  const file = new File(directory, messageId.replace(/[^\w-]/g, '') + '.m4a');
  if (file.exists && file.size > 0) return file.uri;
  return (await File.downloadFileAsync(source.uri, file, { headers: source.headers, idempotent: true })).uri;
}
/** Az önce gönderilen ses: kayıt dosyası inen seslerin yanına taşınır, dinlenirken yeniden indirilmez. */
export async function keepVoiceFile(messageId: string, uri: string) {
  const directory = folder();
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  await new File(uri).move(new File(directory, messageId.replace(/[^\w-]/g, '') + '.m4a'), { overwrite: true });
}
export function clearVoiceFiles() {
  stopVoice();
  kept.forEach(remove);
  try { const directory = folder(); if (directory.exists) directory.delete(); } catch { /* sistem zaten silmiş */ }
}
