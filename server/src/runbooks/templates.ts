/**
 * Shipped change runbook templates. The gallery lists them under their own
 * category. Use template writes a new `.runbook.json` file from one.
 *
 * Every host name, address, number, and team here is synthetic. Addresses use
 * the documentation ranges (RFC 5737 and RFC 3849), AS numbers are private
 * (RFC 6996), and the change number, dates, and people are left blank so each
 * new runbook is filled in for its own change.
 */

import {
  blankFields,
  blankStep,
  emptyRunbook,
  stepRowId,
  type RecordField,
  type RunbookDocument,
  type RunbookStep,
  type StepField,
} from "./model.js";

export const RUNBOOK_TEMPLATE_CATEGORY = "Change runbooks";

export type RunbookTemplate = {
  id: string;
  title: string;
  description: string;
  tags: readonly string[];
  /** Short lines for the gallery card: steps, phases, change type and risk. */
  summary: readonly string[];
  build: () => RunbookDocument;
};

type Row = Partial<Record<StepField, string>>;
type Fields = Partial<Record<RecordField, string>>;

/** A runbook from fields and steps. Every step starts Not started. Columns a step fills are shown. */
function runbook(name: string, fields: Fields, rows: readonly Row[]): RunbookDocument {
  const doc = emptyRunbook(name);
  const steps: RunbookStep[] = rows.map((row, index) => ({ ...blankStep(stepRowId(index)), status: "Not started", ...row }));
  const used = new Set<string>();
  for (const step of steps) {
    for (const [key, value] of Object.entries(step)) {
      if (key !== "id" && value.trim()) used.add(key);
    }
  }
  return {
    ...doc,
    fields: { ...blankFields(), changeType: "Normal", state: "Draft", ...fields },
    steps,
    hiddenColumns: doc.hiddenColumns.filter((id) => !used.has(id)),
  };
}

const NOC = "NOC";
const ENGINEER = "Network engineer";

