import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

// Replace with your own Firebase project config
export const firebaseConfig = {
  apiKey: 'AIzaSyAcb1kxr3fNiY8whx23L3cFulGdpuZbfmg',
  authDomain: 'ipl-auction-2025-52778.firebaseapp.com',
  databaseURL: 'https://ipl-auction-2025-52778-default-rtdb.firebaseio.com',
  projectId: 'ipl-auction-2025-52778',
  storageBucket: 'ipl-auction-2025-52778.firebasestorage.app',
  messagingSenderId: '697418114660',
  appId: '1:697418114660:web:215bf75d3bc5ba6f8fe171',
  measurementId: 'G-06F7LCTP85',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.databaseURL &&
    !firebaseConfig.apiKey.includes('REPLACE')
);

export function getAuthConsoleUrl() {
  const projectId = firebaseConfig.projectId || 'ipl-auction-2025-52778';
  return `https://console.firebase.google.com/project/${projectId}/authentication`;
}

export function getDatabaseRulesUrl() {
  const projectId = firebaseConfig.projectId || 'ipl-auction-2025-52778';
  return `https://console.firebase.google.com/project/${projectId}/database/${projectId}-default-rtdb/rules`;
}

export function initFirebaseServices() {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  const db = getDatabase(app);
  const auth = getAuth(app);
  return { app, db, auth };
}

export function ensureAnonymousUser(auth) {
  return new Promise((resolve, reject) => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        unsubscribe();
        if (user) {
          resolve(user);
          return;
        }
        signInAnonymously(auth)
          .then((credential) => resolve(credential.user))
          .catch(reject);
      },
      reject
    );
  });
}

export function describeAuthError(error) {
  const errCode = String((error && (error.code || error.message)) || '');
  const linkUrl = getAuthConsoleUrl();

  if (
    errCode.includes('configuration-not-found') ||
    errCode.includes('CONFIGURATION_NOT_FOUND')
  ) {
    return {
      title: 'Firebase Authentication Not Activated',
      type: 'configuration-not-found',
      detail: '',
      linkUrl,
    };
  }

  if (
    errCode.includes('operation-not-allowed') ||
    errCode.includes('admin-restricted-operation') ||
    errCode.includes('ADMIN_ONLY_OPERATION')
  ) {
    return {
      title: 'Anonymous Authentication Disabled',
      type: 'anonymous-disabled',
      detail: '',
      linkUrl,
    };
  }

  if (errCode.includes('network-request-failed')) {
    return {
      title: 'Network Connection Failed',
      type: 'network',
      detail:
        'Could not reach Firebase servers. Please verify your internet connection or firewall/proxy settings.',
      linkUrl,
    };
  }

  return {
    title: 'Firebase Sign-In Failed',
    type: 'generic',
    detail: (error && error.message) || errCode,
    linkUrl,
  };
}
