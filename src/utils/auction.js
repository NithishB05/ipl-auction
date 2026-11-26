import { PLAYERS } from '../data/players';

export const APP_SESSION_KEY = 'iplAuctionOnlineSession';

/**
 * Formats a bid value in Lakhs into Cr or L string.
 */
export function fmtLakh(l) {
  if (l >= 100) return (l / 100).toFixed(l % 100 === 0 ? 0 : 2) + ' Cr';
  return l + 'L';
}

/**
 * Generates a cryptographically random 6-character room code.
 */
export function genCode() {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

/**
 * Computes the next valid bid increment based on the current bid in Lakhs.
 */
export function computeNextBid(currentBid) {
  let step;
  if (currentBid < 200) step = 10;
  else if (currentBid < 600) step = 25;
  else step = 50;
  return currentBid + step;
}

/**
 * Builds the initial bid state object for a player at the given index.
 */
export function makeBidState(index, mode = 'host-player', startedAt = Date.now()) {
  const player = PLAYERS[index];
  return {
    index,
    base: player ? player.base : 0,
    highestBid: 0,
    highestByTeam: null,
    highestByName: null,
    highestByUid: null,
    bidFeed: [],
    settled: false,
    timerStartedAt: startedAt,
    deadlineAt: startedAt + 10000,
    timerCapSeconds: mode === 'host-player' ? 10 : 15,
  };
}

/**
 * Builds the initial room state stored in Firebase Realtime Database.
 */
export function buildInitialGame() {
  return {
    createdAt: Date.now(),
    gameStarted: false,
    mode: 'host-player',
    hostUid: null,
    members: {},
    teams: {},
    auction: {
      currentIndex: 0,
      bid: {
        index: 0,
        base: 0,
        highestBid: 0,
        highestByTeam: null,
        highestByName: null,
        highestByUid: null,
        bidFeed: [],
        settled: false,
        timerStartedAt: Date.now(),
        deadlineAt: Date.now() + 10000,
        timerCapSeconds: 10,
      },
      soldCount: 0,
      unsoldCount: 0,
      soldPlayers: [],
      unsoldPlayers: [],
      bidFeed: [],
      activity: [],
      playerStates: {},
    },
  };
}

export function saveSession(session) {
  try {
    localStorage.setItem(APP_SESSION_KEY, JSON.stringify(session));
  } catch (error) {
    console.warn('Room session could not be saved:', error);
  }
}

export function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(APP_SESSION_KEY) || 'null');
  } catch {
    clearSession();
    return null;
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(APP_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getInviteRoomFromUrl() {
  const inviteRoom = new URLSearchParams(window.location.search).get('room');
  if (!inviteRoom) return '';
  return inviteRoom.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}
