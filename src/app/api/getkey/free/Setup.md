# XANOUAR KEYAUTH — Environment Variables Setup
# XANOUAR KEYAUTH — إعداد متغيرات البيئة

This file documents every environment variable required by the free-key system.
هذا الملف يوثّق كل متغير بيئة مطلوب لنظام المفاتيح المجانية.

Copy the block below into your Vercel project settings (Settings → Environment Variables)
or into a local `.env.local` file for development.
انسخ الكتلة أدناه إلى إعدادات مشروعك في Vercel (Settings → Environment Variables)
أو إلى ملف `.env.local` محلي للتطوير.

⚠️ NEVER commit real secrets to the repository.
⚠️ لا تضع أبداً أسراراً حقيقية في المستودع.

---

## 1. Application Base URL
## 1. الرابط الأساسي للتطبيق

# The public URL where the app is deployed. Used to build claim links.
# الرابط العام الذي نُشر عليه التطبيق. يُستخدم لبناء روابط المطالبة.
FREEKEY_APP_URL=https://xanouarsu.ccwu.cc

---

## 2. Client Signing Secret
## 2. سر توقيع العميل

# HMAC-SHA256 secret used by the C++ mod menu to sign its HWID.
# The server verifies this signature before issuing any session.
# سر HMAC-SHA256 الذي يستخدمه المود مينيو بلغة C++ لتوقيع HWID الخاص به.
# الخادم يتحقق من هذا التوقيع قبل إصدار أي جلسة.
#
# Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# ولّده بالأمر: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
FREEKEY_CLIENT_SIGN_SECRET=7f3a9c2e1d8b4f6a0e5c9d2b7a4f1e8c3d6b9a2f5e8c1d4b7a0f3e6c9d2b5a8f

---

## 3. Session Signing Secret
## 3. سر توقيع الجلسة

# HMAC-SHA256 secret used to sign the `sid` inside the claim URL.
# Prevents tampering with the session identifier.
# سر HMAC-SHA256 المستخدم لتوقيع `sid` داخل رابط المطالبة.
# يمنع التلاعب بمعرّف الجلسة.
#
# Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# ولّده بالأمر: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
FREEKEY_SID_SIGN_SECRET=2b5a8f1e4c7d0a3f6b9e2c5d8a1f4e7b0c3d6a9f2e5b8c1d4a7f0e3b6c9d2a5f

---

## 4. Webhook Verification Secret
## 4. سر التحقق من الويب هوك

# Shared secret between the shortener provider and our webhook endpoint.
# The provider sends this in the header; we compare it in constant time.
# السر المشترك بين مزود الاختصار ونقطة الويب هوك الخاصة بنا.
# المزود يرسله في الهيدر؛ نقارنه في وقت ثابت.
FREEKEY_WEBHOOK_SECRET=9d2a5f8e1c4b7a0f3e6c9d2b5a8f1e4c7d0a3f6b9e2c5d8a1f4e7b0c3d6a9f2e

---

## 5. ShrinkMe Provider
## 5. مزود ShrinkMe

# API token from ShrinkMe.io (Tools → Developer API).
# Anyone with this token can shorten links on your account — keep it private.
# توكن API من ShrinkMe.io (Tools → Developer API).
# أي شخص لديه هذا التوكن يمكنه اختصار روابط في حسابك — احفظه سرياً.
SHRINKME_API_TOKEN=2642c81acbd750fb8ef9300485fe89a04d8e0eb9

# Base URL of the ShrinkMe API. Leave default unless you have a custom endpoint.
# الرابط الأساسي لـ API شرنك مي. اتركه افتراضياً إلا إذا كان لديك نقطة مخصصة.
SHRINKME_API_URL=https://shrinkme.io/api

---

## 6. Linkvertise Provider (recommended for production)
## 6. مزود Linkvertise (موصى به للإنتاج)

