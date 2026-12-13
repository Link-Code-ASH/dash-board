# Cafe (카페 운영 방치형 게임)

A snack-sized incremental game: tap to brew coffee, buy staff and equipment that sell on their own, buy upgrades,
and when the shop is big enough, reopen in a new town for permanent reputation stars.

## Play
- **커피 내리기**: click or tap anywhere on the room (a press that moves under 6 px) brews one hand-made coffee
  (`TAP_BASE` 1,000원, more with tap upgrades and later a % of per-second sales). A "+금액" floats up where you pressed.
- **직원·설비** (`STAFF` in `data.js`): 12 lines, each earns `rate` 원/s per unit; the next unit costs ×1.15 (`GROWTH`).
  Buy 1, 10 or as many as you can afford.
- **업그레이드**: five ×2 tiers per line (own 1/10/25/50/100), tap upgrades, menu upgrades (all sales +x%),
  and regular-customer upgrades. Only unlocked, unbought ones are offered, cheapest first.
- **인테리어** (`DECOR` in `data.js`): 12 pieces bought once with money (창가 화분 3만 … 황금 원두 트로피 1.2경). Each appears
  in the room (`buildPieces`, `decor:<id>` flags in `setLevel`) and adds +3% (`DECOR_BONUS`) to all sales and taps. Saved
  as `save.decor` (list of ids); a move to a new town empties it (and `save.looks`), see round 21. New pieces pop into place.
- **단골 손님**: while the page is visible, every ~100–220 s a regular shows up for 14 s. Serving gives a tip or a
  45 s rush (all sales ×5).
- **새 동네에서 다시 열기** (prestige): stars = ⌊∛(lifetime sales / 1조)⌋; each star adds +2% to everything.
  Resets cash, staff and upgrades; keeps stars, lifetime sales and counters.
- Time away counts up to 12 hours (`OFFLINE_CAP_MS`); a "자리를 비운 동안" note shows what was earned.
- Pacing was tuned with a simulated player (4 five-minute sessions a day): ~5 lines on day 1, first useful move to a
  new town around day 4–6, every line in roughly two weeks.

## Level, kitchen and orders (round 10)
애쉬's goal for the game: "가끔 들어와서 이것저것 처리할 컨텐츠가 많고, 성장하는 맛이 확확 느껴지고, 아기자기한 카페 감성".
- **카페 레벨** (`levelInfo`, `addXp`, `XP` and `xpToNext` in `data.js`): nearly every action gives XP (a cup 1, a unit 2,
  an upgrade 15, decor 40, a mission 50, a batch or an order more). Each level adds +5% to all sales (`levelMultiplier`), pays
  5 minutes of sales (`levelGift`) and may open something (`unlocksAt`: a recipe, an oven slot, a bigger order board).
  XP is kept for good, also when moving to a new town. A level-up shows a banner (`LevelUp` in `Kitchen.jsx`) for a few seconds.
- **주방** (`RECIPES`, `OVEN_LEVELS`): 1–5 ovens; a batch bakes in real time (1 minute to 8 hours) and waits in the oven
  until you take it out (`bake`, `collectOvens`). Pieces go to the showcase (`save.stock`); one piece is worth 40% of the
  shop's sales over the baking time (`pieceValue`), sold with `sellStock`.
- **주문 게시판** (`refillOrders`, `makeOrder`): animal guests leave an order every 6 minutes while the board has room
  (3–6 slots by level), also while you are away. Orders are made from the order number and the level, so every device
  sees the same ones. Filling an order pays 2.2× the pieces' worth plus XP (`deliverOrder`); `skipOrder` drops one.
  Every action first puts the arrived orders on the board (`play` in `Cafe.jsx`), and the screen shows them live.
- **어서 와요**: after 5+ minutes away (or any earnings) a card shows the money made and what is waiting (finished ovens,
  empty ovens, orders) with buttons to open them. The attendance card comes after it.
