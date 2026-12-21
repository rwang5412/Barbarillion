import { Block, Palm } from "./kit";
import type { Pose, World } from "./types";

const DUSK = "#1b2a30";

function Landing() {
  return (
    <svg viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="bl-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b3a7c" />
          <stop offset="0.36" stopColor="#6f5aa6" />
          <stop offset="0.66" stopColor="#e58f7a" />
          <stop offset="0.86" stopColor="#f8be7c" />
          <stop offset="1" stopColor="#fbd9a0" />
        </linearGradient>
        <linearGradient id="bl-sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8a78bd" />
          <stop offset="0.3" stopColor="#4c559f" />
          <stop offset="1" stopColor="#27346f" />
        </linearGradient>
        <linearGradient id="bl-sand" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f0bf98" />
          <stop offset="1" stopColor="#b9807a" />
        </linearGradient>
        <radialGradient id="bl-glow">
          <stop offset="0" stopColor="#ffe9b8" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffe9b8" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="1600" height="620" fill="url(#bl-sky)" />
      {[
        [300, 170, 170, 13],
        [1090, 130, 230, 15],
        [880, 250, 150, 10],
        [190, 320, 130, 9],
        [1380, 290, 170, 11],
        [560, 90, 120, 9],
      ].map(([cx, cy, rx, ry]) => (
        <ellipse key={`${cx}-${cy}`} cx={cx} cy={cy} rx={rx} ry={ry} fill="#f3a6a0" opacity="0.42" />
      ))}
      <circle cx="720" cy="548" r="190" fill="url(#bl-glow)" />
      <circle cx="720" cy="548" r="40" fill="#fff2cf" />
      <path d="M0 546C200 520 420 534 610 556L610 566L0 566Z" fill="#62548f" opacity="0.85" />

      <rect y="556" width="1600" height="444" fill="url(#bl-sea)" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <rect key={i} x={660 + i * 6} y={566 + i * 22} width={120 - i * 12} height={5} rx={2.5} fill="#ffe3b0" opacity={0.75 - i * 0.07} />
      ))}
      {[620, 700, 790].map((y, i) => (
        <path key={y} d={`M${-40 + i * 60} ${y}q120-16 240 0t240 0 240 0`} fill="none" stroke="#ffffff" strokeWidth="2.5" opacity="0.18" />
      ))}

      {/* The shore runs from the lower left up to the bluff. */}
      <path d="M0 1000L0 884C240 826 520 748 800 656C1000 592 1250 566 1600 552L1600 1000Z" fill="#fff3df" opacity="0.75" />
      <path d="M0 1000L0 896C240 838 520 760 800 668C1000 602 1250 574 1600 560L1600 1000Z" fill="#d9a892" />
      <path d="M0 1000L0 920C240 860 520 782 800 690C1000 624 1250 592 1600 578L1600 1000Z" fill="url(#bl-sand)" />

      <path d="M1000 608C1150 540 1350 470 1600 418L1600 646C1400 612 1200 602 1000 608Z" fill="#2f5048" />
      <Block x={1170} y={486} w={120} h={68} wall="#f1d6ba" roof="#b86a55" glass="#5a4f7a" />
      <Block x={1318} y={440} w={140} h={92} wall="#f6e0c4" roof="#b86a55" glass="#5a4f7a" />
      <Block x={1474} y={404} w={126} h={106} wall="#ecd0b4" roof="#b86a55" glass="#5a4f7a" />
      <path d="M1000 614C1200 584 1400 592 1600 620L1600 660C1400 630 1200 620 1000 624Z" fill="#234039" />

      {/* Lifeguard tower */}
      <g fill="#33406f">
        <rect x="1016" y="604" width="4" height="40" />
        <rect x="1052" y="604" width="4" height="40" />
        <rect x="1008" y="600" width="56" height="5" />
        <path d="M1064 602l26 42h-7l-23-38z" />
      </g>
      <rect x="1014" y="574" width="44" height="26" fill="#51639c" />
      <path d="M1008 574h56l-7-10h-42z" fill="#33406f" />

      <Palm x={1128} y={604} h={210} lean={-14} fill={DUSK} />
      <Palm x={1262} y={560} h={250} lean={10} fill={DUSK} />
      <Palm x={1418} y={520} h={320} lean={-8} fill={DUSK} />
      <Palm x={1548} y={720} h={470} lean={-26} fill="#152226" />

      <path
        d="M0 1000L0 934C60 906 130 944 210 926C300 906 360 962 450 952C560 940 640 986 760 978C900 968 1010 992 1140 962C1250 936 1330 880 1430 868C1500 860 1560 884 1600 870L1600 1000Z"
        fill="#17302c"
      />
      <path d="M1180 1000C1240 930 1330 900 1420 902C1500 904 1560 930 1600 920L1600 1000Z" fill="#102421" />
    </svg>
  );
}

const KELP = [70, 190, 300, 1500];

