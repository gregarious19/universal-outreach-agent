import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';

/**
 * Unified wrapper for LLM calls across multiple providers.
 */
export async function generateContent({ provider, model, apiKey, prompt, systemPrompt }) {
  if (!apiKey) {
    throw new Error(`API Key is required for provider: ${provider}`);
  }

  try {
    if (provider === 'google') {
      const ai = new GoogleGenAI({ apiKey });
      const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;
      
      const response = await ai.models.generateContent({
        model: model || 'gemini-2.5-flash',
        contents: fullPrompt,
      });
      
      return typeof response.text === 'function' ? response.text() : response.text;
    }
    
    else if (provider === 'openai') {
      const openai = new OpenAI({ apiKey });
      const messages = [];
      if (systemPrompt) {
        messages.push({ role: 'system', content: systemPrompt });
      }
      messages.push({ role: 'user', content: prompt });
      
      const response = await openai.chat.completions.create({
        model: model || 'gpt-4o',
        messages: messages,
      });
      
      return response.choices[0].message.content;
    }
    
    else if (provider === 'anthropic') {
      const anthropic = new Anthropic({ apiKey });
      
      const options = {
        model: model || 'claude-3-5-sonnet-20240620',
        max_tokens: 4096,
        messages: [{ role: 'user', content: prompt }]
      };
      
      if (systemPrompt) {
        options.system = systemPrompt;
      }
      
      const response = await anthropic.messages.create(options);
      
      return response.content[0].text;
    }
    
    else {
      throw new Error(`Unsupported provider: ${provider}`);
    }
  } catch (error) {
    console.error(`LLM Error (${provider}):`, error);
    throw new Error(`${provider} AI generation failed: ${error.message}`);
  }
}
