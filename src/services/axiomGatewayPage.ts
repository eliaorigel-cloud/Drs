/**
 * Axiom • Security Zero-Trust Infrastructure & Monetization Gateway
 * Standalone Portal Generator
 * Authority: CISSP #92912 • Gary A. Couch, CIP
 * Entity: YourBestLife LLC (DBA YBL250)
 * Standard: SHA-256 / C2PA Vector Provenance
 */

export function getAxiomGatewayHTML(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Axiom Cyber Defense &bull; Axiom Security Zero-Trust Gateway</title>
    <meta name="description" content="Axiom Cyber Defense &amp; Axiom Security Zero-Trust Infrastructure &amp; Monetization Gateway: Real-time bot vector tokenization and native Security Vector Unit (SVU) arcade telemetry.">
    <link rel="icon" type="image/jpeg" href="/assets/aistudio/3D_logo_for_Axiom_Cyber_20261026232952_7dfd36b1.jpg">
    <style>
        :root {
            --bg-color: #02050b;
            --panel-bg: rgba(7, 17, 36, 0.88);
            --border-cyan: #00f0ff;
            --border-green: #38bdf8;
            --border-gold: #60a5fa;
            --text-main: #e2e8f0;
            --text-dim: #94a3b8;
            --gold-accent: #60a5fa;
            --red-accent: #0284c7;
            --purple-accent: #38bdf8;
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
        }

        body {
            background-color: var(--bg-color);
            color: var(--text-main);
            background-image: radial-gradient(circle at 50% 20%, #0a2548 0%, #02050b 70%);
            min-height: 100vh;
            overflow-x: hidden;
            line-height: 1.5;
        }

        /* Top Bar & Metrics Navigation */
        .top-nav {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 15px 40px;
            background: rgba(3, 7, 18, 0.95);
            border-bottom: 1px solid var(--border-cyan);
            position: sticky;
            top: 0;
            z-index: 100;
            backdrop-filter: blur(10px);
        }

        .logo-group {
            display: flex;
            align-items: center;
            gap: 12px;
        }

        .logo-title {
            font-size: 22px;
            font-weight: 800;
            letter-spacing: 2px;
            color: #fff;
            text-transform: uppercase;
        }

        .logo-sub {
            color: var(--border-cyan);
            font-size: 11px;
            letter-spacing: 1px;
            text-transform: uppercase;
        }

        .nav-links {
            display: flex;
            align-items: center;
            gap: 20px;
        }

        .nav-link {
            color: var(--text-dim);
            text-decoration: none;
            font-size: 13px;
            font-weight: 600;
            transition: color 0.2s;
        }

        .nav-link:hover {
            color: var(--border-cyan);
        }

        .metrics-group {
            display: flex;
            align-items: center;
            gap: 15px;
        }

        .coin-badge {
            background: rgba(96, 165, 250, 0.12);
            border: 1px solid var(--gold-accent);
            padding: 8px 18px;
            border-radius: 20px;
            color: var(--gold-accent);
            font-weight: 700;
            font-size: 14px;
            display: flex;
            align-items: center;
            gap: 8px;
            box-shadow: 0 0 10px rgba(96, 165, 250, 0.22);
            font-family: monospace;
        }

        .harvest-badge {
            background: rgba(56, 189, 248, 0.12);
            border: 1px solid var(--border-green);
            padding: 8px 18px;
            border-radius: 20px;
            color: var(--border-green);
            font-weight: 700;
            font-size: 14px;
            display: flex;
            align-items: center;
            gap: 8px;
            box-shadow: 0 0 10px rgba(56, 189, 248, 0.22);
            font-family: monospace;
        }

        /* Executive Briefing Hero Section */
        .hero-container {
            max-width: 1240px;
            margin: 40px auto;
            display: grid;
            grid-template-columns: 420px 1fr;
            gap: 40px;
            padding: 0 20px;
            align-items: center;
        }

        @media (max-width: 900px) {
            .hero-container {
                grid-template-columns: 1fr;
            }
            .top-nav {
                padding: 15px 20px;
                flex-direction: column;
                gap: 15px;
            }
            .nav-links {
                flex-wrap: wrap;
                justify-content: center;
            }
        }

        .briefing-card {
            background: var(--panel-bg);
            border: 1px solid var(--border-cyan);
            border-radius: 12px;
            padding: 25px;
            box-shadow: 0 0 25px rgba(0, 240, 255, 0.15);
            position: relative;
        }

        .briefing-card img {
            width: 100%;
            border-radius: 8px;
            border: 1px solid rgba(0, 240, 255, 0.4);
            margin-bottom: 20px;
            background: #000;
            display: block;
        }

        .briefing-card-badge {
            display: inline-block;
            font-size: 10px;
            font-family: monospace;
            padding: 3px 8px;
            border-radius: 4px;
            background: rgba(0, 240, 255, 0.15);
            color: var(--border-cyan);
            border: 1px solid rgba(0, 240, 255, 0.4);
            font-weight: bold;
            margin-bottom: 12px;
        }

        .briefing-stats {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
            margin-top: 15px;
            padding-top: 15px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            font-size: 12px;
            font-family: monospace;
        }

        .briefing-stat-label {
            color: var(--text-dim);
            font-size: 10px;
        }

        .briefing-stat-val {
            color: #fff;
            font-weight: bold;
            font-size: 13px;
        }

        .hero-text h1 {
            font-size: 36px;
            letter-spacing: 1px;
            margin-bottom: 12px;
            color: #fff;
            line-height: 1.2;
        }

        .hero-text .tagline {
            color: var(--border-cyan);
            font-size: 15px;
            font-weight: 600;
            margin-bottom: 16px;
            text-transform: uppercase;
            letter-spacing: 1.5px;
        }

        .warning-box {
            background: rgba(0, 240, 255, 0.08);
            border-left: 4px solid var(--border-cyan);
            padding: 16px 20px;
            margin: 20px 0;
            border-radius: 0 8px 8px 0;
            font-size: 13px;
            line-height: 1.6;
            color: #d1ecf1;
        }

        .hero-actions {
            display: flex;
            gap: 15px;
            margin-top: 25px;
            flex-wrap: wrap;
        }

        .btn-primary {
            background: var(--border-cyan);
            color: #000;
            border: none;
            padding: 12px 24px;
            border-radius: 8px;
            font-weight: bold;
            font-size: 13px;
            letter-spacing: 0.5px;
            cursor: pointer;
            text-decoration: none;
            transition: all 0.2s;
            display: inline-flex;
            align-items: center;
            gap: 8px;
        }

        .btn-primary:hover {
            box-shadow: 0 0 15px var(--border-cyan);
            transform: translateY(-1px);
        }

        .btn-secondary {
            background: transparent;
            color: var(--border-green);
            border: 1px solid var(--border-green);
            padding: 12px 24px;
            border-radius: 8px;
            font-weight: bold;
            font-size: 13px;
            letter-spacing: 0.5px;
            cursor: pointer;
            text-decoration: none;
            transition: all 0.2s;
            display: inline-flex;
            align-items: center;
            gap: 8px;
        }

        .btn-secondary:hover {
            background: rgba(56, 189, 248, 0.12);
            box-shadow: 0 0 15px rgba(56, 189, 248, 0.3);
        }

        /* 3-Tier Monetization Section */
        .section-container {
            max-width: 1240px;
            margin: 60px auto;
            padding: 0 20px;
        }

        .section-header {
            text-align: center;
            margin-bottom: 35px;
        }

        .section-title {
            font-size: 26px;
            font-weight: 800;
            color: #fff;
            letter-spacing: 1px;
            text-transform: uppercase;
        }

        .section-subtitle {
            color: var(--border-cyan);
            font-size: 13px;
            margin-top: 6px;
            font-family: monospace;
        }

        .tiers-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
            gap: 25px;
        }

        .tier-card {
            background: var(--panel-bg);
            border: 1px solid rgba(56, 189, 248, 0.18);
            border-radius: 14px;
            padding: 30px;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            position: relative;
            transition: all 0.3s;
        }

        .tier-card:hover {
            transform: translateY(-3px);
            border-color: var(--border-cyan);
            box-shadow: 0 10px 30px rgba(0, 240, 255, 0.15);
        }

        .tier-card.featured {
            border: 2px solid var(--gold-accent);
            box-shadow: 0 0 25px rgba(96, 165, 250, 0.2);
        }

        .tier-badge {
            font-size: 10px;
            font-family: monospace;
            padding: 3px 8px;
            border-radius: 4px;
            font-weight: bold;
            display: inline-block;
            margin-bottom: 12px;
        }

        .tier-price {
            font-size: 28px;
            font-weight: 800;
            color: #fff;
            margin: 10px 0 15px;
            font-family: monospace;
        }

        .tier-price span {
            font-size: 13px;
            color: var(--text-dim);
            font-weight: normal;
        }

        .tier-features {
            list-style: none;
            margin: 20px 0;
            font-size: 13px;
        }

        .tier-features li {
            padding: 8px 0;
            border-bottom: 1px solid rgba(255, 255, 255, 0.05);
            display: flex;
            align-items: flex-start;
            gap: 10px;
        }

        .tier-features li::before {
            content: "✓";
            color: var(--border-green);
            font-weight: bold;
        }

        .tier-tool {
            margin-top: 15px;
            background: rgba(0, 0, 0, 0.4);
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 8px;
            padding: 15px;
        }

        .tier-tool input, .tier-tool textarea {
            width: 100%;
            background: #04070a;
            border: 1px solid #1a2c3a;
            color: #fff;
            padding: 8px 12px;
            border-radius: 6px;
            font-family: monospace;
            font-size: 12px;
            margin-bottom: 10px;
            outline: none;
        }

        .tier-tool input:focus, .tier-tool textarea:focus {
            border-color: var(--border-cyan);
        }

        .tier-tool button {
            width: 100%;
            padding: 9px;
            border-radius: 6px;
            font-weight: bold;
            font-size: 12px;
            cursor: pointer;
            border: none;
            transition: all 0.2s;
        }

        .tool-result {
            margin-top: 10px;
            padding: 10px;
            background: #04090e;
            border-radius: 6px;
            font-family: monospace;
            font-size: 11px;
            color: var(--border-green);
            white-space: pre-wrap;
            display: none;
        }

        /* Powerup Store Strip */
        .store-strip {
            background: linear-gradient(135deg, rgba(10, 37, 68, 0.9) 0%, rgba(3, 7, 18, 0.95) 100%);
            border: 1px solid var(--border-green);
            border-radius: 16px;
            padding: 30px;
            margin: 40px auto;
            max-width: 1240px;
            box-shadow: 0 0 30px rgba(56, 189, 248, 0.16);
        }

        .store-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
            gap: 20px;
            margin-top: 25px;
        }

        .store-item {
            background: rgba(4, 10, 22, 0.85);
            border: 1px solid rgba(56, 189, 248, 0.35);
            border-radius: 10px;
            padding: 20px;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
        }

        .store-cost {
            color: var(--gold-accent);
            font-size: 18px;
            font-weight: bold;
            font-family: monospace;
            margin: 8px 0;
        }

        /* Footer */
        .footer {
            border-top: 1px solid rgba(0, 240, 255, 0.2);
            padding: 40px 20px;
            text-align: center;
            font-size: 12px;
            color: var(--text-dim);
            background: #040608;
            margin-top: 80px;
        }

        .footer-links {
            display: flex;
            justify-content: center;
            gap: 20px;
            margin-bottom: 15px;
            flex-wrap: wrap;
        }

        .footer-links a {
            color: var(--border-cyan);
            text-decoration: none;
        }

        .footer-links a:hover {
            text-decoration: underline;
        }
    </style>