function Play() {
  return (
    <svg viewBox="0 0 1600 1400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="bp-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4aa3e0" />
          <stop offset="0.3" stopColor="#1f6bbb" />
          <stop offset="0.7" stopColor="#0f3f86" />
          <stop offset="1" stopColor="#0a2a5c" />
        </linearGradient>
      </defs>
      <rect width="1600" height="1400" fill="url(#bp-water)" />
      {["470,0 620,0 400,1150 210,1150", "760,0 860,0 800,1250 660,1250", "1010,0 1180,0 1320,1100 1130,1100", "180,0 250,0 60,900 -40,900"].map((points) => (
        <polygon key={points} points={points} fill="#ffffff" opacity="0.07" />
      ))}
      <path d="M0 0H1600V58C1400 92 1200 40 1000 70S600 40 400 74 100 50 0 80Z" fill="#d6f0fd" opacity="0.6" />
      <path d="M0 0H1600V96C1380 130 1180 84 980 112S580 86 380 118 110 96 0 122Z" fill="#d6f0fd" opacity="0.22" />

      <path d="M1150 1400L1150 900C1200 780 1320 720 1440 760C1540 790 1600 860 1600 900L1600 1400Z" fill="#123f7c" />
      <path d="M1250 1400L1250 1010C1290 950 1380 930 1450 970C1520 1010 1560 1080 1600 1100L1600 1400Z" fill="#0f3470" />
      <path d="M0 1400L0 1000C120 940 260 980 330 1100C380 1190 420 1300 460 1400Z" fill="#0f3872" />

      {KELP.map((x, n) => (
        <g key={x}>
          <path
            d={`M${x} 1400C${x - 44} 1150 ${x + 44} 950 ${x} 700S${x + 34} 380 ${x} ${240 + n * 60}`}
            fill="none"
            stroke="#0b4650"
            strokeWidth="11"
            strokeLinecap="round"
          />
          {Array.from({ length: 10 }, (_, k) => {
            const side = k % 2 ? 1 : -1;
            const cy = 1340 - k * 104;
            return (
              <ellipse
                key={k}
                cx={x + side * 36}
                cy={cy}
                rx={46}
                ry={13}
                fill="#0e5560"
                transform={`rotate(${side * -28} ${x + side * 36} ${cy})`}
              />
            );
          })}
        </g>
      ))}

      {[
        [540, 330, 1],
        [640, 420, 0.8],
        [1010, 300, 1.1],
        [1080, 520, 0.8],
        [900, 760, 1],
        [520, 900, 1.2],
        [760, 1040, 0.9],
        [1040, 980, 1],
      ].map(([x, y, s]) => (
        <path
          key={`${x}-${y}`}
          transform={`translate(${x} ${y}) scale(${s})`}
          d="M0 0q16-11 34 0q-18 11-34 0zM33 0l12-8v16z"
          fill="#0c3774"
          opacity="0.75"
        />
      ))}
      <path d="M0 1400L0 1310C300 1258 700 1326 1000 1288S1400 1262 1600 1304L1600 1400Z" fill="#082450" />
    </svg>
  );
}

const NAVY = "#1d2d5c";
const GOLD = "#f2c230";
const SKIN = "#e9b990";

function Hero({ pose }: { pose: Pose }) {
  if (pose === "idle") {
    return (
      <svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">
        <ellipse cx="100" cy="188" rx="34" ry="5" fill="#3a2b4a" opacity="0.3" />
        <ellipse cx="86" cy="186" rx="17" ry="5" fill={GOLD} />
        <ellipse cx="114" cy="186" rx="17" ry="5" fill={GOLD} />
        <rect x="112" y="62" width="15" height="50" rx="7.5" fill={GOLD} />
        <rect x="88" y="124" width="11" height="60" rx="5.5" fill={NAVY} />
        <rect x="101" y="124" width="11" height="60" rx="5.5" fill={NAVY} />
        <rect x="76" y="72" width="9" height="46" rx="4.5" fill={NAVY} />
        <rect x="115" y="72" width="9" height="46" rx="4.5" fill={NAVY} />
        <rect x="84" y="68" width="32" height="64" rx="12" fill={NAVY} />
        <rect x="84" y="112" width="32" height="5" fill={GOLD} />
        <circle cx="100" cy="50" r="16" fill={NAVY} />
        <ellipse cx="100" cy="53" rx="10.5" ry="11" fill={SKIN} />
        <rect x="88" y="45" width="24" height="11" rx="5.5" fill="#9bd8f6" stroke={GOLD} strokeWidth="2.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <g className="bubbles" fill="none" stroke="#e6f6ff" strokeWidth="2.5">
        <circle cx="150" cy="96" r="6" />
        <circle cx="162" cy="78" r="4" />
        <circle cx="146" cy="70" r="8" />
      </g>
      <g transform="rotate(24 100 100)">
        <path d="M14 90l36 7v11l-40 9z" fill={GOLD} />
        <path d="M18 110l34-5v11l-38 14z" fill="#d9a91e" />
        <rect x="46" y="95" width="52" height="11" rx="5.5" fill={NAVY} />
        <rect x="46" y="104" width="50" height="10" rx="5" fill="#16234a" />
        <rect x="90" y="76" width="54" height="16" rx="8" fill={GOLD} />
        <rect x="143" y="80" width="7" height="7" rx="2" fill="#8a93ad" />
        <rect x="88" y="89" width="62" height="25" rx="12.5" fill={NAVY} />
        <rect x="118" y="89" width="6" height="25" fill={GOLD} />
        <rect x="138" y="104" width="42" height="9" rx="4.5" fill={NAVY} transform="rotate(14 138 108)" />
        <circle cx="181" cy="119" r="5.5" fill={SKIN} />
        <circle cx="162" cy="94" r="15" fill={NAVY} />
        <ellipse cx="167" cy="97" rx="9.5" ry="10.5" fill={SKIN} />
        <rect x="161" y="89" width="17" height="10" rx="5" fill="#9bd8f6" stroke={GOLD} strokeWidth="2.5" />
        <path d="M150 84q8-6 16 14" fill="none" stroke="#2b3450" strokeWidth="3" />
      </g>
    </svg>
  );
}

export const beach: World = {
  id: "beach",
  name: "Beach",
  place: "UCSB · Santa Barbara · Isla Vista",
  pitch: "Rarer answers dive deeper.",
  cta: "Dive the coast",
  verb: "Dived",
  Landing,
  Play,
  Hero,
};
