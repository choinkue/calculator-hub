/* 글자수·바이트·공백·원고지 계산 로직 (브라우저·Node 공용, 의존성 없음)
 * 규칙(화면 FAQ 와 동일):
 *  - 줄바꿈(\r\n, \r)은 \n 하나로 정규화. 옵션 newlineAs2 를 켜면 줄바꿈 1개를 2자(\r\n)로 계산(일부 자소서 사이트 방식).
 *  - 글자수는 유니코드 코드포인트 기준(이모지 1자). 공백 포함 = 공백·탭·줄바꿈 포함 전체, 공백 제외 = 모든 공백류 제외.
 *  - UTF-8 바이트 = TextEncoder 결과, EUC-KR(CP949) 바이트 = ASCII 1바이트, CP949 에 있는 문자 2바이트, 없는 문자('?' 치환) 1바이트.
 *  - 원고지 매수 = ceil(공백 포함 글자수 ÷ 200).
 */
const WS = /\s/u;
let cp949Set = null;

/** 디코더가 알려 주는 2바이트 문자(KS X 1001 한자·기호 등)를 한 번만 수집.
 *  Node(ICU)의 euc-kr 은 KS X 1001 만, 브라우저는 UHC 전체를 디코딩하므로 결과가 환경마다 같도록
 *  CP949 의 한글 완성형 11,172자는 코드 범위(U+AC00–U+D7A3)로 따로 판정한다(isCp949). */
export function cp949Chars() {
  if (cp949Set) return cp949Set;
  cp949Set = new Set();
  if (typeof TextDecoder === 'undefined') return cp949Set;
  let dec;
  try { dec = new TextDecoder('euc-kr'); } catch (e) { return cp949Set; }
  const buf = new Uint8Array(2);
  for (let a = 0x81; a <= 0xfe; a++) {
    buf[0] = a;
    for (let b = 0x41; b <= 0xfe; b++) {
      buf[1] = b;
      const s = dec.decode(buf);
      if (s.length >= 1 && s !== '\ufffd' && !s.includes('\ufffd')) cp949Set.add(s);
    }
  }
  return cp949Set;
}

export function isCp949(c) {
  const cp = c.codePointAt(0);
  return (cp >= 0xac00 && cp <= 0xd7a3) || cp1(c);
}
const cp1 = (c) => cp949Chars().has(c);

export function analyze(text, { newlineAs2 = false } = {}) {
  const norm = String(text).replace(/\r\n?/g, '\n');
  const chars = Array.from(norm);
  const nl = chars.filter((c) => c === '\n').length;
  const withSpaces = chars.length + (newlineAs2 ? nl : 0);
  const noSpaces = chars.filter((c) => !WS.test(c)).length;
  const trimmed = norm.trim();
  const words = trimmed === '' ? 0 : trimmed.split(/\s+/u).length;
  const lines = norm === '' ? 0 : nl + 1;
  const utf8 = new TextEncoder().encode(norm).length + (newlineAs2 ? nl : 0);
  let euckr = 0;
  let unsupported = 0;
  for (const c of chars) {
    const cp = c.codePointAt(0);
    if (cp < 0x80) euckr += 1;
    else if (isCp949(c)) euckr += 2;
    else { euckr += 1; unsupported += 1; }
  }
  euckr += newlineAs2 ? nl : 0;
  return {
    withSpaces,
    noSpaces,
    words,
    lines,
    utf8,
    euckr,
    unsupported,
    manuscript: Math.ceil(withSpaces / 200)
  };
}
