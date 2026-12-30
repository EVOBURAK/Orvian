// scripts/build-widget.py üretir; elle değiştirme.
import Foundation

/// Telefonun widget seçicisindeki metinler. Widget'ın içindeki yazılar uygulamadan, seçili dilde gelir.
struct WidgetTexts {
  let explore: String
  let exploreInfo: String
  let provinces: String
  let provincesInfo: String
  let shortcuts: String
  let shortcutsInfo: String
  let open: String

  static let current: WidgetTexts = {
    switch String((Locale.preferredLanguages.first ?? "en").prefix(2)) {
    case "tr": return WidgetTexts(explore: "Gezi ve günün yeri", exploreInfo: "Sıradaki gezin ve geri sayımı; gezin yoksa her gün yeni bir yer.", provinces: "Gezdiğim iller", provincesInfo: "81 ilden gezdiklerin, Türkiye haritasında.", shortcuts: "Kısayollar", shortcutsInfo: "Yer ara, rota çiz, Orvian’a sor.", open: "Orvian’ı bir kez aç")
    case "de": return WidgetTexts(explore: "Reise und Ort des Tages", exploreInfo: "Deine nächste Reise mit Countdown oder jeden Tag ein neuer Ort.", provinces: "Besuchte Provinzen", provincesInfo: "Deine besuchten Provinzen auf der Türkei-Karte.", shortcuts: "Kurzbefehle", shortcutsInfo: "Orte suchen, Route planen, Orvian fragen.", open: "Öffne Orvian einmal")
    case "fr": return WidgetTexts(explore: "Voyage et lieu du jour", exploreInfo: "Ton prochain voyage avec compte à rebours, ou un nouveau lieu chaque jour.", provinces: "Provinces visitées", provincesInfo: "Les provinces que tu as visitées, sur la carte de Türkiye.", shortcuts: "Raccourcis", shortcutsInfo: "Chercher un lieu, tracer un itinéraire, demander à Orvian.", open: "Ouvre Orvian une fois")
    case "es": return WidgetTexts(explore: "Viaje y lugar del día", exploreInfo: "Tu próximo viaje con cuenta atrás o un lugar nuevo cada día.", provinces: "Provincias visitadas", provincesInfo: "Las provincias que has visitado, en el mapa de Türkiye.", shortcuts: "Accesos directos", shortcutsInfo: "Busca lugares, planea una ruta, pregunta a Orvian.", open: "Abre Orvian una vez")
    case "it": return WidgetTexts(explore: "Viaggio e luogo del giorno", exploreInfo: "Il tuo prossimo viaggio con conto alla rovescia o un luogo nuovo ogni giorno.", provinces: "Province visitate", provincesInfo: "Le province che hai visitato, sulla mappa della Türkiye.", shortcuts: "Scorciatoie", shortcutsInfo: "Cerca luoghi, crea un percorso, chiedi a Orvian.", open: "Apri Orvian una volta")
    case "ru": return WidgetTexts(explore: "Поездка и место дня", exploreInfo: "Ваша ближайшая поездка с обратным отсчётом или новое место каждый день.", provinces: "Посещённые провинции", provincesInfo: "Провинции, где вы побывали, на карте Турции.", shortcuts: "Быстрые действия", shortcutsInfo: "Поиск мест, маршрут, вопрос Orvian.", open: "Откройте Orvian один раз")
    case "az": return WidgetTexts(explore: "Səyahət və günün yeri", exploreInfo: "Növbəti səyahətiniz və geri sayım, ya da hər gün yeni bir yer.", provinces: "Gəzdiyim illər", provincesInfo: "Gəzdiyiniz illər Türkiyə xəritəsində.", shortcuts: "Qısayollar", shortcutsInfo: "Yer axtar, marşrut qur, Orvian-dan soruş.", open: "Orvian-ı bir dəfə açın")
    case "ja": return WidgetTexts(explore: "旅行と今日の場所", exploreInfo: "次の旅行のカウントダウン、または毎日ひとつの新しい場所。", provinces: "訪れた県", provincesInfo: "訪れた県をトルコの地図に表示します。", shortcuts: "ショートカット", shortcutsInfo: "場所の検索、ルート作成、Orvianに質問。", open: "Orvianを一度開いてください")
    case "zh": return WidgetTexts(explore: "旅行与每日一地", exploreInfo: "下次旅行倒计时，或每天一个新地点。", provinces: "去过的省份", provincesInfo: "在土耳其地图上显示你去过的省份。", shortcuts: "快捷方式", shortcutsInfo: "搜索地点、规划路线、问 Orvian。", open: "请先打开一次 Orvian")
    case "ko": return WidgetTexts(explore: "여행과 오늘의 장소", exploreInfo: "다음 여행 카운트다운 또는 매일 새로운 장소.", provinces: "방문한 주", provincesInfo: "방문한 주를 튀르키예 지도에 표시합니다.", shortcuts: "바로가기", shortcutsInfo: "장소 검색, 경로 계획, Orvian에게 질문.", open: "Orvian을 한 번 열어 주세요")
    case "ar": return WidgetTexts(explore: "الرحلة ومكان اليوم", exploreInfo: "رحلتك القادمة مع العد التنازلي، أو مكان جديد كل يوم.", provinces: "الولايات التي زرتها", provincesInfo: "الولايات التي زرتها على خريطة تركيا.", shortcuts: "اختصارات", shortcutsInfo: "ابحث عن مكان، خطط لمسار، اسأل Orvian.", open: "افتح Orvian مرة واحدة")
    default: return WidgetTexts(explore: "Trip and place of the day", exploreInfo: "Your next trip with a countdown, or a new place every day.", provinces: "Provinces I’ve visited", provincesInfo: "The provinces you’ve visited, on a map of Türkiye.", shortcuts: "Shortcuts", shortcutsInfo: "Search places, plan a route, ask Orvian.", open: "Open Orvian once")
    }
  }()
}
