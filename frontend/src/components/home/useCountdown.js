import { useEffect, useState } from "react";

const untilMidnight = () => {
  const now = new Date();
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  const total = Math.max(0, Math.floor((end - now) / 1000));
  return {
    hours: Math.floor(total / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
};

/** Time left until local midnight, recomputed from the clock every second. */
export function useMidnightCountdown() {
  const [left, setLeft] = useState(untilMidnight);

  useEffect(() => {
    const id = setInterval(() => setLeft(untilMidnight()), 1000);
    return () => clearInterval(id);
  }, []);

  return left;
}

export const pad2 = (n) => String(n).padStart(2, "0");
