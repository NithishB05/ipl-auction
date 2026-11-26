import { useCallback, useEffect, useRef, useState } from 'react';
import {
  get,
  onValue,
  ref,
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
  const [roomMode, setRoomMode] = useState('host-player');
  const [serverOffset, setServerOffset] = useState(0);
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
  const serverOffsetRef = useRef(0);
  const clockUnsubRef = useRef(null);
  const serverNow = () => Date.now() + serverOffsetRef.current;
  const makeNextBidState = (index, mode = gameState?.mode || 'host-player') =>
    makeBidState(index, mode, serverNow() + 2800);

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
            setRoomCode('');
            setMyPlayerId(null);
            setMyPlayerName('');
            setMyTeamKey('');
            setIsHost(false);
            showToast('Your seat is no longer in this room.', 'error');
            return;
          }
          setIsHost(data.hostUid === uid);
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
      clockUnsubRef.current = onValue(ref(db, '.info/serverTimeOffset'), (snap) => {
        const offset = Number(snap.val()) || 0;
        serverOffsetRef.current = offset;
        setServerOffset(offset);
      });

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
      if (clockUnsubRef.current) clockUnsubRef.current();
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
      initialState.mode = roomMode;
      initialState.members[uid] = {
        name,
        team: '',
        logo: '',
        isHost: true,
        joinedAt: serverNow(),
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
      setMyTeamKey('');
      setIsHost(true);
      setGameState(initialState);
      setInWaitingRoom(true);

      saveSession({
        roomCode: code,
        myPlayerName: name,
        myTeamKey: '',
        myTeamLogo: '',
        isHost: true,
        mode: roomMode,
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

      const mode = data.mode || 'host-player';
      const maxMembers = mode === 'dedicated-host' ? 11 : 10;
      const joinedAt = serverNow();
      const reservation = await runTransaction(targetRef, (current) => {
        if (!current || current.members?.[uid]) return;
        const members = current.members || {};
        if (Object.keys(members).length >= maxMembers) return;
        return {
          ...current,
          members: { ...members, [uid]: { name, team: '', logo: '', isHost: false, joinedAt } },
        };
      }, { applyLocally: false });

      if (!reservation.committed) {
        const latest = reservation.snapshot.val();
        const latestMembers = latest?.members || {};
        const latestTeams = latest?.teams || {};
        if (latestMembers[uid]) {
          const member = latestMembers[uid];
          const hostFlag = latest.hostUid === uid;
          setRoomCode(code);
          setMyPlayerId(uid);
          setMyPlayerName(member.name || name);
          setMyTeamKey(member.team || '');
          setIsHost(hostFlag);
          setGameState(latest);
          setInWaitingRoom(true);
          saveSession({ roomCode: code, myPlayerName: member.name || name, myTeamKey: member.team || '', myTeamLogo: member.logo || '', isHost: hostFlag });
          listenToRoom(db, code, uid);
          return;
        }
        if (Object.keys(latestMembers).length >= maxMembers) {
          return showToast(`Room is full (${Object.keys(latestMembers).length}/${maxMembers} players).`, 'error');
        }
        const freeTeamExists = TEAMS.some((team) => {
          const entry = latestTeams[team.key];
          return !entry?.ownerId || !latestMembers[entry.ownerId] || latestMembers[entry.ownerId]?.team !== team.key;
        });
        if (!freeTeamExists) return showToast('All 10 teams in this room are assigned.', 'error');
        return showToast('Could not reserve a seat. Please try joining again.', 'error');
      }
      const joinedRoom = reservation.snapshot.val();

      setRoomCode(code);
      setMyPlayerId(uid);
      setMyPlayerName(name);
      setMyTeamKey('');
      setIsHost(false);
      setGameState(joinedRoom);
      setInWaitingRoom(true);
      saveSession({
        roomCode: code,
        myPlayerName: name,
        myTeamKey: '',
        myTeamLogo: '',
        isHost: false,
      });
      listenToRoom(db, code, uid);
    } catch (e) {
      handlePermissionOrGenericError(e, 'joining');
    }
  };

  const handleLeaveRoom = async () => {
    if (!servicesRef.current || !roomCode || !myPlayerId) return;
    const { db } = servicesRef.current;
    const roomRef = ref(db, `rooms/${roomCode}`);
    try {
      const snap = await get(roomRef);
      const latest = snap.val();
      if (latest) {
        const members = { ...(latest.members || {}) };
        delete members[myPlayerId];
        const updates = {};
        updates[`members/${myPlayerId}`] = null;
        if (myTeamKey && latest.teams?.[myTeamKey]) {
          updates[`teams/${myTeamKey}/ownerId`] = null;
          updates[`teams/${myTeamKey}/ownerName`] = null;
        }
        if (latest.hostUid === myPlayerId) {
          const nextHost = Object.entries(members).sort(
            ([, a], [, b]) => (a.joinedAt || 0) - (b.joinedAt || 0)
          )[0];
          updates.hostUid = nextHost ? nextHost[0] : null;
          Object.keys(members).forEach((memberId) => {
            updates[`members/${memberId}/isHost`] = memberId === nextHost?.[0];
          });
        }
        await update(roomRef, updates);
      }
      stopListening();
      clearSession();
      setInWaitingRoom(false);
      setRoomCode('');
      setMyPlayerId(null);
      setMyPlayerName('');
      setMyTeamKey('');
      setIsHost(false);
      setGameState(null);
      showToast('You left the room.', 'success');
    } catch (error) {
      handlePermissionOrGenericError(error, 'leaving the room');
    }
  };

  const handleClaimTeam = async () => {
    if (!servicesRef.current || !roomCode || !myPlayerId) return;
    const team = teamSelectKey;
    const targetRef = ref(servicesRef.current.db, `rooms/${roomCode}`);
    const logo = TEAM_LOGOS[team] || '';
    const result = await runTransaction(targetRef, (current) => {
      if (!current?.members?.[myPlayerId]) return;
      const existing = current.teams?.[team];
      const existingOwnerStillInRoom = existing?.ownerId && current.members?.[existing.ownerId]?.team === team;
      if (existingOwnerStillInRoom && existing.ownerId !== myPlayerId) return;
      const teamData = existing || { name: team, logo, purse: 120, spent: 0, rtm: 5, players: [] };
      return {
        ...current,
        teams: { ...(current.teams || {}), [team]: { ...teamData, name: team, logo, ownerName: myPlayerName, ownerId: myPlayerId } },
        members: { ...current.members, [myPlayerId]: { ...current.members[myPlayerId], team, logo } },
      };
    }, { applyLocally: false });
    if (!result.committed) return showToast('That team was just taken. Choose another team.', 'error');
    setMyTeamKey(team);
    setGameState(result.snapshot.val());
    saveSession({ roomCode, myPlayerName, myTeamKey: team, myTeamLogo: logo, isHost });
    showToast(`${team} joined.`, 'success');
  };

  const handleKickMember = async (targetUid) => {
    if (!isHost || targetUid === myPlayerId || !servicesRef.current) return;
    const { db } = servicesRef.current;
    const roomRef = ref(db, `rooms/${roomCode}`);
    try {
      const snap = await get(roomRef);
      const latest = snap.val();
      const member = latest?.members?.[targetUid];
      if (!member) return;
      const members = { ...(latest.members || {}) };
      delete members[targetUid];
      const updates = { [`members/${targetUid}`]: null };
      if (member.team && latest.teams?.[member.team]) {
        updates[`teams/${member.team}/ownerId`] = null;
        updates[`teams/${member.team}/ownerName`] = null;
      }
      if (latest.hostUid === targetUid) {
        const nextHost = Object.entries(members).sort(([, a], [, b]) => (a.joinedAt || 0) - (b.joinedAt || 0))[0];
        updates.hostUid = nextHost ? nextHost[0] : null;
        Object.keys(members).forEach((memberId) => {
          updates[`members/${memberId}/isHost`] = memberId === nextHost?.[0];
        });
      }
      await update(roomRef, updates);
      showToast(`${member.name} was removed; their team and roster are available to claim.`, 'success');
    } catch (error) {
      handlePermissionOrGenericError(error, 'removing player');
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
    if ((gameState.mode || 'host-player') === 'dedicated-host') {
      const ownedTeamCount = Object.values(gameState.teams || {}).filter((team) => team?.ownerId).length;
      if (ownedTeamCount !== 10) {
        return showToast('A dedicated-host auction needs all 10 teams.', 'error');
      }
    } else if (count < 2) {
      return showToast('At least two players must join first.', 'error');
    }

    try {
      const { db } = servicesRef.current;
      if ((gameState.mode || 'host-player') === 'host-player') {
        const teams = gameState.teams || {};
        if (count < 2 || Object.values(members).some((member) => !member.team || !teams[member.team]?.ownerId)) {
          return showToast('Every player must join a team before the auction starts.', 'error');
        }
      }
      await update(ref(db, `rooms/${roomCode}`), {
        gameStarted: true,
        'auction/currentIndex': 0,
        'auction/bid': makeBidState(0, gameState.mode || 'host-player', serverNow()),
      });
    } catch (err) {
      console.error('Failed to start auction:', err);
      showToast('Failed to start auction: ' + err.message, 'error');
    }
  };

  const handlePlaceBid = async () => {
    if (!gameState || !servicesRef.current || !myTeamKey) return;
    const auc = gameState.auction || {};
    const teams = gameState.teams || {};
    const myTeamData = teams[myTeamKey] || {};
    const idx = auc.currentIndex || 0;

    if (serverNow() - lastBidTimestampRef.current < 1000) return;
    lastBidTimestampRef.current = serverNow();

    const { db } = servicesRef.current;
    const auctionRef = ref(db, `rooms/${roomCode}/auction`);

    try {
      const result = await runTransaction(
        auctionRef,
        (auction) => {
          const current = auction && auction.bid;
          if (
            !current ||
            current.index !== idx ||
            current.highestByTeam === myTeamKey ||
            current.settled ||
            (current.deadlineAt && current.deadlineAt <= serverNow())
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
            auctionPlayer: PLAYERS[idx].name,
            uid: myPlayerId,
            amount: newBid,
            ts: serverNow(),
          };
          const nextBidState = {
            ...current,
            highestBid: newBid,
            highestByTeam: myTeamKey,
            highestByName: myPlayerName,
            highestByUid: myPlayerId,
            bidFeed: [...(current.bidFeed || []), feedItem].slice(-50),
            deadlineAt: Math.min(
              (current.deadlineAt || serverNow()) + 5000,
              serverNow() + ((current.timerCapSeconds || 10) * 1000)
            ),
            settled: false,
          };
          const activity = [...(auction.activity || []), feedItem].slice(-50);
          return { ...auction, bid: nextBidState, activity };
        },
        { applyLocally: false }
      );

      if (result.committed) {
        showToast(
          `Bid placed: ${fmtLakh(result.snapshot.val().bid.highestBid)}`,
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
      bid: makeBidState(idx, gameState.mode || 'host-player', serverNow()),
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
      bid: makeNextBidState(nextIdx),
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
        bid: makeNextBidState(nextIdx),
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
      { name: player.name, bid, role: player.role, country: player.country },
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
    updates['auction/bid'] = makeNextBidState(nextIdx);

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
      { name: player.name, bid, role: player.role, country: player.country },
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
    updates['auction/bid'] = makeNextBidState(nextIdx);

    const { db } = servicesRef.current;
    update(ref(db, `rooms/${roomCode}`), updates);
    showBanner(
      '🔄',
      'RTM Used!',
      `${player.name} retained by ${prevTeamKey} for ${fmtLakh(bid)}`
    );
  };

  const handleTimerExpired = async (expectedIndex) => {
    if (!isHost || !servicesRef.current) return;
    const { db } = servicesRef.current;
    const bidRef = ref(db, `rooms/${roomCode}/auction/bid`);
    const result = await runTransaction(bidRef, (bid) => {
      if (!bid || bid.index !== expectedIndex || bid.settled || bid.deadlineAt > serverNow()) return;
      return { ...bid, settled: true };
    }, { applyLocally: false });
    if (result.committed) handleSellOrUnsold();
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
    initial.mode = gameState.mode || 'host-player';
    initial.auction.bid = makeBidState(0, initial.mode, serverNow());

    const { db } = servicesRef.current;
    set(ref(db, `rooms/${roomCode}`), initial);
  };

  const gameStarted = Boolean(gameState && gameState.gameStarted);
  const dedicatedHost = gameState?.mode === 'dedicated-host' && isHost;
  const needsTeam = Boolean(inWaitingRoom && !myTeamKey && !dedicatedHost);
  const availableTeams = TEAMS.filter((team) => {
    const ownerId = gameState?.teams?.[team.key]?.ownerId;
    return !ownerId || ownerId === myPlayerId;
  });
  useEffect(() => {
    if (inWaitingRoom && !myTeamKey && availableTeams.length && !availableTeams.some((team) => team.key === teamSelectKey)) {
      setTeamSelectKey(availableTeams[0].key);
    }
  }, [availableTeams, inWaitingRoom, myTeamKey, teamSelectKey]);

  return (
    <>
      {!gameStarted || needsTeam ? (
        <LobbyScreen
          playerName={playerNameInput}
          onPlayerNameChange={setPlayerNameInput}
          teamKey={teamSelectKey}
          onTeamKeyChange={setTeamSelectKey}
          roomMode={roomMode}
          onRoomModeChange={setRoomMode}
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
          onLeaveRoom={handleLeaveRoom}
          onClaimTeam={handleClaimTeam}
          availableTeams={availableTeams}
          myTeamKey={myTeamKey}
          onKickMember={handleKickMember}
          myPlayerId={myPlayerId}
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
          onLeaveRoom={handleLeaveRoom}
          onTimerExpired={handleTimerExpired}
          onKickMember={handleKickMember}
          myPlayerId={myPlayerId}
          serverOffset={serverOffset}
        />
      )}

      <SoldBanner banner={banner} />
      <Toast toast={toast} />
      <SetupGuideModal visible={!isFirebaseConfigured} />
    </>
  );
}
