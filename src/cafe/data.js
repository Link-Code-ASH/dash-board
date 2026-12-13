// Game content for the Cafe idle game. Numbers are in won (원). Each staff/equipment line earns `rate` won per
// second per unit; the price of the next unit grows by GROWTH. Changing names is safe; never reuse or rename ids
// (saves refer to them).

export const GROWTH = 1.15;
export const TAP_BASE = 1000; // one hand-made coffee
export const STAR_BONUS = 0.02; // each reputation star: +2% to everything
export const STAR_UNIT = 1e12; // stars = cube root of lifetime sales / STAR_UNIT (first useful move around day 4–6)
export const OFFLINE_CAP_MS = 12 * 3600 * 1000;

// Interior pieces bought with money. Each one appears in the room and adds DECOR_BONUS to all sales. They belong to
// the shop, so moving to a new town starts the interior over (save.decor and save.looks are emptied). `kind` "wall"
// and "floor" are styles: owning one lets you dress the whole shop with it (save.looks picks which one is on).
// `swatch` is the CSS background of the style's preview tile.
export const DECOR_BONUS = 0.03;
// Furniture comes in styles ([id, name, swatch]); once a piece is bought, its open styles switch for free. The first
// STYLE_START styles are open from the start and every move to a new town opens one more of each piece (towns + 3).
// save.looks[piece] says which one is out. Styles bought before round 21 sit in save.decor as "piece:style": they stay
// open (and add STYLE_BONUS each) until the next move clears them.
export const STYLE_START = 3;
export const STYLE_BONUS = 0.01;
export const DECOR = [
  { id: "sill-plants", name: "창가 화분", cost: 3e4, styles: [["base", "세라믹", "#d7cbb8"], ["terra", "테라코타", "#c0704a"], ["pastel", "파스텔", "#f0c0c8"], ["mint", "민트 유약", "#a8d4c4"], ["navy", "블루 유약", "#4a5d84"]] },
  { id: "wall-mint", name: "민트 페인트", cost: 8e4, kind: "wall", swatch: "#cfe5d8" },
  { id: "string-lights", name: "가랜드 전구", cost: 1.5e5, styles: [["base", "웜 전구", "#ffd79a"], ["color", "컬러 전구", "conic-gradient(#ff8a8a 0 25%, #8ad0ff 0 50%, #9be29b 0 75%, #ffd36a 0)"], ["star", "별빛 전구", "#dfe9ff"], ["pink", "벚꽃 전구", "#ffc0d0"], ["gold", "골드 전구", "#ffbf47"]] },
  { id: "floor-lamp", name: "스탠드 조명", cost: 4e5, styles: [["base", "황동", "#b89252"], ["black", "블랙", "#2e2e33"], ["wood", "원목", "#a07850"], ["white", "화이트", "#efe9df"], ["sage", "세이지", "#7f9a86"]] },
  { id: "monstera", name: "몬스테라", cost: 6e5, styles: [["base", "화이트 화분", "#f2ede4"], ["terra", "테라코타", "#c0704a"], ["basket", "라탄 바구니", "#c9a26a"], ["black", "블랙 화분", "#2e2e33"], ["mint", "민트 화분", "#a8d4c4"]] },
  { id: "floor-checker", name: "체커 타일", cost: 1e6, kind: "floor", swatch: "repeating-conic-gradient(#c7674a 0 25%, #f1e8d8 0 50%) 0 0 / 22px 22px" },
  { id: "hanging-plants", name: "행잉 플랜트", cost: 2e6, styles: [["base", "크림 화분", "#e9dcc6"], ["macrame", "마크라메", "#d9c09a"], ["terra", "테라코타", "#c0704a"], ["white", "화이트 화분", "#f6f3ee"], ["mint", "민트 마크라메", "#cfe5d8"]] },
  { id: "tablecloth", name: "테이블보", cost: 4e6, styles: [["base", "레드 체크", "repeating-conic-gradient(#d9455a 0 25%, #fff4ee 0 50%) 0 0 / 10px 10px"], ["lace", "레이스", "#fbf7ee"], ["sage", "세이지 리넨", "#a8c3a8"], ["blue", "블루 체크", "repeating-conic-gradient(#5a7fa8 0 25%, #f4f7fb 0 50%) 0 0 / 10px 10px"], ["lemon", "레몬 리넨", "#f2dc8a"]] },
  { id: "table-flowers", name: "테이블 꽃병", cost: 5e6, styles: [["base", "꽃다발", "conic-gradient(#e9a6a0 0 33%, #f2d17a 0 66%, #c98fb8 0)"], ["sunflower", "해바라기", "#f2c14e"], ["lavender", "라벤더", "#b39ddb"], ["tulip", "튤립", "#e8708a"], ["white", "안개꽃", "#f6f3ee"]] },
  { id: "wall-stripe", name: "줄무늬 벽지", cost: 1.2e7, kind: "wall", swatch: "repeating-linear-gradient(90deg, #f3ead8 0 6px, #c9d6be 6px 16px, #f3ead8 16px 22px)" },
  { id: "mug-shelf", name: "머그컵 선반", cost: 2.5e7, styles: [["base", "원목", "#6b4a33"], ["white", "화이트", "#f2ede4"], ["blue", "빈티지 블루", "#5a7fa8"], ["pink", "핑크", "#f0c0c8"], ["black", "블랙", "#2e2e33"]] },
  { id: "table-lamps", name: "테이블 펜던트", cost: 4e7, styles: [["base", "화이트 돔", "#f2ede4"], ["rattan", "라탄", "#c9a26a"], ["glass", "유리 볼", "#d9ece6"], ["brass", "황동 돔", "#b89252"], ["pink", "핑크 돔", "#f0c0c8"]] },
  { id: "wall-clock", name: "벽시계", cost: 6e7, styles: [["base", "월넛", "#5a3a28"], ["white", "화이트", "#f2ede4"], ["gold", "골드", "#c9a25a"], ["mint", "민트", "#9cc7b4"], ["black", "블랙", "#2e2e33"]] },
  { id: "floor-parquet", name: "바스켓 마루", cost: 1.5e8, kind: "floor", swatch: "repeating-conic-gradient(#b8865a 0 25%, #a0703f 0 50%) 0 0 / 22px 22px" },
  { id: "curtains", name: "창가 커튼", cost: 3e8, styles: [["base", "리넨", "#f0e2c8"], ["sage", "세이지", "#a8c3a8"], ["rose", "로즈", "#e7a9b0"], ["mustard", "머스터드", "#e0b45e"], ["navy", "네이비", "#5a6d91"]] },
  { id: "cake-stand", name: "케이크 스탠드", cost: 5e8, styles: [["base", "딸기 케이크", "#f2a7b0"], ["choco", "초코 케이크", "#6b4030"], ["macaron", "마카롱 탑", "conic-gradient(#f6c6cf 0 33%, #c9e4d6 0 66%, #fbe3a6 0)"], ["matcha", "말차 케이크", "#8fae6a"], ["lemon", "레몬 케이크", "#f6dc6a"]] },
  { id: "record-player", name: "레코드 플레이어", cost: 8e8, styles: [["base", "월넛", "#7a4e33"], ["cream", "크림", "#efe4cf"], ["red", "레드", "#b8453a"], ["mint", "민트", "#9cc7b4"], ["black", "블랙", "#2e2e33"]] },
  { id: "wall-gingham", name: "깅엄 벽지", cost: 2e9, kind: "wall", swatch: "repeating-linear-gradient(0deg, rgba(231,150,160,.4) 0 7px, transparent 7px 14px), repeating-linear-gradient(90deg, rgba(231,150,160,.4) 0 7px, #fbf1ec 7px 14px)" },
  { id: "mirror", name: "아치 거울", cost: 4e9, styles: [["base", "황동", "#b89252"], ["black", "블랙", "#2e2e33"], ["pearl", "펄 화이트", "#f2ede4"], ["rose", "로즈골드", "#e0a08a"], ["wood", "원목", "#a07850"]] },
  { id: "plant-ladder", name: "사다리 화분대", cost: 6e9, styles: [["base", "원목", "#a07850"], ["white", "화이트", "#efe9df"], ["black", "블랙", "#2e2e33"], ["mint", "민트", "#9cc7b4"], ["pink", "핑크", "#f0c0c8"]] },
  { id: "bookshelf", name: "책장", cost: 1e10, styles: [["base", "월넛", "#6b4a33"], ["white", "화이트", "#efe9df"], ["mint", "민트", "#9cc7b4"], ["black", "블랙", "#3a3a3e"], ["pink", "핑크", "#f0c0c8"]] },
  { id: "floor-terrazzo", name: "테라조 바닥", cost: 2.5e10, kind: "floor", swatch: "radial-gradient(circle at 30% 30%, #d9846a 0 3px, transparent 4px), radial-gradient(circle at 70% 60%, #7fa58c 0 3px, transparent 4px), radial-gradient(circle at 45% 80%, #e8c06a 0 2px, transparent 3px) #ece6dc" },
  { id: "umbrella", name: "우산꽂이", cost: 4e10, styles: [["base", "체크 우산", "#d9455a"], ["yellow", "노랑 우산", "#f2c14e"], ["clear", "투명 우산", "#dfe7ea"], ["pink", "핑크 우산", "#f0b8c4"], ["navy", "네이비 우산", "#3d4f73"]] },
  { id: "sofa", name: "소파 코너", cost: 6e10, styles: [["base", "세이지", "#6f8f7a"], ["mustard", "머스터드", "#d9a441"], ["pink", "핑크 벨벳", "#e59aa6"], ["navy", "네이비", "#3d4f73"], ["terra", "테라코타", "#c97a5a"], ["cream", "크림 부클", "#efe4cf"]] },
  { id: "neon-sign", name: "네온 사인", cost: 1.5e11, styles: [["base", "Coffee", "#ff8a6e"], ["love", "Love", "#ff7eb6"], ["open", "Open", "#6ec8ff"], ["hello", "Hello", "#7fe0a0"], ["sweet", "Sweet", "#c49bff"]] },
  { id: "fireplace", name: "벽난로", cost: 2.5e11, styles: [["base", "벽돌", "#a8553d"], ["marble", "대리석", "#efe9df"], ["iron", "무쇠", "#2e2e33"], ["white", "화이트 타일", "#f4efe6"], ["green", "그린 타일", "#6f9a84"]] },
  { id: "wall-flower", name: "꽃무늬 벽지", cost: 4e11, kind: "wall", swatch: "radial-gradient(circle at 30% 35%, #f2a7a2 0 4px, transparent 5px), radial-gradient(circle at 72% 70%, #ffffff 0 4px, transparent 5px) #f6e9c6" },
  { id: "piano", name: "업라이트 피아노", cost: 8e11, styles: [["base", "블랙", "#2a1d17"], ["white", "화이트", "#f2ede4"], ["wood", "원목", "#8a5a3c"], ["red", "버건디", "#6e2a2a"], ["mint", "민트", "#9cc7b4"]] },
  { id: "beanbag", name: "빈백", cost: 1.2e12, styles: [["base", "머스터드", "#d9a441"], ["mint", "민트", "#9cc7b4"], ["lavender", "라벤더", "#b39ddb"], ["pink", "핑크", "#f0b8c4"], ["gray", "그레이", "#9aa0a6"]] },
  { id: "aquarium", name: "어항", cost: 2e12, styles: [["base", "화이트", "#e9e3d8"], ["wood", "원목", "#8a5a3c"], ["mint", "민트", "#a8d4c4"], ["pink", "핑크", "#f0c0c8"], ["black", "블랙", "#2e2e33"]] },
  { id: "gallery", name: "액자 갤러리", cost: 3e12, styles: [["base", "커피 그림", "#c9a07a"], ["plant", "식물 그림", "#7fa58c"], ["animal", "동물 그림", "#f2c14e"], ["sea", "바다 그림", "#7fb4d8"], ["fruit", "과일 그림", "#e8708a"]] },
  { id: "floor-hex", name: "육각 타일", cost: 5e12, kind: "floor", swatch: "radial-gradient(circle, #f3f1ea 0 7px, #b7c9bf 8px) 0 0 / 16px 16px" },
  { id: "bunting", name: "가랜드 깃발", cost: 1e13, styles: [["base", "무지개", "conic-gradient(#e0607a 0 20%, #f2c14e 0 40%, #63b37c 0 60%, #5ea9d6 0 80%, #f08a5c 0)"], ["pastel", "파스텔", "conic-gradient(#f6c6cf 0 33%, #c9e4d6 0 66%, #fbe3a6 0)"], ["cherry", "체리", "conic-gradient(#d9455a 0 50%, #fff4ee 0)"], ["mint", "민트", "conic-gradient(#a8d4c4 0 33%, #f4efe6 0 66%, #cfe5d8 0)"], ["autumn", "가을", "conic-gradient(#c0704a 0 25%, #e0ae4c 0 50%, #8a5a3c 0 75%, #d9a441 0)"]] },
  { id: "cat-bed", name: "고양이 쿠션", cost: 2.5e13, styles: [["base", "크림", "#efe4cf"], ["pink", "핑크", "#f0c0c8"], ["check", "체크", "repeating-conic-gradient(#7f93a6 0 25%, #f4efe6 0 50%) 0 0 / 10px 10px"], ["mint", "민트", "#a8d4c4"], ["gray", "그레이", "#b9bec4"]] },
  { id: "painting", name: "명화 액자", cost: 3e13, styles: [["base", "노을 언덕", "#e9b78f"], ["sea", "바다", "#7fb4d8"], ["flower", "꽃병", "#f2a7a2"], ["night", "밤하늘", "#3d4f73"], ["forest", "숲", "#5f8a5a"]] },
  { id: "wall-brick", name: "붉은 벽돌", cost: 7e13, kind: "wall", swatch: "repeating-linear-gradient(0deg, #d9cbb8 0 2px, #a8553d 2px 11px)" },
  { id: "xmas-tree", name: "크리스마스 트리", cost: 1.5e14, styles: [["base", "클래식", "#2f5d3f"], ["snow", "눈꽃", "#e3ece9"], ["pink", "핑크", "#f0b8c4"], ["gold", "골드", "#e2b54a"], ["blue", "블루", "#9fc2e0"]] },
  { id: "easel", name: "메뉴 칠판", cost: 3e14, styles: [["base", "칠판", "#2f3b33"], ["white", "화이트보드", "#f6f3ee"], ["cork", "코르크", "#c9a06a"], ["navy", "네이비 칠판", "#2f3b55"], ["pink", "핑크 보드", "#f8e1e6"]] },
  { id: "cat-tower", name: "고양이 타워", cost: 5e14, styles: [["base", "세이지", "#a8b5a0"], ["pink", "핑크", "#f0c0c8"], ["gray", "그레이", "#9aa0a6"], ["mint", "민트", "#a8d4c4"], ["cream", "크림", "#efe4cf"]] },
  { id: "floor-dark", name: "월넛 마루", cost: 9e14, kind: "floor", swatch: "repeating-linear-gradient(0deg, #3a2416 0 1px, #5a3a26 1px 9px)" },
  { id: "teddy", name: "곰인형 친구들", cost: 2e15, styles: [["base", "브라운", "#b9875a"], ["pastel", "파스텔", "#f0c0c8"], ["white", "화이트", "#f4efe6"], ["gray", "그레이", "#9aa0a6"], ["honey", "허니", "#d9a441"]] },
  { id: "chandelier", name: "샹들리에", cost: 8e15, styles: [["base", "황동", "#b89252"], ["black", "블랙", "#2e2e33"], ["silver", "실버", "#cfd3d8"], ["rose", "로즈골드", "#e0a08a"], ["white", "화이트", "#f2ede4"]] },
  { id: "wall-night", name: "밤하늘 벽지", cost: 3e16, kind: "wall", swatch: "radial-gradient(circle at 30% 40%, #f3d27a 0 1.5px, transparent 2px), radial-gradient(circle at 70% 70%, #fff0c8 0 1.5px, transparent 2px) #2f3b5a" },
  { id: "trophy", name: "황금 원두 트로피", cost: 1.2e17, styles: [["base", "골드", "#e2b54a"], ["silver", "실버", "#d0d4da"], ["rose", "로즈골드", "#e0a08a"], ["bronze", "브론즈", "#b8804a"], ["jade", "에메랄드", "#6fb08c"]] },
];

