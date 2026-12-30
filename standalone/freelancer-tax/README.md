# 1인 사업자·프리랜서·N잡러 세금 계산기 (독립 페이지)

빌드 없이 동작하는 정적 페이지입니다. `index.html` 을 열면 바로 쓸 수 있습니다.

```bash
node standalone/freelancer-tax/verify.mjs
```

## 허브 배포에 포함하기 (수동)

`scripts/build.mjs` 와 공유 데이터는 바꾸지 않았습니다. 따라서 **머지해도 아직 배포되지 않습니다.**
다른 작업이 끝난 뒤 `scripts/build.mjs` 에서 `dist/` 에 파일을 쓰는 부분 뒤에 아래를 추가하세요.
(`cpSync`, `join`, `ROOT`, `DIST` 는 이미 있습니다.) `guide-print.html` 은 판매용이라 일부러 뺐습니다.

```js
for (const f of ['index.html', 'css/style.css', 'js/core.js', 'js/config.js', 'js/app.js']) {
  cpSync(join(ROOT, 'standalone/freelancer-tax', f), join(DIST, 'freelancer-tax', f));
}
```

추가한 뒤 `npm test` 를 실행해 기존 정적·SEO 검사와 충돌이 없는지 확인하고, 사이트맵에 `freelancer-tax/` 를 넣을지 정하세요.

## 수익 슬롯

- 애드센스: `index.html` 의 `ADSENSE` 주석 아래 `div.ad-slot`. 켤 때 CSP 메타를 조정하고 개인정보처리방침을 안내하세요.
- 제휴: `js/config.js` 의 `links`. 비어 있으면 숨겨지고, 고지 문구가 없으면 표시하지 않습니다.

## 판매용 가이드

`guide-print.html` 을 브라우저에서 열고 인쇄 → A4 → PDF 저장. 초안이므로 판매 전에 세무사 검토를 받고 "초안" 표시를 지우세요.
저장소가 공개 상태라면 누구나 이 원고를 읽을 수 있으니, 최종 원고는 저장소 밖에서 관리하는 편이 좋습니다.

## 기준

요율은 `js/core.js` 의 `RATES` 한 곳에 있습니다(확인일 2026-12-30). 건강보험료 하한·상한은 2026년 값이라 2027년 고시 확인이 필요합니다.