- Save fields: `xp`, `ovens` (`{ r, end }` or null per slot), `stock`, `orders` (`{ id, guest, items }`), `orderSeq`,
  `orderAt`. All optional; `validateSave` fills them and drops unknown recipes.

## Data
- Supabase `cafe_saves` (`supabase/cafe.sql`): one row per account (`payload` = the save, `revision` checked on every
  write). Never `hub_user_data`.
- Local-first in IndexedDB `hub-cafe-v1` (`storage.js`). Actions apply instantly and are written locally ~1 s later;
  the account row is updated at most every 20 s after an action, on leaving the page, and checked (revision only)
  on focus and once a minute while visible. Watching the game never writes: money is always derived from `save.at`.
- A device that has not played yet never writes over the account. When two devices both played, the save that sold
  more in total wins (`preferred`); the other one is kept in the local `recovery` list (last 5).
- Never rename ids in `data.js` or change field meanings; add fields and let `validateSave` fill defaults.

## Screen
The whole game UI is one layer over the shop (`.cf-ui`) and is game-styled with no explanatory sentences. It is scaled
with CSS `zoom` to the size of the game area (`setZoom` in `Cafe.jsx`: 0.9 on a small laptop up to 1.6 on a big
monitor; about 1 on phones), so lengths in `cafe.css` are design pixels and positions handed in from JavaScript are
divided by the zoom. The scene and its speech bubbles stay outside the scaled layer.
Look: see "Calm look (round 19)" at the end (the round 11–17 chunky look with outlines, lips and Jua is gone).
Layout: top-left shop card (level medal whose ring fills with XP, shop name, stars, money, income, bar toward the next
line to unlock) with the menu tray under it (주방, 주문, 미션, 출석, 업적, 기록, 설정; counts when something waits);
top-centre town strip (clock, weather, busy hour, next street event) with boosts (rush, fever, combo), the regular
customer button and notices stacked under it; right the shop menu (직원 / 업그레이드 / 인테리어 / 이사, foldable);
bottom-right of the free area the floor and reset-view buttons; bottom-centre the street event card. At ≤899px
everything stacks at the top (tray = one row of icons) and the menu becomes a bottom sheet. The menu's size is passed
to the scene (`setInsets`) so the diorama is framed in the free area.

## Rendering (`scene.js`, `textures.js`)
A realistic miniature diorama, loaded only when Cafe opens: a cut-away room on a walnut plinth, from a fixed
isometric angle (narrow perspective lens). PBR materials with canvas textures (oak planks, plaster, subway tiles,
marble, slats, chalk menu), RoomEnvironment reflections, a soft sun plus a window spotlight that throws the window
frame's shadow on the floor, soft contact patches under figures, tables and plants, a light bloom on bulbs, tilt-shift
blur, a gentle grade and SMAA, rendered at 1.5–2× pixel ratio. No screen-space AO or film grain: both crawled
("자글거림") when the camera moved.
Staff and guests are original flocked-fur animal figurines (cat, gray cat, bear, rabbit, dog, panda) with bead eyes
and cloth outfits. They are all the same sculpted, rigged body: see "Figures" below.
The room is 11 × 8.8 m (`W`, `D`) with a 5.4 m bar; free-standing things keep their old place in proportion (`sx`, `sz`).
Camera: drag to orbit (a drag across the stage is a full turn), right-drag or shift-drag to pan, wheel or pinch to zoom, the button to reset (no double-click).
Dragging moves the view directly with the pointer; only wheel zoom and reset ease (`easeView`). While the view moves
the scene renders every frame, otherwise ~30 fps (`wake`). Walls facing the camera hide themselves (`updateWalls`).
Guests are simulated by `CustomerFlow`: they come in the door, queue at the register, pick up a cup, sit at a free seat,
stay a while and leave; more lines mean more guests and faster service, and a tap or rush serves the head of the line.
They talk in HTML speech bubbles pinned above their heads (`Bubbles`, `LINES`): orders, staff replies, thanks, table
chats between two guests; at most three at a time, stacked so they don't cover each other.
Staff (`StaffCrew`) work on a raised wooden deck behind the bar (`PLATFORM`, `STEP_H`). The deck has two lanes: the
bar side (drip, espresso, grinder, hand-off, till) and the back counter (cups, beans, syrup, cake), with a walking lane
between them (`LANE_Z`). Orders are real: a guest orders at the till (`flow.orders`), a barista walks to a free brewing
station (`BREW`), brews for 2–3.4 s, carries the cup to the hand-off (`PICKUP`) and the guest takes it there. Staff
without an order restock at the back counter or rest. The cashier (parttimer 1) and the floor server (parttimer 10)
step down at the bar's end (`DECK_EXIT`) to bring treats to seated guests or wipe empty tables.
`setLevel(staffCounts)` shows each piece once its line reaches a count (see `buildPieces`); `pour()` plays the
hand-brew moment (an arm lift).
On the floor and the deck, walkers step round each other, each to their own right (`walkStep`, `MOVERS`).