/** A router OS upgrade in a maintenance window, with a boot-variable rollback. */
export function templateRouterUpgrade(): RunbookDocument {
  return runbook(
    "Router OS upgrade",
    {
      category: "Network",
      priority: "3 - Moderate",
      risk: "Moderate",
      impact: "Medium",
      expectedOutage: "About 15 minutes of WAN outage at Branch 01 while the router reloads.",
      riskAnalysis:
        "The router is a single point of failure for Branch 01. The new image is on the approved software list. Rollback is a boot variable change and a reload.",
      assignmentGroup: "Network operations",
      maintenanceWindow: "Saturday 22:00 to 23:00 local",
      timeZone: "Local site time",
      shortDescription: "Upgrade br01-rtr-01 to the approved OS release",
      affectedServices: "Branch 01 WAN, internet, and voice",
      configurationItems: "br01-rtr-01",
      locations: "Branch 01",
      description: "Upgrade the branch router br01-rtr-01 from the current OS release to the approved release, to fix known defects and stay on a supported version.",
      justification: "The current release is past end of software maintenance and is affected by vendor advisories.",
      inScope: "br01-rtr-01 OS image, boot variable, and a reload.",
      outOfScope: "Configuration changes. Other branch devices.",
      prerequisites: "New image downloaded and its hash checked against the vendor value. Console or out-of-band access tested. Site contact told about the outage.",
      implementationPlan: "Copy the image, set the boot variable, save, reload, and check routing and services.",
      testPlan: "Version shows the new release. WAN and internet routes are present. Test calls from the branch succeed.",
      backoutPlan: "Set the boot variable back to the previous image, save, and reload. The previous image stays on flash until the change is closed.",
      rollbackTrigger: "The router does not come back within 20 minutes, or routing or voice checks fail and cannot be fixed by 22:45.",
      communicationPlan: "Tell the site contact and the service desk 24 hours before, at the start, and at the end of the window.",
    },
    [
      { phase: "Pre-check", task: "Confirm console or out-of-band access", target: "br01-rtr-01", owner: ENGINEER, expectedResult: "Console login works", duration: "5" },
      { phase: "Pre-check", task: "Back up the running configuration", details: "copy running-config tftp://198.51.100.10/br01-rtr-01-pre.cfg", target: "br01-rtr-01", owner: ENGINEER, expectedResult: "Backup file saved", duration: "5" },
      { phase: "Pre-check", task: "Record routing and interface state", details: "show version\nshow ip interface brief\nshow ip route summary", target: "br01-rtr-01", owner: ENGINEER, expectedResult: "Output saved to the change record", duration: "5" },
      { phase: "Pre-check", task: "Check the new image hash", details: "verify /md5 flash:new-image.bin", target: "br01-rtr-01", owner: ENGINEER, expectedResult: "Hash matches the vendor value", duration: "5" },
      { phase: "Communication", task: "Announce the start of the window", owner: NOC, expectedResult: "Service desk and site contact told", duration: "2" },
      { phase: "Implementation", task: "Set the boot variable to the new image", details: "boot system flash:new-image.bin\nboot system flash:current-image.bin", target: "br01-rtr-01", owner: ENGINEER, expectedResult: "Boot order lists the new image first", duration: "3" },
      { phase: "Implementation", task: "Save and reload", details: "write memory\nreload", target: "br01-rtr-01", owner: ENGINEER, expectedResult: "Router reloads", duration: "15" },
      { phase: "Validation", task: "Check the running version", details: "show version", target: "br01-rtr-01", owner: ENGINEER, expectedResult: "New release is running", duration: "2" },
      { phase: "Validation", task: "Compare routing and interfaces with the pre-check", details: "show ip interface brief\nshow ip route summary", target: "br01-rtr-01", owner: ENGINEER, expectedResult: "Same interfaces up and same route counts", duration: "5" },
      { phase: "Validation", task: "Test internet and a voice call from the branch", owner: "Site contact", expectedResult: "Browsing and calls work", duration: "5" },
      { phase: "Rollback", task: "Set the boot variable back to the previous image", details: "no boot system\nboot system flash:current-image.bin", target: "br01-rtr-01", owner: ENGINEER, expectedResult: "Boot order lists the previous image", duration: "3" },
      { phase: "Rollback", task: "Save, reload, and repeat the validation steps", details: "write memory\nreload", target: "br01-rtr-01", owner: ENGINEER, expectedResult: "Previous release running and services restored", duration: "20" },
      { phase: "Communication", task: "Announce the end of the window and the outcome", owner: NOC, expectedResult: "Service desk and site contact told", duration: "2" },
      { phase: "Post-implementation", task: "Update the CMDB record and close the change", owner: ENGINEER, expectedResult: "CI shows the new version", duration: "5" },
    ],
  );
}

