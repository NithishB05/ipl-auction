import { useEffect, useState } from 'react';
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
}) {
  const auc = (gameState && gameState.auction) || {};
  const teams = (gameState && gameState.teams) || {};
  const idx = Number.isInteger(auc.currentIndex) ? auc.currentIndex : 0;
  const player = PLAYERS[idx];
  const complete = !player;

  const bidState = auc.bid || {};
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

  const recentFeed = [...(bidState.bidFeed || [])].reverse().slice(0, 15);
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
        <div className="live-badge">
          <div className="live-dot" />
          LIVE
        </div>
        <span className="topbar-you">
          You: <span>{`${myPlayerName} (${myTeamKey})`}</span>
        </span>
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
              const playerNames =
                (t.players || [])
                  .map((p) => `${p.name} (${fmtLakh(p.bid)})`)
                  .join(', ') || '—';

              return (
                <div
                  key={key}
                  className={`team-item${isMe ? ' my-team' : ''}`}
                >
                  <div className="team-item-top">
                    <TeamLogo teamKey={key} />
                    <div>
                      <div className="team-name-sm">
                        {key} {isMe ? '⭐' : ''}
                      </div>
                      <div className="team-purse-sm">
                        {purseStr} | {(t.players || []).length} players | RTM:{' '}
                        {t.rtm ?? 5}
                      </div>
                    </div>
                  </div>
                  <div className="team-players-sm">{playerNames}</div>
                </div>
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
            className="player-showcase"
            style={{ flexDirection: 'column', padding: 16 }}
          >
            <div className="panel-title">📡 Live Bid Activity</div>
            <div className="bid-feed">
              {recentFeed.map((item, i) => (
                <div
                  key={`${item.uid || item.team}-${item.amount}-${item.ts || i}`}
                  className="bid-feed-item"
                >
                  <span className="feed-team">{item.team}</span>
                  <span>({item.playerName})</span>
                  <span className="feed-amount">{fmtLakh(item.amount)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* MY BID ZONE */}
          <div className="my-bid-zone">
            <div className="my-team-label">Your Team</div>
            <div className="team-name-display">{myTeamKey || '-'}</div>
            <div className="purse-display">
              Budget: {(myTeamData.purse || 0).toFixed(2)} Cr
            </div>
            <button
              type="button"
              className="bid-btn-main"
              disabled={bidBtnDisabled}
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
                  <div key={`${name}-${i}`} className="unsold-item">
                    {name}
                  </div>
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
    </div>
  );
}
