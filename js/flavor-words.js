// 태그와 사전 설명(향, 맛, 피니시)의 낱말 잇기. 취향의 "다음 한 잔"에만 쓴다.
//
// 같은 풍미는 향, 맛, 피니시 태그가 한 줄을 함께 쓴다. 한 낱말은 한 태그에만 세므로(matchTags) 겹쳐도 두 번 더하지 않는다.
// "향신료", "과일", "셰리"처럼 넓은 말은 어느 태그인지 알 수 없어 넣지 않았다.
//
// 낱말 적는 법
//   '꿀'            어디에 있어도 센다(꿀맛, 꽃꿀)
//   '꽃 -꽃꿀'      뒤에 적은 말의 일부일 때는 세지 않는다
//   '^나무'         낱말의 첫머리일 때만(소나무 ✕)
//   '=배'           낱말 하나일 때만. 뒤에는 조사만 올 수 있다(담배, 배어 ✕)

// [낱말, 태그 id]
const TABLE = [
  // 과일
  ['사과 -사과꽃', 'nose-apple'],
  ['=배', 'nose-pear'],
  ['레몬, 라임, 오렌지, 귤, 자몽, 시트러스', 'nose-citrus'],
  ['복숭아, 살구', 'nose-peach'],
  ['베리, 딸기, 체리, 블랙커런트, 붉은 과일', 'nose-berry'],
  ['건포도, 말린 과일, 자두, 대추, 무화과', 'nose-raisin palate-dried-fruit finish-dried-fruit'],
  ['바나나, 망고, 파인애플, 열대', 'nose-tropical'],
  ['사과 -사과꽃 -구운 사과 -말린 사과 -사과 사탕 -캐러멜 사과, 레몬 -레몬 사탕, 라임, 오렌지, 귤, 자몽, 시트러스, 상큼, 새콤', 'palate-fresh-fruit finish-fresh-fruit'],
  ['복숭아, 살구, 바나나, 망고, 파인애플, 멜론, 열대, 잘 익은 과일', 'palate-ripe-fruit'],
  // 달콤함
  ['바닐라', 'nose-vanilla'],
  ['꿀 -꿀꺽', 'nose-honey'],
  ['캐러멜, 토피, 버터스카치, 퍼지, 달고나, 흑설탕', 'nose-caramel palate-caramel'],
  ['초콜릿, 코코아, 카카오', 'nose-chocolate palate-chocolate finish-chocolate'],
  ['단맛, 달콤, 시럽', 'palate-sweet finish-sweet'],
  // 나무
  ['^나무, ^참나무, 오크, 백단', 'nose-oak palate-oak finish-oak'],
  ['소나무, 솔향, 솔잎, 송진', 'nose-pine'],
  ['가죽', 'nose-leather'],
  ['떫, 타닌, 탄닌', 'palate-tannic finish-tannic'],
  ['쌉쌀, 쌉싸름, 쓴맛', 'palate-bitter'],
  // 연기
  ['연기, 피트, 훈연, 훈제, 모닥불', 'nose-smoke palate-smoke finish-smoke'],
  ['숯, 탄내, 탄맛, 그을 -그을린 레몬', 'nose-char palate-burnt'],
  ['소독약, 요오드, 반창고', 'nose-medicinal finish-medicinal'],
  ['^흙, 이끼', 'nose-earth'],
  // 꽃과 풀
  ['꽃 -꽃꿀 -불꽃, 장미', 'nose-flower palate-floral finish-floral'],
  ['=풀, 풀밭, 풀잎, 잔디, 건초', 'nose-grass'],
  ['홍차, 녹차, 찻잎', 'nose-tea'],
  ['허브, =풀, 풀잎', 'palate-herbal finish-herbal'],
  // 향신료
  ['계피, 시나몬', 'nose-cinnamon palate-cinnamon'],
  ['후추', 'nose-pepper'],
  ['생강', 'nose-ginger'],
  ['민트, 박하', 'nose-mint'],
  ['매콤, 매운, 후추, 고추', 'palate-spicy finish-spicy'],
  ['화끈, 알코올, 술기운', 'palate-alcohol'],
  ['따뜻, 온기', 'finish-warm'],
  // 곡물
  ['맥아, 보리, 비스킷', 'nose-malt'],
  ['견과, 아몬드, 호두, 헤이즐넛, 땅콩, 마지팬', 'nose-nut palate-nut finish-nut'],
  ['커피, 에스프레소, 원두', 'nose-coffee'],
  ['고소, 누룽지, 토스트', 'palate-toasty finish-toasty'],
  // 바다
  ['바다, 바닷', 'nose-sea'],
  ['해초, 미역, 다시마', 'nose-seaweed'],
  ['짠맛, 짭짤, 소금', 'palate-salty finish-salty'],
  ['감칠맛, 다시마', 'palate-umami finish-umami'],
];

const isHangul = (char) => char !== undefined && /[가-힣]/.test(char);
const PARTICLE = /^(와|과|의|에|가|를|은|는|이|을|도|처럼)?(?![가-힣])/;
// "단맛이 거의 없고", "연기 향은 적은"처럼 없다는 말
const DENIED = /^(\s?(향|맛|느낌|기운))?(이|가|은|는|도)?\s?((거의|전혀|별로)\s)?(없|않|적[고은어])/;

function parse(text) {
  const [first, ...not] = text.split(' -');
  const mark = /^[\^=]/.test(first) ? first[0] : '';
  return { word: first.slice(mark.length), mark, not };
}

const WORDS = new Map(); // 태그 id → [{ word, mark, not }]
for (const [words, ids] of TABLE) for (const id of ids.split(' ')) WORDS.set(id, words.split(', ').map(parse));
export const TAG_IDS = [...WORDS.keys()];

// 이 태그의 낱말이 있는 자리 [시작, 끝]
export function findWords(tagId, text) {
  const spans = [];
  for (const { word, mark, not } of WORDS.get(tagId) ?? []) {
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
      const end = at + word.length;
      const rest = text.slice(end);
      const partOfOther = not.some((other) => {
        const from = at - other.indexOf(word);
        return from >= 0 && text.startsWith(other, from);
      });
      if (partOfOther || (mark && isHangul(text[at - 1])) || (mark === '=' && !PARTICLE.test(rest)) || DENIED.test(rest)) continue;
      spans.push([at, end]);
    }
  }
  return spans;
}

// 설명 글들(texts)에 나온 태그. 앞에 있는 태그부터 낱말을 차지하고, 남은 낱말이 없는 태그는 빠진다.
export function matchTags(tagIds, texts) {
  const taken = texts.map(() => []);
  return tagIds.filter((id) => {
    let hit = false;
    texts.forEach((text, i) => {
      const free = findWords(id, text).filter(([a, b]) => !taken[i].some(([c, d]) => a < d && c < b));
      if (free.length) hit = true;
      taken[i].push(...free);
    });
    return hit;
  });
}
