# CREDITS — נכסים חיצוניים ורישיונות

כל נכס שלא נוצר בפרויקט הזה מופיע כאן עם מקורו ורישיונו. אין נכסים בתשלום ואין טעינה מרשת: הכול מקומי.

| נכס | קובץ בפרויקט | מקור | רישיון | קובץ הרישיון |
|------|---------------|-------|---------|----------------|
| Heebo (גופן משתנה, 100–900) | `assets/fonts/Heebo-VF.woff2` (מ-1.3.5; המקור `docs/brand-source/fonts/Heebo-VF.ttf`) | github.com/google/fonts, תיקייה `ofl/heebo` (הפרויקט: github.com/OdedEzer/heebo) | SIL Open Font License 1.1 | `assets/fonts/OFL-Heebo.txt` |
| IBM Plex Mono Medium | `assets/fonts/IBMPlexMono-Medium.woff2` (מ-1.3.5; המקור `docs/brand-source/fonts/IBMPlexMono-Medium.ttf`) | github.com/google/fonts, תיקייה `ofl/ibmplexmono` | SIL Open Font License 1.1 | `assets/fonts/OFL-IBMPlexMono.txt` |
| FreeSerif Bold (GNU FreeFont, 1.1.5) | `docs/brand-source/fonts/FreeSerifBold.ttf` (המקור; עד 1.3.0 ב-`assets/fonts/`) | חבילת דביאן `fonts-freefont-ttf` 20211204+svn4273-2, הקובץ כמו שהוא, בלי שינוי (המקור: savannah.gnu.org/projects/freefont). SHA-256 ברישיון | GPL-3+ עם חריגת הגופן (font exception): הטמעה במסמך או באתר לא הופכת אותם ל-GPL | `assets/fonts/LICENSE-FreeFont.txt` |
| FreeSerif Bold, תת-קבוצה (1.3.1) | `assets/fonts/FreeSerifBold-subset.woff2` | נגזר מ-`FreeSerifBold.ttf` עם fontTools ‏(pyftsubset): לטינית, עברית, ספרות וסימני מטבע. 55KB במקום 2MB. הפקודה וה-SHA-256 ברישיון. האפליקציה טוענת רק אותו, וה-TTF נשאר במאגר כמקור ב-`docs/brand-source/fonts/` | GPL-3+ עם חריגת הגופן | `assets/fonts/LICENSE-FreeFont.txt` |

**1.3.5:** ‏Heebo ו-Plex Mono נדחסו ל-WOFF2 עם fontTools (`TTFont.flavor = 'woff2'`), בלי תת-קבוצה: כל האותיות, הקווים והרוחבים זהים למקור (נבדק אות אחר אות, `docs/evidence/1.3.5/woff2-identity.txt`). WOFF2 משמיט רק את טבלת החתימה DSIG של Plex Mono, שהדפדפן לא משתמש בה. 258KB ירדו ל-104KB.

רישיון OFL מתיר שימוש, הטמעה והפצה חינם, גם במוצר מסחרי, כל עוד קובץ הרישיון נשאר מצורף ולא מוכרים את הגופן עצמו בנפרד.

## ספריית Supabase (שלב 14, צעד 1, 2026-11-23)
| נכס | קובץ בפרויקט | מקור | רישיון | קובץ הרישיון |
|------|---------------|-------|---------|----------------|
| `@supabase/supabase-js@2.119.2` (קובץ UMD אחד) | `vendor/supabase/supabase-js-2.119.2.umd.js` | רישום npm (`registry.npmjs.org`), מתוך ה-tarball: `package/dist/umd/supabase.js`. מאגר המקור: github.com/supabase/supabase-js | MIT | `vendor/supabase/LICENSE` |
| קוד צד שלישי שארוז בתוך הקובץ: `@supabase/phoenix` 0.4.5, ‏`iceberg-js` 0.8.1, ‏`tslib` 2.8.1 | בתוך הקובץ שלמעלה | רישום npm | MIT, ‏MIT, ‏0BSD | `vendor/supabase/THIRD_PARTY_LICENSES.txt` |

