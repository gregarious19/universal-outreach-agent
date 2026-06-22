# Universal Outreach Agent 🚀

An autonomous, multi-LLM powered agent that discovers target organizations from the web, scrapes their decision-makers' contact information, and dispatches hyper-personalized cold outreach emails.

![Universal Outreach Agent](https://img.shields.io/badge/Status-Active-brightgreen) ![React](https://img.shields.io/badge/Frontend-React%20%2B%20Vite-blue) ![Node.js](https://img.shields.io/badge/Backend-Node.js%20%2B%20Express-green)

## 🧠 How It Works

The agent completely automates the networking pipeline:
1. **Target Generation:** Uses your selected LLM (OpenAI, Anthropic, or Google Gemini) to identify a list of ideal target websites based on your custom prompt.
2. **Deep Web Crawling:** The backend worker queues the seed domains, recursively crawls their pages, and uses RegEx heuristics to extract valid emails and POCs.
3. **AI Prompt Engineering:** Auto-generates sophisticated system prompts based on your high-level "Task Goal".
4. **Draft & Dispatch:** Passes your pitch deck (PDF), value proposition, and the discovered leads back to the LLM to write highly personalized cold emails, which are then dispatched via **Resend**.

### 🔄 Architecture & Workflow

```mermaid
graph TD
    User([User]) --> |1. Provides Context & Goal| UI[React Dashboard]
    UI --> |2. Generate Prompts| LLM{LLM Provider<br/>OpenAI / Claude / Gemini}
    LLM -.-> |3. Returns System Prompts| UI
    
    UI --> |4. Start Agent| CrawlerAPI[/api/crawl/stream]
    CrawlerAPI --> |5. Identify Domains| LLM
    LLM -.-> |6. Seed URLs| Crawler[Backend Web Crawler]
    
    Crawler --> |7. Scrape & Extract Emails| Target1(Company Site A)
    Crawler --> |7. Scrape & Extract Emails| Target2(Company Site B)
    Crawler -.-> |8. Stream Results (SSE)| UI
    
    UI --> |9. Approve Targets & Draft| DraftAPI[/api/draft]
    DraftAPI --> |10. Generate Emails| LLM
    LLM -.-> |11. Personalized Drafts| UI
    
    UI --> |12. Review & Send| SendAPI[/api/send]
    SendAPI --> |13. Attach Base64 PDF| Resend[Resend Email API]
    Resend -.-> |14. Deliver| Inbox([Target Inbox])
```

## 🛠 Prerequisites

- **Node.js** (v18.0 or higher)
- **NPM** or **Yarn**
- An API Key from at least one LLM Provider:
  - [OpenAI](https://platform.openai.com/)
  - [Anthropic](https://console.anthropic.com/)
  - [Google Gemini](https://aistudio.google.com/)
- A [Resend](https://resend.com/) API Key and a **Verified Sender Domain**.

---

## 💻 Local Development Setup

The project is split into a frontend (`client`) and a backend (`server`). You need to run both concurrently.

### 1. Backend Setup

```bash
cd server
npm install

# Start the Express server (runs on port 3001)
npm start
```

### 2. Frontend Setup

In a new terminal window:

```bash
cd client
npm install

# Start the Vite development server (runs on port 5173)
npm run dev
```

Visit `http://localhost:5173` in your browser. Enter your API keys directly into the UI to begin!

---

## 🚀 Deployment Guide

To deploy this application to production, you must deploy the frontend and backend separately.

### Deploying the Backend (Render / Heroku / Railway)
1. Set the `Build Command` to `npm install` inside the `server/` directory.
2. Set the `Start Command` to `node index.js`.
3. The backend relies on Server-Sent Events (SSE) for streaming crawler logs. Ensure your hosting provider does not heavily buffer or timeout HTTP streaming connections.
4. Note your deployed backend URL (e.g., `https://my-outreach-api.onrender.com`).

### Deploying the Frontend (Vercel / Netlify)
1. Before deploying, you must update the API URLs in the React app. 
2. Open `client/src/App.jsx` and replace all instances of `http://localhost:3001` with your deployed backend URL.
3. Push to GitHub and import the repository into Vercel/Netlify.
4. Set the Root Directory to `client`.
5. Framework preset should be `Vite`.

## ⚠️ Important Considerations
- **Rate Limits:** The web crawler makes rapid concurrent requests. It may be blocked by anti-bot protections (like Cloudflare) on certain websites.
- **Resend Sandboxing:** If your Resend account domain is not verified, you can *only* send emails to your own registered email address. Ensure your domain DNS records are properly configured in Resend for full outreach capabilities.
