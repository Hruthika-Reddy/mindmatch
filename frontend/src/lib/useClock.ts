import { useEffect, useState } from 'react';

/** The current time, updated every second. `offset` corrects a wrong clock on this device. */
export function useClock(offset = 0) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [offset]);
  return now;
}