- **SHA-256 של הקובץ:** `8816af04d9915dbba1882d6f84f0b402dc40268063a63d9c66d24f52f371c263` (221,417 בתים).
- **נעילה:** `tests/stage14-vendor.test.js` נכשלת אם הקובץ משתנה, אפילו בבייט אחד.
- **אין CDN ואין `npm install`:** אין `node_modules`, ואין תלות ב-`package.json`.
- **רישיון:** MIT מתיר שימוש והפצה חינם, כל עוד קובצי הרישיון נשארים מצורפים.
- **מקומי לגמרי:** הקובץ נטען מהאתר עצמו. בזמן ריצה הוא פונה רק לכתובת הפרויקט שתוגדר בשלב הבא.
- **בצעד 1 האפליקציה עוד לא טוענת אותו.**
- **רישום האימות:** `docs/evidence/stage14/step1-vendor/`. נבדקו:
  - התאמה ל-`dist.integrity` ול-`dist.shasum` של הרישום.
  - חתימת npm.
  - provenance מסוג SLSA v1 מ-GitHub Actions.
  - הרישיון.
  - סריקה של הקובץ.
  - הרצה בדפדפן כשכל הרשת חסומה.

## רקעים (1.3.0, 2026-11-28)
ארבע תמונות רקע שבעל המוצר יצר בעצמו ב-Meta AI ושלח לשימוש באפליקציה. שלוש תמונות נוספות ששלח (מוקאפים) הן להשראה בלבד: לא נכללות באפליקציה, ולא נלקחו מהן טקסט או תוכן.

| נכס | קובץ בפרויקט | מקור | SHA-256 |
|------|---------------|-------|---------|
| ערפל פלטינה (בית, בהיר) | `assets/bg/home-light-mist.webp` | נוצר על ידי בעל המוצר ב-Meta AI | `83c89dce11dd7ac806bf8097c761e0c4810b6aaa2f569bdad90531bc350bcbbc` |
| מרקם זהב (בית, כהה) | `assets/bg/home-dark-gold.webp` | נוצר על ידי בעל המוצר ב-Meta AI | `5af42e84f31d52d53b662f31bbef00a3202cb54d1ccad25add0ad9012d061d72` |
| ים בלילה, סרטון (דף הנחיתה, כהה) | `assets/landing/bg-dark.mp4` | סרטון שבעל המוצר סיפק | `fb90f30451281237d89e1003b649bb4d680add6c0a84fcf883b9ef93bb4555d8` |
| עננים, סרטון (דף הנחיתה, בהיר) | `assets/landing/bg-light.mp4` | סרטון שבעל המוצר סיפק | `ee15f8ac9ad024820e3af29b6910792576da821a12b7cc4bc9020e46c6f281ff` |
| ים בלילה, תמונה (דף הנחיתה, כהה) | `assets/landing/bg-dark.webp` | הפריים הראשון של bg-dark.mp4 | `d546c2d285a4b8bc8d91011fa1860b70984de35b0010247b8eb6b5ff1623359e` |
| עננים, תמונה (דף הנחיתה, בהיר) | `assets/landing/bg-light.webp` | הפריים הראשון של bg-light.mp4 | `59b9bf67d106e8e605671b7025db78be09899a5d7bd2202526aa606c6f4f4c57` |
| חוף וים (מסלול, בהיר) | `assets/bg/route-light-sea.webp` | נוצר על ידי בעל המוצר ב-Meta AI | `0349b8c88c5111d675a59fca3730532475c1aaeae36416e3b4fe59a3e87109f2` |
| שקיעה וסערה (מסלול, כהה) | `assets/bg/route-dark-storm.webp` | נוצר על ידי בעל המוצר ב-Meta AI | `1c28757153bfddde610cfe38ac97d3df1d79d99ed0598f150ef1275ff27d82a4` |
| חוף בערפל (בית, בהיר, מ-1.3.2) | `assets/bg/home-light-beach.webp` | נוצר על ידי בעל המוצר ב-Meta AI | `d0b0fc1cc72919632004d35534d943249d5d695a7cce75a7d68b4594c0aa7603` |
| ים, סלעים ושקיעה (בית, כהה, מ-1.3.3) | `assets/bg/home-dark-sunset.webp` | נוצר על ידי בעל המוצר ב-Meta AI. נדחס מחדש (WebP איכות 88, ה-XMP נשמר) כי המקור 764KB, מעל תקרת 450KB. המקור בייט לבייט: `docs/brand-source/bg/home-dark-sunset.original.webp` (`04c3615a2d5345cc26874061309911c4938aa46824208dd44e2ce1fef2dfe27b`) | `0b449c4c40fd9d572c8c23a039e7d50872b46bcd30d770e3bd76ce54fe4dec50` |
| לגונה בלילה (כלים, כהה, מ-1.3.3) | `assets/bg/tools-dark-lagoon.webp` | נוצר על ידי בעל המוצר ב-Meta AI. נדחס מחדש (WebP איכות 88, ה-XMP נשמר) כי המקור 473KB, מעל תקרת 450KB. המקור בייט לבייט: `docs/brand-source/bg/tools-dark-lagoon.original.webp` (`c1038208f3bca3657b1d6d16b286de00b0619cac04968727cf64e3f5824dd0a8`) | `131eeed158f91320a743e8e35987ea34ffda5b0e652edd27e0847da5f2619311` |

