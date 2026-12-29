/**
 * UYGUNSUZ İFADE SÜZGECİ (App Store 1.2: kullanıcı içeriğini yayınlanmadan süzme). Kaba bir ilk eleme: uygulamanın
 * 12 dilinde ağır küfür ve aşağılama sözcükleri. Gerisini şikâyet, engelleme ve inceleme çözer.
 *
 * Bilerek dışarıda kalanlar (masum anlamı var, gezi uygulamasında yanlış alarm verir): İngilizce "pic" (fotoğraf),
 * İtalyanca "Troia" (Truva), İspanyolca "coño" (sadeleşince "cono"), Fransızca "nègre" (Cap Nègre), Korece "시발"
 * (시발점: başlangıç noktası) ve "보지/자지" (görmemek, uyumamak), Rusça kök eşleşmesi (подстрахуй).
 */
// Latin ve Kiril yazı: sözcük sınırıyla, sadeleştirilmiş metinde.
const WORDS = [
  // tr, az
  'amk', 'amq', 'aq', 'orospu', 'orosbu', 'sikerim', 'sikim', 'siktir', 'sikdir', 'yarrak', 'yarak', 'amcık', 'göt veren', 'ibne', 'kahpe',
  'qəhbə', 'peysər', 'oğraş', 'gijdıllaq',
  // en
  'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bitch', 'cunt', 'nigger', 'nigga', 'whore', 'faggot', 'asshole', 'slut',
  // de
  'arschloch', 'fotze', 'hurensohn', 'wichser', 'schlampe', 'missgeburt', 'fick dich', 'ficken', 'kanake',
  // fr
  'connard', 'connasse', 'salope', 'enculé', 'pute', 'fils de pute', 'nique ta mère',
  // es
  'puta', 'puto', 'gilipollas', 'maricón', 'pendejo', 'cabrón',
  // it
  'stronzo', 'stronza', 'puttana', 'vaffanculo', 'cazzo', 'frocio', 'coglione',
  // ru
  'хуй', 'хуйня', 'нахуй', 'пизда', 'пиздец', 'ебать', 'ёбаный', 'ебаный', 'блядь', 'сука', 'мудак', 'пидор', 'пидорас', 'гандон', 'шлюха',
  // ar
  'شرموطة', 'شرموط', 'قحبة', 'منيوك', 'منيوكة', 'كسمك', 'كس امك', 'كس أمك', 'كس اختك', 'ابن الشرموطة', 'ابن القحبة',
];
// Japonca, Çince, Korece: sözcük arasında boşluk olmadığından dizgi olarak aranır.
const PHRASES = ['死ね', 'くたばれ', 'まんこ', 'ちんこ', 'ちんぽ', 'キチガイ', 'クソ野郎', '傻逼', '操你妈', '肏', '婊子', '狗日的', '贱人', '씨발', '개새끼', '병신', '지랄', '좆', '니애미', '창녀'];
// Sadeleştirince masum bir sözcüğe dönüşenler harfiyle aranır ("piç" ≠ "pic").
const EXACT = ['piç', 'piçi', 'piçler'];

const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
const bounded = (words) => new RegExp('(?<![\\p{L}\\p{N}])(?:' + words.map(escape).join('|') + ')(?![\\p{L}\\p{N}])', 'u');

/** `fold`: worker.js'teki sadeleştirme (küçük harf, aksansız). Sözcükler de aynı işlevden geçer. */
export function profanityFilter(fold) {
  const words = bounded(WORDS.map(fold));
  const phrases = new RegExp(PHRASES.map((word) => escape(fold(word))).join('|'), 'u');
  const exact = bounded(EXACT);
  return (text) => {
    const plain = fold(text);
    return words.test(plain) || phrases.test(plain) || exact.test(String(text ?? '').normalize('NFC').toLocaleLowerCase('tr-TR'));
  };
}
