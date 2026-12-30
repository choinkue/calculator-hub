# CLAUDE.md — calculator-hub

> 4060 눈높이 투자·세금·노후자금 실수령액 계산기 8종을 한곳에 모은 **정적 웹앱**. `node scripts/build.mjs`가 `dist/`를 만들고 GitHub Pages로 배포한다.

## 주요 디렉터리

| 경로 | 내용 |
|---|---|
| `data/calculators.json` | 계산기 8종 **단일 데이터 소스**(요약 · 공식 · FAQ · 위젯 URL · `asOf`) |
| `data/site.json` | 사이트 메타 · 기준일(`asOf`) · 면책 · 채널 링크 · `verification` |
| `data/monetization.json` · `scripts/monetization.mjs` | 광고·제휴 플래그(**기본 꺼짐**) |
| `scripts/build.mjs` | `dist/` 정적 HTML · robots · llms.txt · sitemap · 404 생성 |
| `assets/css/styles.css` · `assets/js/` | 스타일 토큰 · 해시 라우팅(`app.js`) · 보기 모드(`readmode.js`) |
| `assets/tools/lib/*.js` | 계산 로직(브라우저·Node 공용 ES 모듈) |
| `assets/tools/<id>/widget.html` + `ui.js` | 자체 위젯 5종(같은 오리진 iframe) |
| `standalone/` · `kmong/` | 독립 계산기 · 체험판 |
| `tests/` | `static` · `seo` · `monetization` · `analytics` · `e2e`(Playwright) · `live-check` |
| `.github/workflows/pages.yml` | push 시 `npm test` 통과 후 Pages 배포 |
| `.github/pull_request_template.md` | PR 체크리스트 템플릿 |

## 빌드 · 테스트

```bash
npm ci && npx playwright install chromium   # 최초 1회
npm run build        # data/*.json → dist/
npm run serve        # http://127.0.0.1:4173/
npm test             # 광고 끈 build + 정적 + SEO + 광고 플래그 + 분석 + Playwright E2E
# 브라우저 없이 빠른 검증
node scripts/build.mjs --no-monetization --no-analytics && node tests/static.test.mjs \
  && node tests/seo.test.mjs --no-monetization && node tests/monetization.test.mjs && node tests/analytics.test.mjs
```

## 작업 규칙

1. **`main` 직접 push 금지** — 새 브랜치 → **Draft PR**. 머지·배포는 사람이 한다.
2. **개인정보·시크릿 0** — 실명·이메일·전화번호·계정 ID·토큰을 코드·문서·데이터에 넣지 않는다. 이용자 입력은 브라우저 안에서만 처리하고 어디로도 보내지 않는다.
3. **숫자는 한 곳에서** — 요율·한도 변경 시 `assets/tools/lib/*.js` 상수와 `data/calculators.json`의 `asOf` · `formula` · `faq`, `data/site.json`의 `asOf`를 함께 고친다.
4. **외부 CDN·외부 스크립트 0** — 외부 링크는 허용 호스트(외부 위젯 3종 · 유튜브 채널 · 퇴직 시뮬레이터)만. 자체 위젯은 같은 오리진 부모에만 `postMessage`한다.
5. **광고·제휴는 기본 꺼짐** — 켤 때는 `data/monetization.json`만 바꾼다(값이 비면 빌드 실패).
6. **디자인 가드레일** — 모서리 토큰 `--r`(6px) · `--r-l`(8px) 사각 유지, **알약형(`999px` · `50%`) 금지**. 본문 18px, 터치 48·52px 이상, 「기본/크게/고대비」 보기 모드 유지.
7. **실측만 표기** — 세율·기준일은 공식 원문으로 확인한 값만. 확인 전이면 `미확인`으로 남긴다.
8. **검증 통과 후 PR** — `npm test`(또는 위 빠른 검증) 결과를 PR 본문에 적는다.
9. PR 본문은 `.github/pull_request_template.md` 체크리스트를 채운다.

## 커밋 · PR

- 커밋: `feat:` · `fix:` · `docs:` · `chore:` · `data:` 접두사 + 한 줄 요약.
- PR은 **Draft**로 열고, 본문에 실행한 검증 명령과 결과를 붙인다.
- 머지·배포·라이브 확인은 사람이 한다.

## 하지 말 것

- 확인하지 않은 URL · 수치 · 이미지 넣기
- `main` 으로 직접 push · 자동 머지 · 외부 게시 · 결제
- 비밀값 · 개인정보를 코드 · 문서 · 커밋 메시지에 남기기
