import { useState, useRef, useEffect } from 'react';
import { Play, Square, Loader2, Mail, ExternalLink, Activity, Terminal, BrainCircuit, Users, Send, CheckSquare, Square as SquareIcon, FileText, Check, AlertCircle, Wand2 } from 'lucide-react';
import './index.css';

function App() {
  const [mode, setMode] = useState('ai');
  
  // LLM State
  const [provider, setProvider] = useState('google'); // 'google', 'openai', 'anthropic'
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gemini-2.5-flash');
  
  // Scraper State
  const [seedUrl, setSeedUrl] = useState('https://en.wikipedia.org/wiki/Semiconductor');
  const [keywords, setKeywords] = useState('contact, team');
  const [maxPages, setMaxPages] = useState(100);
  
  // Outreach Context State
  const [productDescription, setProductDescription] = useState('We build AI-accelerated semiconductor chips for edge devices, 10x faster and 50% lower power.');
  const [videoUrl, setVideoUrl] = useState('');
  const [senderName, setSenderName] = useState('Jane Doe');
  const [senderEmail, setSenderEmail] = useState('');
  const [resendKey, setResendKey] = useState('');
  const [deckBase64, setDeckBase64] = useState(null);
  const [deckName, setDeckName] = useState('');
  
  // Prompt State
  const [taskGoal, setTaskGoal] = useState('Find Top 5 seed stage deeptech VCs in India and pitch my AI chip startup.');
  const [isGeneratingPrompts, setIsGeneratingPrompts] = useState(false);
  const [targetPrompt, setTargetPrompt] = useState('Find 5 specific seed stage deeptech venture capital firms in India. Identify a specific Partner or Managing Director at each firm as the point of contact.');
  const [emailPrompt, setEmailPrompt] = useState('Write a cold email to this specific POC. Start with just "Hi,". Keep it under 150 words. Be professional and pitch the startup directly. Mention the attached deck and video link if provided.');
  
  // Agent State
  const [isAgentRunning, setIsAgentRunning] = useState(false);
  const [results, setResults] = useState([]);
  const [aiTableData, setAiTableData] = useState([]); // [{firmName, pocName, url, emails: []}]
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');
  
  // Outreach State
  const [selectedEmails, setSelectedEmails] = useState(new Set());
  const [isDrafting, setIsDrafting] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [drafts, setDrafts] = useState([]);
  const [showDraftModal, setShowDraftModal] = useState(false);
  const [sendResults, setSendResults] = useState([]);
  
  const eventSourceRef = useRef(null);
  const logsEndRef = useRef(null);

  useEffect(() => {
    if (logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs]);

  // Provide sensible default model strings when provider changes
  useEffect(() => {
    if (provider === 'google') setModel('gemini-2.5-flash');
    if (provider === 'openai') setModel('gpt-4o');
    if (provider === 'anthropic') setModel('claude-3-5-sonnet-20240620');
  }, [provider]);

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setDeckName(file.name);
    
    const reader = new FileReader();
    reader.onload = (ev) => {
      setDeckBase64(ev.target.result);
    };
    reader.readAsDataURL(file);
  };

  const handleAutoGeneratePrompts = async () => {
    if (!apiKey) return alert("API Key is required to auto-generate prompts.");
    if (!taskGoal) return alert("Please specify your Task Goal first.");
    
    setIsGeneratingPrompts(true);
    try {
      const res = await fetch('http://localhost:3001/api/generate-prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, model, apiKey, taskGoal })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      
      setTargetPrompt(data.targetPrompt);
      setEmailPrompt(data.emailPrompt);
    } catch (err) {
      alert("Failed to generate prompts: " + err.message);
    } finally {
      setIsGeneratingPrompts(false);
    }
  };

  const startAgent = (e) => {
    e.preventDefault();
    if (mode === 'manual' && !seedUrl.trim()) return;
    if (mode === 'ai' && (!targetPrompt.trim() || !apiKey.trim())) return;

    setResults([]);
    setAiTableData([]);
    setLogs([]);
    setError('');
    setSelectedEmails(new Set());
    setIsAgentRunning(true);

    const url = new URL('http://localhost:3001/api/crawl/stream');
    
    if (mode === 'manual') {
      url.searchParams.append('seedUrl', encodeURIComponent(seedUrl));
    } else {
      url.searchParams.append('targetPrompt', encodeURIComponent(targetPrompt));
      url.searchParams.append('apiKey', apiKey);
      url.searchParams.append('provider', provider);
      url.searchParams.append('model', model);
    }
    
    if (keywords) url.searchParams.append('keywords', encodeURIComponent(keywords));
    url.searchParams.append('maxPages', maxPages.toString());

    eventSourceRef.current = new EventSource(url.toString());

    eventSourceRef.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        switch (data.type) {
          case 'connected':
          case 'log':
            setLogs(prev => [...prev, data.message]);
            break;
          case 'ai_seed_data':
            const tableInit = data.data.map(item => ({ ...item, emails: [] }));
            setAiTableData(tableInit);
            break;
          case 'result':
            if (mode === 'ai') {
              setAiTableData(prev => prev.map(row => {
                if (row.pocName === data.data.pocName && row.organization === data.data.firmName) { // Backwards compat with old firmName keys
                  const newEmails = Array.from(new Set([...row.emails, ...data.data.emails]));
                  return { ...row, emails: newEmails };
                }
                if (row.pocName === data.data.pocName && row.organization === data.data.organization) {
                  const newEmails = Array.from(new Set([...row.emails, ...data.data.emails]));
                  return { ...row, emails: newEmails };
                }
                return row;
              }));
            } else {
              setResults(prev => {
                const exists = prev.find(r => r.url === data.data.url);
                if (exists) return prev;
                return [...prev, data.data];
              });
            }
            break;
          case 'done':
            setIsAgentRunning(false);
            if (eventSourceRef.current) eventSourceRef.current.close();
            break;
          default:
            break;
        }
      } catch (err) {
        console.error("Error parsing SSE data", err);
      }
    };

    eventSourceRef.current.onerror = (err) => {
      console.error("SSE Error:", err);
      setError('Connection to agent lost. Backend might be down.');
      setIsAgentRunning(false);
      if (eventSourceRef.current) eventSourceRef.current.close();
    };
  };

  const stopAgent = () => {
    if (eventSourceRef.current) eventSourceRef.current.close();
    setIsAgentRunning(false);
    setLogs(prev => [...prev, ">> Agent stopped by user."]);
  };

  const toggleEmailSelection = (email) => {
    setSelectedEmails(prev => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  };

  const toggleAllEmails = () => {
    const allEmails = new Set();
    if (mode === 'ai') {
      aiTableData.forEach(row => row.emails.forEach(e => allEmails.add(e)));
    } else {
      results.forEach(row => row.emails.forEach(e => allEmails.add(e)));
    }
    
    if (selectedEmails.size === allEmails.size) {
      setSelectedEmails(new Set());
    } else {
      setSelectedEmails(allEmails);
    }
  };

  const handleDraftOutreach = async () => {
    if (selectedEmails.size === 0) return alert("Select at least one email to draft outreach for.");
    if (!apiKey) return alert("LLM API Key is required to draft emails.");
    if (!emailPrompt) return alert("Email Draft Prompt is required.");
    
    setIsDrafting(true);
    setSendResults([]);
    
    const targets = [];
    selectedEmails.forEach(email => {
      let contextFound = false;
      if (mode === 'ai') {
        aiTableData.forEach(row => {
          if (row.emails.includes(email)) {
            targets.push({ targetEmail: email, organization: row.organization || row.firmName, pocName: row.pocName });
            contextFound = true;
          }
        });
      }
      if (!contextFound && mode === 'manual') {
        results.forEach(row => {
          if (row.emails.includes(email)) {
            targets.push({ targetEmail: email, organization: row.title || 'Unknown Org', pocName: 'Recipient' });
          }
        });
      }
    });

    try {
      const res = await fetch('http://localhost:3001/api/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          model,
          apiKey,
          emailPrompt,
          outreachContext: {
            description: productDescription,
            deckName,
            videoUrl,
            senderName
          },
          targets
        })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      
      const formattedDrafts = data.drafts.map(d => ({
        targetEmail: d.target.targetEmail,
        organization: d.target.organization,
        pocName: d.target.pocName,
        subject: d.draft.subject,
        body: d.draft.body
      }));
      
      setDrafts(formattedDrafts);
      setShowDraftModal(true);
    } catch (err) {
      alert("Error drafting emails: " + err.message);
    } finally {
      setIsDrafting(false);
    }
  };
  
  const handleDraftChange = (index, field, value) => {
    const updated = [...drafts];
    updated[index][field] = value;
    setDrafts(updated);
  };

  const handleSendAll = async () => {
    if (!resendKey || !senderEmail) {
      return alert("Resend API Key and Verified Sender Email are required to send.");
    }
    
    setIsSending(true);
    try {
      const payload = {
        resendApiKey: resendKey,
        senderEmail,
        senderName,
        targetsWithDrafts: drafts,
        attachmentData: deckBase64,
        attachmentName: deckName
      };
      
      const res = await fetch('http://localhost:3001/api/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      
      setSendResults(data.results);
    } catch (err) {
      alert("Error sending emails: " + err.message);
    } finally {
      setIsSending(false);
    }
  };

  const totalEmailsExtracted = mode === 'ai' 
    ? aiTableData.reduce((acc, curr) => acc + curr.emails.length, 0)
    : results.reduce((acc, curr) => acc + curr.emails.length, 0);

  return (
    <div className="container" style={{ maxWidth: '1400px' }}>
      <header className="app-header">
        <h1 className="app-title">Universal Outreach Agent</h1>
        <p className="app-subtitle">
          Define any task. Discover targets automatically. Dispatch hyper-personalized AI emails.
        </p>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem', marginBottom: '2rem' }}>
        
        {/* Left Column: Context & LLM */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          
          <div className="glass-panel" style={{ padding: '1.5rem' }}>
            <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><BrainCircuit size={18} style={{color:'var(--accent-purple)'}}/> LLM Configuration</h3>
            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
              <div className="input-group" style={{ flex: 1 }}>
                <label>Provider</label>
                <select className="search-input" value={provider} onChange={(e) => setProvider(e.target.value)} disabled={isAgentRunning}>
                  <option value="google">Google (Gemini)</option>
                  <option value="openai">OpenAI (GPT)</option>
                  <option value="anthropic">Anthropic (Claude)</option>
                </select>
              </div>
              <div className="input-group" style={{ flex: 2 }}>
                <label>Model String</label>
                <input type="text" className="search-input" value={model} onChange={(e) => setModel(e.target.value)} disabled={isAgentRunning} />
              </div>
            </div>
            <div className="input-group">
              <label>API Key for Provider</label>
              <input type="password" className="search-input" value={apiKey} onChange={(e) => setApiKey(e.target.value)} disabled={isAgentRunning} placeholder={`Your ${provider} key`} />
            </div>
          </div>

          <div className="glass-panel" style={{ padding: '1.5rem' }}>
            <h3 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><FileText size={18} style={{color:'var(--accent-blue)'}}/> Outreach Context (Who are you?)</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group">
                <label>Core Message / Value Prop / Offer</label>
                <textarea className="search-input" style={{ minHeight: '60px', resize: 'vertical' }} value={productDescription} onChange={e => setProductDescription(e.target.value)} placeholder="What are you offering? Who are you?" />
              </div>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div className="input-group" style={{ flex: 1 }}>
                  <label>Relevant File (PDF max 20MB)</label>
                  <input type="file" accept=".pdf" className="search-input" style={{ padding: '0.5rem' }} onChange={handleFileUpload} />
                </div>
                <div className="input-group" style={{ flex: 1 }}>
                  <label>Relevant Link / Video URL</label>
                  <input type="url" className="search-input" value={videoUrl} onChange={e => setVideoUrl(e.target.value)} placeholder="https://..." />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div className="input-group" style={{ flex: 1 }}>
                  <label>Your Name (Sender)</label>
                  <input type="text" className="search-input" value={senderName} onChange={e => setSenderName(e.target.value)} />
                </div>
                <div className="input-group" style={{ flex: 1 }}>
                  <label>Verified Sender Email</label>
                  <input type="email" className="search-input" value={senderEmail} onChange={e => setSenderEmail(e.target.value)} placeholder="me@domain.com" />
                </div>
              </div>
              <div className="input-group">
                <label>Resend API Key</label>
                <input type="password" className="search-input" value={resendKey} onChange={e => setResendKey(e.target.value)} placeholder="re_..." />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Prompt & Execution */}
        <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Wand2 size={18} style={{color:'#10b981'}}/> Prompt Engineering</h3>
            <div style={{ display: 'flex', gap: '0.5rem', fontSize: '0.8rem' }}>
              <button onClick={() => setMode('manual')} style={{ background: mode === 'manual' ? 'rgba(255,255,255,0.1)' : 'transparent', border: 'none', color: 'white', padding: '0.3rem 0.6rem', borderRadius: '4px' }}>Manual Domain</button>
              <button onClick={() => setMode('ai')} style={{ background: mode === 'ai' ? 'rgba(16, 185, 129, 0.2)' : 'transparent', border: 'none', color: mode === 'ai' ? '#10b981' : 'white', padding: '0.3rem 0.6rem', borderRadius: '4px' }}>Autonomous AI</button>
            </div>
          </div>

          <form onSubmit={startAgent} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', flex: 1 }}>
            {mode === 'manual' ? (
              <div className="input-group">
                <label>Seed Domain URL to Crawl</label>
                <input type="url" className="search-input" value={seedUrl} onChange={(e) => setSeedUrl(e.target.value)} disabled={isAgentRunning} required />
              </div>
            ) : (
              <>
                <div style={{ background: 'rgba(0,0,0,0.2)', padding: '1rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div className="input-group" style={{ marginBottom: '1rem' }}>
                    <label>Task Goal (What are we trying to achieve?)</label>
                    <textarea className="search-input" style={{ minHeight: '40px', resize: 'vertical' }} value={taskGoal} onChange={(e) => setTaskGoal(e.target.value)} disabled={isAgentRunning} />
                  </div>
                  <button type="button" onClick={handleAutoGeneratePrompts} disabled={isGeneratingPrompts || isAgentRunning} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'transparent', color: '#10b981', border: '1px solid #10b981', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', fontSize: '0.85rem' }}>
                    {isGeneratingPrompts ? <Loader2 size={14} className="loading-spinner"/> : <Wand2 size={14} />} Auto-Generate System Prompts
                  </button>
                </div>

                <div className="input-group">
                  <label>1. Target Identification Prompt (Who to find)</label>
                  <textarea className="search-input" style={{ minHeight: '60px', resize: 'vertical', fontSize: '0.85rem' }} value={targetPrompt} onChange={(e) => setTargetPrompt(e.target.value)} disabled={isAgentRunning} required />
                </div>
                
                <div className="input-group">
                  <label>2. Email Draft Prompt (How to write the email)</label>
                  <textarea className="search-input" style={{ minHeight: '60px', resize: 'vertical', fontSize: '0.85rem' }} value={emailPrompt} onChange={(e) => setEmailPrompt(e.target.value)} disabled={isAgentRunning} required />
                </div>
              </>
            )}

            <div style={{ display: 'flex', gap: '1rem', marginTop: 'auto' }}>
              <div className="input-group" style={{ flex: 2 }}>
                <label>Crawler Target Keywords</label>
                <input type="text" className="search-input" value={keywords} onChange={(e) => setKeywords(e.target.value)} disabled={isAgentRunning} />
              </div>
              <div className="input-group" style={{ flex: 1 }}>
                <label>Max Pages per Site</label>
                <input type="number" className="search-input" value={maxPages} onChange={(e) => setMaxPages(Number(e.target.value))} disabled={isAgentRunning} />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
              {!isAgentRunning ? (
                <button type="submit" className="search-btn"><Play size={18} /> Deploy Agent</button>
              ) : (
                <button type="button" className="search-btn" onClick={stopAgent} style={{ background: '#ef4444' }}><Square size={18} /> Stop Agent</button>
              )}
            </div>
          </form>
        </div>
      </div>

      {error && <div style={{ color: '#ef4444', textAlign: 'center', marginBottom: '2rem' }}>{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '2rem' }}>
        {/* Logs Panel */}
        <div className="glass-panel" style={{ height: '600px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '1rem', borderBottom: 'var(--glass-border)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Terminal size={18} style={{ color: 'var(--accent-blue)' }} />
            <h3 style={{ fontSize: '1rem' }}>Agent Console</h3>
            {isAgentRunning && <Loader2 size={14} className="loading-spinner" style={{ marginLeft: 'auto' }} />}
          </div>
          <div style={{ flex: 1, padding: '1rem', overflowY: 'auto', overflowX: 'hidden', fontFamily: 'monospace', fontSize: '0.85rem', color: '#a3be8c', backgroundColor: 'rgba(0,0,0,0.5)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {logs.length === 0 ? <span style={{ color: 'var(--text-secondary)' }}>Awaiting deployment...</span> : logs.map((log, i) => <div key={i} style={{ marginBottom: '0.25rem', lineHeight: '1.4' }}>{log}</div>)}
            <div ref={logsEndRef} />
          </div>
        </div>

        {/* Results Panel */}
        <div className="glass-panel" style={{ height: '600px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '1rem', borderBottom: 'var(--glass-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Users size={18} style={{ color: 'var(--accent-purple)' }}/> Extracted Contacts
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Found: {totalEmailsExtracted} | Selected: {selectedEmails.size}</span>
              <button type="button" onClick={handleDraftOutreach} disabled={isDrafting || selectedEmails.size === 0} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: selectedEmails.size > 0 ? 'var(--accent-blue)' : 'rgba(255,255,255,0.1)', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '8px', cursor: selectedEmails.size > 0 ? 'pointer' : 'not-allowed', transition: 'background 0.2s' }}>
                {isDrafting ? <Loader2 size={16} className="loading-spinner"/> : <Send size={16} />} Draft Outreach
              </button>
            </div>
          </div>
          
          <div style={{ flex: 1, padding: '0', overflowY: 'auto' }}>
            {(mode === 'ai' && aiTableData.length === 0) || (mode === 'manual' && results.length === 0) ? (
              <div className="empty-state" style={{ padding: '3rem' }}>
                <Activity className="empty-icon" />
                <p>No contacts extracted yet.</p>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
                <thead style={{ background: 'rgba(0,0,0,0.3)', position: 'sticky', top: 0 }}>
                  <tr>
                    <th style={{ padding: '1rem', borderBottom: '1px solid var(--border-color)', width: '50px' }}>
                      <div style={{ cursor: 'pointer' }} onClick={toggleAllEmails}>
                        {selectedEmails.size > 0 && selectedEmails.size === totalEmailsExtracted ? <CheckSquare size={18} style={{ color: 'var(--accent-blue)' }}/> : <SquareIcon size={18} style={{ color: 'var(--text-secondary)' }}/>}
                      </div>
                    </th>
                    <th style={{ padding: '1rem', borderBottom: '1px solid var(--border-color)' }}>Target Organization</th>
                    <th style={{ padding: '1rem', borderBottom: '1px solid var(--border-color)' }}>Emails Found</th>
                  </tr>
                </thead>
                <tbody>
                  {(mode === 'ai' ? aiTableData : results).map((row, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                      <td style={{ padding: '1rem' }}></td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ fontWeight: 600 }}>{row.organization || row.firmName || row.title}</div>
                        {row.pocName && <div style={{ fontSize: '0.8rem', color: 'var(--accent-purple)', marginTop: '4px' }}>POC: {row.pocName}</div>}
                        <a href={row.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.8rem', color: 'var(--accent-blue)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>Website <ExternalLink size={10} /></a>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        {row.emails && row.emails.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            {row.emails.map((e, i) => (
                              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <div style={{ cursor: 'pointer' }} onClick={() => toggleEmailSelection(e)}>
                                  {selectedEmails.has(e) ? <CheckSquare size={16} style={{ color: 'var(--accent-blue)' }}/> : <SquareIcon size={16} style={{ color: 'var(--text-secondary)' }}/>}
                                </div>
                                <a href={`mailto:${e}`} style={{ color: 'var(--text-primary)', textDecoration: 'none', background: 'rgba(0,0,0,0.2)', padding: '0.2rem 0.5rem', borderRadius: '4px' }}>
                                  {e}
                                </a>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', fontStyle: 'italic' }}>
                            {isAgentRunning ? 'Searching...' : 'No emails found'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Draft Review Modal */}
      {showDraftModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', zIndex: 100, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '2rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '1000px', height: '90vh', display: 'flex', flexDirection: 'column', background: '#111827' }}>
            <div style={{ padding: '1.5rem', borderBottom: '1px solid rgba(255,255,255,0.1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Mail size={24} style={{ color: 'var(--accent-blue)' }}/> Review Outreach Drafts</h2>
              <button onClick={() => {setShowDraftModal(false); setSendResults([]);}} style={{ background: 'transparent', border: 'none', color: 'white', cursor: 'pointer', fontSize: '1.5rem' }}>&times;</button>
            </div>
            
            <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              {sendResults.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <h3 style={{ color: '#10b981', display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Check size={20}/> Dispatch Complete!</h3>
                  {sendResults.map((r, i) => (
                    <div key={i} style={{ padding: '1rem', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', borderLeft: r.success ? '4px solid #10b981' : '4px solid #ef4444' }}>
                      <div style={{ fontWeight: 600 }}>{r.email}</div>
                      {r.success ? <div style={{ color: '#10b981', fontSize: '0.85rem' }}>Success (ID: {r.id})</div> : <div style={{ color: '#ef4444', fontSize: '0.85rem' }}>Failed: {r.error}</div>}
                    </div>
                  ))}
                </div>
              ) : (
                drafts.map((draft, idx) => (
                  <div key={idx} style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', padding: '1.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem', paddingBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <div>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>To:</div>
                        <div style={{ fontWeight: 600, fontSize: '1.1rem' }}>{draft.targetEmail}</div>
                        <div style={{ color: 'var(--accent-purple)', fontSize: '0.9rem' }}>{draft.pocName} @ {draft.organization}</div>
                      </div>
                    </div>
                    
                    <div className="input-group" style={{ marginBottom: '1rem' }}>
                      <label>Subject</label>
                      <input type="text" className="search-input" value={draft.subject} onChange={(e) => handleDraftChange(idx, 'subject', e.target.value)} />
                    </div>
                    
                    <div className="input-group">
                      <label>Email Body</label>
                      <textarea className="search-input" style={{ minHeight: '150px', fontFamily: 'inherit', resize: 'vertical' }} value={draft.body} onChange={(e) => handleDraftChange(idx, 'body', e.target.value)} />
                    </div>
                  </div>
                ))
              )}
            </div>
            
            {sendResults.length === 0 && (
              <div style={{ padding: '1.5rem', borderTop: '1px solid rgba(255,255,255,0.1)', display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
                <button onClick={() => setShowDraftModal(false)} style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', color: 'white', padding: '0.75rem 1.5rem', borderRadius: '8px', cursor: 'pointer' }}>Cancel</button>
                <button onClick={handleSendAll} disabled={isSending} style={{ background: '#10b981', color: 'white', border: 'none', padding: '0.75rem 1.5rem', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
                  {isSending ? <Loader2 size={18} className="loading-spinner"/> : <Send size={18}/>} Send via Resend ({drafts.length})
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
