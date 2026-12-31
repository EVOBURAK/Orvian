import type { LegalDocument, LegalKind } from './legal';

/*
 * TERMS OF USE, PRIVACY POLICY, DATA PROTECTION NOTICE (28 Aralık 2026).
 * legal.ts'teki Türkçe metinlerin İngilizcesi. Uygulama Türkçe dışındaki bütün dillerde bunu gösterir; sunucu
 * /privacy, /terms, /support ve /data-protection sayfalarında yayınlar (scripts/build-legal-pages.mjs).
 * Türkçe metin değişince burayı da değiştir: iki metin aynı şeyi söylemeli. Yalnız gerçekten yaptığımızı yaz.
 * Sabitler parametreyle gelir: sayfa üreticisi bu dosyayı doğrudan Node ile açıyor, içe aktarma yalnız tür olabilir.
 */
export type LegalFacts = { contact: string; entity: string; address: string; minAge: number };

export function englishLegal({ contact, entity, address, minAge }: LegalFacts): Record<LegalKind, LegalDocument> {
  return {
    terms: {
      title: 'Terms of Use',
      summary: 'By using Orvian you accept these terms. In short: always follow traffic rules and road signs, you are responsible for what you '
        + 'share, and treat other people with respect. You can delete your account at any time.',
      sections: [
        { title: '1. Parties and scope', paragraphs: [
          'These terms govern the use of the Orvian mobile app, developed by Evo Corp (“we”, “us”), and of the Orvian server services that the app uses '
            + '(community, messages, backup and share links).',
          'By downloading the app, opening an account or using the app you accept these terms. If you do not agree, please do not use the app. '
            + 'The Privacy Policy explains how we handle your data.',
        ] },
        { title: '2. Account', paragraphs: [
          'Without an account you can browse places and the map, calculate routes and start navigation a limited number of times. For saving, trip plans, the Feed, friends, messages, AI answers and cloud backup '
            + 'you open an account with Apple, Google or your e-mail address. An account opened with an e-mail address cannot be used until you enter the 6-digit code sent to that address.',
          'You are responsible for keeping your account details correct and for not sharing your password with anyone. If you notice anything in your account that you did not do, write to us straight away.',
          'You must be at least ' + minAge + ' years old to open an account. If you are younger, you can use the app without an account and with the knowledge of your parent or guardian.',
          'Several accounts can be used on the same phone. The trips, visits and profile of each account are kept separate.',
        ] },
        { title: '3. Map, routes and navigation', paragraphs: [
          'The map, places, routes and navigation cover Türkiye. Map, place, route, speed limit, traffic light, speed camera and road report information comes from '
            + 'OpenStreetMap, Wikidata, open routing services and other users. It can be incomplete, out of date or wrong, and we do not guarantee that it is accurate.',
          'Navigation is only an aid. When you drive, it is always your responsibility to follow traffic rules, road signs, signals and the instructions of the authorities. '
            + 'Do not hold your phone while driving. Change settings only when the vehicle is not moving.',
          'We do not guarantee that a suggested road is safe, open or suitable for your vehicle, or that a place is open or accessible. Take your own safety precautions on hikes and in remote areas.',
        ] },
        { title: '4. Content you share', paragraphs: [
          'You are responsible for the posts, photos, comments, messages and road reports you share. You remain the owner of your content.',
          'By sharing content you give us a worldwide, free and limited licence to store it, to show it to the audience you choose (Everyone or Friends) and to open it through share links. '
            + 'This licence ends when you delete the content.',
          'Do not share other people’s photos or personal information without their permission, and do not upload copyrighted material that you have no right to use.',
        ] },
        { title: '5. Community rules', paragraphs: [
          'The following are not allowed: insults, harassment, threats and hate speech; violent, sexual or illegal content; fraud, spam and advertising; pretending to be someone else; '
            + 'false or misleading road reports; trying to disrupt or overload the service or to get around its security.',
          'There is no tolerance for objectionable content or abusive users. You can report content and people in the app, and you can block people; content from someone you block disappears from your view immediately. '
            + 'Texts that contain swear words or insults are filtered before they are posted, and content reported by several people is hidden automatically. '
            + 'Reports are reviewed within 24 hours at the latest. Content that breaks the rules is removed, and the account that shared it is restricted or closed.',
          'If we remove your content or restrict your account, you can write to ' + contact + ' to ask for the reason and for a new review.',
        ] },
        { title: '6. Messages', paragraphs: [
          'Messages can only be sent between people who have accepted each other as friends. Messages, photos and voice messages are not end-to-end encrypted; they are stored on the Orvian server. '
            + 'Do not send sensitive information (passwords, card details, ID numbers) in messages.',
          'You can take back a message you have sent; it then disappears from both sides. If the other person had already reported it, a copy is kept until the review is finished.',
          'Sending limits apply to prevent misuse of messages.',
          'Groups and meetups are created and run by users; Orvian is not the organiser of the meetups. You take part by your own decision: '
            + 'meet for the first time in busy public places, tell someone close to you where you are going, and do not set out on outdoor activities without suitable equipment and experience.',
        ] },
        { title: '7. Orvian Plus and purchases', paragraphs: [
          'When the Orvian Plus subscription is on sale, it is sold through the store from which you downloaded the app. The store handles payment, renewal and refunds. '
            + 'A subscription renews automatically unless you cancel it at least 24 hours before the end of the current period. You can manage and cancel your subscription in the settings of your store account.',
          'If a plan comes with a free trial, its length and the price that follows are shown before you confirm. Unless you cancel at least 24 hours before the trial ends, the plan you chose starts and is charged. The trial can be used once per store account.',
          'Free features and what Plus includes can change over time. What you bought stays available for the whole period you paid for.',
        ] },
        { title: '8. Advertising', paragraphs: [
          'The app can contain promotional areas marked “Ad” or “Sponsored”. The advertiser is responsible for the products and services it advertises.',
        ] },
        { title: '9. Intellectual property and data licences', paragraphs: [
          'The Orvian name, logo, design and software belong to Evo Corp. They may not be copied, changed or reverse engineered without permission, except where the law allows it.',
          'Map data is © OpenStreetMap contributors (ODbL); Wikidata data is used under CC0, Wikipedia texts under CC BY-SA and weather data from Open-Meteo under CC BY 4.0. '
            + '3D models are shown from Sketchfab under their authors’ Creative Commons Attribution licences (CC BY 4.0 and CC BY-SA 4.0); the author’s name is shown below each model. '
            + 'These sources are credited in Settings › About.',
        ] },
        { title: '10. Changes to the service and interruptions', paragraphs: [
          'We can add, change or remove features to improve Orvian. The service can sometimes be unavailable because of maintenance, network problems or outages of third-party services. '
            + 'We do not guarantee that it will work without interruptions or errors.',
          'Please keep the app up to date; some features may not work in old versions.',
        ] },
        { title: '11. Limits of liability', paragraphs: [
          'As far as the applicable law allows, Orvian is provided “as is”. We are not liable for indirect damage caused by errors in the map, in routes or in user content, by interruptions of the service or by third-party services. '
            + 'This does not limit our liability for intent or gross negligence or for injury to life, body or health, and it does not affect the rights that you cannot waive as a consumer.',
        ] },
        { title: '12. Closing your account', paragraphs: [
          'You can close your account at any time in Settings › Account and profile › Delete account. Your community profile, posts, messages and cloud backup are then deleted from the server.',
          'If you break these terms seriously or repeatedly, we can suspend or close your account without prior notice.',
        ] },
        { title: '13. Governing law', paragraphs: [
          'These terms are governed by the law of the Republic of Türkiye. If you are a consumer and live in another country, you also keep the protection of the mandatory consumer rules of that country, and you can go to the courts there. '
            + 'Consumers in Türkiye can apply to the consumer arbitration committees and consumer courts of the place where they live.',
        ] },
        { title: '14. App Store and Google Play', paragraphs: [
          'These terms are an agreement between you and Evo Corp, not with Apple or Google. Evo Corp is responsible for the app, its content and its support. '
            + 'If you downloaded the app from the App Store, Apple’s standard licence agreement also applies: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
        ] },
        { title: '15. Changes and contact', paragraphs: [
          'We can update these terms and will announce important changes in the app. If you keep using the app after a change, you accept the new terms. If you do not agree, you can stop using the app and delete your account.',
          'Contact for your questions and notices, and for authorities: ' + contact + '. You can write in Turkish or English.',
          'This text is a translation of the Turkish original. If the two differ, the Turkish text applies, unless the consumer law of the country where you live says otherwise.',
        ] },
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      summary: 'Your trips, saved places and notes are stored on your phone first; if you have an account, they also go to a cloud backup that you can switch off. Your Feed posts, messages and '
        + 'community profile are kept on the Orvian server. We do not sell your data and we do not track you in other apps.',
      sections: [
        { title: '1. Who is responsible for your data', paragraphs: [
          'Orvian is developed by Evo Corp, which is the controller of your personal data. This policy covers the Orvian app and the Orvian server services. '
            + 'Questions and requests: ' + contact + '. You can write in Turkish or English.',
        ] },
        { title: '2. Account information', paragraphs: [
          'Without an account: we have no account information about you; your settings and anything you may have saved stay only on your phone. If you open an account later, saved data moves to that account.',
          'E-mail account: your name, your e-mail address and a one-way (salted) hash of your password are stored on your phone and on the Orvian server. Your password is never kept as plain text. '
            + 'To verify your e-mail address, to reset your password and to sign you in, 6-digit codes are sent to that address (from noreply@evocorp.dev).',
          'Sign in with Apple or Google: Apple or Google confirms who you are. Orvian receives the identifier of that account and, if you allow it, your name, e-mail address and profile photo.',
          'Age: when you open an account you are asked for your date of birth. It is checked only on your phone, is not saved and is not sent to the server. Only the fact that you passed the age check (yes) is kept on your phone and with your Orvian account, so that you are not asked again on another phone or after reinstalling the app.',
          'Account badge: the Orvian team can give your account a “verified” or “creator” badge. It is visible to everyone next to your name, and you can ask us to remove it at any time.',
          'The data of each account on the same phone is kept separate. When one account is signed in, the trips, visits and profile of another account are not shown.',
        ] },
        { title: '3. What is stored on your phone', paragraphs: [
          'Saved, visited and planned places, trips, routes, passport stamps, notes, preferences, copies of the photos you chose, the location points needed for your visit log '
            + 'and the map and place cache downloaded for offline use are kept on your phone, in the app’s own storage.',
          'You can export this data in Settings › My data and privacy and remove it by deleting your account. Deleting the app also removes all data from the device.',
        ] },
        { title: '4. Cloud backup', paragraphs: [
          'When you open an account, automatic backup is on: your app data and the photos it uses are stored in compressed form on the Orvian server and linked to your account, '
            + 'so that they can be restored when you sign in with the same account on a new phone. You can switch it off and delete the backup in Settings › Account and profile. No backup is made without an account.',
        ] },
        { title: '5. Community, Feed and messages', paragraphs: [
          'Local guide information, events and routes that you publish in the Travellers’ square are visible to the community. When you share a route, the names and coordinates of its stops are passed on. Your private notes and the dates of your plans are not sent.',
          'If you start sharing your live location, the server shows your latest position to the friend you chose for up to 15 minutes. Sending stops when you leave the screen. If the connection is lost, the last point is hidden after 90 seconds at the latest. Expired records are deleted in a regular clean-up.',
          'Shared expenses are visible to the members of the trip. Event and community participation, coupon use and booking referrals are linked to your account. A referral code is sent to the booking partner. We may earn a commission from confirmed bookings.',
          'Ask Orvian: if you allow AI answers, your question, the last messages of the chat and the names and public details of the places, cities or stops you ask about are sent to the Orvian server, and from there to our AI provider Cloudflare (Workers AI), to write the answer. '
            + 'Your name, your e-mail address and your location are not sent, and your questions are not stored together with your account. Answers to frequent questions are cached for a short time. '
            + 'If you ask by voice, your recording is sent the same way only to be turned into text and is not stored. Your chat history stays only on your phone. '
            + 'You can withdraw your permission in Settings › My data and privacy. If you report an answer, that question and answer are sent to us for review.',
          'Your community profile (name, username, bio, profile photo), your posts (text, photo, location), comments, likes, friendships, the people you blocked and your reports are stored on the Orvian server. '
            + 'Posts for “Everyone” can be seen by all users and by anyone who has the link; posts for “Friends” can be seen only by your friends. '
            + 'Your profile also shows the month you joined Orvian. '
            + 'The time you last used the app is stored as well: it sorts the people search and your friends see it as “online” or “last seen”. You can turn this off in the message settings.',
          'Groups: the groups you create and join, your role in them, your group posts, the meetups you announce (name, place, date, details) and your “I’m going” replies are stored on the server. '
            + 'The posts, meetups and members of open groups can be seen by all users, those of groups that need approval only by members; someone looking at your profile sees only the groups you both belong to. '
            + 'When you leave a group your membership is deleted, and when you delete your account your group records are deleted too.',
          'Garage: your vehicle details, mileage, fuel log and drive report stay on your phone. If you want AI to estimate the consumption, we ask for your permission the first time; '
            + 'only the make, model, year, engine, gearbox and fuel type are sent through the Orvian server to Cloudflare (Workers AI).',
          'If you open your visits to friends (Province duel, or Settings › My data and privacy), the provinces you unlocked, the places you visited and the month of each visit are stored on the server; only friends who share their own visits can see them. '
            + 'The day, the time, your current location and places you added yourself are not sent. When you turn this off or delete your account, the record is deleted from the server.',
          'Private messages, the photos in them, voice messages and reactions are stored on the server together with the account identifiers of the sender and the recipient and the time of sending; only these two accounts can open them. '
            + 'The friend you are writing to can see that you have read a message and that you are typing; you can turn read receipts off in the message settings. '
            + 'Messages are not end-to-end encrypted. The Orvian team can view the content of a message only in cases such as a legal obligation or the review of a report.',
          'Stories are visible for 24 hours. Only you can see who viewed and liked your story and how they answered its poll; when you view a story, its owner can see that you did. '
            + 'These lists are deleted 48 hours after posting; only the total number of votes in a poll remains. Expired stories stay in your archive, visible only to you; the ones you add to your highlights stay on your profile '
            + 'for the audience you chose for that story. You can delete them at any time.',
          'The link created when you share your profile shows your profile name, username, photo and number of public posts.',
        ] },
        { title: '6. Location and permissions', paragraphs: [
          'Location: to show you on the map, to find places nearby and for routes and navigation. While the screen is locked it is used only during active navigation.',
          'Photos: to add the photo you choose to a post, a message or your profile. Notifications: for friend requests, likes, comments, messages and arrival; you are asked only when you switch them on.',
          'Camera: for the AR walk and for photos you take to add to a message. Microphone: used only while you record a voice message or ask Orvian by voice. You are asked for either when you first use that feature.',
          'Traffic: if you allow it, while you navigate by car, the area of about 220 metres you are passing through, your direction, your average speed and the speed limit of the road are sent to the Orvian server. '
            + 'Your name, account and route are not added, and the samples are deleted within two hours at the latest. You can withdraw your permission in Settings › My data and privacy.',
          'You can switch off permissions in your phone’s settings at any time. The app still opens; only the related feature stops working.',
        ] },
        { title: '7. Service providers', paragraphs: [
          'For the map (OpenFreeMap), place data (OpenStreetMap Overpass, Wikidata, Wikipedia, Wikimedia Commons), search (Photon, Nominatim), routes (FOSSGIS OSRM and Valhalla), '
            + 'weather (Open-Meteo) and app updates (Expo), only the information that the feature needs is sent (map area, search text, coordinates). '
            + 'Your name, e-mail address and account details are not added to these requests. For technical reasons, the provider receives the IP address of your device.',
          'When you tap Explore in 3D, the model is loaded from the servers of Sketchfab (Epic Games) with tracking switched off. Sketchfab receives your IP address; your name, account and location are not sent.',
          'The Orvian server runs on Cloudflare. Notifications are processed through Expo and the notification services of Apple / Google, verification e-mails through Resend, and purchases through Apple / Google and RevenueCat; your card details never reach us. '
            + 'The servers of these providers can be outside Türkiye and outside the country where you live (mostly in the EU and the USA). For these transfers we rely on the safeguards that the law requires, such as the standard contractual clauses in the providers’ data processing terms.',
        ] },
        { title: '8. Advertising and tracking', paragraphs: [
          'Orvian does not track you across other apps and websites and does not collect your advertising identifier. “Sponsored” content is not chosen on the basis of who you are. An ad that belongs to one province is shown only when you are in that province or looking at it; '
            + 'your phone makes this choice, and your location is not sent anywhere for it.',
          'How many times sponsored content was seen and tapped per day (directions, call, website, coupon) is kept only as a total number; your account, device and location are not written with it.',
          'Links marked “Partner” (such as hotels, tours and car rental) take you to another website; the link can contain the city you are looking at. We may earn a commission from bookings. That website’s own privacy rules apply there.',
          'If you open a business account, the business name, logo, type, description, phone number, website, address, location and opening hours you enter are shown to everyone on your profile once the Orvian team has approved them. '
            + 'How many times per day your profile was opened and tapped is kept only as a total number; we do not record who looked. This information is deleted when you close the business account.',
          'If you send an advertising application, your business name, contact details and note are used only to reply to you; they are deleted when the matter is closed, after 180 days at the latest.',
          'In versions that show Google AdMob ads, only non-personalised ads are requested. In that case Google can process your IP address, approximate location, device information, ad interactions and diagnostic data to deliver and measure ads and to prevent abuse. '
            + 'Your trip plans and GPS coordinates are not added to the ad request. Google’s privacy policy: https://policies.google.com/privacy',
        ] },
        { title: '9. Security', paragraphs: [
          'The connection to the server is encrypted (HTTPS). Passwords are stored as one-way hashes, and session keys are kept in the secure storage of your phone. '
            + 'To prevent abuse, your IP address is kept for a short time, and only as a salted hash.',
        ] },
        { title: '10. How long we keep data', paragraphs: [
          'Your profile, posts, messages and backup stay on the server until you delete them or delete your account. When you delete your account, all of them are permanently deleted. '
            + 'Videos you uploaded to Moments with earlier versions also stay on the server until you delete your account. '
            + 'Stories leave the feed after 24 hours and stay only in your archive, and the list of viewers is deleted after 48 hours; verification codes are valid for 15 minutes; road reports are deleted after 30 minutes to 3 days depending on their type, and traffic samples within two hours at the latest.',
        ] },
        { title: '11. Children', paragraphs: [
          'Community accounts are for people aged ' + minAge + ' or over. No account is opened for anyone below this age, and we do not knowingly collect personal data from children. '
            + 'If you think a child has opened an account, write to ' + contact + ' and we will delete the account and its data.',
        ] },
        { title: '12. Your rights', paragraphs: [
          'You can access, correct, delete and export your data, object to its processing or ask us to restrict it, and withdraw a permission you gave at any time. You can do most of this in the app; for anything else write to ' + contact + '. '
            + 'You have these rights under the Turkish Personal Data Protection Law no. 6698 (KVKK) and, where they apply, the EU General Data Protection Regulation (GDPR), the UK GDPR and the data protection law of the country where you live.',
          'You can complain to the Turkish Personal Data Protection Board or, if you live in the European Economic Area, the United Kingdom or Switzerland, to the data protection authority there. The Data Protection Notice gives the details and the legal basis for each purpose.',
        ] },
        { title: '13. Changes', paragraphs: [
          'If we update this policy, we change the effective date and announce important changes in the app. This text is a translation of the Turkish original.',
        ] },
      ],
    },
    kvkk: {
      title: 'Data Protection Notice (KVKK and GDPR)',
      summary: 'This notice explains who processes your personal data, for what purpose and on what legal basis, who receives it and which rights you have. It is required by Article 10 of the Turkish Personal Data Protection Law no. 6698 (KVKK) '
        + 'and Article 13 of the EU General Data Protection Regulation (GDPR). It is for information only; you do not have to accept it.',
      sections: [
        { title: '1. Controller', paragraphs: [
          'Your personal data is processed by ' + entity + ' (“Orvian”, “we”) as the controller.' + (address ? ' Address: ' + address + '.' : '') + ' Contact: ' + contact + '. You can write in Turkish or English.',
        ] },
        { title: '2. Personal data we process', paragraphs: [
          'Identity: your name and username. Contact: your e-mail address. Account and transactions: your account identifier, your Apple or Google account identifier, your session information, '
            + 'the time you last used Orvian, the time you read your messages and the status of your Orvian Plus subscription (your card details never reach us). '
            + 'Your circle: your friend list, your friend requests, the groups you belong to, the meetups you said you will attend and the people you blocked.',
          'Location: the location of your device to show you on the map, to find places nearby and for routes and navigation; the location points you keep for your visit log; '
            + 'the location you add to a post or a road report; if you turn it on, the provinces, places and months of your visits shown to your friends; and, if you allow it, samples of approximate location and speed that are not linked to your account (for traffic density).',
          'Images and content: your profile photo, the photos you share, the photos and voice recordings you send in messages, the questions you ask Orvian by voice (turned into text, not stored); your posts, comments, messages, trips and notes. '
            + 'The camera image and motion sensor data of the AR walk (including the shake shortcut) are processed only on your phone and only in the moment; they are not recorded and not sent anywhere.',
          'Security: the one-way (salted) hash of your password, session and notification keys, a salted hash of your IP address that is kept for a short time, and records of reports and blocks.',
        ] },
        { title: '3. Purposes and legal bases', paragraphs: [
          'Opening your account, confirming your sign-in, sending verification and sign-in codes to your e-mail address and managing your account: entering into and performing the contract with you (KVKK Art. 5/2-c; GDPR Art. 6(1)(b)).',
          'Map, place suggestions, routes, navigation, visit log and trip planning: performing the contract (KVKK Art. 5/2-c; GDPR Art. 6(1)(b)).',
          'Feed, friends, messages, share links and the cloud backup that comes with your account and that you can switch off at any time: performing the contract (KVKK Art. 5/2-c; GDPR Art. 6(1)(b)).',
          'Sending notifications: performing the contract (KVKK Art. 5/2-c; GDPR Art. 6(1)(b)); notifications are sent only if you allow them on your phone.',
          'Recognising and managing an Orvian Plus subscription: performing the contract (KVKK Art. 5/2-c; GDPR Art. 6(1)(b)).',
          'Reviewing your business account and showing it on your profile (business name, logo, phone, website, address, location, hours) and replying to your advertising application (business name, contact details, note): entering into and performing a contract (KVKK Art. 5/2-c; GDPR Art. 6(1)(b)).',
          'Writing answers with artificial intelligence and collecting speed samples for traffic density, and showing your visits to your friends if you turn that on: your explicit consent (KVKK Art. 5/1; GDPR Art. 6(1)(a)). You can withdraw any of them at any time in Settings › My data and privacy; this does not affect processing that took place before.',
          'Checking the age limit when an account is opened: our legal obligation under Turkish law (KVKK Art. 5/2-ç) and our legitimate interest in keeping the community closed to children (GDPR Art. 6(1)(f)).',
          'Keeping the service secure, preventing fraud, spam and abuse, and reviewing reports: our legitimate interest, as long as it does not harm your fundamental rights and freedoms (KVKK Art. 5/2-f; GDPR Art. 6(1)(f)).',
          'Answering lawful requests from authorities: our legal obligation (KVKK Art. 5/2-ç; GDPR Art. 6(1)(c)). Establishing, exercising or defending a legal claim: KVKK Art. 5/2-e; GDPR Art. 6(1)(f).',
          'You are not obliged to give us your data. Without the data an account needs, the features that need an account cannot be used; you can still browse places and the map and calculate routes. '
            + 'We do not make decisions with legal or similarly important effects on you by automated means alone. Content reported by several people is hidden automatically until we have reviewed it.',
        ] },
        { title: '4. How we collect data', paragraphs: [
          'Your data is collected electronically and partly by automatic means: through the forms in the app, sign-in with Apple or Google, the phone features you allow (location, camera, photos, notifications) '
            + 'and the requests the app sends to the Orvian server.',
        ] },
        { title: '5. Who receives your data', paragraphs: [
          'As far as the service needs it, your data is passed on to these service providers: Cloudflare (Orvian server, database and, if you allowed it, AI answers), Expo (notifications and app updates), '
            + 'Apple and Google (sign-in, notifications, payment), RevenueCat (subscription check) and Resend (verification code e-mails). '
            + 'The servers of these providers are mostly in the EU and the USA. Transfers are made in line with Article 9 of the KVKK and, where it applies, Chapter V of the GDPR.',
          'Map, search, route and weather services (OpenFreeMap, OpenStreetMap, Wikidata, Photon, Nominatim, FOSSGIS, Open-Meteo) receive only the map area, search text or coordinates that the task needs; '
            + 'your name, e-mail address and account details are not sent. '
            + '3D models are loaded from Sketchfab only when you open them; Sketchfab receives only your IP address.',
          'Your data can be shared with authorities and courts when the law requires it. We do not sell your data.',
        ] },
        { title: '6. How long we keep data', paragraphs: [
          'Your data is kept as long as your account is open. When you delete your account, your profile, posts, messages and backup are permanently deleted from the server. '
            + 'Verification codes are kept for 15 minutes, the lists of who viewed a story and voted in it for 48 hours, road reports for 30 minutes to 3 days depending on their type, traffic samples for two hours at most and advertising applications for 180 days at most. Business account details stay until you close the business account.',
        ] },
        { title: '7. Your rights', paragraphs: [
          'Under Article 11 of the KVKK you have the right to learn whether your personal data is processed and to request information about it; to learn the purpose of the processing and whether the data is used for that purpose; '
            + 'to know the third parties in Türkiye or abroad to whom it is transferred; to have incomplete or wrong data corrected; to have it deleted or destroyed under the conditions of Article 7; to have these steps reported to the third parties who received the data; '
            + 'to object to a result against you that comes from analysis by automated systems alone; and to claim compensation if unlawful processing causes you damage.',
          'If the GDPR or the UK GDPR applies to you, you have the right to access, rectification, erasure, restriction of processing and data portability, the right to object to processing based on our legitimate interest, and the right to withdraw your consent at any time.',
        ] },
        { title: '8. How to use your rights', paragraphs: [
          'Write to ' + contact + ' from the e-mail address registered in the app. Your request is answered free of charge within 30 days at the latest. '
            + 'You can also export your data in Settings › My data and privacy and delete your account in Settings › Account and profile › Delete account. '
            + 'If your request is refused or not answered, you can complain to the Turkish Personal Data Protection Board (kvkk.gov.tr) or, if you live in the European Economic Area, the United Kingdom or Switzerland, to the data protection authority there.',
        ] },
      ],
    },
  };
}