/** A firewall rule change for a new application, with a rule disable as the rollback. */
export function templateFirewallRule(): RunbookDocument {
  return runbook(
    "Firewall rule change",
    {
      changeType: "Standard",
      category: "Security",
      priority: "4 - Low",
      risk: "Low",
      impact: "Low",
      expectedOutage: "None expected.",
      riskAnalysis: "Adds one allow rule above the default deny. A wrong object could allow more traffic than intended, so the rule is reviewed before it is committed.",
      assignmentGroup: "Network security",
      shortDescription: "Allow the app servers to reach the new database tier",
      affectedServices: "Example ordering application",
      configurationItems: "dc1-fw-01 (active), dc1-fw-02 (standby)",
      locations: "Data center 1",
      description: "Add an allow rule from the app server group to the database group on TCP 5432.",
      justification: "Needed for the application release scheduled after this change.",
      inScope: "One rule and two address objects on the data center firewall pair.",
      outOfScope: "NAT. Other rules.",
      prerequisites: "Security review of the source, destination, and port. Rule request approved by the application owner.",
      implementationPlan: "Create the address objects, add the rule, review the diff, and commit.",
      testPlan: "The application team tests a database connection. The rule hit count increases.",
      backoutPlan: "Disable the new rule and commit. Delete it after the change is reviewed.",
      rollbackTrigger: "Unexpected traffic is allowed, or another application breaks after the commit.",
      communicationPlan: "Tell the application owner when the rule is live.",
    },
    [
      { phase: "Pre-check", task: "Export the current policy", target: "dc1-fw-01", owner: ENGINEER, expectedResult: "Policy backup saved", duration: "5" },
      { phase: "Pre-check", task: "Confirm the pair is healthy and in sync", target: "dc1-fw-01", owner: ENGINEER, expectedResult: "HA in sync, no pending changes", duration: "3" },
      { phase: "Implementation", task: "Create address objects", details: "APP-SERVERS 192.0.2.32/28\nDB-TIER 198.51.100.64/28", target: "dc1-fw-01", owner: ENGINEER, expectedResult: "Objects created", duration: "5" },
      { phase: "Implementation", task: "Add the allow rule above the default deny", details: "APP-SERVERS to DB-TIER, TCP 5432, log at session end", target: "dc1-fw-01", owner: ENGINEER, expectedResult: "Rule in the right place", duration: "5" },
      { phase: "Implementation", task: "Peer review the diff, then commit", owner: "Peer reviewer", expectedResult: "Commit succeeds and syncs to the standby", duration: "10" },
      { phase: "Validation", task: "Test a database connection from an app server", target: "app server", owner: "Application team", expectedResult: "Connection succeeds", duration: "5" },
      { phase: "Validation", task: "Check the rule hit count and the logs", target: "dc1-fw-01", owner: ENGINEER, expectedResult: "Hits from the app servers only", duration: "5" },
      { phase: "Rollback", task: "Disable the new rule and commit", target: "dc1-fw-01", owner: ENGINEER, expectedResult: "Rule disabled on both firewalls", duration: "5" },
      { phase: "Communication", task: "Tell the application owner the rule is live", owner: ENGINEER, expectedResult: "Owner confirms", duration: "2" },
    ],
  );
}

/** A cutover from an old carrier circuit to a new one, with the old circuit kept until the change closes. */
export function templateCircuitCutover(): RunbookDocument {
  return runbook(
    "Carrier circuit cutover",
    {
      category: "Network",
      priority: "3 - Moderate",
      risk: "Moderate",
      impact: "Medium",
      expectedOutage: "Up to 10 minutes of internet loss at HQ while BGP moves to the new circuit.",
      riskAnalysis: "The new circuit is tested before the move. The old circuit stays connected and can be put back by a cable move and a BGP change.",
      assignmentGroup: "Network operations",
      maintenanceWindow: "Sunday 06:00 to 08:00 local",
      shortDescription: "Move HQ internet from the old circuit to the new circuit",
      affectedServices: "HQ internet and remote access VPN",
      configurationItems: "hq-edge-01, new circuit, old circuit",
      locations: "HQ",
      description: "Move the HQ internet handoff to the new carrier circuit and BGP session, then keep the old circuit as a fallback until the change closes.",
      justification: "The new circuit has more bandwidth and a lower monthly cost. The old contract ends this quarter.",
      inScope: "hq-edge-01 WAN interface, BGP neighbors, and the handoff cable.",
      outOfScope: "Firewall policy and internal routing.",
      prerequisites: "New circuit delivered and tested by the carrier. BGP session details received. Carrier NOC ticket open for the window.",
      implementationPlan: "Record the current state, configure the new neighbor shut, move the handoff cable, bring the new neighbor up, then shut the old neighbor.",
      testPlan: "BGP is established, the default route is learned, public services answer from outside, and a speed test meets the order.",
      backoutPlan: "Move the cable back to the old handoff, shut the new BGP neighbor, and bring the old neighbor up.",
      rollbackTrigger: "BGP does not come up within 15 minutes, or public services fail and cannot be fixed by 07:30.",
      communicationPlan: "Tell the service desk before and after. Carrier NOC on the bridge for the window.",
    },
    [
      { phase: "Pre-check", task: "Confirm the carrier NOC is on the bridge", owner: NOC, expectedResult: "Carrier engineer joined", duration: "5" },
      { phase: "Pre-check", task: "Record the current BGP state", details: "show bgp summary\nshow ip route 0.0.0.0", target: "hq-edge-01", owner: ENGINEER, expectedResult: "Output saved to the change record", duration: "5" },
      { phase: "Pre-check", task: "Ping the new carrier next hop on the new handoff", details: "ping 203.0.113.1 source 203.0.113.2", target: "hq-edge-01", owner: ENGINEER, expectedResult: "Replies from the carrier", duration: "5" },
      { phase: "Implementation", task: "Bring up the new BGP neighbor", details: "router bgp 64512\n neighbor 203.0.113.1 remote-as 64513\n neighbor 203.0.113.1 activate", target: "hq-edge-01", owner: ENGINEER, expectedResult: "Neighbor established", duration: "5" },
      { phase: "Implementation", task: "Prefer the new path and shut the old neighbor", details: "neighbor 198.51.100.1 shutdown", target: "hq-edge-01", owner: ENGINEER, expectedResult: "Default route via the new circuit", duration: "5" },
      { phase: "Validation", task: "Check BGP and the default route", details: "show bgp summary\nshow ip route 0.0.0.0", target: "hq-edge-01", owner: ENGINEER, expectedResult: "Default route learned from the new neighbor", duration: "3" },
      { phase: "Validation", task: "Test public services from outside", owner: NOC, expectedResult: "Web and VPN answer", duration: "10" },
      { phase: "Validation", task: "Run a speed test", owner: ENGINEER, expectedResult: "Meets the ordered bandwidth", duration: "5" },
      { phase: "Rollback", task: "Bring the old neighbor back and shut the new one", details: "no neighbor 198.51.100.1 shutdown\nneighbor 203.0.113.1 shutdown", target: "hq-edge-01", owner: ENGINEER, expectedResult: "Default route via the old circuit", duration: "5" },
      { phase: "Communication", task: "Tell the service desk the outcome", owner: NOC, expectedResult: "Service desk told", duration: "2" },
      { phase: "Post-implementation", task: "Schedule the old circuit disconnect after the change closes", owner: "Change owner", expectedResult: "Disconnect order raised", duration: "10" },
    ],
  );
}

