import React, { useMemo, useState } from 'react';
import { TelemetryHit } from '../types';
import { Crosshair, Video } from 'lucide-react';

interface RadarCanvasProps {
  hits: TelemetryHit[];
  onSelectHit: (hit: TelemetryHit) => void;
  selectedHitId: string | null;
}

const INTERCEPT_VIDEO_FEEDS = [
  {
    id: 'intercept',
    label: 'INTERCEPT FEED',
    src: '/assets/video-radar-intercept.mp4',
  },
  {
    id: 'spiders',
    label: 'DATA CORE SWARM',
    src: '/assets/aistudio/Robotic_spiders_attacking_data_core_1a90d8d2_6bd35b0d.mp4',
  },
  {
    id: 'trap',
    label: 'CONTAINMENT TRAP',
    src: '/assets/aistudio/Player_trapping_robotic_spider_bot_627ab38b_0a9b3f18.mp4',
  },
  {
    id: 'shield',
    label: 'AXIOM SHIELD',
    src: '/assets/axiom-emblem-flagship.mp4',
  },
];

export const RadarCanvas: React.FC<RadarCanvasProps> = ({ hits, onSelectHit, selectedHitId }) => {
  const [activeFeedId, setActiveFeedId] = useState<string>(INTERCEPT_VIDEO_FEEDS[0].id);

  const activeFeed = useMemo(
    () => INTERCEPT_VIDEO_FEEDS.find((f) => f.id === activeFeedId) || INTERCEPT_VIDEO_FEEDS[0],
    [activeFeedId]
  );

  const selectedHit = hits.find((h) => h.id === selectedHitId) || hits[0] || null;
  const recentTargets = hits.slice(0, 6);

  return (
    <div
      id="radar-battlefield-container"
      className="relative w-full h-[440px] md:h-[480px] bg-[#02050b] rounded-xl border border-sky-500/40 shadow-[0_0_25px_rgba(0,180,255,0.18)] overflow-hidden flex flex-col justify-between select-none"
    >
      {/* Full-bleed looping Axiom Video Display replacing radar sweep */}
      <video
        key={activeFeed.src}
        src={activeFeed.src}
        autoPlay
        loop
        muted
        playsInline
        className="absolute inset-0 w-full h-full object-cover opacity-85"
      />

      {/* Cobalt-Blue Tactical Vignette & Scan Grid */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, rgba(2,12,28,0.12) 25%, rgba(2,5,11,0.86) 100%)',
        }}
      />

      {/* HUD Header overlay */}
      <div className="relative z-10 px-4 pt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 bg-[#030a17]/85 border border-sky-500/35 px-2.5 py-1 rounded-lg backdrop-blur-sm">
          <div className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
          <Video className="w-3.5 h-3.5 text-sky-400" />
          <span className="text-[11px] font-mono tracking-wider text-sky-200 font-bold">
            AXIOM LIVE VIDEO INTERCEPT
          </span>
          <span className="text-[10px] font-mono text-slate-300 border border-sky-500/30 bg-[#051226] px-1.5 py-0.5 rounded">
            {hits.length} LIVE EVENTS
          </span>
        </div>

        {/* Feed Switcher */}
        <div className="flex items-center gap-1 bg-[#030a17]/85 border border-sky-500/30 p-1 rounded-lg backdrop-blur-sm">
          {INTERCEPT_VIDEO_FEEDS.map((feed) => (
            <button
              key={feed.id}
              type="button"
              onClick={() => setActiveFeedId(feed.id)}
              className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold transition cursor-pointer ${
                activeFeedId === feed.id
                  ? 'bg-sky-500 text-slate-950 shadow-[0_0_10px_rgba(56,189,248,0.5)]'
                  : 'text-slate-300 hover:text-sky-300 hover:bg-sky-950/50'
              }`}
            >
              {feed.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bottom Interactive Real Target Telemetry Overlay */}
      <div className="relative z-10 p-3.5 flex flex-col gap-2.5 bg-gradient-to-t from-[#02050b] via-[#02050b]/85 to-transparent">
        {/* Clickable real SQLite hit lock pills */}
        {recentTargets.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {recentTargets.map((hit) => {
              const isSelected = selectedHit?.id === hit.id;
              return (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => onSelectHit(hit)}
                  className={`px-2 py-1 rounded border text-[10px] font-mono transition cursor-pointer flex items-center gap-1.5 backdrop-blur-sm ${
                    isSelected
                      ? 'bg-sky-500/30 border-sky-300 text-white font-bold shadow-[0_0_12px_rgba(56,189,248,0.45)]'
                      : 'bg-[#040d1d]/85 border-sky-500/30 text-sky-200 hover:border-sky-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      hit.tollTriggered ? 'bg-slate-100' : hit.isTarget ? 'bg-sky-400' : 'bg-blue-400'
                    }`}
                  />
                  <span>{(hit.targetId || hit.category).slice(0, 18)}</span>
                  <span className="text-slate-400">{hit.path.slice(0, 14)}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Active Target Lock Box */}
        {selectedHit ? (
          <div className="bg-[#030916]/90 border border-sky-500/45 backdrop-blur-sm px-3 py-2 rounded-lg text-[11px] font-mono">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sky-400 truncate">
                <Crosshair className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="font-bold text-slate-100">TARGET LOCK:</span>
                <span className="text-sky-300 font-bold truncate">
                  {selectedHit.threatCategory || selectedHit.category}
                </span>
              </div>
              <span className="text-[10px] text-sky-200 font-bold shrink-0">
                {selectedHit.status || 200}
              </span>
            </div>
            <div className="text-slate-300 text-[10px] truncate mt-0.5">
              <span className="text-sky-300 font-semibold">
                {selectedHit.domain || 'ybl250.online'}
              </span>{' '}
              | ID: <strong className="text-white">{selectedHit.targetId || selectedHit.id}</strong> |{' '}
              {selectedHit.threatStatus === 'INTERCEPTED' || selectedHit.tollTriggered
                ? 'INTERCEPTED (VAULTED)'
                : 'LOGGED'}{' '}
              | PATH: {selectedHit.path}
            </div>
          </div>
        ) : (
          <div className="bg-[#030916]/90 border border-sky-500/35 px-3 py-2 rounded-lg text-[11px] font-mono text-slate-300">
            VIDEO INTERCEPT FEED ARMED &bull; AWAITING LIVE NETWORK INGRESS
          </div>
        )}
      </div>
    </div>
  );
};
