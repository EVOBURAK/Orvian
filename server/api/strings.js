/**
 * SUNUCUNUN KULLANICIYA GÖNDERDİĞİ METİNLER (28 Aralık 2026): telefona düşen bildirimler, e-posta kodları ve paylaşım
 * bağlantılarının web sayfası, uygulamanın 12 dilinde.
 *
 * Dil nereden gelir: bildirimde cihazın kaydettiği dil (push_preferences.lang), e-postada uygulamanın X-Orvian-Lang
 * başlığı, web sayfasında tarayıcının Accept-Language başlığı. Dilini bildirmeyen eski uygulamalar Türkçe alır.
 *
 * Hitap uygulamadakiyle aynı: de/fr/es/it samimi, ru/az siz, ja kibar, zh 你, ko 해요. Rusçada ad cinsiyet belli etmesin
 * diye geçmiş zaman fiili ada bağlanmaz ("Ayşe: новая публикация"); Arapçada da aynı ("منشور جديد من Ayşe").
 */
export const LANGS = ['tr', 'en', 'de', 'fr', 'es', 'it', 'ru', 'az', 'ja', 'zh', 'ko', 'ar'];

/** "zh-Hans", "pt_BR", "DE" → desteklenen dil kodu ya da undefined. */
export function langOf(value) {
  const code = String(value ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return LANGS.includes(code) ? code : undefined;
}

/** Tarayıcının dil listesi. Başlık yoksa Türkçe, listede desteklenen dil yoksa İngilizce. */
export function acceptedLanguage(header) {
  if (!header) return 'tr';
  const wanted = String(header).split(',').slice(0, 20).map((part, index) => {
    const [tag, ...rest] = part.split(';');
    const q = Number(/q=([\d.]+)/.exec(rest.join(';'))?.[1] ?? 1);
    return { lang: langOf(tag), q: Number.isFinite(q) ? q : 0, index };
  }).filter((item) => item.lang && item.q > 0).sort((a, b) => b.q - a.q || a.index - b.index);
  return wanted[0]?.lang ?? 'en';
}

const rules = new Map();
/** Sayıya göre biçim: { one, few, many, other }. */
function plural(lang, n, forms) {
  if (!rules.has(lang)) rules.set(lang, new Intl.PluralRules(lang));
  return forms[rules.get(lang).select(n)] ?? forms.other;
}

const tr = {
  friend: 'Bir arkadaşın', photo: 'Fotoğraf', voice: 'Sesli mesaj', tap: 'Görmek için dokun.',
  people: (a, b, more) => !b ? a : !more ? `${a} ve ${b}` : `${a}, ${b} ve ${more} kişi daha`,
  push: {
    digest: ({ who, n }) => [`Bugün arkadaşların ${n} paylaşım yaptı`, `${who} yeni yerler paylaştı. Akışa bir göz at.`],
    pending: ({ name, more }) => ['Arkadaşlık isteği bekliyor', more ? `${name} ve ${more} kişi daha seni eklemek istiyor.` : `${name} seni arkadaş olarak eklemek istiyor.`],
    accepted: ({ name }) => ['Yeni arkadaş', `${name} arkadaşlık isteğini kabul etti.`],
    request: ({ name, handle }) => ['Arkadaşlık isteği', `${name} (@${handle}) sana arkadaşlık isteği gönderdi.`],
    groupRequest: ({ name, group }) => ['Gruba katılma isteği', `${name}, “${group}” grubuna katılmak istiyor.`],
    groupAccepted: ({ group }) => ['Gruba katıldın', `“${group}” grubundaki isteğin onaylandı.`],
    groupEvent: ({ name, group, subject }) => [`${name} buluşma düzenliyor`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`${name} sana Orvian Plus hediye etti`, `${days} gün boyunca sınırsız Orvian senin.`],
    businessOk: ({ name }) => [`${name} onaylandı`, 'İşletme profilin yayında. Sayılarını Ayarlar’daki İşletme hesabı sayfasından izleyebilirsin.'],
    businessNo: ({ name }) => [`${name} onaylanmadı`, 'Nedenini görüp bilgilerini düzeltmek için İşletme hesabı sayfasını aç.'],
    story: ({ name }) => `${name} hikâye paylaştı`,
    post: ({ name }) => `${name} yeni bir paylaşım yaptı`,
    like: ({ name, subject }) => [name, subject ? `“${subject}” gönderini beğendi.` : 'Gönderini beğendi.'],
    milestone: ({ n, subject }) => [`${n} beğeni 🎉`, `${subject ? `“${subject}”` : 'Paylaşımın'} ${n} kişinin beğenisini topladı.`],
    reply: ({ name }) => `${name} yorumunu yanıtladı`,
    comment: ({ name }) => `${name} yorum yaptı`,
    commentReply: ({ name }) => `${name} yorumlara yanıt verdi`,
    test: () => ['Orvian', 'Bildirimler açık. Arkadaşlık istekleri, beğeniler ve yorumlar buraya gelecek.'],
    tripDeleted: ({ name, trip }) => ['Ortak gezi silindi', `${name}, “${trip}” gezisini sildi.`],
    tripAdded: ({ name, trip }) => ['Ortak gezi', `${name} seni “${trip}” gezisine ekledi.`],
    tripActivity: ({ name, trip, added, changed }) => ['Ortak gezi', added
      ? `${name} “${trip}” gezisine ${added} yer ekledi${changed ? ' ve planı güncelledi.' : '.'}` : `${name} “${trip}” gezisinin planını güncelledi.`],
  },
  mail: {
    welcome: (name, code) => ["Orvian'a hoş geldin! Kodun: " + code, name ? `Selam ${name}, yolun açık olsun` : 'Yolun açık olsun',
      'Hesabını açmak için son bir adım kaldı. Aşağıdaki kodu uygulamaya yaz, keşfe başla.', 'Doğrulama kodun'],
    verify: (_name, code) => ['E-posta doğrulama kodun: ' + code, 'E-postanı doğrula',
      'Orvian hesabındaki e-posta adresinin sana ait olduğunu doğrulamak için bu kodu uygulamaya yaz.', 'Doğrulama kodun'],
    login: (name, code) => ['Orvian giriş kodun: ' + code, name ? `Selam ${name}, giriş yapıyorsun` : 'Giriş yapıyorsun',
      'Orvian hesabına girmek için bu kodu uygulamaya yaz. Giriş yapan sen değilsen şifreni hemen değiştir.', 'Giriş kodun'],
    reset: (_name, code) => ['Şifre sıfırlama kodun: ' + code, 'Şifreni yenileyelim',
      'Bu kodu uygulamaya yaz, ardından yeni şifreni belirle. Kayıtlı yerlerin ve gezilerin yerinde kalır.', 'Sıfırlama kodun'],
    valid: '15 dakika geçerli · Kimseyle paylaşma', validText: 'Kod 15 dakika geçerli.',
    ignore: 'Bu isteği sen yapmadıysan bu e-postayı yok sayabilirsin; hesabında bir şey değişmez.',
    perks: [
      ['Türkiye’de 16.000’den fazla yer', 'Antik kentler, şelaleler, saklı koylar haritada seni bekliyor.'],
      ['Rotanı çiz, sesle git', 'Duraklarını ekle, sesli navigasyonla yola çık.'],
      ['Gittiğin her yer pasaportuna', 'Gezdiğin yerleri işaretle, damgaları topla.'],
    ],
  },
  page: {
    tagline: 'Keşfet, yol bul, paylaş.', shared: 'Orvian ile paylaşıldı', open: 'Orvian’da aç', get: 'Orvian’ı edin',
    directions: 'Yol tarifi al', apple: 'Apple Haritalar’da aç', google: 'Google Haritalar’da aç', place: 'Paylaşılan konum',
    route: (name) => name ? name + ' rotası' : 'Paylaşılan rota', routeApple: 'Rotayı Apple Haritalar’da aç',
    noProfile: 'Profil bulunamadı', noProfileText: 'Kullanıcı adı değişmiş ya da hesap silinmiş olabilir.',
    posts: { other: 'paylaşım' }, friends: { other: 'arkadaş' }, traveller: 'Orvian gezgini', profile: 'Orvian profili',
    noPost: 'Paylaşım bulunamadı', noPostText: 'Silinmiş ya da yalnız arkadaşlara açık olabilir.', posted: (name) => name + ' bir keşif paylaştı',
  },
};

const en = {
  friend: 'A friend', photo: 'Photo', voice: 'Voice message', tap: 'Tap to view.',
  people: (a, b, more) => !b ? a : !more ? `${a} and ${b}` : `${a}, ${b} and ${more} ${more === 1 ? 'other' : 'others'}`,
  push: {
    digest: ({ who, n }) => [`Your friends shared ${n} ${n === 1 ? 'post' : 'posts'} today`, `${who} shared new places. Take a look at your Feed.`],
    pending: ({ name, more }) => ['Friend request waiting', more ? `${name} and ${more} ${more === 1 ? 'other' : 'others'} want to add you as a friend.` : `${name} wants to add you as a friend.`],
    accepted: ({ name }) => ['New friend', `${name} accepted your friend request.`],
    request: ({ name, handle }) => ['Friend request', `${name} (@${handle}) sent you a friend request.`],
    groupRequest: ({ name, group }) => ['Request to join', `${name} wants to join “${group}”.`],
    groupAccepted: ({ group }) => ['You’re in', `Your request to join “${group}” was approved.`],
    groupEvent: ({ name, group, subject }) => [`${name} is planning a meetup`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`${name} gave you Orvian Plus`, `Enjoy Orvian without limits for ${days} days.`],
    businessOk: ({ name }) => [`${name} is approved`, 'Your business profile is live. See its numbers under Settings, Business account.'],
    businessNo: ({ name }) => [`${name} was not approved`, 'Open the Business account page to see why and correct your details.'],
    story: ({ name }) => `${name} shared a story`,
    post: ({ name }) => `${name} shared a new post`,
    like: ({ name, subject }) => [name, subject ? `Liked your post “${subject}”.` : 'Liked your post.'],
    milestone: ({ n, subject }) => [`${n} likes 🎉`, `${n} people liked ${subject ? `“${subject}”` : 'your post'}.`],
    reply: ({ name }) => `${name} replied to your comment`,
    comment: ({ name }) => `${name} commented on your post`,
    commentReply: ({ name }) => `${name} replied in the comments`,
    test: () => ['Orvian', 'Notifications are on. Friend requests, likes and comments will arrive here.'],
    tripDeleted: ({ name, trip }) => ['Shared trip deleted', `${name} deleted the trip “${trip}”.`],
    tripAdded: ({ name, trip }) => ['Shared trip', `${name} added you to the trip “${trip}”.`],
    tripActivity: ({ name, trip, added, changed }) => ['Shared trip', added
      ? `${name} added ${added} ${added === 1 ? 'place' : 'places'} to “${trip}”${changed ? ' and updated the plan.' : '.'}` : `${name} updated the plan of “${trip}”.`],
  },
  mail: {
    welcome: (name, code) => ['Welcome to Orvian! Your code: ' + code, name ? `Hi ${name}, happy travels` : 'Happy travels',
      'One last step to open your account. Enter the code below in the app and start exploring.', 'Your verification code'],
    verify: (_name, code) => ['Your email verification code: ' + code, 'Verify your email',
      'Enter this code in the app to confirm that the email address on your Orvian account is yours.', 'Your verification code'],
    login: (name, code) => ['Your Orvian sign-in code: ' + code, name ? `Hi ${name}, you’re signing in` : 'You’re signing in',
      'Enter this code in the app to sign in to your Orvian account. If this isn’t you, change your password right away.', 'Your sign-in code'],
    reset: (_name, code) => ['Your password reset code: ' + code, 'Let’s reset your password',
      'Enter this code in the app, then choose a new password. Your saved places and trips stay where they are.', 'Your reset code'],
    valid: 'Valid for 15 minutes · Don’t share it with anyone', validText: 'The code is valid for 15 minutes.',
    ignore: 'If you didn’t request this, you can ignore this email; nothing changes in your account.',
    perks: [
      ['More than 16,000 places in Türkiye', 'Ancient cities, waterfalls and hidden coves are waiting for you on the map.'],
      ['Plan your route, follow the voice', 'Add your stops and set off with voice navigation.'],
      ['Every place you visit, in your passport', 'Mark the places you’ve been to and collect the stamps.'],
    ],
  },
  page: {
    tagline: 'Explore, find your way, share.', shared: 'Shared with Orvian', open: 'Open in Orvian', get: 'Get Orvian',
    directions: 'Get directions', apple: 'Open in Apple Maps', google: 'Open in Google Maps', place: 'Shared location',
    route: (name) => name ? 'Route to ' + name : 'Shared route', routeApple: 'Open the route in Apple Maps',
    noProfile: 'Profile not found', noProfileText: 'The username may have changed or the account may have been deleted.',
    posts: { one: 'post', other: 'posts' }, friends: { one: 'friend', other: 'friends' }, traveller: 'Orvian traveller', profile: 'Orvian profile',
    noPost: 'Post not found', noPostText: 'It may have been deleted or shared with friends only.', posted: (name) => name + ' shared a discovery',
  },
};

const de = {
  friend: 'Jemand', photo: 'Foto', voice: 'Sprachnachricht', tap: 'Zum Ansehen tippen.',
  people: (a, b, more) => !b ? a : !more ? `${a} und ${b}` : `${a}, ${b} und ${more === 1 ? 'eine weitere Person' : more + ' weitere'}`,
  push: {
    digest: ({ who, n }) => [`Deine Freunde haben heute ${n} ${n === 1 ? 'Beitrag' : 'Beiträge'} geteilt`, `Neue Orte von ${who}. Wirf einen Blick in den Feed.`],
    pending: ({ name, more }) => ['Freundschaftsanfrage wartet', more
      ? `${name} und ${more === 1 ? 'eine weitere Person' : more + ' weitere'} möchten mit dir befreundet sein.` : `${name} möchte mit dir befreundet sein.`],
    accepted: ({ name }) => ['Neue Freundschaft', `${name} hat deine Freundschaftsanfrage angenommen.`],
    request: ({ name, handle }) => ['Freundschaftsanfrage', `${name} (@${handle}) hat dir eine Freundschaftsanfrage geschickt.`],
    groupRequest: ({ name, group }) => ['Beitrittsanfrage', `${name} möchte der Gruppe „${group}“ beitreten.`],
    groupAccepted: ({ group }) => ['Du bist dabei', `Deine Anfrage für „${group}“ wurde angenommen.`],
    groupEvent: ({ name, group, subject }) => [`${name} plant ein Treffen`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`${name} schenkt dir Orvian Plus`, `${days} Tage Orvian ohne Limits.`],
    businessOk: ({ name }) => [`${name} ist freigegeben`, 'Dein Unternehmensprofil ist online. Die Zahlen findest du in den Einstellungen unter Unternehmenskonto.'],
    businessNo: ({ name }) => [`${name} wurde nicht freigegeben`, 'Öffne die Seite Unternehmenskonto, um den Grund zu sehen und deine Angaben zu korrigieren.'],
    story: ({ name }) => `${name} hat eine Story geteilt`,
    post: ({ name }) => `${name} hat einen neuen Beitrag geteilt`,
    like: ({ name, subject }) => [name, subject ? `Like für deinen Beitrag „${subject}“.` : 'Like für deinen Beitrag.'],
    milestone: ({ n, subject }) => [`${n} Likes 🎉`, `${subject ? `„${subject}“` : 'Dein Beitrag'} hat schon ${n} Likes.`],
    reply: ({ name }) => `${name} hat auf deinen Kommentar geantwortet`,
    comment: ({ name }) => `${name} hat deinen Beitrag kommentiert`,
    commentReply: ({ name }) => `${name} hat in den Kommentaren geantwortet`,
    test: () => ['Orvian', 'Mitteilungen sind aktiv. Freundschaftsanfragen, Likes und Kommentare kommen hier an.'],
    tripDeleted: ({ name, trip }) => ['Gemeinsame Reise gelöscht', `${name} hat die Reise „${trip}“ gelöscht.`],
    tripAdded: ({ name, trip }) => ['Gemeinsame Reise', `${name} hat dich zur Reise „${trip}“ hinzugefügt.`],
    tripActivity: ({ name, trip, added, changed }) => ['Gemeinsame Reise', added
      ? `${name} hat ${added} ${added === 1 ? 'Ort' : 'Orte'} zu „${trip}“ hinzugefügt${changed ? ' und den Plan geändert.' : '.'}` : `${name} hat den Plan von „${trip}“ geändert.`],
  },
  mail: {
    welcome: (name, code) => ['Willkommen bei Orvian! Dein Code: ' + code, name ? `Hallo ${name}, gute Reise` : 'Gute Reise',
      'Nur noch ein Schritt bis zu deinem Konto. Gib den Code unten in der App ein und leg los.', 'Dein Bestätigungscode'],
    verify: (_name, code) => ['Dein Code zur E-Mail-Bestätigung: ' + code, 'Bestätige deine E-Mail-Adresse',
      'Gib diesen Code in der App ein, um zu bestätigen, dass die E-Mail-Adresse deines Orvian-Kontos dir gehört.', 'Dein Bestätigungscode'],
    login: (name, code) => ['Dein Orvian-Anmeldecode: ' + code, name ? `Hallo ${name}, du meldest dich an` : 'Du meldest dich an',
      'Gib diesen Code in der App ein, um dich bei deinem Orvian-Konto anzumelden. Warst du das nicht, ändere sofort dein Passwort.', 'Dein Anmeldecode'],
    reset: (_name, code) => ['Dein Code für ein neues Passwort: ' + code, 'Neues Passwort festlegen',
      'Gib diesen Code in der App ein und wähle dann ein neues Passwort. Deine gespeicherten Orte und Reisen bleiben erhalten.', 'Dein Code'],
    valid: '15 Minuten gültig · Mit niemandem teilen', validText: 'Der Code ist 15 Minuten gültig.',
    ignore: 'Wenn du das nicht angefordert hast, kannst du diese E-Mail ignorieren; an deinem Konto ändert sich nichts.',
    perks: [
      ['Mehr als 16.000 Orte in der Türkei', 'Antike Städte, Wasserfälle und versteckte Buchten warten auf der Karte.'],
      ['Route planen und losfahren', 'Füge Stopps hinzu und starte die Navigation.'],
      ['Jeder besuchte Ort in deinem Pass', 'Markiere, wo du warst, und sammle die Stempel.'],
    ],
  },
  page: {
    tagline: 'Entdecken, Wege finden, teilen.', shared: 'Mit Orvian geteilt', open: 'In Orvian öffnen', get: 'Orvian holen',
    directions: 'Route anzeigen', apple: 'In Apple Karten öffnen', google: 'In Google Maps öffnen', place: 'Geteilter Standort',
    route: (name) => name ? 'Route: ' + name : 'Geteilte Route', routeApple: 'Route in Apple Karten öffnen',
    noProfile: 'Profil nicht gefunden', noProfileText: 'Vielleicht wurde der Benutzername geändert oder das Konto gelöscht.',
    posts: { one: 'Beitrag', other: 'Beiträge' }, friends: { one: 'Freund', other: 'Freunde' }, traveller: 'Unterwegs mit Orvian', profile: 'Orvian-Profil',
    noPost: 'Beitrag nicht gefunden', noPostText: 'Er wurde vielleicht gelöscht oder nur mit Freunden geteilt.', posted: (name) => name + ' hat eine Entdeckung geteilt',
  },
};

const fr = {
  friend: 'Quelqu’un', photo: 'Photo', voice: 'Message vocal', tap: 'Touche pour voir.',
  people: (a, b, more) => !b ? a : !more ? `${a} et ${b}` : `${a}, ${b} et ${more} ${more === 1 ? 'autre' : 'autres'}`,
  push: {
    digest: ({ who, n }) => [`Tes amis ont partagé ${n} ${n === 1 ? 'publication' : 'publications'} aujourd’hui`, `Nouveaux lieux partagés par ${who}. Jette un œil au fil.`],
    pending: ({ name, more }) => ['Demande d’ami en attente', more
      ? `${name} et ${more} ${more === 1 ? 'autre personne' : 'autres personnes'} souhaitent t’ajouter à leurs amis.` : `${name} souhaite t’ajouter à ses amis.`],
    accepted: ({ name }) => ['Nouvelle amitié', `${name} a accepté ta demande d’ami.`],
    request: ({ name, handle }) => ['Demande d’ami', `${name} (@${handle}) t’a envoyé une demande d’ami.`],
    groupRequest: ({ name, group }) => ['Demande d’adhésion', `${name} veut rejoindre « ${group} ».`],
    groupAccepted: ({ group }) => ['Te voilà membre', `Ta demande pour « ${group} » est acceptée.`],
    groupEvent: ({ name, group, subject }) => [`${name} organise une rencontre`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`${name} t’offre Orvian Plus`, `Profite d’Orvian sans limites pendant ${days} jours.`],
    businessOk: ({ name }) => [`${name} est validé`, 'Ton profil professionnel est en ligne. Retrouve ses chiffres dans Réglages, Compte professionnel.'],
    businessNo: ({ name }) => [`${name} n’a pas été validé`, 'Ouvre la page Compte professionnel pour voir la raison et corriger tes informations.'],
    story: ({ name }) => `${name} a partagé une story`,
    post: ({ name }) => `${name} a partagé une nouvelle publication`,
    like: ({ name, subject }) => [name, subject ? `A aimé ta publication « ${subject} ».` : 'A aimé ta publication.'],
    milestone: ({ n, subject }) => [`${n} J’aime 🎉`, `${subject ? `« ${subject} »` : 'Ta publication'} a reçu ${n} J’aime.`],
    reply: ({ name }) => `${name} a répondu à ton commentaire`,
    comment: ({ name }) => `${name} a commenté ta publication`,
    commentReply: ({ name }) => `${name} a répondu dans les commentaires`,
    test: () => ['Orvian', 'Notifications activées. Les demandes d’amis, J’aime et commentaires arriveront ici.'],
    tripDeleted: ({ name, trip }) => ['Voyage partagé supprimé', `${name} a supprimé le voyage « ${trip} ».`],
    tripAdded: ({ name, trip }) => ['Voyage partagé', `${name} partage avec toi le voyage « ${trip} ».`],
    tripActivity: ({ name, trip, added, changed }) => ['Voyage partagé', added
      ? `${name} a ajouté ${added} ${added === 1 ? 'lieu' : 'lieux'} à « ${trip} »${changed ? ' et modifié le plan.' : '.'}` : `${name} a modifié le plan de « ${trip} ».`],
  },
  mail: {
    welcome: (name, code) => ['Bienvenue sur Orvian ! Ton code : ' + code, name ? `Salut ${name}, bonne route` : 'Bonne route',
      'Plus qu’une étape pour ouvrir ton compte. Saisis le code ci-dessous dans l’app et pars explorer.', 'Ton code de vérification'],
    verify: (_name, code) => ['Ton code de vérification : ' + code, 'Vérifie ton adresse e-mail',
      'Saisis ce code dans l’app pour confirmer que l’adresse e-mail de ton compte Orvian t’appartient.', 'Ton code de vérification'],
    login: (name, code) => ['Ton code de connexion Orvian : ' + code, name ? `Salut ${name}, tu te connectes` : 'Tu te connectes',
      'Saisis ce code dans l’app pour te connecter à ton compte Orvian. Si ce n’est pas toi, change tout de suite ton mot de passe.', 'Ton code de connexion'],
    reset: (_name, code) => ['Ton code de réinitialisation : ' + code, 'Choisis un nouveau mot de passe',
      'Saisis ce code dans l’app, puis choisis un nouveau mot de passe. Tes lieux enregistrés et tes voyages restent en place.', 'Ton code de réinitialisation'],
    valid: 'Valable 15 minutes · Ne le partage avec personne', validText: 'Le code est valable 15 minutes.',
    ignore: 'Si tu n’as pas fait cette demande, ignore cet e-mail ; rien ne change sur ton compte.',
    perks: [
      ['Plus de 16 000 lieux en Turquie', 'Cités antiques, cascades et criques cachées t’attendent sur la carte.'],
      ['Trace ton itinéraire et pars', 'Ajoute tes étapes et lance la navigation.'],
      ['Chaque lieu visité dans ton passeport', 'Marque les lieux que tu as vus et collectionne les tampons.'],
    ],
  },
  page: {
    tagline: 'Explore, trouve ta route, partage.', shared: 'Partagé avec Orvian', open: 'Ouvrir dans Orvian', get: 'Obtenir Orvian',
    directions: 'Obtenir l’itinéraire', apple: 'Ouvrir dans Plans', google: 'Ouvrir dans Google Maps', place: 'Lieu partagé',
    route: (name) => name ? 'Itinéraire : ' + name : 'Itinéraire partagé', routeApple: 'Ouvrir l’itinéraire dans Plans',
    noProfile: 'Profil introuvable', noProfileText: 'Le nom d’utilisateur a peut-être changé ou le compte a été supprimé.',
    posts: { one: 'publication', other: 'publications' }, friends: { one: 'ami', other: 'amis' }, traveller: 'En voyage avec Orvian', profile: 'Profil Orvian',
    noPost: 'Publication introuvable', noPostText: 'Elle a peut-être été supprimée ou partagée seulement avec des amis.', posted: (name) => name + ' a partagé une découverte',
  },
};

/** İspanyolcada "y", i sesiyle başlayan addan önce "e" olur (Ayşe e İrem). */
const y = (next) => /^(?:[iíİ]|hi(?![aeo]))/i.test(next) ? 'e' : 'y';
const es = {
  friend: 'Alguien', photo: 'Foto', voice: 'Mensaje de voz', tap: 'Toca para verla.',
  people: (a, b, more) => !b ? a : !more ? `${a} ${y(b)} ${b}` : `${a}, ${b} y ${more} más`,
  push: {
    digest: ({ who, n }) => [`Tus amigos compartieron ${n} ${n === 1 ? 'publicación' : 'publicaciones'} hoy`, `Nuevos lugares de ${who}. Échale un vistazo al Feed.`],
    pending: ({ name, more }) => ['Solicitud de amistad pendiente', more
      ? `${name} y ${more} ${more === 1 ? 'persona' : 'personas'} más quieren añadirte a sus amistades.` : `${name} quiere añadirte a sus amistades.`],
    accepted: ({ name }) => ['Nueva amistad', `${name} aceptó tu solicitud de amistad.`],
    request: ({ name, handle }) => ['Solicitud de amistad', `${name} (@${handle}) te envió una solicitud de amistad.`],
    groupRequest: ({ name, group }) => ['Solicitud para unirse', `${name} quiere unirse a «${group}».`],
    groupAccepted: ({ group }) => ['Ya eres miembro', `Se aprobó tu solicitud para «${group}».`],
    groupEvent: ({ name, group, subject }) => [`${name} organiza un encuentro`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`${name} te regaló Orvian Plus`, `Disfruta de Orvian sin límites durante ${days} días.`],
    businessOk: ({ name }) => [`${name} está aprobado`, 'Tu perfil de empresa ya es público. Consulta sus cifras en Ajustes, Cuenta de empresa.'],
    businessNo: ({ name }) => [`${name} no fue aprobado`, 'Abre la página Cuenta de empresa para ver el motivo y corregir tus datos.'],
    story: ({ name }) => `${name} compartió una historia`,
    post: ({ name }) => `${name} compartió una nueva publicación`,
    like: ({ name, subject }) => [name, subject ? `Le gustó tu publicación «${subject}».` : 'Le gustó tu publicación.'],
    milestone: ({ n, subject }) => [`${n} Me gusta 🎉`, `${subject ? `«${subject}»` : 'Tu publicación'} ya tiene ${n} Me gusta.`],
    reply: ({ name }) => `${name} respondió a tu comentario`,
    comment: ({ name }) => `${name} comentó tu publicación`,
    commentReply: ({ name }) => `${name} respondió en los comentarios`,
    test: () => ['Orvian', 'Notificaciones activadas. Aquí llegarán las solicitudes de amistad, los Me gusta y los comentarios.'],
    tripDeleted: ({ name, trip }) => ['Viaje compartido eliminado', `${name} eliminó el viaje «${trip}».`],
    tripAdded: ({ name, trip }) => ['Viaje compartido', `${name} te añadió al viaje «${trip}».`],
    tripActivity: ({ name, trip, added, changed }) => ['Viaje compartido', added
      ? `${name} añadió ${added} ${added === 1 ? 'lugar' : 'lugares'} a «${trip}»${changed ? ' y actualizó el plan.' : '.'}` : `${name} actualizó el plan de «${trip}».`],
  },
  mail: {
    welcome: (name, code) => ['¡Te damos la bienvenida a Orvian! Tu código: ' + code, name ? `Hola, ${name}: ¡buen viaje!` : '¡Buen viaje!',
      'Falta un último paso para abrir tu cuenta. Escribe el código en la app y empieza a explorar.', 'Tu código de verificación'],
    verify: (_name, code) => ['Tu código de verificación: ' + code, 'Verifica tu correo',
      'Escribe este código en la app para confirmar que el correo de tu cuenta de Orvian es tuyo.', 'Tu código de verificación'],
    login: (name, code) => ['Tu código de acceso a Orvian: ' + code, name ? `Hola, ${name}: estás iniciando sesión` : 'Estás iniciando sesión',
      'Escribe este código en la app para entrar en tu cuenta de Orvian. Si no eres tú, cambia la contraseña cuanto antes.', 'Tu código de acceso'],
    reset: (_name, code) => ['Tu código para cambiar la contraseña: ' + code, 'Vamos a cambiar tu contraseña',
      'Escribe este código en la app y elige una contraseña nueva. Tus lugares guardados y tus viajes se quedan como están.', 'Tu código'],
    valid: 'Válido durante 15 minutos · No lo compartas con nadie', validText: 'El código es válido durante 15 minutos.',
    ignore: 'Si no lo has pedido tú, ignora este correo; en tu cuenta no cambia nada.',
    perks: [
      ['Más de 16 000 lugares en Turquía', 'Ciudades antiguas, cascadas y calas escondidas te esperan en el mapa.'],
      ['Traza tu ruta y en marcha', 'Añade paradas y sal con la navegación.'],
      ['Cada lugar que visitas, en tu pasaporte', 'Marca los sitios donde has estado y colecciona los sellos.'],
    ],
  },
  page: {
    tagline: 'Explora, encuentra tu camino, comparte.', shared: 'Compartido con Orvian', open: 'Abrir en Orvian', get: 'Consigue Orvian',
    directions: 'Obtener indicaciones', apple: 'Abrir en Mapas de Apple', google: 'Abrir en Google Maps', place: 'Ubicación compartida',
    route: (name) => name ? 'Ruta: ' + name : 'Ruta compartida', routeApple: 'Abrir la ruta en Mapas de Apple',
    noProfile: 'Perfil no encontrado', noProfileText: 'Puede que el nombre de usuario haya cambiado o que la cuenta se haya eliminado.',
    posts: { one: 'publicación', other: 'publicaciones' }, friends: { one: 'amistad', other: 'amistades' }, traveller: 'De viaje con Orvian', profile: 'Perfil de Orvian',
    noPost: 'Publicación no encontrada', noPostText: 'Puede que se haya eliminado o que solo la vean sus amistades.', posted: (name) => name + ' compartió un descubrimiento',
  },
};

const it = {
  friend: 'Qualcuno', photo: 'Foto', voice: 'Messaggio vocale', tap: 'Tocca per vedere.',
  people: (a, b, more) => !b ? a : !more ? `${a} e ${b}` : `${a}, ${b} e ${more === 1 ? 'un’altra persona' : `altre ${more} persone`}`,
  push: {
    digest: ({ who, n }) => [`I tuoi amici hanno condiviso ${n} post oggi`, `Nuovi luoghi da ${who}. Dai un’occhiata al Feed.`],
    pending: ({ name, more }) => ['Richiesta di amicizia in attesa', more
      ? `${name} e ${more === 1 ? 'un’altra persona' : `altre ${more} persone`} vogliono aggiungerti agli amici.` : `${name} vuole aggiungerti agli amici.`],
    accepted: ({ name }) => ['Nuova amicizia', `${name} ha accettato la tua richiesta di amicizia.`],
    request: ({ name, handle }) => ['Richiesta di amicizia', `${name} (@${handle}) ti ha inviato una richiesta di amicizia.`],
    groupRequest: ({ name, group }) => ['Richiesta di adesione', `${name} vuole unirsi a «${group}».`],
    groupAccepted: ({ group }) => ['Sei nel gruppo', `La tua richiesta per «${group}» è stata accettata.`],
    groupEvent: ({ name, group, subject }) => [`${name} organizza un incontro`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`${name} ti ha regalato Orvian Plus`, `Orvian senza limiti per ${days} giorni.`],
    businessOk: ({ name }) => [`${name} è approvato`, 'Il tuo profilo aziendale è online. Trovi i numeri in Impostazioni, Account aziendale.'],
    businessNo: ({ name }) => [`${name} non è stato approvato`, 'Apri la pagina Account aziendale per vedere il motivo e correggere i dati.'],
    story: ({ name }) => `${name} ha condiviso una storia`,
    post: ({ name }) => `${name} ha condiviso un nuovo post`,
    like: ({ name, subject }) => [name, subject ? `Ha messo Mi piace al tuo post “${subject}”.` : 'Ha messo Mi piace al tuo post.'],
    milestone: ({ n, subject }) => [`${n} Mi piace 🎉`, `${subject ? `“${subject}”` : 'Il tuo post'} ha ricevuto ${n} Mi piace.`],
    reply: ({ name }) => `${name} ha risposto al tuo commento`,
    comment: ({ name }) => `${name} ha commentato il tuo post`,
    commentReply: ({ name }) => `${name} ha risposto nei commenti`,
    test: () => ['Orvian', 'Notifiche attive. Qui arriveranno richieste di amicizia, Mi piace e commenti.'],
    tripDeleted: ({ name, trip }) => ['Viaggio condiviso eliminato', `${name} ha eliminato il viaggio “${trip}”.`],
    tripAdded: ({ name, trip }) => ['Viaggio condiviso', `${name} condivide con te il viaggio “${trip}”.`],
    tripActivity: ({ name, trip, added, changed }) => ['Viaggio condiviso', added
      ? `${name} ha aggiunto ${added} ${added === 1 ? 'luogo' : 'luoghi'} a “${trip}”${changed ? ' e aggiornato il piano.' : '.'}` : `${name} ha aggiornato il piano di “${trip}”.`],
  },
  mail: {
    welcome: (name, code) => ['Ti diamo il benvenuto su Orvian! Il tuo codice: ' + code, name ? `Ciao ${name}, buon viaggio` : 'Buon viaggio',
      'Manca un ultimo passo per aprire il tuo account. Inserisci il codice nell’app e inizia a esplorare.', 'Il tuo codice di verifica'],
    verify: (_name, code) => ['Il tuo codice di verifica: ' + code, 'Verifica la tua email',
      'Inserisci questo codice nell’app per confermare che l’indirizzo email del tuo account Orvian è tuo.', 'Il tuo codice di verifica'],
    login: (name, code) => ['Il tuo codice di accesso a Orvian: ' + code, name ? `Ciao ${name}, stai accedendo` : 'Stai accedendo',
      'Inserisci questo codice nell’app per accedere al tuo account Orvian. Se non sei tu, cambia subito la password.', 'Il tuo codice di accesso'],
    reset: (_name, code) => ['Il tuo codice per reimpostare la password: ' + code, 'Reimpostiamo la password',
      'Inserisci questo codice nell’app, poi scegli una nuova password. I luoghi salvati e i viaggi restano al loro posto.', 'Il tuo codice'],
    valid: 'Valido per 15 minuti · Non condividerlo con nessuno', validText: 'Il codice è valido per 15 minuti.',
    ignore: 'Se non hai fatto tu questa richiesta, ignora questa email: sul tuo account non cambia nulla.',
    perks: [
      ['Oltre 16.000 luoghi in Turchia', 'Città antiche, cascate e calette nascoste ti aspettano sulla mappa.'],
      ['Traccia l’itinerario e parti', 'Aggiungi le tappe e avvia la navigazione.'],
      ['Ogni luogo visitato nel tuo passaporto', 'Segna i posti visitati e colleziona i timbri.'],
    ],
  },
  page: {
    tagline: 'Esplora, trova la strada, condividi.', shared: 'Condiviso con Orvian', open: 'Apri in Orvian', get: 'Scarica Orvian',
    directions: 'Ottieni indicazioni', apple: 'Apri in Mappe di Apple', google: 'Apri in Google Maps', place: 'Posizione condivisa',
    route: (name) => name ? 'Itinerario: ' + name : 'Itinerario condiviso', routeApple: 'Apri l’itinerario in Mappe di Apple',
    noProfile: 'Profilo non trovato', noProfileText: 'Il nome utente potrebbe essere cambiato o l’account eliminato.',
    posts: { other: 'post' }, friends: { one: 'amico', other: 'amici' }, traveller: 'In viaggio con Orvian', profile: 'Profilo Orvian',
    noPost: 'Post non trovato', noPostText: 'Potrebbe essere stato eliminato o condiviso solo con gli amici.', posted: (name) => name + ' ha condiviso una scoperta',
  },
};

const ruPosts = { one: 'публикация', few: 'публикации', other: 'публикаций' };
const ru = {
  friend: 'Ваш друг', photo: 'Фото', voice: 'Голосовое сообщение', tap: 'Нажмите, чтобы посмотреть.',
  people: (a, b, more) => !b ? a : !more ? `${a} и ${b}` : `${a}, ${b} и ещё ${more}`,
  push: {
    digest: ({ who, n }) => [`Сегодня у ваших друзей ${n} ${plural('ru', n, { one: 'новая', other: 'новых', few: 'новые' })} ${plural('ru', n, ruPosts)}`, `Новые места: ${who}. Загляните в ленту.`],
    pending: ({ name, more }) => ['Заявка в друзья ждёт ответа', more
      ? `${name} и ещё ${more} ${plural('ru', more, { few: 'человека', other: 'человек' })} хотят добавить вас в друзья.` : `${name} хочет добавить вас в друзья.`],
    accepted: ({ name }) => ['Новый друг', `${name} теперь у вас в друзьях.`],
    request: ({ name, handle }) => ['Заявка в друзья', `${name} (@${handle}) хочет добавить вас в друзья.`],
    groupRequest: ({ name, group }) => ['Запрос на вступление', `${name} хочет вступить в группу «${group}».`],
    groupAccepted: ({ group }) => ['Вы в группе', `Ваш запрос в группу «${group}» одобрен.`],
    groupEvent: ({ name, group, subject }) => [`${name} организует встречу`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`Orvian Plus в подарок от ${name}`, `${days} дней Orvian без ограничений.`],
    businessOk: ({ name }) => [`${name}: профиль одобрен`, 'Профиль компании опубликован. Статистика в настройках, раздел «Аккаунт компании».'],
    businessNo: ({ name }) => [`${name}: профиль не одобрен`, 'Откройте раздел «Аккаунт компании», чтобы узнать причину и исправить данные.'],
    story: ({ name }) => `${name}: новая история`,
    post: ({ name }) => `${name}: новая публикация`,
    like: ({ name, subject }) => [name, subject ? `Нравится ваша публикация «${subject}».` : 'Нравится ваша публикация.'],
    milestone: ({ n, subject }) => [`${n} отметок «Нравится» 🎉`, `${subject ? `Публикация «${subject}»` : 'Ваша публикация'} понравилась ${n} людям.`],
    reply: ({ name }) => `${name}: ответ на ваш комментарий`,
    comment: ({ name }) => `${name}: комментарий к вашей публикации`,
    commentReply: ({ name }) => `${name}: ответ в комментариях`,
    test: () => ['Orvian', 'Уведомления включены. Сюда будут приходить заявки в друзья, отметки «Нравится» и комментарии.'],
    tripDeleted: ({ name, trip }) => ['Общая поездка удалена', `${name}: поездка «${trip}» удалена.`],
    tripAdded: ({ name, trip }) => ['Общая поездка', `${name} делится с вами поездкой «${trip}».`],
    tripActivity: ({ name, trip, added, changed }) => ['Общая поездка', added
      ? `${name}: ${added} ${plural('ru', added, { one: 'новое место', few: 'новых места', other: 'новых мест' })} в поездке «${trip}»${changed ? ', план обновлён.' : '.'}` : `${name}: план поездки «${trip}» обновлён.`],
  },
  mail: {
    welcome: (name, code) => ['Добро пожаловать в Orvian! Ваш код: ' + code, name ? `${name}, счастливого пути!` : 'Счастливого пути!',
      'Остался один шаг, чтобы создать аккаунт. Введите код из письма в приложении и начинайте открывать новое.', 'Код подтверждения'],
    verify: (_name, code) => ['Код подтверждения почты: ' + code, 'Подтвердите эл. почту',
      'Введите этот код в приложении, чтобы подтвердить, что адрес почты в аккаунте Orvian принадлежит вам.', 'Код подтверждения'],
    login: (name, code) => ['Код для входа в Orvian: ' + code, name ? `${name}, вы входите в аккаунт` : 'Вы входите в аккаунт',
      'Введите этот код в приложении, чтобы войти в аккаунт Orvian. Если это не вы, сразу смените пароль.', 'Код для входа'],
    reset: (_name, code) => ['Код для сброса пароля: ' + code, 'Зададим новый пароль',
      'Введите этот код в приложении и придумайте новый пароль. Сохранённые места и поездки останутся на месте.', 'Код для сброса'],
    valid: 'Действует 15 минут · Никому не сообщайте', validText: 'Код действует 15 минут.',
    ignore: 'Если вы этого не запрашивали, не обращайте внимания на письмо: в аккаунте ничего не изменится.',
    perks: [
      ['Более 16 000 мест в Турции', 'Античные города, водопады и укромные бухты ждут вас на карте.'],
      ['Постройте маршрут и в путь', 'Добавьте остановки и включите навигацию.'],
      ['Каждое посещённое место в паспорте', 'Отмечайте, где вы побывали, и собирайте штампы.'],
    ],
  },
  page: {
    tagline: 'Открывайте, находите путь, делитесь.', shared: 'Отправлено из Orvian', open: 'Открыть в Orvian', get: 'Скачать Orvian',
    directions: 'Проложить маршрут', apple: 'Открыть в Apple Картах', google: 'Открыть в Google Картах', place: 'Место на карте',
    route: (name) => name ? 'Маршрут: ' + name : 'Маршрут на карте', routeApple: 'Открыть маршрут в Apple Картах',
    noProfile: 'Профиль не найден', noProfileText: 'Возможно, имя пользователя изменилось или аккаунт удалён.',
    posts: ruPosts, friends: { one: 'друг', few: 'друга', other: 'друзей' }, traveller: 'Путешествует с Orvian', profile: 'Профиль Orvian',
    noPost: 'Публикация не найдена', noPostText: 'Возможно, она удалена или доступна только друзьям.', posted: (name) => name + ': новое открытие',
  },
};

const az = {
  friend: 'Bir dostunuz', photo: 'Foto', voice: 'Səsli mesaj', tap: 'Baxmaq üçün toxunun.',
  people: (a, b, more) => !b ? a : !more ? `${a} və ${b}` : `${a}, ${b} və daha ${more} nəfər`,
  push: {
    digest: ({ who, n }) => [`Dostlarınız bu gün ${n} paylaşım edib`, `${who} yeni yerlər paylaşıb. Lentə göz atın.`],
    pending: ({ name, more }) => ['Dostluq istəyi gözləyir', more ? `${name} və daha ${more} nəfər sizi dost kimi əlavə etmək istəyir.` : `${name} sizi dost kimi əlavə etmək istəyir.`],
    accepted: ({ name }) => ['Yeni dost', `${name} dostluq istəyinizi qəbul etdi.`],
    request: ({ name, handle }) => ['Dostluq istəyi', `${name} (@${handle}) sizə dostluq istəyi göndərdi.`],
    groupRequest: ({ name, group }) => ['Qrupa qoşulma istəyi', `${name} “${group}” qrupuna qoşulmaq istəyir.`],
    groupAccepted: ({ group }) => ['Qrupa qoşuldun', `“${group}” qrupu üçün istəyin təsdiqləndi.`],
    groupEvent: ({ name, group, subject }) => [`${name} görüş təşkil edir`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`${name} sizə Orvian Plus hədiyyə etdi`, `${days} gün limitsiz Orvian sizindir.`],
    businessOk: ({ name }) => [`${name} təsdiqləndi`, 'Biznes profilin yayımdadır. Rəqəmlərini Ayarlardakı Biznes hesabı səhifəsindən izləyə bilərsən.'],
    businessNo: ({ name }) => [`${name} təsdiqlənmədi`, 'Səbəbini görüb məlumatlarını düzəltmək üçün Biznes hesabı səhifəsini aç.'],
    story: ({ name }) => `${name} hekayə paylaşdı`,
    post: ({ name }) => `${name} yeni paylaşım etdi`,
    like: ({ name, subject }) => [name, subject ? `“${subject}” paylaşımınızı bəyəndi.` : 'Paylaşımınızı bəyəndi.'],
    milestone: ({ n, subject }) => [`${n} bəyənmə 🎉`, `${subject ? `“${subject}”` : 'Paylaşımınız'} ${n} nəfərin bəyənməsini topladı.`],
    reply: ({ name }) => `${name} şərhinizə cavab verdi`,
    comment: ({ name }) => `${name} paylaşımınıza şərh yazdı`,
    commentReply: ({ name }) => `${name} şərhlərə cavab verdi`,
    test: () => ['Orvian', 'Bildirişlər açıqdır. Dostluq istəkləri, bəyənmələr və şərhlər bura gələcək.'],
    tripDeleted: ({ name, trip }) => ['Ortaq səfər silindi', `${name} “${trip}” səfərini sildi.`],
    tripAdded: ({ name, trip }) => ['Ortaq səfər', `${name} sizi “${trip}” səfərinə əlavə etdi.`],
    tripActivity: ({ name, trip, added, changed }) => ['Ortaq səfər', added
      ? `${name} “${trip}” səfərinə ${added} yer əlavə etdi${changed ? ' və planı yenilədi.' : '.'}` : `${name} “${trip}” səfərinin planını yenilədi.`],
  },
  mail: {
    welcome: (name, code) => ['Orvian-a xoş gəlmisiniz! Kodunuz: ' + code, name ? `Salam, ${name}! Yolunuz açıq olsun` : 'Yolunuz açıq olsun',
      'Hesabınızı açmağa bir addım qaldı. Aşağıdakı kodu tətbiqə yazın və kəşfə başlayın.', 'Təsdiq kodunuz'],
    verify: (_name, code) => ['E-poçt təsdiq kodunuz: ' + code, 'E-poçtunuzu təsdiqləyin',
      'Orvian hesabınızdakı e-poçt ünvanının sizə məxsus olduğunu təsdiqləmək üçün bu kodu tətbiqə yazın.', 'Təsdiq kodunuz'],
    login: (name, code) => ['Orvian giriş kodunuz: ' + code, name ? `Salam, ${name}! Hesabınıza daxil olursunuz` : 'Hesabınıza daxil olursunuz',
      'Orvian hesabınıza daxil olmaq üçün bu kodu tətbiqə yazın. Bu siz deyilsinizsə, şifrənizi dərhal dəyişin.', 'Giriş kodunuz'],
    reset: (_name, code) => ['Şifrə yeniləmə kodunuz: ' + code, 'Şifrənizi yeniləyək',
      'Bu kodu tətbiqə yazın, sonra yeni şifrənizi seçin. Saxladığınız yerlər və səfərlər yerində qalır.', 'Yeniləmə kodunuz'],
    valid: '15 dəqiqə etibarlıdır · Heç kimlə paylaşmayın', validText: 'Kod 15 dəqiqə etibarlıdır.',
    ignore: 'Bu istəyi siz göndərməmisinizsə, məktubu nəzərə almayın; hesabınızda heç nə dəyişmir.',
    perks: [
      ['Türkiyədə 16.000-dən çox yer', 'Antik şəhərlər, şəlalələr və gizli körfəzlər xəritədə sizi gözləyir.'],
      ['Marşrutu çəkin, yola çıxın', 'Dayanacaqlarınızı əlavə edin və naviqasiyanı başladın.'],
      ['Getdiyiniz hər yer pasportunuzda', 'Gəzdiyiniz yerləri işarələyin, möhürləri toplayın.'],
    ],
  },
  page: {
    tagline: 'Kəşf edin, yol tapın, paylaşın.', shared: 'Orvian ilə paylaşıldı', open: 'Orvian-da açın', get: 'Orvian-ı yükləyin',
    directions: 'Yol tarifi al', apple: 'Apple Maps-da açın', google: 'Google Maps-da açın', place: 'Paylaşılan yer',
    route: (name) => name ? name + ' marşrutu' : 'Paylaşılan marşrut', routeApple: 'Marşrutu Apple Maps-da açın',
    noProfile: 'Profil tapılmadı', noProfileText: 'İstifadəçi adı dəyişmiş və ya hesab silinmiş ola bilər.',
    posts: { other: 'paylaşım' }, friends: { other: 'dost' }, traveller: 'Orvian səyahətçisi', profile: 'Orvian profili',
    noPost: 'Paylaşım tapılmadı', noPostText: 'Silinmiş və ya yalnız dostlara açıq ola bilər.', posted: (name) => name + ' bir kəşf paylaşdı',
  },
};

const ja = {
  friend: '友だち', photo: '写真', voice: 'ボイスメッセージ', tap: 'タップして表示',
  people: (a, b, more) => !b ? `${a}さん` : !more ? `${a}さんと${b}さん` : `${a}さん、${b}さん、ほか${more}人`,
  push: {
    digest: ({ who, n }) => [`今日、友だちが${n}件投稿しました`, `${who}が新しい場所をシェアしました。フィードを見てみましょう。`],
    pending: ({ name, more }) => ['友だちリクエストが届いています', more ? `${name}さんほか${more}人からの友だちリクエストに、まだ返信していません。` : `${name}さんからの友だちリクエストに、まだ返信していません。`],
    accepted: ({ name }) => ['新しい友だち', `${name}さんが友だちリクエストを承認しました。`],
    request: ({ name, handle }) => ['友だちリクエスト', `${name}さん（@${handle}）から友だちリクエストが届きました。`],
    groupRequest: ({ name, group }) => ['参加リクエスト', `${name}さんが「${group}」への参加を希望しています。`],
    groupAccepted: ({ group }) => ['グループに参加しました', `「${group}」への参加が承認されました。`],
    groupEvent: ({ name, group, subject }) => [`${name}さんが集まりを企画しています`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`${name}さんからOrvian Plusのプレゼント`, `${days}日間、制限なしで使えます。`],
    businessOk: ({ name }) => [`${name}が承認されました`, 'ビジネスプロフィールを公開しました。数値は設定の「ビジネスアカウント」で確認できます。'],
    businessNo: ({ name }) => [`${name}は承認されませんでした`, '「ビジネスアカウント」を開いて理由を確認し、情報を修正してください。'],
    story: ({ name }) => `${name}さんがストーリーをシェアしました`,
    post: ({ name }) => `${name}さんが新しい投稿をしました`,
    like: ({ name, subject }) => [name, subject ? `あなたの投稿「${subject}」にいいねしました。` : 'あなたの投稿にいいねしました。'],
    milestone: ({ n, subject }) => [`いいね${n}件 🎉`, `${subject ? `「${subject}」` : 'あなたの投稿'}に${n}件のいいねが集まりました。`],
    reply: ({ name }) => `${name}さんがあなたのコメントに返信しました`,
    comment: ({ name }) => `${name}さんがコメントしました`,
    commentReply: ({ name }) => `${name}さんがコメント欄で返信しました`,
    test: () => ['Orvian', '通知がオンになりました。友だちリクエスト、いいね、コメントがここに届きます。'],
    tripDeleted: ({ name, trip }) => ['共有の旅行が削除されました', `${name}さんが旅行「${trip}」を削除しました。`],
    tripAdded: ({ name, trip }) => ['共有の旅行', `${name}さんがあなたを旅行「${trip}」に追加しました。`],
    tripActivity: ({ name, trip, added, changed }) => ['共有の旅行', added
      ? `${name}さんが「${trip}」に${added}か所追加${changed ? 'し、プランを更新しました。' : 'しました。'}` : `${name}さんが「${trip}」のプランを更新しました。`],
  },
  mail: {
    welcome: (name, code) => ['Orvianへようこそ！確認コード：' + code, name ? `${name}さん、よい旅を` : 'よい旅を',
      'アカウント作成まであと一歩です。下のコードをアプリに入力して、旅を始めましょう。', '確認コード'],
    verify: (_name, code) => ['メール確認コード：' + code, 'メールアドレスの確認',
      'Orvianアカウントのメールアドレスがご本人のものであることを確認するため、このコードをアプリに入力してください。', '確認コード'],
    login: (name, code) => ['Orvianのログインコード：' + code, name ? `${name}さん、ログインの確認です` : 'ログインの確認',
      'このコードをアプリに入力すると、Orvianアカウントにログインできます。心当たりがない場合は、すぐにパスワードを変更してください。', 'ログインコード'],
    reset: (_name, code) => ['パスワード再設定コード：' + code, 'パスワードを再設定しましょう',
      'このコードをアプリに入力し、新しいパスワードを設定してください。保存した場所や旅行はそのまま残ります。', '再設定コード'],
    valid: '15分間有効・他の人に教えないでください', validText: 'コードの有効期限は15分です。',
    ignore: '心当たりがない場合は、このメールは無視してください。アカウントに変更はありません。',
    perks: [
      ['トルコの16,000か所以上のスポット', '古代都市、滝、隠れた入り江が地図で待っています。'],
      ['ルートを決めて出発', '立ち寄り先を追加して、ナビを始めましょう。'],
      ['訪れた場所はパスポートに', '行った場所を記録して、スタンプを集めましょう。'],
    ],
  },
  page: {
    tagline: '見つけて、たどり着いて、シェア。', shared: 'Orvianでシェアされました', open: 'Orvianで開く', get: 'Orvianを入手',
    directions: '経路を表示', apple: 'Appleマップで開く', google: 'Googleマップで開く', place: '共有された場所',
    route: (name) => name ? name + 'へのルート' : '共有されたルート', routeApple: 'ルートをAppleマップで開く',
    noProfile: 'プロフィールが見つかりません', noProfileText: 'ユーザー名が変更されたか、アカウントが削除された可能性があります。',
    posts: { other: '投稿' }, friends: { other: '友だち' }, traveller: 'Orvianの旅人', profile: 'Orvianプロフィール',
    noPost: '投稿が見つかりません', noPostText: '削除されたか、友だちにのみ公開されている可能性があります。', posted: (name) => name + 'さんが発見をシェアしました',
  },
};

const zh = {
  friend: '你的好友', photo: '照片', voice: '语音消息', tap: '点按查看。',
  people: (a, b, more) => !b ? a : !more ? `${a}和${b}` : `${a}、${b}和另外${more}人`,
  push: {
    digest: ({ who, n }) => [`你的好友今天发布了${n}条动态`, `${who}分享了新地点，去动态看看吧。`],
    pending: ({ name, more }) => ['有好友请求待处理', more ? `${name}和另外${more}人想加你为好友。` : `${name}想加你为好友。`],
    accepted: ({ name }) => ['新好友', `${name}接受了你的好友请求。`],
    request: ({ name, handle }) => ['好友请求', `${name}（@${handle}）向你发送了好友请求。`],
    groupRequest: ({ name, group }) => ['加入申请', `${name} 想加入“${group}”。`],
    groupAccepted: ({ group }) => ['你已加入群组', `你加入“${group}”的申请已通过。`],
    groupEvent: ({ name, group, subject }) => [`${name} 正在组织聚会`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`${name}送你 Orvian Plus`, `${days} 天内无限制使用 Orvian。`],
    businessOk: ({ name }) => [`${name} 已通过审核`, '你的商家主页已上线。可在设置的“商家账号”中查看数据。'],
    businessNo: ({ name }) => [`${name} 未通过审核`, '打开“商家账号”页面查看原因并修改资料。'],
    story: ({ name }) => `${name}分享了快拍`,
    post: ({ name }) => `${name}发布了新帖子`,
    like: ({ name, subject }) => [name, subject ? `赞了你的帖子“${subject}”。` : '赞了你的帖子。'],
    milestone: ({ n, subject }) => [`获得${n}个赞 🎉`, `${subject ? `“${subject}”` : '你的帖子'}获得了${n}个赞。`],
    reply: ({ name }) => `${name}回复了你的评论`,
    comment: ({ name }) => `${name}评论了你的帖子`,
    commentReply: ({ name }) => `${name}在评论中回复了`,
    test: () => ['Orvian', '通知已开启。好友请求、点赞和评论会发送到这里。'],
    tripDeleted: ({ name, trip }) => ['共享行程已删除', `${name}删除了行程“${trip}”。`],
    tripAdded: ({ name, trip }) => ['共享行程', `${name}把你加入了行程“${trip}”。`],
    tripActivity: ({ name, trip, added, changed }) => ['共享行程', added
      ? `${name}向“${trip}”添加了${added}个地点${changed ? '，并更新了计划。' : '。'}` : `${name}更新了“${trip}”的计划。`],
  },
  mail: {
    welcome: (name, code) => ['欢迎来到 Orvian！你的验证码：' + code, name ? `${name}，旅途愉快` : '旅途愉快',
      '只差一步就能创建账号。在 App 中输入下方验证码，开始探索吧。', '你的验证码'],
    verify: (_name, code) => ['邮箱验证码：' + code, '验证你的邮箱',
      '在 App 中输入此验证码，确认 Orvian 账号的邮箱地址属于你。', '邮箱验证码'],
    login: (name, code) => ['Orvian 登录验证码：' + code, name ? `${name}，你正在登录` : '你正在登录',
      '在 App 中输入此验证码即可登录 Orvian 账号。如果不是你本人操作，请立即修改密码。', '登录验证码'],
    reset: (_name, code) => ['重置密码验证码：' + code, '重置你的密码',
      '在 App 中输入此验证码，然后设置新密码。你收藏的地点和行程都会保留。', '重置验证码'],
    valid: '15 分钟内有效 · 请勿告诉他人', validText: '验证码 15 分钟内有效。',
    ignore: '如果不是你本人操作，请忽略此邮件，你的账号不会有任何变化。',
    perks: [
      ['土耳其 16,000 多个地点', '古城、瀑布和隐秘海湾，都在地图上等你。'],
      ['规划路线，马上出发', '添加站点，开始导航。'],
      ['去过的地方都在护照里', '标记去过的地方，收集印章。'],
    ],
  },
  page: {
    tagline: '探索、寻路、分享。', shared: '来自 Orvian 的分享', open: '在 Orvian 中打开', get: '获取 Orvian',
    directions: '获取路线', apple: '在 Apple 地图中打开', google: '在 Google 地图中打开', place: '分享的位置',
    route: (name) => name ? `前往${name}的路线` : '分享的路线', routeApple: '在 Apple 地图中打开路线',
    noProfile: '找不到该主页', noProfileText: '用户名可能已更改，或账号已删除。',
    posts: { other: '帖子' }, friends: { other: '好友' }, traveller: 'Orvian 旅行者', profile: 'Orvian 主页',
    noPost: '找不到该帖子', noPostText: '它可能已被删除，或仅对好友可见。', posted: (name) => name + '分享了一个发现',
  },
};

const ko = {
  friend: '친구', photo: '사진', voice: '음성 메시지', tap: '탭하여 확인하세요.',
  people: (a, b, more) => !b ? `${a}님` : !more ? `${a}님과 ${b}님` : `${a}님, ${b}님 외 ${more}명`,
  push: {
    digest: ({ who, n }) => [`오늘 친구들이 게시물 ${n}개를 올렸어요`, `${who}이 새로운 장소를 공유했어요. 피드를 확인해 보세요.`],
    pending: ({ name, more }) => ['친구 요청이 기다리고 있어요', more ? `${name}님 외 ${more}명이 친구가 되고 싶어 해요.` : `${name}님이 친구가 되고 싶어 해요.`],
    accepted: ({ name }) => ['새 친구', `${name}님이 친구 요청을 수락했어요.`],
    request: ({ name, handle }) => ['친구 요청', `${name}(@${handle})님이 친구 요청을 보냈어요.`],
    groupRequest: ({ name, group }) => ['가입 요청', `${name}님이 ‘${group}’ 그룹에 가입하고 싶어 해요.`],
    groupAccepted: ({ group }) => ['그룹에 가입했어요', `‘${group}’ 가입 요청이 승인됐어요.`],
    groupEvent: ({ name, group, subject }) => [`${name}님이 모임을 계획하고 있어요`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`${name}님이 Orvian Plus를 선물했어요`, `${days}일 동안 제한 없이 이용하세요.`],
    businessOk: ({ name }) => [`${name} 승인 완료`, '비즈니스 프로필이 공개되었습니다. 설정의 비즈니스 계정에서 수치를 확인하세요.'],
    businessNo: ({ name }) => [`${name} 승인되지 않음`, '비즈니스 계정 페이지에서 이유를 확인하고 정보를 수정하세요.'],
    story: ({ name }) => `${name}님이 스토리를 공유했어요`,
    post: ({ name }) => `${name}님이 새 게시물을 올렸어요`,
    like: ({ name, subject }) => [name, subject ? `게시물 ‘${subject}’을(를) 좋아해요.` : '내 게시물을 좋아해요.'],
    milestone: ({ n, subject }) => [`좋아요 ${n}개 🎉`, `${subject ? `‘${subject}’ 게시물이` : '내 게시물이'} 좋아요 ${n}개를 받았어요.`],
    reply: ({ name }) => `${name}님이 내 댓글에 답글을 남겼어요`,
    comment: ({ name }) => `${name}님이 댓글을 남겼어요`,
    commentReply: ({ name }) => `${name}님이 댓글에 답글을 남겼어요`,
    test: () => ['Orvian', '알림이 켜졌어요. 친구 요청, 좋아요, 댓글이 여기로 도착해요.'],
    tripDeleted: ({ name, trip }) => ['공유 여행이 삭제됐어요', `${name}님이 ‘${trip}’ 여행을 삭제했어요.`],
    tripAdded: ({ name, trip }) => ['공유 여행', `${name}님이 ‘${trip}’ 여행에 초대했어요.`],
    tripActivity: ({ name, trip, added, changed }) => ['공유 여행', added
      ? `${name}님이 ‘${trip}’에 장소 ${added}곳을 추가${changed ? '하고 일정을 바꿨어요.' : '했어요.'}` : `${name}님이 ‘${trip}’ 일정을 바꿨어요.`],
  },
  mail: {
    welcome: (name, code) => ['Orvian에 오신 것을 환영해요! 코드: ' + code, name ? `${name}님, 즐거운 여행 되세요` : '즐거운 여행 되세요',
      '계정을 만들기까지 한 단계 남았어요. 아래 코드를 앱에 입력하고 탐험을 시작하세요.', '인증 코드'],
    verify: (_name, code) => ['이메일 인증 코드: ' + code, '이메일을 인증해 주세요',
      'Orvian 계정의 이메일 주소가 본인 것인지 확인하려면 이 코드를 앱에 입력하세요.', '인증 코드'],
    login: (name, code) => ['Orvian 로그인 코드: ' + code, name ? `${name}님, 로그인 중이에요` : '로그인 중이에요',
      '이 코드를 앱에 입력하면 Orvian 계정에 로그인할 수 있어요. 본인이 아니라면 바로 비밀번호를 바꾸세요.', '로그인 코드'],
    reset: (_name, code) => ['비밀번호 재설정 코드: ' + code, '비밀번호를 다시 설정해요',
      '이 코드를 앱에 입력한 다음 새 비밀번호를 정하세요. 저장한 장소와 여행은 그대로 남아 있어요.', '재설정 코드'],
    valid: '15분 동안 유효 · 다른 사람과 공유하지 마세요', validText: '코드는 15분 동안 유효해요.',
    ignore: '요청한 적이 없다면 이 메일은 무시하세요. 계정에는 아무 변화가 없어요.',
    perks: [
      ['튀르키예의 16,000곳이 넘는 장소', '고대 도시, 폭포, 숨은 만이 지도에서 기다려요.'],
      ['경로를 정하고 출발', '경유지를 추가하고 내비게이션을 시작하세요.'],
      ['다녀온 곳은 모두 여권에', '다녀온 곳을 표시하고 도장을 모으세요.'],
    ],
  },
  page: {
    tagline: '발견하고, 길을 찾고, 나눠요.', shared: 'Orvian으로 공유됨', open: 'Orvian에서 열기', get: 'Orvian 받기',
    directions: '길찾기', apple: 'Apple 지도에서 열기', google: 'Google 지도에서 열기', place: '공유된 위치',
    route: (name) => name ? name + ' 가는 길' : '공유된 경로', routeApple: 'Apple 지도에서 경로 열기',
    noProfile: '프로필을 찾을 수 없어요', noProfileText: '사용자 이름이 바뀌었거나 계정이 삭제되었을 수 있어요.',
    posts: { other: '게시물' }, friends: { other: '친구' }, traveller: 'Orvian 여행자', profile: 'Orvian 프로필',
    noPost: '게시물을 찾을 수 없어요', noPostText: '삭제되었거나 친구에게만 공개되었을 수 있어요.', posted: (name) => name + '님이 발견한 곳을 공유했어요',
  },
};

const arCount = (n, forms) => n === 1 ? forms.one : n === 2 ? forms.two : `${n} ${plural('ar', n, forms)}`;
const arPosts = { few: 'منشورات', many: 'منشورًا', other: 'منشور' };
const ar = {
  friend: 'أحد أصدقائك', photo: 'صورة', voice: 'رسالة صوتية', tap: 'المس للعرض.',
  people: (a, b, more) => !b ? a : !more ? `${a} و${b}` : `${a} و${b} و${arCount(more, { one: 'شخص آخر', two: 'شخصان آخران', few: 'آخرين', other: 'آخرين' })}`,
  push: {
    digest: ({ who, n }) => [`شارك أصدقاؤك اليوم ${arCount(n, { ...arPosts, one: 'منشورًا واحدًا', two: 'منشورين' })}`, `أماكن جديدة من ${who}. ألقِ نظرة على آخر المنشورات.`],
    pending: ({ name, more }) => ['طلب صداقة في الانتظار', more ? `${name} و${arCount(more, { one: 'شخص آخر', two: 'شخصان آخران', few: 'أشخاص آخرين', many: 'شخصًا آخر', other: 'شخص آخر' })} بانتظار ردك على طلب الصداقة.` : `لديك طلب صداقة من ${name}.`],
    accepted: ({ name }) => ['صديق جديد', `أصبحت أنت و${name} صديقين.`],
    request: ({ name, handle }) => ['طلب صداقة', `لديك طلب صداقة من ${name} (@${handle}).`],
    groupRequest: ({ name, group }) => ['طلب انضمام', `${name} يريد الانضمام إلى «${group}».`],
    groupAccepted: ({ group }) => ['أصبحت عضوًا', `تمت الموافقة على طلبك للانضمام إلى «${group}».`],
    groupEvent: ({ name, group, subject }) => [`${name} ينظّم لقاءً`, `${group}: ${subject}`],
    plusGift: ({ name, days }) => [`هدية Orvian Plus من ${name}`, `استخدم Orvian بلا حدود لمدة ${days} أيام.`],
    businessOk: ({ name }) => [`تمت الموافقة على ${name}`, 'ملف نشاطك التجاري منشور الآن. تابع أرقامه من الإعدادات، حساب النشاط التجاري.'],
    businessNo: ({ name }) => [`لم تتم الموافقة على ${name}`, 'افتح صفحة حساب النشاط التجاري لمعرفة السبب وتصحيح بياناتك.'],
    story: ({ name }) => `قصة جديدة من ${name}`,
    post: ({ name }) => `منشور جديد من ${name}`,
    like: ({ name, subject }) => [name, subject ? `إعجاب بمنشورك «${subject}».` : 'إعجاب بمنشورك.'],
    milestone: ({ n, subject }) => [`${arCount(n, { one: 'إعجاب واحد', two: 'إعجابان', few: 'إعجابات', many: 'إعجابًا', other: 'إعجاب' })} 🎉`, `عدد الإعجابات على ${subject ? `«${subject}»` : 'منشورك'}: ${n}.`],
    reply: ({ name }) => `رد من ${name} على تعليقك`,
    comment: ({ name }) => `تعليق جديد من ${name}`,
    commentReply: ({ name }) => `رد جديد من ${name} في التعليقات`,
    test: () => ['Orvian', 'الإشعارات مفعّلة. ستصلك هنا طلبات الصداقة والإعجابات والتعليقات.'],
    tripDeleted: ({ name, trip }) => ['حُذفت رحلة مشتركة', `حُذفت الرحلة «${trip}» من قِبل ${name}.`],
    tripAdded: ({ name, trip }) => ['رحلة مشتركة', `دعوة من ${name}: أنت الآن ضمن الرحلة «${trip}».`],
    tripActivity: ({ name, trip, added, changed }) => ['رحلة مشتركة', added
      ? `${name}: ${arCount(added, { one: 'مكان جديد', two: 'مكانان جديدان', few: 'أماكن جديدة', many: 'مكانًا جديدًا', other: 'مكان جديد' })} في الرحلة «${trip}»${changed ? '، مع تحديث الخطة.' : '.'}` : `${name}: تحديث على خطة الرحلة «${trip}».`],
  },
  mail: {
    welcome: (name, code) => ['أهلًا بك في Orvian! الرمز: ' + code, name ? `أهلًا ${name}، رحلة موفقة` : 'رحلة موفقة',
      'بقيت خطوة واحدة لفتح حسابك. اكتب الرمز أدناه في التطبيق وابدأ الاستكشاف.', 'رمز التحقق'],
    verify: (_name, code) => ['رمز تأكيد البريد الإلكتروني: ' + code, 'أكّد بريدك الإلكتروني',
      'اكتب هذا الرمز في التطبيق لتأكيد أن عنوان البريد الإلكتروني في حساب Orvian يخصك.', 'رمز التحقق'],
    login: (name, code) => ['رمز الدخول إلى Orvian: ' + code, name ? `أهلًا ${name}، أنت تسجّل الدخول` : 'أنت تسجّل الدخول',
      'اكتب هذا الرمز في التطبيق للدخول إلى حساب Orvian. إن لم تكن أنت من يسجّل الدخول، فغيّر كلمة المرور فورًا.', 'رمز الدخول'],
    reset: (_name, code) => ['رمز إعادة تعيين كلمة المرور: ' + code, 'لنعيّن كلمة مرور جديدة',
      'اكتب هذا الرمز في التطبيق ثم اختر كلمة مرور جديدة. تبقى أماكنك ورحلاتك المحفوظة كما هي.', 'رمز إعادة التعيين'],
    valid: 'صالح لمدة 15 دقيقة · لا تشاركه مع أحد', validText: 'الرمز صالح لمدة 15 دقيقة.',
    ignore: 'إن لم تطلب هذا الرمز، فتجاهل هذه الرسالة؛ لن يتغير شيء في حسابك.',
    perks: [
      ['أكثر من 16,000 مكان في تركيا', 'مدن أثرية وشلالات وخلجان خفية بانتظارك على الخريطة.'],
      ['ارسم مسارك وانطلق', 'أضف محطاتك وابدأ الملاحة.'],
      ['كل مكان تزوره في جواز سفرك', 'علّم الأماكن التي زرتها واجمع الأختام.'],
    ],
  },
  page: {
    tagline: 'اكتشف، وجد طريقك، وشارك.', shared: 'تمت المشاركة عبر Orvian', open: 'فتح في Orvian', get: 'تنزيل Orvian',
    directions: 'الاتجاهات', apple: 'فتح في خرائط Apple', google: 'فتح في خرائط Google', place: 'موقع مشترك',
    route: (name) => name ? 'المسار إلى ' + name : 'مسار مشترك', routeApple: 'فتح المسار في خرائط Apple',
    noProfile: 'الملف الشخصي غير موجود', noProfileText: 'ربما تغيّر اسم المستخدم أو حُذف الحساب.',
    posts: { one: 'منشور', two: 'منشوران', ...arPosts }, friends: { one: 'صديق', two: 'صديقان', few: 'أصدقاء', many: 'صديقًا', other: 'صديق' },
    traveller: 'مسافر على Orvian', profile: 'ملف شخصي على Orvian',
    noPost: 'المنشور غير موجود', noPostText: 'ربما حُذف أو كان متاحًا للأصدقاء فقط.', posted: (name) => 'اكتشاف جديد من ' + name,
  },
};

export const STRINGS = { tr, en, de, fr, es, it, ru, az, ja, zh, ko, ar };
const of = (lang) => STRINGS[langOf(lang) ?? 'tr'];

/**
 * Telefona düşen bildirim: { title, body }. `kind` push tablosundaki ad; ayrıca 'message' (özel mesaj).
 * `vars.text` kullanıcının kendi yazdığıdır, çevrilmez.
 */
export function pushText(lang, kind, vars = {}) {
  const s = of(lang);
  const name = vars.name || s.friend;
  if (kind === 'message') {
    if (vars.voice) return { title: name, body: '🎤 ' + s.voice + ' · ' + Math.floor(vars.voice / 60_000) + ':' + String(Math.round(vars.voice / 1_000) % 60).padStart(2, '0') };
    return { title: name, body: vars.photo ? '📷 ' + (vars.text || s.photo) : vars.text };
  }
  const who = vars.names ? s.people(vars.names[0], vars.names[1], Math.max(0, vars.names.length - 2)) : undefined;
  const line = s.push[kind]({ ...vars, name, who });
  const [title, body] = Array.isArray(line) ? line : [line, vars.text || s.tap];
  return { title, body };
}

/** Kod postasının metinleri. `kind`: welcome, verify, login, reset. */
export function mailText(lang, kind, name, code) {
  const { mail } = of(lang);
  const [subject, title, lead, label] = (mail[kind] ?? mail.verify)(name, code);
  return { subject, title, lead, label, valid: mail.valid, validText: mail.validText, ignore: mail.ignore, perks: mail.perks };
}

/** Sayfanın yazı yönü (`<html dir>`): Arapça sağdan sola. */
export const dirOf = (lang) => langOf(lang) === 'ar' ? 'rtl' : 'ltr';

/** Paylaşım sayfasının metinleri; `count(n, 'posts')` sayıya göre doğru sözcüğü verir. */
export function pageText(lang) {
  const code = langOf(lang) ?? 'tr';
  const { page } = STRINGS[code];
  return { ...page, lang: code, dir: dirOf(code), count: (n, what) => plural(code, n, page[what]) };
}