# User ID from your Linkvertise dashboard URL (e.g. linkvertise.com/dashboard/12345).
# معرّف المستخدم من لوحة تحكم Linkvertise (مثل linkvertise.com/dashboard/12345).
LINKVERTISE_USER_ID=12345678

# API key from Linkvertise → Settings → API Access.
# مفتاح API من Linkvertise → Settings → API Access.
LINKVERTISE_API_KEY=abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890

---

## 7. LootLabs Provider (alternative)
## 7. مزود LootLabs (بديل)

# API key from LootLabs dashboard. Optional — only needed if you enable LootLabs games.
# مفتاح API من لوحة تحكم LootLabs. اختياري — مطلوب فقط إذا فعّلت ألعاب LootLabs.
LOOTLABS_API_KEY=loot_abcdef1234567890abcdef1234567890abcdef1234567890abcdef12345678

---

## 8. Key Prefix
## 8. بادئة المفتاح

# Prefix prepended to every free key (e.g. XKS-FREE-A1B2C3D4).
# البادئة التي تُضاف قبل كل مفتاح مجاني (مثل XKS-FREE-A1B2C3D4).
DEFAULT_KEY_PREFIX=XKS

---

## How to generate strong secrets
## كيف تولّد أسراراً قوية

Run this command three times (once per secret) and paste each output:
شغّل هذا الأمر ثلاث مرات (مرة لكل سر) والصق كل مخرج:

    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

Each output is 64 hex characters (256 bits) — cryptographically unguessable.
كل مخرج هو 64 حرفاً سداسياً (256 بت) — لا يمكن تخمينه تشفيرياً.

---

## Where to put these values
## أين تضع هذه القيم

### On Vercel (production)
### على Vercel (الإنتاج)

1. Open https://vercel.com/dashboard → your project → Settings → Environment Variables.
2. Add each variable above with its value.
3. Choose "Production", "Preview", and "Development" for each.
4. Redeploy the project for changes to take effect.

1. افتح https://vercel.com/dashboard → مشروعك → Settings → Environment Variables.
2. أضف كل متغير أعلاه مع قيمته.
3. اختر "Production" و "Preview" و "Development" لكل متغير.
4. أعد نشر المشروع لتطبيق التغييرات.

### Locally (development)
### محلياً (التطوير)

Create a file named `.env.local` at the repository root with the same content.
This file is already in `.gitignore` — it will never be committed.
أنشئ ملفاً باسم `.env.local` في جذر المستودع بنفس المحتوى.
هذا الملف موجود بالفعل في `.gitignore` — لن يُرفع أبداً.

---

## Verification checklist
## قائمة التحقق

After adding the variables, run these checks:
بعد إضافة المتغيرات، شغّل هذه الفحوصات:

- [ ] `GET /api/getkey/free/games` returns the four games (8Ball, Free Fire, Free Fire Max, Coming Soon).
- [ ] `POST /api/getkey/free/start` with a valid `hwid` + `hwid_sig` returns a `shortUrl`.
- [ ] Opening the `shortUrl` in a browser eventually lands on `/getkey/claim?sid=...&sig=...`.
- [ ] `/getkey/claim` displays a key when `verify_mode` is `wall`, or waits when `webhook`.
- [ ] The Mod Menu polling `GET /api/getkey/free/status?hwid=...&game=...` receives the claimed key.

- [ ] `GET /api/getkey/free/games` يُرجع الألعاب الأربعة (8Ball, Free Fire, Free Fire Max, Coming Soon).
- [ ] `POST /api/getkey/free/start` مع `hwid` + `hwid_sig` صالحين يُرجع `shortUrl`.
- [ ] فتح `shortUrl` في المتصفح ينتهي به المطاف على `/getkey/claim?sid=...&sig=...`.
- [ ] `/getkey/claim` يعرض مفتاحاً عندما يكون `verify_mode` هو `wall`، أو ينتظر عندما يكون `webhook`.
- [ ] المود مينيو الذي يستعلم `GET /api/getkey/free/status?hwid=...&game=...` يستلم المفتاح المُطالب به.