/** A like-for-like access switch replacement in a closet, with the old switch kept until validation passes. */
export function templateSwitchReplacement(): RunbookDocument {
  return runbook(
    "Access switch replacement",
    {
      category: "Network",
      priority: "3 - Moderate",
      risk: "Moderate",
      impact: "Medium",
      expectedOutage: "Wired users on floor 2 lose access for about 30 minutes while cables move.",
      riskAnalysis: "Ports are mapped one to one. The old switch stays racked until validation passes, so it can be cabled back.",
      assignmentGroup: "Network operations",
      maintenanceWindow: "Friday 19:00 to 21:00 local",
      shortDescription: "Replace the floor 2 access switch",
      affectedServices: "Floor 2 wired users, phones, and access points",
      configurationItems: "f2-acc-01 (old), f2-acc-02 (new)",
      locations: "HQ floor 2 IDF",
      description: "Replace f2-acc-01, which is end of support, with f2-acc-02, prestaged with the same configuration.",
      justification: "The old switch is past end of support and has failed power supply alarms.",
      inScope: "The floor 2 access switch, its uplinks, and user patch cables.",
      outOfScope: "Distribution switches and wireless controller settings.",
      prerequisites: "New switch prestaged and tested on the bench. Port map printed. Patch cables labeled.",
      implementationPlan: "Record port states, rack and power the new switch, move uplinks, move user cables by the port map, then check every port.",
      testPlan: "Uplinks up, the same VLANs and port counts up, phones registered, access points joined.",
      backoutPlan: "Move the cables back to the old switch using the port map and shut the new switch uplinks.",
      rollbackTrigger: "Uplinks or more than five user ports do not come up and cannot be fixed by 20:30.",
      communicationPlan: "Tell floor 2 users and the service desk the day before and at the end.",
    },
    [
      { phase: "Pre-check", task: "Save the old switch configuration and port status", details: "show running-config\nshow interfaces status\nshow cdp neighbors", target: "f2-acc-01", owner: ENGINEER, expectedResult: "Output saved to the change record", duration: "10" },
      { phase: "Pre-check", task: "Rack and power the new switch", target: "f2-acc-02", owner: "Field technician", expectedResult: "Switch boots with the prestaged configuration", duration: "15" },
      { phase: "Implementation", task: "Move the uplinks to the new switch", target: "f2-acc-02", owner: "Field technician", expectedResult: "Uplinks up and trunking", duration: "10" },
      { phase: "Implementation", task: "Move the user cables port for port", details: "Follow the printed port map", target: "f2-acc-02", owner: "Field technician", expectedResult: "All patched ports moved", duration: "30" },
      { phase: "Validation", task: "Compare port status with the pre-check", details: "show interfaces status\nshow cdp neighbors", target: "f2-acc-02", owner: ENGINEER, expectedResult: "Same ports up as before", duration: "10" },
      { phase: "Validation", task: "Check phones and access points", owner: ENGINEER, expectedResult: "Phones registered and access points joined", duration: "10" },
      { phase: "Rollback", task: "Move the cables back to the old switch", details: "Follow the printed port map in reverse", target: "f2-acc-01", owner: "Field technician", expectedResult: "Users back on the old switch", duration: "40" },
      { phase: "Communication", task: "Tell floor 2 users and the service desk the outcome", owner: NOC, expectedResult: "Users told", duration: "2" },
      { phase: "Post-implementation", task: "Remove the old switch and update the CMDB", owner: "Field technician", expectedResult: "Old switch removed, CI retired", duration: "20" },
    ],
  );
}

