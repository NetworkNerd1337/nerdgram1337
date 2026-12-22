import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { requestCableLeave } from "../lib/cableLeave";

/** Go to a page from a menu action. Unsaved edits get the same check as a link on the page. */
export function useOpenHref(): (href: string) => void {
  const navigate = useNavigate();
  return useCallback(
    (href: string) => {
      if (requestCableLeave(href)) void navigate(href);
    },
    [navigate],
  );
}
