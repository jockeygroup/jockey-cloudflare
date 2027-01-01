# Jockey Group — نسخة Cloudflare الاحتياطية
نفس موقع jockey-group.vercel.app بالظبط، والداتا كلها من نفس جوجل شيت.
- `_worker.js` بيقوم بشغل فولدر `api/` بتاع Vercel كله (الكتالوج، والحجز، ودخول العملاء، ولينكات واتساب).
- `wrangler.jsonc` فيه إعدادات Cloudflare.
- `public/` فيه ملفات الموقع (نفس ملفات ريبو web).
أي تعديل في ملفات الموقع: ارفعه هنا، وCloudflare هيحدّث لوحده زي Vercel.
