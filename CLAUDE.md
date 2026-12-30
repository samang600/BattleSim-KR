# 배틀시뮬 KR — 작업 규칙

한국어 포켓몬 배틀 앱. 앱은 `battle-kr/`, 배틀 엔진은 루트의 `sim/` `data/` `lib/` (Pokémon Showdown, MIT).
사용자와는 **한국어**로 대화한다.

## 빌드·확인
- `npm install` → `node battle-kr/build.mjs` (웹: `battle-kr/dist/index.html`), `--android` 면 안드로이드 assets 에도 복사.
- 엔진 데이터(`battle-kr/src/gen/*.json`)를 다시 만들 때만 `node build` → `node battle-kr/scripts/gen-data.cjs`.
- 화면 변경은 Playwright 로 **Pixel 7(deviceScaleFactor 2)** 크기에서 직접 눌러 보고 스크린샷으로 확인한 뒤 사용자에게 보낸다. 콘솔 `pageerror` 가 없어야 한다.
- 저장 데이터는 localStorage `pkbkr:*` (settings, teams, tower-*, factory-*, records …).

## 릴리스 루틴 (공식 버전에 들어가는 작업 묶음이 끝날 때만)
- **개발자 빌드에서만 보이는 작업은 버전을 올리지 않고 APK 도 만들지 않는다** — 커밋·푸시와 스크린샷 확인까지만. APK 는 공식(정식) 버전에 한해서만 빌드한다(정식 APK 버전이 꼬임).
1. `battle-kr/android/app/build.gradle` 의 `versionCode` +1, `versionName` 올림(`package.json`·`package-lock.json` 버전도), `battle-kr/README.md` 의 APK 파일명·버전 문구 갱신, 바뀐 기능을 README 에 적기, `battle-kr/src/changelog.ts` 맨 위에 짧은 업데이트 소식 추가(웹에서 새 버전 첫 실행 때 보여 줌 — 사용자가 알아야 할 새 기능·큰 변화만 한두 줄로. 칸 크기·간격·위치 조정, 문구 삭제 같은 작은 손질이나 같은 기능을 여러 번 다듬은 과정은 적지 않고, 이미 적은 항목이 있으면 그 항목을 고쳐 하나로 유지. 항목이 없으면 창이 뜨지 않음).
2. `node battle-kr/build.mjs --android`
3. 서명 빌드 (`battle-kr/android` 에서):
   `BATTLESIM_KEYSTORE=<키스토어 경로> BATTLESIM_KEY_PASSWORD=<비밀번호> ./gradlew assembleRelease`
4. `battle-kr/release/BattleSimKR-v<버전>.apk` 를 새 파일로 교체(이전 APK 삭제, 폴더 하나에 최신 하나만).
5. 커밋·푸시, APK 와 스크린샷을 사용자에게 보내고 바뀐 점을 한국어로 정리.

