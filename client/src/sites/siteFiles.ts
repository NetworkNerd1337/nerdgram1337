import { api } from "../api";
import type { SiteFiles } from "./siteExport";

/** Saved files from this NerdGram server. */
export const serverSiteFiles: SiteFiles = {
  original: (path, signal) => api.readSiteOriginal(path, signal),
  companions: async (path, signal) => (await api.siteDataFiles(path, signal)).files,
  companion: (diagram, path, signal) => api.readSiteDataFile(diagram, path, signal),
};
