import { useCallback, useEffect, useRef, useState } from 'react';
import {
  get,
  onValue,
  ref,
  remove,
  runTransaction,
  set,
  update,
} from 'firebase/database';
import GameScreen from './components/GameScreen';
import LobbyScreen from './components/LobbyScreen';
import SetupGuideModal from './components/SetupGuideModal';
import SoldBanner from './components/SoldBanner';
import Toast from './components/Toast';
import { PLAYERS } from './data/players';
import { TEAM_LOGOS, TEAMS } from './data/teams';
import {
  describeAuthError,
  ensureAnonymousUser,
  getDatabaseRulesUrl,
  initFirebaseServices,
  isFirebaseConfigured,
} from './firebase';
import {
  buildInitialGame,
  clearSession,
  computeNextBid,
  fmtLakh,
  genCode,
  getInviteRoomFromUrl,
  loadSession,
  makeBidState,
  saveSession,
} from './utils/auction';

export default function App() {
  const [playerNameInput, setPlayerNameInput] = useState('');
  const [teamSelectKey, setTeamSelectKey] = useState(TEAMS[0].key);
  const [roomCodeInput, setRoomCodeInput] = useState(() =>
    getInviteRoomFromUrl()
  );

  const [inWaitingRoom, setInWaitingRoom] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [myPlayerId, setMyPlayerId] = useState(null);
  const [myPlayerName, setMyPlayerName] = useState('');
  const [myTeamKey, setMyTeamKey] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [gameState, setGameState] = useState(null);

  const [authError, setAuthError] = useState(null);
  const [toast, setToast] = useState({ message: '', type: '', visible: false });
  const [banner, setBanner] = useState({
    emoji: '🔨',
    title: 'Sold!',
    desc: 'Player sold to team',
    visible: false,
  });

  const servicesRef = useRef(null);
  const authPromiseRef = useRef(null);
  const listenerUnsubRef = useRef(null);
  const toastTimerRef = useRef(null);
  const bannerTimerRef = useRef(null);
  const lastBidTimestampRef = useRef(0);

  const showToast = useCallback((message, type = '') => {
    setToast({ message, type, visible: true });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3000);
  }, []);

  const showBanner = useCallback((emoji, title, desc) => {
    setBanner({ emoji, title, desc, visible: true });
    clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = setTimeout(() => {
      setBanner((prev) => ({ ...prev, visible: false }));
    }, 2800);
  }, []);

  const stopListening = useCallback(() => {
    if (listenerUnsubRef.current) {
      listenerUnsubRef.current();
      listenerUnsubRef.current = null;
    }
  }, []);

  const listenToRoom = useCallback(
    (db, code, uid) => {
      stopListening();
      const targetRef = ref(db, `rooms/${code}`);
      listenerUnsubRef.current = onValue(
        targetRef,
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.val();
          if (!data.members || !data.members[uid]) {
            stopListening();
            clearSession();
            setInWaitingRoom(false);
            setGameState(null);
            showToast('Your seat is no longer in this room.', 'error');
            return;
          }
          setGameState(data);
        },
        (error) => {
          console.error('Firebase room listener failed:', error);
          showToast(
            'Lost access to this room. Check Firebase rules and your connection.',
            'error'
          );
        }
      );
    },
    [showToast, stopListening]
  );

  // Initialize Firebase and restore session on mount
  useEffect(() => {
    if (!isFirebaseConfigured) {
      return undefined;
    }

    try {
      const { db, auth } = initFirebaseServices();
      servicesRef.current = { db, auth };

      const authPromise = ensureAnonymousUser(auth)
        .then((user) => {
          setAuthError(null);
          return user;
        })
        .catch((error) => {
          console.error('Firebase anonymous sign-in failed:', error);
          const described = describeAuthError(error);
          showToast(described.title, 'error');
          setAuthError(described);
          throw error;
        });

      authPromiseRef.current = authPromise;

      authPromise
        .then(async (user) => {
          const saved = loadSession();
          if (!saved || !saved.roomCode) return;

          const snap = await get(ref(db, `rooms/${saved.roomCode}`));
          const data = snap.val();
          const uid = user.uid;

          if (!data || !data.members || !data.members[uid]) {
            clearSession();
            return;
          }

          const member = data.members[uid];
          const hostFlag = data.hostUid === uid;

          setRoomCode(saved.roomCode);
          setMyPlayerId(uid);
          setMyPlayerName(member.name);
          setMyTeamKey(member.team);
          setIsHost(hostFlag);
          setGameState(data);
          setInWaitingRoom(true);

          saveSession({
            roomCode: saved.roomCode,
            myPlayerName: member.name,
            myTeamKey: member.team,
            myTeamLogo: member.logo,
            isHost: hostFlag,
          });

          listenToRoom(db, saved.roomCode, uid);
        })
        .catch((error) => {
          console.warn('Could not restore previous room:', error);
        });
    } catch (e) {
      console.error('Firebase initialization failed:', e);
      showToast('Firebase setup is incomplete.', 'error');
      setAuthError({
        title: 'Firebase Setup Error',
        type: 'setup',
        detail: e.message || 'Check firebaseConfig in src/firebase.js',
        linkUrl: null,
      });
    }

    return () => {
      stopListening();
      clearTimeout(toastTimerRef.current);
      clearTimeout(bannerTimerRef.current);
    };
  }, [listenToRoom, showToast, stopListening]);

  const handlePermissionOrGenericError = (e, verb) => {
    console.error(`Error ${verb}:`, e);
    if ((e.message || '').toLowerCase().includes('permission')) {
      showToast(
        'Permission denied: Realtime Database rules not published.',
        'error'
      );
      setAuthError({
        title: 'Realtime Database Permission Denied',
        type: 'permission-denied',
        detail: '',
        linkUrl: getDatabaseRulesUrl(),
      });
    } else {
      showToast(`Error ${verb}: ${e.message}`, 'error');
    }
  };

  const handleCreateRoom = async () => {
    const name = playerNameInput.trim();
    const team = teamSelectKey;
    const logo = TEAM_LOGOS[team] || '';

    if (!name) return showToast('Enter your name first', 'error');
    if (!servicesRef.current || !authPromiseRef.current) {
      return showToast('⚠️ Firebase not configured — see setup guide', 'error');
    }

    let user;
    try {
      user = await authPromiseRef.current;
    } catch {
      return showToast(
        'Cannot create room: Firebase authentication failed. See banner above.',
        'error'
      );
    }

    const { db } = servicesRef.current;
    const uid = user.uid;

    const attemptCreate = async (attempt = 0) => {
      if (attempt >= 5) {
        throw new Error('Could not reserve a room code. Please try again.');
      }
      const code = genCode();
      const targetRef = ref(db, `rooms/${code}`);
      const initialState = buildInitialGame();
      initialState.hostUid = uid;
      initialState.teams[team] = {
        name: team,
        logo,
        purse: 120,
        spent: 0,
        rtm: 5,
        players: [],
        ownerName: name,
        ownerId: uid,
      };
      initialState.members[uid] = {
        name,
        team,
        logo,
        isHost: true,
        joinedAt: Date.now(),
      };

      const result = await runTransaction(
        targetRef,
        (current) => (current === null ? initialState : undefined),
        { applyLocally: false }
      );
      if (!result.committed) return attemptCreate(attempt + 1);

      setRoomCode(code);
      setMyPlayerId(uid);
      setMyPlayerName(name);
      setMyTeamKey(team);
      setIsHost(true);
      setGameState(initialState);
      setInWaitingRoom(true);

      saveSession({
        roomCode: code,
        myPlayerName: name,
        myTeamKey: team,
        myTeamLogo: logo,
        isHost: true,
      });

      listenToRoom(db, code, uid);
    };

    try {
      await attemptCreate();
    } catch (e) {
      handlePermissionOrGenericError(e, 'creating room');
    }
  };

  const handleJoinRoom = async () => {
    const name = playerNameInput.trim();
    const code = roomCodeInput.trim().toUpperCase();
    const team = teamSelectKey;
    const logo = TEAM_LOGOS[team] || '';

    if (!name) return showToast('Enter your name first', 'error');
    if (code.length !== 6) {
      return showToast('Enter the 6-character room code', 'error');
    }
    if (!servicesRef.current || !authPromiseRef.current) {
      return showToast('⚠️ Firebase not configured', 'error');
    }

    let user;
    try {
      user = await authPromiseRef.current;
    } catch {
      return showToast(
        'Cannot join room: Firebase authentication failed. See banner above.',
        'error'
      );
    }

    const { db } = servicesRef.current;
    const uid = user.uid;
    const targetRef = ref(db, `rooms/${code}`);

    try {
      const snap = await get(targetRef);
      if (!snap.exists()) return showToast('Room not found!', 'error');

      const data = snap.val();
      if (data.members && data.members[uid]) {
        const member = data.members[uid];
        const hostFlag = data.hostUid === uid;
        setRoomCode(code);
        setMyPlayerId(uid);
        setMyPlayerName(member.name);
        setMyTeamKey(member.team);
        setIsHost(hostFlag);
        setGameState(data);
        setInWaitingRoom(true);
        saveSession({
          roomCode: code,
          myPlayerName: member.name,
          myTeamKey: member.team,
          myTeamLogo: member.logo,
          isHost: hostFlag,
        });
        listenToRoom(db, code, uid);
        return;
      }

      if (data.gameStarted) return showToast('Game already started!', 'error');
      if (data.teams && data.teams[team] && data.teams[team].ownerId !== uid) {
        return showToast(
          `${team} is already taken! Choose another team.`,
          'error'
        );
      }

      const memberCount = Object.keys(data.members || {}).length;
      if (memberCount >= 10) return showToast('Room is full (max 10)', 'error');

      const teamRef = ref(db, `rooms/${code}/teams/${team}`);
      const reservation = await runTransaction(
        teamRef,
        (current) =>
          current === null
            ? {
                name: team,
                logo,
                purse: 120,
                spent: 0,
                rtm: 5,
                players: [],
                ownerName: name,
                ownerId: uid,
              }
            : undefined,
        { applyLocally: false }
      );

      if (!reservation.committed) {
        return showToast(
          `${team} was just taken. Choose another team.`,
          'error'
        );
      }

      try {
        await set(ref(db, `rooms/${code}/members/${uid}`), {
          name,
          team,
          logo,
          isHost: false,
          joinedAt: Date.now(),
        });
      } catch (error) {
        try {
          await remove(teamRef);
        } catch {
          // ignore cleanup failure
        }
        throw error;
      }

      setRoomCode(code);
      setMyPlayerId(uid);
      setMyPlayerName(name);
      setMyTeamKey(team);
      setIsHost(false);
      setGameState(data);
      setInWaitingRoom(true);
      saveSession({
        roomCode: code,
        myPlayerName: name,
        myTeamKey: team,
        myTeamLogo: logo,
        isHost: false,
      });
      listenToRoom(db, code, uid);
    } catch (e) {
      handlePermissionOrGenericError(e, 'joining');
    }
  };

  const handleCopyInviteLink = () => {
    const inviteLink = new URL(window.location.href);
    inviteLink.searchParams.set('room', roomCode);
    navigator.clipboard
      .writeText(inviteLink.toString())
      .then(() => showToast('Invite link copied!', 'success'))
      .catch(() =>
        window.prompt('Copy this invite link:', inviteLink.toString())
      );
  };

  const handleStartGame = async () => {
    if (!isHost || !servicesRef.current) return;
    const members = (gameState && gameState.members) || {};
    const count = Object.keys(members).length;
    if (count < 2) {
      return showToast('At least two players must join first.', 'error');
    }

    try {
      const { db } = servicesRef.current;
      await update(ref(db, `rooms/${roomCode}`), {
        gameStarted: true,
        'auction/currentIndex': 0,
        'auction/bid': makeBidState(0),
      });
    } catch (err) {
      console.error('Failed to start auction:', err);
      showToast('Failed to start auction: ' + err.message, 'error');
    }
  };

  const handlePlaceBid = async () => {
    if (!gameState || !servicesRef.current) return;
    const auc = gameState.auction || {};
    const teams = gameState.teams || {};
    const myTeamData = teams[myTeamKey] || {};
    const idx = auc.currentIndex || 0;

    if (Date.now() - lastBidTimestampRef.current < 1000) return;
    lastBidTimestampRef.current = Date.now();

    const { db } = servicesRef.current;
    const bidRef = ref(db, `rooms/${roomCode}/auction/bid`);

    try {
      const result = await runTransaction(
        bidRef,
        (current) => {
          if (
            !current ||
            current.index !== idx ||
            current.highestByTeam === myTeamKey
          ) {
            return;
          }
          const newBid = current.highestByTeam
            ? computeNextBid(current.highestBid)
            : current.base;
          if (newBid / 100 > (myTeamData.purse || 0)) return;
          const feedItem = {
            team: myTeamKey,
            playerName: myPlayerName,
            uid: myPlayerId,
            amount: newBid,
            ts: Date.now(),
          };
          return {
            ...current,
            highestBid: newBid,
            highestByTeam: myTeamKey,
            highestByName: myPlayerName,
            highestByUid: myPlayerId,
            bidFeed: [...(current.bidFeed || []), feedItem].slice(-20),
          };
        },
        { applyLocally: false }
      );

      if (result.committed) {
        showToast(
          `Bid placed: ${fmtLakh(result.snapshot.val().highestBid)}`,
          'success'
        );
      } else {
        showToast(
          'Bid not placed. The auction changed or your team is already leading.',
          'error'
        );
      }
    } catch (error) {
      showToast('Bid failed: ' + error.message, 'error');
    }
  };

  const handlePrevPlayer = () => {
    if (!gameState || !servicesRef.current) return;
    const idx = Math.max(0, (gameState.auction.currentIndex || 0) - 1);
    const { db } = servicesRef.current;
    update(ref(db, `rooms/${roomCode}/auction`), {
      currentIndex: idx,
      bid: makeBidState(idx),
    });
  };

  const handleSkipPlayer = () => {
    if (!gameState || !servicesRef.current) return;
    const auc = gameState.auction || {};
    const idx = auc.currentIndex || 0;
    const player = PLAYERS[idx];
    if (!player) return showToast('The auction is complete.', 'error');

    const unsold = [...(auc.unsoldPlayers || []), player.name];
    const nextIdx = Math.min(idx + 1, PLAYERS.length);
    const { db } = servicesRef.current;

    update(ref(db, `rooms/${roomCode}/auction`), {
      unsoldPlayers: unsold,
      unsoldCount: unsold.length,
      currentIndex: nextIdx,
      bid: makeBidState(nextIdx),
    });
    showBanner('⏭️', 'Skipped', `${player.name} moved to unsold`);
  };

  const handleSellOrUnsold = () => {
    if (!gameState || !servicesRef.current) return;
    const auc = gameState.auction || {};
    const teams = gameState.teams || {};
    const idx = auc.currentIndex || 0;
    const player = PLAYERS[idx];
    if (!player) return showToast('The auction is complete.', 'error');

    const bidState = auc.bid || {};
    const winTeam = bidState.highestByTeam;
    const { db } = servicesRef.current;

    if (!winTeam) {
      const unsold = [...(auc.unsoldPlayers || []), player.name];
      const nextIdx = Math.min(idx + 1, PLAYERS.length);
      update(ref(db, `rooms/${roomCode}/auction`), {
        unsoldPlayers: unsold,
        unsoldCount: unsold.length,
        currentIndex: nextIdx,
        bid: makeBidState(nextIdx),
      });
      showBanner('❌', 'Unsold', `${player.name} goes unsold`);
      return;
    }

    const bid = bidState.highestBid;
    const bidCr = bid / 100;
    const teamData = teams[winTeam];

    if (!teamData) return showToast('Team data not found', 'error');
    if (bidCr > teamData.purse) {
      return showToast('Team cannot afford this bid!', 'error');
    }

    const newPurse = +(teamData.purse - bidCr).toFixed(2);
    const newSpent = +(teamData.spent + bidCr).toFixed(2);
    const newPlayers = [
      ...(teamData.players || []),
      { name: player.name, bid, role: player.role },
    ];
    const soldPlayers = [
      ...(auc.soldPlayers || []),
      { name: player.name, team: winTeam, bid },
    ];
    const nextIdx = Math.min(idx + 1, PLAYERS.length);

    const updates = {};
    updates[`teams/${winTeam}/purse`] = newPurse;
    updates[`teams/${winTeam}/spent`] = newSpent;
    updates[`teams/${winTeam}/players`] = newPlayers;
    updates['auction/soldPlayers'] = soldPlayers;
    updates['auction/soldCount'] = (auc.soldCount || 0) + 1;
    updates['auction/currentIndex'] = nextIdx;
    updates['auction/bid'] = makeBidState(nextIdx);

    update(ref(db, `rooms/${roomCode}`), updates);
    showBanner(
      '🔨',
      'SOLD!',
      `${player.name} → ${winTeam} for ${fmtLakh(bid)}`
    );
  };

  const handleUseRtm = () => {
    if (!gameState || !servicesRef.current) {
      return showToast('No game state', 'error');
    }
    const auc = gameState.auction || {};
    const teams = gameState.teams || {};
    const idx = auc.currentIndex || 0;
    const player = PLAYERS[idx];
    if (!player) return showToast('The auction is complete.', 'error');

    const prevTeamKey = player.prevTeam;
    const prevTeam = teams[prevTeamKey];
    const bidState = auc.bid || {};
    const winTeam = bidState.highestByTeam;
    const bid = bidState.highestBid;

    if (!winTeam) return showToast('No current highest bid', 'error');
    if (!prevTeam) {
      return showToast(`${prevTeamKey} is not in this room`, 'error');
    }
    if (prevTeamKey === winTeam) {
      return showToast(
        'Previous team is already the highest bidder',
        'error'
      );
    }
    if ((prevTeam.rtm || 0) <= 0) {
      return showToast(`${prevTeamKey} has no RTM cards left`, 'error');
    }
    if (bid / 100 > prevTeam.purse) {
      return showToast(
        `${prevTeamKey} cannot afford the current bid`,
        'error'
      );
    }

    const want = window.confirm(
      `RTM: ${prevTeamKey} can match ₹${fmtLakh(bid)} for ${player.name}.\n\nUse RTM?`
    );
    if (!want) return;

    const bidCr = bid / 100;
    const newPurse = +(prevTeam.purse - bidCr).toFixed(2);
    const newSpent = +(prevTeam.spent + bidCr).toFixed(2);
    const newPlayers = [
      ...(prevTeam.players || []),
      { name: player.name, bid, role: player.role },
    ];
    const soldPlayers = [
      ...(auc.soldPlayers || []),
      { name: player.name, team: prevTeamKey, bid },
    ];
    const nextIdx = Math.min(idx + 1, PLAYERS.length);

    const updates = {};
    updates[`teams/${prevTeamKey}/purse`] = newPurse;
    updates[`teams/${prevTeamKey}/spent`] = newSpent;
    updates[`teams/${prevTeamKey}/players`] = newPlayers;
    updates[`teams/${prevTeamKey}/rtm`] = (prevTeam.rtm || 1) - 1;
    updates['auction/soldPlayers'] = soldPlayers;
    updates['auction/soldCount'] = (auc.soldCount || 0) + 1;
    updates['auction/currentIndex'] = nextIdx;
    updates['auction/bid'] = makeBidState(nextIdx);

    const { db } = servicesRef.current;
    update(ref(db, `rooms/${roomCode}`), updates);
    showBanner(
      '🔄',
      'RTM Used!',
      `${player.name} retained by ${prevTeamKey} for ${fmtLakh(bid)}`
    );
  };

  const handleResetAuction = () => {
    if (!gameState || !servicesRef.current) return;
    if (!window.confirm('Reset auction? All progress will be lost.')) return;

    const initial = buildInitialGame();
    initial.gameStarted = true;
    initial.hostUid = myPlayerId;
    initial.members = gameState.members;

    const resetTeams = {};
    Object.entries(gameState.teams || {}).forEach(([k, v]) => {
      resetTeams[k] = { ...v, purse: 120, spent: 0, rtm: 5, players: [] };
    });
    initial.teams = resetTeams;
    initial.auction.bid = makeBidState(0);

    const { db } = servicesRef.current;
    set(ref(db, `rooms/${roomCode}`), initial);
  };

  const gameStarted = Boolean(gameState && gameState.gameStarted);

  return (
    <>
      {!gameStarted ? (
        <LobbyScreen
          playerName={playerNameInput}
          onPlayerNameChange={setPlayerNameInput}
          teamKey={teamSelectKey}
          onTeamKeyChange={setTeamSelectKey}
          roomCodeInput={roomCodeInput}
          onRoomCodeInputChange={setRoomCodeInput}
          inWaitingRoom={inWaitingRoom}
          roomCode={roomCode}
          isHost={isHost}
          gameState={gameState}
          authError={authError}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onCopyInviteLink={handleCopyInviteLink}
          onStartGame={handleStartGame}
        />
      ) : (
        <GameScreen
          roomCode={roomCode}
          myPlayerName={myPlayerName}
          myTeamKey={myTeamKey}
          isHost={isHost}
          gameState={gameState}
          onPlaceBid={handlePlaceBid}
          onPrevPlayer={handlePrevPlayer}
          onSkipPlayer={handleSkipPlayer}
          onSellOrUnsold={handleSellOrUnsold}
          onUseRtm={handleUseRtm}
          onResetAuction={handleResetAuction}
        />
      )}

      <SoldBanner banner={banner} />
      <Toast toast={toast} />
      <SetupGuideModal visible={!isFirebaseConfigured} />
    </>
  );
}
