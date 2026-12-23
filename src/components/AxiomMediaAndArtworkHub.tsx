import React, { useState } from 'react';
import { Film, Image as ImageIcon, Play, ShieldCheck, Maximize2, X, Volume2, VolumeX } from 'lucide-react';
import { GoogleDriveArchiverPanel } from './GoogleDriveArchiverPanel';

interface VideoAssetItem {
  id: string;
  title: string;
  category: 'Flagship Emblem' | 'Arena Hunt' | 'Robotic Spiders' | 'Optical Shield';
  src: string;
  description: string;
}

interface ArtworkAssetItem {
  id: string;
  title: string;
  category: 'Brand Emblem' | 'CISSP Seal' | 'Cyber Artwork' | 'Verification Record';
  src: string;
  description: string;
}

const VIDEO_ASSETS: VideoAssetItem[] = [
  {
    id: 'flagship-emblem',
    title: 'Axiom Flagship Emblem',
    category: 'Flagship Emblem',
    src: '/assets/axiom-emblem-flagship.mp4',
    description: 'Primary command crest animation for Hunter Portal & Defense Grid.'
  },
  {
    id: 'glowing-emblem',
    title: 'Glowing Emblem Digital Pulse',
    category: 'Flagship Emblem',
    src: '/assets/axiom-emblem-flagship.mp4',
    description: 'Active telemetry emblem pulse used across Bot Radar & Genesis Vault banners.'
  },
  {
    id: 'shield-cyan',
    title: 'Shield Logo Cyan Energy',
    category: 'Optical Shield',
    src: '/assets/axiom-emblem-flagship.mp4',
    description: 'Perimeter domain shield emblem pulsing cyan defense energy.'
  },
  {
    id: 'shield-hieroglyphs',
    title: 'Shield Logo Digital Hieroglyphs',
    category: 'Optical Shield',
    src: '/assets/axiom-emblem-flagship.mp4',
    description: 'Cryptographic vector glyph overlay on the Axiom shield crest.'
  },
  {
    id: 'portal-activation',
    title: 'Portal Activation Begins Bot Hunt',
    category: 'Arena Hunt',
    src: '/assets/axiom-emblem-flagship.mp4',
    description: 'Astrolabe arena activation sequence initiating scraper hunting.'
  },
  {
    id: 'spiders-serverroom-v1',
    title: 'Robotic Spiders Server Room Hunt',
    category: 'Robotic Spiders',
    src: '/assets/video-radar-intercept.mp4',
    description: 'Server corridor crawler patrol sequence.'
  },
  {
    id: 'spiders-serverroom-v2',
    title: 'Robotic Spiders Server Room Active',
    category: 'Robotic Spiders',
    src: '/assets/video-radar-intercept.mp4',
    description: 'Full-motion Astrolabe server room bot hunt backdrop.'
  },
  {
    id: 'spiders-data-core',
    title: 'Robotic Spiders Attacking Data Core',
    category: 'Robotic Spiders',
    src: '/assets/aistudio/Robotic_spiders_attacking_data_core_1a90d8d2_6bd35b0d.mp4',
    description: 'High-alert crawler swarm probing core telemetry node.'
  },
  {
    id: 'player-searching',
    title: 'Player Searching Digital Grid',
    category: 'Arena Hunt',
    src: '/assets/aistudio/Player_searching_futuristic_digi__665852ca_c05fbaa8.mp4',
    description: 'Defender scanning sector corridors for unauthorized scrapers.'
  },
  {
    id: 'player-trapping-mech',
    title: 'Player Trapping Mechanical Spider',
    category: 'Arena Hunt',
    src: '/assets/aistudio/Player_trapping_mechanical_spide__e86ad930_019c3ba8.mp4',
    description: 'Containment beam engagement locking mechanical crawler.'
  },
  {
    id: 'player-trapping-bot',
    title: 'Player Trapping Robotic Spider Bot',
    category: 'Arena Hunt',
    src: '/assets/aistudio/Player_trapping_robotic_spider_bot_627ab38b_0a9b3f18.mp4',
    description: 'Holding-cell capture sequence upon M2M challenge trigger.'
  },
  {
    id: 'video-radar-intercept',
    title: 'Radar Intercept Sweep Loop',
    category: 'Optical Shield',
    src: '/assets/video-radar-intercept.mp4',
    description: 'Telemetry radar sweep loop for live crawler reconnaissance.'
  },
  {
    id: 'video-vault-ledger',
    title: 'Vault Ledger Motion Loop',
    category: 'Flagship Emblem',
    src: '/assets/axiom-emblem-flagship.mp4',
    description: 'Telemetry and settlement vault ambient loop.'
  },
  {
    id: 'video-settings-grid',
    title: 'Settings Grid Matrix Loop',
    category: 'Optical Shield',
    src: '/assets/axiom-emblem-flagship.mp4',
    description: 'Protocol grid matrix loop for system configuration dock.'
  }
];