export const STAFF = [
  { id: "parttimer", name: "알바생", note: "주문 받고 커피를 날라요", cost: 1.5e4, rate: 1e2 },
  { id: "espresso", name: "에스프레소 머신", note: "한 번에 두 잔씩 뽑아요", cost: 2.7e5, rate: 7e2 },
  { id: "barista", name: "바리스타", note: "라떼 아트까지 척척", cost: 4.9e6, rate: 4.9e3 },
  { id: "dessert", name: "디저트 쇼케이스", note: "케이크와 구움과자", cost: 8.7e7, rate: 3.4e4 },
  { id: "seats", name: "테이블 좌석", note: "앉아서 머무는 손님", cost: 1.6e9, rate: 2.4e5 },
  { id: "delivery", name: "배달 서비스", note: "동네 곳곳으로 커피를", cost: 2.8e10, rate: 1.7e6 },
  { id: "roaster", name: "로스팅 머신", note: "원두를 직접 볶아요", cost: 5.1e11, rate: 1.2e7 },
  { id: "bakery", name: "베이커리 주방", note: "매일 아침 갓 구운 빵", cost: 9.2e12, rate: 8.2e7 },
  { id: "goods", name: "굿즈 브랜드", note: "머그컵과 원두 선물세트", cost: 1.7e14, rate: 5.8e8 },
  { id: "branch", name: "프랜차이즈 지점", note: "다른 동네에도 우리 카페", cost: 3e15, rate: 4e9 },
  { id: "farm", name: "원두 농장", note: "산지에서 직접 들여와요", cost: 5.4e16, rate: 2.8e10 },
  { id: "global", name: "해외 매장", note: "세계 어디서나 같은 맛", cost: 9.6e17, rate: 2e11 },
];

