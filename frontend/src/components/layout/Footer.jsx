import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { authAPI } from '../../api/auth';
import './Footer.css';

function CampusSkylineSVG({ embedded }) {
  return (
    <div className={`footer-skyline-wrap ${embedded ? 'is-embedded' : ''}`} aria-hidden="true">
      {/* Ambient floating elements */}
      <svg
        className="footer-skyline-svg"
        viewBox="0 0 1440 160"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Back gentle hill */}
        <path
          className="skyline-layer skyline-hill-back"
          d="M0 160V114C140 82 280 96 420 112C560 128 700 72 860 88C1020 104 1160 126 1300 96C1365 82 1410 86 1440 94V160H0Z"
          fill="currentColor"
          fillOpacity="0.28"
        />

        {/* Floating tiny paper plane / balloon */}
        <g className="skyline-float-balloon">
          <ellipse cx="1018" cy="48" rx="18" ry="22" fill="currentColor" />
          <path d="M1011 68H1025L1022 76H1014L1011 68Z" fill="currentColor" />
          <line x1="1014" y1="68" x2="1015" y2="76" stroke="var(--footer-bg-top)" strokeWidth="1.2" />
          <line x1="1022" y1="68" x2="1021" y2="76" stroke="var(--footer-bg-top)" strokeWidth="1.2" />
        </g>

        {/* Distant cloud */}
        <g className="skyline-drift-cloud">
          <path
            d="M320 42C320 35 326 30 333 30C336 23 343 19 351 19C362 19 370 27 371 37C376 37 380 41 380 46H320V42Z"
            fill="currentColor"
            fillOpacity="0.22"
          />
        </g>

        {/* Mid skyline: campus blocks, hostel towers, trees */}
        <g className="skyline-layer skyline-buildings">
          {/* Left campus block + windows */}
          <rect x="64" y="68" width="44" height="58" fill="currentColor" />
          <rect x="72" y="76" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="83" y="76" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="94" y="76" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="72" y="88" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="83" y="88" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="94" y="88" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="72" y="100" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="94" y="100" width="6" height="6" fill="var(--footer-bg-top)" />

          {/* Short side wing */}
          <rect x="112" y="88" width="32" height="40" fill="currentColor" />
          <rect x="119" y="96" width="5" height="5" fill="var(--footer-bg-top)" />
          <rect x="130" y="96" width="5" height="5" fill="var(--footer-bg-top)" />

          {/* Left lollipop trees */}
          <g className="skyline-tree">
            <rect x="242" y="92" width="3" height="28" fill="currentColor" />
            <circle cx="243.5" cy="86" r="10" fill="currentColor" />
            <rect x="262" y="100" width="2.5" height="22" fill="currentColor" />
            <circle cx="263.25" cy="96" r="7" fill="currentColor" />
            <rect x="280" y="95" width="3" height="26" fill="currentColor" />
            <circle cx="281.5" cy="89" r="9" fill="currentColor" />
          </g>

          {/* Center-right campus towers & library dome */}
          <rect x="690" y="64" width="38" height="60" fill="currentColor" />
          <rect x="697" y="72" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="708" y="72" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="717" y="72" width="5" height="6" fill="var(--footer-bg-top)" />
          <rect x="697" y="84" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="708" y="84" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="697" y="96" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="717" y="96" width="5" height="6" fill="var(--footer-bg-top)" />

          {/* Library rotunda dome */}
          <path d="M742 110C742 84 794 84 794 110V130H742V110Z" fill="currentColor" />
          <rect x="766" y="76" width="4" height="12" fill="currentColor" />
          <circle cx="768" cy="74" r="3.5" fill="currentColor" />
          <rect x="752" y="102" width="7" height="12" rx="3.5" fill="var(--footer-bg-top)" />
          <rect x="765" y="102" width="7" height="12" rx="3.5" fill="var(--footer-bg-top)" />
          <rect x="778" y="102" width="7" height="12" rx="3.5" fill="var(--footer-bg-top)" />

          {/* Tall hostel block */}
          <rect x="808" y="54" width="46" height="74" fill="currentColor" />
          <rect x="816" y="64" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="828" y="64" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="840" y="64" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="816" y="76" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="828" y="76" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="840" y="76" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="816" y="88" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="840" y="88" width="7" height="6" fill="var(--footer-bg-top)" />

          <rect x="862" y="78" width="32" height="50" fill="currentColor" />
          <rect x="869" y="86" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="880" y="86" width="6" height="6" fill="var(--footer-bg-top)" />
          <rect x="869" y="98" width="6" height="6" fill="var(--footer-bg-top)" />

          {/* Right trees */}
          <g className="skyline-tree">
            <rect x="1084" y="96" width="3" height="28" fill="currentColor" />
            <circle cx="1085.5" cy="90" r="9.5" fill="currentColor" />
            <rect x="1104" y="102" width="2.5" height="22" fill="currentColor" />
            <circle cx="1105.25" cy="98" r="6.5" fill="currentColor" />
            <rect x="1122" y="94" width="3" height="28" fill="currentColor" />
            <circle cx="1123.5" cy="88" r="10.5" fill="currentColor" />
          </g>

          {/* Far right campus block */}
          <rect x="1296" y="72" width="52" height="60" fill="currentColor" />
          <rect x="1305" y="82" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="1318" y="82" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="1331" y="82" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="1305" y="94" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="1331" y="94" width="7" height="6" fill="var(--footer-bg-top)" />
          <rect x="1354" y="90" width="30" height="44" fill="currentColor" />
        </g>

        {/* Campus Bicycle Accent on left crest */}
        <g className="skyline-accent-bike" transform="translate(168 95) rotate(-5)">
          <circle cx="14" cy="24" r="11" stroke="#FF6B7B" strokeWidth="3" fill="none" />
          <circle cx="48" cy="24" r="11" stroke="#FF6B7B" strokeWidth="3" fill="none" />
          <path d="M14 24L27 10H42L48 24M27 10L31 24H14M42 10L39 4H34" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </g>

        {/* Stack of books accent on right crest */}
        <g className="skyline-accent-books" transform="translate(1196 90) rotate(6)">
          <rect x="0" y="18" width="52" height="10" rx="2" fill="#FF6B7B" />
          <rect x="4" y="8" width="44" height="10" rx="2" fill="#FFFFFF" fillOpacity="0.92" />
          <rect x="8" y="0" width="36" height="8" rx="2" fill="#E6485D" />
        </g>

        {/* Main foreground rolling hill (fuses seamlessly into footer body) */}
        <path
          className="skyline-layer skyline-hill-front"
          d="M0 160V128C110 92 220 96 340 120C450 142 540 100 660 116C790 134 910 146 1050 118C1165 95 1280 96 1440 126V160H0Z"
          fill="var(--footer-bg-top)"
        />
      </svg>
    </div>
  );
}

