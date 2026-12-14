# DeluluMumu AI - English to Burmese Novel Translator

## Setup & Deployment
1. Run `supabase-schema.sql` in your Supabase SQL Editor.
2. Create admin user `xixi510191@gmial.com` in Supabase Authentication > Users, then run the admin `INSERT` query at the bottom of `supabase-schema.sql`.
3. Upload this project folder to GitHub and import into Vercel.
4. Set Environment Variables in Vercel:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