// Efficiency jumps: owning this many of one line multiplies that line by x, automatically (no purchase).
// Each [own, x] stacks with the ones before it, so a line at 100 earns 2·2·2·3 = ×24 per unit.
export const MILESTONES = [
  [10, 2], [25, 2], [50, 2], [100, 3], [150, 2], [200, 3], [250, 2], [300, 3], [400, 4], [500, 5],
  [600, 2], [700, 2], [800, 2], [900, 2], [1000, 10],
];

// Five ×2 upgrades per line, unlocked by how many units you own.
export const TIER_OWN = [1, 10, 25, 50, 100];
const TIER_PRICE = [10, 100, 2000, 2e5, 2e7];
const TIER_NAMES = {
  parttimer: ["친절 교육", "유니폼 맞춤", "주문 앱 도입", "베테랑 알바", "알바 천국"],
  espresso: ["그룹헤드 청소", "듀얼 보일러", "압력 프로파일", "3그룹 머신", "커스텀 머신"],
  barista: ["라떼 아트", "핸드드립 클래스", "센서리 훈련", "대회 출전", "Q그레이더"],
  dessert: ["시그니처 케이크", "제철 과일 타르트", "마카롱 라인", "디저트 셰프", "디저트 맛집"],
  seats: ["푹신한 쿠션", "창가 좌석", "콘센트 자리", "루프탑 테라스", "북카페 코너"],
  delivery: ["보온 포장", "전용 오토바이", "배달 앱 1위", "새벽 배송", "드론 배달"],
  roaster: ["로스팅 프로파일", "블렌드 개발", "싱글 오리진", "로스터리 견학", "로스팅 대회"],
  bakery: ["천연 발효종", "크루아상 장인", "오븐 증설", "브런치 메뉴", "빵지순례 성지"],
  goods: ["로고 머그컵", "드립백 세트", "텀블러 컬렉션", "팝업 스토어", "한정판 콜라보"],
  branch: ["매뉴얼 정비", "물류 센터", "점주 아카데미", "전국 체인", "상장"],
  farm: ["공정 무역", "직접 수확", "가공 시설", "품종 개량", "농장 투어"],
  global: ["도쿄 매장", "뉴욕 매장", "파리 매장", "세계 바리스타 협회", "글로벌 브랜드"],
};