- **הקבצים כמו שהתקבלו:** בלי דחיסה מחדש ובלי עריכה, כדי לשמור את המטא-דאטה (IPTC/XMP מסמן `trainedAlgorithmicMedia`, כלומר נוצר בבינה מלאכותית). `tests/design-130.test.js` (D13-6) נכשלת אם בייט אחד משתנה.
- **מקומי:** נטענים מהאתר עצמו ונשמרים במטמון האופליין (`sw.js`). אין טעינה מרשת חיצונית.
- **תנאי השימוש של Meta AI לא נבדקו בסשן הזה:** לא הצלחתי להוריד את נוסח התנאים. לפני פרסום ציבורי או חנות אפליקציות, צריך לבדוק שהם מתירים שימוש כזה.

## רקעים חדשים (1.4.7, 2026-12-08, סבב העיצוב השלישי)
| נכס | קובץ בפרויקט | מקור | SHA-256 |
|------|---------------|-------|---------|
| שמי לילה (תקציב, כהה) | `assets/bg/budget-dark-night.webp` | התמונה שבעל המוצר יצר ב-Meta AI ושלח ב-2026-12-08. הגיעה בלי ה-XMP. עובדה בפרויקט: טשטוש 0.9, הגדלה פי 2 (Lanczos), חידוד ומעט גרעין. המקור בייט לבייט: `docs/brand-source/bg/budget-dark-night.original.webp` (`38b672f386634743f3792dcdeebcb09b0a13898e59b24ab03d8685a3d12b30ca`) | `7ec1717910242a7c2c7713226391be0b32971e65cdd7b71fe6185bce48db0304` |
| ערפל לילה (תקציב, כהה) | `assets/bg/budget-dark-mist.webp` | נוצר בפרויקט בקוד, בלי AI: `docs/brand-source/bg/generators/mist.py` | `06ea6d7cf5e47c759a3cfe42c9cbc8ec542b8c6878129ec126ddbd331788d349` |
| קווי גובה (הגדרות ו-Travel Talk, בהיר) | `assets/bg/settings-light-contour.svg` | צויר בפרויקט בקוד, בלי AI, בהשראת תמונה ששלח בעל המוצר: `docs/brand-source/bg/generators/contour_svg.py` | `479215976fecb758339735fb20fabc83a049b3ea8e43b42e00e02ef58a5b5860` |

- הקבצים כפי שאושרו בלוח ההמחשות. מהם הוסר רק מקטע C2PA שנוסף להם בפרסום הלוח, והפיקסלים זהים.
- המרקם של הגדרות ו-Travel Talk בכהה הוא `assets/bg/home-dark-gold.webp` הקיים.

