import { Block, Cloud, Palm } from "./kit";
import type { Pose, World } from "./types";

const STONE = "#ead9b8";
const STONE_LIT = "#f4e8cd";
const STONE_SHADE = "#d0bc94";
const TILE = "#b5543a";
const GREEN = "#24483a";

function Landing() {
  return (
    <svg viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="cl-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3466c8" />
          <stop offset="0.6" stopColor="#74a6ea" />
          <stop offset="1" stopColor="#cfe3f6" />
        </linearGradient>
        <linearGradient id="cl-lawn" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#62a05e" />
          <stop offset="1" stopColor="#356f43" />
        </linearGradient>
      </defs>
      <rect width="1600" height="800" fill="url(#cl-sky)" />
      <Cloud x={90} y={360} s={1.5} />
      <Cloud x={560} y={470} s={1} opacity={0.9} />
      <Cloud x={1370} y={300} s={1.7} />

      <path d="M0 640C200 560 420 600 640 570S1000 520 1200 580 1500 560 1600 590L1600 760L0 760Z" fill="#7f9bd0" />
      <path d="M0 680C260 630 520 670 780 640S1300 650 1600 630L1600 780L0 780Z" fill="#5f82b8" />

      {[60, 150, 250, 340, 620, 900, 1010, 1100, 1380, 1480, 1570].map((x, i) => (
        <circle key={x} cx={x} cy={716 - (i % 3) * 14} r={54 + (i % 4) * 9} fill={i % 2 ? "#3a7353" : "#2f5d49"} />
      ))}
      <Block x={410} y={640} w={230} h={124} wall="#f1e3c6" roof={TILE} glass="#566489" />
      <Block x={690} y={616} w={250} h={148} wall="#f6ebd2" roof={TILE} glass="#566489" />
      <Block x={980} y={654} w={160} h={110} wall="#eadbbb" roof={TILE} glass="#566489" />
      <Palm x={372} y={780} h={190} lean={-10} fill="#234636" />
      <Palm x={952} y={786} h={210} lean={12} fill="#234636" />
      <Palm x={1440} y={800} h={260} lean={-14} fill="#1d3b2e" />

      {/* Storke Tower, kept 78% of the way across so it stays in view on a phone. */}
      <rect x="1245" y="62" width="6" height="84" fill={STONE_SHADE} />
      <path d="M1226 146h44l-8-22h-28z" fill={STONE} />
      <rect x="1196" y="146" width="104" height="14" fill={STONE_LIT} />
      <rect x="1203" y="160" width="90" height="640" fill={STONE} />
      <rect x="1263" y="160" width="30" height="640" fill={STONE_SHADE} />
      <rect x="1203" y="160" width="10" height="640" fill={STONE_LIT} />
      {[1220, 1243, 1266].map((x) => (
        <rect key={x} x={x} y={186} width={13} height={150} rx={6.5} fill="#5d6283" />
      ))}
      <rect x="1198" y="352" width="100" height="9" fill={STONE_SHADE} />
      <rect x="1182" y="782" width="132" height="26" fill={STONE_LIT} />
      <rect x="1182" y="800" width="132" height="8" fill={STONE_SHADE} />

      <path d="M0 1000L0 790C300 760 700 806 1000 788S1400 796 1600 786L1600 1000Z" fill="url(#cl-lawn)" />
      <path d="M560 1000C660 900 880 844 1170 812L1330 812C1060 866 900 924 850 1000Z" fill="#ecdcbd" />

      <circle cx="90" cy="820" r="150" fill={GREEN} />
      <circle cx="230" cy="900" r="110" fill="#1d3d31" />
      <circle cx="1560" cy="900" r="130" fill={GREEN} />
      <path d="M0 1000L0 940C120 910 260 950 380 936S560 960 640 1000ZM1000 1000C1100 950 1260 930 1400 944S1540 930 1600 940L1600 1000Z" fill="#1b382d" />
      {Array.from({ length: 34 }, (_, i) => {
        const left = i < 17;
        const x = left ? 30 + ((i * 37) % 560) : 1040 + ((i * 41) % 540);
        const y = 952 + ((i * 23) % 40);
        return <circle key={i} cx={x} cy={y} r={5 + (i % 3)} fill={["#e86a8f", "#f4a7bb", "#d9483b"][i % 3]} />;
      })}
    </svg>
  );
}