export const UPGRADES = [
  ...STAFF.flatMap((line) => TIER_OWN.map((own, tier) => ({
    id: `${line.id}-${tier + 1}`,
    name: TIER_NAMES[line.id][tier],
    note: `${line.name} 매출 ×2`,
    cost: line.cost * TIER_PRICE[tier],
    need: { staff: line.id, own },
    effect: { type: "staff", id: line.id, x: 2 },
  }))),
  // Hand-made coffee (tapping).
  { id: "tap-1", name: "탬핑 연습", note: "직접 내린 커피 ×2", cost: 5e4, need: { sold: 1e4 }, effect: { type: "tap", x: 2 } },
  { id: "tap-2", name: "우유 스티밍", note: "직접 내린 커피 ×2", cost: 5e5, need: { sold: 2e5 }, effect: { type: "tap", x: 2 } },
  { id: "tap-3", name: "단골 응대", note: "한 잔마다 초당 매출의 1% 추가", cost: 5e7, need: { sold: 2e7 }, effect: { type: "tapRate", v: 0.01 } },
  { id: "tap-4", name: "바 테이블 공연", note: "한 잔마다 초당 매출의 1% 추가", cost: 5e9, need: { sold: 2e9 }, effect: { type: "tapRate", v: 0.01 } },
  { id: "tap-5", name: "사장님 시그니처", note: "한 잔마다 초당 매출의 2% 추가", cost: 5e11, need: { sold: 2e11 }, effect: { type: "tapRate", v: 0.02 } },
  { id: "tap-6", name: "전설의 한 잔", note: "한 잔마다 초당 매출의 2% 추가", cost: 5e13, need: { sold: 2e13 }, effect: { type: "tapRate", v: 0.02 } },
  // Menu: everything earns more.
  ...[
    ["바닐라 라떼", 1e6, 0.1], ["수제 시럽", 1e7, 0.1], ["계절 한정 메뉴", 1e8, 0.15], ["콜드브루", 1e9, 0.15],
    ["크로플 세트", 1e10, 0.2], ["스페셜티 원두", 1e11, 0.2], ["브런치 코스", 1e12, 0.25], ["논커피 라인", 1e13, 0.25],
    ["SNS 맛집", 1e14, 0.3], ["미식 가이드 선정", 1e15, 0.3], ["세계 대회 우승", 1e16, 0.35], ["커피의 전설", 1e17, 0.35],
  ].map(([name, cost, v], index) => ({
    id: `menu-${index + 1}`, name, note: `모든 매출 +${Math.round(v * 100)}%`, cost, need: { sold: cost / 2 }, effect: { type: "all", x: 1 + v },
  })),
  // Regulars (the golden customer).
  { id: "regular-1", name: "스탬프 카드", note: "단골 손님이 더 자주 와요", cost: 3e6, need: { regulars: 3 }, effect: { type: "regularOften", x: 0.75 } },
  { id: "regular-2", name: "단골 이벤트", note: "바쁜 시간이 두 배로 길어요", cost: 3e8, need: { regulars: 10 }, effect: { type: "rushLong", x: 2 } },
  { id: "regular-3", name: "멤버십", note: "단골 손님이 더 자주 와요", cost: 3e10, need: { regulars: 30 }, effect: { type: "regularOften", x: 0.75 } },
];

