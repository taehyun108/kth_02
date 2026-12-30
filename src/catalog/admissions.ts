import type { Poi } from "@/core/types/domains";
import { nameKey } from "@/lib/place-name";
import type { CatalogSource } from "./types";

/**
 * 직접 찾아 확인한 입장료(외국인 어른 1인, 현지 돈). 지도·여행 안내 글보다 먼저 쓴다.
 * 출처끼리 금액이 달라 확정하지 못한 곳은 넣지 않는다.
 */
export const ADMISSIONS_CHECKED_AT = "2026-12-28";

export interface Admission {
  /** 0 이면 무료. */
  amount: number;
  /** 날짜·시간대에 따라 오르는 곳의 가장 비싼 요금. */
  upTo?: number;
  /** 날짜별 요금이라 이 금액부터 시작하는 곳. */
  from?: boolean;
  note?: string;
  /** 표를 살 수 없는 곳(내부 비공개, 투어 중단)은 금액 대신 이 상태를 보여준다. 이때 amount 는 0. */
  status?: string;
  /** 이날까지 닫는 곳. 그 전에 떠나는 일정에는 추천하지 않는다. */
  until?: string;
  source: CatalogSource;
}
type Row = [names: string[], amount: number | [number, number] | { status: string; until?: string }, note?: string | undefined, from?: true];

