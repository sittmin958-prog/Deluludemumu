import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const maxDuration = 60;

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function chunkTextSmartly(text: string, maxChars = 10000): string[] {
  const paragraphs = text.split(/\n+/);
  const chunks: string[] = [];
  let currentChunk = '';

  for (const para of paragraphs) {
    if ((currentChunk + '\n\n' + para).length > maxChars && currentChunk.length > 0) {
      chunks.push(currentChunk.trim());
      currentChunk = para;
    } else {
      currentChunk += (currentChunk ? '\n\n' : '') + para;
    }
  }
  if (currentChunk.trim()) chunks.push(currentChunk.trim());
  return chunks;
}

async function getAvailableGeminiModels(apiKey: string): Promise<string[]> {
  const candidateModels: string[] = [];
  try {
    const listRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (listRes.ok) {
      const listData = await listRes.json();
      const available = (listData.models || [])
        .filter(
          (m: any) =>
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes('generateContent')
        )
        .map((m: any) => m.name.replace('models/', ''));

      const preferredOrder = [
        'gemini-2.0-flash',
        'gemini-2.0-flash-lite',
        'gemini-2.5-flash-lite',
        'gemini-2.5-flash',
        'gemini-1.5-flash',
        'gemini-1.5-flash-latest',
        'gemini-1.5-flash-8b',
        'gemini-1.5-pro',
        'gemini-pro',
      ];

      for (const pref of preferredOrder) {
        if (available.includes(pref)) candidateModels.push(pref);
      }
      for (const m of available) {
        if (
          m.includes('gemini') &&
          !m.includes('image') &&
          !m.includes('tts') &&
          !m.includes('embedding') &&
          !candidateModels.includes(m)
        ) {
          candidateModels.push(m);
        }
      }
    }
  } catch {
    // Ignore list errors and use fallback list below
  }

  if (candidateModels.length === 0) {
    return [
      'gemini-2.0-flash',
      'gemini-2.0-flash-lite',
      'gemini-1.5-flash',
      'gemini-1.5-flash-latest',
      'gemini-2.5-flash-lite',
    ];
  }

  return candidateModels;
}

