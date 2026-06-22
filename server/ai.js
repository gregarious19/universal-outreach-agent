import { generateContent } from './llmService.js';

export async function generateSeedUrls({ prompt, provider, model, apiKey }) {
  if (!apiKey) {
    throw new Error("API Key is required to use AI generation.");
  }
  
  if (!prompt) {
    throw new Error("A target generation prompt is required.");
  }

  const systemPrompt = `You are an expert web researcher acting as an autonomous agent.
Your task is to identify a list of targets (organizations and people) based on the user's instructions.
Do not artificially limit the number of results; return as many high-quality, relevant matches as you can find.

CRITICAL INSTRUCTION:
Return ONLY a valid JSON array of objects. Do not use markdown blocks or backticks.
You MUST format each object EXACTLY like this:
[
  {
    "organization": "Example Corp",
    "pocName": "Jane Smith",
    "url": "https://example.com"
  }
]`;

  try {
    const text = await generateContent({
      provider,
      model,
      apiKey,
      systemPrompt,
      prompt
    });
    
    // Clean up potential markdown blocks if the model ignored instructions
    const cleanText = text.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
    
    return JSON.parse(cleanText);
  } catch (error) {
    console.error("AI Generation failed:", error);
    throw new Error(`Failed to generate URLs from AI: ${error.message}`);
  }
}