const FEES: { cc: string; source: CatalogSource; rows: Row[] }[] = [
  // ── 한국 ──
  {
    cc: "KR",
    source: { name: "제주닷컴", url: "https://www.jeju.com/blog/place-seongsan-ilchulbong" },
    rows: [[["성산일출봉", "Seongsan Ilchulbong"], 5000, "정상 코스 요금. 우뭇개해안 쪽은 무료"]],
  },
  {
    cc: "KR",
    source: { name: "제주닷컴", url: "https://www.jeju.com/blog/itinerary-jeju-city-old-town-day-course" },
    rows: [[["제주목 관아", "제주목 관아 · 관덕정", "Jeju Mok Gwana"], 1500, "관덕정은 무료"]],
  },
  {
    cc: "KR",
    source: { name: "trvlogue 만장굴 안내", url: "https://www.trvlogue.com/ko/manjanggul-cave-jeju-guide" },
    rows: [[["만장굴", "Manjanggul", "Manjanggul Cave"], 4000]],
  },
  {
    cc: "KR",
    source: { name: "제주닷컴", url: "https://www.jeju.com/blog/spot-jeju-free-attractions" },
    rows: [
      [
        ["성읍민속마을", "동문시장", "동문재래시장", "관덕정", "국립제주박물관", "사려니숲길", "새별오름", "섭지코지", "광치기해변", "수월봉", "한담해안산책로", "제주동화마을"],
        0,
      ],
    ],
  },
  {
    cc: "KR",
    source: { name: "나마네카드 궁궐 요금 안내", url: "https://blog.namanecard.com/korea-palace-fee-hike-2027-on-hold-hanbok-ko/" },
    rows: [
      [["경복궁", "Gyeongbokgung", "Gyeongbokgung Palace"], 3000],
      [["창덕궁", "Changdeokgung", "Changdeokgung Palace"], 3000, "후원은 5,000원 따로"],
      [["창경궁", "Changgyeonggung", "Changgyeonggung Palace"], 1000],
      [["덕수궁", "Deoksugung", "Deoksugung Palace"], 1000],
      [["종묘", "Jongmyo", "Jongmyo Shrine"], 1000],
    ],
  },
  {
    cc: "KR",
    source: { name: "경주문화관광", url: "https://gyeongju.go.kr/tour/page.do?mnu_uid=4838" },
    rows: [
      [["천마총"], 3000],
      [["동궁과 월지", "경주 동궁과 월지", "Donggung Palace and Wolji Pond"], 3000],
      [["오릉", "경주 오릉", "포석정", "경주 포석정", "포석정지", "경주 포석정지", "김유신묘", "경주 김유신묘", "무열왕릉", "경주 태종무열왕릉", "태종무열왕릉"], 2000],
      [["양동마을", "경주 양동마을"], 4000],
      [["첨성대", "경주 첨성대", "Cheomseongdae", "분황사", "문무대왕릉", "경주 문무대왕릉", "국립경주박물관", "Gyeongju National Museum"], 0],
    ],
  },
  {
    cc: "KR",
    source: { name: "travelmapjourney 경주 안내", url: "https://travelmapjourney.com/gyeongju-2n3d-route-seven-stops/" },
    rows: [
      [["대릉원", "경주 대릉원", "Daereungwon"], 0, "안에 있는 천마총은 3,000원"],
      [["불국사", "경주 불국사", "Bulguksa"], 0],
    ],
  },
  {
    cc: "KR",
    source: { name: "glasswallet 부산 안내", url: "https://glasswallet.com/blog/busan-attractions-cost-guide/" },
    rows: [
      [["부산 엑스더스카이", "부산엑스더스카이", "BUSAN X the SKY"], 29000],
      [["감천문화마을", "Gamcheon Culture Village", "흰여울문화마을", "동백섬"], 0],
    ],
  },
  { cc: "KR", source: { name: "다음 여행 기사", url: "https://v.daum.net/v/ZphfWPMVRz" }, rows: [[["해동용궁사", "Haedong Yonggungsa"], 0, "주차는 유료"]] },
  { cc: "KR", source: { name: "비짓제주", url: "https://www.visitjeju.net/kr/detail/view?contentsid=CONT_000000000500312&menuId=DOM_200000000010300" }, rows: [[["새연교", "Saeyeongyo Bridge"], 0]] },
  // ── 일본 ──
  {
    cc: "JP",
    source: { name: "OSAKA AMAZING PASS 공식", url: "https://osaka-amazing-pass.com/en/service_free.html" },
    rows: [
      [["오사카성", "오사카성 천수각", "Osaka Castle", "大阪城", "大阪城天守閣"], 1200, "천수각 요금. 바깥 공원은 무료"],
      [["우메다 스카이 빌딩", "우메다 공중정원", "Umeda Sky Building", "梅田スカイビル"], 2000, "공중정원 전망대"],
      [["쓰텐카쿠", "츠텐카쿠", "통천각", "Tsutenkaku", "通天閣"], 1500, "전망대. 12월 30일~1월 3일은 1,800엔"],
      [["덴노지 동물원", "Tennoji Zoo", "天王寺動物園"], 800],
      [["오사카 역사 박물관", "Osaka Museum of History", "大阪歴史博物館"], 600, "상설전"],
      [["오사카 시립 주택 박물관", "Osaka Museum of Housing and Living"], 600, "상설전"],
      [["게이타쿠엔", "Keitakuen Garden", "慶沢園"], 300],
      [["나가이 식물원", "Nagai Botanical Garden"], 300],
      [["HEP FIVE", "헵파이브"], 1000, "관람차 요금"],
      [["덴포잔 대관람차", "Tempozan Ferris Wheel", "Tempozan Giant Ferris Wheel"], 1000],
    ],
  },
  {
    cc: "JP",
    source: { name: "Walkerplus", url: "https://www.walkerplus.com/spot/ar0727s570221/price.html" },
    rows: [[["시텐노지", "사천왕사", "Shitennō-ji", "Shitennoji", "四天王寺"], 500, "중심가람 요금. 정원은 300엔 따로"]],
  },
  { cc: "JP", source: { name: "旅サラダPLUS", url: "https://tsplus.asahi.co.jp/spot/1301088" }, rows: [[["스미요시 타이샤", "스미요시 대사", "Sumiyoshi Taisha", "住吉大社"], 0]] },
  { cc: "JP", source: { name: "matcha", url: "https://matcha-jp.com/jp/1259" }, rows: [[["기요미즈데라", "청수사", "Kiyomizu-dera", "清水寺"], 500]] },
  { cc: "JP", source: { name: "matcha", url: "https://matcha-jp.com/jp/26616" }, rows: [[["긴카쿠지", "은각사", "지쇼지", "Ginkaku-ji", "銀閣寺", "慈照寺"], 1000]] },
  {
    cc: "JP",
    source: { name: "satsukimono", url: "https://www.satsukimono.com/ja/articles/how-much-is-the-entrance-fee-to-the-golden-pavilio" },
    rows: [[["킨카쿠지", "금각사", "로쿠온지", "Kinkaku-ji", "金閣寺", "鹿苑寺"], 500]],
  },
  { cc: "JP", source: { name: "덴류지 공식", url: "https://www.tenryuji.com/info/2026/12/2026.html" }, rows: [[["덴류지", "천룡사", "Tenryū-ji", "Tenryu-ji", "天龍寺"], 500, "정원 요금"]] },
  { cc: "JP", source: { name: "료안지 공식", url: "http://www.ryoanji.jp/smph/" }, rows: [[["료안지", "용안사", "Ryōan-ji", "Ryoan-ji", "龍安寺"], 600]] },
  {
    cc: "JP",
    source: { name: "니조성 공식", url: "https://nijo-jocastle.city.kyoto.lg.jp/admission/fee/?lang=en" },
    rows: [[["니조성", "니조 성", "Nijō Castle", "Nijo Castle", "二条城", "元離宮二条城"], 800, "니노마루 궁전까지 보면 1,300엔"]],
  },
  {
    cc: "JP",
    source: { name: "ANA 여행 안내", url: "https://www.ana.co.jp/ja/us/japan-travel-planner/kyoto/0000002.html" },
    rows: [[["후시미 이나리 타이샤", "후시미 이나리 신사", "후시미이나리 신사", "Fushimi Inari Taisha", "Fushimi Inari-taisha", "伏見稲荷大社"], 0]],
  },
  {
    cc: "JP",
    source: { name: "Walkerplus", url: "https://www.walkerplus.com/spot/ar0726s04628/price.html" },
    rows: [[["우즈마사 교토 빌리지", "도에이 우즈마사 영화마을", "太秦映画村", "東映太秦映画村", "Toei Kyoto Studio Park"], 2800]],
  },
  { cc: "JP", source: { name: "親子マップ", url: "https://oyakomap.jp/spot/725/" }, rows: [[["우메키타 공원", "Umekita Park", "うめきた公園"], 0]] },
  { cc: "JP", source: { name: "立川オンライン", url: "https://park.tachikawaonline.jp/shrines_temples/15_sensoji.htm" }, rows: [[["아사쿠사 센소지", "센소지", "Sensō-ji", "Senso-ji", "浅草寺"], 0]] },
  {
    cc: "JP",
    source: { name: "Walkerplus", url: "https://www.walkerplus.com/spot/ar0313s567662/price.html" },
    rows: [[["포케파크 칸토", "PokéPark Kanto", "ポケパーク カントー"], 4700, "타운 패스. 트레이너즈 패스는 7,900엔부터", true]],
  },
  {
    cc: "JP",
    source: { name: "TOKYO DREAM PARK 공식", url: "https://tdp.tv-asahi.co.jp/reve-lumieres/tickets.php" },
    rows: [[["도쿄 드림 파크", "TOKYO DREAM PARK"], 4200, "몰입형 고흐전 평일 요금. 전시마다 달라요", true]],
  },
  {
    cc: "JP",
    source: { name: "japan-travel-kit 요금표", url: "https://www.japan-travel-kit.com/guides/attractions/japan-attraction-ticket-prices" },
    rows: [
      [["시부야 스카이", "Shibuya Sky", "渋谷スカイ"], [2700, 3400], "15시부터 비싸요"],
      [["도쿄 스카이트리", "Tokyo Skytree", "東京スカイツリー"], 1800, "350층 전망대. 날짜별 요금이고, 당일 현장 창구에서는 500엔을 더 받아요", true],
      [["도쿄 타워", "Tokyo Tower", "東京タワー"], 1500, "메인 데크"],
      [["도쿄 국립박물관", "Tokyo National Museum", "東京国立博物館"], 1000],
      [["우에노 동물원", "온시 우에노 동물원", "Ueno Zoo", "Ueno Zoological Gardens", "上野動物園", "恩賜上野動物園"], 600],
      [["신주쿠 교엔", "신주쿠 공원", "Shinjuku Gyoen", "Shinjuku Gyoen National Garden", "新宿御苑"], 500],
      [["지브리 미술관", "미타카의 숲 지브리 미술관", "Ghibli Museum"], 1000, "예매한 사람만 입장"],
      [["에도 도쿄 박물관", "Edo-Tokyo Museum"], 800],
      [["선샤인 수족관", "Sunshine Aquarium"], [2600, 3200]],
      [["스미다 수족관", "Sumida Aquarium"], 2700],
      [["팀랩 플래닛 도쿄", "teamLab Planets TOKYO", "teamLab Planets"], 3800, undefined, true],
      [["팀랩 보더리스", "teamLab Borderless"], 3400, undefined, true],
      [["도쿄 디즈니랜드", "Tokyo Disneyland", "도쿄 디즈니시", "Tokyo DisneySea"], [8900, 12400], "1데이 패스포트, 날짜별 요금"],
      [["유니버설 스튜디오 재팬", "Universal Studios Japan"], [8400, 11900], "1일권, 날짜별 요금"],
      [["가이유칸", "해유관", "Osaka Aquarium Kaiyukan", "Kaiyukan", "海遊館"], [2700, 3200]],
      [["아베노 하루카스", "하루카스 300", "Abeno Harukas", "HARUKAS 300", "あべのハルカス"], 2200, "하루카스 300 전망대. 온라인 예매는 1,980엔"],
      [["히메지성", "히메지 성", "Himeji Castle", "姫路城"], 2500],
      [["고베 포트 타워", "Kobe Port Tower", "神戸ポートタワー"], 1200],
      [["도다이지", "동대사", "Tōdai-ji", "Todai-ji", "東大寺"], 800],
      [["닛코 도쇼구", "Nikkō Tōshō-gū", "Nikko Toshogu", "日光東照宮"], 1600],
      [["고토쿠인", "가마쿠라 대불", "Kōtoku-in", "Kotoku-in", "高徳院"], 300],
      [["만박기념공원", "엑스포 70 기념공원", "Expo '70 Commemorative Park", "Expo Commemoration Park"], 450],
    ],
  },
  { cc: "JP", source: { name: "Yahoo! 트래블", url: "https://travel.yahoo.co.jp/kanko/spot-00003779/" }, rows: [[["다자이후 텐만구", "다자이후 천만궁", "Dazaifu Tenmangu", "Dazaifu Tenmangu Shrine", "Dazaifu Tenman-gū", "太宰府天満宮"], 0]] },
  { cc: "JP", source: { name: "Yahoo! 트래블", url: "https://travel.yahoo.co.jp/kanko/spot-00003761/" }, rows: [[["후쿠오카 성터", "후쿠오카성", "후쿠오카 성", "Fukuoka Castle Ruins", "Fukuoka Castle", "마이즈루 공원", "Maizuru Park", "舞鶴公園"], 0]] },
  { cc: "JP", source: { name: "도쿄관광 GO TOKYO", url: "https://www.gotokyo.org/kr/spot/76/index.html" }, rows: [[["메이지진구", "메이지 신궁", "Meiji Jingu", "Meiji Shrine", "明治神宮"], 0]] },
  {
    cc: "JP",
    source: { name: "일본 궁내청", url: "https://www.kunaicho.go.jp/visit/higashigyoen/index.html" },
    rows: [[["고쿄 히가시교엔", "Imperial Palace East National Gardens", "East Gardens of the Imperial Palace", "皇居東御苑"], 0]],
  },
  { cc: "JP", source: { name: "MoN 다카나와 공식", url: "https://montakanawa.jp/tickets/" }, rows: [[["MoN 다카나와", "MoN Takanawa: The Museum of Narratives"], 0, "건물 입장은 무료, 유료 전시는 전시마다 요금이 달라요"]] },
  { cc: "JP", source: { name: "thingstodofukuoka", url: "https://thingstodofukuoka.com/kushida-shrine/" }, rows: [[["구시다 신사", "Kushida Shrine", "Kushida-jinja", "櫛田神社"], 0, "하카타 역사관은 300엔 따로"]] },
  { cc: "JP", source: { name: "Yahoo! 트래블", url: "https://travel.yahoo.co.jp/kyushu/35090113/t4220/si1/?accommodation_types=GUEST_HOUSE" }, rows: [[["오호리 공원", "Ohori Park", "大濠公園"], 0, "일본정원은 250엔 따로"]] },
  // ── 대만 ──
  {
    cc: "TW",
    source: { name: "국립고궁박물원 공식", url: "https://theme.npm.edu.tw/npm100/en/visit/ticket" },
    rows: [[["국립고궁박물원", "National Palace Museum", "國立故宮博物院"], 350, "17세 이하는 무료"]],
  },
  {
    cc: "TW",
    source: { name: "Nomado Travel", url: "https://www.nomadotravel.app/en/guides/free-things-to-do-in-taipei" },
    rows: [[["중정기념당", "국립중정기념당", "Chiang Kai-shek Memorial Hall", "中正紀念堂", "룽산사", "맹갑 용산사", "Lungshan Temple", "Longshan Temple", "艋舺龍山寺"], 0]],
  },
  {
    cc: "TW",
    source: { name: "트립어드바이저 무료 명소", url: "https://www.tripadvisor.com/Attractions-g293910-Activities-zft11292-Taiwan.html" },
    rows: [[["화산 1914 창의문화원구", "Huashan 1914 Creative Park"], 0, "유료 전시는 따로"]],
  },
  // ── 베트남 ──
  {
    cc: "VN",
    source: { name: "다낭 관광청", url: "https://danangfantasticity.com/en/news/plan-your-da-nang-journey-2026-updated-admission-prices-for-attractions-and-tourist-sites" },
    rows: [
      [["오행산", "마블 마운틴", "The Marble Mountains", "Marble Mountains"], 40000, "투이선 요금. 암푸 동굴은 20,000동 따로"],
      [["참 조각 박물관", "Da Nang Museum of Cham Sculpture", "Museum of Cham Sculpture"], 60000],
      [["다낭 박물관", "Da Nang Museum"], 50000],
      [["호이안 고대 도시", "호이안 구시가지", "Hoi An Ancient Town", "Hội An"], 120000, "외국인 통합권"],
      [["미선 유적", "미썬 유적", "미선 성지", "Mỹ Sơn", "My Son Sanctuary"], 150000, "외국인 요금"],
      [["바나힐", "바나 힐", "Bà Nà Hills", "Ba Na Hills", "Sun World Ba Na Hills"], 1000000],
    ],
  },
  { cc: "VN", source: { name: "linhungpagoda.com", url: "https://linhungpagoda.com/linh-ung-pagoda-entrance-fee/" }, rows: [[["영응사", "린응사", "Linh Ung Pagoda", "Chùa Linh Ứng"], 0]] },
  {
    cc: "VN",
    source: { name: "SOVABA Travel", url: "https://sovaba.travel/ko/blog/gisa-apec-park-da-nang-opening-hours-ticket-prices-directions-and-useful-visiting-tips-ko" },
    rows: [[["박당 보행자 거리 · APEC 공원", "APEC Park Da Nang", "APEC Park"], 0]],
  },
  {
    cc: "VN",
    source: { name: "VnExpress", url: "https://e.vnexpress.net/news/travel/places/popular-hanoi-attractions-increase-entrance-fees-4704833.html" },
    rows: [
      [["문묘", "하노이 문묘", "Temple of Literature", "Temple of Literature, Hanoi", "Văn Miếu"], 70000],
      [["호아로 수용소", "호아로 형무소", "Hoa Lo Prison", "Hỏa Lò Prison"], 50000],
      [["응옥썬 사당", "Ngoc Son Temple", "Temple of the Jade Mountain"], 50000],
      [["탕롱 황성", "Imperial Citadel of Thăng Long", "Thang Long Imperial Citadel", "Imperial Citadel of Thang Long"], 100000],
    ],
  },
  // ── 태국 ──
  {
    cc: "TH",
    source: { name: "방콕 왕궁 공식", url: "https://royalgrandpalace.th/en/visit/practical-information" },
    rows: [[["방콕 왕궁", "왕궁", "방콕 왕궁 · 왓 프라깨우", "왓 프라깨우", "The Grand Palace", "Grand Palace", "Wat Phra Kaew", "Temple of the Emerald Buddha"], 500, "왓 프라깨우 포함"]],
  },
  {
    cc: "TH",
    source: { name: "Your Thai Guide 요금표", url: "https://yourthaiguide.com/bangkok-big-list-of-entry-fees" },
    rows: [
      [["왓포", "왓 포", "Wat Pho", "วัดโพธิ์"], 300],
      [["왓아룬", "왓 아룬", "Wat Arun", "วัดอรุณ"], 200],
      [["짐 톰슨의 집", "짐 톰슨 하우스", "Jim Thompson House"], 250],
      [["왓 뜨라이밋", "왓 트라이밋", "Wat Traimit"], 100, "박물관은 100밧 따로"],
      [["왓 사켓", "Wat Saket", "Golden Mount"], 100],
      [["왓 벤차마보핏", "Wat Benchamabophit"], 100],
      [["왓 수탓", "Wat Suthat"], 100],
      [["왓 랏차낫다람", "Wat Ratchanatdaram", "Loha Prasat"], 20],
      [["방콕 국립박물관", "Bangkok National Museum", "National Museum Bangkok"], 200],
      [["시암 박물관", "Museum of Siam"], 200],
      [["에라완 박물관", "Erawan Museum"], 400],
      [["무앙보란", "Ancient City", "Mueang Boran"], 700],
      [["룸피니 공원", "Lumphini Park", "Lumpini Park", "에라완 사당", "Erawan Shrine", "벤자키티 공원", "Benjakitti Park", "Benchakitti Park", "방콕 예술문화센터", "Bangkok Art and Culture Centre"], 0],
    ],
  },
  { cc: "TH", source: { name: "Time Out Bangkok", url: "https://www.timeout.com/bangkok/things-to-do/dib-bangkok" }, rows: [[["딥 방콕", "Dib Bangkok"], 700, "외국인 요금. 화·수 휴관"]] },
  { cc: "TH", source: { name: "The Blond Travels", url: "https://www.theblondtravels.com/dusit-central-park-bangkok" }, rows: [[["두싯 센트럴 파크", "Dusit Central Park"], 0, "쇼핑몰 위 옥상 공원"]] },
  // ── 싱가포르 ──
  {
    cc: "SG",
    source: { name: "가든스 바이 더 베이 공식", url: "https://www.gardensbythebay.com.sg/en/frequently-asked-questions/general.html" },
    rows: [
      [["가든스 바이 더 베이", "Gardens by the Bay"], 46, "플라워 돔과 클라우드 포레스트 요금"],
      [["OCBC 스카이웨이", "OCBC Skyway", "Supertree Observatory"], 14],
    ],
  },
  // ── 스페인 ──
  { cc: "ES", source: { name: "구엘 공원 공식", url: "https://parkguell.barcelona/en/planning-your-visit/prices-and-times" }, rows: [[["구엘 공원", "Park Güell", "Parc Güell"], 18, "6세 이하는 무료"]] },
  { cc: "ES", source: { name: "사그라다 파밀리아 공식", url: "https://sagradafamilia.org/en/prices" }, rows: [[["사그라다 파밀리아", "Sagrada Família", "Sagrada Familia"], 26, "오디오 안내 포함. 탑까지 오르면 36유로"]] },
  {
    cc: "ES",
    source: { name: "Barcelona Urbana 요금표", url: "https://barcelonaurbana.com/en/blog/barcelona-attractions-worth-it-guide" },
    rows: [
      [["카사 바트요", "Casa Batlló"], 29, undefined, true],
      [["캄 노우", "캄프 누", "Camp Nou", "Spotify Camp Nou", "FC 바르셀로나 박물관", "FC Barcelona Museum"], 28, "공사 중이라 박물관 관람만 돼요"],
    ],
  },
  {
    cc: "ES",
    source: { name: "Barcelona Urbana 성당 안내", url: "https://barcelonaurbana.com/en/blog/barcelona-cathedral-tickets-prices-free-hours" },
    rows: [
      [["바르셀로나 대성당", "Barcelona Cathedral", "Cathedral of the Holy Cross and Saint Eulalia"], 16],
      [["산타 마리아 델 마르 성당", "산타 마리아 델 마르", "Basilica of Santa Maria del Mar", "Santa Maria del Mar", "Santa Maria del Mar, Barcelona"], 8, "매일 18시부터는 무료"],
      [["산타 마리아 델 피", "Santa Maria del Pi"], 8],
    ],
  },
  { cc: "ES", source: { name: "카탈루냐 미술관 공식", url: "https://www.museunacional.cat/en/opening-hours-and-prices" }, rows: [[["카탈루냐 미술관", "국립 카탈루냐 미술관", "Museu Nacional d'Art de Catalunya"], 12, "토요일 15시부터는 무료(예약)"]] },
  { cc: "ES", source: { name: "호안 미로 재단 공식", url: "https://www.fmirobcn.org/en/accessibility/" }, rows: [[["호안 미로 재단", "호안 미로 미술관", "Fundació Joan Miró"], 18, "온라인 예매는 17유로"]] },
  { cc: "ES", source: { name: "Fever 예매", url: "https://feverup.com/m/110863/en?thm=382" }, rows: [[["바르셀로나 독일관", "바르셀로나 파빌리온", "Barcelona Pavilion"], 9]] },
  { cc: "ES", source: { name: "바르셀로나시", url: "https://www.barcelona.cat/en/what-to-do-in-bcn/parks-and-gardens/jardi-botanic-99106140304" }, rows: [[["바르셀로나 식물원", "Jardí Botànic de Barcelona", "Botanical Garden of Barcelona"], 5, "일요일 15시부터는 무료"]] },
  { cc: "ES", source: { name: "티비다보 공식", url: "https://tibidabo.cat/en/plan-the-visit/rates" }, rows: [[["티비다보", "티비다보 놀이공원", "Tibidabo", "Tibidabo Amusement Park"], 39, "놀이공원 요금. 전망 구역은 무료"]] },
  { cc: "ES", source: { name: "Fever 예매", url: "https://feverup.com/m/121073/en?thm=478" }, rows: [[["토레 글로리에스", "토레 아그바르", "Torre Glòries", "Torre Agbar"], 15.3, "전망대"]] },
  { cc: "ES", source: { name: "Fever 예매", url: "https://feverup.com/m/95523/en" }, rows: [[["파브라 천문대", "Fabra Observatory"], 19, "야간 관람 요금"]] },
  { cc: "ES", source: { name: "바르셀로나시", url: "https://ajuntament.barcelona.cat/horta-guinardo/en/noticies/public-prices-remain-stable-going-into-2026-1587156" }, rows: [[["바르셀로나 동물원", "Barcelona Zoo"], 23]] },
  { cc: "ES", source: { name: "The Better Vacation", url: "https://thebettervacation.com/barcelona/barcelona-aquarium-tickets/" }, rows: [[["바르셀로나 수족관", "Aquarium Barcelona", "Barcelona Aquarium", "L'Aquàrium de Barcelona"], 29, "온라인 예매는 27유로부터"]] },
  { cc: "ES", source: { name: "Barcelona Urbana 박물관 안내", url: "https://barcelonaurbana.com/en/blog/best-museums-barcelona" }, rows: [[["바르셀로나 현대미술관", "Barcelona Museum of Contemporary Art", "MACBA"], 12]] },
  { cc: "ES", source: { name: "mesto-barcelona", url: "https://mesto-barcelona.cz/en/you-must-see/Magic-Fountain/" }, rows: [[["몬주이크 마법의 분수", "Magic Fountain of Montjuïc"], 0]] },
  { cc: "ES", source: { name: "Runner Bean Tours", url: "https://runnerbeantours.com/free-things-to-do-in-barcelona/" }, rows: [[["시우타델랴 공원", "시우타데야 공원", "Parc de la Ciutadella", "바르셀로나 개선문", "Arc de Triomf"], 0]] },
  {
    cc: "ES",
    source: { name: "유럽 박물관 요금표", url: "https://www.artvisitguide.com/european-museum-prices-2026/" },
    rows: [
      [["프라도 미술관", "Museo del Prado", "Prado Museum"], 15],
      [["레이나 소피아 미술관", "국립 소피아 왕비 예술센터", "Museo Nacional Centro de Arte Reina Sofía", "Museo Reina Sofía"], 12],
      [["티센보르네미사 미술관", "티센 보르네미사 미술관", "Thyssen-Bornemisza Museum"], 14],
      [["마드리드 왕궁", "Royal Palace of Madrid"], 18],
      [["빌바오 구겐하임 미술관", "구겐하임 빌바오 미술관", "Guggenheim Museum Bilbao"], 18],
    ],
  },
  {
    cc: "ES",
    source: { name: "피카소 미술관 공식", url: "https://museupicassobcn.cat/en/plan-your-visit/buy-tickets-and-opening-hours" },
    rows: [[["피카소 미술관", "Museu Picasso", "Picasso Museum"], 15, "온라인 예매는 14유로. 2026년 12월 31일까지의 요금"]],
  },
  {
    cc: "ES",
    source: { name: "Barcelona Urbana 티비다보 안내", url: "https://barcelonaurbana.com/en/blog/tibidabo-barcelona-guide" },
    rows: [[["사그랏 코르", "사그라트 코르 성당", "Temple Expiatori del Sagrat Cor"], 0, "탑 승강기는 4유로"]],
  },
  {
    cc: "ES",
    source: { name: "ElNacional.cat", url: "https://www.elnacional.cat/ca/barcelona/pavellons-guell-antoni-gaudi-tornen-obrir-public_766842_102.html" },
    rows: [[["구엘 별장", "구엘 파빌리온", "Güell Pavilions", "Pavellons Güell"], 6, "2022년 재개방 때 요금이에요. 휴관이라는 안내와 주말에 연다는 안내가 엇갈리니 가기 전에 확인하세요"]],
  },
  {
    cc: "ES",
    source: { name: "리세우 극장 공식", url: "https://liceubarcelona.cat/en/faqs" },
    rows: [[["리세우 극장", "리세우 대극장", "Teatre del Liceu", "Gran Teatre del Liceu", "Liceu"], { status: "내부 투어 없음" }, "공연 표가 있어야 들어가며 공연마다 요금이 달라요"]],
  },
  {
    cc: "ES",
    source: { name: "Terra Hispania", url: "https://terrahispania.com/showplace/anella-olimpica-montjuic" },
    rows: [[["올림픽 공원", "Anella Olímpica", "Olympic Ring"], 0, "광장은 11~3월 6~20시, 4~10월 6~22시. 행사 날과 그 전후에는 닫을 수 있어요"]],
  },
  {
    cc: "ES",
    source: { name: "irbarcelona", url: "https://irbarcelona.org/barcelona-monuments/torres-venecianes/" },
    rows: [[["베네치아 탑", "베네치아 타워", "Venetian Towers", "Torres Venecianes"], { status: "밖에서 보는 곳" }, "안에는 특별 행사 때만 들어갈 수 있어요"]],
  },
  // ── 폴란드 ──
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/literature-museum/" }, rows: [[["아담 미츠키에비치 문학관", "Adam Mickiewicz Museum of Literature", "Muzeum Literatury"], 20, "일요일은 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/barbican/" }, rows: [[["바르샤바 바르바칸", "The Barbican", "Warsaw Barbican", "Barbakan"], 0, "성문과 성벽 길은 늘 무료. 안쪽 전시(12즈워티)는 여름에만 열어요"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/polin/" }, rows: [[["폴린 폴란드 유대인 역사 박물관", "POLIN Museum of the History of Polish Jews", "Muzeum Historii Żydów Polskich Polin"], 45, "목요일은 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/warsaw-uprising-museum/" }, rows: [[["바르샤바 봉기 박물관", "Warsaw Rising Museum", "Warsaw Uprising Museum", "Muzeum Powstania Warszawskiego"], 35, "목요일은 무료(현장에서 표를 받아요)"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/national-museum/" }, rows: [[["바르샤바 국립미술관", "National Museum in Warsaw", "National Museum, Warsaw", "Muzeum Narodowe w Warszawie"], 30, "화요일은 상설전 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/zacheta-national-gallery/" }, rows: [[["Zachęta", "Zachęta National Gallery of Art"], 30, "목요일은 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/csw-zamek-ujazdowski/" }, rows: [[["Centrum Sztuki Współczesnej", "Centre for Contemporary Art", "Ujazdów Castle", "Ujazdowski Castle", "우야즈두프성"], 30, "목요일은 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/modern-art-museum/" }, rows: [[["바르샤바 현대미술관", "Museum of Modern Art, Warsaw", "Museum of Modern Art in Warsaw", "Muzeum Sztuki Nowoczesnej w Warszawie"], 40, "18시 이후에는 25즈워티"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/polish-army-museum/" }, rows: [[["폴란드 육군 박물관", "Polish Army Museum", "Muzeum Wojska Polskiego"], 40, "목요일은 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/poster-museum/" }, rows: [[["Poster Museum", "Muzeum Plakatu"], 22, "수요일은 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/krolikarnia-sculpture-museum/" }, rows: [[["Museum of Sculpture", "Muzeum Rzeźby", "Królikarnia"], 15, "조각 공원은 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/royal-castle/" }, rows: [[["바르샤바 왕궁", "The Royal Castle", "Royal Castle, Warsaw", "Zamek Królewski"], 60, "왕의 길 관람 요금. 수요일은 일부 구역만 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/royal-lazienki/" }, rows: [[["와지엔키 공원", "Łazienki Park", "Royal Baths Park", "Łazienki Królewskie"], 0, "공원은 무료. 물 위의 궁전은 60즈워티"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/royal-lazienki/" }, rows: [[["와지엔키 궁전", "Łazienki Palace", "Palace on the Isle", "Pałac na Wyspie"], 60, "금요일은 1층만 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/wilanow-palace/" }, rows: [[["빌라누프 궁전", "빌라노프 궁전", "Wilanów Palace", "Pałac w Wilanowie"], [60, 70], "성수기 70즈워티. 목요일은 무료(당일 표 한정)"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/copernicus-science-centre/" }, rows: [[["코페르니쿠스 과학관", "코페르니쿠스 과학 센터", "Copernicus Science Centre", "Centrum Nauki Kopernik"], 48, "주말과 방학에는 더 비싸요", true]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/marie-curie-museum/" }, rows: [[["마리 퀴리 박물관", "마리아 스크워도프스카퀴리 박물관", "Maria Skłodowska-Curie Museum"], 20, "화요일은 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/museum-of-warsaw/" }, rows: [[["바르샤바 박물관", "Museum of Warsaw", "Muzeum Warszawy"], 25, "목요일은 무료"]] },
  { cc: "PL", source: { name: "바르샤바 박물관 안내", url: "https://muzea.waw.pl/en/museums/chopin-museum/" }, rows: [[["프레데리크 쇼팽 박물관", "Fryderyk Chopin Museum", "Muzeum Fryderyka Chopina"], { status: "공사로 휴관", until: "2027-06-30" }, "2027년 6월까지 닫을 예정이에요"]] },
  { cc: "PL", source: { name: "문화과학궁전 공식", url: "https://pkin.pl/en/viewing-terrace/" }, rows: [[["문화과학궁전", "Palace of Culture and Science", "Pałac Kultury i Nauki"], 30, "30층 전망대 요금"]] },
  { cc: "PL", source: { name: "바르샤바 동물원 공식", url: "https://zoo.waw.pl/dostepnosc/cennik-wejsc-do-zoo" }, rows: [[["바르샤바 동물원", "Warsaw Zoo", "Warszawski Ogród Zoologiczny"], [35, 45], "10~3월 35즈워티, 4~9월 45즈워티"]] },
  { cc: "PL", source: { name: "Nomads Travel Guide", url: "https://www.nomads-travel-guide.com/places/st-johns-archcathedral/" }, rows: [[["St. John's Archcathedral, Warsaw", "St. John's Archcathedral", "Archikatedra pw. Świętego Jana Chrzciciela"], 0, "지하 묘소는 5즈워티"]] },
  { cc: "PL", source: { name: "Nomads Travel Guide", url: "https://www.nomads-travel-guide.com/places/st-annes-church-warsaw/" }, rows: [[["St. Anne's Church, Warsaw", "St. Anne's Church"], 0, "종탑 전망대는 15즈워티"]] },
  { cc: "PL", source: { name: "Nomado 여행 안내", url: "https://www.nomadotravel.app/en/attractions/nozyk-synagogue" }, rows: [[["Nożyk Synagogue", "Synagoga Nożyków"], 20, "대략의 요금이에요. 현금으로 내요"]] },
  { cc: "PL", source: { name: "Yopki 여행 안내", url: "https://yopki.com/explore/us/mz/warsaw/multimedia-fountain-park" }, rows: [[["Multimedia Fountain Park"], 0, "분수 쇼는 5~9월에만 해요"]] },
  // ── 프랑스 ──
  {
    cc: "FR",
    source: { name: "tarifs.org", url: "https://www.tarifs.org/news/tour-eiffel-les-nouveaux-tarifs-du-11-janvier-2027-billet-par-billet/" },
    rows: [[["에펠탑", "Eiffel Tower", "Tour Eiffel"], 37.7, "꼭대기까지 승강기. 2층까지는 24.1유로. 2027년 1월 10일까지는 36.7유로"]],
  },
  {
    cc: "FR",
    source: { name: "파리관광청", url: "https://parisjetaime.com/professionnels/evolution-tarification-musees-parisiens-touristes-hors-europe-a1937" },
    rows: [
      [["루브르 박물관", "Louvre Museum", "Louvre", "Musée du Louvre"], 32, "유럽 밖 방문객 요금. 18세 미만은 무료"],
      [["베르사유 궁전", "Palace of Versailles", "Château de Versailles"], [25, 35], "비수기와 성수기 요금"],
    ],
  },
  {
    cc: "FR",
    source: { name: "프랑스 국립기념물센터", url: "https://www.monuments-nationaux.fr/en/groups-tourism-professionals/what-is-advance-ticketing/rates-2026" },
    rows: [
      [["생트샤펠", "Sainte-Chapelle"], 22, "유럽 밖 방문객 요금"],
      [["에투알 개선문", "파리 개선문", "Arc de Triomphe"], [16, 22], "비수기와 성수기 요금"],
      [["팡테옹", "Panthéon", "Panthéon, Paris"], [13, 16], "비수기와 성수기 요금"],
      [["몽생미셸", "몽생미셸 수도원", "Mont-Saint-Michel Abbey", "Mont-Saint-Michel"], [13, 16], "수도원 요금"],
    ],
  },
  { cc: "FR", source: { name: "노트르담 탑 공식", url: "https://www.tours-notre-dame-de-paris.fr/" }, rows: [[["노트르담 대성당 종탑", "Tours de la cathédrale Notre-Dame de Paris"], 16, "18세 미만은 무료"]] },
  { cc: "FR", source: { name: "montmartre-in-paris", url: "https://www.montmartre-in-paris.com/sacre-coeur-tickets-tours/" }, rows: [[["사크레쾨르 대성당", "Basilique du Sacré-Cœur de Montmartre", "Sacré-Cœur, Paris", "Sacré-Cœur"], 0, "돔에 오르면 8유로"]] },
  { cc: "FR", source: { name: "파리관광청", url: "https://parisjetaime.com/culture/fondation-cartier-pour-l-art-contemporain-p3561" }, rows: [[["까르띠에 재단 미술관 새 전시관", "카르티에 현대미술재단", "Fondation Cartier pour l'art contemporain", "Fondation Cartier"], 15]] },
  {
    cc: "FR",
    source: { name: "유럽 박물관 요금표", url: "https://www.artvisitguide.com/european-museum-prices-2026/" },
    rows: [
      [["오르세 미술관", "Musée d'Orsay"], 16],
      [["오랑주리 미술관", "Musée de l'Orangerie"], 12.5],
      [["로댕 미술관", "Musée Rodin"], 14],
    ],
  },
  // ── 이탈리아 ──
  {
    cc: "IT",
    source: { name: "바티칸 박물관 공식", url: "https://www.museivaticani.va/content/museivaticani/en/organizza-visita/tariffe-e-biglietti.html" },
    rows: [[["바티칸 박물관", "바티칸 미술관", "Vatican Museums", "시스티나 경당", "시스티나 성당", "Sistine Chapel"], 22, "2027년 1월 1일부터. 온라인 예매는 5유로 추가"]],
  },
  { cc: "IT", source: { name: "로마관광청", url: "https://turismoroma.it/en/node/168455" }, rows: [[["트레비 분수", "Trevi Fountain", "Fontana di Trevi"], 2, "9~22시 분수 바로 앞 구역 요금"]] },
  {
    cc: "IT",
    source: { name: "유럽 박물관 요금표", url: "https://www.artvisitguide.com/european-museum-prices-2026/" },
    rows: [
      [["콜로세움", "Colosseum", "포로 로마노", "Roman Forum", "팔라티노 언덕", "Palatine Hill"], 18, "콜로세움·포로 로마노·팔라티노 통합권"],
      [["보르게세 미술관", "Galleria Borghese", "Borghese Gallery"], 18],
      [["우피치 미술관", "Uffizi", "Uffizi Gallery"], 25],
      [["아카데미아 미술관", "Galleria dell'Accademia"], 16],
      [["피티 궁전", "피티 궁", "Palazzo Pitti", "Pitti Palace"], 16],
      [["두칼레 궁전", "두칼레 궁", "Doge's Palace"], 35],
      [["페기 구겐하임 미술관", "Peggy Guggenheim Collection"], 17],
    ],
  },
  // ── 영국·네덜란드·그리스 ──
  { cc: "GB", source: { name: "런던 탑 공식", url: "https://www.hrp.org.uk/tower-of-london/visit/tickets-and-prices/?Step=Buy" }, rows: [[["런던 탑", "런던탑", "Tower of London"], 38]] },
  {
    cc: "GB",
    source: { name: "유럽 박물관 요금표", url: "https://www.artvisitguide.com/european-museum-prices-2026/" },
    rows: [[["대영박물관", "영국 박물관", "British Museum", "내셔널 갤러리", "National Gallery", "테이트 모던", "Tate Modern", "빅토리아 앨버트 박물관", "Victoria and Albert Museum", "런던 자연사 박물관", "Natural History Museum, London", "Natural History Museum"], 0, "상설전. 특별전은 유료"]],
  },
  {
    cc: "NL",
    source: { name: "유럽 박물관 요금표", url: "https://www.artvisitguide.com/european-museum-prices-2026/" },
    rows: [
      [["암스테르담 국립미술관", "Rijksmuseum", "반 고흐 미술관", "반 고흐 박물관", "Van Gogh Museum"], 25],
      [["안네 프랑크의 집", "안네 프랑크 하우스", "Anne Frank House"], 16.5],
    ],
  },
  {
    cc: "GR",
    source: { name: "유럽 박물관 요금표", url: "https://www.artvisitguide.com/european-museum-prices-2026/" },
    rows: [[["아크로폴리스 박물관", "Acropolis Museum", "아테네 국립고고학박물관", "국립 고고학 박물관", "National Archaeological Museum, Athens"], 20]],
  },
];

const BY_NAME = new Map<string, Admission>();
for (const { cc, source, rows } of FEES) {
  for (const [names, price, note, from] of rows) {
    const [amount, upTo] = Array.isArray(price) ? price : [typeof price === "number" ? price : 0];
    const closed = typeof price === "object" && "status" in price ? price : undefined;
    const fee: Admission = { amount, source, ...closed, ...(upTo ? { upTo } : {}), ...(note ? { note } : {}), ...(from ? { from } : {}) };
    for (const n of names) BY_NAME.set(`${cc}:${nameKey(n)}`, fee);
  }
}

/** 확인해 둔 요금 전체(점검용). */
export const ALL_ADMISSIONS = [...BY_NAME].map(([key, fee]) => ({ key, cc: key.slice(0, 2), fee }));

/** 확인해 둔 입장료. 이름이 정확히 같고 나라도 같은 곳만 답한다. */
export function knownAdmission(p: Pick<Poi, "name" | "name_ko" | "name_en" | "wiki_title" | "wiki_title_en">, cc: string | undefined): Admission | null {
  if (!cc) return null;
  for (const n of [p.name_ko, p.name, p.name_en, p.wiki_title, p.wiki_title_en]) {
    const hit = n ? BY_NAME.get(`${cc.toUpperCase()}:${nameKey(n)}`) : undefined;
    if (hit) return hit;
  }
  return null;
}

/** 그날 닫혀 있는 것으로 확인된 곳인지. */
export function closedOn(p: Parameters<typeof knownAdmission>[0], cc: string | undefined, date: string): boolean {
  const until = knownAdmission(p, cc)?.until;
  return !!until && date <= until;
}