// Names for how the shop looks, from the furthest line you own this run.
export const STAGES = [
  { from: null, name: "작은 테이크아웃 가게" },
  { from: "espresso", name: "동네 카페" },
  { from: "barista", name: "바리스타 카페" },
  { from: "dessert", name: "디저트 카페" },
  { from: "seats", name: "머물고 싶은 카페" },
  { from: "delivery", name: "동네 맛집" },
  { from: "roaster", name: "로스터리 카페" },
  { from: "bakery", name: "베이커리 카페" },
  { from: "goods", name: "브랜드 카페" },
  { from: "branch", name: "체인 본점" },
  { from: "farm", name: "농장 직영 체인" },
  { from: "global", name: "글로벌 카페 브랜드" },
];

// ---- daily missions, attendance, achievements, golden beans ----

// Three missions a day are picked from these (by date). `stat` is counted from the start of the day.
export const MISSIONS_PER_DAY = 4; // the kinds and goals are in model.js (they depend on what the cafe can do)
export const MISSION_REWARD_SEC = 600; // each mission pays 10 minutes of sales (at least MISSION_REWARD_MIN)
export const MISSION_REWARD_MIN = 2e4;
export const ALL_MISSIONS_BONUS_SEC = 1200; // finishing all of today's pays 20 minutes more

