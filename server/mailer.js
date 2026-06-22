import { generateContent } from './llmService.js';
import { Resend } from 'resend';

export async function draftEmail({ provider, model, apiKey, emailPrompt, outreachContext, target }) {
  if (!apiKey) throw new Error("API Key is required to draft emails.");
  if (!emailPrompt) throw new Error("Email generation prompt is required.");
  
  const systemPrompt = `You are an expert outreach strategist writing a highly persuasive, concise cold email.

YOUR OUTREACH CONTEXT:
- Core Message / Value Prop: ${outreachContext.description}
- Relevant File Attached: ${outreachContext.deckName || 'None'}
- Relevant Link: ${outreachContext.videoUrl || 'None'}
- Sender Name: ${outreachContext.senderName}

TARGET RECIPIENT:
- Organization: ${target.organization}
- Point of Contact (POC): ${target.pocName}

USER INSTRUCTIONS FOR THIS EMAIL:
${emailPrompt}

CRITICAL INSTRUCTION:
Return ONLY a valid JSON object. Do not use markdown blocks or backticks.
Format strictly like this:
{
  "subject": "Compelling subject line",
  "body": "The plain text body of the email. Use standard line breaks."
}`;

  try {
    const text = await generateContent({
      provider,
      model,
      apiKey,
      systemPrompt,
      prompt: `Write the email to ${target.pocName} at ${target.organization}.`
    });
    
    const cleanText = text.trim().replace(/^```json\n?/, '').replace(/^```\n?/, '').replace(/\n?```$/, '');
    return JSON.parse(cleanText);
  } catch (error) {
    console.error("Drafting error:", error);
    throw new Error(`Failed to draft email: ${error.message}`);
  }
}

export async function sendEmail({ resendApiKey, senderEmail, senderName, targetEmail, subject, body, attachmentData, attachmentName }) {
  if (!resendApiKey) throw new Error("Resend API Key is required.");
  
  const resend = new Resend(resendApiKey);
  
  const payload = {
    from: `${senderName} <${senderEmail}>`,
    to: targetEmail,
    subject: subject,
    text: body,
  };
  
  if (attachmentData && attachmentName) {
    const base64Content = attachmentData.includes('base64,') 
      ? attachmentData.split('base64,')[1] 
      : attachmentData;
      
    payload.attachments = [
      {
        filename: attachmentName,
        content: Buffer.from(base64Content, 'base64'),
      }
    ];
  }

  try {
    const { data, error } = await resend.emails.send(payload);
    
    if (error) {
      throw new Error(error.message);
    }
    
    return data;
  } catch (error) {
    throw new Error(`Resend failed: ${error.message}`);
  }
}
