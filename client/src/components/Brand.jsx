function Brand({ compact = false }) {
  return (
    <span className={`brand${compact ? " brand-compact" : ""}`}>
      <svg
        className="brand-mark"
        viewBox="0 0 36 36"
        role="img"
        aria-label="StreamSync"
      >
        <defs>
          <linearGradient id="streamsync-mark" x1="4" y1="4" x2="32" y2="32">
            <stop stopColor="#9a8cff" />
            <stop offset="1" stopColor="#55b8ff" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="32" height="32" rx="11" fill="url(#streamsync-mark)" />
        <path
          d="M11 13.5h8.4a3.1 3.1 0 0 1 0 6.2h-2.8a3.1 3.1 0 0 0 0 6.2H25"
          fill="none"
          stroke="#fff"
          strokeLinecap="round"
          strokeWidth="2.7"
          transform="translate(0 -3.7)"
        />
        <circle cx="11" cy="9.8" r="1.5" fill="#fff" />
        <circle cx="25" cy="26.2" r="1.5" fill="#fff" />
      </svg>
      {!compact && <span className="brand-name">Stream<span>Sync</span></span>}
    </span>
  );
}

export default Brand;
