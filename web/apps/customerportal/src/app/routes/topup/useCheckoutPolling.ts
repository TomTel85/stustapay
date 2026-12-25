import * as React from "react";

type PollOptions = {
  check: () => Promise<{ status: string }>;
  handleStatus: (status: string) => boolean;
  onWaiting: () => void;
  onDelayed: () => void;
  success: boolean;
  delayed: boolean;
};

export function useCheckoutPolling() {
  const timeout = React.useRef<number | null>(null);
  const generation = React.useRef(0);

  const stop = React.useCallback(() => {
    generation.current += 1;
    if (timeout.current !== null) {
      window.clearTimeout(timeout.current);
      timeout.current = null;
    }
  }, []);

  React.useEffect(() => stop, [stop]);

  const start = React.useCallback(
    ({ check, handleStatus, onWaiting, onDelayed, success, delayed }: PollOptions) => {
      stop();
      const run = generation.current;
      const limit = success ? 8 : 20;
      let attempt = delayed ? limit : 0;

      const poll = async () => {
        if (generation.current !== run) return;
        let failed = false;
        try {
          const result = await check();
          if (generation.current !== run || handleStatus(result.status)) return;
        } catch {
          if (generation.current !== run) return;
          failed = true;
        }

        attempt += 1;
        const extended = attempt >= (failed ? 5 : limit);
        if (extended) onDelayed();
        else if (!failed) onWaiting();
        const delay = success && !failed ? Math.min(8000, 1000 * 2 ** (attempt - 1)) : 2000;
        timeout.current = window.setTimeout(() => void poll(), extended ? 30000 : delay);
      };

      void poll();
    },
    [stop]
  );

  return { start, stop };
}
