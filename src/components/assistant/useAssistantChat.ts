import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useSocial } from '../../context/SocialContext';
import { newId } from '../../features/storage';
import { t } from '../../i18n';
import { assistantError, type AssistantTurn } from '../../services/assistant';
import { forgetRecording, stopReading, transcribe, transcribeError, worthResending } from '../../services/assistantVoice';
import { haptics } from '../../services/haptics';
import { countPlus, plusNeeded, plusRefusal } from '../../services/plusGate';
import { stopVoice, type VoiceDraft } from '../../services/social/voice';
import { useAiConsent } from '../AiConsent';
import { lastConversation, readConversation, saveConversation, type ChatMessage, type Conversation } from './chatStore';

export type Phase = 'voice' | 'calc' | 'think' | 'write';
type Reply = Omit<ChatMessage, 'id' | 'at' | 'role'>;
export type AskTools = {
  signal: AbortSignal; fresh: boolean; history: AssistantTurn[];
  /** Yazılmakta olan yanıta alan ekler: hesap kartı metinden önce görünür. */
  patch: (part: Partial<Reply>) => void;
  stage: (phase: Phase) => void;
  onText: (text: string) => void;
  /** Hesap bağlantısı, ücretsiz hak ve yapay zekâ rızası; biri eksikse soruyu geri çevirir. */
  permit: () => Promise<void>;
};
/** Soru gönderilmedi: metin yazı kutusuna döner. `note` varsa ekranda yazar. */
export class NotSent extends Error { constructor(readonly note?: string) { super(note ?? ''); } }
export type Problem = { note: string; retry?: () => void };

/**
 * Sohbetin yürüyüşü; tam ekran sayfa ve yer kartı aynı kancayı kullanır. `answer` soruyu yanıta çevirir (hangi yer, hangi
 * hesap); burada mesajlar, akan metin, durdurma, yeniden sorma, sesli soru, geçmiş ve sınırlar yürür.
 */