// Attendance: once a day, more for a streak (up to 7 days).
export const LOGIN_REWARD_SEC = 300;
export const LOGIN_REWARD_MIN = 1e4;

// Achievements: reached once, kept for good, each +1% to all sales.
export const ACHIEVE_BONUS = 0.01;
const achieve = (stat, label, goals, names) => goals.map((goal, i) => ({ id: `${stat}-${i + 1}`, stat, goal, name: names[i], label }));
export const ACHIEVEMENTS = [
  // Tiers are only ever added at the end of a list: the id is the stat and the tier's position.
  ...achieve("cups", "직접 내린 커피", [100, 1000, 10000, 100000, 1e6], ["첫 단골 만들기", "손목 스냅", "바리스타의 손", "전설의 핸드드립", "커피의 신"]),
  ...achieve("allTime", "누적 매출", [1e6, 1e9, 1e12, 1e15, 1e18, 1e21, 1e24], ["백만장자 사장님", "10억 카페", "1조 클럽", "천조 그룹", "커피 제국", "커피 은하", "우주 제일 카페"]),
  ...achieve("regulars", "단골 손님", [5, 25, 100, 300, 1000], ["단골 생김", "동네 사랑방", "모두의 아지트", "단골 왕국", "천 명의 단골"]),
  ...achieve("towns", "이사 횟수", [1, 5, 10, 25], ["첫 이사", "떠돌이 사장님", "전국 투어", "이사 전문가"]),
  ...achieve("decor", "인테리어", [3, 8, 16, 28, 44], ["꾸미기 시작", "감성 카페", "인테리어 장인", "꾸미기 달인", "인테리어 완성"]),
  ...achieve("styles", "가구 스타일", [1, 10, 30, 66, 100, 133], ["새 옷 입히기", "스타일리스트", "취향 부자", "컬러 수집가", "무늬 박사", "모든 스타일"]),
  ...achieve("beans", "황금 원두", [1, 10, 50, 200], ["반짝이는 원두", "원두 사냥꾼", "황금 손", "원두 부자"]),
  ...achieve("combo", "최고 콤보", [30, 60, 100, 150, 200], ["리듬 타기", "손이 안 보여", "콤보 마스터", "번개 손", "신의 손가락"]),
  ...achieve("events", "거리 이벤트", [1, 10, 50, 100], ["동네 소문", "이벤트 단골", "거리의 명물", "축제의 주인공"]),
  ...achieve("level", "카페 레벨", [5, 10, 20, 30, 40, 50], ["새싹 사장님", "어엿한 카페", "동네 명소", "전설의 카페", "살아있는 전설", "카페의 신"]),
  ...achieve("bakes", "구운 빵", [10, 100, 500, 2000, 5000], ["첫 오븐", "빵 굽는 향기", "제빵 명장", "빵의 성지", "오븐이 쉬지 않아"]),
  ...achieve("orders", "배달한 주문", [5, 50, 300, 1000], ["주문 받았어요", "단골 주문", "주문 폭주", "배달 제국"]),
  ...achieve("pokes", "손님과 인사", [10, 100, 500, 1000], ["반가워요", "인기 사장님", "동네 연예인", "모두의 친구"]),
  ...achieve("trips", "탐험", [1, 20, 100, 300], ["첫 여행", "산지 탐방가", "커피 탐험가", "세계 일주"]),
  ...achieve("souvenirs", "기념품", [1, 9, 18], ["첫 기념품", "기념품 선반", "세계 수집가"]),
  ...achieve("staffRun", "한 가게 직원·설비", [50, 200, 500, 1000, 2000], ["작은 팀", "북적이는 가게", "대형 매장", "천 명의 식구", "거대 기업"]),
  ...achieve("sold", "진열장 판매", [50, 500, 5000, 50000], ["첫 판매", "빵집 단골", "빵 완판", "전국 빵지순례"]),
  ...achieve("sent", "탐험 출발", [5, 50, 250], ["첫 출발", "배낭 여행가", "탐험대장"]),
  ...achieve("missions", "완료한 미션", [1, 10, 50, 200], ["첫 미션", "성실한 사장님", "미션 달인", "미션 마스터"]),
  ...achieve("logins", "출석", [3, 30, 100, 365], ["사흘째", "한 달 출석", "백일 출석", "일 년 개근"]),
  ...achieve("bestStreak", "최장 연속 출석", [7, 14, 30], ["일주일 개근", "2주 개근", "한 달 개근"]),
  ...achieve("hires", "늘린 직원·설비", [100, 1000, 10000], ["고용 시작", "인사 담당", "대기업 인사팀"]),
  ...achieve("buys", "산 업그레이드", [10, 50, 150], ["업그레이드 맛보기", "업그레이드 중독", "풀업 카페"]),
  ...achieve("decorBuys", "들인 인테리어", [10, 50, 100], ["쇼핑 시작", "가구 쇼핑왕", "인테리어 큰손"]),
  ...achieve("looks", "스타일 바꾸기", [10, 100], ["기분 전환", "매일 새 단장"]),
  ...achieve("trains", "매니저 교육", [1, 10, 27], ["첫 교육", "교육 열정", "만렙 매니저들"]),
  ...achieve("managers", "매니저 고용", [1, 3], ["첫 매니저", "자동화 완성"]),
  ...achieve("gear", "탐험 장비", [3, 6, 10], ["튼튼한 배낭", "전문 장비", "최고급 장비"]),
  ...achieve("recipes", "구워 본 빵 종류", [3, 8], ["빵 탐구", "모든 레시피"]),
  ...achieve("lines", "운영 중인 라인", [6, 12], ["다양한 가게", "모든 라인 운영"]),
  ...achieve("stars", "명성 별", [10, 50, 200], ["반짝 명성", "빛나는 명성", "별들의 카페"]),
];

