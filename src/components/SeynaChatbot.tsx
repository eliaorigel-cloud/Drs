// SeynaChatbot.tsx - Real-time Server-Side Gemini LLM Interface for Seyna with Full App Menu Navigation & Multimodal OCR
import React, { useState, useRef, useEffect } from 'react';
import { 
  Mic, MicOff, Volume2, Send, Sparkles, Paperclip, Plus, X, FileText, Image as ImageIcon, 
  Music, FileCode, UploadCloud, Compass, ExternalLink, Grid, Search, Shield, 
  Terminal, CheckCircle2, ChevronRight, Layers, ArrowRight
} from 'lucide-react';

interface AttachedFile {
  fileName: string;
  fileType: string;
  fileSize: string;
  fileBase64?: string;
  fileText?: string;
  previewUrl?: string;
}

interface Message {
  sender: 'user' | 'seyna';
  text: string;
  timestamp: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentPreviewUrl?: string;
  navigationCard?: {
    menuName: string;
    viewMode: string;
    mainTab?: string;
    icon: string;
    description: string;
  };
}

export interface AppMenuItem {
  id: string;
  name: string;
  category: 'primary' | 'security' | 'tools';
  description: string;
  viewMode: string;
  mainTab?: string;
  icon: string;
  route: string;
  keywords: string[];
}

export const APP_MENUS_REGISTRY: AppMenuItem[] = [
  {
    id: 'arena',
    name: '01. Live Bot Arena (Astrolabe 60 FPS)',
    category: 'primary',
    description: 'Interactive Astrolabe bot hunting arena committing real ST telemetry and chomps to SQLite.',
    viewMode: 'master-dashboard',
    mainTab: 'ARENA',
    icon: '🕸️',
    route: '/arena',
    keywords: ['arena', 'astrolabe', 'bot hunt', 'chomp', 'game']
  },
  {
    id: 'radar',
    name: '02. Bot Radar & Matrix',
    category: 'security',
    description: 'Live /stream SSE intercept radar canvas, extraction meter, hit table, and perimeter monitor.',
    viewMode: 'master-dashboard',
    mainTab: 'RADAR',
    icon: '📡',
    route: '/radar',
    keywords: ['radar', 'sse', 'hit table', 'extraction', 'perimeter']
  },
  {
    id: 'botguard-soc',
    name: '03. BotGuard WAF SOC & Canary Provenance',
    category: 'security',
    description: 'Interactive WAF triage topology, Mirror API Canary Watermarking, Voucher Honeypot Traps, and Automated WAF rules.',
    viewMode: 'botguard-soc',
    icon: '🛡️',
    route: '/botguard-soc',
    keywords: ['botguard', 'soc', 'waf', 'watermark', 'mirror', 'googlebot', 'canary', 'voucher']
  },
  {
    id: 'command',
    name: '04. M2M Command & Efficiency Deck',
    category: 'primary',
    description: 'Live M2M protocol runner, bot hunting efficiency ledgers, and read-only ETH/SOL BigQuery M2M telemetry feed.',
    viewMode: 'master-dashboard',
    mainTab: 'COMMAND',
    icon: '⚡',
    route: '/command',
    keywords: ['command', 'efficiency', 'm2m deck', 'telemetry', 'bigquery']
  },
  {
    id: 'media-vault',
    name: '05. Videos & Artwork Vault',
    category: 'tools',
    description: 'Theater playback for all 14 motion defense videos and gallery preview for all 3D crests and emblems.',
    viewMode: 'media-vault',
    icon: '🎬',
    route: '/media-vault',
    keywords: ['video', 'videos', 'artwork', 'art', 'logo', 'seal', 'media']
  },
  {
    id: 'vector',
    name: '06. ST Vectorizer & 402 Origin Beacons',
    category: 'tools',
    description: '64-D L2-normalized IP asset & Seyna telemetry vectorizer with Int8 quantization and HTTP 402 beacons.',
    viewMode: 'vector',
    icon: '🧬',
    route: '/vector',
    keywords: ['vector', 'vectorizer', 'beacon', 'int8', 'packet', '64-d']
  },
  {
    id: 'sanitization',
    name: '07. Vector Sanitization Stream',
    category: 'tools',
    description: 'Live SQLite jail-cell HTTP ingress sanitization and internal telemetry chart.',
    viewMode: 'sanitization',
    icon: '🧹',
    route: '/sanitization',
    keywords: ['sanitization', 'jail', 'quarantine', 'chart']
  },
  {
    id: 'user',
    name: '08. Hunter Portal (Video HUD)',
    category: 'primary',
    description: 'Video-first HUD showing live domain hit counts, live recon hits, and internal vault status.',
    viewMode: 'user',
    icon: '🎯',
    route: '/user',
    keywords: ['hunter', 'portal', 'hud', 'domains']
  },
  {
    id: 'game',
    name: '09. Astrolabe Server-Room Hunt',
    category: 'primary',
    description: 'Server-room spider video backdrop with interactive crawler chomp & ST telemetry capture.',
    viewMode: 'game',
    icon: '🕷️',
    route: '/game',
    keywords: ['spider', 'server room', 'hunt']
  },
  {
    id: 'admin',
    name: '10. Admin Deck (Quarantine & Hand Gate)',
    category: 'security',
    description: 'Asymmetric Ingress Quarantine Ledger, live SQLite domain hit counts, and Optical Hand Biometric Gate.',
    viewMode: 'admin',
    icon: '🔒',
    route: '/admin',
    keywords: ['admin', 'quarantine', 'hand gate', 'biometric']
  }
];

