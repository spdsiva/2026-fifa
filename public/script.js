// ============================================
// World Cup Prediction App - Frontend Logic
// ============================================

(function () {
    'use strict';

    // Prefill name/phone immediately from localStorage — no need to wait for API
    const _savedName  = localStorage.getItem('wc_user_name');
    const _savedPhone = localStorage.getItem('wc_user_phone');
    if (_savedName)  document.getElementById('shared-name').value  = _savedName;
    if (_savedPhone) document.getElementById('shared-phone').value = _savedPhone;
    if (_savedName && _savedPhone) {
        const badge = document.getElementById('user-verified-badge');
        if (badge) badge.style.display = 'inline-flex';
    }

    // Hide "Find My Predictions" banner if we already know who this user is
    if (_savedPhone) {
        const findBanner = document.getElementById('find-my-predictions');
        if (findBanner) findBanner.style.display = 'none';
    }

    // Multi-match mode — entry point
    initMultiMatch();

    function renderAnnouncements(items) {
        const panel = document.getElementById('announcements-list');
        if (!panel) return;

        const typeColors = {
            announce: '#60a5fa',
            fun:      '#f59e0b',
            tip:      '#34d399',
            hot:      '#f87171',
        };

        const buildItems = (list) => list.map((item) => {
            const color = typeColors[item.type] || typeColors.announce;
            return `<span class="ann-item" style="--ann-color:${color}">` +
                `<span class="ann-body">` +
                `<span class="ann-title">${escapeHtml(item.title)}</span>` +
                `<span class="ann-text">${escapeHtml(item.text)}</span>` +
                `</span>` +
                `</span>` +
                `<span class="ann-sep">◆</span>`;
        }).join('');

        // Duplicate for seamless loop
        panel.innerHTML = buildItems(items) + buildItems(items);
    }

    // ── Live news from public RSS (BBC Sport football) via CORS proxy ──────────
    async function fetchLiveNews() {
        const WC_RE = /world\s*cup|fifa|wc\s*2026|worldcup|group\s+[a-h]\b|knockout|quarter.final|semi.final/i;
        const feeds = [
            'https://feeds.bbci.co.uk/sport/football/rss.xml',
            'https://www.espn.com/espn/rss/soccer/news'
        ];
        for (const rssUrl of feeds) {
            try {
                const ctrl = new AbortController();
                const tid  = setTimeout(() => ctrl.abort(), 7000);
                const proxyUrl = 'https://api.allorigins.win/get?url=' + encodeURIComponent(rssUrl);
                const res  = await fetch(proxyUrl, { signal: ctrl.signal });
                clearTimeout(tid);
                if (!res.ok) continue;
                const json = await res.json();
                const xml  = new DOMParser().parseFromString(json.contents || '', 'text/xml');
                const allItems = Array.from(xml.querySelectorAll('item'));
                const matched  = allItems.filter(el => {
                    const t = el.querySelector('title')?.textContent       || '';
                    const d = el.querySelector('description')?.textContent || '';
                    return WC_RE.test(t) || WC_RE.test(d);
                });
                // If fewer than 2 WC-specific hits, use any top football headlines
                const pool = matched.length >= 2 ? matched : allItems;
                const items = pool.slice(0, 8).map(el => ({
                    type:  'hot',
                    title: '📰 Live',
                    text:  (el.querySelector('title')?.textContent || '').replace(/<[^>]*>/g, '').trim()
                })).filter(it => it.text.length > 0);
                if (items.length) return items;
            } catch (_) { /* try next feed */ }
        }
        return null;
    }

    // Pinned item always shown first regardless of source
    const PINNED_ANNOUNCEMENT = {
        type: 'announce',
        title: '📢 Advertise Here!',
        text: 'Want your brand on this ticker? For sponsorship & ads, contact Siva or Safvan! 🤝'
    };

    // Fetch announcements from backend; fall back to live news, then CONFIG
    async function loadAndRenderAnnouncements() {
        try {
            const res = await fetch(`${CONFIG.API_BASE}/api/announcements`);
            const data = await res.json();
            if (data.success && data.announcements && data.announcements.length) {
                renderAnnouncements([PINNED_ANNOUNCEMENT, ...data.announcements]);
                return;
            }
        } catch (e) {
            // network error or backend not reachable — fall through
        }

        // No backend announcements → try live public news
        const liveItems = await fetchLiveNews();
        if (liveItems && liveItems.length) {
            renderAnnouncements([PINNED_ANNOUNCEMENT, ...liveItems]);
            return;
        }

        // Final fallback: static config items
        if (CONFIG.ANNOUNCEMENTS && CONFIG.ANNOUNCEMENTS.length) {
            renderAnnouncements(CONFIG.ANNOUNCEMENTS);
        }
    }

    loadAndRenderAnnouncements();

    function showPredictionSummary({ goalsHome, goalsAway, winner }) {
        const summaryEl = document.getElementById('prediction-summary');
        if (!summaryEl || !matchData) return;
        const winnerLabel = winner === 'draw' ? 'Draw 🤝'
            : winner === matchData.homeTeam ? matchData.homeTeam
            : matchData.awayTeam;
        summaryEl.innerHTML = `
            <div class="summary-score">
                ${escapeHtml(matchData.homeTeam)}
                <span>${goalsHome} – ${goalsAway}</span>
                ${escapeHtml(matchData.awayTeam)}
            </div>
            <div class="summary-winner">🏆 Your pick: <strong>${escapeHtml(winnerLabel)}</strong></div>
        `;
        summaryEl.classList.remove('hidden');
    }

    function hideLoading() {
        loadingEl.classList.add('hidden');
    }

    function showError() {
        loadingEl.classList.add('hidden');
        errorEl.classList.remove('hidden');
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // Fun messages after submission
    function showFunMessage() {
        const messages = [
            "🔮 The Oracle has spoken!",
            "⚽ Bold prediction! Let's see if you're right!",
            "🧠 Big brain energy! Good luck!",
            "🎲 The football gods are watching...",
            "🦁 Brave pick! Fortune favors the bold!",
            "🚀 Prediction locked in! To the moon!",
            "🏟️ The crowd goes wild for your prediction!",
            "🎯 Aim true! Let's see how this plays out!",
            "🌟 A star predictor is born!",
            "🔥 That's a spicy prediction!"
        ];
        const funEl = document.getElementById('fun-message');
        if (funEl) {
            funEl.textContent = messages[Math.floor(Math.random() * messages.length)];
        }
    }

    // Confetti effect
    function showConfetti() {
        const canvas = document.getElementById('confetti-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;

        const pieces = [];
        const colors = ['#ffd200', '#f7971e', '#2ed573', '#ff6b6b', '#7bed9f', '#70a1ff', '#ffffff'];

        for (let i = 0; i < 150; i++) {
            pieces.push({
                x: Math.random() * canvas.width,
                y: Math.random() * canvas.height - canvas.height,
                w: Math.random() * 10 + 5,
                h: Math.random() * 6 + 3,
                color: colors[Math.floor(Math.random() * colors.length)],
                speed: Math.random() * 3 + 2,
                angle: Math.random() * Math.PI * 2,
                spin: (Math.random() - 0.5) * 0.2
            });
        }

        let frame = 0;
        function animate() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            pieces.forEach(p => {
                p.y += p.speed;
                p.x += Math.sin(p.angle) * 0.5;
                p.angle += p.spin;
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.angle);
                ctx.fillStyle = p.color;
                ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
                ctx.restore();
            });
            frame++;
            if (frame < 180) {
                requestAnimationFrame(animate);
            } else {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
            }
        }
        animate();
    }

    // ── Auto-scroll to next match after prediction ────────────────────────────
    function scrollToNextMatch(currentMatchId) {
        const container = document.getElementById('matches-container');
        if (!container) return;
        const cards = Array.from(container.children);
        const currentIdx = cards.findIndex(c => c.id === `card-${currentMatchId}`);
        if (currentIdx === -1 || currentIdx >= cards.length - 1) return; // no next card

        // Wait for confetti to wind down, then slide
        setTimeout(() => {
            const nextCard = cards[currentIdx + 1];
            // Use scrollLeft directly on the container for reliable mobile/iOS behaviour
            const isMobileCarousel = window.getComputedStyle(container).overflowX === 'auto' ||
                                     window.getComputedStyle(container).overflowX === 'scroll';
            if (isMobileCarousel) {
                container.scrollTo({ left: nextCard.offsetLeft, behavior: 'smooth' });
            } else {
                nextCard.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
            }
        }, 2500);
    }

    // ── On page load: scroll to first unpredicted match ───────────────────────
    function scrollToPendingMatch(matches) {
        if (matches.length < 2) return;
        const savedPhone = localStorage.getItem('wc_user_phone');
        if (!savedPhone) return; // new user — no history, start from top

        const firstPending = matches.find(
            m => !localStorage.getItem(`prediction_${m.matchId}_${savedPhone}`)
        );
        if (!firstPending) return; // all predicted already
        // Only act if at least one match is already done (otherwise no need to skip)
        const anyDone = matches.some(
            m => !!localStorage.getItem(`prediction_${m.matchId}_${savedPhone}`)
        );
        if (!anyDone) return;

        const container = document.getElementById('matches-container');
        if (!container) return;
        const targetCard = document.getElementById(`card-${firstPending.matchId}`);
        if (!targetCard) return;

        // Small delay so the DOM is fully painted before scrolling
        setTimeout(() => {
            const container = document.getElementById('matches-container');
            const isMobileCarousel = container && (
                window.getComputedStyle(container).overflowX === 'auto' ||
                window.getComputedStyle(container).overflowX === 'scroll'
            );
            if (isMobileCarousel) {
                container.scrollTo({ left: targetCard.offsetLeft, behavior: 'smooth' });
            } else {
                targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
            }
        }, 400);
    }

    // ── FUN_MESSAGES ──────────────────────────────────────────────────────────
    const FUN_MESSAGES = [
        '🔮 The Oracle has spoken!',
        '⚽ Bold prediction! Let\'s see if you\'re right!',
        '🧠 Big brain energy! Good luck!',
        '🎲 The football gods are watching...',
        '🦁 Brave pick! Fortune favors the bold!',
        '🚀 Prediction locked in! To the moon!',
        '🏟️ The crowd goes wild for your prediction!',
        '🎯 Aim true! Let\'s see how this plays out!',
        '🌟 A star predictor is born!',
        '🔥 That\'s a spicy prediction!'
    ];

    // ── Multi-match entry point ───────────────────────────────────────────────
    async function initMultiMatch() {
        const TOURNAMENT_ID = 'worldcup-2026';
        const loadingEl = document.getElementById('loading');
        const errorEl   = document.getElementById('error-message');
        const container = document.getElementById('matches-container');

        try {
            const res  = await fetch(`${CONFIG.API_BASE}/api/matches?tournamentId=${encodeURIComponent(TOURNAMENT_ID)}`);
            const data = await res.json();
            if (!data.success) throw new Error('API error');

            const now      = Date.now();
            // All open matches whose kickoff hasn't fully passed (2h grace)
            const open = data.matches
                .filter(m => m.status !== 'completed' && new Date(m.date).getTime() > now - 2 * 60 * 60 * 1000)
                .sort((a, b) => new Date(a.date) - new Date(b.date));

            // Show today's IST matches + next-day matches kicking off before 8am IST
            // (so a 1:30am match on June 15 is predictable on June 14 daytime)
            const toISTDate = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
            const toISTHour = iso => parseInt(new Date(iso).toLocaleString('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }), 10);
            const todayIST    = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
            const tomorrowIST = new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

            let upcoming = open.filter(m => {
                if (m.pinned) return true;               // admin-pinned: always visible
                const d = toISTDate(m.date);
                if (d === todayIST) return true;
                if (d === tomorrowIST && toISTHour(m.date) < 8) return true;
                return false;
            });

            // Fallback: nothing today and nothing pinned — show next available day's matches
            if (!upcoming.length && open.length) {
                const nextDay = toISTDate(open[0].date);
                upcoming = open.filter(m => toISTDate(m.date) === nextDay);
            }

            loadingEl.classList.add('hidden');

            if (!upcoming.length) {
                errorEl.classList.remove('hidden');
                return;
            }

            container.innerHTML = upcoming.map(renderCard).join('');
            upcoming.forEach(initCard);
            prefillSharedUserInfo();
            startCountdowns(upcoming);
            initCarouselDots(container, upcoming.length);
            scrollToPendingMatch(upcoming);

        } catch (err) {
            console.error('Failed to load matches:', err);
            loadingEl.classList.add('hidden');
            errorEl.classList.remove('hidden');
        }
    }

    // ── Cutoff helpers ────────────────────────────────────────────────────────
    function getCutoffMs(match) {
        const raw = String(match.date);
        if (raw.includes('T')) {
            // ISO string carries timezone offset (+05:30) — parse directly
            return new Date(raw).getTime() - 5 * 60 * 1000;
        }
        // Date-only fallback: 18:00 IST = 12:30 UTC
        const [y, mo, d] = raw.split('-').map(Number);
        return Date.UTC(y, mo - 1, d, 12, 30);
    }

    function isCutoffPassed(match) {
        return Date.now() >= getCutoffMs(match);
    }

    // ── Render match card HTML ────────────────────────────────────────────────
    function renderCard(match) {
        const mid      = match.matchId;
        const homeCode = CONFIG.COUNTRY_CODES[match.homeTeam] || 'un';
        const awayCode = CONFIG.COUNTRY_CODES[match.awayTeam] || 'un';
        const kickoff  = new Date(match.date);
        const dateStr  = kickoff.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const timeIST  = kickoff.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
        const ht = s => escapeHtml(s);
        const at = s => String(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');

        return `<div class="match-section" id="card-${mid}">
            <div class="match-card">
                <div class="goal-post goal-post-left"></div>
                <div class="team team-home">
                    <img class="flag" src="https://flagcdn.com/w80/${homeCode}.png" alt="${at(match.homeTeam)}" onerror="this.style.visibility='hidden'">
                    <h2>${ht(match.homeTeam)}</h2>
                </div>
                <div class="vs-container"><div class="vs-ball">⚽</div></div>
                <div class="team team-away">
                    <img class="flag" src="https://flagcdn.com/w80/${awayCode}.png" alt="${at(match.awayTeam)}" onerror="this.style.visibility='hidden'">
                    <h2>${ht(match.awayTeam)}</h2>
                </div>
                <div class="goal-post goal-post-right"></div>
            </div>
            <div class="match-details">
                <p>📅 ${ht(dateStr)} &nbsp;·&nbsp; 🕐 Kickoff ${ht(timeIST)} IST</p>
                ${match.group ? `<p>🏟️ Group ${ht(match.group)} &nbsp;·&nbsp; 📍 ${ht(match.venue || '')}</p>` : `<p>📍 ${ht(match.venue || '')}</p>`}
            </div>
            <div id="countdown-${mid}" class="countdown"></div>
            <div id="already-${mid}" class="closed-message hidden" style="border-color:#2ed573;background:rgba(46,213,115,0.07);">
                <h2>✅ Already Predicted</h2>
                <div id="already-summary-${mid}" style="margin-top:8px;"></div>
            </div>
            <div id="closed-${mid}" class="closed-message hidden"></div>
            <form id="form-${mid}" class="prediction-form hidden" data-match-id="${mid}">
                <h3>🎯 Your Prediction</h3>
                <p class="form-subtitle">Think you can predict the score?</p>
                <div class="score-section">
                    <div class="score-input">
                        <label>${ht(match.homeTeam)}</label>
                        <div class="stepper">
                            <button type="button" class="stepper-btn stepper-minus" data-mid="${mid}" data-side="home">−</button>
                            <span class="stepper-value" id="disp-home-${mid}">0</span>
                            <input type="hidden" id="goals-home-${mid}" value="0">
                            <button type="button" class="stepper-btn stepper-plus" data-mid="${mid}" data-side="home">+</button>
                        </div>
                    </div>
                    <div class="score-separator">−</div>
                    <div class="score-input">
                        <label>${ht(match.awayTeam)}</label>
                        <div class="stepper">
                            <button type="button" class="stepper-btn stepper-minus" data-mid="${mid}" data-side="away">−</button>
                            <span class="stepper-value" id="disp-away-${mid}">0</span>
                            <input type="hidden" id="goals-away-${mid}" value="0">
                            <button type="button" class="stepper-btn stepper-plus" data-mid="${mid}" data-side="away">+</button>
                        </div>
                    </div>
                </div>
                <div class="winner-section">
                    <label>Who will win? 🤔</label>
                    <p class="winner-hint" id="winner-hint-${mid}">Auto-selected based on your score — you can override below.</p>
                    <div class="winner-options">
                        <label class="radio-card">
                            <input type="radio" name="winner-${mid}" id="radio-home-${mid}" value="${at(match.homeTeam)}" required>
                            <span>${ht(match.homeTeam)}</span>
                        </label>
                        <label class="radio-card">
                            <input type="radio" name="winner-${mid}" value="draw">
                            <span>Draw 🤝</span>
                        </label>
                        <label class="radio-card">
                            <input type="radio" name="winner-${mid}" id="radio-away-${mid}" value="${at(match.awayTeam)}">
                            <span>${ht(match.awayTeam)}</span>
                        </label>
                    </div>
                </div>
                <div id="form-error-${mid}" class="form-error hidden"></div>
                <button type="submit" id="submit-btn-${mid}" class="submit-btn"><span>⚡ Submit Prediction</span></button>
                <div class="scoring-info">
                    <p>🎯 Exact Score = <strong>5 pts</strong> + ✅ Correct Winner = <strong>3 pts</strong> = <strong>8 pts total</strong></p>
                </div>
            </form>
            <div id="success-${mid}" class="success-message hidden">
                <div class="success-icon">🎉</div>
                <h3>Prediction Submitted!</h3>
                <div id="summary-${mid}" class="prediction-summary hidden"></div>
                <p>May the odds be in your favor!</p>
                <div class="fun-message" id="fun-${mid}"></div>
                <div id="crowd-${mid}" class="crowd-sentiment"></div>
            </div>
        </div>`;
    }

    // ── Wire up event handlers after card is in DOM ───────────────────────────
    function initCard(match) {
        const mid = match.matchId;

        // Result published — show actual score
        if (match.status === 'completed') {
            const closedEl = document.getElementById(`closed-${mid}`);
            const score = match.actualGoalsHome != null
                ? `<div style="font-size:2rem; font-weight:800; color:#ffd200; margin:8px 0;">${match.actualGoalsHome} – ${match.actualGoalsAway}</div>` +
                  `<p style="color:#2ed573; font-weight:700;">🏆 ${escapeHtml(match.actualWinner === 'draw' ? 'Draw' : match.actualWinner)}</p>`
                : '';
            closedEl.innerHTML = `<h2>🏁 Full Time</h2>${score}<p style="color:#aaa; font-size:0.85rem; margin-top:6px;">Result published. Check the leaderboard!</p>`;
            closedEl.classList.remove('hidden');
            return;
        }

        // Closed by admin — predictions locked
        if (match.status === 'closed') {
            const closedEl = document.getElementById(`closed-${mid}`);
            closedEl.innerHTML = '<h2>🔒 Predictions Closed</h2><p>The prediction window for this match is now closed.</p>';
            closedEl.classList.remove('hidden');
            return;
        }

        // Auto-hide if cutoff already passed when the page loads
        if (isCutoffPassed(match)) {
            document.getElementById(`closed-${mid}`).classList.remove('hidden');
            return;
        }

        // Check localStorage: did this phone already submit for this match?
        const savedPhone = localStorage.getItem('wc_user_phone');
        if (savedPhone && localStorage.getItem(`prediction_${mid}_${savedPhone}`)) {
            // Verify against server — localStorage may be stale if match was deleted/reset
            fetch(`${CONFIG.API_BASE}/api/predictions/check?matchId=${encodeURIComponent(mid)}&phone=${encodeURIComponent(savedPhone)}`)
                .then(r => r.json())
                .then(data => {
                    if (!data.success) {
                        // Endpoint missing or error — trust localStorage to be safe
                        showAlreadyPredicted(mid, savedPhone);
                        return;
                    }
                    if (data.exists) {
                        showAlreadyPredicted(mid, savedPhone);
                    } else {
                        // Stale cache — clear it and show the form
                        localStorage.removeItem(`prediction_${mid}_${savedPhone}`);
                        document.getElementById(`form-${mid}`).classList.remove('hidden');
                        syncWinnersForCard(mid);
                        initSteppersForCard(mid);
                        document.getElementById(`form-${mid}`).addEventListener('submit', e => handleSubmitCard(e, match));
                    }
                })
                .catch(() => {
                    // Network error — fall back to localStorage
                    showAlreadyPredicted(mid, savedPhone);
                });
            return;
        }

        // Show form
        document.getElementById(`form-${mid}`).classList.remove('hidden');

        syncWinnersForCard(mid);
        initSteppersForCard(mid);

        document.getElementById(`form-${mid}`).addEventListener('submit', e => handleSubmitCard(e, match));
    }

    // ── Mobile carousel dots ──────────────────────────────────────────────────
    function initCarouselDots(container, count) {
        const hintEl  = document.getElementById('swipe-hint');
        const dotsEl  = document.getElementById('match-dots');
        const badgeEl = document.getElementById('matches-open-badge');

        if (count < 2) {
            if (hintEl)  hintEl.style.display  = 'none';
            if (dotsEl)  dotsEl.style.display  = 'none';
            if (badgeEl) badgeEl.style.display = 'none';
            return;
        }

        // Populate the "N matches open" badge
        // > 3 matches: show on desktop too; otherwise mobile-only
        if (badgeEl) {
            badgeEl.innerHTML =
                `<span class="badge-dot"></span>` +
                `<span class="badge-text-mobile">${count} Matches Open for Prediction &nbsp;·&nbsp; Swipe to see all →</span>` +
                `<span class="badge-text-desktop">${count} Matches Open for Prediction &nbsp;·&nbsp; Scroll down to see all ↓</span>`;
            badgeEl.classList.add(count > 3 ? 'visible-all' : 'visible');
        }

        // Update swipe hint with count
        if (hintEl) {
            hintEl.textContent = `👉 Swipe → Match 1 of ${count}`;
        }

        // Move hint inside the first card, after the countdown timer
        if (hintEl) {
            const allCountdowns = container.querySelectorAll('[id^="countdown-"]');
            const firstCountdown = allCountdowns[0];
            if (firstCountdown) {
                firstCountdown.after(hintEl);
                // Match the swipe-hint space on all other cards so spacing is consistent
                requestAnimationFrame(() => {
                    const hintSpace = hintEl.offsetHeight
                        + parseInt(getComputedStyle(hintEl).marginTop  || '0', 10)
                        + parseInt(getComputedStyle(hintEl).marginBottom || '0', 10);
                    for (let i = 1; i < allCountdowns.length; i++) {
                        allCountdowns[i].style.marginBottom = hintSpace + 'px';
                    }
                });
            }
        }

        if (!dotsEl) return;

        // Build dots
        dotsEl.innerHTML = Array.from({ length: count }, (_, i) =>
            `<span class="dot${i === 0 ? ' active' : ''}" data-index="${i}"></span>`
        ).join('');

        // Click on dot → scroll to card
        dotsEl.querySelectorAll('.dot').forEach(dot => {
            dot.addEventListener('click', () => {
                const idx = parseInt(dot.dataset.index, 10);
                const cards = container.children;
                if (cards[idx]) {
                    cards[idx].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
                }
            });
        });

        // Update active dot on scroll + update hint text + hide hint after first swipe
        let scrollTimer;
        let hinted = false;
        container.addEventListener('scroll', () => {
            clearTimeout(scrollTimer);
            scrollTimer = setTimeout(() => {
                const cardWidth = container.firstElementChild ? container.firstElementChild.offsetWidth + 16 : 1;
                const idx = Math.round(container.scrollLeft / cardWidth);
                dotsEl.querySelectorAll('.dot').forEach((d, i) => d.classList.toggle('active', i === idx));
                // Update hint text to show current position
                if (hintEl && !hinted && idx > 0) {
                    hinted = true;
                    hintEl.style.opacity = '0';
                    hintEl.style.transition = 'opacity 0.4s';
                } else if (hintEl && !hinted) {
                    hintEl.textContent = `👉 Swipe → Match ${idx + 1} of ${count}`;
                }
            }, 50);
        }, { passive: true });
    }

    // Prefill shared name/phone from localStorage — run once after all cards are shown
    function prefillSharedUserInfo() {
        const savedName  = localStorage.getItem('wc_user_name');
        const savedPhone = localStorage.getItem('wc_user_phone');
        if (savedName)  document.getElementById('shared-name').value  = savedName;
        if (savedPhone) document.getElementById('shared-phone').value = savedPhone;

        // Re-check already-predicted cards whenever phone changes
        document.getElementById('shared-phone').addEventListener('change', async () => {
            const ph = document.getElementById('shared-phone').value.trim();
            if (!/^[0-9]{10}$/.test(ph)) return;

            // 1. Fetch server-side predictions for this phone (open matches only)
            try {
                const res = await fetch(`${CONFIG.API_BASE}/api/predictions/mine?phone=${encodeURIComponent(ph)}`);
                const data = await res.json();
                if (data.success && data.predictions.length) {
                    // Re-hydrate localStorage so the UI reflects server state
                    data.predictions.forEach(p => {
                        const key = `prediction_${p.matchId}_${ph}`;
                        if (!localStorage.getItem(key)) {
                            localStorage.setItem(key, JSON.stringify({
                                homeTeam: p.homeTeam, awayTeam: p.awayTeam,
                                goalsHome: p.goalsHome, goalsAway: p.goalsAway,
                                winner: p.winner
                            }));
                        }
                    });
                }
            } catch { /* silently ignore — localStorage fallback still works */ }

            // 2. Update any visible open form cards
            document.querySelectorAll('[id^="form-"]').forEach(formEl => {
                const mid = formEl.id.replace('form-', '');
                if (!formEl.classList.contains('hidden') && localStorage.getItem(`prediction_${mid}_${ph}`)) {
                    showAlreadyPredicted(mid, ph);
                }
            });
        });
    }

    function showAlreadyPredicted(mid, phone) {
        document.getElementById(`form-${mid}`).classList.add('hidden');
        document.getElementById(`already-${mid}`).classList.remove('hidden');
        try {
            const pred = JSON.parse(localStorage.getItem(`prediction_${mid}_${phone}`));
            document.getElementById(`already-summary-${mid}`).innerHTML =
                `<p style="color:#fff;">${escapeHtml(pred.homeTeam)} <strong style="color:#ffd200;">${pred.goalsHome} – ${pred.goalsAway}</strong> ${escapeHtml(pred.awayTeam)}</p>` +
                `<p style="color:#2ed573;">🏆 Winner pick: <strong>${escapeHtml(pred.winner === 'draw' ? 'Draw 🤝' : pred.winner)}</strong></p>`;
        } catch {
            document.getElementById(`already-summary-${mid}`).textContent = 'You already submitted a prediction for this match.';
        }
    }

    // ── Per-card steppers ─────────────────────────────────────────────────────
    function initSteppersForCard(mid) {
        document.getElementById(`card-${mid}`).querySelectorAll('.stepper-btn').forEach(btn => {
            let holdTimer = null, holdInterval = null, suppressNext = false;
            btn.addEventListener('click', () => { if (suppressNext) { suppressNext = false; return; } stepOnceCard(btn, mid); });
            btn.addEventListener('pointerdown', () => {
                holdTimer = setTimeout(() => { holdInterval = setInterval(() => { stepOnceCard(btn, mid); suppressNext = true; }, 80); }, 500);
            });
            const cancel = () => { clearTimeout(holdTimer); clearInterval(holdInterval); };
            btn.addEventListener('pointerup', cancel);
            btn.addEventListener('pointerleave', cancel);
            btn.addEventListener('pointercancel', cancel);
        });
    }

    function stepOnceCard(btn, mid) {
        const side    = btn.dataset.side; // 'home' or 'away'
        const input   = document.getElementById(`goals-${side}-${mid}`);
        const display = document.getElementById(`disp-${side}-${mid}`);
        let val = parseInt(input.value) || 0;
        val = btn.classList.contains('stepper-plus') ? Math.min(val + 1, 20) : Math.max(val - 1, 0);
        input.value = val;
        display.textContent = val;
        syncWinnersForCard(mid);
    }

    function syncWinnersForCard(mid) {
        const hv = parseInt(document.getElementById(`goals-home-${mid}`).value) || 0;
        const av = parseInt(document.getElementById(`goals-away-${mid}`).value) || 0;
        const hr = document.getElementById(`radio-home-${mid}`);
        const ar = document.getElementById(`radio-away-${mid}`);
        const dr = document.querySelector(`input[name="winner-${mid}"][value="draw"]`);

        function dis(r, off, tip) {
            if (!r) return; r.disabled = off;
            const l = r.closest('label');
            if (l) { l.style.opacity = off ? '0.35' : ''; l.style.cursor = off ? 'not-allowed' : ''; l.title = tip; }
        }

        let derived;
        if (hv > av)      { derived = hr.value; dis(hr,false,''); dis(ar,true,'Score says home wins'); dis(dr,true,'Score says home wins'); }
        else if (av > hv) { derived = ar.value; dis(hr,true,'Score says away wins'); dis(ar,false,''); dis(dr,true,'Score says away wins'); }
        else              { derived = 'draw';    dis(hr,true,'Equal score — Draw only'); dis(ar,true,'Equal score — Draw only'); dis(dr,false,''); }

        // Safe value lookup without CSS.escape
        const radio = Array.from(document.querySelectorAll(`input[name="winner-${mid}"]`)).find(r => r.value === derived);
        if (radio) radio.checked = true;
    }

    // ── Per-card form submission ───────────────────────────────────────────────
    async function handleSubmitCard(e, match) {
        e.preventDefault();
        const mid       = match.matchId;
        const goalsHome = parseInt(document.getElementById(`goals-home-${mid}`).value);
        const goalsAway = parseInt(document.getElementById(`goals-away-${mid}`).value);
        const winner    = document.querySelector(`input[name="winner-${mid}"]:checked`)?.value;
        const errEl     = document.getElementById(`form-error-${mid}`);
        const submitBtn = document.getElementById(`submit-btn-${mid}`);

        // Read from shared user-info panel
        const sharedErrEl = document.getElementById('shared-user-error');
        const userName    = document.getElementById('shared-name').value.trim();
        const userPhone   = document.getElementById('shared-phone').value.trim();

        errEl.textContent = '';     errEl.classList.add('hidden');
        sharedErrEl.textContent = ''; sharedErrEl.classList.add('hidden');

        if (!userName) {
            sharedErrEl.textContent = 'Please enter your name above.';
            sharedErrEl.classList.remove('hidden');
            document.getElementById('shared-name').focus();
            document.getElementById('user-info-panel').scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        if (!/^[0-9]{10}$/.test(userPhone)) {
            sharedErrEl.textContent = 'Please enter a valid 10-digit phone number above.';
            sharedErrEl.classList.remove('hidden');
            document.getElementById('shared-phone').focus();
            document.getElementById('user-info-panel').scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        if (!winner) { showCardErr(errEl, 'Please select who will win.'); return; }

        const subKey = `prediction_${mid}_${userPhone}`;
        if (localStorage.getItem(subKey))   { showAlreadyPredicted(mid, userPhone); return; }
        if (isCutoffPassed(match)) {
            document.getElementById(`form-${mid}`).classList.add('hidden');
            document.getElementById(`closed-${mid}`).classList.remove('hidden');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="btn-spinner"></span><span>Submitting…</span>';

        try {
            const res = await fetch(`${CONFIG.API_BASE}/api/predictions`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ matchId: mid, homeTeam: match.homeTeam, awayTeam: match.awayTeam, goalsHome, goalsAway, winner, userName, userPhone, timestamp: new Date().toISOString() })
            });
            const result = await res.json();

            if (result.success) {
                localStorage.setItem(subKey, JSON.stringify({ homeTeam: match.homeTeam, awayTeam: match.awayTeam, goalsHome, goalsAway, winner }));
                localStorage.setItem('wc_user_name', userName);
                localStorage.setItem('wc_user_phone', userPhone);

                document.getElementById(`form-${mid}`).classList.add('hidden');
                document.getElementById(`success-${mid}`).classList.remove('hidden');

                const sumEl = document.getElementById(`summary-${mid}`);
                sumEl.innerHTML = `<div class="summary-score">${escapeHtml(match.homeTeam)} <span>${goalsHome} – ${goalsAway}</span> ${escapeHtml(match.awayTeam)}</div>` +
                    `<div class="summary-winner">🏆 Your pick: <strong>${escapeHtml(winner === 'draw' ? 'Draw 🤝' : winner)}</strong></div>`;
                sumEl.classList.remove('hidden');

                const funEl = document.getElementById(`fun-${mid}`);
                if (funEl) funEl.textContent = FUN_MESSAGES[Math.floor(Math.random() * FUN_MESSAGES.length)];
                showConfetti();
                scrollToNextMatch(mid);

                // Fetch and reveal crowd sentiment (the fun part!)
                fetchAndRenderSentiment(mid, winner, match);
            } else {
                if (result.message && result.message.toLowerCase().includes('already submitted')) {
                    // Update localStorage so future page loads also reflect this
                    localStorage.setItem(subKey, JSON.stringify({ homeTeam: match.homeTeam, awayTeam: match.awayTeam, goalsHome, goalsAway, winner }));
                    showAlreadyPredicted(mid, userPhone);
                } else {
                    showCardErr(errEl, result.message || 'Failed to submit prediction. Please try again.');
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<span>⚡ Submit Prediction</span>';
                }
            }
        } catch (err) {
            showCardErr(errEl, 'Network error. Please check your connection and try again.');
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<span>⚡ Submit Prediction</span>';
        }
    }

    function showCardErr(el, msg) {
        el.textContent = msg;
        el.classList.remove('hidden');
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // ── Crowd sentiment reveal (post-submit) ──────────────────────────────────
    async function fetchAndRenderSentiment(mid, myWinner, match) {
        const crowdEl = document.getElementById(`crowd-${mid}`);
        if (!crowdEl) return;
        try {
            const res  = await fetch(`${CONFIG.API_BASE}/api/matches/${encodeURIComponent(mid)}/sentiment`);
            const data = await res.json();
            if (!data.success || data.total < 2) return; // need at least 2 people to be interesting

            const topPick = data.breakdown[0];
            const myEntry = data.breakdown.find(b => b.winner === myWinner);
            const myPct   = myEntry ? myEntry.pct : 0;
            const withCrowd = myPct >= 40; // broadly with the crowd

            // Banner message
            const banner = withCrowd
                ? `🤝 You're with <strong>${myPct}%</strong> of the crowd!`
                : `🔮 Bold call! Only <strong>${myPct}%</strong> agree with you!`;

            // Build bars for each option (home, draw, away order)
            const order = [match.homeTeam, 'draw', match.awayTeam];
            const bars = order.map(opt => {
                const entry = data.breakdown.find(b => b.winner === opt);
                const pct   = entry ? entry.pct : 0;
                const label = opt === 'draw' ? 'Draw' : escapeHtml(opt);
                const isMe  = opt === myWinner;
                return `<div class="cs-bar-row${isMe ? ' cs-mine' : ''}">
                    <span class="cs-label">${label}${isMe ? ' 👈' : ''}</span>
                    <div class="cs-track"><div class="cs-fill" style="width:0%" data-pct="${pct}"></div></div>
                    <span class="cs-pct">${pct}%</span>
                </div>`;
            }).join('');

            crowdEl.innerHTML = `
                <div class="cs-header">${banner}</div>
                <div class="cs-subtitle">${data.total} players predicted this match</div>
                <div class="cs-bars">${bars}</div>
            `;
            crowdEl.style.display = 'block';

            // Animate bars in
            requestAnimationFrame(() => {
                crowdEl.querySelectorAll('.cs-fill').forEach(fill => {
                    const pct = fill.dataset.pct;
                    setTimeout(() => { fill.style.width = pct + '%'; }, 120);
                });
            });

        } catch (_) { /* silently ignore */ }
    }

    // ── Per-match countdown timers ─────────────────────────────────────────────
    function startCountdowns(matches) {
        function tick() {
            const now = Date.now();
            matches.forEach(match => {
                const mid  = match.matchId;
                const cdEl = document.getElementById(`countdown-${mid}`);
                if (!cdEl) return;
                // No timer for closed/completed matches
                if (match.status === 'closed' || match.status === 'completed') {
                    cdEl.textContent = '';
                    cdEl.style.display = 'none';
                    return;
                }
                const diff = getCutoffMs(match) - now;
                if (diff <= 0) {
                    const fEl = document.getElementById(`form-${mid}`);
                    const cEl = document.getElementById(`closed-${mid}`);
                    const aEl = document.getElementById(`already-${mid}`);
                    if (fEl && !fEl.classList.contains('hidden')) {
                        fEl.classList.add('hidden');
                        if (!aEl || aEl.classList.contains('hidden')) cEl.classList.remove('hidden');
                    }
                    cdEl.textContent = '⏰ Predictions are now closed!';
                    cdEl.className   = 'countdown urgent';
                    return;
                }
                const hh = Math.floor(diff / 3600000);
                const mm = Math.floor((diff % 3600000) / 60000);
                const ss = Math.floor((diff % 60000) / 1000);
                cdEl.textContent = `⏰ Predictions close in: ${hh}h ${mm}m ${ss}s`;
                cdEl.className   = diff < 600000 ? 'countdown critical' : diff < 3600000 ? 'countdown urgent' : 'countdown';
            });
        }
        tick();
        setInterval(tick, 1000);
    }

})();

// ============================================
// LEADER MOCKING SPLASH
// ============================================
(function () {
    'use strict';

    // ── Content ──────────────────────────────────────────────────────────────

    // Mode A: Leader roast
    const LEADER_SOLO = [
        n => `${n} is out here making everyone look silly 😂 Respect tho`,
        n => `${n} called it again. At this point just hand over the trophy 🏆`,
        n => `${n} is not even sweating. Are you? 😅`,
        n => `Bro ${n} is just built different 🧠`,
        n => `${n} saw the squads, did the math, cooked. You just guessed 🍳`,
        n => `${n} living rent-free in everyone's head 👑`,
        n => `${n} predicted this in their sleep 😴 You stayed up and still got it wrong`,
        n => `${n} said "I got this" and they really got it 😤`,
        n => `${n}: predictions. Everyone else: hopes and prayers 🙏`,
        n => `${n} is on a different level rn. The gap is embarrassing 📈`,
        n => `${n} has not missed. Not once. Who is this person 👁️`,
        n => `If ${n} keeps this up, the rest of us are just playing for 2nd 😬`,
        n => `Check the board. ${n} is miles ahead and somehow not even gloating 👀`,
        n => `The leaderboard looks different when ${n}'s name is at the top 👇`,
    ];
    const LEADER_TIE = [
        (a, b) => `${a} & ${b} are both judging your predictions rn 👀`,
        ()     => `There's a whole gang at the top and you're not in it 😬`,
        (a, b) => `${a}, ${b}... the leaderboard is getting crowded up there 🍿`,
        (a, b) => `${a} and ${b} both cooking while you're still reading the menu 🍽️`,
        ()     => `Multiple people tied at the top. You're not one of them. Just saying 🤷`,
    ];

    // Mode B: Viewer rank roast
    const RANK_LINES = {
        2: [
            (n, gap) => `${n}, you're ${gap} point${gap===1?'':'s'} behind. That's not a gap, that's a papercut 😭`,
            n => `2nd place. You can see the top but can't touch it 🫠`,
            n => `So close ${n}. So painfully close 💔`,
        ],
        3: [
            n => `Top 3! But not top 1. Podium without the gold 🥉`,
            n => `${n} you're in the mix but not in the lead. Keep pushing 😤`,
            n => `3rd place. Technically on the podium. Technically. 🥉`,
        ],
        mid: [
            (n, r, total) => `Rank ${r} out of ${total}, ${n}. Mid-table energy 🤝`,
            (n, r)        => `${n} sitting at rank ${r} looking like a draw specialist 🤝`,
            (n, r, total) => `${n} you're rank ${r}. The view from the middle is... fine I guess 😐`,
            (n, r)        => `Rank ${r}? ${n} you're the human equivalent of a 0-0 draw 🥱`,
        ],
        bottom: [
            (n, r, total) => `${n} rank ${r} out of ${total}. The bottom half called, they said welcome 😬`,
            (n, r, total) => `Mathematically still alive at rank ${r}/${total}. Mathematically 📊`,
            n => `${n} the leaderboard has a floor and you found it. It's okay 🕳️`,
            n => `${n} you've hit rock bottom. The only way is up ⬆️`,
        ],
        last: [
            (n, total) => `Dead last out of ${total}. ${n} the whole group finished ahead of you 💀`,
            n => `${n} you're at the bottom. Even the person who guessed blindly beat you 🙈`,
            n => `Last place is still a place, ${n}. Technically. 🏳️`,
        ],
    };

    // Mode D: Person directly above you — name goes in the message
    const ABOVE_LINES = [
        (above, gap) => `${above} is just ${gap} pt${gap===1?'':'s'} ahead of you. That gap though 😤`,
        (above, gap) => `You can almost reach ${above}. Almost. ${gap} pt${gap===1?'':'s'} away 👀`,
        (above, gap) => `${above} is right there. ${gap} point${gap===1?'':'s'} is all that separates you 😬`,
        (above, gap) => `${above} is laughing at a ${gap} pt lead rn. Prove them wrong 💢`,
        (above, gap) => `${gap} pt${gap===1?'':'s'} behind ${above}. You can smell the podium 🏆`,
        (above)      => `${above} is directly above you on the table. Uncomfortable? Good 😏`,
    ];

    // Mode E: Person directly below you (false comfort)
    const BELOW_LINES = [
        (below, gap) => `Don't worry, you're still ahead of ${below}. They're only ${gap} pt${gap===1?'':'s'} behind though 😬`,
        (below, gap) => `${below} is ${gap} pt${gap===1?'':'s'} behind you. Sleep well 😇 — or don't`,
        (below, gap) => `You're safe from ${below}... for now. ${gap} pt${gap===1?'':'s'} is nothing 👁️`,
        (below)      => `${below} is quietly doing the maths to pass you 🧮 Just so you know`,
        (below, gap) => `${below} needs just ${gap} pt${gap===1?'':'s'} to catch you. Nervous? 😅`,
        (below)      => `${below} checked the leaderboard and smiled. You should check it too 🙃`,
    ];

    // Mode C: Gap roast (viewer vs leader)
    const GAP_LINES = [
        (me, leader, gap) => `${me}, you're ${gap} points behind ${leader}. That's not a chase, that's a different race 💨`,
        (me, leader, gap) => `${leader} is ${gap} pts ahead of you ${me}. The maths is doing maths 📉`,
        (me, leader, gap) => `${gap} points between you and ${leader}. Could be worse. Could be better. Is worse 😭`,
        (me, leader, gap) => `${me} needs to win ${gap} points to catch ${leader}. No pressure 😅`,
        (me, leader, gap) => `The gap between ${me} and ${leader}: ${gap} whole points. Yikes 😬`,
    ];

    // Self — hype (you're winning, feel good)
    const SELF_HYPE = [
        () => `That's YOU at the top 👑 The group can't touch you rn`,
        () => `You're #1! Someone somewhere is stressed about you 😤`,
        () => `Top of the table, no notes. Keep it up 🔥`,
        () => `You're leading and it shows. Carry on 😎`,
        () => `Leaderboard? More like your personal highlight reel 🎬`,
    ];

    // Self — warning (don't get too comfortable)
    const SELF_WARN = [
        () => `You're up but the group is hunting you. Sleep with one eye open 👁️`,
        () => `#1 today. But have you seen who's right behind you? 😬`,
        () => `Enjoy the top spot. It gets lonely when people start catching up 📉`,
        () => `You're leading by a margin. A very... nervewracking margin 😅`,
        () => `The whole group woke up today thinking about passing you. Just saying 🎯`,
        () => `You're #1 but one bad matchday and the throne is gone. No pressure 💀`,
    ];

    function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
    function todayIST() {
        return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    }
    function initials(name) {
        return (name || '?').split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
    }

    // ── Effects ───────────────────────────────────────────────────────────────

    function typewrite(el, text) {
        el.innerHTML = '';
        text.split(' ').forEach((word, wi) => {
            const wrap = document.createElement('span');
            wrap.style.cssText = 'display:inline; white-space:nowrap;';
            [...word].forEach((ch, ci) => {
                const s = document.createElement('span');
                s.textContent = ch;
                s.style.transitionDelay = `${(wi * 6 + ci) * 0.03}s`;
                wrap.appendChild(s);
            });
            if (wi > 0) el.appendChild(document.createTextNode('\u00a0'));
            el.appendChild(wrap);
        });
        requestAnimationFrame(() => requestAnimationFrame(() => {
            el.querySelectorAll('span').forEach(s => {
                s.style.opacity   = '1';
                s.style.transform = 'translateY(0)';
            });
        }));
    }

    function spawnParticles(overlayEl) {
        const EMOJIS = ['😂', '👀', '🔥', '👑', '🤌', '💀', '😭', '🫡', '🤣'];
        for (let i = 0; i < 9; i++) {
            const p = document.createElement('div');
            p.className = 'splash-emoji-particle';
            p.textContent = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
            const x     = 20 + Math.random() * 60;
            const dur   = (1.4 + Math.random() * 0.9).toFixed(2);
            const delay = (Math.random() * 0.7).toFixed(2);
            p.style.cssText = `left:${x}%;bottom:42%;--dur:${dur}s;--delay:${delay}s`;
            overlayEl.appendChild(p);
            setTimeout(() => p.remove(), (+dur + +delay + 0.3) * 1000);
        }
    }

    function triggerWobble(card) {
        card.classList.remove('wobbling');
        void card.offsetWidth;
        card.classList.add('wobbling');
        card.addEventListener('animationend', () => card.classList.remove('wobbling'), { once: true });
    }

    // ── Dismiss helpers ───────────────────────────────────────────────────────

    let _autoTimer = null;
    let _barRaf    = null;

    window.dismissLeaderSplash = function () {
        const el = document.getElementById('leader-splash');
        if (!el || el.classList.contains('hidden')) return;
        clearTimeout(_autoTimer);
        cancelAnimationFrame(_barRaf);
        el.classList.add('dismissing');
        el.addEventListener('animationend', () => el.classList.add('hidden'), { once: true });
    };

    function showSplash({ names, pts, msg, label, myName: me }) {
        const el     = document.getElementById('leader-splash');
        const elAvat = document.getElementById('splash-avatars');
        const elPts  = document.getElementById('splash-pts');
        const elMsg  = document.getElementById('splash-msg');
        const elBar  = document.getElementById('splash-bar-fill');
        if (!el) return;

        elAvat.innerHTML = '';
        names.slice(0, 3).forEach((n, idx) => {
            const av = document.createElement('div');
            av.className = 'splash-avatar' + (idx === 0 ? ' splash-avatar-lead' : '');
            av.textContent = initials(n);
            elAvat.appendChild(av);
        });
        const extra = names.length - Math.min(names.length, 3);
        if (extra > 0) {
            const av = document.createElement('div');
            av.className = 'splash-avatar splash-avatar-extra';
            av.textContent = `+${extra}`;
            elAvat.appendChild(av);
        }

        elPts.textContent = label || `${pts} pts`;
        typewrite(elMsg, msg);

        el.classList.remove('hidden', 'dismissing');

        const card = el.querySelector('.leader-splash-card');
        card.addEventListener('animationend', () => {
            triggerWobble(card);
            spawnParticles(el);
        }, { once: true });

        const AUTO = 6000;
        const start = performance.now();
        function animBar(now) {
            const pct = Math.max(0, 1 - (now - start) / AUTO);
            elBar.style.width = (pct * 100) + '%';
            if (pct > 0) _barRaf = requestAnimationFrame(animBar);
        }
        _barRaf = requestAnimationFrame(animBar);
        _autoTimer = setTimeout(dismissLeaderSplash, AUTO);
    }

    // ── Main logic ────────────────────────────────────────────────────────────

    async function maybeShowSplash() {
        if (!CONFIG.LEADER_SPLASH_ENABLED) return;

        // Show once per calendar day (IST)
        const today = todayIST();
        if (localStorage.getItem('wc_splash_date') === today) return;

        let data;
        try {
            const r = await fetch(`${CONFIG.API_BASE}/api/leaderboard?tournamentId=worldcup-2026`);
            if (!r.ok) return;
            data = await r.json();
        } catch { return; }

        const list = data.leaderboard || data;
        if (!list || !list.length) return;

        // Mark today as seen
        localStorage.setItem('wc_splash_date', today);

        const top     = list[0];
        const leaders = list.filter(e => e.points === top.points && e.exactScores === top.exactScores);
        const myName  = localStorage.getItem('wc_user_name') || '';
        const me      = myName ? list.find(e => e.name === myName) : null;
        const amLeader = me && leaders.some(e => e.name === myName);

        let payload;

        if (amLeader) {
            // 50% hype, 50% warning
            const selfPool = Math.random() < 0.5 ? SELF_HYPE : SELF_WARN;
            payload = {
                names: [myName],
                pts: me.points,
                msg: pick(selfPool)(),
                snapshot,
                myName,
            };
        } else {
            // Weighted random mode:
            // A=leader roast, B=your rank roast, C=gap vs leader
            // D=person above you, E=person below you
            const modes = ['A','A','A','B','B','C','D','D','E','E'];
            const mode  = me ? pick(modes) : 'A'; // no 'me' → always A

            if (mode === 'A') {
                const names = leaders.map(e => e.name);
                const msg = leaders.length === 1
                    ? pick(LEADER_SOLO)(names[0])
                    : pick(LEADER_TIE)(names[0], names[1] || '');
                payload = { names, pts: top.points, msg, myName };

            } else if (mode === 'B') {
                const rank  = me.rank;
                const total = list.length;
                let lines;
                if      (rank === 2)                   lines = RANK_LINES[2];
                else if (rank === 3)                   lines = RANK_LINES[3];
                else if (rank <= Math.ceil(total / 2)) lines = RANK_LINES.mid;
                else if (rank < total)                 lines = RANK_LINES.bottom;
                else                                   lines = RANK_LINES.last;
                const gap = top.points - me.points;
                const msg = pick(lines)(myName, rank, total, gap);
                payload = { names: [myName], pts: me.points, label: `Rank ${rank} · ${me.points} pts`, msg, myName };

            } else if (mode === 'C') {
                const gap = top.points - me.points;
                const leaderName = leaders[0].name;
                const msg = pick(GAP_LINES)(myName, leaderName, gap);
                payload = { names: [leaderName], pts: top.points, label: `${leaderName} leads by ${gap} pts`, msg, myName };

            } else if (mode === 'D') {
                // Person directly above viewer — show VIEWER's avatar/rank
                const above = list.filter(e => e.rank < me.rank).slice(-1)[0];
                if (!above) {
                    const msg = pick(SELF_HYPE)();
                    payload = { names: [myName], pts: me.points, msg, myName };
                } else {
                    const gap = above.points - me.points;
                    const msg = pick(ABOVE_LINES)(above.name, gap);
                    payload = { names: [myName], pts: me.points, label: `Rank ${me.rank} · ${me.points} pts`, msg, myName };
                }

            } else {
                // Mode E — person directly below viewer — show VIEWER's avatar/rank
                const below = list.find(e => e.rank > me.rank);
                if (!below) {
                    const msg = pick(RANK_LINES.last)(myName, list.length);
                    payload = { names: [myName], pts: me.points, label: `Rank ${me.rank} · ${me.points} pts`, msg, myName };
                } else {
                    const gap = me.points - below.points;
                    const msg = pick(BELOW_LINES)(below.name, gap);
                    payload = { names: [myName], pts: me.points, label: `Rank ${me.rank} · ${me.points} pts`, msg, myName };
                }
            }
        }

        setTimeout(() => showSplash(payload), 800);
    }

    maybeShowSplash();
})();


(async function initWidgets() {
    const tournamentId = 'worldcup-2026';
    const baseUrl = CONFIG.API_BASE;

    const [lbRes, matchRes] = await Promise.allSettled([
        fetch(`${baseUrl}/api/leaderboard?tournamentId=${encodeURIComponent(tournamentId)}`),
        fetch(`${baseUrl}/api/matches?tournamentId=${encodeURIComponent(tournamentId)}`)
    ]);

    // ── Leaderboard widget ──
    const lbEl = document.getElementById('sidebar-lb-body');
    if (lbEl) {
        try {
            const lbData = await lbRes.value.json();
            if (lbData.success && lbData.leaderboard.length > 0) {
                lbEl.innerHTML = lbData.leaderboard.slice(0, 10).map((entry, i) => {
                    const rank = i + 1;
                    const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank;
                    return `<div class="widget-lb-row">
                        <span class="widget-lb-rank">${medal}</span>
                        <span class="widget-lb-name">${entry.name}</span>
                        <span class="widget-lb-pts">${entry.points}pt</span>
                    </div>`;
                }).join('');
            } else {
                lbEl.innerHTML = '<p class="widget-loading">No data yet.</p>';
            }
        } catch {
            lbEl.innerHTML = '<p class="widget-loading">—</p>';
        }
    }

    // ── Last Result widget ──
    const lrEl = document.getElementById('sidebar-last-result-body');
    if (lrEl) {
        try {
            const mData = await matchRes.value.json();
            // Most recently completed match
            const last = (mData.matches || [])
                .filter(m => m.status === 'completed' && m.actualWinner)
                .sort((a, b) => new Date(b.date) - new Date(a.date))[0];

            if (!last) {
                lrEl.innerHTML = '<p class="widget-loading">No results yet.</p>';
            } else {
                const homeCode = CONFIG.COUNTRY_CODES[last.homeTeam] || 'un';
                const awayCode = CONFIG.COUNTRY_CODES[last.awayTeam] || 'un';
                const flag = code => `https://flagcdn.com/w40/${code}.png`;
                const winnerLabel = last.actualWinner === 'draw' ? 'Draw 🤝' : last.actualWinner;
                const isHome = last.actualWinner === last.homeTeam;
                const isAway = last.actualWinner === last.awayTeam;
                lrEl.innerHTML = `
                    <div class="widget-match-item">
                        ${last.group ? `<div class="widget-match-group">Group ${last.group}</div>` : ''}
                        <div class="widget-match-teams" style="margin-bottom:8px;">
                            <div class="widget-match-team" style="opacity:${isHome ? 1 : 0.5};">
                                <img class="widget-match-flag" src="${flag(homeCode)}" alt="${last.homeTeam}" onerror="this.style.display='none'">
                                <span style="${isHome ? 'color:#ffd200;font-weight:700;' : ''}">${last.homeTeam}</span>
                            </div>
                            <span class="widget-match-vs" style="font-size:1.1rem;font-weight:800;">${last.actualGoalsHome} – ${last.actualGoalsAway}</span>
                            <div class="widget-match-team" style="opacity:${isAway ? 1 : 0.5};">
                                <img class="widget-match-flag" src="${flag(awayCode)}" alt="${last.awayTeam}" onerror="this.style.display='none'">
                                <span style="${isAway ? 'color:#ffd200;font-weight:700;' : ''}">${last.awayTeam}</span>
                            </div>
                        </div>
                        <div style="text-align:center; padding:6px 0; background:rgba(255,210,0,0.08); border-radius:8px;">
                            <span style="color:#ffd200;font-weight:700;">🏆 ${winnerLabel}</span>
                        </div>
                        <div class="widget-match-meta" style="margin-top:6px;">📅 ${new Date(last.date).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</div>
                    </div>`;
            }
        } catch {
            lrEl.innerHTML = '<p class="widget-loading">—</p>';
        }
    }
})();

// ── Notice Board drag-to-scroll ──────────────────────────────
(function() {
    const wrap = document.querySelector('.notice-board-track-wrap');
    if (!wrap) return;
    let isDown = false, startX, scrollLeft;
    wrap.addEventListener('mousedown', e => {
        isDown = true; wrap.style.cursor = 'grabbing';
        startX = e.pageX - wrap.offsetLeft;
        scrollLeft = wrap.scrollLeft;
    });
    wrap.addEventListener('mouseleave', () => { isDown = false; wrap.style.cursor = 'grab'; });
    wrap.addEventListener('mouseup',    () => { isDown = false; wrap.style.cursor = 'grab'; });
    wrap.addEventListener('mousemove',  e => {
        if (!isDown) return;
        e.preventDefault();
        wrap.scrollLeft = scrollLeft - (e.pageX - wrap.offsetLeft - startX);
    });
})();

// ── Find My Predictions (returning user, fresh browser) ──────
async function findMyPredictions() {
    const input   = document.getElementById('find-phone');
    const resultEl = document.getElementById('find-result');
    const ph = (input.value || '').trim();

    if (!/^[0-9]{10}$/.test(ph)) {
        resultEl.innerHTML = '<span style="color:#ff6b6b;">Please enter a valid 10-digit phone number.</span>';
        return;
    }

    resultEl.innerHTML = '<span style="color:#aaa;">Searching…</span>';

    try {
        const res  = await fetch(`${CONFIG.API_BASE}/api/predictions/mine?phone=${encodeURIComponent(ph)}`);
        const data = await res.json();

        if (!data.success) {
            resultEl.innerHTML = '<span style="color:#ff6b6b;">Error fetching predictions. Try again.</span>';
            return;
        }

        if (!data.predictions.length) {
            resultEl.innerHTML = '<span style="color:#aaa;">No predictions found for this number on open matches.</span>';
            return;
        }

        // Re-hydrate localStorage
        data.predictions.forEach(p => {
            localStorage.setItem(`prediction_${p.matchId}_${ph}`, JSON.stringify({
                homeTeam: p.homeTeam, awayTeam: p.awayTeam,
                goalsHome: p.goalsHome, goalsAway: p.goalsAway, winner: p.winner
            }));
        });

        // Pre-fill phone into shared field + save to localStorage
        localStorage.setItem('wc_user_phone', ph);
        document.getElementById('shared-phone').value = ph;

        // Hide banner
        document.getElementById('find-my-predictions').style.display = 'none';

        // Re-render cards to show Already Predicted state
        data.predictions.forEach(p => {
            const formEl = document.getElementById(`form-${p.matchId}`);
            if (formEl && !formEl.classList.contains('hidden')) {
                // showAlreadyPredicted is inside the IIFE — trigger via phone change event
            }
        });
        // Trigger the phone change listener to update card states
        document.getElementById('shared-phone').dispatchEvent(new Event('change'));

        const count = data.predictions.length;
        resultEl.innerHTML = `<span style="color:#2ed573;">✅ Found ${count} prediction${count !== 1 ? 's' : ''}! Cards updated.</span>`;
    } catch {
        resultEl.innerHTML = '<span style="color:#ff6b6b;">Network error. Please try again.</span>';
    }
}