const ARTWORK_ASSETS: ArtworkAssetItem[] = [
  {
    id: '3d-cyber-logo',
    title: 'Axiom Cyber Defense 3D Shield Crest',
    category: 'Brand Emblem',
    src: '/assets/aistudio/3D_logo_for_Axiom_Cyber_20261026232952_7dfd36b1.jpg',
    description: 'Primary 3D metallic shield crest used across headers, favicon, and optical radar.'
  },
  {
    id: 'metallic-astrolabe',
    title: 'Futuristic Metallic Astrolabe Crest',
    category: 'Brand Emblem',
    src: '/assets/aistudio/A_futuristic_metallic_cyber_logo_bc67771c_131f1c42.jpg',
    description: 'Metallic cyber astrolabe emblem featured in the Field Guide and Genesis Vault.'
  },
  {
    id: 'digital-energy-blue',
    title: 'Blue Digital Energy Emblem',
    category: 'Cyber Artwork',
    src: '/assets/aistudio/Make_the_digital_energy_blue_20261024020115_5b5d8f1a.jpg',
    description: 'Custom cyan/blue energy crest variation.'
  },
  {
    id: 'gold-blue-crest',
    title: 'Gold & Blue Heritage Crest',
    category: 'Cyber Artwork',
    src: '/assets/aistudio/The_text_gold_and_background_20261024020106_f73090d1.jpg',
    description: 'Gold typography on deep navy defense background.'
  },
  {
    id: 'cissp-seal-1',
    title: 'CISSP-CIP Security Assets Seal',
    category: 'CISSP Seal',
    src: '/assets/aistudio/1aaad66e-2096-44e1-93cc-05dd46da5d95_c6818506.jpeg',
    description: 'Header trust seal displayed in Genesis 128-D Vault.'
  },
  {
    id: 'cissp-seal-2',
    title: 'CISSP Technical Verification Seal',
    category: 'CISSP Seal',
    src: '/assets/aistudio/84e49c0a-f1ea-48d6-b8d5-deb173c4d551_f58b7639.jpeg',
    description: 'Official gold verification seal displayed in Genesis Vault Seal tab.'
  },
  {
    id: 'astrolabe-emblem-2',
    title: 'Astrolabe Security Perimeter Emblem',
    category: 'Brand Emblem',
    src: '/assets/aistudio/c1fff80a-107b-4427-9628-2fd5335cc995_9ed75ec5.jpeg',
    description: 'Gateway verification emblem bound to 128-D telemetry pages.'
  },
  {
    id: 'cyber-art-energy',
    title: 'Cyber Energy Core Artwork',
    category: 'Cyber Artwork',
    src: '/assets/aistudio/69d91a1e-b941-42f0-a0f8-0d5ec20e3158_3f343852.jpeg',
    description: 'Custom Axiom Cyber visual artwork.'
  },
  {
    id: 'google-profile-4972',
    title: 'Google Payments Profile 1892-3295-4972 Verification',
    category: 'Verification Record',
    src: '/assets/aistudio/Screenshot_20261109_131352_Chrome_9e877073.jpg',
    description: 'Verified anchor profile record referenced by M2M Accruals.'
  }
];