## נוצר בפרויקט (לא נכס חיצוני)
- **אייקונים** (`assets/icons.svg`): סט מקורי שצויר במיוחד לפרויקט (אז בשם TISA).
- **חלון המטוס, הצוק, הים והשמש** בכרטיס הטיול: מצוירים בקוד (CSS ו-SVG) בפרויקט, בלי תמונות, בלי בינה מלאכותית בתשלום ובלי מאגרי תמונות.
- **פלטת הצבעים**: נדגמה מתמונת שקיעה שבעל המוצר שלח כרפרנס. התמונה עצמה לא נכללת באפליקציה.
- **הלוגו והאייקון של LATISA** (מ-0.8.2): קובצי המקור התקבלו מבעל המוצר ואושרו על ידו ב-2026-11-21, ונשמרים כמו שהם ב-`docs/brand-source/`. הקבצים באפליקציה (`icons/*.png`, `assets/brand/*.png`) נבנים מהם ב-`scripts/brand/build-brand.py`: הסרת רקע, הקטנה, ורקע כחול-לילה לאייקוני מסך הבית. השינוי היחיד באיור, באישור בעל המוצר: גרסה לרקע בהיר עם סיסמה כהה.
- **אייקוני האפליקציה עד 0.8.1** (חלון מטוס בשקיעה) צוירו ב-`scripts/make-icons.cjs`, שהוצא משימוש ב-0.8.2.

## חלון המטוס (1.4.8, 2026-12-08, סבב העיצוב השלישי)
| נכס | קובץ בפרויקט | מקור | SHA-256 |
|------|---------------|-------|---------|
| עננים רחוקים (בית, בהיר) | `assets/bg/home-light-clouds-far.webp` | נוצר בפרויקט בקוד, בלי AI: `docs/brand-source/bg/generators/puffs2.py far 1500 1320 5` ואחריו `haze.py far … 2.0 .2` | `ba4e06e8fc3c2619e4187b562118360a8b712e98bff4f3b75322276e2e253f2f` |
| עננים קרובים, שקופים (בית, בהיר) | `assets/bg/home-light-clouds-near.webp` | נוצר בפרויקט בקוד, בלי AI: `puffs2.py near 2300 2020 9` ואחריו `haze.py near … 2.4 .14` | `53ea1820a56217a0ad887d613eeb34121ce78282be87d6d7cb84c5736865465c` |

- שתי השכבות נמשכות בלי תפר למעלה ולמטה, ולכן הלולאה לא קופצת. ברוחב 390 הן מוצגות בערך ביחס 1:1 לפיקסלים של אייפון.
- הקבצים כפי שאושרו בלוח ההמחשות. מהם הוסר רק מקטע C2PA שנוסף להם בפרסום הלוח, והפיקסלים זהים.
- תמונת החלון ששלח בעל המוצר שימשה להשראה בלבד, ואינה נכללת באפליקציה.

## הים של הבית הכהה (1.5.1, 2026-12-09)
| נכס | קובץ בפרויקט | מקור | SHA-256 |
|------|---------------|-------|---------|
| רכסי גלים רחוקים, שקופים (בית, כהה) | `assets/bg/home-dark-waves-far.webp` | נוצר בפרויקט בקוד, בלי AI: `docs/brand-source/bg/generators/sea_waves.py crests 1024 256 8 4 151` | `6d288b58e2dbd798ca3203859118282b808eec6be20d2a8277b8a588413e2f85` |
| רכסי גלים קרובים, שקופים (בית, כהה) | `assets/bg/home-dark-waves-near.webp` | נוצר בפרויקט בקוד, בלי AI: `sea_waves.py crests 1024 384 4 9 152` | `22f4e2df129cb45f8d4ca3ffba42e4459181065073b6fbdaa79cd3647cd2babc` |
| ניצוצות שמש על המים (בית, כהה) | `assets/bg/home-dark-glints.webp` | נוצר בפרויקט בקוד, בלי AI: `sea_waves.py glints 512 512 420 153` | `f3f67178e2b5c2f77aecfc7ae4256c8bc4f06f04efaba13bc5ab3b60100a84ce` |

- כל שכבה נמשכת בלי תפר לצדדים ולמעלה ולמטה, ולכן הלולאה (אריח אחד למטה, לכיוון החוף) לא קופצת. תמונת הים עצמה לא השתנתה.