interface SeynaChatbotProps {
  appState?: Record<string, any>;
}

export const SeynaChatbot: React.FC<SeynaChatbotProps> = ({ appState }) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'menus'>('chat');
  const [input, setInput] = useState<string>('');
  const [menuSearch, setMenuSearch] = useState<string>('');
  const [isListening, setIsListening] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [attachedFile, setAttachedFile] = useState<AttachedFile | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [liveSnapshot, setLiveSnapshot] = useState<any>(null);
  const [syncingContext, setSyncingContext] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [messages, setMessages] = useState<Message[]>([
    {
      sender: 'seyna',
      text: 'Seyna Intelligence online. Connected directly to live M2M bot-hunting telemetry, Astrolabe game progression, Containment Jail, and all active game workspaces.\n\n• Click "Workspaces" above to jump directly to any module.\n• Ask about your live score, internal ST/SVU telemetry, or attach a file for OCR/vector analysis.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);

  const fetchLiveContext = async () => {
    setSyncingContext(true);
    try {
      const res = await fetch('/api/seyna/live-context');
      if (res.ok) {
        const data = await res.json();
        setLiveSnapshot(data);
      }
    } catch {
      // non-blocking live snapshot sync
    } finally {
      setSyncingContext(false);
    }
  };

  useEffect(() => {
    void fetchLiveContext();
  }, [isOpen, appState?.workspace, appState?.activeSubTab]);

  useEffect(() => {
    const onRefresh = () => {
      void fetchLiveContext();
    };
    window.addEventListener('axiom-v1-updated', onRefresh);
    window.addEventListener('axiom-liquidity-swept', onRefresh);
    window.addEventListener('axiom-arcade-updated', onRefresh);
    return () => {
      window.removeEventListener('axiom-v1-updated', onRefresh);
      window.removeEventListener('axiom-liquidity-swept', onRefresh);
      window.removeEventListener('axiom-arcade-updated', onRefresh);
    };
  }, []);

  // Helper to trigger view navigation in App.tsx
  const navigateToMenu = (viewMode: string, mainTab?: string) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('axiom-navigate', { detail: { view: viewMode, tab: mainTab } }));
    }
  };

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
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMessages(prev => [
        ...prev,
        {
          sender: 'seyna',
          text: 'Speech recognition is unavailable in this browser environment. Please type your query or use Chrome/Edge.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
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
      setInput(event.results[0][0].transcript);
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);

    recognition.start();
  };

  // Process File object from input or drop
  const processSelectedFile = (file: File) => {
    const name = file.name;
    const type = file.type || 'application/octet-stream';
    const sizeInKb = (file.size / 1024).toFixed(1) + ' KB';

    const reader = new FileReader();
    if (type.startsWith('image/')) {
      reader.onload = () => {
        const result = reader.result as string;
        setAttachedFile({
          fileName: name,
          fileType: type,
          fileSize: sizeInKb,
          fileBase64: result,
          previewUrl: result
        });
      };
      reader.readAsDataURL(file);
    } else if (type.includes('pdf') || type.startsWith('audio/')) {
      reader.onload = () => {
        setAttachedFile({
          fileName: name,
          fileType: type,
          fileSize: sizeInKb,
          fileBase64: reader.result as string
        });
      };
      reader.readAsDataURL(file);
    } else {
      reader.onload = () => {
        setAttachedFile({
          fileName: name,
          fileType: type,
          fileSize: sizeInKb,
          fileText: reader.result as string
        });
      };
      reader.readAsText(file);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processSelectedFile(file);
  };

  // Drag & Drop event handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processSelectedFile(e.dataTransfer.files[0]);
    }
  };

  // Quick preset file attachment helper
  const handleAttachSamplePreset = async (presetUrl: string, fileName: string, fileType: string) => {
    try {
      setLoading(true);
      const res = await fetch(presetUrl);
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64Result = reader.result as string;
        setAttachedFile({
          fileName,
          fileType,
          fileSize: (blob.size / 1024).toFixed(1) + ' KB',
          fileBase64: base64Result,
          previewUrl: fileType.startsWith('image/') ? base64Result : undefined
        });
        setLoading(false);
      };
      reader.readAsDataURL(blob);
    } catch {
      setLoading(false);
    }
  };

  // Check user prompt for menu intent
  const checkNavigationIntent = (promptText: string): AppMenuItem | null => {
    const lower = promptText.toLowerCase();
    if (lower.includes('menu') || lower.includes('view') || lower.includes('open') || lower.includes('show') || lower.includes('navigate') || lower.includes('go to')) {
      for (const item of APP_MENUS_REGISTRY) {
        if (item.keywords.some(k => lower.includes(k))) {
          return item;
        }
      }
    }
    return null;
  };

  const handleSendMessage = async () => {
    if ((!input.trim() && !attachedFile) || loading) return;

    const currentInput = input;
    const currentAttachment = attachedFile;

    // Check if user is asking for menu navigation or menu overview
    const matchedMenuItem = checkNavigationIntent(currentInput);
    if (matchedMenuItem) {
      navigateToMenu(matchedMenuItem.viewMode, matchedMenuItem.mainTab);
    }

    const userMessage: Message = {
      sender: 'user',
      text: currentInput || `[Attached File: ${currentAttachment?.fileName}]`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachmentName: currentAttachment?.fileName,
      attachmentType: currentAttachment?.fileType,
      attachmentPreviewUrl: currentAttachment?.previewUrl
    };

    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput('');
    setAttachedFile(null);
    setLoading(true);

    try {
      const clientAppState =
        appState ||
        (typeof window !== 'undefined' ? (window as any).__AXIOM_APP_STATE__ : undefined);

      const res = await fetch('/api/seyna/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: currentInput,
          clientAppState,
          attachedFile: currentAttachment ? {
            fileName: currentAttachment.fileName,
            fileType: currentAttachment.fileType,
            fileBase64: currentAttachment.fileBase64,
            fileText: currentAttachment.fileText
          } : undefined,
          history: updatedMessages.map(m => ({ sender: m.sender, text: m.text }))
        })
      });

      const data = await res.json();
      if (data?.liveContext) {
        setLiveSnapshot(data.liveContext);
      }

      let replyText = '';
      if (!res.ok) {
        replyText = `[Seyna Backend Notice · HTTP ${res.status}] ${
          data?.message || data?.error || 'Request failed.'
        }`;
      } else {
        replyText = data.reply || 'Live response received.';
      }

      if (matchedMenuItem) {
        replyText = `Navigating app to menu view: "${matchedMenuItem.name}"...\n\n` + replyText;
      }

      const seynaResponse: Message = {
        sender: 'seyna',
        text: replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        navigationCard: matchedMenuItem ? {
          menuName: matchedMenuItem.name,
          viewMode: matchedMenuItem.viewMode,
          mainTab: matchedMenuItem.mainTab,
          icon: matchedMenuItem.icon,
          description: matchedMenuItem.description
        } : undefined
      };

      setMessages(prev => [...prev, seynaResponse]);
      speakText(replyText.slice(0, 250));
    } catch (err: any) {
      const errorMsg: Message = {
        sender: 'seyna',
        text: `Error connecting to Seyna server endpoint: ${err?.message || 'Network error'}.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  // Icon helper based on file type
  const renderFileIcon = (fileType: string) => {
    if (fileType.startsWith('image/')) return <ImageIcon className="w-4 h-4 text-amber-400" />;
    if (fileType.includes('pdf')) return <FileText className="w-4 h-4 text-cyan-400" />;
    if (fileType.startsWith('audio/')) return <Music className="w-4 h-4 text-purple-400" />;
    if (fileType.includes('json') || fileType.includes('script') || fileType.includes('code')) return <FileCode className="w-4 h-4 text-emerald-400" />;
    return <Paperclip className="w-4 h-4 text-cyan-400" />;
  };

  // Filter menu list for menu matrix view
  const filteredMenus = APP_MENUS_REGISTRY.filter(m => {
    if (!menuSearch.trim()) return true;
    const q = menuSearch.toLowerCase();
    return m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q) || m.keywords.some(k => k.includes(q));
  });

  return (
    <div className="fixed bottom-6 right-6 z-50 font-sans">
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="flex items-center gap-2 bg-slate-900 text-cyan-400 border border-cyan-500/40 hover:border-cyan-400 px-4 py-3 rounded-full shadow-2xl transition-all hover:scale-105 cursor-pointer"
        >
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-cyan-500"></span>
          </span>
          <span className="font-semibold text-sm tracking-wider">SEYNA &amp; WORKSPACES</span>
          <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-cyan-950 text-cyan-300 border border-cyan-500/50">{APP_MENUS_REGISTRY.length}</span>
        </button>
      )}

      {isOpen && (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className="relative w-[min(520px,calc(100vw-2rem))] h-[min(700px,calc(100dvh-3rem))] bg-slate-950 border border-cyan-500/50 rounded-2xl shadow-2xl flex flex-col overflow-hidden backdrop-blur-md font-mono"
        >
          {/* DRAG AND DROP OVERLAY */}
          {isDragging && (
            <div className="absolute inset-0 z-50 bg-cyan-950/90 border-2 border-dashed border-cyan-400 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center text-cyan-300 space-y-3 animate-pulse">
              <UploadCloud className="w-12 h-12 text-cyan-400 animate-bounce" />
              <div className="text-base font-bold uppercase tracking-wider">DROP FILE TO ATTACH TO SEYNA CHAT</div>
              <p className="text-xs text-cyan-200/80">Supports PDF, PNG, JPG, MP3, WAV, TXT, JSON, CSV, Source Code</p>
            </div>
          )}

          {/* HEADER WITH CHAT vs APP MENUS TAB SWITCHER */}
          <div className="bg-slate-900/95 border-b border-cyan-500/30 px-4 py-2.5 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-full bg-cyan-950 border border-cyan-400 flex items-center justify-center text-cyan-400 font-bold text-xs shadow-[0_0_10px_rgba(0,240,255,0.3)]">
                SY
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-100 tracking-wide flex items-center gap-1.5">
                  Seyna Intelligence
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-950 border border-cyan-500/50 text-cyan-300 font-bold">{APP_MENUS_REGISTRY.length} Workspaces</span>
                </h3>
                <p className="text-[10px] text-cyan-400">Multimodal OCR &amp; M2M Workspace Navigator</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                <button
                  onClick={() => setActiveTab('chat')}
                  className={`px-2 py-1 text-[10px] font-bold rounded transition-colors cursor-pointer flex items-center gap-1 ${
                    activeTab === 'chat'
                      ? 'bg-cyan-500 text-slate-950 font-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Chat</span>
                </button>
                <button
                  onClick={() => setActiveTab('menus')}
                  className={`px-2 py-1 text-[10px] font-bold rounded transition-colors cursor-pointer flex items-center gap-1 ${
                    activeTab === 'menus'
                      ? 'bg-cyan-500 text-slate-950 font-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Grid className="w-3 h-3" />
                  <span>Workspaces ({APP_MENUS_REGISTRY.length})</span>
                </button>
              </div>

              <button
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-slate-200 text-lg px-1.5 cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>
          </div>

          {/* VIEW MODE 1: APP MENUS MATRIX NAVIGATOR */}
          {activeTab === 'menus' && (
            <div className="flex-1 flex flex-col bg-slate-950 overflow-hidden p-3 font-mono">
              <div className="mb-3 space-y-2">
                <div className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Compass className="w-4 h-4 text-cyan-400" />
                    DEDUPLICATED LIVE WORKSPACES ({APP_MENUS_REGISTRY.length})
                  </span>
                  <span className="text-[9px] px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500">
                    M2M ST / SVU
                  </span>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Filter live workspaces..."
                    className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-400 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 outline-none"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 pr-1 scrollbar-thin scrollbar-thumb-slate-800">
                {['primary', 'security', 'tools'].map((cat) => {
                  const catItems = filteredMenus.filter(m => m.category === cat);
                  if (catItems.length === 0) return null;

                  const catTitles: Record<string, { label: string; color: string; icon: any }> = {
                    primary: { label: '🚀 PRIMARY GAME ARENAS & COMMAND', color: 'text-cyan-400', icon: <Layers className="w-3.5 h-3.5" /> },
                    security: { label: '🔒 SECURITY RADAR & WAF SOC', color: 'text-sky-400', icon: <Shield className="w-3.5 h-3.5" /> },
                    tools: { label: '📤 VECTOR TOOLS & MEDIA VAULT', color: 'text-blue-400', icon: <Terminal className="w-3.5 h-3.5" /> }
                  };

                  const titleInfo = catTitles[cat];

                  return (
                    <div key={cat} className="space-y-1.5">
                      <div className={`text-[10px] font-black uppercase tracking-wider ${titleInfo.color} flex items-center gap-1.5 px-1`}>
                        {titleInfo.icon}
                        <span>{titleInfo.label} ({catItems.length})</span>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5">
                        {catItems.map((menu) => (
                          <div
                            key={menu.id}
                            className="bg-slate-900/90 border border-slate-800 hover:border-cyan-500/60 rounded-lg p-2.5 flex items-center justify-between gap-3 group transition-all"
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span className="text-base shrink-0 p-1 rounded bg-black/40 border border-slate-800">{menu.icon}</span>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-slate-100 group-hover:text-cyan-300 transition-colors flex items-center gap-1.5 truncate">
                                  <span>{menu.name}</span>
                                  <span className="text-[9px] text-slate-500 font-mono">({menu.route})</span>
                                </div>
                                <div className="text-[10px] text-slate-400 truncate mt-0.5">{menu.description}</div>
                              </div>
                            </div>

                            <button
                              onClick={() => {
                                navigateToMenu(menu.viewMode, menu.mainTab);
                                setActiveTab('chat');
                                setMessages(prev => [
                                  ...prev,
                                  {
                                    sender: 'seyna',
                                    text: `Seyna navigated the application to view: "${menu.name}" (${menu.route}).`,
                                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                  }
                                ]);
                              }}
                              className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500 border border-cyan-400/50 text-cyan-300 hover:text-slate-950 text-[10px] font-black uppercase tracking-wider shrink-0 transition-all cursor-pointer flex items-center gap-1"
                            >
                              <span>JUMP</span>
                              <ChevronRight className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* VIEW MODE 2: SEYNA CHATBOT */}
          {activeTab === 'chat' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* LIVE SQLITE / TELEMETRY & 4M+ ARCADE CONTEXT STRIP */}
              <div className="bg-slate-900/95 px-3 py-1.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[10px] shrink-0">
                <div className="flex flex-wrap items-center gap-2 tabular-nums">
                  <span className="text-cyan-300 font-bold">
                    Score: {Number(liveSnapshot?.arcadeEconomy?.playerScore ?? appState?.playerScore ?? 0).toLocaleString()}
                  </span>
                  <span className="text-slate-600">|</span>
                  <span className="text-sky-300 font-bold">
                    Game ST: {Number(liveSnapshot?.treasuryAndSettlement?.internalTelemetryClaims?.totalSt ?? appState?.internalSt ?? 0).toLocaleString()} ST
                  </span>
                  <span className="text-slate-600">|</span>
                  <span className="text-slate-300">
                    Hits: {Number(liveSnapshot?.treasuryAndSettlement?.internalTelemetryClaims?.unpaidBotHits ?? appState?.unpaidBotHits ?? 0).toLocaleString()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={fetchLiveContext}
                  disabled={syncingContext}
                  className="px-2 py-0.5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-cyan-300 cursor-pointer disabled:opacity-50"
                >
                  {syncingContext ? 'Syncing...' : 'Sync Live'}
                </button>
              </div>

              {/* QUICK PRESET ATTACHMENT STRIP */}
              <div className="bg-slate-950/90 px-3 py-1.5 border-b border-slate-800 flex items-center gap-2 overflow-x-auto text-[10px] shrink-0">
                <span className="text-slate-500 shrink-0 font-bold">PRESETS:</span>
                <button
                  onClick={() => handleAttachSamplePreset('/assets/aistudio/3D_logo_for_Axiom_Cyber_20261026232952_7dfd36b1.jpg', '3D_Cyber_Logo.jpg', 'image/jpeg')}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 shrink-0 cursor-pointer transition-colors"
                >
                  🛡️ 3D Logo (Image)
                </button>
                <button
                  onClick={() => setActiveTab('menus')}
                  className="px-2 py-0.5 rounded bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/60 text-cyan-300 font-bold shrink-0 cursor-pointer transition-colors"
                >
                  📱 Workspaces ({APP_MENUS_REGISTRY.length})
                </button>
              </div>

              {/* CHAT MESSAGES CONTAINER */}
              <div className="flex-1 p-4 overflow-y-auto space-y-3.5 scrollbar-thin scrollbar-thumb-slate-800">
                {messages.map((msg, index) => (
                  <div
                    key={index}
                    className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-start gap-2 max-w-[92%]">
                      <div
                        className={`p-3.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap ${
                          msg.sender === 'user'
                            ? 'bg-cyan-600 text-white rounded-br-none shadow-md'
                            : 'bg-slate-900 border border-cyan-500/25 text-slate-200 rounded-bl-none font-mono flex-1 shadow-md'
                        }`}
                      >
                        {/* ATTACHMENT DISPLAY CARD INSIDE CHAT BUBBLE */}
                        {msg.attachmentName && (
                          <div className="mb-2.5 p-2.5 rounded-xl bg-slate-950/80 border border-cyan-400/40 text-[11px] text-cyan-300 font-bold flex items-center gap-2.5 shadow-inner">
                            {msg.attachmentPreviewUrl ? (
                              <img src={msg.attachmentPreviewUrl} alt={msg.attachmentName} className="w-10 h-10 object-cover rounded-lg border border-cyan-400/50 shrink-0" />
                            ) : (
                              <div className="p-2 rounded-lg bg-cyan-950 border border-cyan-500/40 shrink-0">
                                {renderFileIcon(msg.attachmentType || '')}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-semibold text-cyan-300">{msg.attachmentName}</div>
                              <div className="text-[9px] text-slate-400 font-mono">Attached Document Ingested</div>
                            </div>
                          </div>
                        )}

                        {/* INTERACTIVE NAVIGATION CARD INSIDE CHAT RESPONSE */}
                        {msg.navigationCard && (
                          <div className="mb-2.5 p-3 rounded-xl bg-gradient-to-r from-cyan-950/90 to-slate-900 border border-cyan-400/60 text-xs font-mono text-white space-y-2">
                            <div className="flex items-center justify-between text-cyan-300 font-bold">
                              <span className="flex items-center gap-1.5">
                                <span className="text-base">{msg.navigationCard.icon}</span>
                                <span>{msg.navigationCard.menuName}</span>
                              </span>
                              <span className="text-[9px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500">
                                VIEW SWITCHED
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-300">{msg.navigationCard.description}</p>
                            <button
                              onClick={() => navigateToMenu(msg.navigationCard!.viewMode, msg.navigationCard!.mainTab)}
                              className="w-full py-1.5 rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-[10px] uppercase cursor-pointer flex items-center justify-center gap-1"
                            >
                              <span>RE-NAVIGATE TO THIS MENU</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        {msg.text}
                      </div>
                      {msg.sender === 'seyna' && (
                        <button
                          onClick={() => speakText(msg.text)}
                          title="Speak aloud"
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-400 cursor-pointer shrink-0 mt-1 transition-colors"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <span className="text-[9px] text-slate-500 mt-1 px-1">{msg.timestamp}</span>
                  </div>
                ))}
                {loading && (
                  <div className="flex items-center gap-2 text-xs text-cyan-400 animate-pulse font-mono p-3 bg-slate-900/80 rounded-xl border border-cyan-500/40">
                    <Sparkles className="w-4 h-4 animate-spin text-cyan-300" />
                    <span>Seyna is inspecting live SQLite &amp; app state via Gemini 4 Hydrogen...</span>
                  </div>
                )}
              </div>

              {/* ATTACHMENT CARD PREVIEW ABOVE INPUT BOX (ASSISTANT STYLE) */}
              {attachedFile && (
                <div className="px-3 py-2 bg-slate-900/90 border-t border-cyan-500/40 flex items-center justify-between text-xs text-cyan-300 font-mono shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {attachedFile.previewUrl ? (
                      <img src={attachedFile.previewUrl} alt={attachedFile.fileName} className="w-8 h-8 object-cover rounded border border-cyan-400/60 shrink-0" />
                    ) : (
                      <div className="p-1.5 rounded bg-cyan-950 border border-cyan-500/40 shrink-0">
                        {renderFileIcon(attachedFile.fileType)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-cyan-300 truncate text-[11px]">{attachedFile.fileName}</div>
                      <div className="text-[9px] text-slate-400 flex items-center gap-2">
                        <span>{attachedFile.fileSize}</span>
                        <span>&bull;</span>
                        <span className="text-emerald-400 font-semibold">Ready for Seyna OCR</span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setAttachedFile(null)}
                    title="Remove attached file"
                    className="text-slate-400 hover:text-cyan-200 cursor-pointer ml-2 p-1 hover:bg-slate-800 rounded transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* MAIN ASSISTANT INPUT BAR */}
              <div className="p-3 bg-slate-900/95 border-t border-cyan-500/20 flex gap-2 items-center shrink-0">
                {/* HIDDEN FILE INPUT */}
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  className="hidden"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.mp3,.wav,.txt,.csv,.json,.md,.js,.ts"
                />

                {/* UNIFIED INPUT CAPSULE (WITH MIC, SPEAKER, MENU BUTTON & UPLOAD BUTTON) */}
                <div className="flex-1 bg-slate-950 border border-slate-800 focus-within:border-cyan-400/80 rounded-xl px-2.5 py-1.5 flex items-center gap-2 transition-all shadow-inner">
                  {/* SPEECH TO TEXT BUTTON 🎤 */}
                  <button
                    onClick={toggleListening}
                    title={isListening ? 'Listening... Click to stop' : 'Voice input (Microphone)'}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                      isListening
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'text-slate-400 hover:text-cyan-300'
                    }`}
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>

                  {/* SPEAKER AUDIO TTS BUTTON 🔊 */}
                  <button
                    onClick={() => speakText(messages[messages.length - 1]?.text || 'Seyna Chatbot ready.')}
                    title="Speak last Seyna response aloud 🔊"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-900 transition-colors cursor-pointer shrink-0"
                  >
                    <Volume2 className="w-4 h-4 text-cyan-400" />
                  </button>

                  {/* UPLOAD ATTACHMENT BUTTON 📎 */}
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach file for Seyna (PDF, Image, Audio, Code, JSON)"
                    className="p-1.5 rounded-lg bg-cyan-950/80 hover:bg-cyan-900 text-cyan-300 border border-cyan-500/50 hover:border-cyan-400 transition-all cursor-pointer shrink-0 flex items-center gap-1 font-bold"
                  >
                    <Paperclip className="w-4 h-4 text-cyan-400" />
                    <span className="text-[10px] hidden sm:inline">Upload</span>
                  </button>

                  {/* TEXT INPUT FIELD */}
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                    placeholder={attachedFile ? `Ask Seyna about "${attachedFile.fileName}"...` : isListening ? 'Listening to your voice...' : 'Ask Seyna, request a menu, or attach file...'}
                    className="flex-1 bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none font-mono py-1"
                  />
                </div>

                {/* SEND BUTTON */}
                <button
                  onClick={handleSendMessage}
                  disabled={loading || (!input.trim() && !attachedFile)}
                  title="Send message and attached document to Seyna"
                  className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold p-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center shrink-0 shadow-md shadow-cyan-950/50"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
