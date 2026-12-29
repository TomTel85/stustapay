import * as React from "react";
import { DateTime } from "luxon";

export const eventTimeZone = "Europe/Berlin";

export const useBusinessDay = (dailyEndTime?: string | null) => {
  const dailyEndParts = React.useMemo(() => {
    if (!dailyEndTime) {
      return { hour: 0, minute: 0, second: 0 };
    }
    const timeParts = dailyEndTime.split(":");
    return {
      hour: parseInt(timeParts[0], 10) || 0,
      minute: parseInt(timeParts[1], 10) || 0,
      second: parseInt(timeParts[2], 10) || 0,
    };
  }, [dailyEndTime]);

  const businessDayStartForDate = React.useCallback(
    (date: DateTime) => date.startOf("day").set({ ...dailyEndParts, millisecond: 0 }),
    [dailyEndParts]
  );

  const getBusinessDayStart = React.useCallback(
    (now: DateTime) => {
      const boundary = businessDayStartForDate(now);
      return now < boundary ? businessDayStartForDate(now.minus({ days: 1 })) : boundary;
    },
    [businessDayStartForDate]
  );
  const [now, setNow] = React.useState(() => DateTime.now().setZone(eventTimeZone));
  const currentBusinessDayStart = React.useMemo(() => getBusinessDayStart(now), [getBusinessDayStart, now]);

  React.useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const updateClock = () => {
      clearTimeout(timeout);
      const currentTime = DateTime.now().setZone(eventTimeZone);
      const start = getBusinessDayStart(currentTime);
      setNow((previous) => (getBusinessDayStart(previous).equals(start) ? previous : currentTime));
      const nextStart = businessDayStartForDate(start.plus({ days: 1 }));
      timeout = setTimeout(updateClock, Math.max(1, nextStart.diff(currentTime).as("milliseconds")));
    };
    updateClock();
    window.addEventListener("focus", updateClock);
    return () => {
      window.removeEventListener("focus", updateClock);
      clearTimeout(timeout);
    };
  }, [businessDayStartForDate, getBusinessDayStart]);

  return { currentBusinessDayStart, businessDayStartForDate, dailyEndParts };
};