/** A new eBGP peer with a partner, with prefix filters in place before the session comes up. */
export function templateBgpPeer(): RunbookDocument {
  return runbook(
    "BGP peer turn-up",
    {
      category: "Network",
      priority: "3 - Moderate",
      risk: "High",
      impact: "Medium",
      expectedOutage: "None expected. A wrong filter could leak or accept routes.",
      riskAnalysis: "Prefix lists and a maximum prefix limit are applied before the session is enabled, so a mistake is contained to the new peer.",
      assignmentGroup: "Network engineering",
      maintenanceWindow: "Tuesday 21:00 to 22:00 local",
      shortDescription: "Turn up an eBGP session with a partner",
      affectedServices: "Partner connectivity",
      configurationItems: "dc1-border-01",
      locations: "Data center 1",
      description: "Bring up an eBGP session with the partner on the cross-connect, sending one prefix and accepting the partner's two prefixes.",
      justification: "Needed for the partner integration project.",
      inScope: "dc1-border-01 BGP configuration and prefix lists for the partner.",
      outOfScope: "Other BGP neighbors and internal route policy.",
      prerequisites: "Cross-connect delivered and light levels checked. Partner AS number, addresses, and prefixes confirmed in writing.",
      implementationPlan: "Add prefix lists, add the neighbor shut with filters and a maximum prefix, have a peer review it, then enable the neighbor.",
      testPlan: "Session established, the expected prefixes received and sent, and a test from the partner succeeds.",
      backoutPlan: "Shut the neighbor and remove the partner configuration.",
      rollbackTrigger: "Unexpected prefixes are sent or received, or the maximum prefix limit trips.",
      communicationPlan: "Partner engineer on the bridge for the window.",
    },
    [
      { phase: "Pre-check", task: "Check the cross-connect light levels", details: "show interfaces transceiver", target: "dc1-border-01", owner: ENGINEER, expectedResult: "Receive and transmit within range", duration: "5" },
      { phase: "Implementation", task: "Add the prefix lists", details: "ip prefix-list PARTNER-IN permit 192.0.2.0/25\nip prefix-list PARTNER-IN permit 192.0.2.128/25\nip prefix-list TO-PARTNER permit 198.51.100.0/24", target: "dc1-border-01", owner: ENGINEER, expectedResult: "Prefix lists present", duration: "5" },
      { phase: "Implementation", task: "Add the neighbor shut, with filters and a maximum prefix", details: "router bgp 64512\n neighbor 203.0.113.9 remote-as 64514\n neighbor 203.0.113.9 shutdown\n neighbor 203.0.113.9 prefix-list PARTNER-IN in\n neighbor 203.0.113.9 prefix-list TO-PARTNER out\n neighbor 203.0.113.9 maximum-prefix 10", target: "dc1-border-01", owner: ENGINEER, expectedResult: "Neighbor configured and shut", duration: "10" },
      { phase: "Implementation", task: "Peer review, then enable the neighbor", details: "no neighbor 203.0.113.9 shutdown", target: "dc1-border-01", owner: "Peer reviewer", expectedResult: "Session established", duration: "5" },
      { phase: "Validation", task: "Check received and advertised routes", details: "show bgp neighbors 203.0.113.9 received-routes\nshow bgp neighbors 203.0.113.9 advertised-routes", target: "dc1-border-01", owner: ENGINEER, expectedResult: "Two prefixes in, one prefix out", duration: "5" },
      { phase: "Validation", task: "Partner tests reachability", owner: "Partner engineer", expectedResult: "Test succeeds", duration: "10" },
      { phase: "Rollback", task: "Shut the neighbor and remove the configuration", details: "neighbor 203.0.113.9 shutdown", target: "dc1-border-01", owner: ENGINEER, expectedResult: "Session down, no partner routes", duration: "5" },
      { phase: "Post-implementation", task: "Add the peer to monitoring", owner: NOC, expectedResult: "Session alarms in place", duration: "10" },
    ],
  );
}

