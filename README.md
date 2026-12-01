# شوف · Shoof — Restaurant Admin Dashboard

لوحة تحكم المطعم: القائمة (تصنيفات، أصناف، مكوّنات)، استوديو التوليد بالذكاء الاصطناعي (3D وصور)، ملف المطعم، ثيمات القائمة،
الروابط الاجتماعية، الطاولات وQR، الفريق والأدوار. تبنى على `Shoof.Api.Restaurant`: المواصفات في `docs/functional-specs/`
والمرجع الكامل للـAPI في `docs/FE-API-INTEGRATION-GUIDE.md`.

## التشغيل
```
npm ci
cp .env.example .env     # ثم ضع VITE_APP_API_KEY (انظر «مفاتيح الـAPI» أدناه)
npm run dev              # http://localhost:3001/admin/ (المنفذ 3001 حصراً: CORS الخادم يسمح به وحده)
npm run build            # dist/ (الواجهة في dist/admin) يُنشر تحت /admin/ مع web.config
```

## مفاتيح الـAPI (`X-Api-Key`)

كل طلب للـAPI بعد تسجيل الدخول يحمل مفتاح العميل `Restaurant` في `X-Api-Key`، **ولكل بيئة مفتاحها**:

| البيئة | من أين المفتاح |
|---|---|
| Backend محلي (`dotnet run`، `https://localhost:7221`) | مفتاح التطوير `CHANGE_ME_DEV_ONLY_RESTAURANT_API_KEY` من `appsettings.Development.json` |
| الخادم المنشور (`*.shoof.menu`) | مفتاح الإنتاج من إعدادات الخادم (`ApiKeys:Clients` → `Restaurant`)، يُطلب من فريق الـBackend |

- **المفتاح مطلوب في كل طلب حتى قبل تسجيل الدخول** (`auth/login` و`refresh` و`revoke` وطلبات كلمة المرور). المفتاح الخاطئ يرجع
  `401`/`403` برأس `X-Error-Code: InvalidApiKey`، فتعرض الواجهة رسالة المفتاح بدل «كلمة المرور خاطئة». لا يوجد أي استدعاء بلا اعتماد.
- **لا يُكتب المفتاح في Git.** مكانه:
  - محلياً: `VITE_APP_API_KEY` في `.env` (الملف مستثنى من Git؛ `.env.example` هو القالب).
  - على Netlify: Site configuration → Environment variables → `VITE_APP_API_KEY`، ثم إعادة النشر.
- المفتاح يُضمَّن في ملفات الواجهة عند البناء (متغيّرات `VITE_` علنية بطبيعتها)، فهو يحدد التطبيق لا يحمي البيانات وحده:
  الحماية من الـJWT والصلاحيات.
- مفتاح «Menu» (العميل `Portal`) خاص بموقع القائمة العامة، **لا يُستخدم هنا ولا يُخلط** مع مفتاح `Restaurant`.

## العنوان ورمز المطعم

- عند النشر: `https://{slug}.shoof.menu/admin/`، والـAPI على نفس الأصل `/backend/api/`، ورمز المطعم من اسم المضيف.
- على localhost أو أي مضيف بلا رمز (ومنه Netlify): يأتي الرمز من رابط الدخول أو من حقل «رمز المطعم»، فيصبح الـAPI `https://{slug}.{VITE_API_BASE_DOMAIN}/backend/api/`
  للوحة كلها (الطلبات وتجديد التوكن وقناة الإشعارات). النطاق ثابت في الإعدادات والرمز يُتحقق منه، فلا يصل التوكن لخادم آخر.
- **Netlify:** `netlify.toml` يضبط `VITE_API_BASE_DOMAIN=shoof.menu` ولا يمرّر `/backend` (الممرّر لا يصل إلا لمطعم واحد). يلزم أن
  يسمح CORS الخادم بنطاق الموقع، وأن يُضبط مفتاح الإنتاج `VITE_APP_API_KEY` في واجهة Netlify ثم يُعاد النشر. رابط الدخول:
  `https://{الموقع}.netlify.app/admin/login?slug={slug}`.
- **IIS (الإنتاج، من Azure DevOps):** `azure-pipelines.yml` يبني اللوحة عند كل دفع إلى `main`، ثم `deploy/publish.ps1` ينسخ **محتويات** `dist/admin` إلى مجلد تطبيق `/admin` على الخادم (`DEPLOY_PATH`، مثل `Restaurant\Dashboard`). الوكيل يعمل على الخادم نفسه. مجموعة المتغيّرات `shoof-restaurant` (Pipelines ← Library): `DEPLOY_PATH` و`VITE_APP_API_KEY` (مفتاح Restaurant، سرّي)، وكل نشر يُسجَّل في الـEnvironment `shoof-production`. تغيير المفتاح يحتاج تشغيلاً جديداً لأنه يُضمَّن عند البناء. `public/web.config` يوفّر إعادة التوجيه والترويسات الأمنية والتخزين المؤقت. للتراجع: أعد تشغيل Pipeline على commit أقدم.
- **رمز المطعم:** يرسل المطعم لموظفيه رابطاً مثل `https://{التطبيق}/admin/login?slug=pizzahut` (يقبل أيضاً `tenant` و`tenantSlug`
  و`restaurant` و`code`). تقرأ الواجهة الرمز عند الفتح وتحفظه في هذا المتصفح. على نطاق المطعم نفسه (`pizzahut.shoof.menu`)
  يؤخذ الرمز من النطاق. إن لم يُعرف الرمز من النطاق ولا من الرابط ولا من دخول سابق، يظهر حقل «رمز المطعم» في الدخول وفي «نسيت
  كلمة المرور»، ويُحفظ بعد دخول ناجح. الرمز المعروف لا يُعرض، ورابط «مطعم آخر؟» يُظهر الحقل فارغاً. الرمز يُقبل بصيغته الصحيحة فقط
  (أحرف صغيرة وأرقام وشرطات) ويختار مضيفاً تحت النطاق المضبوط في الإعدادات حصراً. في وضع التطوير فقط يقوم `VITE_DEV_SLUG` مقام الرابط.
- بدون `VITE_API_BASE_DOMAIN` يمرّر خادم التطوير `/backend` إلى `VITE_DEV_API_ORIGIN` (ويحذف `/backend` إن كان Backend محلياً).

## ملاحظات

- كل طلب يحمل `Authorization` و`X-Api-Key` و`X-Tenant-Id` (من الـJWT) و`X-Language`.
- الصلاحيات تُقرأ من أدوار المستخدم (`GET roles` ثم `GET roles/{id}`)، وتُفلتر بها القائمة الجانبية والمسارات.
- الهوية: عنابي للشريط الجانبي والأزرار، عاجي للمحتوى، إسبريسو للنص، تيراكوتا للعلامات (انظر `DESIGN.md` و`src/index.css`).
- أصل المكوّنات المشتركة من `shoof-superadmin-dashboard`.