## Upstairs (second floor)
A whole second floor on top of the shop (`buildUpstairs`): a slab at `F2` over the full footprint with a stairwell,
walls with windows on the two far sides, low parapets on the camera sides, a railing round the stairwell, and a
14-tread open stair along the right wall from the ground floor (`STAIR`). The view shows one floor at a time
(`setFloor`, the 2F/1F button with the number of guests upstairs): on the ground floor the upper floor is lifted off
like a dollhouse lid; on the upper floor the camera rises by `F2` (`view.lift`). Guests who climb up move to three.js
layer 1 (`sortFloors`), drawn and casting shadows only with the upper floor; speech bubbles follow the floor in view.
Upstairs tables (`userData.floor = 2`, children of the upper group): four from the start, six more with `seats`
20–150, plus a rug, bookshelf, plants and pendants. Seats upstairs are flagged `up` and picked twice as often. Guests
walk to the stair foot with `route()`, follow `UP_PATH`, then `route(…, NAV.upstairs())` among the upstairs tables;
their height comes from `groundAt` (tread by tread on the stair). Floor staff never take jobs upstairs.

## Street (`city.js`)
The room is the corner shop of a busy city block, with pavements, a crossing, a
two-way road with cars that stop at traffic lights (`signalPhase`, 26 s cycle) and queue behind each other, street lamps,
other shops and flats around (canvas facades, windows lit at night), and passers-by walking along the pavements.
Each pavement has three bands: guests walk next to the shop (`WALK_X`, `WALK_Z`), passers-by in two lanes in the middle,
and street furniture (lamps, trees, bikes, benches, the bus stop, the busker) stands by the kerb. Every piece is
registered with `solid()` as obstacle circles; passers-by bend round them and round people just ahead (`steer`) and
are never left standing inside one (`pushOut`).
Buildings between the camera and the shop hide themselves (`updateView`). The shop front has a glass door
(`city.door`) that swings open when someone comes near; guests arrive along the street (`STREET`), go in through the
door and leave the same way. `city.onBell` fires when the door opens (hook for the door bell sound).

## Time, weather and street events (`world.js`)
Worked out from the clock alone (same sky on every device, nothing saved): a day in town is 24 real minutes.
- Phases 밤/새벽/아침/낮/저녁: the sun, sky, fog, lamps, window glow and the city's lit windows ease between them
  (`setWorld`, `applyMood`). Guests are fewer at night.
- Rush hours (출근 러시, 점심시간, 퇴근길): hand-made coffee ×1.3–1.5, more guests.
- Weather every 6 game hours: 맑음, 흐림, 비 (rain streaks, wet road, umbrellas, guests stay longer), 눈 (winter months).
- Street events, three a day, 90 s each: 버스킹 공연 (a busker plays by the door) and 거리 축제 (bunting) boost hand-made
  coffee; 단체 손님, 인플루언서 방문, 배달 주문 폭주 ask for N hand-made cups while they last and pay minutes of sales
  (`claimEvent`, at least `EVENT_REWARD_MIN`). Only `save.eventDone` (the last claimed event key) and `stats.events`
  are stored. Achievement 거리 이벤트 counts them.
