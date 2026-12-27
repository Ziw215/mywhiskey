# 나만의 위스키

마신 위스키를 기록하는 테이스팅 노트. 빌드와 외부 라이브러리가 없는 정적 PWA입니다.
기록은 기기 안(IndexedDB)에만 저장하고 밖으로 보내지 않습니다. 외부 요청은 Google Fonts 글꼴뿐이며, 막히면 기기 글꼴로 보입니다.

## 실행과 테스트

```sh
python3 -m http.server 8000          # http://localhost:8000
python3 tests/test_stage1.py         # Playwright, Pillow 필요. 뒤에 폴더를 적으면 스크린샷 저장
python3 tests/test_stage1_5.py       # 옛 커밋을 꺼내 업그레이드도 확인하므로 git 기록이 필요
python3 tests/test_dict.py           # 사전 (위와 같음)
python3 tests/test_stage2.py         # 태그, 가이드, 백업 (위와 같음)
python3 tests/test_stage3.py         # 사진, 시간, 장소, 새 버전 설치
python3 tests/test_compare.py        # 기록 비교, 위스키끼리 비교
python3 tests/test_taste.py          # 취향 계산, 다음 한 잔, 낱말 표
```

**앱 파일(css, js, icons, bottles, data/*.json, index.html)을 고치면 커밋 전에 꼭 실행하세요.**

```sh
python3 tools/update_sw.py
```

`sw.js`의 버전과 파일 목록이 갱신됩니다. 빠뜨리면 이미 설치한 사람에게 새 버전이 가지 않거나, 파일 해시가 달라 설치가 거절됩니다(테스트가 잡아냄).
개발 중 옛 파일이 보이면 개발자 도구의 Application > Service Workers > Bypass for network를 켜세요.

## 구조

```
index.html            껍데기, 보안 정책(CSP)
sw.js                 오프라인 캐시와 업데이트
css/                  tokens(색·글꼴) → base → components → screens, dict(사전), record(기록 폼, 백업), photo(사진, 시간, 장소), compare(비교), taste(취향)
js/app.js             시작점, 화면 목록, 서비스 워커 등록
js/router.js          해시 라우팅, 뒤로가기
js/db.js              IndexedDB 스키마와 마이그레이션
js/dict.js            사전 읽기, 이름·초성 검색, 같은 위스키 찾기
js/progress.js        사전의 분류, 진행도, 다 모은 기록, 축하할 일 고르기
js/tags.js            기본 태그와 술 색
js/backup.js          백업, 복원, CSV
js/zip.js             압축하지 않는 ZIP 쓰기와 읽기
js/photo.js           사진 줄이기, 촬영 시각 읽기
js/places.js          전에 쓴 장소 추천
js/compare.js         두 기록의 태그 강도 차이, 여러 위스키의 태그 모으기
js/taste.js           취향 계산과 추천
js/flavor-words.js    태그와 사전 설명의 낱말 잇기
js/store.js           데이터 읽기·쓰기 규칙. 화면은 이것만 통해 데이터에 접근
js/format.js          시각, 이름 비교
js/dom.js             h() 요소 만들기, 아이콘
js/components/        화면 조각(병, 태그 고르기, 강도, 가이드 단계, 위스키 이름과 정보 등)
js/screens/           화면별 파일
data/                 사전(whiskies.json), 맛·역사·가격(details.json), 병 이미지 출처(bottle-credits.json), 출처(SOURCES.md)
bottles/              실제 병 이미지와 목록
tools/                update_sw.py, make_icons.py
```

- 화면 함수는 `{ title, nodes }`를 돌려줍니다. 새 화면은 `js/app.js`의 `ROUTES`에 추가합니다.
- 사용자 입력은 `h()`의 자식(텍스트)으로만 넣습니다. `innerHTML`은 쓰지 않습니다.
- 외부 주소에 접속하려면 `index.html`의 CSP를 고쳐야 합니다.

## 데이터 모델 (`whisky-note` DB, v2)

| 스토어 | 내용 |
|---|---|
| whiskies | `id, name, aliases[], type, region, age, abv, source('user'\|'dict'), dictId, createdAt, updatedAt`(2단계 전에 만든 행에는 updatedAt이 없음) |
| tastings | `id, whiskyId, drankAt, place, tags[{tagId,intensity}], preference, oneLiner, review, color, photoIds[], draft, createdAt, updatedAt` |
| tags | 직접 추가한 태그만: `id('tag-…'), name, hidden, createdAt, updatedAt`. 기본 태그는 `js/tags.js` |
| photos | `id('photo-…'), blob(긴 변 1600px JPEG), thumb(320px), width, height, takenAt('YYYY-MM-DDTHH:mm'\|null), createdAt` |
| places | 쓰지 않음. 장소는 기록에서 셉니다 |
| settings | `key, value`. `homeSort`, `guide`(true/false, 정하지 않았으면 없음), `lastBackup`, `lastBackupPhotos`, `beforeRestore`(복원 직전 상태), `orphans`(곧 치울 사진), `hiddenPlaces`(추천에서 숨긴 장소), `wishlist { <사전 id>: 담은 시각 }`, `completed { <분류 key>: { ids, at } }` |

- `drankAt`: `{ at(UTC ISO), offsetMinutes, timeZone }`. 화면에는 마신 곳의 시각을 보여 줍니다.
- `place`: `{ name, lat, lng }` 또는 `null`. 위치는 쓰지 않으므로 `lat`, `lng`는 늘 `null`입니다.
- `photoIds`: 첫 번째가 대표 사진입니다. 6장까지.
- 미입력은 `null`, 빈 배열, 빈 문자열(`oneLiner`, `review`)입니다. 0을 쓰지 않습니다.
- 태그 강도(1~10, 안 고르면 `null`)는 얼마나 강한가, 선호도는 얼마나 좋았나입니다. 완전히 별개이고 서로 계산에 쓰지 않습니다.
- `color`는 `js/tags.js`의 색 id 또는 `null`입니다.
- 위스키 id: 사전 항목은 `glenfiddich-12` 같은 고정 slug, 사용자가 추가한 것은 `user-…`.
- 쓰던 내용은 `draft: true`인 tastings 행이며 `form`에 입력값이 들어 있습니다. 통계나 백업에서는 `draft`를 걸러야 합니다.
- 마지막 기록을 지워도 위스키 행은 남습니다. "마신 위스키"는 기록이 있는 것만 뜻합니다.
- 사진은 기록을 지워도 바로 지우지 않습니다. 기록, 초안, 복원 직전 상태 어디서도 가리키지 않은 지 10분이 지나면 앱을 열 때 치웁니다(`sweepPhotos`).
- 구조 변경은 `js/db.js`의 `MIGRATIONS` 끝에 함수를 추가합니다. 기존 항목은 고치지 않습니다.

## 태그

기본 태그와 색의 id는 기록이 가리키므로 **바꾸거나 지우지 않습니다**. 이름과 예시는 고칠 수 있고, 새 태그는 더할 수 있습니다(`tests/test_stage2.py`의 `FROZEN_TAGS`에도 추가).
이름은 서로 겹치지 않게 하고, 향은 "…향/내", 맛은 "…맛/함", 피니시는 "… 여운"으로 끝냅니다.

## 비교

- `#/compare/<위스키>/<이전 기록>/<이번 기록>`은 한 위스키의 두 기록, `#/versus/<위스키>,<위스키>…`는 서로 다른 위스키 2~4개(각각 최근 기록)입니다.
- 순서는 마신 시각, 같으면 적은 순서입니다. 먼저 마신 쪽이 늘 "이전"입니다.
- 안 고른 태그와 세기를 안 적은 태그는 0으로 계산하지 않고 말로 적습니다. 차이는 양쪽에 숫자가 있을 때만 냅니다.
- 바뀐 까닭(산화, 실력 등)은 화면에서 짐작하지 않습니다.

## 취향

`js/taste.js`가 화면을 열 때마다 새로 계산하고 결과는 저장하지 않습니다. 규칙을 고치면 `js/screens/taste-next.js`의 "어떻게 골랐나요"도 맞춰 고칩니다.

- 세는 단위는 위스키 한 종, 값은 가장 최근에 매긴 선호도 하나입니다. 선호도가 있는 술 5종부터 정리합니다. **태그 강도는 쓰지 않습니다.**
- 태그는 3종 이상에서 느낀 것만 위에서부터 판정합니다: 내 평균보다 0.5 이상 높으면 마음에 듦, 최고와 최저가 3 이상 벌어지면 갈림, 0.5 이상 낮으면 덜 맞음, 나머지는 아직 이른 것.
- 추천 점수는 맛 설명에 나온 마음에 든 태그마다 (태그 평균 - 내 평균), 3종 이상이고 평균이 더 높은 종류의 차이, 덜 맞은 태그의 차이(빼기)를 더한 값입니다. 0보다 커야 하고 같은 종류 2종, 모두 3종까지입니다.
- 마신 술, 맛 설명이 없는 술, 마신 술 중 최고가를 넘는 술(100ml 값), 화끈함이 덜 맞았으면 50도 이상을 뺍니다.
- 기본 태그를 더하거나 사전의 맛 설명을 새로 쓰면 `js/flavor-words.js`의 표를 살펴봅니다. 넓은 말(향신료, 과일, 셰리)은 잇지 않습니다. 직접 추가한 태그는 추천에 쓰지 않습니다.

## 백업 파일

내용은 `{ app: "whisky-note", format: 2, createdAt, data: { whiskies, tastings, tags, places, photos, settings } }` 모양의 JSON입니다. 초안은 넣지 않습니다.

- 글만 백업하면 이 JSON 그대로(`.json`), 사진까지 넣으면 압축하지 않은 ZIP(`.zip`) 안에 `backup.json`, `photos/<id>.jpg`, `photos/<id>-small.jpg`로 담습니다.
- 형식 1(사진이 생기기 전)도 계속 복원됩니다.
- 저장하는 필드를 늘리면 `js/backup.js`의 검사 함수에도 더해야 합니다. 거기에 없는 필드는 복원할 때 버려집니다.
- 옛 앱이 읽을 수 없게 바뀌면 `FORMAT`을 올리고 옛 형식을 읽는 길을 남깁니다.
- 합치기는 같은 id면 `updatedAt`이 최신인 쪽을 남기고, id가 달라도 같은 위스키와 같은 이름의 태그는 하나로 모읍니다.

## 사전

- `data/whiskies.json`의 id는 병 이미지 이름이자 기록이 가리키는 값이라 **바꾸거나 지우지 않습니다**. 항목을 고치면 `version`을 올리고 `SOURCES.md`도 고칩니다.
- 연수가 있는 제품은 별칭에도 연수를 적습니다(`발베니` ✕, `발베니 12년` ○). 연수가 다르면 다른 위스키입니다.
- 목록에서 고르면 `whiskies`에 slug id, `source: 'dict'`로 복사합니다. 복사본의 도수 등은 사용자가 고칠 수 있고 사전 파일이 바뀌어도 그대로입니다.
- 이름이 같은 직접 입력 위스키가 이미 있으면 새로 만들지 않고 그 행의 `dictId`만 채웁니다. id와 시음 기록은 바뀌지 않습니다.
- 이름을 직접 쳐도 사전의 이름·영문·별칭 하나와만 똑같으면 잇습니다. 이미 있던 직접 입력 위스키도 앱을 열 때 같은 규칙으로 잇습니다(`linkWhiskies`, `dictId`만 채움).
- 분류와 개수는 `whiskies.json`의 `type`, `region`, `name`에서 셉니다. `region`은 `나라 하위지역` 형식입니다. 하위 지역이 없으면 스코틀랜드는 "여러 지역 블렌딩", 다른 나라는 "세부 지역 미확인"이 됩니다.
- 마신 종류 = 기록(초안 제외)이 하나라도 있는 서로 다른 사전 항목 수입니다. 다 모은 분류는 `completed`에 남아, 사전이 늘어도 "n종일 때 완성"으로 보입니다.
- 사전 화면에서 구리색은 "마심"만 뜻합니다. 고른 상태에는 `--input` 면과 `--text` 테두리를 씁니다.

`data/details.json`은 `{ "version": 1, "items": { "<사전 id>": {…} } }`이고 항목은 이런 모양입니다. 모르는 값은 `null`로 두며 항목이 없어도 됩니다.

```json
{ "nose": "향", "palate": "맛", "finish": "피니시", "history": "역사",
  "price": { "min": 69000, "max": 69000, "volumeMl": 700, "checkedAt": "2026-11", "basis": "데일리샷 최저가" } }
```

가격은 원 단위입니다. `min`과 `max`가 같으면 "69,000원부터"로 보이고, `basis`(근거)는 없어도 됩니다.

## 병 이미지 넣기

1. 배경을 지운 병을 `bottles/<위스키 id>.webp`로 저장합니다. 예: `bottles/glenfiddich-12.webp`
2. 병 바닥이 이미지 맨 아래에 닿도록 여백을 잘라 냅니다. 높이 750px 정도면 충분합니다.
3. `python3 tools/update_sw.py`를 실행합니다. `bottles/index.json`도 함께 갱신됩니다.

4. `data/bottle-credits.json`에 촬영자, 원본 주소, 라이선스, 고친 점을 적습니다. "더보기 > 이미지 출처"에 그대로 나오고, 빠뜨리면 `tests/test_real_dict.py`가 실패합니다.
5. 쓰지 않기로 한 사진과 까닭은 `bottles/SOURCES.md`에 적습니다.

목록에 없는 병은 기본 그림으로 보입니다.

- 수정과 재배포가 허용된 사진만 씁니다. 파일마다 라이선스 페이지를 직접 확인합니다.
- 제품명과 연수가 사전과 정확히 같아야 합니다. 병이나 라벨을 그려 넣지 않습니다.
- 이전 라벨도 씁니다. 이전 라벨인지는 `bottles/SOURCES.md`에만 적고 앱에는 표시하지 않습니다.
- CC BY-SA 사진을 고친 이미지는 같은 라이선스로 배포됩니다.

## 단계 계획

1. **뼈대, 기록 저장, 마신 위스키**
   - 1.5단계: **사전에서 이름 가져오기**
   - 사전 개편: **분류별 진행도, 위스키 정보, 위시리스트**
2. **태그별 강도, 색, 단계별 가이드, 후기, 백업·복원**
3. **사진, 마신 시간, 전에 쓴 장소 추천, 사진 백업**. 위치 권한과 GPS는 쓰지 않기로 했습니다.
4. 사전 내용 채우기(역사, 맛, 가격대)
5. **지난 기록 비교, 위스키끼리 비교**
6. **취향, 다음 한 잔** (현재)