// Golden coffee beans float by now and then; catching one gives a prize.
export const BEAN_EVERY_MS = [70000, 160000];
export const BEAN_STAY_MS = 11000;
export const FEVER_X = 10; // hand-made coffee ×10 for a while
export const FEVER_MS = 15000;

// ---- cafe level (kept for good, also when moving to a new town) ----
// Almost everything you do gives XP. Each level: +LEVEL_BONUS to all sales, a cash gift, and sometimes something new.
export const LEVEL_BONUS = 0.05;
export const LEVEL_GIFT_SEC = 300; // a level-up pays 5 minutes of sales (at least LEVEL_GIFT_MIN × level)
export const LEVEL_GIFT_MIN = 2e4;
export const XP = { poke: 2,  cup: 1, hire: 2, upgrade: 15, decor: 40, mission: 50, login: 30, regular: 20, bean: 15, event: 60, sell: 0 };
// XP needed to go from `level` to the next one.
export const xpToNext = (level) => Math.round(30 + 18 * level ** 1.55);

// ---- kitchen: bake in the oven, collect later ----
// `sec` baking time, `yield` pieces per batch, `level` cafe level that unlocks it, `xp` per batch collected,
// `min` the least a piece is worth. Pieces fill the showcase; orders want them, or sell them.
export const RECIPES = [
  { id: "cookie", name: "쿠키", sec: 60, yield: 4, level: 1, xp: 6, min: 1500 },
  { id: "scone", name: "스콘", sec: 300, yield: 3, level: 2, xp: 14, min: 6000 },
  { id: "muffin", name: "머핀", sec: 900, yield: 3, level: 4, xp: 28, min: 2e4 },
  { id: "croissant", name: "크루아상", sec: 2400, yield: 4, level: 6, xp: 50, min: 5e4 },
  { id: "donut", name: "도넛", sec: 4500, yield: 4, level: 8, xp: 75, min: 9e4 },
  { id: "cheesecake", name: "치즈케이크", sec: 7200, yield: 2, level: 10, xp: 110, min: 2.5e5 },
  { id: "strawberry", name: "딸기 케이크", sec: 14400, yield: 2, level: 13, xp: 170, min: 5e5 },
  { id: "macaron", name: "마카롱 타워", sec: 28800, yield: 1, level: 16, xp: 280, min: 2e6 },
];
export const PIECE_SHARE = 0.4; // a batch sold piece by piece is worth 40% of the shop's sales over its baking time
export const ORDER_X = 2.2; // an order pays this many times what its pieces would sell for
// Oven slots open with the level.
export const OVEN_LEVELS = [1, 3, 7, 12, 18];

