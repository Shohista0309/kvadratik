import { useEffect, useRef, useState } from 'react';

export function useIdleSuggestionTimer(options: {
  enabled: boolean;
  delaySeconds: number;
  activityToken: number;
  isDrawing: boolean;
  onIdleTrigger: () => void;
}) {
  const { enabled, delaySeconds, activityToken, isDrawing, onIdleTrigger } = options;
  const [secondsRemaining, setSecondsRemaining] = useState<number>(delaySeconds);
  const triggeredForTokenRef = useRef<number>(-1);
  const onIdleRef = useRef(onIdleTrigger);
  onIdleRef.current = onIdleTrigger;

  useEffect(() => {
    if (!enabled || isDrawing || activityToken === 0) {
      setSecondsRemaining(delaySeconds);
      return;
    }

    // Reset countdown whenever activityToken changes
    const targetMs = Math.max(2, delaySeconds) * 1000;
    const startTime = Date.now();
    setSecondsRemaining(Math.max(2, delaySeconds));

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - startTime;
      const rem = Math.max(0, Math.ceil((targetMs - elapsed) / 1000));
      setSecondsRemaining(rem);

      if (elapsed >= targetMs && triggeredForTokenRef.current !== activityToken) {
        triggeredForTokenRef.current = activityToken;
        window.clearInterval(interval);
        onIdleRef.current();
      }
    }, 350);

    return () => {
      window.clearInterval(interval);
    };
  }, [enabled, delaySeconds, activityToken, isDrawing]);

  return {
    secondsRemaining,
  };
}
