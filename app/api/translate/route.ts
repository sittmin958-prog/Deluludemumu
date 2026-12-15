import { NextResponse } from 'next/server';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const text = body.text || body.sourceText || body.content || '';
    const apiKey = (body.apiKey || body.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
    const termLocks = body.termLocks || [];
    const translationMemory = body.translationMemory || [];
    const contextSummary = body.contextSummary || '';

    if (!text.trim()) {
      return NextResponse.json({ error: 'ဘာသာပြန်ရန် စာသား ထည့်သွင်းပေးပါ။' }, { status: 400 });
    }

    if (!apiKey) {
      return NextResponse.json({ error: 'Gemini API Key မတွေ့ပါ။ Settings ထဲတွင် API Key အရင်ထည့်ပြီး Save လုပ်ပါ။' }, { status: 400 });
    }

    const glossaryText = Array.isArray(termLocks) && termLocks.length > 0
      ? `\n[MANDATORY LOCKED TERMS - Use these exact Burmese translations]:\n` +
        termLocks.map((t: any) => `- "${t.source_term}" -> "${t.target_term}"`).join('\n')
      : '';

    const tmText = Array.isArray(translationMemory) && translationMemory.length > 0
      ? `\n[TRANSLATION MEMORY]:\n` +
        translationMemory.slice(0, 15).map((m: any) => `- "${m.source_text}" -> "${m.target_text}"`).join('\n')
      : '';

    const contextText = contextSummary
      ? `\n[STORY CONTEXT]:\n${contextSummary}`
      : '';

    const systemPrompt = `You are an expert literary translator translating English novels into natural, expressive, novel-grade Burmese (မြန်မာဘာသာ).
Rules:
1. Preserve paragraph breaks, dialogue formatting, emotional tone, and narrative flow.
2. Strictly follow all LOCKED TERMS provided below.
3. Output ONLY the translated Burmese text. Do not include explanations, notes, or original English text.${glossaryText}${tmText}${contextText}`;

    // Step 1: Query Google API to see which models this API key actually has access to
    let candidateModels: string[] = [];
    try {
      const listRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
      );
      if (listRes.ok) {
        const listData = await listRes.json();
        const available = (listData.models || [])
          .filter((m: any) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
          .map((m: any) => m.name.replace('models/', ''));

        // Prioritize flash / lite / pro text models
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
        // Add any remaining gemini models returned by the key
        for (const m of available) {
          if (m.includes('gemini') && !m.includes('image') && !m.includes('tts') && !m.includes('embedding') && !candidateModels.includes(m)) {
            candidateModels.push(m);
          }
        }
      }
    } catch {
      // Fallback if ListModels fails
    }

    if (candidateModels.length === 0) {
      candidateModels = [
        'gemini-2.0-flash',
        'gemini-2.0-flash-lite',
        'gemini-1.5-flash',
        'gemini-1.5-flash-latest',
        'gemini-2.5-flash-lite',
      ];
    }

    let translatedText = '';
    let lastError = '';

    for (const model of candidateModels) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: `${systemPrompt}\n\nTranslate the following text into Burmese:\n\n${text}` }]
            }
          ],
          generationConfig: {
            temperature: 0.35,
          }
        })
      });

      const data = await response.json();

      if (response.ok && data?.candidates?.[0]?.content?.parts?.[0]?.text) {
        translatedText = data.candidates[0].content.parts[0].text.trim();
        break;
      } else {
        lastError = `[${model}] ${data?.error?.message || `HTTP ${response.status}`}`;
      }
    }

    if (!translatedText) {
      return NextResponse.json(
        { error: `Gemini API Error: ${lastError}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      translatedText,
      translation: translatedText,
      result: translatedText,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Server translation error occurred.' },
      { status: 500 }
    );
  }
}
