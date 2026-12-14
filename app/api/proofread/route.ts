import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const token = authHeader.replace('Bearer ', '');
    const { data: { user } } = await supabaseAdmin.auth.getUser(token);
    if (!user) return NextResponse.json({ error: 'Invalid session' }, { status: 401 });

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('gemini_api_key')
      .eq('id', user.id)
      .single();

    const { action, novelId, chapterId, text, highlightedHtml } = await req.json();

    if (action === 'clean') {
      if (!highlightedHtml) return NextResponse.json({ error: 'စစ်ဆေးပြီးသား စာသား မရှိသေးပါ' }, { status: 400 });

      const cleanedText = highlightedHtml
        .replace(/<span[^>]*data-error="true"[^>]*>.*?<\/span>/gi, '')
        .replace(/<[^>]+>/g, '')
        .replace(/ {2,}/g, ' ')
        .trim();

      if (chapterId) {
        await supabaseAdmin.from('chapter_versions').insert({
          chapter_id: chapterId,
          version_label: 'Before Error Removal',
          translated_text: text,
        });
      }
      return NextResponse.json({ success: true, cleanedText });
    }

    if (!profile?.gemini_api_key) return NextResponse.json({ error: 'Gemini API Key ထည့်သွင်းပါ' }, { status: 400 });

    const { data: locks } = await supabaseAdmin.from('term_locks').select('target_term').eq('novel_id', novelId);
    const allowedForeignWords = (locks || []).map((l) => l.target_term);

    const proofreadPrompt = `You are a strict Burmese proofreader. Analyze the following Burmese text.
Identify ONLY:
1. Any foreign/English words NOT in this allowed list: [${allowedForeignWords.join(', ')}]
2. Clear Burmese spelling typos or corrupted characters.

Return the EXACT original text, wrapping ONLY those erroneous/unallowed foreign words in:
<span data-error="true" style="color: #ef4444; background-color: #fee2e2; font-weight: 600;">[word]</span>

Do NOT rewrite sentences or add comments.

TEXT TO CHECK:
${text}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=${profile.gemini_api_key}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: proofreadPrompt }] }],
          generationConfig: { temperature: 0.1 },
        }),
      }
    );

    const data = await res.json();
    let proofreadHtml = data.candidates?.[0]?.content?.parts?.[0]?.text || text;

    proofreadHtml = proofreadHtml.replace(/(?<!<[^>]*)\b([A-Za-z]{2,})\b(?![^<]*>)/g, (match: string) => {
      if (allowedForeignWords.some((w) => w.toLowerCase() === match.toLowerCase())) return match;
      return `<span data-error="true" style="color: #ef4444; background-color: #fee2e2; font-weight: 600;">${match}</span>`;
    });

    return NextResponse.json({ success: true, proofreadHtml });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Proofread failed' }, { status: 500 });
  }
}