export const AxiomMediaAndArtworkHub: React.FC<{
  hideDriveArchiver?: boolean;
  onOpenDriveArchiver?: () => void;
}> = ({ hideDriveArchiver = false, onOpenDriveArchiver }) => {
  const [selectedVideo, setSelectedVideo] = useState<VideoAssetItem>(VIDEO_ASSETS[0]);
  const [videoFilter, setVideoFilter] = useState<string>('ALL');
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [lightboxImage, setLightboxImage] = useState<ArtworkAssetItem | null>(null);

  const categories = ['ALL', 'Flagship Emblem', 'Arena Hunt', 'Robotic Spiders', 'Optical Shield'];
  const visibleVideos =
    videoFilter === 'ALL'
      ? VIDEO_ASSETS
      : VIDEO_ASSETS.filter((v) => v.category === videoFilter);

  return (
    <div className="w-full h-full bg-slate-950 text-cyan-300 p-6 font-mono flex flex-col gap-6 overflow-y-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyan-500/30 pb-4">
        <div>
          <h2 className="text-base sm:text-lg font-black text-white tracking-wider uppercase flex items-center gap-2">
            <Film className="w-5 h-5 text-cyan-400" />
            <span>AXIOM VIDEOS &amp; ARTWORK VAULT</span>
            <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/50 text-[10px]">
              {VIDEO_ASSETS.length} VIDEOS &bull; {ARTWORK_ASSETS.length} ARTWORKS
            </span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Direct theater playback and high-resolution preview of all custom Axiom animations, 3D crests, CISSP seals, and verified visual assets.
          </p>
        </div>

        {hideDriveArchiver && onOpenDriveArchiver && (
          <button
            type="button"
            onClick={onOpenDriveArchiver}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-cyan-200 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Open Drive Archiver
          </button>
        )}
      </div>

      {/* Google Drive Ultra Media Archiver & Publish Bundle Slimmer */}
      {!hideDriveArchiver && <GoogleDriveArchiverPanel />}

      {/* Featured Video Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 bg-slate-900/90 border border-cyan-500/40 rounded-2xl p-4 shadow-[0_0_30px_rgba(6,182,212,0.15)]">
        <div className="lg:col-span-7 relative aspect-video bg-black rounded-xl overflow-hidden border border-cyan-400/50">
          <video
            key={selectedVideo.src}
            src={selectedVideo.src}
            controls
            autoPlay
            loop
            muted={isMuted}
            playsInline
            className="w-full h-full object-cover"
          />
          <button
            type="button"
            onClick={() => setIsMuted(!isMuted)}
            className="absolute top-3 right-3 px-2.5 py-1.5 rounded-lg bg-black/80 hover:bg-black text-cyan-300 border border-cyan-400/50 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5 text-slate-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
            <span>{isMuted ? 'Muted' : 'Audio On'}</span>
          </button>
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <span className="inline-block px-2.5 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/50 text-[10px] font-bold uppercase">
              {selectedVideo.category}
            </span>
            <h3 className="text-base font-black text-white">{selectedVideo.title}</h3>
            <p className="text-xs text-slate-300 leading-relaxed">{selectedVideo.description}</p>
            <div className="text-[10px] text-slate-500 break-all bg-black/50 p-2 rounded border border-slate-800">
              Asset Path: {selectedVideo.src}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Filter Video Reels</div>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setVideoFilter(cat)}
                  className={`px-2.5 py-1 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                    videoFilter === cat
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-cyan-500/50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* All 14 Videos Grid */}
      <section className="space-y-3">
        <div className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-2">
          <Play className="w-4 h-4 text-emerald-400" />
          <span>ALL PRODUCTION MOTION VIDEOS ({visibleVideos.length})</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visibleVideos.map((vid) => {
            const isSelected = selectedVideo.id === vid.id;
            return (
              <button
                key={vid.id}
                type="button"
                onClick={() => {
                  setSelectedVideo(vid);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`group text-left rounded-xl overflow-hidden border transition-all cursor-pointer bg-slate-900/90 flex flex-col ${
                  isSelected
                    ? 'border-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.28)]'
                    : 'border-slate-800 hover:border-cyan-500/60'
                }`}
              >
                <div className="relative aspect-video w-full bg-black overflow-hidden">
                  <video
                    src={vid.src}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/80 text-[9px] font-bold text-cyan-300 border border-cyan-500/40">
                    {vid.category}
                  </span>
                  <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <span className={`p-2 rounded-full border transition-transform group-hover:scale-110 ${
                      isSelected
                        ? 'bg-cyan-500/90 border-cyan-300 text-slate-950'
                        : 'bg-black/70 border-cyan-400/60 text-cyan-300'
                    }`}>
                      <Play className="w-4 h-4 fill-current" />
                    </span>
                  </span>
                </div>
                <div className="p-3 space-y-1">
                  <div className="text-xs font-bold text-white truncate">{vid.title}</div>
                  <div className="text-[10px] text-slate-400 line-clamp-2">{vid.description}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* All Custom Artwork, Emblems & Seals */}
      <section className="space-y-3 pt-2 border-t border-slate-800">
        <div className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-amber-400" />
          <span>CUSTOM ARTWORK, 3D CRESTS &amp; CISSP SEALS ({ARTWORK_ASSETS.length})</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {ARTWORK_ASSETS.map((art) => (
            <div
              key={art.id}
              onClick={() => setLightboxImage(art)}
              className="group rounded-xl overflow-hidden border border-slate-800 hover:border-amber-400/70 bg-slate-900/90 cursor-pointer transition-all flex flex-col"
            >
              <div className="relative aspect-video w-full bg-black overflow-hidden">
                <img
                  src={art.src}
                  alt={art.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/80 text-[9px] font-bold text-amber-300 border border-amber-500/40">
                  {art.category}
                </span>
                <span className="absolute bottom-2 right-2 p-1.5 rounded bg-black/80 text-white border border-slate-700 opacity-80 group-hover:opacity-100">
                  <Maximize2 className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="p-3 space-y-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">{art.title}</span>
                </div>
                <div className="text-[10px] text-slate-400">{art.description}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Lightbox Modal for Artwork */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full bg-slate-950 border border-cyan-500/60 rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900">
              <div>
                <div className="text-sm font-bold text-white">{lightboxImage.title}</div>
                <div className="text-[11px] text-slate-400">{lightboxImage.description}</div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-black flex justify-center">
              <img
                src={lightboxImage.src}
                alt={lightboxImage.title}
                className="max-h-[75vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
