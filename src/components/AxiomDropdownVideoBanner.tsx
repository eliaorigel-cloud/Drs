import React, { useRef, useState, useEffect } from 'react';
import { Shield, Crosshair, Volume2, VolumeX, Radio, Sparkles, Zap, Play, ChevronUp, ChevronDown } from 'lucide-react';

interface AxiomDropdownVideoBannerProps {
  variant?: 'compact' | 'expanded' | 'game-briefing';
  showControls?: boolean;
  title?: string;
  subtitle?: string;
  tag?: string;
  videoSrc?: string;
  onDismiss?: () => void;
}

export const AxiomDropdownVideoBanner: React.FC<AxiomDropdownVideoBannerProps> = ({
  variant = 'compact',
  showControls = true,
  title,
  subtitle,
  tag,
  videoSrc,
  onDismiss
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isMuted, setIsMuted] = useState(true);
  const [showProtectionNotice, setShowProtectionNotice] = useState(false);
  const [liveTimestamp, setLiveTimestamp] = useState('');
  const [vectorCoords] = useState({ x: 0.9412, y: 0.2851, z: 0.7719 });

  useEffect(() => {
    const updateUtc = () => {
      setLiveTimestamp(new Date().toISOString().substring(11, 23));
    };
    updateUtc();
    const timer = setInterval(updateUtc, 1000);
    return () => clearInterval(timer);
  }, []);

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!videoRef.current) return;
    videoRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setShowProtectionNotice(true);
    setTimeout(() => setShowProtectionNotice(false), 3000);
  };

  // Compact variant for dropdown menu popovers
  if (variant === 'compact') {
    return (
      <div 
        onContextMenu={handleContextMenu}
        className="relative w-full overflow-hidden rounded-lg bg-black border border-[#00c8ff]/60 shadow-[0_0_20px_rgba(0,200,255,0.25)] select-none group"
      >
        <div className="relative aspect-[16/9] w-full max-h-36 overflow-hidden">
          <video
            ref={videoRef}
            src="/assets/axiom-emblem-flagship.mp4"
            autoPlay
            loop
            muted={isMuted}
            playsInline
            disablePictureInPicture
            // @ts-ignore
            controlsList="nodownload nofullscreen noremoteplayback"
            className="w-full h-full object-cover pointer-events-none"
          />

          {/* Micro-Watermark Overlay */}
          <div className="absolute inset-0 pointer-events-none opacity-25 flex items-center justify-around text-[8px] font-black text-[#5ce1ff] rotate-[-10deg] select-none">
            <span>AXIOM CYBER DEFENSE &bull; TOKEN-VEC-9AD8DABA</span>
          </div>

          {/* Vector HUD Overlay */}
          <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-2">
            <div className="flex items-center justify-between text-[9px] text-[#5ce1ff] bg-black/70 px-2 py-0.5 rounded border border-[#00c8ff]/40">
              <span className="flex items-center gap-1 font-bold">
                <Crosshair className="w-2.5 h-2.5 text-[#00c8ff] animate-pulse" />
                <span>VEC: {vectorCoords.x}, {vectorCoords.y}</span>
              </span>
              <span className="text-[8px] text-slate-300 font-mono">UTC {liveTimestamp}</span>
            </div>

            <div className="flex items-center justify-between text-[8px] text-slate-300 bg-black/80 px-2 py-0.5 rounded border border-[#00c8ff]/30">
              <span className="text-[#5ce1ff] font-bold">[ SHA-256 / C2PA v2.0 ]</span>
              <span className="text-emerald-400 font-mono">CISSP #92912</span>
            </div>
          </div>

          {/* Audio Toggle */}
          {showControls && (
            <button
              type="button"
              onClick={toggleMute}
              className="absolute bottom-1.5 right-1.5 z-20 p-1 rounded bg-black/80 hover:bg-black text-slate-300 border border-[#00c8ff]/50 transition-colors cursor-pointer"
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {isMuted ? <VolumeX className="w-3 h-3 text-slate-400" /> : <Volume2 className="w-3 h-3 text-emerald-400" />}
            </button>
          )}

          {showProtectionNotice && (
            <div className="absolute inset-0 z-30 flex items-center justify-center p-2 bg-black/90 text-center">
              <div className="text-[9px] text-[#5ce1ff] font-bold">
                <Shield className="w-3.5 h-3.5 mx-auto mb-0.5 text-[#00c8ff]" />
                <span>ASSET PROTECTED UNDER CISSP #92912</span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Game Briefing variant for when Cyber Vector Defense Arcade is opened
  if (variant === 'game-briefing') {
    return (
      <div 
        onContextMenu={handleContextMenu}
        className="relative w-full rounded-2xl overflow-hidden bg-gradient-to-r from-[#030814] via-[#081a38] to-[#030814] border-2 border-cyan-400/80 shadow-[0_0_40px_rgba(6,182,212,0.4)] select-none my-2 p-3 sm:p-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          {/* Video Chamber Showcase */}
          <div className="md:col-span-5 relative aspect-[16/9] w-full rounded-xl overflow-hidden bg-black border-2 border-cyan-400/70 shadow-[0_0_25px_rgba(6,182,212,0.5)]">
            <video
              ref={videoRef}
              src={videoSrc || "/assets/video-radar-intercept.mp4"}
              autoPlay
              loop
              muted={isMuted}
              playsInline
              disablePictureInPicture
              // @ts-ignore
              controlsList="nodownload nofullscreen noremoteplayback"
              className="w-full h-full object-cover pointer-events-none"
            />

            {/* Ingress HUD Overlay */}
            <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-2.5">
              <div className="flex items-center justify-between text-[10px] text-cyan-300 bg-black/75 px-2.5 py-1 rounded border border-cyan-400/50">
                <span className="flex items-center gap-1.5 font-black uppercase">
                  <Zap className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
                  <span>SYSTEM ONLINE &bull; BOT HUNT</span>
                </span>
                <span className="text-emerald-400 font-bold text-[9px]">60 FPS HUD</span>
              </div>

              <div className="bg-black/85 backdrop-blur-md border border-cyan-400/40 rounded p-1.5 text-[8.5px] text-slate-300">
                <div className="flex items-center justify-between text-cyan-300 font-bold">
                  <span>[ CRYPTOGRAPHIC PROVENANCE | SHA-256 / C2PA ]</span>
                  <span className="text-slate-400">{liveTimestamp}</span>
                </div>
                <div className="text-slate-400 text-[8px] truncate">
                  TOKEN-VEC-AXIOM-EMBLEM-9AD8DABA &bull; CISSP #92912
                </div>
              </div>
            </div>

            {/* Audio Toggle Button */}
            <button
              type="button"
              onClick={toggleMute}
              className="absolute bottom-2 right-2 z-20 p-1.5 rounded-lg bg-black/80 hover:bg-black text-slate-300 border border-cyan-400/50 transition-colors cursor-pointer"
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5 text-slate-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
            </button>
          </div>

          {/* Game Briefing Context & Start Actions */}
          <div className="md:col-span-7 flex flex-col justify-center space-y-2.5 text-xs font-mono">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded bg-cyan-950/90 text-cyan-300 border border-cyan-400/60 text-[10px] font-black uppercase flex items-center gap-1 shadow-[0_0_12px_rgba(6,182,212,0.3)]">
                <Radio className="w-3 h-3 text-cyan-400 animate-ping" />
                <span>{tag || 'MISSION BRIEFING: ASTROLABE HUNT INITIATED'}</span>
              </span>
              <span className="text-[10px] text-slate-400">10-Domain Defense Perimeter</span>
            </div>

            <h3 className="text-base sm:text-lg font-black text-white tracking-wide flex items-center gap-2">
              <span className="text-cyan-400 drop-shadow-[0_0_12px_rgba(6,182,212,0.6)]">
                {title || 'AXIOM CYBER DEFENSE ARENA'}
              </span>
            </h3>

            <p className="text-[11px] text-slate-300 leading-relaxed">
              {subtitle || 'Traverse all 10 monitored perimeter domains. Aim with your mouse cursor, chomp incoming automated scraper spiders, strip their identity headers, and drain their starting capital directly into your Security Vector Unit (SVU) vault!'}
            </p>

            <div className="flex items-center gap-3 pt-1">
              {onDismiss && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="px-4 py-2 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-[0_0_20px_rgba(6,182,212,0.4)] flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>START ASTROLABE BATTLE</span>
                </button>
              )}
              <span className="text-[10px] text-slate-400">
                Audio voiceover: <em>"System online. Initiating bot hunt."</em>
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Expanded variant for inside Seyna & Intercept Stream container and Domain Perimeter
  return (
    <div 
      onContextMenu={handleContextMenu}
      className="relative w-full rounded-xl overflow-hidden bg-gradient-to-r from-[#020714] via-[#05152f] to-[#020714] border-2 border-[#00c8ff]/60 shadow-[0_0_35px_rgba(0,200,255,0.3)] select-none"
    >
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-3.5">
        <div className="md:col-span-5 relative aspect-[16/9] w-full rounded-lg overflow-hidden bg-black border border-[#00c8ff]/70 shadow-[0_0_20px_rgba(0,200,255,0.35)]">
          <video
            ref={videoRef}
            src="/assets/axiom-emblem-flagship.mp4"
            autoPlay
            loop
            muted={isMuted}
            playsInline
            disablePictureInPicture
            // @ts-ignore
            controlsList="nodownload nofullscreen noremoteplayback"
            className="w-full h-full object-cover pointer-events-none"
          />

          <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-2">
            <div className="flex items-center justify-between text-[9px] text-[#5ce1ff] bg-black/70 px-2 py-0.5 rounded border border-[#00c8ff]/40">
              <div className="flex items-center gap-1.5">
                <Crosshair className="w-3 h-3 text-[#00c8ff] animate-pulse" />
                <span className="font-bold">VECTOR TELEMETRY:</span>
                <span>X: {vectorCoords.x}</span>
                <span>Y: {vectorCoords.y}</span>
              </div>
              <span className="text-[8px] text-emerald-400 font-bold">PROTECTED</span>
            </div>

            <div className="bg-black/85 backdrop-blur-sm border border-[#00c8ff]/40 rounded p-1.5 text-[8.5px] text-slate-300">
              <div className="flex items-center justify-between text-[#5ce1ff] font-bold">
                <span>[ SHA-256 / C2PA v2.0 PROVENANCE ]</span>
                <span className="text-slate-400">{liveTimestamp}</span>
              </div>
              <div className="text-slate-400 truncate text-[8px]">
                TOKEN-VEC-AXIOM-EMBLEM-9AD8DABA &bull; CISSP #92912
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleMute}
            className="absolute bottom-2 right-2 z-20 p-1.5 rounded-lg bg-black/80 hover:bg-black text-slate-300 border border-[#00c8ff]/50 transition-colors cursor-pointer"
            title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5 text-slate-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
          </button>

          {showProtectionNotice && (
            <div className="absolute inset-0 z-30 flex items-center justify-center p-3 bg-black/95 text-center">
              <div className="text-[10px] text-[#5ce1ff] font-bold space-y-1">
                <Shield className="w-4 h-4 mx-auto text-[#00c8ff]" />
                <div>ASSET WATERMARK &amp; VECTOR VAULT PROTECTED</div>
                <div className="text-[9px] text-slate-300 font-normal">Direct download disabled under CISSP #92912.</div>
              </div>
            </div>
          )}
        </div>

        <div className="md:col-span-7 flex flex-col justify-center space-y-2 text-xs font-mono">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded bg-[#00c8ff]/20 text-[#5ce1ff] border border-[#00c8ff]/60 text-[10px] font-bold flex items-center gap-1 shadow-[0_0_10px_rgba(0,200,255,0.3)]">
              <Radio className="w-3 h-3 text-[#00c8ff] animate-ping" />
              <span>COMMAND &amp; TELEMETRY EMBLEM ACTIVE</span>
            </span>
            <span className="text-[10px] text-slate-400">
              10-Domain Perimeter Airgap
            </span>
          </div>

          <h3 className="text-sm sm:text-base font-black text-white tracking-wide flex items-center gap-2">
            <span className="text-[#00c8ff] drop-shadow-[0_0_10px_rgba(0,200,255,0.5)]">AXIOM CYBER DEFENSE</span>
            <span className="text-slate-400">&bull;</span>
            <span className="text-slate-200">10-DOMAIN CONSOLE</span>
          </h3>

          <p className="text-[11px] text-slate-300 leading-relaxed">
            Direct forensic surveillance and autonomous interception feed. Monitor real-time scraper tarpit extractions, AI crawler ingress, and consultation with <strong className="text-blue-300">Seyna Nayeli Martinez</strong> under CISSP #92912 oversight.
          </p>

          <div className="flex items-center gap-3 text-[10px] text-slate-400 pt-1 border-t border-slate-800">
            <span>Spec: <strong className="text-slate-200">BENCHMARK-CONFORMITY-SPEC</strong></span>
            <span>&bull;</span>
            <span>Token: <strong className="text-[#00c8ff]">TOKEN-VECTOR-ARCH-01</strong></span>
            <span>&bull;</span>
            <span>ISNI: <strong className="text-slate-200">0000 0005 2901 4366</strong></span>
          </div>
        </div>
      </div>
    </div>
  );
};