const RUNBOOK_TEMPLATE_DEFS: Omit<RunbookTemplate, "summary">[] = [
  {
    id: "runbook-router-upgrade",
    title: "Router OS upgrade",
    description: "Upgrade a branch router in a window, with pre-checks, validation, and a boot variable rollback.",
    tags: ["upgrade", "router", "maintenance"],
    build: templateRouterUpgrade,
  },
  {
    id: "runbook-firewall-rule",
    title: "Firewall rule change",
    description: "Add an allow rule with peer review, a hit count check, and a rule disable rollback.",
    tags: ["firewall", "security", "standard change"],
    build: templateFirewallRule,
  },
  {
    id: "runbook-circuit-cutover",
    title: "Carrier circuit cutover",
    description: "Move internet to a new carrier circuit and BGP session, keeping the old one as a fallback.",
    tags: ["wan", "bgp", "cutover"],
    build: templateCircuitCutover,
  },
  {
    id: "runbook-switch-replacement",
    title: "Access switch replacement",
    description: "Replace an access switch port for port, with the old switch kept until validation passes.",
    tags: ["switch", "hardware", "lifecycle"],
    build: templateSwitchReplacement,
  },
  {
    id: "runbook-bgp-peer",
    title: "BGP peer turn-up",
    description: "Bring up an eBGP peer with prefix filters and a maximum prefix limit before the session starts.",
    tags: ["bgp", "partner", "peering"],
    build: templateBgpPeer,
  },
];

/**
 * Card lines taken from the runbook so the preview cannot drift from the steps:
 * the step count, the phases, and the change type with its risk.
 */
export function runbookTemplateSummary(doc: RunbookDocument): readonly string[] {
  const count = doc.steps.length;
  const phases = [...new Set(doc.steps.map((step) => step.phase.trim()).filter(Boolean))];
  const type = doc.fields.changeType.trim();
  const risk = doc.fields.risk.trim();
  const kind = [type ? `${type} change` : "Change", risk ? `${risk.toLowerCase()} risk` : ""].filter(Boolean).join(", ");
  return [`${count} ${count === 1 ? "step" : "steps"}`, phases.length > 0 ? `${phases.length} ${phases.length === 1 ? "phase" : "phases"}` : "No phases", kind];
}

export const RUNBOOK_TEMPLATES: readonly RunbookTemplate[] = RUNBOOK_TEMPLATE_DEFS.map((item) => ({
  ...item,
  summary: runbookTemplateSummary(item.build()),
}));

export function isRunbookTemplateId(id: string): boolean {
  return RUNBOOK_TEMPLATES.some((item) => item.id === id);
}

export function runbookTemplateById(id: string): RunbookDocument | null {
  const found = RUNBOOK_TEMPLATES.find((item) => item.id === id);
  return found ? found.build() : null;
}
