import { TEAMS } from '../data/teams';

function AuthErrorAlert({ authError }) {
  if (!authError) return null;

  return (
    <div className="auth-error-alert">
      <div className="auth-error-title">
        <span style={{ fontSize: 16 }}>⚠️</span>
        <span>{authError.title}</span>
      </div>
      <div className="auth-error-msg">
        {authError.type === 'configuration-not-found' && (
          <>
            Firebase Authentication is not yet activated in your Firebase
            project.
            <br />
            <br />
            <strong>How to rectify:</strong>
            <br />
            1. Click the link below to open Firebase Console.
            <br />
            2. Click <strong>Get started</strong> on the Authentication page.
            <br />
            3. Under <strong>Sign-in method</strong>, click{' '}
            <strong>Anonymous</strong>, switch to <strong>Enabled</strong>, and
            click <strong>Save</strong>.
            <br />
            4. Refresh this page.
          </>
        )}
        {authError.type === 'anonymous-disabled' && (
          <>
            Anonymous sign-in provider is disabled in your Firebase project.
            <br />
            <br />
            <strong>How to rectify:</strong>
            <br />
            1. Click the link below to open Firebase Console.
            <br />
            2. Go to <strong>Authentication &rarr; Sign-in method</strong>.
            <br />
            3. Click <strong>Anonymous</strong>, toggle <strong>Enable</strong>,
            and click <strong>Save</strong>.
            <br />
            4. Refresh this page.
          </>
        )}
        {authError.type === 'permission-denied' && (
          <>
            Your Firebase Realtime Database is in locked mode (all reads and
            writes are blocked).
            <br />
            <br />
            <strong>To fix this:</strong>
            <br />
            1. Click the link below to open the Firebase <strong>Rules</strong>{' '}
            tab.
            <br />
            2. Copy all code from <code>database.rules.json</code> and paste it
            into the editor.
            <br />
            3. Click <strong>Publish</strong>, then try again.
          </>
        )}
        {authError.type === 'network' && authError.detail}
        {authError.type === 'generic' && (
          <>
            Error details: {authError.detail}
            <br />
            <br />
            Please verify that Firebase Authentication and the Anonymous sign-in
            provider are enabled in your Firebase Console.
          </>
        )}
        {authError.type === 'setup' && authError.detail}
      </div>
      {authError.linkUrl && (
        <a
          className="auth-error-link"
          href={authError.linkUrl}
          target="_blank"
          rel="noreferrer"
        >
          Open Firebase Console &rarr;
        </a>
      )}
    </div>
  );
}

export default function LobbyScreen({
  playerName,
  onPlayerNameChange,
  teamKey,
  onTeamKeyChange,
  roomMode,
  onRoomModeChange,
  roomCodeInput,
  onRoomCodeInputChange,
  inWaitingRoom,
  roomCode,
  isHost,
  gameState,
  authError,
  onCreateRoom,
  onJoinRoom,
  onCopyInviteLink,
  onStartGame,
  onLeaveRoom,
}) {
  const members = Object.values((gameState && gameState.members) || {});
  const memberCount = members.length;

  return (
    <div id="lobbyScreen">
      <div className="lobby-box">
        <div className="lobby-logo">
          <div className="ipl-badge">🏏 IPL AUCTION</div>
          <p>Online multiplayer auction rooms</p>
        </div>

        {!inWaitingRoom ? (
          <div className="lobby-card">
            <AuthErrorAlert authError={authError} />

            <h2>Your Name &amp; Team</h2>
            <div className="form-group">
              <label htmlFor="roomModeIn">Auction Mode</label>
              <select id="roomModeIn" value={roomMode} onChange={(e) => onRoomModeChange(e.target.value)}>
                <option value="host-player">Host plays · up to 10 players</option>
                <option value="dedicated-host">Dedicated host · 10 teams + host</option>
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="playerNameIn">Your Name</label>
              <input
                id="playerNameIn"
                type="text"
                placeholder="e.g., Nithish"
                maxLength={20}
                value={playerName}
                onChange={(e) => onPlayerNameChange(e.target.value)}
              />
            </div>

            {roomMode === 'host-player' ? (
              <div className="form-group">
                <label htmlFor="teamSelectIn">Choose Your IPL Team</label>
                <select id="teamSelectIn" value={teamKey} onChange={(e) => onTeamKeyChange(e.target.value)}>
                  {TEAMS.map((team) => <option key={team.key} value={team.key}>{team.label}</option>)}
                </select>
              </div>
            ) : <p className="mode-note">You will host the auction. Players can fill all 10 team slots.</p>}

            <button
              type="button"
              className="btn btn-primary"
              onClick={onCreateRoom}
            >
              🎯 Create Room (Host)
            </button>

            <div className="divider">or</div>

            <div className="form-group">
              <label htmlFor="roomCodeIn">Room Code</label>
              <input
                id="roomCodeIn"
                type="text"
                className="room-code-input"
                placeholder="Enter 6-letter code"
                maxLength={6}
                value={roomCodeInput}
                onChange={(e) =>
                  onRoomCodeInputChange(e.target.value.toUpperCase())
                }
              />
            </div>

            <button
              type="button"
              className="btn btn-ghost"
              onClick={onJoinRoom}
            >
              🚪 Join Room
            </button>
          </div>
        ) : (
          <div className="lobby-card" style={{ marginTop: 16 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                marginBottom: 16,
              }}
            >
              <div className="live-badge">
                <div className="live-dot" />
                LIVE
              </div>
              <h2 style={{ margin: 0 }}>Waiting for players…</h2>
            </div>

            <div className="room-code-display">
              <div className="code">{roomCode || '------'}</div>
              <p>Share this room code or invite link with your friends</p>
              <p className="mode-note">{gameState?.mode === 'dedicated-host' ? 'Dedicated host · 10 teams' : 'Host plays · up to 10 players'}</p>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ marginTop: 10, width: 'auto' }}
                onClick={onCopyInviteLink}
              >
                🔗 Copy Invite Link
              </button>
            </div>

            <div className="players-waiting">
              <h3>
                Players Joined (<span>{memberCount}</span>)
              </h3>
              <div>
                {members.map((m, idx) => (
                  <div
                    key={m.team + '-' + m.name + '-' + idx}
                    className={`player-pill${m.isHost ? ' host' : ''}`}
                  >
                    <span className={`dot${m.isHost ? ' host' : ''}`} />
                    <span>{m.name}</span>
                    <small style={{ color: 'var(--muted)' }}>{m.team}</small>
                    {m.isHost ? ' 👑' : null}
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: 16 }}
              disabled={!isHost || (gameState?.mode === 'dedicated-host' ? Object.keys(gameState?.teams || {}).length !== 10 : memberCount < 2)}
              onClick={onStartGame}
            >
              {isHost
                ? gameState?.mode === 'dedicated-host' && Object.keys(gameState?.teams || {}).length !== 10
                  ? `🚀 Need 10 teams (${Object.keys(gameState?.teams || {}).length}/10)`
                  : `🚀 Start Auction (${Object.keys(gameState?.teams || {}).length} teams)`
                : '⏳ Waiting for host to start…'}
            </button>

            <p
              style={{
                fontSize: 12,
                color: 'var(--muted)',
                textAlign: 'center',
                marginTop: 8,
              }}
            >
              {gameState?.mode === 'dedicated-host' ? 'The auction starts when all 10 teams have joined.' : 'Only the host can start the game.'}
            </p>
            <button type="button" className="btn btn-ghost leave-room-btn" onClick={onLeaveRoom}>Leave room</button>
          </div>
        )}
      </div>
    </div>
  );
}
