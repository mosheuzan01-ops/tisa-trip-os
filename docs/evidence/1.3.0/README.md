# ראיות 1.3.0

- `pass-baseline/`: כרטיס הפלטינה כפי שצולם ב-`199b694` (לפני כל שינוי): 16 מצבים (בהיר/כהה × 390/1440 × חזית/גב), כרטיס במקום וכרטיס לבד עם הצל, `styles.json`, `tokens.json`, `static.json` (כללי ה-CSS של הכרטיס), `meta.json`. נוצר ב-`scripts/qa/pass-baseline-130.cjs`.
- `browser/results-run1..3.json`: ‏`scripts/qa/design-130-browser.cjs`, שלוש ריצות ברצף, 12/12 בכל אחת.
- `shots/`: לפני (199b694, למעלה או משמאל) ואחרי (1.3.0). ‏`compare-light-390.jpg` ו-`compare-dark-390.jpg`: חמשת המסכים. ‏`compare-<מסך>-<ערכה>-1440.jpg`: מחשב. צולם ב-`scripts/qa/shots-120.cjs` עם טיול הדוגמה.
- `npm test`: ‏585/585, שלוש פעמים ברצף.