export const Footer = ({ embedded = false } = {}) => {
  const [supportEmail, setSupportEmail] = useState('');
  const [revealed, setRevealed] = useState(false);
  const footerRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    authAPI
      .getLegalCurrent({ includeSections: false, signal: controller.signal })
      .then((data) => {
        const email = data?.contact?.support_email?.trim();
        if (email) {
          setSupportEmail(email);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  // Trigger section division rise animation once footer approaches viewport
  useEffect(() => {
    const el = footerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setRevealed(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <footer
      ref={footerRef}
      className={`site-footer ${embedded ? 'site-footer--embedded' : ''} ${revealed ? 'is-revealed' : ''}`}
    >
      <CampusSkylineSVG embedded={embedded} />

      <div className="site-footer-body">
        <div className={embedded ? 'site-footer-inner' : 'container site-footer-inner'}>
          <div className="site-footer-grid">
            {/* Brand column */}
            <div className="site-footer-col site-footer-brand-col">
              <div className="site-footer-brand">
                <span className="site-footer-brand-cu">CU</span>
                <span className="site-footer-brand-sub">marketplace</span>
              </div>
              <p className="site-footer-tagline">
                Independent student marketplace for Chandigarh University.
              </p>
              <p className="site-footer-pills">BUY · SELL · RENT · REQUEST</p>
            </div>

            {/* Browse */}
            <nav className="site-footer-col" aria-label="Browse marketplace">
              <h3 className="site-footer-heading">Marketplace</h3>
              <ul className="site-footer-list">
                <li>
                  <Link to="/marketplace" className="site-footer-link">All listings</Link>
                </li>
                <li>
                  <Link to="/marketplace?type=SELL" className="site-footer-link">Buy items</Link>
                </li>
                <li>
                  <Link to="/marketplace?type=RENT" className="site-footer-link">Rent items</Link>
                </li>
                <li>
                  <Link to="/requests" className="site-footer-link">Campus requests</Link>
                </li>
              </ul>
            </nav>

            {/* Account */}
            <nav className="site-footer-col" aria-label="Account links">
              <h3 className="site-footer-heading">Account</h3>
              <ul className="site-footer-list">
                <li>
                  <Link to="/sell" className="site-footer-link">Post listing</Link>
                </li>
                <li>
                  <Link to="/my-listings" className="site-footer-link">My listings</Link>
                </li>
                <li>
                  <Link to="/wishlist" className="site-footer-link">Saved items</Link>
                </li>
                <li>
                  <Link to="/chat" className="site-footer-link">Messages</Link>
                </li>
              </ul>
            </nav>

            {/* Legal / Info */}
            <nav className="site-footer-col" aria-label="Legal and contact">
              <h3 className="site-footer-heading">Information</h3>
              <ul className="site-footer-list">
                <li>
                  <Link to="/privacy-policy" className="site-footer-link">Privacy policy</Link>
                </li>
                <li>
                  <Link to="/terms" className="site-footer-link">Terms of service</Link>
                </li>
                {supportEmail && (
                  <li>
                    <a href={`mailto:${supportEmail}`} className="site-footer-link">
                      {supportEmail}
                    </a>
                  </li>
                )}
              </ul>
            </nav>
          </div>

          <div className="site-footer-bottom">
            <p className="site-footer-copy">
              © {new Date().getFullYear()} CUmarketplace · Chandigarh University
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
};
