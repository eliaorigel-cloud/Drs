// SeynaLearningDashboard.tsx - Seyna Learning Progress & Server-Side LLM Q&A Chat Interface
import React, { useState, useEffect } from 'react';
import { Brain, Activity, MessageSquare, Send, Sparkles, Mic, MicOff, Volume2, RefreshCw } from 'lucide-react';

interface ChatMessage {
  sender: 'user' | 'seyna';
  text: string;
  timestamp: string;
}

export const SeynaLearningDashboard: React.FC = () => {
  const [internalSt, setInternalSt] = useState<number>(0);
  const [unpaidHits, setUnpaidHits] = useState<number>(0);
  const [vectorRecordsCount, setVectorRecordsCount] = useState<number>(0);
  const [arcadeScore, setArcadeScore] = useState<number>(0);
  const [geminiOnline, setGeminiOnline] = useState<boolean>(false);
  const [speechNotice, setSpeechNotice] = useState<string>('');
  const [telemetryFeed, setTelemetryFeed] = useState<any>(null);
  const [pollingFeed, setPollingFeed] = useState<boolean>(false);

  const loadTelemetryFeedStatus = async () => {
    try {
      const res = await fetch('/api/m2m-telemetry/status', { cache: 'no-store' });
      if (res.ok) setTelemetryFeed(await res.json());
    } catch {
      // non-blocking
    }
  };

  const pollTelemetryFeed = async () => {
    setPollingFeed(true);
    try {
      await fetch('/api/m2m-telemetry/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ windowMinutes: 15, limit: 6 })
      });
      await loadTelemetryFeedStatus();
      window.dispatchEvent(new CustomEvent('axiom-arcade-updated'));
    } catch {
      // non-blocking
    } finally {
      setPollingFeed(false);
    }
  };

  useEffect(() => {
    let active = true;
    const loadLive = async () => {
      try {
        const res = await fetch('/api/seyna/live-context');
        if (!res.ok || !active) return;
        const ctx = await res.json();
        setInternalSt(Number(ctx?.treasuryAndSettlement?.internalTelemetryClaims?.totalSt ?? 0));
        setUnpaidHits(Number(ctx?.treasuryAndSettlement?.internalTelemetryClaims?.unpaidBotHits ?? 0));
        setVectorRecordsCount(Number(ctx?.vectorVaultAndLiquidity?.vectorVaultTotalRecords ?? 0));
        setArcadeScore(Number(ctx?.arcadeEconomy?.playerScore ?? 0));
        setGeminiOnline(Boolean(ctx?.geminiConfigured));
      } catch {
        // non-blocking sync
      }
    };
    void loadLive();
    void loadTelemetryFeedStatus();
    return () => {
      active = false;
    };
  }, []);

  const [chatInput, setChatInput] = useState<string>('');
  const [isListening, setIsListening] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      sender: 'seyna',
      text: 'Seyna Core online. Linked to live M2M bot-hunting telemetry, internal ST/SVU game economy, and read-only Ethereum/Solana BigQuery M2M execution feeds.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);

  // Text-to-Speech (Speaker)
  const speakText = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  };

  // Voice-to-Text (Microphone Speech Recognition)
  const toggleListening = () => {
    setSpeechNotice('');
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechNotice('Speech recognition is unavailable in this browser; type your query below.');
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event: any) => {
      setChatInput(event.results[0][0].transcript);
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);

    recognition.start();
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim() || loading) return;

    const userMsg: ChatMessage = {
      sender: 'user',
      text: chatInput,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    const query = chatInput;
    setChatInput('');
    setLoading(true);

    try {
      const clientAppState =
        typeof window !== 'undefined' ? (window as any).__AXIOM_APP_STATE__ : undefined;
      const res = await fetch('/api/seyna/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          clientAppState,
          history: updatedMessages.map(m => ({ sender: m.sender, text: m.text }))
        })
      });

      const data = await res.json();
      const replyText = res.ok
        ? data.reply || 'Live response received.'
        : `[Seyna Error · HTTP ${res.status}] ${data?.message || data?.error || 'Request failed.'}`;

      const seynaMsg: ChatMessage = {
        sender: 'seyna',
        text: replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages(prev => [...prev, seynaMsg]);
      speakText(replyText);
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        sender: 'seyna',
        text: `Error connecting to Seyna endpoint: ${err?.message || 'Network error'}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full bg-slate-950 border border-slate-800 rounded-xl p-6 font-mono text-slate-100 space-y-6">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-400 animate-ping" />
            <span className="text-xs font-bold text-cyan-400 uppercase tracking-widest">
              Seyna Neural Core // Machine Learning &amp; Server-Side LLM Terminal
            </span>
          </div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            Seyna Learning Dashboard &amp; Gemini-Powered Q&amp;A
          </h2>
        </div>

        <div className="bg-slate-900 border border-cyan-500/30 px-4 py-2 rounded-xl flex items-center gap-3 text-xs">
          <Brain className="w-5 h-5 text-cyan-400 animate-pulse" />
          <div>
            <span className="text-[10px] text-slate-400 block uppercase">Neural Status</span>
            <span className={geminiOnline ? 'text-cyan-300 font-bold' : 'text-sky-300 font-bold'}>
              {geminiOnline ? 'GEMINI 4 HYDROGEN LIVE' : 'LIVE TELEMETRY SYNCED'}
            </span>
          </div>
        </div>
      </div>

      {/* LIVE METRICS GRID */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
        <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800 space-y-1">
          <span className="text-slate-400 block text-[10px] uppercase">M2M Chain Feed Targets</span>
          <span className="text-xl font-bold text-cyan-300 tabular-nums">
            {Number(telemetryFeed?.stats?.totalTargetsSpawned ?? telemetryFeed?.totalTargetsSpawned ?? 0).toLocaleString()}
          </span>
          <p className="text-[10px] text-slate-500 mt-1">
            Read-Only ETH &amp; SOL BigQuery Feed
          </p>
        </div>

        <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800 space-y-1">
          <span className="text-slate-400 block text-[10px] uppercase">Game Vector Tokens (ST)</span>
          <span className="text-xl font-bold text-sky-300 tabular-nums">{internalSt.toLocaleString()} ST</span>
          <p className="text-[10px] text-slate-500 mt-1">Self-Contained Internal Economy</p>
        </div>

        <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800 space-y-1">
          <span className="text-slate-400 block text-[10px] uppercase">Logged Bot Hits</span>
          <span className="text-xl font-bold text-blue-300 tabular-nums">{unpaidHits.toLocaleString()}</span>
          <p className="text-[10px] text-slate-500 mt-1">Live sovereign_vault.db</p>
        </div>

        <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800 space-y-1">
          <span className="text-slate-400 block text-[10px] uppercase">Live Session Score</span>
          <span className="text-xl font-bold text-slate-100 tabular-nums">{arcadeScore.toLocaleString()}</span>
          <p className="text-[10px] text-cyan-300 mt-1">{vectorRecordsCount.toLocaleString()} vector rows</p>
        </div>
      </div>

      {speechNotice && (
        <div className="bg-sky-950/50 border border-sky-500/40 rounded-lg px-3 py-2 text-xs text-sky-200">
          {speechNotice}
        </div>
      )}

      {/* MINIMALIST READ-ONLY ETHEREUM & SOLANA BIGQUERY M2M TELEMETRY ADAPTER */}
      <div className="bg-slate-900/90 border border-cyan-500/40 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <span className="font-bold text-white">Read-Only M2M Chain Telemetry Adapter</span>
            <span className="px-1.5 py-0.5 rounded bg-sky-950 border border-sky-500/60 text-sky-300 text-[10px] font-bold">
              {telemetryFeed?.mode || 'READ_ONLY_GAMEPLAY_FUEL'}
            </span>
          </div>
          <div className="text-[11px] text-slate-300">
            Datasets: <span className="text-cyan-300">goog_blockchain_ethereum_mainnet_us.traces</span> &bull;{' '}
            <span className="text-sky-300">crypto_solana_mainnet_us.Instructions</span>
          </div>
          <div className="text-[11px] text-slate-400">
            Partition-pruned by <code className="text-cyan-300">block_timestamp</code> &bull; Zero wallet/financial state &bull; Last source:{' '}
            <span className="text-sky-300">{telemetryFeed?.stats?.lastSourceMode || telemetryFeed?.lastPollSource || 'STANDBY'}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={pollTelemetryFeed}
          disabled={pollingFeed}
          className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400 text-cyan-200 text-xs font-bold cursor-pointer flex items-center gap-1.5 shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${pollingFeed ? 'animate-spin' : ''}`} />
          <span>{pollingFeed ? 'Polling Feed...' : 'Poll M2M Feed'}</span>
        </button>
      </div>

      {/* GAME Q&A CHAT INTERFACE WITH LLM BACKEND */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col h-[460px]">
        <div className="p-3 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between text-xs">
          <span className="font-bold text-white flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-cyan-400" />
            Seyna Gemini LLM Q&amp;A Terminal
          </span>
          <span className="text-[10px] text-cyan-400">Powered by server-side Gemini API inference</span>
        </div>

        {/* Message Stream */}
        <div className="flex-1 p-4 overflow-y-auto space-y-3 scrollbar-thin scrollbar-thumb-slate-800">
          {messages.map((msg, idx) => (
            <div key={idx} className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
              <div className="flex items-center gap-2 max-w-[85%]">
                <div className={`p-3 rounded-xl text-xs leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-cyan-600 text-white rounded-br-none'
                    : 'bg-slate-950 border border-cyan-500/20 text-slate-200 rounded-bl-none font-mono flex-1'
                }`}>
                  {msg.text}
                </div>
                {msg.sender === 'seyna' && (
                  <button
                    onClick={() => speakText(msg.text)}
                    title="Speak aloud"
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-400 cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              <span className="text-[9px] text-slate-500 mt-1 px-1">{msg.timestamp}</span>
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-cyan-400 animate-pulse font-mono p-2">
              <Sparkles className="w-4 h-4 animate-spin" />
              <span>Seyna LLM processing query...</span>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-3 bg-slate-950 border-t border-slate-800 flex gap-2 items-center">
          <button
            onClick={toggleListening}
            title={isListening ? 'Listening... Click to stop' : 'Click to speak'}
            className={`p-2.5 rounded-lg border transition-colors cursor-pointer ${
              isListening
                ? 'bg-blue-600 text-white border-cyan-400 animate-pulse'
                : 'bg-slate-900 text-cyan-400 border-slate-800 hover:border-cyan-500/50'
            }`}
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
            placeholder={isListening ? 'Listening to your voice...' : 'Ask Seyna anything via LLM...'}
            className="flex-1 bg-slate-900 border border-slate-800 focus:border-cyan-500/50 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none font-mono"
          />
          <button
            onClick={handleSendMessage}
            disabled={loading}
            className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold px-4 py-2 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </div>
      </div>
    </div>
  );
};
