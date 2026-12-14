'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import Workspace from '@/components/Workspace';
import AdminDashboard from '@/components/AdminDashboard';

export default function HomePage() {
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'public' | 'workspace' | 'admin'>('public');

  const [publicNovels, setPublicNovels] = useState<any[]>([]);
  const [selectedNovel, setSelectedNovel] = useState<any>(null);
  const [chapters, setChapters] = useState<any[]>([]);
  const [readingChapter, setReadingChapter] = useState<any>(null);

  const [showLogin, setShowLogin] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  useEffect(() => {
    fetchPublicNovels();
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) fetchProfile(session.user.id);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) fetchProfile(session.user.id);
      else {
        setProfile(null);
        setActiveTab('public');
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function fetchProfile(userId: string) {
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    setProfile(data);
  }

  async function fetchPublicNovels() {
    const { data } = await supabase
      .from('novels')
      .select('*, profiles(email)')
      .eq('visibility', 'public')
      .eq('admin_hidden', false)
      .order('updated_at', { ascending: false });
    setPublicNovels(data || []);
  }

  async function openPublicNovel(novel: any) {
    setSelectedNovel(novel);
    setReadingChapter(null);
    const { data } = await supabase
      .from('chapters')
      .select('*')
      .eq('novel_id', novel.id)
      .order('chapter_number', { ascending: true });
    setChapters(data || []);
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setLoginError(error.message);
    else setShowLogin(false);
  }

  return (
    <div className="min-h-screen font-sans">
      <nav className="sticky top-0 z-40 backdrop-blur-md bg-white/75 border-b border-cyan-100 px-6 py-3 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-[#00c4cc] to-pink-300 flex items-center justify-center text-white font-bold shadow">
            D
          </div>
          <span className="text-xl font-bold bg-gradient-to-r from-[#00c4cc] to-pink-400 bg-clip-text text-transparent">
            DeluluMumu AI
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => { setActiveTab('public'); setSelectedNovel(null); fetchPublicNovels(); }}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition ${
              activeTab === 'public' ? 'bg-[#00c4cc] text-white shadow-sm' : 'bg-sky-50 text-slate-600 hover:bg-sky-100'
            }`}
          >
            Public Novels
          </button>

          {session && profile?.status === 'active' && (
            <button
              onClick={() => setActiveTab('workspace')}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition ${
                activeTab === 'workspace' ? 'bg-[#00c4cc] text-white shadow-sm' : 'bg-pink-50 text-pink-600 hover:bg-pink-100'
              }`}
            >
              My Workspace
            </button>
          )}

          {profile?.role === 'admin' && (
            <button
              onClick={() => setActiveTab('admin')}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition ${
                activeTab === 'admin' ? 'bg-pink-400 text-white shadow-sm' : 'bg-pink-50 text-pink-600 hover:bg-pink-100'
              }`}
            >
              Admin Panel
            </button>
          )}

          {session ? (
            <button
              onClick={() => supabase.auth.signOut()}
              className="ml-2 px-4 py-1.5 rounded-full text-sm bg-slate-100 text-slate-600 hover:bg-slate-200"
            >
              Logout
            </button>
          ) : (
            <button
              onClick={() => setShowLogin(true)}
              className="ml-2 px-5 py-1.5 rounded-full text-sm font-medium bg-gradient-to-r from-[#00c4cc] to-sky-400 text-white shadow hover:opacity-95"
            >
              Member Login
            </button>
          )}
        </div>
      </nav>

      <main className="max-w-7xl mx-auto p-6">
        {profile && profile.status !== 'active' && (
          <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-600 text-center">
            သင့်အကောင့်ကို ({profile.status}) အခြေအနေဖြင့် ယာယီပိတ်ထားပါသည်။ Admin ထံ ဆက်သွယ်ပါ။
          </div>
        )}

        {activeTab === 'public' && (
          <div>
            {!selectedNovel ? (
              <>
                <div className="mb-6 p-6 rounded-3xl bg-gradient-to-r from-cyan-50 via-pink-50 to-sky-50 border border-white shadow-sm">
                  <h1 className="text-2xl font-bold text-slate-700">Public Novel Library</h1>
                  <p className="text-sm text-slate-500 mt-1">
                    အများဖတ်ရှုနိုင်ရန် မျှဝေထားသော ဘာသာပြန်ဝတ္ထုများ (အကောင့်ဖွင့်လိုပါက Admin ထံ DM မှတစ်ဆင့် ခွင့်ပြုချက်တောင်းခံနိုင်ပါသည်)
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {publicNovels.map((novel) => (
                    <div
                      key={novel.id}
                      onClick={() => openPublicNovel(novel)}
                      className="cursor-pointer p-5 rounded-3xl bg-white/80 hover:bg-white border border-pink-100 hover:border-[#00c4cc] transition shadow-sm"
                    >
                      <span className="inline-block px-3 py-0.5 rounded-full text-xs bg-cyan-50 text-[#00c4cc] font-medium mb-2">
                        Public Fic
                      </span>
                      <h2 className="text-lg font-bold text-slate-700 line-clamp-1">{novel.title}</h2>
                      <p className="text-xs text-slate-400 mt-1">By: {novel.profiles?.email?.split('@')[0]}</p>
                      <p className="text-sm text-slate-500 mt-3 line-clamp-3">{novel.synopsis || 'No synopsis available.'}</p>
                    </div>
                  ))}
                  {publicNovels.length === 0 && (
                    <p className="text-slate-400 col-span-3 text-center py-12">Public တင်ထားသော ဝတ္ထု မရှိသေးပါ။</p>
                  )}
                </div>
              </>
            ) : (
              <div className="bg-white/85 rounded-3xl p-6 border border-cyan-100 shadow-sm">
                <button
                  onClick={() => setSelectedNovel(null)}
                  className="text-sm text-[#00c4cc] hover:underline mb-4 inline-block"
                >
                  ← စာအုပ်စာရင်းသို့ ပြန်သွားရန်
                </button>
                <h2 className="text-2xl font-bold text-slate-700">{selectedNovel.title}</h2>
                <p className="text-sm text-slate-500 mt-1 mb-6">{selectedNovel.synopsis}</p>

                {!readingChapter ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {chapters.map((ch) => (
                      <button
                        key={ch.id}
                        onClick={() => setReadingChapter(ch)}
                        className="text-left p-3.5 rounded-2xl bg-sky-50/70 hover:bg-pink-50 border border-sky-100 transition"
                      >
                        <span className="text-xs font-semibold text-[#00c4cc]">Chapter {ch.chapter_number}</span>
                        <div className="text-sm font-medium text-slate-700 truncate">{ch.title}</div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="mt-4">
                    <div className="flex items-center justify-between border-b border-pink-100 pb-3 mb-5">
                      <h3 className="text-lg font-bold text-slate-700">
                        Chapter {readingChapter.chapter_number}: {readingChapter.title}
                      </h3>
                      <button
                        onClick={() => setReadingChapter(null)}
                        className="px-3 py-1 rounded-full text-xs bg-pink-50 text-pink-600"
                      >
                        အခန်းစာရင်း
                      </button>
                    </div>
                    <div className="prose max-w-none whitespace-pre-wrap leading-relaxed text-slate-700 text-base">
                      {readingChapter.translated_text}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'workspace' && session && profile && (
          <Workspace session={session} profile={profile} refreshProfile={() => fetchProfile(session.user.id)} />
        )}

        {activeTab === 'admin' && session && profile?.role === 'admin' && (
          <AdminDashboard session={session} />
        )}
      </main>

      {showLogin && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleLogin} className="bg-white rounded-3xl p-6 w-full max-w-md border border-pink-100 shadow-xl">
            <h2 className="text-xl font-bold text-slate-700 mb-1">Member Login</h2>
            <p className="text-xs text-slate-400 mb-4">Admin ထံမှ ရရှိထားသော Gmail နှင့် Password ကို ထည့်သွင်းပါ</p>
            {loginError && <div className="mb-3 p-2.5 rounded-xl bg-red-50 text-red-500 text-xs">{loginError}</div>}
            <input
              type="email"
              required
              placeholder="Gmail လိပ်စာ"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full mb-3 px-4 py-2.5 rounded-2xl bg-sky-50/60 border border-sky-100 text-sm focus:outline-none focus:border-[#00c4cc]"
            />
            <input
              type="password"
              required
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full mb-4 px-4 py-2.5 rounded-2xl bg-pink-50/40 border border-pink-100 text-sm focus:outline-none focus:border-[#00c4cc]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowLogin(false)} className="px-4 py-2 rounded-full text-sm text-slate-500">
                ပိတ်မည်
              </button>
              <button type="submit" className="px-6 py-2 rounded-full text-sm font-medium bg-[#00c4cc] text-white shadow">
                ဝင်မည်
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
