-- 1. Profiles Table (Admin & Customer Controls)
CREATE TABLE public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  role TEXT DEFAULT 'customer' CHECK (role IN ('admin', 'customer')),
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'banned', 'closed')),
  novel_quota INT DEFAULT 5,
  novels_created INT DEFAULT 0,
  gemini_api_key TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Custom Libraries (Max 20 per user)
CREATE TABLE public.libraries (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Novels Table
CREATE TABLE public.novels (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  author_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  library_id UUID REFERENCES public.libraries(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  synopsis TEXT,
  cover_url TEXT,
  visibility TEXT DEFAULT 'private' CHECK (visibility IN ('public', 'private')),
  admin_hidden BOOLEAN DEFAULT FALSE,
  context_memory TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Locked Terms & Character Names
CREATE TABLE public.term_locks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  novel_id UUID REFERENCES public.novels(id) ON DELETE CASCADE NOT NULL,
  source_term TEXT NOT NULL,
  target_term TEXT NOT NULL,
  UNIQUE(novel_id, source_term)
);

-- 5. Translation Memory
CREATE TABLE public.translation_memory (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  novel_id UUID REFERENCES public.novels(id) ON DELETE CASCADE NOT NULL,
  source_sentence TEXT NOT NULL,
  translated_sentence TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Chapters Table (Max 500 per novel)
CREATE TABLE public.chapters (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  novel_id UUID REFERENCES public.novels(id) ON DELETE CASCADE NOT NULL,
  chapter_number INT NOT NULL,
  title TEXT NOT NULL,
  source_text TEXT DEFAULT '',
  translated_text TEXT DEFAULT '',
  proofread_html TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(novel_id, chapter_number)
);

-- 7. Version History
CREATE TABLE public.chapter_versions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  chapter_id UUID REFERENCES public.chapters(id) ON DELETE CASCADE NOT NULL,
  version_label TEXT DEFAULT 'Auto-saved',
  translated_text TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Trigger 1: Max 20 Libraries
CREATE OR REPLACE FUNCTION check_library_limit() RETURNS TRIGGER AS $$
BEGIN
  IF (SELECT COUNT(*) FROM public.libraries WHERE user_id = NEW.user_id) >= 20 THEN
    RAISE EXCEPTION 'Library အများဆုံး ၂၀ ခုသာ ဖန်တီးနိုင်ပါသည်။';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER enforce_library_limit
BEFORE INSERT ON public.libraries
FOR EACH ROW EXECUTE FUNCTION check_library_limit();

-- Trigger 2: Max 500 Chapters
CREATE OR REPLACE FUNCTION check_chapter_limit() RETURNS TRIGGER AS $$
BEGIN
  IF (SELECT COUNT(*) FROM public.chapters WHERE novel_id = NEW.novel_id) >= 500 THEN
    RAISE EXCEPTION 'Novel တစ်ပုဒ်လျှင် အများဆုံး Chapter 500 သာ သိမ်းဆည်းနိုင်ပါသည်။';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER enforce_chapter_limit
BEFORE INSERT ON public.chapters
FOR EACH ROW EXECUTE FUNCTION check_chapter_limit();

-- Trigger 3: Customer Novel Quota
CREATE OR REPLACE FUNCTION check_novel_quota() RETURNS TRIGGER AS $$
DECLARE
  u_role TEXT;
  u_quota INT;
  u_count INT;
  u_status TEXT;
BEGIN
  SELECT role, novel_quota, novels_created, status INTO u_role, u_quota, u_count, u_status
  FROM public.profiles WHERE id = NEW.author_id;

  IF u_status != 'active' THEN
    RAISE EXCEPTION 'သင့်အကောင့်ကို ယာယီပိတ်ထားပါသည်။ Admin နှင့် ဆက်သွယ်ပါ။';
  END IF;

  IF u_role = 'customer' AND u_count >= u_quota THEN
    RAISE EXCEPTION 'ဘာသာပြန်ခွင့် အပုဒ်ရေ ပြည့်သွားပါပြီ။ Admin ထံတွင် ထပ်မံတိုးမြှင့်ခွင့် တောင်းခံပါ။';
  END IF;

  UPDATE public.profiles SET novels_created = novels_created + 1 WHERE id = NEW.author_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER enforce_novel_quota
BEFORE INSERT ON public.novels
FOR EACH ROW EXECUTE FUNCTION check_novel_quota();

-- RLS Policies
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.libraries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.novels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.term_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.translation_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chapter_versions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION is_admin() RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER;

CREATE POLICY "Users view own profile or Admin views all" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR is_admin());
CREATE POLICY "Users update own API key" ON public.profiles
  FOR UPDATE USING (auth.uid() = id OR is_admin());

CREATE POLICY "Public novels readable by everyone, Private by owner & Admin" ON public.novels
  FOR SELECT USING ((visibility = 'public' AND admin_hidden = FALSE) OR author_id = auth.uid() OR is_admin());
CREATE POLICY "Authors create own novels" ON public.novels
  FOR INSERT WITH CHECK (author_id = auth.uid());
CREATE POLICY "Only author or Admin can update novel" ON public.novels
  FOR UPDATE USING (author_id = auth.uid() OR is_admin());
CREATE POLICY "Only author or Admin can delete novel" ON public.novels
  FOR DELETE USING (author_id = auth.uid() OR is_admin());

CREATE POLICY "Chapters readable if novel is accessible" ON public.chapters
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.novels n
      WHERE n.id = novel_id AND ((n.visibility = 'public' AND n.admin_hidden = FALSE) OR n.author_id = auth.uid() OR is_admin())
    )
  );
CREATE POLICY "Only novel author manages chapters" ON public.chapters
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.novels n WHERE n.id = novel_id AND (n.author_id = auth.uid() OR is_admin()))
  );

CREATE POLICY "Manage own libraries" ON public.libraries FOR ALL USING (user_id = auth.uid() OR is_admin());
CREATE POLICY "Manage own term locks" ON public.term_locks FOR ALL USING (
  EXISTS (SELECT 1 FROM public.novels n WHERE n.id = novel_id AND (n.author_id = auth.uid() OR is_admin()))
);
CREATE POLICY "Manage own translation memory" ON public.translation_memory FOR ALL USING (
  EXISTS (SELECT 1 FROM public.novels n WHERE n.id = novel_id AND (n.author_id = auth.uid() OR is_admin()))
);
CREATE POLICY "Manage own chapter versions" ON public.chapter_versions FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.chapters c JOIN public.novels n ON c.novel_id = n.id
    WHERE c.id = chapter_id AND (n.author_id = auth.uid() OR is_admin())
  )
);

-- Admin Account Assignment (Create xixi510191@gmial.com in Auth Users first)
INSERT INTO public.profiles (id, email, role, status, novel_quota)
SELECT id, email, 'admin', 'active', 999999
FROM auth.users WHERE LOWER(email) = 'xixi510191@gmial.com'
ON CONFLICT (id) DO UPDATE SET role = 'admin', novel_quota = 999999;
