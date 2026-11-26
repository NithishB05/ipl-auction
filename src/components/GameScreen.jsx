import { useEffect, useRef, useState } from 'react';
import { PLAYERS } from '../data/players';
import { TEAM_LOGOS } from '../data/teams';
import { computeNextBid, fmtLakh } from '../utils/auction';

function TeamLogo({ teamKey }) {
  const [failed, setFailed] = useState(false);
  const logo = TEAM_LOGOS[teamKey] || '';

  useEffect(() => {
    setFailed(false);
  }, [teamKey]);

  const fallbackSvg = `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><rect width="36" height="36" rx="6" fill="#152038"/><text x="18" y="24" font-size="12" text-anchor="middle" fill="#f0a500">${teamKey.slice(0, 2)}</text></svg>`
  )}`;

  return (
    <img
      className="team-logo-sm"
      src={failed || !logo ? fallbackSvg : logo}
      alt={teamKey}
      onError={() => setFailed(true)}
    />
  );
}

function PlayerPhoto({ complete, photo, name }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photo, complete]);

  if (complete) {
    return <div className="player-photo-wrap">🏆</div>;
  }

  if (photo && !failed) {
    return (
      <div className="player-photo-wrap">
        <img src={photo} alt={name} onError={() => setFailed(true)} />
      </div>
    );
  }

  return <div className="player-photo-wrap">🏏</div>;
}

const MEDALS = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];

export default function GameScreen({
  roomCode,
  myPlayerName,
  myTeamKey,
  isHost,
  gameState,
  onPlaceBid,
  onPrevPlayer,
  onSkipPlayer,
  onSellOrUnsold,
  onUseRtm,
  onResetAuction,
  onLeaveRoom,
  onTimerExpired,
  onKickMember,
  myPlayerId,
  serverOffset = 0,
}) {
  const [now, setNow] = useState(Date.now());
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [selectedUnsold, setSelectedUnsold] = useState(null);
  const [followActivity, setFollowActivity] = useState(true);
  const expiredIndexRef = useRef(null);
  const activityRef = useRef(null);
  const auc = (gameState && gameState.auction) || {};
  const teams = (gameState && gameState.teams) || {};
  const idx = Number.isInteger(auc.currentIndex) ? auc.currentIndex : 0;
  const player = PLAYERS[idx];
  const complete = !player;

  const bidState = auc.bid || {};
  const serverNow = now + serverOffset;
  const timerStart = bidState.timerStartedAt || serverNow;
  const timerDeadline = bidState.deadlineAt || (timerStart + 10000);
  const timerDisplayNow = Math.max(serverNow, timerStart);
  const remainingMs = Math.max(0, timerDeadline - timerDisplayNow);
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const timerProgress = Math.max(0, Math.min(100, remainingMs / Math.max(1, timerDeadline - timerStart) * 100));
  useEffect(() => {
    const ticker = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(ticker);
  }, []);
  useEffect(() => {
    const timerKey = `${idx}:${timerDeadline}`;
    if (isHost && !complete && secondsLeft === 0 && expiredIndexRef.current !== timerKey) {
      expiredIndexRef.current = timerKey;
      onTimerExpired(idx);
    }
  }, [complete, idx, isHost, onTimerExpired, secondsLeft, timerDeadline]);
  const bid = complete ? 0 : bidState.highestBid || player.base;
  const bidTeam = bidState.highestByTeam;
  const bidName = bidState.highestByName;

  const myTeamData = teams[myTeamKey] || {};
  const nextBid = complete
    ? 0
    : bidTeam
      ? computeNextBid(bid)
      : player.base;
  const canAfford = nextBid / 100 <= (myTeamData.purse || 0);
  const isMyHighest = bidTeam === myTeamKey;
  const teamFull = (myTeamData.players || []).length >= 25;

  let bidBtnDisabled = false;
  let bidBtnText = `⚡ BID ${fmtLakh(nextBid)}`;
  if (complete) {
    bidBtnDisabled = true;
    bidBtnText = '🏆 AUCTION COMPLETE';
  } else if (!myTeamKey) {
    bidBtnDisabled = true;
    bidBtnText = '👑 HOST IS NOT BIDDING';
  } else if (isMyHighest) {
    bidBtnDisabled = true;
    bidBtnText = '✅ YOU ARE LEADING';
  } else if (!canAfford) {
    bidBtnDisabled = true;
    bidBtnText = '💸 INSUFFICIENT BUDGET';
  } else if (teamFull) {
    bidBtnDisabled = true;
    bidBtnText = '✅ SQUAD FULL';
  }

  const recentFeed = [...(auc.activity || bidState.bidFeed || [])].slice(-50);
  useEffect(() => {
    if (followActivity && activityRef.current) {
      activityRef.current.scrollTop = activityRef.current.scrollHeight;
    }
  }, [followActivity, recentFeed.length]);
  const soldPlayers = auc.soldPlayers || [];
  const unsoldPlayers = auc.unsoldPlayers || [];
  const top5 = [...soldPlayers].sort((a, b) => b.bid - a.bid).slice(0, 5);
  const recentSales = [...soldPlayers].reverse().slice(0, 8);
  const progressPct = (
    (Math.min(idx, PLAYERS.length) / PLAYERS.length) *
    100
  ).toFixed(1);

  return (
    <div id="gameScreen">
      {/* Top bar */}
      <div className="topbar">
        <span className="topbar-brand">🏏 IPL AUCTION</span>
        <span className="topbar-room">ROOM: {roomCode}</span>
        <div className={`auction-timer${secondsLeft <= 3 ? ' urgent' : ''}`} role="progressbar" aria-label={`Bid time remaining: ${secondsLeft} seconds`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(timerProgress)}>
          <div className="auction-timer-track"><div className="auction-timer-fill" style={{ width: `${timerProgress}%` }} /></div>
          <span>{secondsLeft}s</span>
        </div>
        <div className="live-badge">
          <div className="live-dot" />
          LIVE
        </div>
        <div className="topbar-player">
          <span className="topbar-you">You: <span>{`${myPlayerName}${myTeamKey ? ` (${myTeamKey})` : ' · Host'}`}</span></span>
          <button type="button" className="topbar-leave" onClick={onLeaveRoom}>Leave auction</button>
        </div>
      </div>

      {/* Main 3-column layout */}
      <div className="game-layout">
        {/* LEFT: Teams */}
        <aside className="left-panel">
          <div className="panel-title">Teams</div>
          <div>
            {Object.entries(teams).map(([key, t]) => {
              const isMe = key === myTeamKey;
              const purseStr =
                typeof t.purse === 'number'
                  ? `${t.purse.toFixed(2)} Cr`
                  : '120 Cr';
              const players = t.players || [];
              const overseasCount = players.filter((p) => (p.country || '').toLowerCase() !== 'india').length;

              return (
                <button
                  key={key}
                  type="button"
                  className={`team-item${isMe ? ' my-team' : ''}`}
                  onClick={() => setSelectedTeam([key, t])}
                  aria-label={`View ${key} roster`}
                >
                  <div className="team-item-top">
                    <TeamLogo teamKey={key} />
                    <div>
                      <div className="team-name-sm">
                        {key} {isMe ? '⭐' : ''}
                      </div>
                      <div className="team-purse-sm">{players.length} players · {overseasCount} overseas</div>
                    </div>
                    <div className="team-purse-value">{purseStr}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* CENTER: Auction */}
        <main className="center-panel">
          {/* Player showcase */}
          <div className="player-showcase">
            <PlayerPhoto
              complete={complete}
              photo={player ? player.photo : ''}
              name={player ? player.name : ''}
            />
            <div className="player-details">
              <div className="player-number">
                {complete
                  ? `Auction complete · ${PLAYERS.length} players`
                  : `Player ${idx + 1} of ${PLAYERS.length}`}
              </div>
              <div className="player-name-big">
                {complete
                  ? 'Auction Complete'
                  : `${player.name} (Base: ${fmtLakh(player.base)})`}
              </div>
              <div className="player-meta-row">
                {!complete && (
                  <>
                    <span className="badge badge-role">{player.role}</span>
                    <span className="badge badge-country">
                      {player.country}
                    </span>
                    <span className="badge badge-prev">
                      Prev: {player.prevTeam}
                    </span>
                  </>
                )}
              </div>
              <div className="bid-showcase">
                <div className="bid-label">Current Highest Bid</div>
                <div className="bid-amount">
                  {complete ? '—' : fmtLakh(bid)}
                </div>
                <div className="bid-by">
                  {bidTeam ? (
                    <>
                      By <strong>{bidTeam}</strong> ({bidName})
                    </>
                  ) : complete ? (
                    'Auction completed'
                  ) : (
                    'No bids yet — waiting…'
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Bid feed */}
          <div
            className="activity-panel"
          >
            <div className="panel-title">📡 Live Bid Activity</div>
            <div className="bid-feed" ref={activityRef} onScroll={(e) => {
              const node = e.currentTarget;
              setFollowActivity(node.scrollHeight - node.scrollTop - node.clientHeight < 28);
            }} role="log" aria-live="polite" aria-label="Latest 50 bids">
              {recentFeed.map((item, i) => (
                <div
                  key={`${item.uid || item.team}-${item.amount}-${item.ts || i}`}
                  className="bid-feed-item"
                >
                  <span className="feed-team">{item.team}</span>
                  <span>({item.playerName})</span>
                  <span className="feed-player">→ {item.auctionPlayer || 'bid'}</span>
                  <span className="feed-amount">{fmtLakh(item.amount)}</span>
                </div>
              ))}
              {recentFeed.length === 0 && <div className="activity-empty">Bids will appear here. Up to 50 recent bids are kept.</div>}
            </div>
          </div>

          {/* MY BID ZONE */}
          <div className="my-bid-zone">
            <div className="my-team-label">Your Team</div>
            <div className="team-name-display">{myTeamKey || 'Host'}</div>
            {myTeamKey ? <div className="purse-display">Budget: {(myTeamData.purse || 0).toFixed(2)} Cr</div> : <div className="purse-display">Managing the auction</div>}
            <button
              type="button"
              className="bid-btn-main"
              disabled={bidBtnDisabled || !myTeamKey}
              onClick={onPlaceBid}
            >
              {bidBtnText}
            </button>
            <div className="bid-step-note">
              {complete ? '' : `Next bid: ${fmtLakh(nextBid)}`}
            </div>
          </div>

          {/* Host controls */}
          {isHost && (
            <div className="host-controls">
              <div className="host-controls-title">⚙️ Host Controls</div>
              <div className="host-btns">
                <button
                  type="button"
                  className="btn"
                  disabled={complete}
                  onClick={onPrevPlayer}
                >
                  ⬅ Prev
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={complete}
                  onClick={onSkipPlayer}
                >
                  ⏭ Skip
                </button>
                <button
                  type="button"
                  className="btn sell"
                  disabled={complete}
                  onClick={onSellOrUnsold}
                >
                  🔨 Sell / Unsold
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={complete}
                  style={{
                    color: '#fcd34d',
                    borderColor: 'rgba(240,165,0,0.4)',
                  }}
                  onClick={onUseRtm}
                >
                  🔄 RTM
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{
                    color: 'var(--red)',
                    borderColor: 'rgba(239,68,68,0.3)',
                  }}
                  onClick={onResetAuction}
                >
                  ↺ Reset
                </button>
              </div>
              <div className="host-player-list">
                <div className="panel-title">Room players</div>
                {Object.entries(gameState.members || {}).map(([uid, member]) => (
                  <div className="host-player-row" key={uid}>
                    <span>{member.name} <small>{member.team || (uid === gameState.hostUid ? 'Host' : 'No team')}</small></span>
                    {uid !== myPlayerId && <button type="button" onClick={() => onKickMember(uid)}>Kick</button>}
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 12 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    color: 'var(--muted)',
                    marginBottom: 4,
                  }}
                >
                  <span>Auction Progress</span>
                  <span>
                    {Math.min(idx, PLAYERS.length)} / {PLAYERS.length}
                  </span>
                </div>
                <div className="progress-bar-wrap">
                  <div className="progress-bar-track">
                    <div
                      className="progress-bar-fill"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: 16,
                    marginTop: 8,
                    fontSize: 12,
                    color: 'var(--muted)',
                  }}
                >
                  <span>
                    Sold:{' '}
                    <strong style={{ color: 'var(--green)' }}>
                      {auc.soldCount || 0}
                    </strong>
                  </span>
                  <span>
                    Unsold:{' '}
                    <strong style={{ color: 'var(--red)' }}>
                      {auc.unsoldCount || 0}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* RIGHT: Dashboard */}
        <aside className="right-panel">
          <div className="panel-title" style={{ marginBottom: 8 }}>
            📊 Dashboard
          </div>
          <div
            style={{
              fontSize: 12,
              color: 'var(--muted)',
              marginBottom: 16,
            }}
          >
            Sold:{' '}
            <strong style={{ color: 'var(--green)' }}>
              {auc.soldCount || 0}
            </strong>{' '}
            &nbsp;|&nbsp; Unsold:{' '}
            <strong style={{ color: 'var(--red)' }}>
              {auc.unsoldCount || 0}
            </strong>
          </div>

          <div className="panel-title">🏆 Top 5 Bids</div>
          <div style={{ marginBottom: 20 }}>
            {top5.length > 0 ? (
              top5.map((p, i) => (
                <div key={`${p.name}-${p.team}-${i}`} className="sold-item">
                  <span>
                    {MEDALS[i]} {p.name}
                  </span>
                  <span className="sold-team">
                    {p.team} · {fmtLakh(p.bid)}
                  </span>
                </div>
              ))
            ) : (
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                No sales yet
              </div>
            )}
          </div>

          <div className="panel-title">📋 Recent Sales</div>
          <div>
            {recentSales.length > 0 ? (
              recentSales.map((p, i) => (
                <div key={`${p.name}-${p.team}-${i}`} className="sold-item">
                  <span>{p.name}</span>
                  <span className="sold-team">
                    {p.team} · {fmtLakh(p.bid)}
                  </span>
                </div>
              ))
            ) : (
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                No sales yet
              </div>
            )}
          </div>

          <div style={{ marginTop: 16 }}>
            <div className="panel-title">❌ Unsold</div>
            <div>
              {unsoldPlayers.length > 0 ? (
                unsoldPlayers.map((name, i) => (
                  <button type="button" key={`${name}-${i}`} className="unsold-item unsold-number" onClick={() => setSelectedUnsold(PLAYERS.find((candidate) => candidate.name === name) || { name })} aria-label={`View unsold player number ${i + 1}`}>
                    #{i + 1}
                  </button>
                ))
              ) : (
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  None yet
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
      {selectedTeam && (
        <div className="team-modal-backdrop" onClick={() => setSelectedTeam(null)}>
          <section className="team-modal" role="dialog" aria-modal="true" aria-labelledby="team-modal-title" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="team-modal-close" aria-label="Close team details" onClick={() => setSelectedTeam(null)}>×</button>
            <h2 id="team-modal-title">{selectedTeam[0]} squad</h2>
            <p className="team-modal-summary">{(selectedTeam[1].players || []).length} players · {(selectedTeam[1].players || []).filter((p) => (p.country || '').toLowerCase() !== 'india').length} overseas · {selectedTeam[1].purse?.toFixed(2) ?? '120.00'} Cr remaining</p>
            <div className="team-roster-list">
              {(selectedTeam[1].players || []).length ? selectedTeam[1].players.map((p, i) => <div className="team-roster-row" key={`${p.name}-${i}`}><span><strong>{p.name}</strong><small>{p.role || 'Player'} · {p.country || 'Country unknown'}</small></span><b>{fmtLakh(p.bid)}</b></div>) : <p className="activity-empty">No players bought yet.</p>}
            </div>
            <div className="team-modal-total">Spent <strong>{selectedTeam[1].spent?.toFixed(2) ?? '0.00'} Cr</strong> · RTM {selectedTeam[1].rtm ?? 5}</div>
          </section>
        </div>
      )}
      {selectedUnsold && (
        <div className="team-modal-backdrop" onClick={() => setSelectedUnsold(null)}>
          <section className="team-modal unsold-modal" role="dialog" aria-modal="true" aria-labelledby="unsold-modal-title" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="team-modal-close" aria-label="Close player details" onClick={() => setSelectedUnsold(null)}>×</button>
            <div className="panel-title">UNSOLD PLAYER</div>
            <h2 id="unsold-modal-title">{selectedUnsold.name}</h2>
            <p className="team-modal-summary">{selectedUnsold.role || 'Player'} · {selectedUnsold.country || 'Country unknown'}</p>
            {selectedUnsold.base && <div className="team-modal-total">Base price <strong>{fmtLakh(selectedUnsold.base)}</strong></div>}
          </section>
        </div>
      )}
    </div>
  );
}