export function useAssistantChat({ place, answer, onDraft, meta, restored }: {
  place?: Conversation['place'];
  answer: (question: string, tools: AskTools, given?: unknown) => Promise<Reply>;
  onDraft: (text: string) => void;
  /** Kaydedilirken sohbete eklenen alanlar (son istek, son okuma). */
  meta?: () => Pick<Conversation, 'request' | 'reading'>;
  /** Sohbet geçmişten açıldı. */
  restored?: (conversation: Conversation | undefined) => void;
}) {
  const owner = useAuth().account?.id ?? 'misafir';
  const { status } = useSocial();
  const consent = useAiConsent();
  const [chat, setChat] = useState<Conversation>(() => ({ id: newId(), at: Date.now(), place, messages: [] }));
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState<Phase>();
  /** Yazılmakta olan yanıt; bitince aynı kimlikle mesajlara geçer, yazılma hareketi baştan başlamaz. */
  const [live, setLive] = useState<Partial<Reply> & { id: string }>();
  const [problem, setProblem] = useState<Problem>();
  /** Bu oturumda gelen son yanıt: yalnız o sözcük sözcük yazılır, geçmişten açılan hemen görünür. */
  const [freshId, setFreshId] = useState<string>();
  const task = useRef<AbortController | null>(null);
  const recordings = useRef(new Set<string>());
  const current = useRef(chat);
  const latest = useRef({ answer, onDraft, meta, restored, status });
  latest.current = { answer, onDraft, meta, restored, status };

  const put = useCallback((next: Conversation) => { current.current = next; setChat(next); }, []);
  const setMessages = useCallback((messages: ChatMessage[]) => put({ ...current.current, messages }), [put]);

  const placeId = place?.id;
  useEffect(() => {
    let active = true;
    void lastConversation(owner, placeId).then((saved) => {
      if (!active) return;
      // Kayıt okunurken soru sorulduysa yeni sohbet kalır.
      if (saved && !current.current.messages.length && !task.current) { put(saved); latest.current.restored?.(saved); }
      setLoading(false);
    });
    return () => { active = false; };
  }, [owner, placeId, put]);
  useEffect(() => {
    const files = recordings.current;
    return () => { task.current?.abort(); stopReading(); if (files.size) stopVoice(); files.forEach(forgetRecording); };
  }, []);

  const permit = useCallback(async (signal: AbortSignal) => {
    const { status: now } = latest.current;
    if (now !== 'ready') throw new NotSent(t(now === 'connecting' ? 'Hesabına bağlanılıyor, birazdan tekrar dene.' : 'Bağlantı kurulamadı. İnternetini kontrol et.'));
    if (plusNeeded('ask')) throw new NotSent();
    if (!await consent.ask(signal)) throw new NotSent(signal.aborted ? undefined : t('Yazılı yanıt için yapay zekâ iznini vermen gerekiyor.'));
  }, [consent]);

  const keep = useCallback(() => {
    put({ ...current.current, at: Date.now(), ...latest.current.meta?.() });
    void saveConversation(owner, current.current);
  }, [owner, put]);

  async function run(message: ChatMessage, options: { given?: unknown; fresh?: boolean; voice?: VoiceDraft; /** Yeniden sorulurken yanıt gelmezse geri konacak sohbet. */ previous?: ChatMessage[] }) {
    const controller = new AbortController();
    const { signal } = controller;
    task.current = controller;
    const before = current.current.messages;
    const history = before.filter((item) => item.text).map(({ role, text }) => ({ role, text }));
    let question = message.text;
    const answerId = newId();
    let permitted = false;
    let counted = false;
    let draft: Partial<Reply> = {};
    const count = () => { if (permitted && !counted) { counted = true; countPlus('ask'); } };
    const patch = (part: Partial<Reply>) => { if (signal.aborted) return; draft = { ...draft, ...part }; setLive({ ...draft, id: answerId }); };
    const reply = (part: Reply) => {
      const answered: ChatMessage = { ...part, id: answerId, at: Date.now(), role: 'assistant' };
      setMessages([...before, { ...message, text: question }, answered]);
      keep();
    };
    stopReading();
    setProblem(undefined);
    setLive({ id: answerId });
    setFreshId(answerId);
    setMessages([...before, message]);
    // "Durdur": yazılan kısım yanıt olarak kalır, hiç yazılmadıysa soru kutuya döner.
    signal.addEventListener('abort', () => {
      if (task.current !== controller) return;
      task.current = null;
      setPhase(undefined);
      setLive(undefined);
      if (draft.text?.trim()) reply({ ...draft, text: draft.text.trim(), cut: true });
      else { setMessages(options.previous ?? before); if (question && !options.given && !options.previous) latest.current.onDraft(question); }
    });
    try {
      if (options.voice) {
        setPhase('voice');
        try { question = await transcribe(options.voice, signal); } catch (error) {
          if (signal.aborted) return;
          setProblem({ note: transcribeError(error), retry: worthResending(error) ? () => { void resend({ ...message, text: '' }, options); } : undefined });
          return;
        }
        if (signal.aborted) return;
        setMessages([...before, { ...message, text: question }]);
      }
      setPhase('think');
      const result = await latest.current.answer(question, { signal, history, fresh: options.fresh === true, patch,
        stage: (next) => { if (!signal.aborted) setPhase(next); },
        onText: (text) => { count(); if (signal.aborted) return; setPhase('write'); patch({ text }); },
        permit: async () => { await permit(signal); permitted = true; },
      }, options.given);
      if (signal.aborted) return;
      count();
      reply(result);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof NotSent) {
        setMessages(options.previous ?? before);
        if (!options.given && !options.previous) latest.current.onDraft(question);
        if (error.note) setProblem({ note: error.note });
        return;
      }
      if (options.previous) setMessages(options.previous);
      setProblem({ note: error instanceof Error && error.message === 'unreachable' ? t('Rota bulunamadı') : assistantError(error),
        retry: () => { if (options.previous) again(); else void resend({ ...message, text: question }, { ...options, voice: undefined }); } });
      if (plusRefusal(error, 'ask')) haptics.warning();
    } finally {
      if (task.current === controller) { task.current = null; setPhase(undefined); setLive(undefined); }
    }
  }
  /** Yanıtsız kalan son soru sohbetten çıkar. */
  const dropUnanswered = () => { if (current.current.messages.at(-1)?.role === 'user') setMessages(current.current.messages.slice(0, -1)); };
  const resend = (message: ChatMessage, options: Parameters<typeof run>[1]) => { if (task.current) return; dropUnanswered(); return run(message, options); };

  /** `given`: yazıdan okunmayan, formdan ya da seçenekten gelen istek. */
  function send(text: string, given?: unknown) {
    const question = text.trim();
    if (!question || task.current) return;
    Keyboard.dismiss();
    haptics.light();
    dropUnanswered();
    void run({ id: newId(), at: Date.now(), role: 'user', text: question }, { given });
  }
  function sendVoice(voice: VoiceDraft) {
    recordings.current.add(voice.uri);
    if (task.current) return;
    dropUnanswered();
    void run({ id: newId(), at: Date.now(), role: 'user', text: '', voice }, { voice });
  }
  /** Son soruyu baştan sorar, eski yanıtın yerine yenisi gelir. */
  function again() {
    const { messages } = current.current;
    const at = messages.findLastIndex((message) => message.role === 'user');
    if (task.current || at < 0) return;
    const question = messages[at];
    setMessages(messages.slice(0, at));
    void run({ ...question, id: newId() }, { fresh: true, previous: messages });
  }
  const cancel = () => task.current?.abort();
  function open(next: Conversation | undefined) {
    // Durdurulan soru kutuya dönerdi; başka sohbete geçilirken orada işi yok.
    if (task.current) { task.current.abort(); latest.current.onDraft(''); }
    stopReading();
    stopVoice();
    setProblem(undefined);
    setFreshId(undefined);
    put(next ?? { id: newId(), at: Date.now(), place, messages: [] });
    latest.current.restored?.(next);
  }
  /** Mikrofon açılmadan önce: rıza ve hak yoksa kayıt hiç başlamaz. 'asked': pencere araya girdi, parmak kalktı. */
  async function beforeRecording(): Promise<boolean | 'asked'> {
    setProblem(undefined);
    const started = Date.now();
    const controller = new AbortController();
    try { await permit(controller.signal); } catch (error) {
      if (error instanceof NotSent && error.note) setProblem({ note: error.note });
      return false;
    }
    return Date.now() - started > 400 ? 'asked' : true;
  }
  const note = useCallback((text: string | undefined) => {
    setProblem(text ? { note: text } : undefined);
    // Uyarı kapatılınca yazıya çevrilemeyen sesli soru da gider: altında metin ya da yanıt olmayacak.
    const { messages } = current.current;
    const last = messages.at(-1);
    if (!text && last?.voice && last.role === 'user' && !last.text) setMessages(messages.slice(0, -1));
  }, [setMessages]);

  return { owner, chat, loading, phase, busy: phase !== undefined, live, problem, note, freshId, consentCard: consent.card, send, sendVoice, again, cancel, beforeRecording,
    startNew: () => open(undefined), openSaved: async (id: string) => { const saved = await readConversation(owner, id); if (saved) open(saved); return Boolean(saved); } };
}
export type AssistantChat = ReturnType<typeof useAssistantChat>;
