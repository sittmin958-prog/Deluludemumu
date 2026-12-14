import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function chunkTextSmartly(text: string, maxChars = 12000): string[] {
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

async function callGeminiWithFallback(apiKey: string, prompt: string) {
  const models = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'];
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.35 },
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      }
      if (res.status === 429 || res.status === 503) {
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }
      break;
    }
  }
  throw new Error('Gemini API ခေါ်ဆိုမှု မအောင်မြင်ပါ။ API Key သို့မဟုတ် Quota ကို စစ်ဆေးပါ။');
}

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const token = authHeader.replace('Bearer ', '');
    const { data: { user } } = await supabaseAdmin.auth.getUser(token);
    if (!user) return NextResponse.json({ error: 'Invalid session' }, { status: 401 });

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('gemini_api_key, status')
      .eq('id', user.id)
      .single();

    if (profile?.status !== 'active') return NextResponse.json({ error: 'Account ပိတ်ထားပါသည်' }, { status: 403 });
    if (!profile?.gemini_api_key) return NextResponse.json({ error: 'ကိုယ်ပိုင် Gemini API Key အရင်ထည့်ပါ' }, { status: 400 });

    const { novelId, chapterId, sourceText } = await req.json();

    const [{ data: novel }, { data: locks }, { data: tm }] = await Promise.all([
      supabaseAdmin.from('novels').select('context_memory').eq('id', novelId).single(),
      supabaseAdmin.from('term_locks').select('source_term, target_term').eq('novel_id', novelId),
      supabaseAdmin.from('translation_memory').select('source_sentence, translated_sentence').eq('novel_id', novelId).limit(30),
    ]);

    const lockRules = (locks || []).map((l) => `- "${l.source_term}" -> "${l.target_term}"`).join('\n');
    const tmRules = (tm || []).map((t) => `- EN: "${t.source_sentence}" => MY: "${t.translated_sentence}"`).join('\n');

    const chunks = chunkTextSmartly(sourceText, 12000);
    let fullTranslation = '';
    const runningContext = novel?.context_memory || '';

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

4. Output ONLY the Burmese translation. Do NOT include explanations or untranslated English words unless specified in Locked Terms.

ENGLISH TEXT (Part ${i + 1} of ${chunks.length}):
${chunks[i]}`;

      const translatedChunk = await callGeminiWithFallback(profile.gemini_api_key, prompt);
      fullTranslation += (fullTranslation ? '\n\n' : '') + translatedChunk.trim();

      if (i < chunks.length - 1) await new Promise((r) => setTimeout(r, 2000));
    }

    const summaryPrompt = `Summarize key character relationships, Burmese pronouns used, and major plot events in 3-4 concise bullet points for future chapter consistency:
Existing Context: ${runningContext}
New Excerpt: ${fullTranslation.slice(0, 4000)}`;

    const updatedContext = await callGeminiWithFallback(profile.gemini_api_key, summaryPrompt);
    await supabaseAdmin.from('novels').update({ context_memory: updatedContext }).eq('id', novelId);

    if (chapterId) {
      await supabaseAdmin.from('chapter_versions').insert({
        chapter_id: chapterId,
        version_label: `AI Translated (${new Date().toLocaleTimeString()})`,
        translated_text: fullTranslation,
      });
    }

    return NextResponse.json({ success: true, translatedText: fullTranslation, chunksProcessed: chunks.length });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Translation failed' }, { status: 500 });
  }
}
