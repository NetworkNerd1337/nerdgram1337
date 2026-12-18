import { api } from "../api";
import type { LinkedPlanState } from "../lib/ipPlanLink";
import { useLinkedDocuments } from "./useLinkedDocuments";

/**
 * The IP and VLAN plans a diagram links in `nerdgram.ipPlans`. Plans load when
 * the list of linked paths changes, or when `reloadKey` changes. Nothing polls,
 * and nothing here changes the diagram text.
 */
export function useLinkedIpPlans(paths: readonly string[], reloadKey = 0): LinkedPlanState[] {
  return useLinkedDocuments(paths, api.readIpPlan, reloadKey);
}