## 버전·공식 웹 (갈래를 나누지 않는다)
- 버전은 `main` 한 줄만 쓴다. 공식 웹(`web` 브랜치)은 **`main` 을 그대로 옮겨서만** 올린다: `git push origin origin/main:refs/heads/web` → pages.yml. `web` 에 따로 커밋하거나 일부만 골라 넣지 않는다(버전이 두 갈래가 됨).
- 버전 숫자를 낮추지 않는다 — 앱은 공식 웹의 버전이 자기보다 높을 때만 자동 갱신하므로, 이미 나간 APK 보다 낮아지면 갱신이 끊긴다.
- 챔피언스 모드는 v2.84.0, 쇼다운 모드는 v2.98.0 부터 정식 공개 (타이틀의 모드 고르기: 아케이드 / 챔피언스 / 쇼다운 — `main.tsx` 의 `BIG_MODES`).
- 시나리오 모드(관동 편, 제작 중)는 v2.85.0~v2.97.0 에 공개했다가 사용자 요청(2026-12-18)으로 v2.98.0 부터 타이틀에서 숨겼다 — 개발자 빌드 전용(`main.tsx` 의 `SCENARIO_ON`), 저장은 그대로. 쇼다운 모드(`SHOWDOWN_ON`, 「시험판」 표시)·커스텀 도구(`CITEM_ON`)·방 지켜보기(`ROOM_WATCH_ON`)·교환소 쇼다운 그림 모음은 v2.98.0 부터 정식. 새로 숨길 것이 생기면 `__DEV_BUILD__` 로 가린다.
- 아케이드 모드의 새 메뉴 디자인(`main.tsx` Home 의 `NEW_UI` 갈래, `.h2-*`)도 v2.84.0 부터 정식.
- 예전 시뮬레이터 모드는 **아케이드 모드**라 부르고, 랭크 매치·PWT 는 챔피언스 모드로 옮겼다(아케이드 메뉴에서 빠지고 배틀팰리스가 큰 칸). 예전에 아케이드에서 쌓은 랭크 RP·PWT 우승 기록은 저장에 남아 있고, 챔피언스의 랭크는 `-ch` 로 새로 센다.
- 공식(정식) 버전에 들어가는 수정은 릴리스 루틴이 끝나면 **바로 공식 웹에도 올린다** (사용자 요청, 2026-11-15: 「수정하면 바로 웹에 올려줘」). 올린 뒤 실제 사이트가 새 버전으로 바뀌었는지 확인한다. 개발자 빌드 전용 작업·시안은 해당 없음.
- 미러: `https://battlesim.pages.dev/` (Cloudflare Pages 프로젝트 `battlesim`) — pages.yml 이 GitHub Pages 에 올리는 폴더를 그대로 한 번 더 올림(저장소 시크릿 `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID` 가 있을 때). 앱의 버전 확인·그림 주소는 계속 github.io 를 씀. 저장 데이터는 주소별로 따로.

**서명 키스토어·비밀번호는 절대 저장소에 커밋하지 않는다.** 환경변수로만 넘긴다.
키스토어가 없으면 사용자에게 받는다 — 다른 키로 서명하면 기존 설치본 위에 업데이트가 안 된다.

## 디자인
- UI 를 고칠 때는 `.claude/skills/pokemon-pixel-ui` 규칙(도트 계단 모서리 `scripts/pixring.py`, 흐림 없는 그림자, 2px 격자, 갈무리 글꼴)을 따른다.
- 디자인을 크게 바꿀 때는 먼저 시안 스크린샷을 보여 주고 확인받는다.
- **버튼 안의 글자·그림은 반드시 가운데 정렬**(가로·세로)인지 스크린샷으로 확인한다 — 사용자가 중요하게 보는 요소. 고정 폭 버튼은 `display: flex; align-items: center; justify-content: center` 로, 화살표 같은 기호는 글자 대신 도트 그림(clip-path)으로 그린다. 글자 중심과 버튼 중심의 차이를 Range 로 재서 2px 안인지 본다.
- 실제 게임 그래픽·음악 파일은 쓰지 않는다. 트레이너·포켓몬 스프라이트는 Showdown 스프라이트 서버 것을 쓰며 `scripts/fetch-sprites.sh` 로 오프라인 묶음을 만든다.

## 음악
- 칩튠 곡은 `battle-kr/music/gen3.py` 가 만든 `src/gen/chip-gen3.json` (새로 작곡한 선율). 재생은 `src/sound.ts` 의 GBA 풍 음원(gbaTone·gbaDrum·gbaEcho).
- 기존 게임 곡을 그대로 쓰거나 알아볼 수 있게 어레인지하지 않는다(저작권). 분위기·장르 기법만 참고해 새로 쓴다. 저작권이 끝난 옛 곡(전래 캐롤 등)의 어레인지는 사용자 요청으로 허용(2026-12-08, `x…` 곡들) — 곡마다 악상·진행의 의도를 주석에 적는다.