- HUD: clock, weather and next-event pills in the income row; an event card at the bottom centre while one runs.

## Figures (`figures.js`, `figures.glb`, `tools/cafe/`)
One base figure made in Blender, with small variations on top (애쉬's request, 2026-12-05).
- `tools/cafe/figure_model.py` builds `src/cafe/figures.glb` (about 1.2 MB, a static file of the site, nothing in
  Supabase). Run it with Blender's Python module: `pip install bpy`, then `python tools/cafe/figure_model.py`
  (about a minute). It sculpts the body, four heads (cat, bear, rabbit, dog; ears fused in), eyes, noses, mouths,
  three tails and the clothes (sweater, dress, apron, scarf, cap, helmet), and skins everything to one 35-bone
  skeleton (spine, neck, head, arms, legs, tail, ears, eyes). The file is packed small (16-bit positions, 8-bit
  normals and weights). Vertex colours are masks, not colours: R = lighter fur, G = pattern, B = pink inner ear.
- `figures.js` loads the file once (`loadFigures`, awaited before the scene is built) and `figure({ kind, outfit,
  cloth, extra, seed })` joins the parts a look needs into three skinned meshes (fur, glossy face parts, cloth) on
  its own copy of the skeleton. A look is data in `SPECIES`: which head and tail, fur colours, how the masks are
  used (panda patches, dog ears), tummy width, head size. To add an animal that fits an existing head, add a row
  there; a new head shape, tail or outfit is a new mesh in the Blender script.
- `Rig` moves the skeleton. Poses are written in the figure's own axes as if the arms hung straight down, a few
  numbers per pose that ease into each other. Walking is driven by how far the figure really moved (no sliding
  feet); on top come breathing, looking around, blinking, ear flicks and tail sway. The game only sets
  `rig.sit`, `rig.work` (`brew`, `reach`, `till`, `wipe`, `serve`), `rig.hopAt`, `rig.pourAt`, `rig.say()` and
  `rig.hold(object)` (a cup kept upright in the left hand, which also switches to the carrying pose).
- `tools/cafe/preview.html` (dev server only: `/tools/cafe/preview.html?pose=walk&view=three`) shows the six looks
  in any pose and view for checking changes to the model or the motion.

## Daily play (round 6)
- Golden bean (`GoldenBean`, `catchBean`): floats into the free part of the room every 70–160 s for 11 s. Catching it
  gives money (60%), a ×3 rush for 30 s (25%) or a 15 s fever (hand-made coffee ×10, screen-only state).
- Tap combo: clicks less than 0.9 s apart build a combo (×1 → ×3 at 100), shown as a purple chip.
- Left dock (`Dock` in `Extras.jsx`; at ≤899px a column on the right without labels): 미션, 출석, 업적, 기록, 설정 dialogs.
  - 미션: see round 18 below.
  - 출석: opens once a day after the save is checked against the account; up to ×7 for a streak.
  - 업적: `ACHIEVEMENTS`, each +1% to all sales; checked after every action and every 5 s.
  - 설정: speech bubbles on/off and quality (`setBubbles`, `setQuality`) kept in localStorage `hub-cafe-prefs`.
- Staff list marks the line with the quickest payback as 추천.
All of this lives in the existing one-row save (`stats`, `today`, `login`, `achieved`), a few hundred bytes more.
Walking: `route()` steers guests and floor staff around tables, plants and furniture (`userData.block` circles).

## Sound (`sound.js`, `sounds/`)
Web Audio, locked until the first press (`unlock`), suspended while the tab is hidden. Three buses with toggles in
설정 (효과음 / 환경음 / 음악, localStorage `hub-cafe-prefs`). Loops (cafe chatter, day street, night street, rain,
music box) fade with the town (`setWorld`: crowd, phase, weather, events). One-shots: coin on every tap (pitch climbs
with the combo), buy, upgrade, interior, golden bean, rewards, tabs and dialogs; the room itself plays the till when an
order is placed, espresso/grinder/pour when a barista starts brewing, a cup at the hand-off and the door bell
(`scene.onSound`). Clips in `sounds/*.mp3` are static files found with `import.meta.glob` and cached by the service
worker on first use; any missing clip, and the machine/cup/till sounds the library lacks, are synthesised in code.


## Efficiency jumps and the bakery card (round 12)

- Owning 10, 25, 50, 100, 150, 200, 250, 300, 400, 500 … 1000 of one line multiplies that line automatically (`MILESTONES` in data.js, `milestoneX` in model.js; ×2 mostly, ×3 at 100/200/300, ×4 at 400, ×5 at 500, ×10 at 1000). They stack with the bought ×2 upgrades. Each staff row shows the bar to the next jump and its multiplier; crossing one shows a banner and plays the fanfare.
- Kitchen and orders are one dialog, `BakeryDialog`, read left to right: 1 굽기 (ovens) → 2 진열장 (showcase) → 3 주문 배달 (orders pay ×ORDER_X). A piece an order is missing has a flame badge: pressing it bakes that recipe in the first free oven. The recipe picker marks recipes the board still needs.
- Look: cards are slabs (outline, white rim, dark lip), buttons are glossy candy with an outline on their numbers (`--stroke`), numbers sit in recessed wells with their icon pinned to the edge, staff counts are badges on the icon tile.

## Talk, clicks and interior styles (round 12)

- Lines (`LINES` in scene.js): guests order, chat alone about the weather, the hour, the street event or an interior piece they own (`CustomerFlow.chatter`), and seated pairs sometimes hold a four-line conversation (`convos`). Staff chat in pairs every 22–48 s (`crew`).
- Clicking a figure (`CafeScene.figureAt`, a screen-space capsule from feet to head) makes it hop and answer (`pokeGuest` / `pokeStaff` lines). The first click on a guest each visit calls `onPoke("guest")`: `pokeGuest()` in model.js pays a small tip, 2 XP and counts toward the 손님과 인사 achievement. The click still brews a cup.
- Interior has three parts: 가구 (pieces placed in the room), 벽지 and 바닥 (`kind: "wall" | "floor"` in DECOR). Buying a style puts it up; owned styles switch for free (`setLook`, `save.looks`, cleaned in `validateSave`). The scene swaps the wall and floor maps (`setLooks`; walls use metre UVs from `metreUV`, textures from `wallpaper()` / `floorPattern()` in textures.js).
- New pieces: string lights and bunting on the walls, hanging plants and curtains at the window, a mug shelf; upstairs an arched mirror, a sofa, a piano by the stairwell, a Christmas tree and plush bears.

## Furniture styles (round 14)
- 44 interior items: 33 pieces of furniture and 11 wall/floor styles. Every piece of furniture has 3 (sofa 4) styles in
  `DECOR[].styles` (`[id, name, swatch]`). The first comes with the piece; the others cost `STYLE_PRICE` × the piece and
  add `STYLE_BONUS` each. Owned extra styles live in `save.decor` as `"piece:style"` (so they move with you to a new town);
  `save.looks[piece]` is the one that is out (missing = the first). `buyStyle`, `setLook(save, piece, style)`,
  `styleNow`, `hasStyle`; `validateSave` drops looks you do not own.
- Scene: `buildPieces` builds every style of a piece in its place (`each(id, make)`, colours in `LOOK`); Cafe.jsx sends
  `look:<piece>:<style>` in the counts and only that copy shows (`userData.lookNeed`). Table cloths, flowers and the
  downstairs table pendants are added to each table (`tableBits`).
- Interior tab: an owned piece's card shows round swatches; tap an owned one to switch, a locked one to see its price.

## Managers and expeditions (round 15)
- Managers (`MANAGERS`, `save.managers` = { id: on }): hired once per shop (a new town starts without them, levels too) from a chip under each bakery
  column title; price = `min` minutes of sales (at least `floor`). 제빵 takes finished batches out and puts the same
  recipe back in, 배달 delivers every order the showcase can fill, 판매 sells what no order is waiting for.
  `runManagers` works from `save.managedAt` to now in ORDER_EVERY_MS steps (at most OFFLINE_CAP_MS back) and runs in
  `play()` before anything else; Cafe.jsx calls it every second while `managerWork` says there is work. Their bakes give
  no XP, their deliveries half.
- Expeditions (`TRIPS`, `TEAM_LEVELS`, `save.trips`, `save.souvenirs`): a team goes to a coffee region for `min`
  minutes; the prize (`share` × sales over the trip) is fixed when it leaves. Coming back may bring a souvenir of that
  region not found yet (`find`), each +SOUVENIR_BONUS to all sales, kept for good. Dock entry 탐험 (Trips.jsx).

## Lines, upgrade cards and manager levels (round 16)
- Everything people say lives in `lines.js` (about 540 lines). `say(list)` keeps the last ~60% of a list out of the
  draw, so a line does not come back soon. Guests also say things about their own animal (`LINES.species`, picked by
  `fig.userData.species`), muse while queueing (`LINES.queue`), and notice each interior piece (`LINES.decor[id]`).
  Bubbles wrap at 14em.
- Upgrade cards show what they improve (icon + short name + ×/+% tag), the upgrade's own name small, and the extra
  earnings it adds (`rates` with it bought minus now, per second or per hand-made cup). The best extra-per-second for
  the money wears the 추천 badge.
- Orders and the showcase are separate (애쉬 2026-12-07): ovens bake for the showcase only (sold as they are, the seller
  sells all of it); each order is baked on its own — 굽기 on the order card (`startOrder`, time = every batch it needs
  one after another, `orderMs`), then deliver when `orderReady`. The courier starts and delivers orders by itself.
- Nothing opens by itself on entry except attendance once a day (애쉬 2026-12-07/08): no welcome card, and catch-up level-ups/achievements in the first 5 s are applied without banners.
- Managers train from Lv 1 to `MANAGER_MAX` (save.managerLv; missing = 1). Each level above 1 applies
  `MANAGER_STEP` to every bake/order/sale, not only the automatic ones: baker = bake time −5%, courier = order pay
  +12%, seller = showcase price +12%. Next level = hire price × `MANAGER_LV_PRICE`^level. Ovens store their own `ms`
  so the progress bar is right after the baker speeds up.
- Text centring (round 17, Jua) no longer applies: round 19 uses Pretendard, which sits centred on its own.

## Missions, achievements, expedition gear, rider and piano (round 18)
- 오늘의 미션 (애쉬 2026-12-12 "매일 현재 상황에서 가능한 미션 랜덤"): `MISSION_KINDS` in model.js, each with a stat, goals
  sized to the shop and an optional `when(save)` (only things the shop can do now: a recipe it can bake, a line it
  owns, teams for expeditions…). `pickMissions` draws `MISSIONS_PER_DAY` by a day-seeded random, at most one per
  `group`. `startDay` stores them in `today.missions` with a base snapshot of every stat, so progress = stat now − base.
  Reward = 10 min of sales each, all of them = 20 min more.
- Achievements: 118, many new stats (sold, sent, missions, logins, bestStreak, hires, buys, decorBuys, looks, trains,
  managers, gear, recipes, lines, stars). New tiers only go at the end of a list so old ids (`stat-N`) stay.
- Expeditions: a region with a team already away can't be picked again (`tripAway`). 탐험 장비 (`save.gear`, Lv 1–
  `TRIP_GEAR_MAX`) adds per level `TRIP_GEAR` prize +20%, time −4%, souvenir chance +4%; price grows by
  `TRIP_GEAR_PRICE`.
