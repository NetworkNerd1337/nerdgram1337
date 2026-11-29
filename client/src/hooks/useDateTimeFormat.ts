import { useEffect, useState } from "react";
import { DATE_TIME_FORMAT_EVENT, readDateTimeFormat, type DateTimeFormat } from "../lib/formatTime";

/** The date and time format saved in this browser. Updates when it changes, including in another tab. */
export function useDateTimeFormat(): DateTimeFormat {
  const [format, setFormat] = useState<DateTimeFormat>(readDateTimeFormat);

  useEffect(() => {
    const sync = () => setFormat(readDateTimeFormat());
    window.addEventListener(DATE_TIME_FORMAT_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(DATE_TIME_FORMAT_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return format;
}
