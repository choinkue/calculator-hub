# 계산기 허브 (calculator-hub)

투자·절세 3종 + 건강·의료비 3종 계산기 + 실생활 도구 4종을 한곳에 모은 **정적 웹앱**입니다. 빌드 도구 없이 Node 스크립트 하나로 `dist/`를 만들고 GitHub Pages로 배포합니다.
제휴·광고 요소는 없고, CTA는 해당 티스토리 블로그(투자탐험가·내과 건강노트)의 관련 글·홈으로 가는 **순수 내부 링크**뿐입니다.

| # | 계산기 | 해시 | 위젯 |
|---|---|---|---|
| 1 | 금현물·금ETF 세후 수익 비교 | `#gold-tax` | gold-tax-widget |
| 2 | 연금저축·ISA 절세 계산기 | `#tax-saver` | tax-saver-widget |
| 3 | 해외주식 양도세·손익통산 | `#us-stock-tax` | us-stock-tax-widget |
| 4 | 건강검진 5대 수치 자가판독기 | `#health-checkup` | health-checkup-widget |
| 5 | 실손보험·의료비 공제 계산기 | `#medical-cost` | medical-cost-widget |
| 6 | 내과 비급여 시세 비교 (준비 중) | `#hira-price` | hira-price-widget |
| 7 | 연봉 실수령액·퇴직금 계산기 | `#salary` | 자체 위젯 `assets/tools/salary/` |
| 8 | 글자수·바이트·원고지 검사기 | `#text-counter` | 자체 위젯 `assets/tools/text-counter/` |
| 9 | 이미지 용량 압축·리사이즈·WebP 변환기 | `#image-tools` | 자체 위젯 `assets/tools/image-tools/` |
| 10 | 대출 이자·월 상환액 계산기 | `#loan` | 자체 위젯 `assets/tools/loan/` |

### 실생활 도구 4종 (자체 완결형)

별도 위젯 저장소 없이 이 저장소의 정적 자산으로 동작합니다(외부 CDN·서버 업로드 없음, 입력은 브라우저 안에서만 처리).

- `assets/tools/lib/*.js` — 계산 로직(브라우저·Node 공용 ES 모듈). 정적 테스트가 이 모듈을 직접 import 해 대표 입력값의 기대값을 검증합니다.
- `assets/tools/<id>/widget.html` + `ui.js` — iframe 으로 허브(`#<id>`)와 독립 페이지(`/<id>/`)에 삽입되는 위젯(`noindex`). 동일 오리진이라 iframe 높이가 자동으로 맞춰집니다.
- `assets/tools/tool.css` — 허브와 같은 디자인 토큰을 쓰는 위젯 공통 스타일(320px~).
- 연봉 계산기의 2026년 요율·한도는 `assets/tools/lib/salary.js` 의 `RATES_2026` 한 곳에만 있습니다. 갱신 시 이 상수와 `data/calculators.json`(`salary`의 `asOf`·`formula`·`faq`)을 함께 고치세요. 국민연금 기준소득월액 상·하한은 매년 7월, 건강보험·장기요양 요율은 매년 1월(고용보험은 시행령 개정 시) 바뀝니다.

## 명령

```bash
npm install                          # 최초 1회
npx playwright install chromium      # 최초 1회 (로컬에 브라우저가 없을 때)
npm run build                        # data/*.json → dist/
npm run serve                        # http://127.0.0.1:4173/
npm test                             # build + 정적 검증 + Playwright E2E
npm run check:live                   # 실제 위젯·블로그 링크 200 확인 (네트워크 필요, 프록시 환경은 NODE_USE_ENV_PROXY=1)
npm run og                           # OG 이미지(assets/og.png) 재생성
```

## 구조

- `data/calculators.json` — 계산기 10종의 **단일 데이터 소스**(요약·공식·질문 예시·FAQ·블로그 CTA·위젯 URL/상태). 사이트·llms.txt·JSON-LD가 전부 여기서 생성됩니다.
- `data/site.json` — 사이트 주소, 블로그, 면책 문구, 기준일.
- `scripts/build.mjs` — 정적 HTML(허브 + 계산기별 독립 페이지), robots.txt, llms.txt, llms-full.txt, sitemap.xml, 404.html 생성.
- `assets/` — CSS, JS(해시 라우팅·탭·iframe 높이 자동 조절·준비중 자동 전환), favicon, OG 이미지.
- `tests/` — `static.test.mjs`(SEO·GEO·링크·정책), `e2e.test.mjs`(Playwright), `live-check.mjs`(수동 라이브 점검).
- `.github/workflows/pages.yml` — push 시 `npm test` 통과 후 Pages 배포.