## 주요 파일
| 파일 | 내용 |
|---|---|
| `src/main.tsx` | 라우팅·타이틀·설정 화면 |
| `src/modes.tsx` | 배틀타워·팩토리·네임드·PWT·랭크·프리 배틀 흐름, 난이도(`opts.diff`), 다음 상대 저장(`state.next`), `BgmRow` |
| `src/ui/battle.tsx` `src/ui/battle-log.tsx` | 배틀 화면·연출·리플레이 재생 / 배틀 기록 창(글자 줄 `log` + 줄마다 곁들인 `LogMeta` 로 턴·기술 칸·HP 바로 묶어 그림) |
| `src/ui/teambuilder.tsx` `src/ui/screens.tsx` `src/ui/core.tsx` | 팀 편집·공용 화면·공용 컴포넌트 |
| `src/ai.ts` | AI (aiVer 3: 필드 평가 + 플레이어 습관 예측. 상대 선택을 미리 보는 기능은 사용자가 불합리하다고 해서 뺐음) |
| `src/sets.ts` | 무작위 세트·메가 맞춤(`fitSetToMega`)·볼 컨셉·노력치 표시 |
| `src/trainers.ts` `src/trainer-lore.ts` `src/trainer-lines.ts` | 네임드/일반 트레이너, 대사(나무위키 기준, 없으면 인물에 맞춰 보충) |
| `src/sound.ts` | 효과음·배경음악, `BGM_CHOICES`, `pickBattleMusic` |
| `src/rewards.ts` `src/ui/shop.tsx` | 보상: BP 지갑·얻는 규칙·교환소 상품·주간 과제 / 교환소 화면·카드 꾸미기·승리 연출 (꾸미기 전용, 배틀 능력 영향 없음) |
| `src/champions.tsx` `src/champions-data.ts` | 챔피언스 모드(정식): 6마리 파티로 시작·스카우트(일반·지명, 12시간마다 무료 1회, 도구 없이 옴)·로스터(박스형, 포켓몬·트레이닝은 팝업 창)·상점(검색)·미션·랭크 매치와 PWT(`modes.tsx` 의 `runRank`/`runPWT` 에 `ArenaCtx` 로 내 팀을 넘김 — 랭크는 더 어려운 척도·RP 는 `-ch` 로 따로, PWT 는 지방 리더스 전부 → 월드 리더스 5회 → 사천왕 대회 5회 → 챔피언스 순으로 열림)·타워(싱글·더블, 상대도 6마리)·도구 중복 불가·규칙은 설정의 배틀 규칙·승급전 스토리(랭크 매치 등급이 오르면 열림)와 컷씬(`EVENTS`). PWT 는 마스터볼급부터·오픈 대회 우승 뒤 리더스. 전용 심볼 3종(`CSYM`, 저장 `sym`)·타워 이야기(`TOWER_EVENTS`)·전용 업적/칭호/꾸미기(`stats.ts`·`rewards.ts` 의 `CHAMP_ON` 갈래). 초기화는 설정 화면 맨 아래. 값(BP)·등급·대사는 data 쪽. 저장 `champions`, 재화는 `rewards.ts` 의 BP(`spendBP`) |
| `src/scenario.tsx` `src/scenario-data.ts` `src/scenario-script.ts` | 시나리오 모드(개발자 빌드 전용, 제작 중): 관동 편 |
| `src/online.ts` `src/online-ui.tsx` `src/online-coop.ts` `server/` | 온라인: 서버(Cloudflare Worker, `battle-kr/server`)는 방·선택 중계만 하고 두 앱이 같은 엔진을 돌림. 협력 타워(`online-coop.ts`)는 서버를 고치지 않고 그 중계 위에 얹음 — 방 모드는 규칙 칸 앞 `coop~`. 2vs2 멀티배틀(`multi~`, `TeamSession`)은 서버의 4인 방(`seats: 4`, p1·p2 대 p3·p4)이 필요 — 서버가 `GET /` 에 `seats4` 를 알릴 때만 앱에 버튼이 보임. 서버 배포에는 Cloudflare 토큰이 필요(저장소에 없음). 로컬 시험: `server` 에서 `node build.mjs && npx wrangler dev --local --port 8787`, 앱 localStorage `pkbkr-server` = `127.0.0.1:8787` |
| `src/ps-client.ts` `src/ps-ui.tsx` `src/ps-social.tsx` `src/ps-battle-ui.tsx` | **쇼다운 모드**(타이틀의 독립 모드, v2.98.0 부터 정식·「시험판」 표시 — `main.tsx` `SHOWDOWN_ON`): 쇼다운 본 서버에 웹소켓(`sim3.psim.us`)으로 접속. 로그인(회원가입은 공식 사이트로 여는 버튼) → 형식 고르기(서버의 `|formats|` 목록 그대로, 검색·즐겨찾기) → 내 팀 형식이면 팀 고르기(`packTeam` 으로 `/utm`, 치트·커스텀이 든 팀은 `teamBlock` 이 막음, 규칙 위반은 서버의 거절 안내를 창으로) → 상대 찾기 또는 이름으로 도전 보내기·받은 도전 수락/거절(귓속말 줄 `/challenge`) → 팀 미리보기(`TeamPreview`: 상대 6마리를 보고 선출 순서, 배틀 화면 앞의 별도 화면) → 배틀. 서버가 보내는 배틀 줄·선택 요청만으로 배틀 화면을 그림(`PSBattle` 이 `setup.online` 자리에 들어가고 엔진 Battle 의 대역 `battle` 을 내놓음 — `psRemote` 표시가 있으면 예상 데미지·전적·리플레이 저장을 건너뜀). 배틀 중 서버 타이머(`PSClock`: 켜기·이번 차례 남은 시간, 상대 시간은 서버가 알릴 때만)와 채팅(`PSChat`: 버튼·말풍선·창, 상대 채팅 숨기기). 로그인은 쇼다운 로그인 서버가 CORS 를 받지 않아 우리 서버의 `/ps-login`(`server/src/index.ts` `psLogin`, 전달만 하고 비밀번호를 저장·기록하지 않음)을 거침. 상대를 기다리는 동안 「선택 취소」(`PSUndo` → `/undo`, 팀 미리보기에서도). 로그인 뒤 탭 3개(`ps-social.tsx`): 대전 · 채팅(서버의 방 목록 `/cmd rooms` 에서 들어가기, 귓속말 — `PSClient.rooms`) · 관전(고른 형식의 진행 중 배틀 `/cmd roomlist`). 끝내지 않은 내 배틀은 대전 탭의 「돌아가기」(관전·재접속은 지난 줄을 `backlog` 로 넘겨 화면이 빠르게 따라잡음). 4단계(`ps-profile.tsx` `ps-guide.tsx` `ps-trainers.ts`): 여러 배틀 동시 진행(배틀 메뉴의 「로비로」 → `PSBattle.detach()`, 받은 줄은 `hist` 에 쌓였다가 다시 열 때 `backlog` 로 따라잡음, 로비의 배틀 목록에 「내 차례」) · 프로필(형식별 레이팅 — 서버 `/ps-ladder` 가 쇼다운의 공개 래더를 전달, 트레이너 그림 `/avatar` — 그림 목록은 `gen/ps-trainers.json`) · 가이드(포켓몬 티어·형식별 규칙 — 쇼다운 사이트의 `/data/formats.js`·`formats-data.js` 를 받아 `parseJs` 로 글자로만 읽음, 규칙 이름·설명은 `gen/ps-rules.json`(`scripts/gen-ps-rules.cjs`) + `RULE_KO`) · 채팅 방 즐겨찾기(`ps-room-fav`)·접속자 명단·공지·시각·이모지 · 방 소개·공지·배너(`|raw|`·`|html|`·`|uhtml|`)는 `ps-html.ts` `cleanHtml` 로 걸러(허용 태그·속성·스타일만, 그림·링크는 https, 스크립트·서버 명령 버튼·동영상은 버림) 대화 흐름에 밝은 상자(`RichBox`, `.psh`)로 그림 · 넓은 화면(로비는 대전|채팅 두 칸 `.ps-two`, 배틀은 기록 칸 아래 절반에 채팅 `.side-col` + `PSChat dock`) · 형식 즐겨찾기 기본값에 챔피언스 공식 규칙(`FAV_DEFAULT`). 교환소의 「쇼다운 그림 모음」(앱의 트레이너가 쓰지 않는 그림, `rewards.ts`). 로그인의 「비밀번호 기억하기」는 앱 저장 칸 밖의 `pkbkr-ps-pass`(이 기기에만, 백업 제외). 시험: Playwright `page.routeWebSocket` 으로 가짜 서버(`dist/sim/battle-stream`)를 붙임(이 작업 환경의 IP 는 쇼다운에서 잠겨 실제 대전 불가 — 실제 대전은 사용자가 확인). 로컬 주소 바꾸기 localStorage `pkbkr-ps-server` |
| `src/custom-ability.ts` `src/custom-move.ts` | 치트 팀 전용 커스텀 특성(저장 `cabilities`: 「언제·조건→무엇을」 규칙 → `buildAbility` 가 쇼다운 특성 이벤트로 옮김. `base` = 바탕으로 가져온 기존 특성 최대 3개 — `ps/registry.ts` `mergeAbility` 가 이벤트를 합치고 `hasAbility` 를 덧대 바탕 특성도 지닌 것으로 답함)·커스텀 기술(저장 `cmoves`: 수치·성질·추가 효과 → `buildMove`, 연출은 `an` 기술의 것을 빌림 — `customAnim`. `base` = 바탕으로 삼은 기존 기술 — 그 엔진 데이터를 복사해 고친 수치만 덮어쓰고 추가 효과를 더함, 편집 화면은 `fromBase` 로 값을 채움). `RAW.abilities`/`RAW.moves` 에 `cu` 표시로 넣고 엔진은 `ps/registry.ts` 의 `registerCustom*` + `engine.ts` 가 배틀 직전에 도감 캐시를 맞춤. 편집 화면은 `ui/teambuilder.tsx` 의 `CAbilityEditor`·`CMoveEditor`(특성·기술 고르기 맨 위). 조건·효과를 늘릴 때는 표(`EFFECTS`·`MFX`)와 build 함수를 같이 고치고 `test/selfplay.html` 로 원래 특성·기술과 결과를 대조 |
| `src/custom-item.ts` | 커스텀 도구(치트 팀 전용, v2.98.0 부터 정식 — `CITEM_ON`): 기존 도구를 바탕으로 최대 3개까지 합침. 저장 `citems`, `RAW.items` `customitemN`(`cu` 표시, `gens` 는 비움), 엔진은 `ps/registry.ts` `registerCustomItems`(`mergeAbility` 로 이벤트 합침 + `hasItem`·`isGrounded` 를 덧대 바탕 도구도 지닌 것으로 답함) + `engine.ts`. 편집 화면은 `ui/teambuilder.tsx` `CItemEditor`(도구 고르기 맨 위·커스텀 메뉴의 「도구」 탭). 시험은 `test/selfplay.html` 의 `__cit.save` |
| `src/puzzle.tsx` `src/puzzle-data.ts` `src/puzzle-rules.ts` `src/puzzle-sim.ts` `src/puzzle-solve.ts` | **배틀 퍼즐**(아케이드 「특별 모드」, v2.99.0 부터 정식 — `PUZZLE_ON`): 운이 없는 배틀에서 제한 턴 안에 이기는 수 찾기. 규칙은 `puzzle-rules.ts`(난수 고정·늘 명중·상대는 기술 칸 순서대로·시작 체력/상태·제한 턴)를 `SessionConfig.puzzle` 로 엔진에 얹음. 배틀 화면은 `BattleSetup.puzzle`(남은 턴·상대 예고·문제·다시 띠, 예상 데미지는 `puzzle-sim.ts` 가 그 선택으로 이번 턴을 실제로 돌려 본 결과). 분류 없이 난이도 3단계(`lv` 쉬움·보통·어려움, 목록에서 접기)로만 묶고, 쓸 수 있는 기믹은 규칙 id(`t_`·`m_`·`mzdt_`·`_`)로 정해짐. 해결 BP·난이도 보너스(`settle`)·업적(수첩 「퍼즐」)·칭호 2개는 `puzzle.tsx` 에서 등록. 일반 전적·통계에는 안 들어감. 저장 `puzzle`. 문제를 더하거나 규칙을 고치면 `test/selfplay.html` 의 `__pz.solve`(전수 탐색, 앱에는 안 들어감)로 풀이가 있는지·첫 수가 하나인지·센 기술만 누르면 지는지, 난이도(`__pz.need` = 몇 턴 앞까지 봐야 풀리는지, 보통·어려움은 3 이상)를 다시 확인 |
| `src/room-watch.ts` | 온라인 로비의 방 목록을 메뉴에서도 지켜봄(v2.98.0 부터 정식 — `ROOM_WATCH_ON`): 아케이드 메뉴 「온라인 대전」 칸의 「열린 방 N개」, 새 방 알림 띠(설정 `roomNotify`: 위/아래, 온라인 로비 화면에서 고름). 서버의 `/lobby` 웹소켓을 그대로 씀 |
| `src/custom-hub.tsx` `src/custom-mega.ts` | 아케이드 「커스텀」 메뉴(탭: 트레이너·포켓몬·메가진화·특성·기술·그림 — 편집 화면은 원래 것들을 그대로 씀, 치트 팀 편집의 「커스텀」 버튼도 같은 화면) · 커스텀 메가진화(치트 팀 전용, 저장 `cmegas`: 대상·이름·메가스톤 이름·타입·종족값(+100 잠금/풀기, HP 고정)·특성·모습 → `RAW.species` `custommegaN`(`cm` 표시)과 `RAW.items` `customstoneN`, 엔진은 `ps/registry.ts` `registerCustomMegas` + `engine.ts`. 포켓몬마다 2개). 일반 상대가 커스텀 포켓몬(AI용 세트 `sets`, `ai`)·커스텀 메가스톤(`ai`)을 쓰는 것은 `data.ts` 의 `CUSTOM_AI` 가 켜져 있을 때만 — `modes.tsx` `chooseTeam` 이 치트 팀을 고르면 켜고 메뉴(Home)로 돌아오면 끔 |
| `src/custom-trainers.tsx` `src/fakemon.ts` | 커스텀 트레이너(저장 `ctrainers`: 모습·직함·이름·대사·AI·음악 + 팀 id — 아케이드 메뉴와 프리 배틀 `runFree` 의 상대 고르기. 모습은 주인공 모습과 같은 범위(기본·내 그림·교환소 구입)만. `tower` 설정이 있으면 `runTower` 가 `towerCustom` 으로 특별 트레이너로 냄) · 묶음 파일(`trainer-pack.ts`: 이름·대사·설정 + 쓰는 모습 그림 zip 내보내기/불러오기, 팀 제외. 웹의 빌린 그림은 서버 `/trainer-sprite` 경유 — 서버 배포는 `.github/workflows/server-dev.yml` 의 target) · 커스텀 포켓몬(치트 팀 전용, 저장 `fakemon`: `RAW.species` 에 `fk` 표시로 넣고 엔진 도감은 `ps/registry.ts` `registerFakemon` + `engine.ts` 가 배틀 직전에 맞춤. 종 목록을 도는 코드는 `fk` 를 건너뛸 것. 그림은 내 포켓몬 그림 저장소의 키 = 페이크몬 id) |
| `src/ps/champions-md.ts` | 포켓몬 챔피언스 레귤레이션 M-D 조정표(명중률·추가 효과 확률·새로 배우는 기술·특성). 엔진(`ps/registry.ts`: `krchamp` = M-D 포함 최신, `krchampc` = M-C 까지)과 표시(`data.ts` 의 `MD`)가 같이 씀. 쓰는 풀은 `rules.ts` 의 `md: true` (전국도감·무제한·챔피언스 M-D). M-D 의 등장 포켓몬·도구·새 포켓몬의 기술 목록은 업스트림 쇼다운 champions 모드를 옮긴 `data/mods/championsregmd`(등장 표시 `d`, `gen-data.cjs` 의 `AVAIL`) — 레귤레이션이 바뀌면 업스트림 `data/mods/champions/{formats-data,items,learnsets}.ts` 를 새 모드 폴더로 받아 `node build` → `gen-data.cjs` |
| `src/style.css` | 전체 스타일(도트 테두리 변수 포함) |
| `scripts/gen-arenas.py` | 배틀 배경 그림 생성 |
