/**
 * Multi-provider AI Brain supporting FREE tiers & local LLMs:
 * - gemini: Google AI Studio free tier (https://aistudio.google.com/apikey)
 * - groq: Groq free tier (https://console.groq.com/keys)
 * - openrouter: OpenRouter :free models (https://openrouter.ai/keys)
 * - ollama: Local 100% free Apple Silicon LLMs (http://127.0.0.1:11434)
 * - openai / anthropic / custom OpenAI-compatible endpoints
 */

import { emitLog } from './runners.js';

export const AI_PROVIDERS = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini (무료 API 티어 추천)',
    freeTier: true,
    signupUrl: 'https://aistudio.google.com/apikey',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
    note: '구글 계정만 있으면 카드 등록 없이 무료 API 키 발급 가능 (한국어 대본·윤문 품질 최고)',
  },
  groq: {
    id: 'groq',
    name: 'Groq (초고속 무료 API 티어)',
    freeTier: true,
    signupUrl: 'https://console.groq.com/keys',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'qwen/qwen3-32b', 'llama-3.1-8b-instant'],
    baseUrl: 'https://api.groq.com/openai/v1',
    note: '무료 티어 제공 · 응답 속도가 매우 빠름',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter (:free 무료 모델)',
    freeTier: true,
    signupUrl: 'https://openrouter.ai/keys',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    models: [
      'meta-llama/llama-3.3-70b-instruct:free',
      'deepseek/deepseek-chat-v3-0324:free',
      'google/gemma-3-27b-it:free',
    ],
    baseUrl: 'https://openrouter.ai/api/v1',
    note: '끝에 :free 가 붙은 오픈소스 모델들을 무료 API로 호출 가능',
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama (내 맥 로컬 · 완전 무료 무제한)',
    freeTier: true,
    signupUrl: 'https://ollama.com/download',
    defaultModel: 'qwen2.5:7b',
    models: ['qwen2.5:14b', 'qwen2.5:7b', 'gemma3:12b', 'gemma3:4b', 'llama3.2'],
    baseUrl: 'http://127.0.0.1:11434',
    note: 'API 키 불필요 · 집 맥(Apple Silicon)에서 0원으로 무제한 실행',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI API',
    freeTier: false,
    signupUrl: 'https://platform.openai.com/api-keys',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1'],
    baseUrl: 'https://api.openai.com/v1',
    note: '별도 OpenAI API 크레딧 필요 (ChatGPT Plus 웹 구독과는 별개)',
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic Claude API',
    freeTier: false,
    signupUrl: 'https://console.anthropic.com/',
    defaultModel: 'claude-3-5-haiku-latest',
    models: ['claude-3-5-haiku-latest', 'claude-sonnet-4-20250514'],
    baseUrl: 'https://api.anthropic.com/v1',
    note: '별도 Claude API 크레딧 필요 (Claude Pro 웹 구독과는 별개)',
  },
};

export async function listOllamaModels(baseUrl = 'http://127.0.0.1:11434') {
  const clean = baseUrl.replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${clean}/api/tags`, { signal: controller.signal });
    if (!res.ok) return { reachable: false, models: [] };
    const data = await res.json();
    const models = (data.models || []).map((m) => m.name).filter(Boolean);
    return { reachable: true, models };
  } catch {
    return { reachable: false, models: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function callAiCompletion({
  provider = 'gemini',
  apiKey = '',
  model = '',
  baseUrl = '',
  systemPrompt = '',
  userPrompt = '',
  temperature = 0.7,
}) {
  const spec = AI_PROVIDERS[provider] || AI_PROVIDERS.gemini;
  const chosenModel = model?.trim() || spec.defaultModel;
  emitLog('ai-brain', `호출: ${provider} / ${chosenModel}`, 'cmd');

  if (provider === 'gemini') {
    if (!apiKey) {
      throw new Error('Google Gemini 무료 API 키를 먼저 입력하세요 (aistudio.google.com/apikey).');
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature },
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error?.message || `Gemini API 오류 (${res.status})`);
    }
    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';
    if (!text) throw new Error('Gemini 응답이 비어 있습니다.');
    emitLog('ai-brain', `Gemini 응답 완료 (${text.length}자)`, 'success');
    return text;
  }

  if (provider === 'ollama') {
    const cleanBase = (baseUrl || spec.baseUrl).replace(/\/+$/, '');
    const res = await fetch(`${cleanBase}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: chosenModel,
        stream: false,
        options: { temperature },
        messages: [
          ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Ollama 호출 실패 (${res.status}). 집 맥에 Ollama가 실행 중인지 확인하세요.`);
    }
    const text = data.message?.content?.trim() || '';
    if (!text) throw new Error('Ollama 응답이 비어 있습니다.');
    emitLog('ai-brain', `Ollama 응답 완료 (${text.length}자)`, 'success');
    return text;
  }

  if (provider === 'anthropic') {
    if (!apiKey) throw new Error('Anthropic API 키를 입력하세요.');
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: chosenModel,
        max_tokens: 2048,
        temperature,
        ...(systemPrompt ? { system: systemPrompt } : {}),
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error?.message || `Claude API 오류 (${res.status})`);
    }
    const text = (data.content || []).map((c) => c.text || '').join('').trim();
    emitLog('ai-brain', `Claude 응답 완료 (${text.length}자)`, 'success');
    return text;
  }

  // OpenAI-compatible (groq, openrouter, openai, custom)
  if (!apiKey) {
    throw new Error(`${spec.name} API 키를 먼저 입력하세요.`);
  }
  const cleanBase = (baseUrl || spec.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'http://localhost:3847';
    headers['X-Title'] = 'Creator OS';
  }
  const res = await fetch(`${cleanBase}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: chosenModel,
      temperature,
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error?.message || `${spec.name} API 오류 (${res.status})`);
  }
  const text = data.choices?.[0]?.message?.content?.trim() || '';
  if (!text) throw new Error(`${spec.name} 응답이 비어 있습니다.`);
  emitLog('ai-brain', `${provider} 응답 완료 (${text.length}자)`, 'success');
  return text;
}

export function cleanScriptOutput(raw) {
  return String(raw || '')
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/```/g, '')
    .split(/\n+/)
    .map((line) =>
      line
        .trim()
        .replace(/^[-*•]\s*/, '')
        .replace(/^\d+[.)]\s*/, '')
        .replace(/^\[.*?\]\s*/, '')
        .trim()
    )
    .filter((line) => line.length >= 2)
    .join('\n');
}
