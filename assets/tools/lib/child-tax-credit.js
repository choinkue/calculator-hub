/* 자녀 세액공제 (브라우저·Node 공용) — 2026년 기준(현행), 2026년 귀속 연말정산
 *  - 소득세법 제59조의2 + 부칙(법률 제21548호): 2026년은 9세 이상(2017년생 제외), 기본공제 대상 자녀·손자녀.
 *  - 1명 25만원, 2명 55만원, 3명 이상 55만원 + 2명 초과 1명당 40만원.
 *  - 출산·입양: 첫째 30만원, 둘째 50만원, 셋째 이상 70만원.
 */
export const CHILD_2026 = { one: 250000, two: 550000, extra: 400000, birth: { first: 300000, second: 500000, third: 700000 } };

export function validateChild({ count, first, second, third }) {
  const int = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  if (!int(count, 20)) return '자녀 수는 0~20 사이의 정수로 입력하세요.';
  if (!int(first, 1) || !int(second, 1)) return '첫째·둘째는 각각 0명 또는 1명이에요.';
  if (!int(third, 10)) return '셋째 이상 인원은 0~10 사이의 정수로 입력하세요.';
  return '';
}

export function childCredit(p) {
  const err = validateChild(p);
  if (err) throw new Error(err);
  const n = p.count;
  const base = n === 0 ? 0 : n === 1 ? CHILD_2026.one : CHILD_2026.two + CHILD_2026.extra * (n - 2);
  const birth = p.first * CHILD_2026.birth.first + p.second * CHILD_2026.birth.second + p.third * CHILD_2026.birth.third;
  return { base, birth, total: base + birth };
}
