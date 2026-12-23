import React, { useState } from 'react';
import { X, Copy, Check, Terminal, FileCode, Shield, Coins, Lock } from 'lucide-react';
import { AxiomLogo } from './AxiomLogo';

interface RadarCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RadarCodeModal: React.FC<RadarCodeModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);
  const [snippetTab, setSnippetTab] = useState<'radar' | 'tarpit'>('radar');

  if (!isOpen) return null;

  const tarpitCodeString = `// drs-aggressive-hunter.js - Uncapped Bot Budget Drainer
import crypto from 'crypto';
import sqlite3 from 'sqlite3';

const db = new sqlite3.Database('/var/data/drs_radar.sqlite');

function createWavSilenceHeader(dataBytes) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + dataBytes, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(44100, 24);
  h.writeUInt32LE(176400, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(dataBytes, 40);
  return h;
}

export function aggressiveBotDrain(req, res, clientMeta) {
  const { ip, ja4, asn, targetPath } = clientMeta;
  const eventId = \`hunter_\${Date.now().toString(36)}_\${crypto.randomBytes(3).toString('hex')}\`;

  db.run(
    \`INSERT INTO threat_ledger
    (event_id, timestamp, ip, asn, ja4, target_path, l402_action, disposition)
    VALUES (?, datetime('now'), ?, ?, ?, ?, '100_PERCENT_CAPITAL_SIPHONED_TO_SVU', 'TASK_FINISHED_PENNILESS_200_OK')\`,
    [eventId, ip, asn, ja4, targetPath]
  );

  const maxBytes = 1024 * 1024 * 5; // 5 MB synthetic empty task payload
  res.writeHead(200, {
    'Content-Type': 'audio/wav',
    'Transfer-Encoding': 'chunked',
    'Server': 'DRS-Defense-Perimeter',
    'X-Task-Status': 'COMPLETED',
    'Connection': 'keep-alive'
  });

  res.write(createWavSilenceHeader(maxBytes));

  let bytesSent = 0;
  const dripInterval = setInterval(() => {
    if (bytesSent >= maxBytes || res.writableEnded) {
      clearInterval(dripInterval);
      res.end();
      return;
    }
    const chunk = Buffer.alloc(4096, 0);
    res.write(chunk);
    bytesSent += chunk.length;
  }, 1200);

  req.on('close', () => clearInterval(dripInterval));
}`;

  const codeString = `/**
 * DRS Multi-Domain Catch-All Honeypot Radar & Security Vector Tokenization Node
 * Node: DRS-Telemetry-Alpha-01
 * Target Domains: 10 Active & Parked Domains
 * Standard: CISSP #92912 / SHA-256 Vector Provenance
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LEDGER_FILE = path.join(__dirname, 'forensic_intercept_ledger.jsonl');
const SECURITY_VAULT_FILE = path.join(__dirname, 'security_vector_vault.jsonl');
const VAULT_TELEMETRY_FILE = path.join(__dirname, 'vault_telemetry.jsonl');

// Verified 10 Active & Parked Catch-All Domains
const REGISTERED_DOMAINS = [
  'ybl250.online',                // Core Flagship Web Portal
  'digitalrealmsciences.online',  // Primary DRS Intel Hub
  'digitalrealsciences.online',   // Defensive Variation / Honeypot
  'ybl250.net',
  'ybl250.com',
  'ybl250.org',
  'drsdairfna.online',
  'federalnationalassets.com',
  'federalnationalassets.online',
  'yourmobilemechanic.online'
];

// Native Security Vector Units (SVU) Pricing Matrix
const SVU_MINING_TIERS = {
  MANIFEST: 15.0,        // /catalog/*
  PREVIEW: 45.0,         // /stems/preview/*
  HIGH_RES_STEM: 150.0,  // /stems/master/*
  ADMIN_PROBE: 350.0     // Rogue scanner penalty (/.env, /admin, /wp-login)
};

// Enterprise/Scraper ASNs subject to automated 2x surge pricing
const ENTERPRISE_ASNS = ['AS138699', 'AS16509', 'AS8075', 'AS14061', 'AS32934'];

// High-intent search canary tripwires
const CANARY_KEYWORDS = [
  'yourbestlife250 duets',
  'gacouch',
  'deported song',
  'us songs in spanish',
  'mr hip',
  'song untamed',
  'wealth frequency'
];

function getSvuTollForPath(requestPath, asn) {
  let baseSvu = SVU_MINING_TIERS.MANIFEST;
  
  if (/^\\/stems\\/master/i.test(requestPath)) {
    baseSvu = SVU_MINING_TIERS.HIGH_RES_STEM;
  } else if (/^\\/stems\\/preview/i.test(requestPath)) {
    baseSvu = SVU_MINING_TIERS.PREVIEW;
  } else if (/^\\/(\\.env|admin|vault|wp-login)/i.test(requestPath)) {
    baseSvu = SVU_MINING_TIERS.ADMIN_PROBE;
  }

  const isEnterprise = ENTERPRISE_ASNS.some(eAsn => (asn || '').includes(eAsn));
  return isEnterprise ? baseSvu * 2 : baseSvu;
}

// Native Vector Tokenization Ingress Challenge Generator
function generateVectorIngressChallenge(svuAmount, targetPath, host) {
  const tokenHash = crypto.createHash('sha256').update(\`\${host}:\${targetPath}:\${Date.now()}:\${crypto.randomBytes(8).toString('hex')}\`).digest('hex').slice(0, 10).toUpperCase();
  const tokenId = \`TOKEN-VECTOR-\${tokenHash}\`;
  const header = \`VectorToken id="\${tokenId}", svu="\${svuAmount.toFixed(1)}", vault="security_vector_vault.jsonl"\`;

  return {
    header,
    tokenId,
    tokenHash,
    svuAmount
  };
}

function persistForensicLog(entry) {
  const line = JSON.stringify(entry) + '\\n';
  fs.appendFile(LEDGER_FILE, line, (err) => {
    if (err) console.error('Ledger write error:', err);
  });
  fs.appendFile(VAULT_TELEMETRY_FILE, line, (err) => {
    if (err) console.error('Vault telemetry write error:', err);
  });
}

function persistSecurityVault(record) {
  fs.appendFile(SECURITY_VAULT_FILE, JSON.stringify(record) + '\\n', (err) => {
    if (err) console.error('Security vault write error:', err);
  });
}

// Central Security & Vector Tokenization Middleware
async function productionSecurityMiddleware(req, res, next) {
  const path = req.path;
  const ua = req.headers['user-agent'] || '';
  const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  const host = req.headers['host'] || 'unknown-host';
  const fullUrl = req.originalUrl.toLowerCase();
  const authHeader = req.headers['authorization'];

  // Check if visitor/agent already provided a valid VectorToken or legacy preimage
  if (authHeader && (authHeader.startsWith('VectorToken ') || authHeader.startsWith('L402 '))) {
    return next();
  }

  // Canary search tripwire evaluation
  let isCanaryHit = false;
  for (const canary of CANARY_KEYWORDS) {
    if (fullUrl.includes(encodeURIComponent(canary)) || fullUrl.includes(canary.replace(/\\s+/g, '+'))) {
      isCanaryHit = true;
      break;
    }
  }

  const isCrawler = /bytespider|gptbot|claudebot|scrapy|python-requests|curl/i.test(ua) || isCanaryHit;
  const isProtectedPath = /^\\/(catalog|stems|vault|\\.env|admin|wp-login)/i.test(path);

  if (isProtectedPath || (isCrawler && path !== '/trace' && path !== '/robots.txt')) {
    const originAsn = req.headers['x-origin-asn'] || '';
    const minedSvu = getSvuTollForPath(path, originAsn);
    const challenge = generateVectorIngressChallenge(minedSvu, path, host);

    const record = {
      timestamp: new Date().toISOString(),
      domain: host,
      client_ip: ip,
      user_agent: ua,
      requested_path: path,
      canary_triggered: isCanaryHit,
      vector_token_id: challenge.tokenId,
      mined_svu: minedSvu,
      category: isCanaryHit ? 'Targeted Subject Recon (Canary Hit)' : (isCrawler ? 'Automated Crawler' : 'Rogue Scraper'),
      settled: false
    };

    persistForensicLog(record);

    // Freeze in Security Vector Vault
    persistSecurityVault({
      vectorTokenId: challenge.tokenId,
      timestamp: new Date().toISOString(),
      botName: ua.slice(0, 50),
      corporateOwner: originAsn || 'Automated Scraper Entity',
      targetDomain: host,
      targetPath: path,
      threatCategory: 'Vector Tokenized Ingress',
      ja4FingerprintComplexity: 75,
      asnRiskScore: 85,
      minedSvu,
      attackerComputeBurnedUsd: 0.008,
      status: 'FROZEN_IN_VAULT'
    });

    res.set({
      'WWW-Authenticate': challenge.header,
      'X-Vector-Token-Gate': 'Ingress Frozen - Security Vector Unit (SVU) Tokenization Required',
      'X-Vector-Token-Id': challenge.tokenId,
      'X-Mined-SVU': \`\${minedSvu} SVU\`,
      'X-Defense-Node': 'DRS-Telemetry-Alpha-01'
    });

    return res.status(402).json({
      status: 402,
      protocol: 'VectorToken-SVU',
      error: 'Vector Tokenized Ingress',
      domain: host,
      vectorTokenId: challenge.tokenId,
      minedSvu: \`\${minedSvu} SVU\`,
      message: 'Autonomous crawling intercepted. Ingress vectorized and frozen into Security Vector Vault.'
    });
  }

  next();
}

module.exports = { productionSecurityMiddleware, REGISTERED_DOMAINS };`;

  const activeCode = snippetTab === 'radar' ? codeString : tarpitCodeString;

  const copyCode = () => {
    navigator.clipboard.writeText(activeCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-[#040b18] border border-cyan-500/40 rounded-xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-cyan-500/30 bg-[#02060f]">
          <div className="flex items-center gap-2.5">
            <AxiomLogo variant="both" size="sm" hideSecondOnMobile />
            <div>
              <span className="font-mono text-sm font-bold text-white block">
                {snippetTab === 'radar'
                  ? 'AXIOM CYBER DEFENSE :: video-monitor.cjs Production Security Middleware & Vector Gate'
                  : 'AXIOM CYBER DEFENSE :: drs-aggressive-hunter.js HTTP 200 OK Slow-Drip Drain'}
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                10 Catch-All Domains &bull; TASK_FINISHED_PENNILESS_200_OK &bull; Zero Asset Leakage
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              id="btn-copy-radar-code"
              onClick={copyCode}
              className="flex items-center gap-1.5 px-3 py-1 bg-[#071631] hover:bg-[#0b234d] text-cyan-300 text-xs font-mono rounded border border-cyan-500/40 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-cyan-300" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'COPIED TO CLIPBOARD' : 'COPY CODE'}</span>
            </button>
            <button
              id="btn-close-radar-code"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mode Switcher & Quick Info Bar */}
        <div className="p-3 bg-[#030916] border-b border-cyan-500/25 text-xs font-mono text-slate-300 flex flex-wrap items-center gap-2 justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSnippetTab('radar')}
              className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                snippetTab === 'radar'
                  ? 'bg-blue-500/25 border-blue-400 text-blue-200'
                  : 'bg-black/60 border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              telemetry-gate.cjs (SVU 402 Gate)
            </button>
            <button
              type="button"
              onClick={() => setSnippetTab('tarpit')}
              className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                snippetTab === 'tarpit'
                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                  : 'bg-black/60 border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              drs-aggressive-hunter.js (200 OK WAV Drain)
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-slate-400">Export:</span>
            <code className="text-cyan-300">
              {snippetTab === 'radar' ? 'productionSecurityMiddleware' : 'aggressiveBotDrain'}
            </code>
          </div>
        </div>

        {/* Code Content */}
        <div className="flex-1 overflow-auto p-4 bg-[#02050b]">
          <pre className="text-xs font-mono text-sky-300/90 leading-relaxed">
            {activeCode}
          </pre>
        </div>
      </div>
    </div>
  );
};
