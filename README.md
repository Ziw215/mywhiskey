# 위스키 노트

마신 위스키를 기록하는 테이스팅 노트. 빌드와 외부 라이브러리가 없는 정적 PWA입니다.
기록은 기기 안(IndexedDB)에만 저장하고 밖으로 보내지 않습니다. 외부 요청은 Google Fonts 글꼴뿐이며, 막히면 기기 글꼴로 보입니다.

## 실행과 테스트

```sh
python3 -m http.server 8000          # http://localhost:8000
python3 tests/test_stage1.py         # Playwright, Pillow 필요. 뒤에 폴더를 적으면 스크린샷 저장
python3 tests/test_stage1_5.py       # 1단계 커밋을 꺼내 업그레이드도 확인하므로 git 기록이 필요
```

**앱 파일(css, js, icons, bottles, data/whiskies.json, index.html)을 고치면 커밋 전에 꼭 실행하세요.**

```sh
python3 tools/update_sw.py
```

`sw.js`의 버전과 파일 목록이 갱신됩니다. 빠뜨리면 이미 설치한 사람에게 새 버전이 가지 않습니다(테스트가 잡아냄).
개발 중 옛 파일이 보이면 개발자 도구의 Application > Service Workers > Bypass for network를 켜세요.

## 구조

```
index.html            껍데기, 보안 정책(CSP)
sw.js                 오프라인 캐시와 업데이트
css/                  tokens(색·글꼴) → base → components → screens
js/app.js             시작점, 화면 목록, 서비스 워커 등록
js/router.js          해시 라우팅, 뒤로가기
js/db.js              IndexedDB 스키마와 마이그레이션
js/dict.js            사전 읽기, 이름·초성 검색, 같은 위스키 찾기
js/store.js           데이터 읽기·쓰기 규칙. 화면은 이것만 통해 데이터에 접근
js/format.js          시각, 이름 비교
js/dom.js             h() 요소 만들기, 아이콘
js/components/        병 그림, 선호도, 막대, 이름 자동완성, 사전 목록
js/screens/           화면별 파일
data/                 사전(whiskies.json)과 출처(SOURCES.md)
bottles/              실제 병 이미지와 목록
tools/                update_sw.py, make_icons.py
```

- 화면 함수는 `{ title, nodes }`를 돌려줍니다. 새 화면은 `js/app.js`의 `ROUTES`에 추가합니다.
- 사용자 입력은 `h()`의 자식(텍스트)으로만 넣습니다. `innerHTML`은 쓰지 않습니다.
- 외부 주소에 접속하려면 `index.html`의 CSP를 고쳐야 합니다.

## 데이터 모델 (`whisky-note` DB, v2)

| 스토어 | 내용 |
|---|---|
| whiskies | `id, name, aliases[], type, region, age, abv, source('user'\|'dict'), dictId, createdAt` |
| tastings | `id, whiskyId, drankAt, place, tags[{tagId,intensity}], preference, oneLiner, review, color, photoIds[], draft, createdAt, updatedAt` |
| tags, photos, places | 정의만 있음(2, 3단계) |
| settings | `key, value` |

- `drankAt`: `{ at(UTC ISO), offsetMinutes, timeZone }`. 화면에는 마신 곳의 시각을 보여 줍니다.
- `place`: `{ name, lat, lng }` 또는 `null`.
- 미입력은 `null`, 빈 배열, 빈 문자열(`oneLiner`, `review`)입니다. 0을 쓰지 않습니다.
- 태그 강도와 선호도는 완전히 별개입니다.
- 위스키 id: 사전 항목은 `glenfiddich-12` 같은 고정 slug, 사용자가 추가한 것은 `user-…`.
- 쓰던 내용은 `draft: true`인 tastings 행이며 `form`에 입력값이 들어 있습니다. 통계나 백업에서는 `draft`를 걸러야 합니다.
- 마지막 기록을 지워도 위스키 행은 남습니다. "마신 위스키"는 기록이 있는 것만 뜻합니다.
- 구조 변경은 `js/db.js`의 `MIGRATIONS` 끝에 함수를 추가합니다. 기존 항목은 고치지 않습니다.

## 사전

- `data/whiskies.json`의 id는 병 이미지 이름이자 기록이 가리키는 값이라 **바꾸거나 지우지 않습니다**. 항목을 고치면 `version`을 올리고 `SOURCES.md`도 고칩니다.
- 연수가 있는 제품은 별칭에도 연수를 적습니다(`발베니` ✕, `발베니 12년` ○). 연수가 다르면 다른 위스키입니다.
- 목록에서 고르면 `whiskies`에 slug id, `source: 'dict'`로 복사합니다. 복사본의 도수 등은 사용자가 고칠 수 있고 사전 파일이 바뀌어도 그대로입니다.
- 이름이 같은 직접 입력 위스키가 이미 있으면 새로 만들지 않고 그 행의 `dictId`만 채웁니다. id와 시음 기록은 바뀌지 않습니다.
- 이름을 직접 쳐서 저장하면 사전과 똑같아도 자동으로 잇지 않습니다.

## 병 이미지 넣기

1. 배경을 지운 병을 `bottles/<위스키 id>.webp`로 저장합니다. 예: `bottles/glenfiddich-12.webp`
2. 병 바닥이 이미지 맨 아래에 닿도록 여백을 잘라 냅니다. 높이 750px 정도면 충분합니다.
3. `python3 tools/update_sw.py`를 실행합니다. `bottles/index.json`도 함께 갱신됩니다.

목록에 없는 병은 기본 그림으로 보입니다.

## 단계 계획

1. **뼈대, 기록 저장, 마신 위스키**
   - 1.5단계: **사전에서 이름 가져오기** (현재)
2. 태그별 강도, 색, 단계별 가이드
3. 사진, 시간·위치 추천
4. 사전 상세(역사, 맛, 가격대), 위시리스트
5. 기록 비교, 취향 요약, 백업·복원
