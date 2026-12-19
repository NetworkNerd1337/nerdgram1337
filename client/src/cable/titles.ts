export function viewTitle(view: string): string {
  if (view === "connection") return "Connection view";
  if (view === "trace") return "Trace a cable";
  if (view === "racks") return "Rack and panel";
  if (view === "hierarchy") return "Hierarchy";
  if (view === "strands") return "Fiber strands";
  if (view === "splices") return "Splices";
  return "Cable schedule";
}
