// Deterministic seat map so it renders the same for everyone (and on the server).
const COLS = 16;
const ROWS = 8;
const GHOST = new Set([3, 9, 14, 21, 27, 36, 40, 52, 58, 61, 67, 75, 83, 90, 99, 104, 113, 118, 122]);
const RELEASED = new Set([12, 47, 88, 109]);

export default function SeatMap() {
  return (
    <div className="seats" role="img" aria-label="Illustration of an auditorium where some selected attendees never arrived, leaving empty seats outlined in red">
      {Array.from({ length: COLS * ROWS }, (_, i) => {
        const c = i % COLS;
        let cls = "seat";
        if (c === 4 || c === 11) cls += " aisle";
        else if (GHOST.has(i)) cls += " ghost";
        else if (RELEASED.has(i)) cls += " released";
        return <div key={i} className={cls} />;
      })}
    </div>
  );
}
