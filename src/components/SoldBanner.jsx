export default function SoldBanner({ banner }) {
  return (
    <div className={`status-banner${banner.visible ? ' visible' : ''}`}>
      <div className="status-banner-inner">
        <div className="sold-emoji">{banner.emoji}</div>
        <h2>{banner.title}</h2>
        <p>{banner.desc}</p>
      </div>
    </div>
  );
}