</head>
<body>

    <!-- Top Bar & Metrics Navigation -->
    <header class="top-nav">
        <div class="logo-group">
            <img src="/assets/aistudio/3D_logo_for_Axiom_Cyber_20261026232952_7dfd36b1.jpg" alt="Axiom Cyber Defense" style="width:44px; height:44px; border-radius:10px; object-fit:cover; border:1.5px solid #00f0ff; box-shadow:0 0 15px rgba(0,240,255,0.35);">
            <img src="/assets/aistudio/c1fff80a-107b-4427-9628-2fd5335cc995_9ed75ec5.jpeg" alt="Axiom Security" style="width:44px; height:44px; border-radius:10px; object-fit:cover; border:1.5px solid #38bdf8; box-shadow:0 0 15px rgba(56,189,248,0.35);">
            <div>
                <div class="logo-title">Axiom Cyber Defense &bull; Axiom Security</div>
                <div class="logo-sub">Security Zero-Trust Infrastructure &bull; CISSP #92912</div>
            </div>
        </div>

        <nav class="nav-links">
            <a href="/" class="nav-link">&larr; Video Telemetry Console</a>
            <a href="/catalog/provenance-ledger" class="nav-link">Vector Provenance Schema</a>
            <a href="#tiers" class="nav-link">Access Tiers</a>
            <a href="#store" class="nav-link">SVU Store</a>
            <a href="/api/telemetry/ledger/download" class="nav-link">Download Ledger</a>
        </nav>

        <div class="metrics-group">
            <div class="coin-badge" id="top-coin-badge" title="Security Vector Units (SVU) Mined Vault Reserve">
                <span>🪙</span>
                <span id="svu-val">0.0 SVU</span>
            </div>
            <div class="harvest-badge" id="top-harvest-badge" title="Attacker Compute Harvested (SHA-256 Verified)">
                <span>⚡</span>
                <span id="harvest-val">0 MINTED</span>
            </div>
        </div>
    </header>

    <!-- Executive Briefing Hero Section -->
    <section class="hero-container">
        <!-- Left Briefing Card -->
        <div class="briefing-card">
            <span class="briefing-card-badge">M2M TELEMETRY NODE // CRYPTOGRAPHIC PERIMETER</span>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:16px;">
                <img src="/assets/aistudio/3D_logo_for_Axiom_Cyber_20261026232952_7dfd36b1.jpg" alt="Axiom Cyber Defense 3D Logo" style="margin-bottom:0; height:120px; object-fit:cover;">
                <img src="/assets/aistudio/c1fff80a-107b-4427-9628-2fd5335cc995_9ed75ec5.jpeg" alt="Axiom Security Astrolabe Logo" style="margin-bottom:0; height:120px; object-fit:cover;">
            </div>
            
            <div style="font-size:12px; color:#d1ecf1; font-weight:600;">
                CRYPTOGRAPHIC PROVENANCE &bull; SHA-256 / C2PA VERIFIED
            </div>
            <div style="font-size:11px; color:var(--text-dim); margin-top:4px;">
                Multi-dimensional vector mapping and trajectory tracking for autonomous perimeter inspection.
            </div>

            <div class="briefing-stats">
                <div>
                    <div class="briefing-stat-label">OPERATING ENTITY</div>
                    <div class="briefing-stat-val">YourBestLife LLC</div>
                </div>
                <div>
                    <div class="briefing-stat-label">AUTHORITY</div>
                    <div class="briefing-stat-val">CISSP #92912</div>
                </div>
                <div>
                    <div class="briefing-stat-label">PERIMETER MODE</div>
                    <div class="briefing-stat-val">x402 / L402 LIVE</div>
                </div>
                <div>
                    <div class="briefing-stat-label">ISNI CREDENTIAL</div>
                    <div class="briefing-stat-val">0000 0005 2901 4366</div>
                </div>
            </div>
        </div>

        <!-- Right Hero Text -->
        <div class="hero-text">
            <div class="tagline">ZERO TOLERANCE FOR SIMULATIONS OR PLACEHOLDERS</div>
            <h1>Security Zero-Trust Infrastructure &amp; Monetization Gateway</h1>
            
            <div class="warning-box">
                <strong>[ NOTICE TO ENTERPRISES &amp; SCRAPERS ]:</strong> All automated ingress across ybl250.online and registered defense perimeters is captured, vectorized, and converted into <strong>Security Vector Units (SVU)</strong>. Unauthorized scraping triggers automated post-infringement reconciliation, a 25-second compute exhaustion tarpit, and a deceptive HTTP 200 completion packet with 0 delta records.
            </div>

            <p style="font-size: 14px; color: var(--text-dim); line-height: 1.6;">
                Every incoming crawler brings raw compute overhead and structural metadata. Axiom's Vector Minting Engine converts bot compute signatures into native vault currency, locking unauthorized actors into token-backed automated reconciliation workflows.
            </p>

            <div class="hero-actions">
                <a href="#tiers" class="btn-primary">
                    <span>⚡ Access Gateway Portals</span>
                </a>
                <a href="/" class="btn-secondary">
                    <span>📡 Open Video Monitor Console</span>
                </a>
            </div>
        </div>
    </section>

    <!-- 3-Tier Access Gateway Section -->
    <section class="section-container" id="tiers">
        <div class="section-header">
            <div class="section-title">Identity-Based Access Control (RBAC) Gateways</div>
            <div class="section-subtitle">Multi-tier role-based access control hardcoded to live database verification gates</div>
        </div>

        <div class="tiers-grid">
            <!-- TIER 1: CREATOR / CONSUMER PORTAL -->
            <div class="tier-card">
                <div>
                    <span class="tier-badge" style="background:rgba(0,240,255,0.15); color:var(--border-cyan); border:1px solid rgba(0,240,255,0.3);">
                        TIER 1 &bull; CREATOR / CONSUMER
                    </span>
                    <h3 style="color:#fff; font-size:18px;">Original Work Vector Scan</h3>
                    <div class="tier-price">$2.00<span>/mo base + $10.00/scan</span></div>
                    <p style="font-size:12px; color:var(--text-dim);">
                        1-minute vector scan for independent artists, creators, and authors to calculate asset complexity and tokenized yield.
                    </p>

                    <ul class="tier-features">
                        <li>Asset Complexity Index computation</li>
                        <li>Structural IP Density measurement</li>
                        <li>Tokenized Mining Yield telemetry</li>
                        <li>SHA-256 Security Provenance Header</li>
                    </ul>
                </div>

                <div class="tier-tool">
                    <div style="font-size:11px; color:var(--border-cyan); font-weight:bold; margin-bottom:6px;">TEST CREATOR AUDIT</div>
                    <textarea id="creator-sample-text" rows="2" placeholder="Paste lyrics, code, or article snippet..."></textarea>
                    <button style="background:var(--border-cyan); color:#000;" onclick="runCreatorAudit()">Calculate IP Density &amp; Yield</button>
                    <div class="tool-result" id="creator-result"></div>
                </div>
            </div>

            <!-- TIER 2: ENTERPRISE & COMPLIANCE PORTAL -->
            <div class="tier-card featured">
                <div>
                    <span class="tier-badge" style="background:rgba(96,165,250,0.15); color:var(--gold-accent); border:1px solid rgba(96,165,250,0.4);">
                        TIER 2 &bull; ENTERPRISE &amp; COMPLIANCE
                    </span>
                    <h3 style="color:#fff; font-size:18px;">Perimeter &amp; Pipeline Audit</h3>
                    <div class="tier-price">$150.00<span>/mo base + $500.00/scan</span></div>
                    <p style="font-size:12px; color:var(--text-dim);">
                        Deep 5-minute SaaS perimeter and IP data-pipeline audit to detect unauthorized scraping or metadata stripping.
                    </p>

                    <ul class="tier-features">
                        <li>Multi-endpoint trajectory mapping</li>
                        <li>Rogue scraper &amp; headless crawler detection</li>
                        <li>Metadata stripping &amp; re-encoding analysis</li>
                        <li>Corporate Automated Micro-Billing Integration</li>
                    </ul>
                </div>

                <div class="tier-tool">
                    <div style="font-size:11px; color:var(--gold-accent); font-weight:bold; margin-bottom:6px;">TEST ENTERPRISE SCAN</div>
                    <input type="text" id="enterprise-endpoints" value="/api/catalog, /api/stream, /v1/ingest" placeholder="Endpoints separated by comma">
                    <button style="background:var(--gold-accent); color:#000;" onclick="runEnterpriseAudit()">Run Perimeter Trajectory Scan</button>
                    <div class="tool-result" id="enterprise-result"></div>
                </div>
            </div>

            <!-- TIER 3: TELEMETRY VERIFICATION GATEWAY -->
            <div class="tier-card">
                <div>
                    <span class="tier-badge" style="background:rgba(0,240,255,0.15); color:var(--border-cyan); border:1px solid rgba(0,240,255,0.4);">
                        TIER 3 &bull; TELEMETRY GATEWAY
                    </span>
                    <h3 style="color:#fff; font-size:18px;">Organization Domain Verification</h3>
                    <div class="tier-price">STATUS QUERY<span> / Live Lookup</span></div>
                    <p style="font-size:12px; color:var(--text-dim);">
                        Check domain clearance status and cryptographic seal eligibility against active telemetry registries.
                    </p>

                    <ul class="tier-features">
                        <li>Instant Organization &amp; Domain Verification</li>
                        <li>Automated Telemetry Clearance pipeline</li>
                        <li>SHA-256 verified provenance seals</li>
                        <li>Automatic Vault Enrollment for unindexed firms</li>
                    </ul>
                </div>

                <div class="tier-tool">
                    <div style="font-size:11px; color:var(--border-cyan); font-weight:bold; margin-bottom:6px;">EVALUATE ORGANIZATION ENTITY</div>
                    <input type="text" id="firm-name" placeholder="Organization Name" value="Acme Systems">
                    <input type="text" id="firm-domain" placeholder="Domain (e.g. acme.com)" value="acme.com">
                    <button style="background:var(--border-cyan); color:#000;" onclick="runLawFirmGate()">Query Verification Gate</button>
                    <div class="tool-result" id="lawfirm-result"></div>
                </div>
            </div>
        </div>
    </section>

    <!-- Security Vector Store & Freemium Upgrades -->
    <section class="section-container" id="store">
        <div class="store-strip">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:15px;">
                <div>
                    <h2 style="font-size:22px; color:#fff; text-transform:uppercase; letter-spacing:1px;">
                        🪙 Security Vector Unit (SVU) Arcade &amp; Power-Up Store
                    </h2>
                    <p style="font-size:13px; color:var(--text-dim); margin-top:4px;">
                        Convert earned arcade SVU into permanent perimeter licenses and compute-drain upgrades.
                    </p>
                </div>
                <div class="coin-badge">
                    <span>ACTIVE BALANCE:</span>
                    <span id="store-svu-balance">0.0 SVU</span>
                </div>
            </div>
            <div id="store-notice" style="display:none; margin-top:12px; padding:10px 14px; border-radius:8px; background:rgba(56,189,248,0.12); border:1px solid var(--border-green); font-family:monospace; font-size:12px; color:#fff;"></div>

            <div class="store-grid">
                <div class="store-item">
                    <div>
                        <div style="font-size:11px; color:var(--border-green); font-weight:bold;">POWER-UP TIER 1</div>
                        <h4 style="color:#fff; margin-top:4px;">Compute Drain Turbo Booster</h4>
                        <div class="store-cost">500.0 SVU</div>
                        <p style="font-size:12px; color:var(--text-dim);">
                            Exhausts 2.5x more compute from unauthorized scrapers while accelerating internal SVU token minting.
                        </p>
                    </div>
                    <button class="btn-secondary" style="margin-top:15px; width:100%; justify-content:center;" onclick="buyPowerup('COMPUTE_DRAIN_TURBO')">
                        Unlock Booster (500 SVU)
                    </button>
                </div>

                <div class="store-item" style="border-color:var(--gold-accent);">
                    <div>
                        <div style="font-size:11px; color:var(--gold-accent); font-weight:bold;">PERMANENT LICENSE</div>
                        <h4 style="color:#fff; margin-top:4px;">Extra Defense Domain Slot</h4>
                        <div class="store-cost">1,500.0 SVU</div>
                        <p style="font-size:12px; color:var(--text-dim);">
                            Permanent zero-trust perimeter defense on 1 primary domain. Unrestricted bot vector mining.
                        </p>
                    </div>
                    <button class="btn-primary" style="margin-top:15px; width:100%; justify-content:center; background:var(--gold-accent);" onclick="buyPowerup('EXTRA_DOMAIN_SLOT')">
                        Unlock Slot (1,500 SVU)
                    </button>
                </div>

                <div class="store-item" style="border-color:var(--border-cyan);">
                    <div>
                        <div style="font-size:11px; color:var(--border-cyan); font-weight:bold;">CLUSTER LICENSE</div>
                        <h4 style="color:#fff; margin-top:4px;">10-Domain Hive Defense Pass</h4>
                        <div class="store-cost">5,000.0 SVU</div>
                        <p style="font-size:12px; color:var(--text-dim);">
                            Covers all 10 DRS Active &amp; Parked Catch-All Domains. Compound scraping debt &amp; multi-stream vector vault.
                        </p>
                    </div>
                    <button class="btn-primary" style="margin-top:15px; width:100%; justify-content:center;" onclick="buyPowerup('HIVE_PASS_10_DOMAINS')">
                        Unlock 10-Domain Hive (5,000 SVU)
                    </button>
                </div>
            </div>
        </div>
    </section>

    <!-- Footer -->
    <footer class="footer">
        <div class="footer-links">
            <a href="/">Video Telemetry Battlefield</a>
            <a href="/catalog/provenance-ledger">Vector Provenance Schema</a>
            <a href="/api/vault/status">Vault Status JSON</a>
            <a href="/api/telemetry/stats">Perimeter Stats</a>
            <a href="/api/telemetry/ledger/download">Download Raw Telemetry Ledger (.jsonl)</a>
        </div>
        <p>[ CRYPTOGRAPHIC TELEMETRY RECORD &bull; SHA-256 VERIFIED ]</p>
        <p style="margin-top:6px; color:#556677;">
            System Architect: CISSP Security Engineer (#92912, CIP) &bull; YourBestLife LLC (DBA YBL250)
        </p>
    </footer>

    <!-- Interactive Client Scripts Wired to Live APIs -->
    <script>
        // Fetch Live Economy & Vault Stats
        async function updateStats() {
            try {
                const res = await fetch('/api/player/economy');
                if (res.ok) {
                    const data = await res.json();
                    const svuFormatted = Number(data.playerSvuBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' SVU';
                    document.getElementById('svu-val').innerText = svuFormatted;
                    document.getElementById('store-svu-balance').innerText = svuFormatted;
                    document.getElementById('harvest-val').innerText = (data.totalTokensMinted || 0) + ' MINTED';
                }
            } catch (e) {
                console.error('Stats poll error:', e);
            }
        }
        updateStats();
        setInterval(updateStats, 8000);

        // Tier 1 Creator Audit
        async function runCreatorAudit() {
            const text = document.getElementById('creator-sample-text').value || 'Sample copyrighted lyrics and original vocal track metadata';
            const resBox = document.getElementById('creator-result');
            resBox.style.display = 'block';
            resBox.innerText = 'Calculating high-dimensional structural IP vectors...';
            try {
                const res = await fetch('/api/genesis/creator-yield', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text })
                });
                const data = await res.json();
                resBox.innerText = JSON.stringify(data, null, 2);
            } catch (err) {
                resBox.innerText = 'Error: ' + err.message;
            }
        }

        // Tier 2 Enterprise Audit
        async function runEnterpriseAudit() {
            const rawEndpoints = document.getElementById('enterprise-endpoints').value || '/api/catalog, /api/stream';
            const endpoints = rawEndpoints.split(',').map(s => s.trim());
            const resBox = document.getElementById('enterprise-result');
            resBox.style.display = 'block';
            resBox.innerText = 'Tracing 10-domain perimeter endpoints & scraper vector trajectories...';
            try {
                const res = await fetch('/api/genesis/enterprise-audit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ endpoints, dataPipelineCode: 'app.use("/api/stream", telemetryStream);' })
                });
                const data = await res.json();
                resBox.innerText = JSON.stringify(data, null, 2);
            } catch (err) {
                resBox.innerText = 'Error: ' + err.message;
            }
        }

        // Tier 3 Telemetry Gate
        async function runLawFirmGate() {
            const lawFirmName = document.getElementById('firm-name').value || 'Acme Systems';
            const corporateEmailDomain = document.getElementById('firm-domain').value || 'acme.com';
            const resBox = document.getElementById('lawfirm-result');
            resBox.style.display = 'block';
            resBox.innerText = 'Querying telemetry verification gate...';
            try {
                const res = await fetch('/api/genesis/gate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ lawFirmName, corporateEmailDomain, stateBarId: 'VERIFIED' })
                });
                const data = await res.json();
                resBox.innerText = JSON.stringify(data, null, 2);
            } catch (err) {
                resBox.innerText = 'Error: ' + err.message;
            }
        }

        // Powerup purchase
        async function buyPowerup(powerupId) {
            const notice = document.getElementById('store-notice');
            try {
                const res = await fetch('/api/player/purchase', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ powerupId })
                });
                const data = await res.json();
                if (notice) {
                    notice.style.display = 'block';
                    notice.innerText = data.message || (data.success ? 'Purchased successfully!' : 'Purchase failed.');
                }
                updateStats();
            } catch (err) {
                if (notice) {
                    notice.style.display = 'block';
                    notice.innerText = 'Purchase error: ' + err.message;
                }
            }
        }
    </script>
</body>
</html>`;
}
