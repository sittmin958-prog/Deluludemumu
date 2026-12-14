'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function Workspace({ session, profile, refreshProfile }: any) {
  const [apiKeyInput, setApiKeyInput] = useState(profile.gemini_api_key || '');
  const [savingKey, setSavingKey] = useState(false);

  const [libraries, setLibraries] = useState<any[]>([]);
  const [newLibName, setNewLibName] = useState('');
  const [novels, setNovels] = useState<any[]>([]);
  const [selectedNovel, setSelectedNovel] = useState<any>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newVisibility, setNewVisibility] = useState<'private' | 'public'>('private');
  const [selectedLibId, setSelectedLibId] = useState('');

  const [chapters, setChapters] = useState<any[]>([]);
  const [activeChapter, setActiveChapter] = useState<any>(null);
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [proofreadHtml, setProofreadHtml] = useState('');
  const [loadingAI, setLoadingAI] = useState(false);

  const [termLocks, setTermLocks] = useState<any[]>([]);
  const [lockSource, setLockSource] = useState('');
  const [lockTarget, setLockTarget] = useState('');
  const [tmList, setTmList] = useState<any[]>([]);
  const [tmSource, setTmSource] = useState('');
  const [tmTarget, setTmTarget] = useState('');
  const [versions, setVersions] = useState<any[]>([]);

  useEffect(() => { loadLibrariesAndNovels(); }, []);

  async function loadLibrariesAndNovels() {
    const [{ data: libs }, { data: novs }] = await Promise.all([
      supabase.from('libraries').select('*').eq('user_id', profile.id),
      supabase.from('novels').select('*').eq('author_id', profile.id).order('created_at', { ascending: false }),
    ]);
    setLibraries(libs || []);
    setNovels(novs || []);
  }

  async function saveApiKey() {
    setSavingKey(true);
    await supabase.from('profiles').update({ gemini_api_key: apiKeyInput.trim() }).eq('id', profile.id);
    await refreshProfile();
    setSavingKey(false);
    alert('ကိုယ်ပိုင် Gemini API Key သိမ်းဆည်းပြီးပါပြီ။');
  }

  async function createLibrary() {
    if (!newLibName.trim()) return;
    const { error } = await supabase.from('libraries').insert({ user_id: profile.id, name: newLibName.trim() });
    if (error) alert(error.message);
    else { setNewLibName(''); loadLibrariesAndNovels(); }
  }

  async function createNovel() {
    if (!newTitle.trim()) return;
    const { error } = await supabase.from('novels').insert({
      author_id: profile.id,
      title: newTitle.trim(),
      visibility: newVisibility,
      library_id: selectedLibId || null,
    });
    if (error) alert(error.message);
    else { setNewTitle(''); refreshProfile(); loadLibrariesAndNovels(); }
  }

  async function openNovel(novel: any) {
    setSelectedNovel(novel);
    setActiveChapter(null);
    const [{ data: chs }, { data: locks }, { data: tms }] = await Promise.all([
      supabase.from('chapters').select('*').eq('novel_id', novel.id).order('chapter_number', { ascending: true }),
      supabase.from('term_locks').select('*').eq('novel_id', novel.id),
      supabase.from('translation_memory').select('*').eq('novel_id', novel.id),
    ]);
    setChapters(chs || []);
    setTermLocks(locks || []);
    setTmList(tms || []);
  }

  async function createNewChapter() {
    const nextNum = chapters.length + 1;
    const { data, error } = await supabase
      .from('chapters')
      .insert({ novel_id: selectedNovel.id, chapter_number: nextNum, title: `Chapter ${nextNum}` })
      .select()
      .single();

    if (error) alert(error.message);
    else { setChapters([...chapters, data]); selectChapter(data); }
  }

  async function selectChapter(ch: any) {
    setActiveChapter(ch);
    setSourceText(ch.source_text || '');
    setTranslatedText(ch.translated_text || '');
    setProofreadHtml(ch.proofread_html || '');
    const { data: vers } = await supabase
      .from('chapter_versions')
      .select('*')
      .eq('chapter_id', ch.id)
      .order('created_at', { ascending: false });
    setVersions(vers || []);
  }

  async function saveChapterManual() {
    if (!activeChapter) return;
    await supabase
      .from('chapters')
      .update({ source_text: sourceText, translated_text: translatedText, proofread_html: proofreadHtml })
      .eq('id', activeChapter.id);

    await supabase.from('chapter_versions').insert({
      chapter_id: activeChapter.id,
      version_label: `Manual Save (${new Date().toLocaleTimeString()})`,
      translated_text: translatedText,
    });
    alert('Chapter သိမ်းဆည်းပြီးပါပြီ။');
    selectChapter(activeChapter);
  }

  async function handleTranslate() {
    if (!profile.gemini_api_key) return alert('ကျေးဇူးပြု၍ အပေါ်ဆုံးတွင် ကိုယ်ပိုင် Gemini API Key အရင်ထည့်ပါ။');
    if (!sourceText.trim()) return alert('ဘာသာပြန်မည့် English စာသား ထည့်သွင်းပါ။');

    setLoadingAI(true);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ novelId: selectedNovel.id, chapterId: activeChapter?.id, sourceText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setTranslatedText(data.translatedText);
      setProofreadHtml('');
      if (activeChapter) selectChapter(activeChapter);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoadingAI(false);
    }
  }

  async function handleProofread(action: 'check' | 'clean') {
    setLoadingAI(true);
    try {
      const res = await fetch('/api/proofread', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          action,
          novelId: selectedNovel.id,
          chapterId: activeChapter?.id,
          text: translatedText,
          highlightedHtml: proofreadHtml,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      if (action === 'check') setProofreadHtml(data.proofreadHtml);
      else { setTranslatedText(data.cleanedText); setProofreadHtml(''); }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoadingAI(false);
    }
  }

  async function addTermLock() {
    if (!lockSource.trim() || !lockTarget.trim()) return;
    await supabase.from('term_locks').insert({
      novel_id: selectedNovel.id,
      source_term: lockSource.trim(),
      target_term: lockTarget.trim(),
    });
    setLockSource(''); setLockTarget(''); openNovel(selectedNovel);
  }

  async function addTranslationMemory() {
    if (!tmSource.trim() || !tmTarget.trim()) return;
    await supabase.from('translation_memory').insert({
      novel_id: selectedNovel.id,
      source_sentence: tmSource.trim(),
      translated_sentence: tmTarget.trim(),
    });
    setTmSource(''); setTmTarget(''); openNovel(selectedNovel);
  }

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-3xl bg-white/85 border border-cyan-100 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-slate-700">ကိုယ်ပိုင် Gemini API Key ထည့်သွင်းရန်</h3>
          <p className="text-xs text-slate-400">
            API Key ထည့်သွင်းမှသာ AI ဘာသာပြန်စနစ် အလုပ်လုပ်ပါမည် (Quota: {profile.novels_created} / {profile.role === 'admin' ? '∞' : profile.novel_quota} Novels)
          </p>
        </div>
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <input
            type="password"
            placeholder="AIzaSy..."
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            className="flex-1 px-4 py-2 rounded-2xl bg-sky-50 border border-sky-100 text-sm"
          />
          <button
            onClick={saveApiKey}
            disabled={savingKey}
            className="px-5 py-2 rounded-2xl bg-[#00c4cc] text-white text-sm font-medium shadow-sm"
          >
            {savingKey ? 'Saving...' : 'Save Key'}
          </button>
        </div>
      </div>

      {!selectedNovel ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-5 rounded-3xl bg-white/80 border border-pink-100 shadow-sm">
            <h3 className="font-bold text-slate-700 mb-3">စာကြည့်တိုက်များ ({libraries.length}/20)</h3>
            <div className="flex gap-2 mb-4">
              <input
                type="text"
                placeholder="Library အမည်..."
                value={newLibName}
                onChange={(e) => setNewLibName(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-xl bg-pink-50/50 border border-pink-100 text-sm"
              />
              <button onClick={createLibrary} className="px-3 py-1.5 rounded-xl bg-pink-400 text-white text-xs font-medium">
                + ဖွင့်မည်
              </button>
            </div>
            <ul className="space-y-2">
              {libraries.map((lib) => (
                <li key={lib.id} className="px-3 py-2 rounded-xl bg-sky-50/70 text-sm text-slate-600 flex justify-between">
                  <span>📁 {lib.name}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-2 p-5 rounded-3xl bg-white/80 border border-cyan-100 shadow-sm">
            <h3 className="font-bold text-slate-700 mb-3">ဝတ္ထုအသစ် ဖန်တီးရန်</h3>
            <div className="flex flex-wrap gap-2 mb-6">
              <input
                type="text"
                placeholder="ဝတ္ထုအမည် (Novel Title)"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="flex-1 min-w-[200px] px-4 py-2 rounded-2xl bg-sky-50/60 border border-sky-100 text-sm"
              />
              <select
                value={selectedLibId}
                onChange={(e) => setSelectedLibId(e.target.value)}
                className="px-3 py-2 rounded-2xl bg-pink-50/50 border border-pink-100 text-sm"
              >
                <option value="">Library ရွေးပါ (Optional)</option>
                {libraries.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
              <select
                value={newVisibility}
                onChange={(e) => setNewVisibility(e.target.value as any)}
                className="px-3 py-2 rounded-2xl bg-cyan-50 border border-cyan-100 text-sm"
              >
                <option value="private">🔒 Private (ကိုယ်တိုင်သာ)</option>
                <option value="public">🌐 Public (အများမြင်)</option>
              </select>
              <button onClick={createNovel} className="px-5 py-2 rounded-2xl bg-[#00c4cc] text-white text-sm font-medium">
                + ဖန်တီးမည်
              </button>
            </div>

            <h3 className="font-bold text-slate-700 mb-3">ကျွန်ုပ်၏ ဝတ္ထုများ</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {novels.map((nov) => (
                <div
                  key={nov.id}
                  onClick={() => openNovel(nov)}
                  className="cursor-pointer p-4 rounded-2xl bg-gradient-to-br from-sky-50 to-pink-50/60 border border-cyan-100 hover:border-[#00c4cc] transition"
                >
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-white text-slate-600">
                      {nov.visibility === 'public' ? '🌐 Public' : '🔒 Private'}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-700">{nov.title}</h4>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white/85 p-4 rounded-3xl border border-pink-100">
            <div className="flex items-center gap-3">
              <button onClick={() => setSelectedNovel(null)} className="text-sm text-[#00c4cc] hover:underline">
                ← နောက်သို့
              </button>
              <h2 className="text-lg font-bold text-slate-700">{selectedNovel.title}</h2>
            </div>

            <button
              onClick={async () => {
                const nextVis = selectedNovel.visibility === 'public' ? 'private' : 'public';
                await supabase.from('novels').update({ visibility: nextVis }).eq('id', selectedNovel.id);
                setSelectedNovel({ ...selectedNovel, visibility: nextVis });
              }}
              className="px-4 py-1.5 rounded-full text-xs font-medium bg-pink-50 text-pink-600 border border-pink-200"
            >
              လက်ရှိ: {selectedNovel.visibility === 'public' ? '🌐 Public (ပြောင်းရန်နှိပ်ပါ)' : '🔒 Private (ပြောင်းရန်နှိပ်ပါ)'}
            </button>
          </div>

          <div className="bg-white/80 p-4 rounded-3xl border border-cyan-100 flex items-center gap-2 overflow-x-auto">
            <button
              onClick={createNewChapter}
              className="shrink-0 px-4 py-2 rounded-2xl bg-[#00c4cc] text-white text-xs font-medium"
            >
              + New Chapter ({chapters.length}/500)
            </button>
            {chapters.map((ch) => (
              <button
                key={ch.id}
                onClick={() => selectChapter(ch)}
                className={`shrink-0 px-3.5 py-2 rounded-2xl text-xs transition ${
                  activeChapter?.id === ch.id ? 'bg-pink-400 text-white font-semibold' : 'bg-sky-50 text-slate-600'
                }`}
              >
                Ch.{ch.chapter_number}
              </button>
            ))}
          </div>

          {activeChapter && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white/85 p-5 rounded-3xl border border-sky-100 flex flex-col">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-bold text-slate-700">English Source Text (10,000+ words OK)</span>
                  <span className="text-xs text-slate-400">{sourceText.split(/\s+/).filter(Boolean).length} words</span>
                </div>
                <textarea
                  rows={16}
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  placeholder="English ဝတ္ထုစာသားများ ဤနေရာတွင် ထည့်ပါ..."
                  className="w-full p-4 rounded-2xl bg-sky-50/40 border border-sky-100 text-sm focus:outline-none"
                />
                <button
                  onClick={handleTranslate}
                  disabled={loadingAI || !profile.gemini_api_key}
                  className="mt-4 w-full py-3 rounded-2xl bg-gradient-to-r from-[#00c4cc] to-sky-400 text-white font-semibold text-sm shadow disabled:opacity-50"
                >
                  {loadingAI ? 'AI ဘာသာပြန်နေပါသည် (Chunking)...' : '✨ AI ဖြင့် မြန်မာဘာသာပြန်မည်'}
                </button>
              </div>

              <div className="bg-white/85 p-5 rounded-3xl border border-pink-100 flex flex-col">
                <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                  <span className="text-sm font-bold text-slate-700">Burmese Translation & Proofread</span>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => handleProofread('check')}
                      disabled={loadingAI}
                      className="px-3 py-1 rounded-full text-xs bg-amber-50 text-amber-600 border border-amber-200"
                    >
                      🔍 စာစစ် (အနီရောင်ပြ)
                    </button>
                    {proofreadHtml && (
                      <button
                        onClick={() => handleProofread('clean')}
                        disabled={loadingAI}
                        className="px-3 py-1 rounded-full text-xs bg-red-500 text-white"
                      >
                        🧹 အနီရောင်အမှားများ ဖြုတ်မည်
                      </button>
                    )}
                    <button
                      onClick={saveChapterManual}
                      className="px-3 py-1 rounded-full text-xs bg-[#00c4cc] text-white"
                    >
                      💾 Save
                    </button>
                  </div>
                </div>

                {proofreadHtml && (
                  <div className="mb-3 p-3.5 rounded-2xl bg-red-50/40 border border-red-200 max-h-48 overflow-y-auto text-sm leading-relaxed">
                    <div className="text-xs font-semibold text-red-500 mb-1">
                      စာလုံးပေါင်းအမှားနှင့် ဘာသာခြားစာလုံးများ (အနီရောင်ပြထားသည်)-
                    </div>
                    <div dangerouslySetInnerHTML={{ __html: proofreadHtml }} />
                  </div>
                )}

                <textarea
                  rows={16}
                  value={translatedText}
                  onChange={(e) => setTranslatedText(e.target.value)}
                  placeholder="မြန်မာဘာသာပြန် ရလဒ်..."
                  className="w-full p-4 rounded-2xl bg-pink-50/30 border border-pink-100 text-sm leading-relaxed focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-5 rounded-3xl bg-white/80 border border-cyan-100">
              <h4 className="font-bold text-sm text-slate-700 mb-2">🔒 Character & Word Lock</h4>
              <div className="flex gap-1.5 mb-3">
                <input
                  placeholder="English (e.g. Arthur)"
                  value={lockSource}
                  onChange={(e) => setLockSource(e.target.value)}
                  className="w-1/2 px-3 py-1.5 rounded-xl bg-sky-50 text-xs"
                />
                <input
                  placeholder="မြန်မာ (e.g. အာသာ)"
                  value={lockTarget}
                  onChange={(e) => setLockTarget(e.target.value)}
                  className="w-1/2 px-3 py-1.5 rounded-xl bg-pink-50 text-xs"
                />
                <button onClick={addTermLock} className="px-3 py-1.5 rounded-xl bg-[#00c4cc] text-white text-xs">+</button>
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1 text-xs">
                {termLocks.map((t) => (
                  <div key={t.id} className="flex justify-between px-2.5 py-1.5 rounded-lg bg-slate-50">
                    <span>{t.source_term} → <b>{t.target_term}</b></span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-3xl bg-white/80 border border-pink-100">
              <h4 className="font-bold text-sm text-slate-700 mb-2">🧠 Translation Memory</h4>
              <div className="flex gap-1.5 mb-3">
                <input
                  placeholder="EN phrase"
                  value={tmSource}
                  onChange={(e) => setTmSource(e.target.value)}
                  className="w-1/2 px-3 py-1.5 rounded-xl bg-sky-50 text-xs"
                />
                <input
                  placeholder="MY translation"
                  value={tmTarget}
                  onChange={(e) => setTmTarget(e.target.value)}
                  className="w-1/2 px-3 py-1.5 rounded-xl bg-pink-50 text-xs"
                />
                <button onClick={addTranslationMemory} className="px-3 py-1.5 rounded-xl bg-pink-400 text-white text-xs">+</button>
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1 text-xs">
                {tmList.map((m) => (
                  <div key={m.id} className="px-2.5 py-1.5 rounded-lg bg-slate-50 truncate">
                    {m.source_sentence} ⇒ {m.translated_sentence}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-3xl bg-white/80 border border-sky-100">
              <h4 className="font-bold text-sm text-slate-700 mb-2">🕒 Version History</h4>
              <div className="max-h-44 overflow-y-auto space-y-1.5 text-xs">
                {versions.map((v) => (
                  <div key={v.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-sky-50/60">
                    <span>{v.version_label}</span>
                    <button
                      onClick={() => setTranslatedText(v.translated_text)}
                      className="text-[#00c4cc] font-semibold hover:underline"
                    >
                      Restore
                    </button>
                  </div>
                ))}
                {versions.length === 0 && <p className="text-slate-400">Version မှတ်တမ်း မရှိသေးပါ။</p>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