function Play() {
  return (
    <svg viewBox="0 0 1600 1400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="cp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2c5cc0" />
          <stop offset="0.55" stopColor="#5f95e2" />
          <stop offset="1" stopColor="#b4d3f3" />
        </linearGradient>
      </defs>
      <rect width="1600" height="1400" fill="url(#cp-sky)" />
      <Cloud x={120} y={260} s={1.9} />
      <Cloud x={620} y={620} s={1.2} opacity={0.9} />
      <Cloud x={300} y={900} s={1.5} />
      <Cloud x={760} y={130} s={1} opacity={0.85} />

      <path d="M0 1210C220 1140 460 1180 700 1150S1000 1120 1200 1170L1200 1400L0 1400Z" fill="#7f9bd0" />
      {[80, 200, 330, 470, 610, 760, 900, 1040].map((x, i) => (
        <circle key={x} cx={x} cy={1300 - (i % 3) * 16} r={70 + (i % 4) * 10} fill={i % 2 ? "#3a7353" : "#2f5d49"} />
      ))}
      <Block x={380} y={1240} w={220} h={110} wall="#f1e3c6" roof={TILE} glass="#566489" />
      <Block x={700} y={1260} w={200} h={100} wall="#f6ebd2" roof={TILE} glass="#566489" />

      {/* The tower's face fills the right; the rope hangs 70% of the way across. */}
      <rect x="1164" y="0" width="436" height="1400" fill={STONE} />
      <rect x="1164" y="0" width="22" height="1400" fill={STONE_LIT} />
      <rect x="1450" y="0" width="150" height="1400" fill={STONE_SHADE} />
      {Array.from({ length: 20 }, (_, i) => (
        <g key={i} stroke="#c2ad83" strokeWidth="2" opacity="0.7">
          <line x1="1164" x2="1600" y1={i * 72 + 20} y2={i * 72 + 20} />
          <line x1={1250 + (i % 2) * 90} x2={1250 + (i % 2) * 90} y1={i * 72 + 20} y2={i * 72 + 92} />
          <line x1={1430 + (i % 2) * 70} x2={1430 + (i % 2) * 70} y1={i * 72 + 20} y2={i * 72 + 92} />
        </g>
      ))}
      <rect x="1290" y="150" width="50" height="290" rx="25" fill="#5d6283" />
      <rect x="1392" y="150" width="50" height="290" rx="25" fill="#525775" />

      <path d="M1120 0C1112 300 1128 700 1118 1400" fill="none" stroke="#b08a55" strokeWidth="9" />
      <path d="M1120 0C1112 300 1128 700 1118 1400" fill="none" stroke="#7d5f36" strokeWidth="9" strokeDasharray="3 10" opacity="0.7" />
    </svg>
  );
}

const NAVY = "#1d2d5c";
const GOLD = "#f0b429";
const KHAKI = "#c9a876";
const SKIN = "#e9b990";

function Hero({ pose }: { pose: Pose }) {
  if (pose === "idle") {
    return (
      <svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">
        <ellipse cx="100" cy="188" rx="30" ry="5" fill="#2a3a2c" opacity="0.3" />
        <rect x="85" y="179" width="15" height="8" rx="3" fill={NAVY} />
        <rect x="101" y="179" width="15" height="8" rx="3" fill={NAVY} />
        <rect x="110" y="70" width="17" height="42" rx="7" fill={GOLD} />
        <rect x="88" y="124" width="11" height="58" rx="5.5" fill={KHAKI} />
        <rect x="101" y="124" width="11" height="58" rx="5.5" fill={KHAKI} />
        <rect x="76" y="72" width="9" height="46" rx="4.5" fill={NAVY} />
        <rect x="115" y="72" width="9" height="46" rx="4.5" fill={NAVY} />
        <rect x="84" y="68" width="32" height="62" rx="12" fill={NAVY} />
        <circle cx="100" cy="52" r="14" fill={SKIN} />
        <rect x="87" y="27" width="26" height="17" rx="7" fill="#16224a" />
        <ellipse cx="100" cy="43" rx="25" ry="5" fill="#16224a" />
        <rect x="87" y="37" width="26" height="3" fill={GOLD} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <rect x="36" y="74" width="28" height="50" rx="10" fill={GOLD} transform="rotate(8 50 99)" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M64 128L74 164L98 170" stroke={KHAKI} strokeWidth="12" />
        <path d="M72 126L94 142L86 176" stroke="#b89766" strokeWidth="12" />
        <path d="M80 92L99 76" stroke="#16234a" strokeWidth="10" />
      </g>
      <rect x="92" y="164" width="16" height="9" rx="3.5" fill={NAVY} />
      <rect x="78" y="174" width="16" height="9" rx="3.5" fill={NAVY} />
      <rect x="56" y="70" width="32" height="60" rx="13" fill={NAVY} transform="rotate(8 72 100)" />
      <path d="M78 80L98 52" fill="none" stroke={NAVY} strokeWidth="10" strokeLinecap="round" />
      <circle cx="100" cy="74" r="6" fill={SKIN} />
      <circle cx="99" cy="50" r="6" fill={SKIN} />
      <circle cx="78" cy="54" r="14" fill={SKIN} />
      <g transform="rotate(-10 78 44)">
        <rect x="65" y="29" width="26" height="17" rx="7" fill="#16224a" />
        <ellipse cx="78" cy="45" rx="25" ry="5" fill="#16224a" />
        <rect x="65" y="39" width="26" height="3" fill={GOLD} />
      </g>
    </svg>
  );
}

export const campus: World = {
  id: "campus",
  name: "Campus",
  place: "UCSB · Santa Barbara",
  pitch: "Rarer answers climb higher.",
  cta: "Climb Storke",
  verb: "Climbed",
  Landing,
  Play,
  Hero,
};
