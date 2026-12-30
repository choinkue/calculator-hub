# 계산기 허브 (calculator-hub)

**4060 눈높이 투자·세금·노후자금 실수령액 계산기 13종**을 한곳에 모은 정적 웹앱입니다.
복잡한 세금과 이자를 숫자만 넣으면 바로 계산하고, 회원가입·입력값 저장 없이 무료로 씁니다.
빌드 도구 없이 Node 스크립트 하나로 `dist/`를 만들고 GitHub Pages로 배포합니다.
광고·제휴 슬롯은 **기본으로 꺼져 있어** 화면에 아무것도 나오지 않고([설정 방법](#광고제휴-켜기-기본값-꺼짐)), 현재 CTA는 「행정머니」 티스토리 블로그의 관련 글 링크뿐입니다.

| # | 계산기 | 분류 | 해시 | 위젯 |
|---|---|---|---|---|
| 1 | 연금저축·ISA 절세 계산기 | 세금·절세 | `#tax-saver` | tax-saver-widget (외부) |
| 2 | 해외주식 양도세·손익통산 계산기 | 세금·절세 | `#us-stock-tax` | us-stock-tax-widget (외부) |
| 3 | 금현물·금ETF 세후 수익 비교 계산기 | 세금·절세 | `#gold-tax` | gold-tax-widget (외부) |
| 4 | 2026·2027 가족 간 증여세 간편 계산기 | 세금·절세 | `#gift-tax` | 자체 위젯 `assets/tools/gift-tax/` |
| 5 | 연봉 실수령액·퇴직금 계산기 | 월급·연금·대출 | `#salary` | 자체 위젯 `assets/tools/salary/` |
| 6 | 대출 이자·월 상환액 계산기 | 월급·연금·대출 | `#loan` | 자체 위젯 `assets/tools/loan/` |
| 7 | 기초연금 예상 수령액 간편 확인기 | 월급·연금·대출 | `#basic-pension` | 자체 위젯 `assets/tools/basic-pension/` |
| 8 | 전세대출 보증비율 70% 한도 간편 계산기 | 월급·연금·대출 | `#jeonse-loan` | 자체 위젯 `assets/tools/jeonse-loan/` |
| 9 | 자녀 세액공제 계산기 | 세금·절세 | `#child-tax-credit` | 자체 위젯 `assets/tools/child-tax-credit/` |
| 10 | 주담대 중도상환수수료 계산기 | 월급·연금·대출 | `#prepay-fee` | 자체 위젯 `assets/tools/prepay-fee/` |
| 11 | 국민연금 수령액 비교 계산기 | 월급·연금·대출 | `#pension-compare` | 자체 위젯 `assets/tools/pension-compare/` |
| 12 | 기초연금 탈락선 판정기 | 월급·연금·대출 | `#basic-pension-cut` | 자체 위젯 `assets/tools/basic-pension-cut/` |
| 13 | 전세보증보험 계산기 | 월급·연금·대출 | `#jeonse-guarantee` | 자체 위젯 `assets/tools/jeonse-guarantee/` |

> 2026-12-20 개편: 내과·건강(3종)과 문서·이미지 도구(2종)는 허브에서 완전히 분리했습니다.
> 기존 `/health-checkup/` `/medical-cost/` `/hira-price/` `/text-counter/` `/image-tools/` 경로는 깨지지 않도록
> 안내 페이지만 남기고(noindex, 사이트맵·llms 제외) 홈·내비·메타·GEO 어디에도 노출하지 않습니다.

### 자체 위젯 10종 (자체 완결형)

별도 위젯 저장소 없이 이 저장소의 정적 자산으로 동작합니다(외부 CDN·서버 업로드 없음, 입력은 브라우저 안에서만 처리).

- `assets/tools/lib/*.js` — 계산 로직(브라우저·Node 공용 ES 모듈). 정적 테스트가 이 모듈을 직접 import 해 대표 입력값의 기대값을 검증합니다.
- `assets/tools/<id>/widget.html` + `ui.js` — iframe 으로 허브(`#<id>`)와 독립 페이지(`/<id>/`)에 삽입되는 위젯(`noindex`). 동일 오리진이라 iframe 높이가 자동으로 맞춰집니다.
- `assets/tools/tool.css` — 4060 눈높이 위젯 공통 스타일(본문 18px, 입력·버튼 52px, 결과 34px, 320px~).
- 연봉 계산기의 2027년 요율·한도는 `assets/tools/lib/salary.js` 의 `RATES_2027` 한 곳에만 있습니다. 갱신 시 이 상수와 `data/calculators.json`(`salary`의 `asOf`·`formula`·`faq`)을 함께 고치세요.

- 증여세 계산기의 공제 한도·세율은 `assets/tools/lib/gift-tax.js` 의 `GIFT_TAX` 에 있습니다(2026-12-23 확인). 세대생략 할증과 기납부세액공제는 계산하지 않고 화면에 안내만 합니다.
- 자체 위젯은 `{ type: '<id>-widget:height', height }` 를 같은 오리진 부모에게만 postMessage 로 보냅니다. 블로그 등 다른 오리진에 임베드하면 높이 자동 조정과 완료 알림이 전달되지 않습니다.

### 확정 후 갱신할 값 (2026-12-22 확인)

| 값 | 현재 상태 | 위치 |
|---|---|---|
| 기초연금 38만원 차등·부부감액 10% | 복지위 통과, 본회의 전 | `lib/basic-pension.js` |
| 2027년 선정기준액 | 고시 전(2026년 값 사용) | `lib/basic-pension.js` |
| 고용보험 근로자 1.0% | 시행령 입법예고(현행 0.9% 적용) | `lib/salary.js` |
| 건강보험료 2027년 상한 | 미확인(2026년 값 사용) | `lib/salary.js` |
| 국민연금 상·하한 | 2027-07에 변경 | `lib/salary.js` |

### 2026년 기준 5종 — 갱신할 값 (2026-12-30 확인)

| 값 | 현재 상태 | 위치 |
|---|---|---|
| 기초연금 선정기준액 | 2026년 값. 2027년 고시 후 갱신 | `lib/basic-pension-cut.js` |
| 국민연금 A값·상하한 | A값은 매년, 상·하한은 2027-07 변경 | `lib/pension-compare.js` |
| 자녀 세액공제 대상 연령 | 2026년 9세(2017년생 제외), 2027년 10세 | `lib/child-tax-credit.js` |
| HUG 보증료율 | 구간표 대신 공시 범위(0.097~0.211%) 사용 | `lib/jeonse-guarantee.js` |
| SGI 요율·가입 비율 | 공식 안내 팝업 기준(게시일 없음) | `lib/jeonse-guarantee.js` |

`square: true` 인 계산기는 직각 모서리(border-radius 0)로 표시합니다. OG 이미지(`assets/og.png`)의 ‘8종’ 문구는 아직 바꾸지 않았습니다.

## 디자인 기준 (2026-12-22 리뉴얼)

- 미색 배경 `#f4f1e8` → 흰 지면 → 딥 네이비 `#0f2942` 강조면, 포인트는 주홍 1색. 모서리는 4~8px 사각(알약형 금지), 아이콘은 계산기별 인라인 SVG.
- **보기 모드** `기본 / 크게 보기 / 아주 크게·고대비` — `assets/js/readmode.js` 가 `<html data-read>` 를 바꾸고 `localStorage`(`calc-hub:v1:read-mode`)에 기억합니다. 외부 위젯 3종(교차 출처)은 안쪽 스타일을 바꿀 수 없어 iframe 을 확대만 합니다.
- **자체 위젯 결과(기존 5종)**: 히어로 결과 카드 → 이전 계산값과 비교(`calc-hub:v1:last:<id>`) → 핵심 숫자 타일 → 비교·구성 막대 → 단계별 요약.
- **허브**: 빠른 시작, 최근 계산(`calc-hub:v1:recent`), 분류 필터, 카드의 결과 미리보기(자체 10종은 빌드 때 계산, 외부 3종은 FAQ 에 적힌 기준을 `scripts/build.mjs` 의 `PREVIEWS` 에 옮겨 적음 — 세율이 바뀌면 함께 고치세요).

## 대표 계산기 3종 (허브 최상단)

`data/site.json` 의 `featured` 순서대로 퇴직 후 건보료·국민연금(외부, `partner.url`, 새 창) · 가족 간 증여세 · 기초연금을 큰 카드로 보여 줍니다. 나머지 11종은 아래 ‘그 밖의 계산기’ 그리드에 있습니다. 화면 확인용 스크린샷은 `docs/brand-featured/` 에 있습니다.

## 4060 눈높이 UX 기준

- 본문 18px, 카드 제목 22px 안팎, 버튼·스위처·FAQ 요약 48px 이상, 위젯 입력창·버튼 52px 이상.
- 흐린 회색 최소화. 고대비 모드는 검정 글자·검정 테두리.
- 어려운 금융 약어 옆에 쉬운 말 보조 설명(`KRX 금현물(한국거래소 금 계좌)`, `IRP(개인형 퇴직연금)`, `ISA(개인종합자산관리계좌)` 등)과 카드마다 **"이런 분께 추천해요"** 1줄.
- 첫 화면에서 **① 계산기 고르기 → ② 숫자 입력 → ③ 결과 바로 확인** 흐름이 바로 보이게 구성.

## 명령

```bash
npm install                          # 최초 1회
npx playwright install chromium      # 최초 1회 (로컬에 브라우저가 없을 때)
npm run build                        # data/*.json → dist/
npm run serve                        # http://127.0.0.1:4173/
npm test                             # 광고 끈 build + 정적 검증 + SEO·링크 + 광고 플래그 + Playwright E2E
npm run check:release                # 배포용 build(설정 반영) + SEO·sitemap·깨진 링크 점검
npm run check:live                   # 실제 위젯·블로그 링크 200 확인 (네트워크 필요)
npm run og                           # OG 이미지(assets/og.png) 재생성
```

> 샌드박스·사내망처럼 Chromium 실행 파일이 다른 위치에 있으면 `CHROMIUM_PATH`(+ 필요 시 `LD_LIBRARY_PATH`)를 지정하세요.

## 구조

- `data/calculators.json` — 계산기 13종의 **단일 데이터 소스**(요약·추천 대상·쉬운 설명·공식·질문 예시·FAQ·블로그 CTA·위젯 URL/상태). 사이트·llms.txt·JSON-LD가 전부 여기서 생성됩니다.
- `data/site.json` — 사이트 주소, 정체성 문구(제목·부제·3단계·신뢰 배지), 법령 기준일, 금융 면책.
- `scripts/build.mjs` — 정적 HTML(허브 + 계산기별 독립 페이지 + 내려간 경로 안내 + 404), robots.txt, llms.txt, llms-full.txt, sitemap.xml 생성.
- `data/monetization.json`, `scripts/monetization.mjs` — 광고·제휴 플래그와 슬롯 컴포넌트.
- `assets/` — CSS, JS(해시 라우팅·iframe 높이 자동 조절), favicon, OG 이미지.
- `tests/` — `static.test.mjs`(SEO·GEO·링크·정책·4060 CSS), `e2e.test.mjs`(Playwright 390/1440), `seo.test.mjs`(배포 산출물 SEO·sitemap·깨진 링크), `monetization.test.mjs`(광고 플래그), `live-check.mjs`(수동 라이브 점검).
- `.github/workflows/pages.yml` — push 시 `npm test` 통과 후 Pages 배포.

## 배포 (GitHub Pages)

1. 이 폴더를 GitHub 저장소 `calculator-hub`로 푸시합니다(기본 브랜치 `main`).
2. 저장소 **Settings → Pages → Source: GitHub Actions** 로 설정합니다.
3. 배포 주소는 `https://choinkue.github.io/calculator-hub/` 입니다. 다른 주소면 `data/site.json`의 `siteUrl` 또는 빌드 시 `SITE_URL` 환경변수를 바꾸세요.

허브가 자체 위젯과 같은 `choinkue.github.io` 오리진에서 서비스되므로 iframe 높이가 자동 조절됩니다. 외부 위젯 3종(교차 오리진)은 고정 높이 + 내부 스크롤로 폴백합니다.

## 운영 방법

- **기준일·세율 갱신**: 위젯 쪽 설정을 바꾼 뒤 `data/calculators.json`의 `asOf`·`formula`·`faq` 숫자와 `data/site.json`의 `asOf`·`asOfLabel`을 같이 갱신하세요(두 곳이 어긋나면 AI 검색에 낡은 숫자가 인용됩니다).
- **블로그 글 링크 교체**: `data/calculators.json`의 `cta.url`, `cta.more`만 바꾸면 됩니다. 정적 테스트가 모든 CTA가 `invest-join.tistory.com`(행정머니)인지 검사합니다.
- **검색 제목·설명**: 계산기별 `seoTitle`(45자 이하)·`seoDescription`(110자 이하), 허브는 `data/site.json`의 같은 이름 필드입니다. 페이지끼리 겹치면 테스트가 실패합니다.
- **함께 쓰면 좋은 계산기**: 각 계산기의 `related`에 id 4개를 적습니다(편집 기준 추천이며 이용 통계 기반이 아닙니다).
- **가족·지인에게 보내기(공유)**: 허브 홈과 모든 계산기 패널의 `.share-box` 버튼이 `navigator.share`(Web Share API)로 제목·핵심 설명·현재 주소를 공유하고, 지원하지 않는 브라우저(PC 등)에서는 클립보드로 복사한 뒤 "복사했습니다" 피드백을 보여 줍니다(`assets/js/app.js`). 카카오 SDK·외부 스크립트·앱 키는 쓰지 않습니다.
- **상호 이동 카드**: 푸터의 `.foot-cross-card`가 `data/site.json`의 `partner`(2027 퇴직 후 건강보험·국민연금 통합 계산기, `https://choinkue.github.io/retire-sim-2027/`)로 새 탭 이동합니다(`target="_blank" rel="noopener noreferrer"`).
- **검색 콘솔 소유확인**: Google Search Console·네이버 서치어드바이저가 주는 메타 태그의 `content` 값을 `data/site.json`의 `verification.google`·`verification.naver`에 넣습니다. 비어 있으면 태그가 출력되지 않습니다.
- **계산기 추가**: `data/calculators.json`에 항목을 추가하고 `data/site.json`의 `categories` 중 하나(`tax`·`money`)에 맞추면 홈·스위처·sitemap·llms·JSON-LD가 자동으로 따라옵니다.

## 광고·제휴 켜기 (기본값: 꺼짐)

설정은 `data/monetization.json` 한 곳입니다. 꺼져 있으면 빈 박스·광고 스크립트·`ads.txt`가 전혀 만들어지지 않습니다. 켰는데 값이 비었거나 형식이 틀리면 **빌드가 실패**합니다.

### 애드센스

```json
"adsense": {
  "enabled": true,
  "publisherId": "ca-pub-(본인 숫자 16자리)",
  "slots": { "middle": "(광고 단위 ID 10자리)", "bottom": "" },
  "privacyPolicyUrl": "https://(개인정보처리방침 글 주소)"
}
```

| 위치 | 표시되는 곳 |
|---|---|
| `middle` | 계산기 페이지의 FAQ 아래, 계산 방식 위 |
| `bottom` | 계산기 페이지 맨 아래(면책 고지 아래) |

- ID를 비운 위치는 출력되지 않습니다. 광고는 계산기 독립 페이지(`/<id>/`)에만 넣고, 허브의 해시 화면·위젯 iframe·안내·404 페이지에는 넣지 않습니다. 허브에는 사이트 확인용 로더 스크립트만 들어갑니다(애드센스에서 **자동 광고를 켜면** 허브에도 광고가 나올 수 있습니다).
- 채워지지 않은 광고(`data-ad-status="unfilled"`)는 영역을 숨깁니다. 켜면 푸터에 쿠키 안내 문구가 자동으로 붙습니다.
- `ads.txt`는 `dist/ads.txt`로 생성되지만 **호스트 루트**(`https://choinkue.github.io/ads.txt`)에 있어야 합니다. `choinkue.github.io` 저장소에 같은 파일을 복사하거나 커스텀 도메인을 연결하세요.

### 제휴 링크

```json
"affiliate": {
  "enabled": true,
  "disclosure": "(대가성 고지 문구 — 제휴사 약관과 표시광고법 기준에 맞게)",
  "links": [
    { "label": "상품 이름", "url": "https://(제휴 링크)", "desc": "한 줄 설명(선택)", "calculators": ["loan", "jeonse-loan"] }
  ]
}
```

`calculators`를 생략하면 모든 계산기 페이지에 나옵니다. 링크에는 `rel="sponsored nofollow noopener"`가 붙고 고지 문구가 링크 위에 표시됩니다.

### 적용 순서

1. 값을 넣고 `npm test && npm run check:release` 확인 (`npm test`는 설정과 무관하게 광고를 끈 빌드를 검증합니다).
2. PR → `main` 머지. 배포 워크플로가 설정을 반영해 다시 빌드한 뒤 SEO·링크를 점검하고 배포합니다.
3. 끄려면 `enabled`를 `false`로 되돌립니다.

## 분석 켜기 (기본값: 꺼짐)

기본 빌드는 분석 저장 0건·외부 전송 0건입니다. 측정 ID·토큰 발급은 운영자가 직접 합니다.

- **GA4**: [analytics.google.com](https://analytics.google.com) → 관리 → 데이터 스트림 → 웹 → 측정 ID(`G-…`)
- **Cloudflare Web Analytics**: Cloudflare 대시보드 → Web Analytics → 사이트 추가 → 토큰(32자리). 방문 수만 집계하고 아래 커스텀 이벤트는 받지 않습니다.

```bash
node scripts/enable-analytics.mjs ga4 G-XXXXXXXXXX      # 또는: cloudflare <32자리 토큰>
node scripts/enable-analytics.mjs off                   # 끄기
```

`data/analytics.json`만 바뀝니다. PR로 `main`에 머지하면 배포 빌드가 해당 서비스의 도메인만 CSP에 추가하고, 푸터에 방문 통계 안내를 붙입니다. `npm test`는 설정과 무관하게 분석을 끈 빌드를 검증합니다. `enabled: true`만 켜면 외부 전송 없이 이 기기에 유입 경로·방문 횟수만 기록합니다.

| 이벤트 | 시점 | 값 |
|---|---|---|
| `calculator_complete` | 자체 위젯에서 입력을 바꿔 결과가 갱신됨 | `calculator` |
| `calculator_view` | 외부 위젯 3종을 염(안쪽 계산은 알 수 없음) | `calculator` |
| `share` | 공유·복사 성공(취소 제외) | `calculator`(홈은 없음), `method` |
| `example_chip_click` | 첫 화면 생활 예시 | `calculator` |
| `recent_open` | 최근 사용 목록에서 열기 | `calculator` |
| `partner_click` | 푸터 상호 이동 카드 | — |

GA4에는 유입 귀속(`first_*`·`last_*`·`visit_count`)이 함께 갑니다. 입력 숫자·결과 금액·생년월일·검색어는 싣지 않습니다. 유입 링크 예: `…/calculator-hub/?utm_source=youtube&utm_medium=shorts&utm_campaign=short_40`

- 광고(애드센스)를 켠 빌드에는 CSP를 넣지 않습니다(애드센스는 도메인 허용 목록 방식 CSP를 지원하지 않음).
- **다음 계산·많이 찾는 순서**: `data/calculators.json`의 `next`(2개), `data/site.json`의 `popular`. 둘 다 편집 기준이며 이용 통계가 아닙니다.

## SEO·GEO 구성 (티스토리 AI 크롤러 차단 우회)

티스토리 robots.txt는 GPTBot·ClaudeBot·PerplexityBot 등을 막고 있어, 블로그 본문은 AI 검색에 잘 인용되지 않습니다. 이 허브는 계산 공식·기준·FAQ·블로그 출처를 **자체 정적 HTML과 llms.txt**로 공개해 AI가 읽을 수 있게 하고, 답변에서 블로그 글로 되돌아가는 링크(출처)를 제공합니다.

- `robots.txt` — 모든 검색·AI 크롤러 허용 + Sitemap 지시자
- `llms.txt` / `llms-full.txt` — 계산기별 요약·추천 대상·URL·공식·질문 예시·블로그 출처 / FAQ 전문
- `sitemap.xml` — 허브 + 계산기 13종 페이지(내려간 경로·noindex 페이지는 제외)
- JSON-LD — 허브: WebSite·WebApplication·ItemList·FAQPage(4문항) / 계산기별: WebApplication·FAQPage·BreadcrumbList (FAQPage는 화면에 보이는 FAQ와 1:1 일치)
- 모든 FAQ·공식·CTA는 **JS 없이도 읽히는 정적 HTML**입니다. 해시(`#gold-tax`)는 색인되지 않으므로 계산기별 독립 페이지(`/gold-tax/`)가 검색·AI용 진입점이고, 카드 링크의 `href`도 이 페이지를 가리킵니다(JS가 있으면 해시 라우팅으로 부드럽게 전환).

> **주의 — robots.txt 위치**: 크롤러는 호스트 루트(`https://choinkue.github.io/robots.txt`)의 파일만 읽습니다. 프로젝트 사이트(`/calculator-hub/`)의 robots.txt는 크롤러가 참조하지 않습니다. `dist/robots.txt` 내용을 사용자 사이트 루트에 복사하거나 커스텀 도메인을 연결하면 명시적으로 허용 선언을 할 수 있습니다. `llms.txt`는 이 경로 그대로 유효합니다.

## 면책

모든 계산기는 일반 정보 제공용 참고 도구이며 투자·세무 자문이 아닙니다. 세율·공제 한도·수수료는 2026년 12월 확인 기준 가정값이며 법령 개정과 개인 상황에 따라 달라질 수 있습니다.

## 📌 행정머니 실측 DB·해설

- [업비트 입출금 중단 162건 — 재개까지 중앙값 22시간이었습니다](https://invest-join.tistory.com/entry/upbit-deposit-halt-162-cases-12hour-block)
- [코인 유의종목 30일 버티기, 지금은 통하지 않습니다](https://invest-join.tistory.com/entry/delisting-review-window-by-exchange)
- [코인 거래 세금 2029년 — 2027년, 2029년, 2030년에 각각 벌어지는 일](https://invest-join.tistory.com/entry/coin-tax-2029-2027-reporting-timeline)
- [연금저축 900만원, 148만원 되는 배분](https://invest-join.tistory.com/entry/pension-savings-irp-900-dec31)
- [KRX 금현물 계좌, 부가세 0원 조건](https://invest-join.tistory.com/entry/krx-gold-spot-1g-account)
