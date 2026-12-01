import { type Mood, mascotMood } from "../../shared/mascot.ts";

// The face is small, low on the ball and wide-set: dot eyes, a little mouth, soft cheeks.
// Eyes are never bigger than a dot, whatever the mood.
function Face({ mood }: { mood: Mood }) {
  if (mood === "sleepy") {
    // eyes closed in two soft curves, a tiny smile
    return (
      <>
        <path className="lid" d="M38 66 q5 4 10 0" />
        <path className="lid" d="M72 66 q5 4 10 0" />
        <path className="mouth" d="M56 71 q4 3 8 0" />
      </>
    );
  }
  if (mood === "awake") {
    // dot eyes and a smile
    return (
      <>
        <circle className="eye" cx="43" cy="66" r="3.2" />
        <circle className="eye" cx="77" cy="66" r="3.2" />
        <path className="mouth" d="M55 69 q5 6 10 0" />
      </>
    );
  }
  // the same dot eyes, worried brows and a wobbly mouth
  return (
    <>
      <path className="brow" d="M37 58 l10 -3" />
      <path className="brow" d="M83 58 l-10 -3" />
      <circle className="eye" cx="43" cy="66" r="3.4" />
      <circle className="eye" cx="77" cy="66" r="3.4" />
      <path className="mouth" d="M53 72 q3.5 -4 7 0 q3.5 4 7 0" />
    </>
  );
}

function Extras({ mood }: { mood: Mood }) {
  if (mood === "sleepy") {
    return (
      <>
        <text className="zzz" x="93" y="24">
          z
        </text>
        <text className="zzz" x="102" y="13">
          z
        </text>
      </>
    );
  }
  if (mood === "awake") {
    return <path className="star" d="M101 16 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" />;
  }
  return (
    <>
      <path className="drop" d="M97 30 q5 8 0 11 q-5 -3 0 -11z" />
      <path className="star" d="M17 24 l2 4.5 4.5 2 -4.5 2 -2 4.5 -2 -4.5 -4.5 -2 4.5 -2z" />
    </>
  );
}

/** The crystal ball. Its face follows the mood; the page shows the count beside it. */
export function Mascot({ needsYou }: { needsYou: number }) {
  const mood = mascotMood(needsYou);
  return (
    <svg
      className={`mascot mascot-${mood}`}
      viewBox="0 0 120 130"
      width="120"
      height="130"
      role="img"
      aria-label={`${needsYou} ${needsYou === 1 ? "thing needs" : "things need"} you`}
    >
      <path className="stand" d="M36 106 h48 l7 16 h-62z" />
      <rect className="stand-top" x="40" y="100" width="40" height="8" rx="4" />
      <circle className="ball" cx="60" cy="60" r="44" />
      <ellipse className="glow" cx="60" cy="50" rx="30" ry="24" />
      <path className="shine" d="M31 42 q6 -14 19 -19" />
      <ellipse className="cheek" cx="33" cy="73" rx="6.5" ry="4" />
      <ellipse className="cheek" cx="87" cy="73" rx="6.5" ry="4" />
      <g className="face">
        <Face mood={mood} />
      </g>
      <g className="extras">
        <Extras mood={mood} />
      </g>
    </svg>
  );
}