## 배포 (GitHub Pages)

1. 이 폴더를 GitHub 저장소 `calculator-hub`로 푸시합니다(기본 브랜치 `main`).
2. 저장소 **Settings → Pages → Source: GitHub Actions** 로 설정합니다.
3. 배포 주소는 `https://choinkue.github.io/calculator-hub/` 입니다. 다른 주소(커스텀 도메인 등)면 `data/site.json`의 `siteUrl` 또는 빌드 시 `SITE_URL` 환경변수를 바꾸세요.

허브가 위젯과 같은 `choinkue.github.io` 오리진에서 서비스되므로 iframe 높이가 위젯 내용에 맞춰 자동 조절됩니다(교차 오리진이면 고정 높이 + 내부 스크롤로 폴백).

## 운영 방법

- **내과 비급여 시세 비교 오픈**: 위젯 저장소에서 Pages를 켜면 허브가 `HEAD` 요청으로 감지해 **재배포 없이 자동으로** iframe으로 전환됩니다. sitemap·noindex까지 정리하려면 `data/calculators.json`의 `hira-price.widget.status`를 `"live"`로 바꾸고 재배포하세요(`npm run check:live`가 안내해 줍니다).
- **기준일·세율 갱신**: 위젯 쪽 `config.js`를 바꾼 뒤 `data/calculators.json`의 `asOf`·`formula`·`faq` 숫자와 `data/site.json`의 `asOf`를 같이 갱신하세요(두 곳이 어긋나면 AI 검색에 낡은 숫자가 인용됩니다).
- **블로그 글 링크 교체**: `data/calculators.json`의 `cta.url`, `cta.more`만 바꾸면 됩니다. 정적 테스트가 "투자 계산기는 invest-join, 건강 계산기는 health-liver만" 규칙을 지키는지 검사합니다.

## SEO·GEO 구성 (티스토리 AI 크롤러 차단 우회)

티스토리 robots.txt는 GPTBot·ClaudeBot·PerplexityBot 등을 막고 있어, 블로그 본문은 AI 검색에 잘 인용되지 않습니다. 이 허브는 계산 공식·기준·FAQ·블로그 출처를 **자체 정적 HTML과 llms.txt**로 공개해 AI가 읽을 수 있게 하고, 답변에서 블로그 글로 되돌아가는 링크(출처)를 제공합니다.

- `robots.txt` — 모든 검색·AI 크롤러 허용 + Sitemap 지시자
- `llms.txt` / `llms-full.txt` — 계산기별 요약·URL·공식·질문 예시·블로그 출처 / FAQ 전문
- `sitemap.xml` — 허브 + 공개된 계산기 페이지(준비 중 페이지는 제외, `noindex`)
- JSON-LD — 허브: WebSite·WebApplication·ItemList·FAQPage / 계산기별: WebApplication·FAQPage·BreadcrumbList (FAQPage는 화면에 보이는 FAQ와 1:1 일치)
- 모든 FAQ·공식·CTA는 **JS 없이도 읽히는 정적 HTML**입니다. 해시(`#gold-tax`)는 색인되지 않으므로 계산기별 독립 페이지(`/gold-tax/`)가 검색·AI용 진입점이고, 카드 링크의 `href`도 이 페이지를 가리킵니다(JS가 있으면 해시 라우팅으로 부드럽게 전환).

> **주의 — robots.txt 위치**: 크롤러는 호스트 루트(`https://choinkue.github.io/robots.txt`)의 파일만 읽습니다. 프로젝트 사이트(`/calculator-hub/`)의 robots.txt는 크롤러가 참조하지 않습니다. 루트에 robots.txt가 없으면 "전체 허용"으로 간주되어 결과는 같지만, 명시적으로 허용 선언을 하고 싶다면 `dist/robots.txt` 내용을 `choinkue.github.io` 저장소(사용자 사이트) 루트에 복사하거나 커스텀 도메인을 연결하세요. `llms.txt`는 이 경로 그대로 유효합니다.

## 면책

모든 계산기는 일반 정보 제공용 참고 도구이며 투자·세무·의료·보험 자문이 아닙니다. 투자·세금 계열과 의료·건강 계열에 각각 다른 YMYL 고지가 각 계산기 하단과 푸터에 표시됩니다.
