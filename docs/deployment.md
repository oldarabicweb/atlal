# دليل النشر

يعمل الموقع على Cloudflare بالخطة المجانية ودون بطاقة دفع، في Worker واحد اسمه `atlal` على العنوان https://atlal.saeed.cool. للنشر يدويا:

```sh
cd site
pnpm exec cf auth login
pnpm db:migrate:remote
pnpm run deploy
```

## التخزين

البيانات في ثلاثة أماكن. قاعدة D1 باسم `atlal` تحمل الأرشيف نفسه، وترتبط بالموقع باسم `DB`. وقاعدة D1 ثانية باسم `atlal-files` تحمل اللقطات والصور وملف البيانات المفتوحة مقسمة إلى أجزاء، وترتبط باسم `FILES`، وكل التعامل معها في `site/src/lib/files.ts`، فاستبدالها بـ R2 لاحقا لا يمس غير هذا الملف. أما مساحة KV باسم `SESSION` فينشئها Astro لجلسات الدخول.

## الأسرار

الأسرار محفوظة على Cloudflare، ونسختها المحلية في `site/.prod.vars` الذي لا يرفع إلى المستودع أبدا. وهي `SESSION_SECRET` و `ADMIN_TOKEN`، و `SITE_PASSWORD` الذي يبقي الموقع خاصا حتى الإطلاق، و `GITHUB_CLIENT_ID` و `GITHUB_CLIENT_SECRET` لتطبيق الدخول بـ GitHub، و `ADMIN_GITHUB_LOGINS` لأسماء المديرين على GitHub، و `DEV_LOGIN` الذي يكون `0` دائما في النشر. القيمة `pending` تعني أن السر غير مضبوط. لتغيير سر استعمل `pnpm exec cf workers secrets update`، وعنوان العودة في تطبيق GitHub هو `https://atlal.saeed.cool/auth/callback`.

## النشر التلقائي

تعمل الاختبارات على كل طلب دمج وكل دفع إلى `master`. وبعد نجاحها على `master` ينشر الموقع تلقائيا مع ترحيلات قاعدة البيانات، بشرط أن يحمل المستودع السرين `CLOUDFLARE_API_TOKEN` (رمز يسمح بتعديل Workers و D1) و `CLOUDFLARE_ACCOUNT_ID`، وإلا يتخطى النشر دون أن يفشل. وفي كل شهر تنشر نسخة من البيانات المفتوحة إصدارا على GitHub، ويتخطى ذلك ما دام الموقع خاصا.
