(function () {
    'use strict';

    const BASE = CONFIG.API_BASE || '';
    let allEntries  = [];   // full dataset from API
    let filtered    = [];   // after search filter
    let maxPts      = 1;    // for progress bars

    // ── Announcements ticker (same as main page) ──────────────────────────────
    (async function loadAnnouncements() {
        try {
            const res  = await fetch(`${BASE}/api/announcements`);
            const data = await res.json();
            const panel = document.getElementById('announcements-list');
            if (!panel) return;

            const typeColors = { announce:'#60a5fa', fun:'#f59e0b', tip:'#34d399', hot:'#f87171' };
            const items = (data.success && data.announcements && data.announcements.length)
                ? data.announcements
                : [{ type:'announce', title:'🏆 Leaderboard', text:'FIFA World Cup 2026 standings — updated live!' }];

            const buildItems = list => list.map(item => {
                const color = typeColors[item.type] || typeColors.announce;
                return `<span class="ann-item" style="--ann-color:${color}">` +
                    `<span class="ann-body">` +
                    `<span class="ann-title">${esc(item.title)}</span> ` +
                    `<span class="ann-text">${esc(item.text)}</span>` +
                    `</span></span><span class="ann-sep">◆</span>`;
            }).join('');
            panel.innerHTML = buildItems(items) + buildItems(items);
        } catch (_) {}
    })();

    // ── Tournament filter buttons (only shown if multiple tournaments exist) ──
    async function loadTournaments() {
        try {
            const res  = await fetch(`${BASE}/api/tournaments`);
            const data = await res.json();
            const wrap = document.getElementById('lb-filters');
            if (!data.success || !data.tournaments || data.tournaments.length <= 1) return;
            // Show the bar and add one button per tournament
            wrap.style.display = 'flex';
            data.tournaments.forEach((t, idx) => {
                const btn = document.createElement('button');
                btn.className = 'lb-filter-btn' + (idx === 0 ? ' active' : '');
                btn.dataset.tid = t.tournamentId;
                btn.textContent = t.name;
                btn.addEventListener('click', () => {
                    wrap.querySelectorAll('.lb-filter-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    loadLeaderboard(t.tournamentId);
                });
                wrap.appendChild(btn);
            });
        } catch (_) {}
    }

    // ── Main leaderboard load ─────────────────────────────────────────────────
    async function loadLeaderboard(tournamentId) {
        const tbody = document.getElementById('lb-tbody');
        tbody.innerHTML = `<tr><td colspan="7" class="lb-empty"><div class="lb-empty-icon">⏳</div><div>Loading…</div></td></tr>`;

        // Reset stats
        ['stat-players','stat-top-pts','stat-exact','stat-avg'].forEach(id => {
            document.getElementById(id).textContent = '—';
        });
        document.getElementById('lb-podium').style.display = 'none';

        try {
            const url = tournamentId
                ? `${BASE}/api/leaderboard?tournamentId=${encodeURIComponent(tournamentId)}`
                : `${BASE}/api/leaderboard`;
            const res  = await fetch(url);
            const data = await res.json();

            if (!data.success) throw new Error('API error');

            allEntries = computeTrueRanks(data.leaderboard || []);
            filtered   = allEntries;
            maxPts     = allEntries.length ? (allEntries[0].points || 1) : 1;

            // Update stats bar
            const totalPts  = allEntries.reduce((s, e) => s + e.points, 0);
            const totalExact = allEntries.reduce((s, e) => s + (e.exactScores || 0), 0);
            document.getElementById('stat-players').textContent = allEntries.length;
            document.getElementById('stat-top-pts').textContent = allEntries.length ? allEntries[0].points : 0;
            document.getElementById('stat-exact').textContent   = totalExact;
            document.getElementById('stat-avg').textContent     = allEntries.length
                ? (totalPts / allEntries.length).toFixed(1) : '0';

            // Timestamp
            document.getElementById('lb-updated').textContent =
                'Updated ' + new Date().toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' });

            // Render podium + table
            renderPodium(allEntries);
            renderTable(allEntries);

            // Apply any active search
            const q = document.getElementById('lb-search').value.trim();
            if (q) applySearch(q);

        } catch (err) {
            tbody.innerHTML = `<tr><td colspan="7" class="lb-empty">
                <div class="lb-empty-icon">😕</div>
                <div>Could not load leaderboard. <button class="btn-retry" onclick="location.reload()">↺ Retry</button></div>
            </td></tr>`;
        }
    }

    // ── Compute true tie-aware ranks ─────────────────────────────────────────
    function computeTrueRanks(entries) {
        let rank = 1;
        return entries.map((e, i) => {
            if (i > 0) {
                const prev = entries[i - 1];
                // Different from previous → new rank = current position + 1
                if (e.points !== prev.points || e.exactScores !== prev.exactScores) {
                    rank = i + 1;
                }
            }
            return { ...e, rank };
        });
    }

    // ── Group entries by rank ─────────────────────────────────────────────────
    function groupByRank(entries) {
        const groups = [];
        entries.forEach(e => {
            const last = groups[groups.length - 1];
            if (last && last.rank === e.rank) {
                last.entries.push(e);
            } else {
                groups.push({ rank: e.rank, entries: [e] });
            }
        });
        return groups;
    }

    // ── Podium (top 3 rank groups) ────────────────────────────────────────────
    function renderPodium(entries) {
        const wrap = document.getElementById('lb-podium');
        if (!entries || entries.length === 0) { wrap.style.display = 'none'; return; }

        const groups = groupByRank(entries).slice(0, 3);

        const medals  = ['🥇', '🥈', '🥉'];
        const classes = ['podium-1', 'podium-2', 'podium-3'];
        const nums    = ['1', '2', '3'];

        // Render 3 slots; if a group doesn't exist yet, show placeholder
        const slots = [groups[1], groups[0], groups[2]]; // order: 2nd, 1st, 3rd visually
        const slotMedals  = [medals[1],  medals[0],  medals[2]];
        const slotClasses = [classes[1], classes[0], classes[2]];
        const slotNums    = [nums[1],    nums[0],    nums[2]];

        wrap.innerHTML = slots.map((group, i) => {
            if (!group) return `<div class="podium-card podium-hidden"><div class="podium-block"></div></div>`;
            const names = esc(group.entries[0].name);
            const extra = group.entries.length > 1 ? `<span style="font-size:0.65rem;color:#aaa;display:block;">+${group.entries.length - 1} more</span>` : '';
            const pts   = group.entries[0].points;
            const tieLabel = '';
            return `<div class="podium-card ${slotClasses[i]}">
                <div class="podium-medal">${slotMedals[i]}</div>
                <div class="podium-name" style="max-width:100px;">${names}${extra}</div>
                ${tieLabel}
                <div class="podium-pts">${pts}pt</div>
                <div class="podium-block">${slotNums[i]}</div>
            </div>`;
        }).join('');
        wrap.style.display = 'flex';
    }

    // ── Table render ──────────────────────────────────────────────────────────
    function renderTable(entries) {
        const tbody = document.getElementById('lb-tbody');
        if (!entries || entries.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="lb-empty">
                <div class="lb-empty-icon">🏁</div>
                <div>No predictions recorded yet. Be the first!</div>
            </td></tr>`;
            return;
        }

        tbody.innerHTML = entries.map((e, i) => {
            const rank = e.rank || (i + 1);
            // Check if this entry is tied with any neighbour
            const isTied = entries.some((o, j) => j !== i && o.rank === rank);
            const rankCell = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉'
                : `<span class="lb-rank-num">${rank}${isTied ? '<sup style="font-size:0.6rem;color:#888;">T</sup>' : ''}</span>`;
            const rowClass = rank === 1 ? 'rank-gold' : rank === 2 ? 'rank-silver' : rank === 3 ? 'rank-bronze' : '';
            const initials = (e.name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
            const pct = maxPts > 0 ? Math.round((e.points / maxPts) * 100) : 0;

            return `<tr class="${rowClass} lb-row-clickable" data-phone="${esc(e.phoneKey || '')}" data-name="${esc(e.name || '')}" title="Click to view ${esc(e.name)}'s predictions" style="cursor:pointer;">
                <td class="lb-rank td-center">${rankCell}</td>
                <td>
                    <div class="lb-name-cell">
                        <div class="lb-avatar">${esc(initials)}</div>
                        <div>
                            <div class="lb-name">${esc(e.name)} <span style="font-size:0.65rem;color:#667;font-weight:400;">🔍</span></div>
                            <div class="lb-phone">${esc(e.phone || '')}</div>
                        </div>
                    </div>
                </td>
                <td class="td-center"><span class="lb-pts">${e.points}</span></td>
                <td class="td-center">${e.exactScores || 0}</td>
                <td class="td-center">${e.correctWinners || 0}</td>
                <td class="td-center">${e.predictionsCount || 0}</td>
                <td class="col-progress">
                    <div class="lb-bar-wrap">
                        <div class="lb-bar-bg">
                            <div class="lb-bar-fill" style="width:${pct}%"></div>
                        </div>
                        <span style="font-size:0.7rem; color:#666; min-width:28px;">${pct}%</span>
                    </div>
                </td>
            </tr>`;
        }).join('');

        // Attach click handlers to all clickable rows
        tbody.querySelectorAll('tr.lb-row-clickable').forEach(row => {
            row.addEventListener('click', () => {
                const phone = row.dataset.phone;
                const name  = row.dataset.name;
                if (phone) openPlayerModal(phone, name);
            });
        });
    }

    // ── Search filter ─────────────────────────────────────────────────────────
    function applySearch(q) {
        if (!q) {
            filtered = allEntries;
        } else {
            const lq = q.toLowerCase();
            filtered = allEntries.filter(e =>
                (e.name  || '').toLowerCase().includes(lq) ||
                (e.phone || '').includes(lq)
            );
        }
        renderTable(filtered);
    }

    document.getElementById('lb-search').addEventListener('input', e => {
        applySearch(e.target.value.trim());
    });

    // ── Helpers ───────────────────────────────────────────────────────────────
    function esc(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // ── Init ──────────────────────────────────────────────────────────────────
    loadTournaments();
    loadLeaderboard('');   // load overall on page open

    // ── Player detail modal ───────────────────────────────────────────────────
    const modal      = document.getElementById('player-modal');
    const modalClose = document.getElementById('pmodal-close');

    function openPlayerModal(phone, displayName) {
        document.getElementById('pmodal-title').textContent = displayName || 'Player';
        document.getElementById('pmodal-stats').innerHTML   = '';
        document.getElementById('pmodal-body').innerHTML    =
            '<div class="lb-empty"><div class="lb-empty-icon">⏳</div><div>Loading…</div></div>';
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';

        fetch(`${BASE}/api/predictions/player?token=${encodeURIComponent(phone)}`)
            .then(r => r.json())
            .then(data => {
                if (!data.success) throw new Error('API error');
                renderPlayerModal(data.playerName || displayName, data.predictions);
            })
            .catch(() => {
                document.getElementById('pmodal-body').innerHTML =
                    '<div class="lb-empty"><div class="lb-empty-icon">😕</div><div>Could not load predictions.</div></div>';
            });
    }

    function closePlayerModal() {
        modal.style.display = 'none';
        document.body.style.overflow = '';
    }

    modalClose.addEventListener('click', closePlayerModal);
    modal.addEventListener('click', e => { if (e.target === modal) closePlayerModal(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closePlayerModal(); });

    function renderPlayerModal(name, predictions) {
        const completed = predictions.filter(p => p.matchStatus === 'completed');
        const pending   = predictions.filter(p => p.matchStatus !== 'completed');

        // Stats — only from completed matches
        const exact   = completed.filter(p => p.points >= 5).length;
        const winners = completed.filter(p => p.points === 3).length;
        const total   = completed.reduce((s, p) => s + (p.points || 0), 0);

        document.getElementById('pmodal-title').textContent = name || 'Player';
        document.getElementById('pmodal-stats').innerHTML = `
            <div class="pmodal-stat"><div class="pmodal-stat-val">${total}</div><div class="pmodal-stat-lbl">Points</div></div>
            <div class="pmodal-stat"><div class="pmodal-stat-val">${completed.length}</div><div class="pmodal-stat-lbl">Played</div></div>
            <div class="pmodal-stat"><div class="pmodal-stat-val">${exact}</div><div class="pmodal-stat-lbl">Exact</div></div>
            <div class="pmodal-stat"><div class="pmodal-stat-val">${winners}</div><div class="pmodal-stat-lbl">Winners</div></div>
        `;

        if (!predictions.length) {
            document.getElementById('pmodal-body').innerHTML =
                '<div class="lb-empty"><div class="lb-empty-icon">🔮</div><div>No predictions found.</div></div>';
            return;
        }

        let html = '';

        // Pending block — show count only, no scores
        if (pending.length > 0) {
            html += `<div class="pm-row pm-pending" style="justify-items:center; text-align:center; display:block; padding:14px;">
                <div style="font-size:1.1rem;">🔒 ${pending.length} prediction${pending.length > 1 ? 's' : ''} locked in</div>
                <div style="font-size:0.75rem; color:#667; margin-top:4px;">Scores revealed after each match is completed.</div>
            </div>`;
        }

        // Completed matches
        html += completed.map(p => {
            const pts = p.points || 0;
            let rowClass = pts >= 5 ? 'pm-exact' : pts > 0 ? 'pm-winner' : 'pm-wrong';
            let badge    = pts >= 5
                ? `<span class="pm-pts-badge pts-exact">⚡ +${pts} pts</span>`
                : pts > 0
                ? `<span class="pm-pts-badge pts-winner">✅ +${pts} pts</span>`
                : `<span class="pm-pts-badge pts-zero">❌ 0 pts</span>`;

            const dateStr = p.matchDate
                ? new Date(p.matchDate).toLocaleDateString('en-IN', { day:'numeric', month:'short', timeZone:'Asia/Kolkata' })
                : '';
            const groupStr = p.group ? `Group ${esc(p.group)} · ` : '';

            return `<div class="pm-row ${rowClass}">
                <div>
                    <div class="pm-teams">${esc(p.homeTeam)} vs ${esc(p.awayTeam)}</div>
                    <div class="pm-meta">${groupStr}${dateStr}</div>
                </div>
                <div class="pm-scores">
                    <div class="pm-score-line">
                        <span class="pm-score-label">predicted:</span>
                        <span class="pm-score-val">${p.predHome} – ${p.predAway}</span>
                    </div>
                    <div class="pm-score-line">
                        <span class="pm-score-label">Actual</span>
                        <span class="pm-score-val actual">${p.actualHome} – ${p.actualAway}</span>
                    </div>
                    ${badge}
                </div>
            </div>`;
        }).join('');

        if (completed.length === 0) {
            html += `<div class="lb-empty" style="padding:20px 0 0;"><div>No completed matches yet.</div></div>`;
        }

        document.getElementById('pmodal-body').innerHTML = html;
    }

})();
