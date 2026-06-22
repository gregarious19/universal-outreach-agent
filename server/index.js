import express from 'express';
import cors from 'cors';
import { startCrawler } from './crawler.js';
import { generateSeedUrls } from './ai.js';
import { draftEmail, sendEmail } from './mailer.js';
import { generateContent } from './llmService.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
// Increase limit to handle base64 pitch deck uploads (up to 20mb)
app.use(express.json({ limit: '20mb' }));

// Auto-Generate Prompts Endpoint
app.post('/api/generate-prompts', async (req, res) => {
  const { provider, model, apiKey, taskGoal } = req.body;
  if (!apiKey || !taskGoal) return res.status(400).json({ error: "Missing required fields" });
  
  const prompt = `You are an expert AI Assistant setting up an automated outreach agent.
The user wants to achieve this goal: "${taskGoal}"

You need to generate two distinct system prompts for the agent to follow.
1. Target Identification Prompt: Instruct the agent on exactly WHO to look for and WHAT criteria makes a good target.
2. Email Draft Prompt: Instruct the agent on how to write the outreach email for this specific goal (tone, what to ask for, how to start, etc.).

Return the result exactly in this format without any other text or markdown:

===TARGET_PROMPT===
<Write the detailed target identification prompt here>

===EMAIL_PROMPT===
<Write the detailed email draft prompt here>`;

  try {
    const text = await generateContent({ provider, model, apiKey, prompt });
    
    const targetMatch = text.match(/===TARGET_PROMPT===([\s\S]*?)===EMAIL_PROMPT===/);
    const emailMatch = text.match(/===EMAIL_PROMPT===([\s\S]*)/);
    
    if (targetMatch && emailMatch) {
      res.json({
        targetPrompt: targetMatch[1].trim(),
        emailPrompt: emailMatch[1].trim()
      });
    } else {
      // Fallback if LLM deviates
      res.json({
        targetPrompt: "Find targets related to: " + taskGoal,
        emailPrompt: text.trim()
      });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Server-Sent Events endpoint for crawling
app.get('/api/crawl/stream', async (req, res) => {
  const { seedUrl, targetPrompt, apiKey, provider, model, keywords, maxPages } = req.query;
  
  if (!seedUrl && !targetPrompt) {
    return res.status(400).json({ error: 'seedUrl or aiQuery parameter is required' });
  }

  // Set headers for SSE
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });
  
  // Send an initial connected event
  res.write(`data: ${JSON.stringify({ type: 'connected', message: 'SSE Connection Established' })}\n\n`);

  const onLog = (message) => {
    res.write(`data: ${JSON.stringify({ type: 'log', message })}\n\n`);
  };

  const onResult = (result) => {
    res.write(`data: ${JSON.stringify({ type: 'result', data: result })}\n\n`);
  };

  const onAiSeedData = (data) => {
    res.write(`data: ${JSON.stringify({ type: 'ai_seed_data', data: data })}\n\n`);
  };

  const onFinish = () => {
    res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
    res.end();
  };

  try {
    if (targetPrompt && apiKey) {
      onLog(`Asking ${provider || 'AI'} (${model || 'default'}) to identify targets based on your prompt...`);
      let aiDataList = [];
      try {
        aiDataList = await generateSeedUrls({ prompt: targetPrompt, provider, model, apiKey });
        onLog(`AI identified ${aiDataList.length} targets! Initializing domain crawler...`);
        // Stream the initial table data to UI
        onAiSeedData(aiDataList);
      } catch (e) {
        onLog(`Failed to generate AI targets: ${e.message}`);
        onFinish();
        return;
      }
      
      // Execute targeted domain crawling
      startCrawler({
        aiDataList,
        keywords: keywords ? decodeURIComponent(keywords) : '',
        maxPages: parseInt(maxPages) || 10,
        onLog,
        onResult,
        onFinish
      });
      
    } else if (seedUrl) {
      // Execute broad domain crawling
      startCrawler({
        seedUrls: [decodeURIComponent(seedUrl)],
        keywords: keywords ? decodeURIComponent(keywords) : '',
        maxPages: parseInt(maxPages) || 10,
        onLog,
        onResult,
        onFinish
      });
    }
  } catch (error) {
    onLog(`Fatal Error: ${error.message}`);
    onFinish();
  }
  
  // Handle client disconnect
  req.on('close', () => {
    console.log('Client disconnected from SSE stream');
  });
});

// Draft Endpoint
app.post('/api/draft', async (req, res) => {
  const { provider, model, apiKey, emailPrompt, outreachContext, targets } = req.body;
  
  if (!apiKey || !outreachContext || !targets || !Array.isArray(targets) || !emailPrompt) {
    return res.status(400).json({ error: "Missing required fields" });
  }
  
  try {
    const drafts = [];
    // Draft in parallel for speed
    await Promise.all(targets.map(async (target) => {
      const draft = await draftEmail({
        provider,
        model,
        apiKey,
        emailPrompt,
        outreachContext,
        target
      });
      drafts.push({ target, draft });
    }));
    
    res.json({ drafts });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Send Endpoint
app.post('/api/send', async (req, res) => {
  const { resendApiKey, senderEmail, senderName, targetsWithDrafts, attachmentData, attachmentName } = req.body;
  
  if (!resendApiKey || !senderEmail || !targetsWithDrafts || !Array.isArray(targetsWithDrafts)) {
    return res.status(400).json({ error: "Missing required fields" });
  }
  
  try {
    const results = [];
    
    for (const item of targetsWithDrafts) {
      const { targetEmail, subject, body } = item;
      try {
        const data = await sendEmail({
          resendApiKey,
          senderEmail,
          senderName: senderName || 'Founder',
          targetEmail,
          subject,
          body,
          attachmentData,
          attachmentName
        });
        results.push({ email: targetEmail, success: true, id: data.id });
      } catch (err) {
        results.push({ email: targetEmail, success: false, error: err.message });
      }
    }
    
    res.json({ results });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`Agent backend running on http://localhost:${PORT}`);
});