async function callGeminiWithFallback(apiKey: string, prompt: string, models: string[]) {
  let lastError = 'Unknown Gemini API error';

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.35 },
          }),
        }
      );

      const data = await res.json();

      if (res.ok && data?.candidates?.[0]?.content?.parts?.[0]?.text) {
        return data.candidates[0].content.parts[0].text.trim();
      }

      lastError = `[${model}] ${data?.error?.message || `HTTP ${res.status}`}`;

      if (res.status === 429 || res.status === 503) {
        await new Promise((r) => setTimeout(r, 2500));
        continue;
      }
      break;
    }
  }

  throw new Error(`Gemini API Error: ${lastError}`);
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const sourceText = (body.sourceText || body.text || body.content || '').trim();
    const novelId = body.novelId;
    const chapterId = body.chapterId;

    if (!sourceText) {
      return NextResponse.json({ error: 'ဘာသာပြန်ရန် စာသား ထည့်သွင်းပေးပါ။' }, { status: 400 });
    }

    let apiKey = (body.apiKey || body.geminiApiKey || '').trim();
    let userId: string | null = null;

    // 1. Check Auth Header & Profile API Key if logged in
    const authHeader = req.headers.get('Authorization');
    if (authHeader) {
      const token = authHeader.replace('Bearer ', '').trim();
      const { data: { user } } = await supabaseAdmin.auth.getUser(token);
      if (user) {
        userId = user.id;
        const { data: profile } = await supabaseAdmin
          .from('profiles')
          .select('gemini_api_key, status')
          .eq('id', user.id)
          .single();

        if (profile?.status && profile.status !== 'active') {
          return NextResponse.json({ error: 'Account ပိတ်ထားပါသည်' }, { status: 403 });
        }
        if (profile?.gemini_api_key) {
          apiKey = profile.gemini_api_key.trim();
        }
      }
    }

    if (!apiKey) {
      apiKey = (process.env.GEMINI_API_KEY || '').trim();
    }

    if (!apiKey) {
      return NextResponse.json(
        { error: 'ကိုယ်ပိုင် Gemini API Key အရင်ထည့်ပြီး Save လုပ်ပါ။' },
        { status: 400 }
      );
    }

    // 2. Fetch Novel Context, Locked Terms, and Translation Memory if novelId exists
    let runningContext = body.contextSummary || '';
    let locks = body.termLocks || [];
    let tm = body.translationMemory || [];

    if (novelId) {
      const [{ data: novel }, { data: dbLocks }, { data: dbTm }] = await Promise.all([
        supabaseAdmin.from('novels').select('context_memory').eq('id', novelId).single(),
        supabaseAdmin.from('term_locks').select('source_term, target_term').eq('novel_id', novelId),
        supabaseAdmin.from('translation_memory').select('*').eq('novel_id', novelId).limit(30),
      ]);

      if (novel?.context_memory) runningContext = novel.context_memory;
      if (dbLocks && dbLocks.length > 0) locks = dbLocks;
      if (dbTm && dbTm.length > 0) tm = dbTm;
    }

    const lockRules = (locks || [])
      .map((l: any) => `- "${l.source_term}" -> "${l.target_term}"`)
      .join('\n');

    const tmRules = (tm || [])
      .map((t: any) => `- EN: "${t.source_sentence || t.source_text}" => MY: "${t.translated_sentence || t.target_text}"`)
      .join('\n');

    // 3. Auto-detect working Gemini models for this API key
    const workingModels = await getAvailableGeminiModels(apiKey);

    // 4. Chunk & Translate
    const chunks = chunkTextSmartly(sourceText, 10000);
    let fullTranslation = '';

    for (let i = 0; i < chunks.length; i++) {
      const prompt = `You are an expert English-to-Burmese literary novel translator.
Translate the following English story segment into natural, emotionally resonant Burmese prose.

STRICT RULES:
1. LOCKED TERMS (Must use exact target terms provided):
${lockRules || 'None'}

2. TRANSLATION MEMORY (Maintain consistent phrasing):
${tmRules || 'None'}

3. STORY CONTEXT & PRONOUN CONSISTENCY:
${runningContext || 'Beginning of story.'}

4. Output ONLY the Burmese translation. Preserve paragraph breaks and dialogue formatting. Do NOT include explanations or untranslated English words unless specified in Locked Terms.

ENGLISH TEXT (Part ${i + 1} of ${chunks.length}):
${chunks[i]}`;

      const translatedChunk = await callGeminiWithFallback(apiKey, prompt, workingModels);
      fullTranslation += (fullTranslation ? '\n\n' : '') + translatedChunk;

      if (i < chunks.length - 1) {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }

    // 5. Update Context Memory & Save Chapter Version Snapshot if novelId/chapterId provided
    if (novelId && fullTranslation) {
      try {
        const summaryPrompt = `Summarize key character relationships, Burmese pronouns used, and major plot events in 3-4 concise bullet points for future chapter consistency:
Existing Context: ${runningContext}
New Excerpt: ${fullTranslation.slice(0, 4000)}`;

        const updatedContext = await callGeminiWithFallback(apiKey, summaryPrompt, workingModels);
        await supabaseAdmin.from('novels').update({ context_memory: updatedContext }).eq('id', novelId);
      } catch {
        // Ignore context summary failure so translation still succeeds
      }
    }

    if (chapterId && fullTranslation) {
      try {
        await supabaseAdmin.from('chapter_versions').insert({
          chapter_id: chapterId,
          version_note: `AI Translated (${new Date().toLocaleTimeString()})`,
          translated_content: fullTranslation,
        });
      } catch {
        // Ignore version history insert error if table column differs
      }
    }

    return NextResponse.json({
      success: true,
      translatedText: fullTranslation,
      translation: fullTranslation,
      chunksProcessed: chunks.length,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Translation failed' },
      { status: 500 }
    );
  }
}
