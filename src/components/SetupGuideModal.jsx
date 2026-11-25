export default function SetupGuideModal({ visible }) {
  if (!visible) return null;

  return (
    <div className="setup-guide-overlay">
      <div className="setup-guide-card">
        <h2 style={{ color: '#f0a500', marginBottom: 16 }}>
          🔥 Firebase Setup Required
        </h2>
        <p style={{ color: '#7a8499', marginBottom: 20, lineHeight: 1.7 }}>
          Set up Firebase before hosting. Update your configuration in{' '}
          <strong>src/firebase.js</strong>.
        </p>
        <ol style={{ color: '#e8eaf0', lineHeight: 2.2, paddingLeft: 20 }}>
          <li>Create a Firebase project and register a Web app.</li>
          <li>
            Enable <strong>Authentication → Anonymous</strong>.
          </li>
          <li>
            Create a <strong>Realtime Database</strong> and deploy your security
            rules.
          </li>
          <li>
            Replace the <code>firebaseConfig</code> values in{' '}
            <code>src/firebase.js</code>.
          </li>
          <li>Build and publish the game with Firebase Hosting.</li>
        </ol>
        <p style={{ color: '#7a8499', marginTop: 20, fontSize: 13 }}>
          Do not use Realtime Database test mode for a public game. Share invite
          links only with players you trust.
        </p>
      </div>
    </div>
  );
}