- The delivery bear (`DeliveryRider` in scene.js, shown with 배달 서비스) is no longer a figure standing by the door:
  it comes in from the street, waits a few seconds at the showcase, rides off and is away 18–40 s. A delivered order
  (`scene.dispatch()`) sends it off at once.
- The upright piano stands upstairs beside the stairwell, keys toward the room (it used to face the open front with
  its bench outside the floor).

## Calm look (round 19)
애쉬 2026-12-12: "버튼 하나하나가 사람 주먹만한 느낌… 세련되고 힐링 느낌을 원한 거지 뭉텅이가 아니야". The whole UI was
redone in `cafe.css`, with the same markup and layout:
- Frosted cream cards (`rgba` paper + backdrop blur), a white hairline edge and a soft two-layer shadow. No outlines
  around text, no solid lips under buttons, no glossy gradients, no awning (`.cf-awning` is hidden).
- Pretendard (HUB's font) with weights: 650–750 for names and numbers, 500 body; letter-spacing −0.01em. Jua is no
  longer loaded.
- Small flat controls: price/claim buttons 38/34px, tabs and segmented choices as a sunken track with a white raised
  pick, icon tiles 40px (soft tint of the hue, icon in the hue, `Icon` draws ~82% of the size asked), counts 18px.
- Palette: sage `--sage` = buy, honey `--gold` = reward/claim, soft coral `--red` = counts, deep green `--shop` only for
  small accents; progress bars are flat and thin.
- Tab counts are small coral dots after the label; tabs size to their labels.
- UI zoom is smaller: 0.85–1.3 from a 1360 × 860 design area (phones 0.92–1.12).
- HUB's phone CSS gives every button `min-height: 44px`; the cafe resets it so its buttons keep their sizes.

## Drinks on the bar, cups on tables, more tables (round 20)
애쉬 2026-12-12: "점원들이 음료를 진짜 내놓고 손님들은 진짜 음료를 가져갔으면", "테이블이 너무 적어".
- The barista carries the finished drink to the hand-off spot and sets it on the bar (`CustomerFlow.placeCup`, four
  `BAR_SLOTS` at the counter's front edge). Its guest waits a step back from the bar, then walks up to that cup
  (`PICK_Z`), reaches over (`serve` pose) and takes it; the cup leaves the bar and appears in their hand. If the bar
  is full the barista holds the drink a moment. Only after 40 s with no drink is one handed over anyway.
- Seated guests put their cup on the table in front of them (`seatThing`, per seat); the floor staff's treat is a
  plate of cake set on the table. Both stay after the guest leaves until the table is wiped (tables with leftovers are
  wiped first) or 75 s pass. Tables no longer have fixed cups on them.
- Tables open much sooner: downstairs all 7 by 20 seats (0, 0, 3, 6, 10, 15, 20), upstairs 4 at once and the rest by
  60 seats.

## Interior starts over in each town (round 21)
- `openNewTown` empties `save.decor` and `save.looks`: every shop is decorated again from scratch.
- In exchange furniture styles are no longer bought: every piece has 5 (sofa 6) styles, the first `STYLE_START` (3) are
  open as soon as the piece is bought and each move opens one more (`styleOpen(towns)`, `movesForStyle`, `hasStyle`).
  Locked swatches show the moves still needed (store icon +N). Switching is free (`setLook`) and adds no sales.
- Styles bought with money before this round stay in `save.decor` as `"piece:style"` (still open, still `STYLE_BONUS`
  each) until the next move clears them. Achievement `styles` counts open extra styles on owned pieces.
- New styles are colours in `LOOK` (scene.js) or extra cases in the builders that take the style id (monstera,
  tablecloth, tableLamp, cakeStand, umbrellaStand, fireplace tiles, beanbags, gallery, catBed, easel, painting).
- Same round: a move also empties the bakery (ovens, showcase stock, order board, managers and their levels) and the
  expeditions (teams away, gear back to 1). Kept: stars, lifetime sales, cafe level/XP, souvenirs, achievements, stats.
