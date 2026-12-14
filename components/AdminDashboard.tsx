'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function AdminDashboard({ session }: any) {
  const [customerEmail, setCustomerEmail] = useState('');
  const [generatedCreds, setGeneratedCreds] = useState<{ email: string; password: string } | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [allNovels, setAllNovels] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { fetchAdminData(); }, []);

  async function fetchAdminData() {
    const [{ data: u }, { data: n }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('novels').select('*, profiles(email)').order('created_at', { ascending: false }),
    ]);
    setUsers(u || []);
    setAllNovels(n || []);
  }

  async function callAdminApi(payload: any) {
    setLoading(true);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await fetchAdminData();
      return data;
    } catch (err: any) {
      alert(err.message);
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerateAccount(e: React.FormEvent) {
    e.preventDefault();
    const res = await callAdminApi({ action: 'create_customer', email: customerEmail });
    if (res?.success) {
      setGeneratedCreds({ email: res.email, password: res.password });
      setCustomerEmail('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-3xl bg-white/85 border border-pink-100 shadow-sm">
        <h2 className="text-lg font-bold text-slate-700 mb-1">Customer Account ဖွင့်ပေးရန် (Gmail → Password Generate)</h2>
        <p className="text-xs text-slate-400 mb-4">
          Customer ပို့ပေးသော Gmail ကို ရိုက်ထည့်ပြီး Password Generate လုပ်ကာ Social DM မှ ပြန်ပို့ပေးပါ
        </p>

        <form onSubmit={handleGenerateAccount} className="flex flex-wrap gap-3 max-w-xl">
          <input
            type="email"
            required
            placeholder="customer@gmail.com"
            value={customerEmail}
            onChange={(e) => setCustomerEmail(e.target.value)}
            className="flex-1 px-4 py-2.5 rounded-2xl bg-sky-50 border border-sky-100 text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-[#00c4cc] to-pink-400 text-white text-sm font-semibold shadow"
          >
            Generate Password
          </button>
        </form>

        {generatedCreds && (
          <div className="mt-4 p-4 rounded-2xl bg-cyan-50/70 border border-cyan-200 max-w-xl">
            <div className="text-xs font-bold text-[#00c4cc] mb-1">✅ Account ဖွင့်ပြီးပါပြီ (DM မှ ပို့ပေးရန် Copy ယူပါ)-</div>
            <div className="text-sm font-mono bg-white p-3 rounded-xl border border-cyan-100 select-all">
              Email: {generatedCreds.email} <br />
              Password: {generatedCreds.password}
            </div>
          </div>
        )}
      </div>

      <div className="p-6 rounded-3xl bg-white/85 border border-cyan-100 shadow-sm overflow-x-auto">
        <h3 className="text-lg font-bold text-slate-700 mb-4">Customer Accounts ထိန်းချုပ်ရန်</h3>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-slate-400 text-xs">
              <th className="pb-2">Email</th>
              <th className="pb-2">Novels (သုံးပြီး/ခွင့်ပြု)</th>
              <th className="pb-2">Status</th>
              <th className="pb-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.filter((u) => u.role !== 'admin').map((u) => (
              <tr key={u.id}>
                <td className="py-3 font-medium">{u.email}</td>
                <td className="py-3">{u.novels_created} / {u.novel_quota} ပုဒ်</td>
                <td className="py-3">
                  <span className={`px-2.5 py-0.5 rounded-full text-xs ${
                    u.status === 'active' ? 'bg-cyan-50 text-[#00c4cc]' : 'bg-red-50 text-red-500'
                  }`}>
                    {u.status}
                  </span>
                </td>
                <td className="py-3 flex flex-wrap gap-1.5">
                  <button
                    onClick={() => callAdminApi({ action: 'add_quota', targetUserId: u.id, addAmount: 5 })}
                    className="px-3 py-1 rounded-full text-xs bg-sky-100 text-sky-700 hover:bg-sky-200"
                  >
                    +5 ပုဒ် ထပ်တိုး
                  </button>
                  <button
                    onClick={() => callAdminApi({ action: 'update_user_status', targetUserId: u.id, status: 'active' })}
                    className="px-3 py-1 rounded-full text-xs bg-emerald-50 text-emerald-600"
                  >
                    Active
                  </button>
                  <button
                    onClick={() => callAdminApi({ action: 'update_user_status', targetUserId: u.id, status: 'closed' })}
                    className="px-3 py-1 rounded-full text-xs bg-amber-50 text-amber-600"
                  >
                    Close
                  </button>
                  <button
                    onClick={() => callAdminApi({ action: 'update_user_status', targetUserId: u.id, status: 'banned' })}
                    className="px-3 py-1 rounded-full text-xs bg-red-50 text-red-600"
                  >
                    Ban
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="p-6 rounded-3xl bg-white/85 border border-pink-100 shadow-sm overflow-x-auto">
        <h3 className="text-lg font-bold text-slate-700 mb-4">ဝတ္ထုအားလုံး စီမံခန့်ခွဲရန် (Public & Private)</h3>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-slate-400 text-xs">
              <th className="pb-2">Novel Title</th>
              <th className="pb-2">Author</th>
              <th className="pb-2">Visibility</th>
              <th className="pb-2">Admin Control</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {allNovels.map((n) => (
              <tr key={n.id}>
                <td className="py-3 font-medium">{n.title}</td>
                <td className="py-3 text-xs text-slate-500">{n.profiles?.email}</td>
                <td className="py-3 text-xs">
                  {n.visibility} {n.admin_hidden ? '(Admin Hidden)' : ''}
                </td>
                <td className="py-3">
                  <button
                    onClick={() => callAdminApi({ action: 'toggle_novel_visibility', novelId: n.id, adminHidden: !n.admin_hidden })}
                    className={`px-3 py-1 rounded-full text-xs ${
                      n.admin_hidden ? 'bg-[#00c4cc] text-white' : 'bg-pink-50 text-pink-600'
                    }`}
                  >
                    {n.admin_hidden ? 'Public Again (ပြန်ဖွင့်မည်)' : 'Hide Novel (ပိတ်မည်)'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
