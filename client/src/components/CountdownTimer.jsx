import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

export function CountdownTimer({ targetIso, label = 'Ends in' }) {
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, new Date(targetIso).getTime() - Date.now())
  );

  useEffect(() => {
    const update = () => {
      setRemainingMs(Math.max(0, new Date(targetIso).getTime() - Date.now()));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [targetIso]);

  const totalSec = Math.floor(remainingMs / 1000);
  const hrs = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');

  return (
    <span className="fd-countdown mono">
      <Clock size={13} /> {label} {remainingMs > 0 ? `${hrs}:${mins}:${secs}` : '00:00:00'}
    </span>
  );
}