// ---- order board: guests leave orders over time, even while you are away ----
export const ORDER_EVERY_MS = 6 * 60 * 1000;
export const ORDER_SLOTS = [[1, 3], [5, 4], [11, 5], [20, 6]]; // [from level, board size]
export const GUESTS = [
  { id: "rabbit", name: "토끼" }, { id: "cat", name: "고양이" }, { id: "dog", name: "강아지" }, { id: "bear", name: "곰" },
  { id: "squirrel", name: "다람쥐" }, { id: "bird", name: "참새" }, { id: "turtle", name: "거북이" }, { id: "panda", name: "판다" },
];

// Things that open at a level, for the level-up card (recipes and oven slots are added from the tables above).
export const LEVEL_PERKS = [[5, "orders"], [11, "orders"], [20, "orders"]];

// ---- managers: hired once per shop (a new town starts without them), they run part of the bakery for you, also while you
// are away (up to OFFLINE_CAP_MS). The price is `min` sales-minutes at the time you hire (at least `floor` won).
// Work they do earns money as usual; bakes they take out give no XP and orders they deliver half.
export const MANAGERS = [
  { id: "baker", name: "제빵 매니저", label: "자동 굽기", level: 5, min: 20, floor: 2e5 }, // takes batches out, puts the same recipe back in
  { id: "courier", name: "배달 매니저", label: "자동 배달", level: 9, min: 40, floor: 5e7 }, // delivers every order the showcase can fill
  { id: "seller", name: "판매 매니저", label: "자동 판매", level: 14, min: 60, floor: 1e9 }, // sells what no order on the board waits for
];
// Hired managers can be trained with money, Lv 1 → MANAGER_MAX. Each level above 1 adds `step` to what they improve
// (for every bake, order or sale, not only the automatic ones): baker = shorter bake time, courier = order pay,
// seller = showcase price. The next level costs the hire price × MANAGER_LV_PRICE^level.
export const MANAGER_MAX = 10;
export const MANAGER_LV_PRICE = 1.9;
export const MANAGER_STEP = { baker: -0.05, courier: 0.12, seller: 0.12 };

// ---- expeditions: send a team to a coffee region; it comes back with money, XP and maybe a souvenir ----
// The money is `share` × the shop's sales over the trip (fixed when the team leaves). Souvenirs are kept for good
// (also in a new town) and each adds SOUVENIR_BONUS to all sales; a trip finds one it has not found yet with `find`.
export const SOUVENIR_BONUS = 0.02;
export const TEAM_LEVELS = [3, 9, 17]; // teams open with the level
// Expedition gear (bought with money, per shop: back to Lv 1 in a new town): per level above 1, prize +20%, trip time −4%, souvenir chance +4 points.
export const TRIP_GEAR = { prize: 0.2, time: 0.04, find: 0.04 };
export const TRIP_GEAR_MAX = 10;
export const TRIP_GEAR_COST = 30; // minutes of sales for Lv 2
export const TRIP_GEAR_PRICE = 1.8;
export const TRIPS = [
  { id: "santos", name: "브라질 산투스", min: 15, level: 3, share: 0.35, xp: 20, find: 0.35, souvenirs: [["parrot", "앵무새 인형"], ["sack", "원두 자루"], ["ball", "축구공"]] },
  { id: "huila", name: "콜롬비아 우일라", min: 60, level: 5, share: 0.4, xp: 50, find: 0.45, souvenirs: [["orchid", "난초 화분"], ["poncho", "판초"], ["mountain", "안데스 엽서"]] },
  { id: "yirgacheffe", name: "에티오피아 예가체프", min: 180, level: 8, share: 0.45, xp: 110, find: 0.55, souvenirs: [["jebena", "제베나 주전자"], ["drum", "작은 북"], ["cherry", "커피 체리"]] },
  { id: "antigua", name: "과테말라 안티구아", min: 360, level: 12, share: 0.5, xp: 190, find: 0.65, souvenirs: [["volcano", "화산 돌"], ["weave", "수직 천"], ["quetzal", "케찰 깃털"]] },
  { id: "nyeri", name: "케냐 니에리", min: 540, level: 16, share: 0.55, xp: 260, find: 0.75, souvenirs: [["sunrise", "사바나 사진"], ["tent", "캠핑 랜턴"], ["beads", "구슬 팔찌"]] },
  { id: "kona", name: "하와이 코나", min: 720, level: 20, share: 0.6, xp: 340, find: 0.85, souvenirs: [["shell", "조개 목걸이"], ["ukulele", "우쿨렐레"], ["palm", "야자수 셔츠"]] },
];
