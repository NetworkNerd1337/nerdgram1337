export type TreeNode = {
  name: string;
  path: string;
  type: "file" | "folder";
  mtimeMs: number;
  size?: number;
  /** True when this diagram has layered views turned on. */
  layers?: boolean;
  children?: TreeNode[];
};

export type FilePayload = {
  path: string;
  name: string;
  content: string;
  mtimeMs: number;
  size: number;
  hash: string;
};

export type FileWriteResult = {
  path: string;
  mtimeMs: number;
  size: number;
  hash: string;
  content?: string;
  unchanged?: boolean;
  revisionId?: string;
};

export type TrashItem = {
  id: string;
  originalPath: string;
  name: string;
  type: "file" | "folder";
  deletedAt: string;
  favorites: string[];
  kind?: "cablemap" | "circuits" | "runbook" | "racks" | "ipplan" | "site";
  /** Diagrams, cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans inside a deleted folder. Omitted for files. */
  itemCount?: number;
};

export type RevisionSummary = {
  id: string;
  createdAt: string;
  mtimeMs: number;
  size: number;
  hash: string;
  name?: string | null;
  note?: string | null;
  namedAt?: string | null;
  /** Instance that saved this revision. Null or absent means unknown. */
  instanceName?: string | null;
};

export type HistoryList = {
  path: string;
  retention: number;
  baselineCap: number;
  baselineCount: number;
  revisions: RevisionSummary[];
};

export type HistoryDiff = {
  path: string;
  semantic: boolean;
  diagramType: string;
  note: string | null;
  from: { ref: string; id: string | null; name: string | null; label: string; createdAt?: string | null };
  to: { ref: string; id: string | null; name: string | null; label: string; createdAt?: string | null };
  nodes?: {
    added: { id: string; label?: string }[];
    removed: { id: string; label?: string }[];
    changed: { id: string; changes?: { field: string; from: string; to: string }[] }[];
  };
  edges?: {
    added: { from: string; to: string; index: number; label?: string }[];
    removed: { from: string; to: string; index: number; label?: string }[];
    changed: { from: string; to: string; index: number }[];
  };
  clicks?: {
    added: { nodeId: string }[];
    removed: { nodeId: string }[];
    changed: { nodeId: string }[];
  };
  subgraphs?: {
    added: { id: string; title: string }[];
    removed: { id: string; title: string }[];
    changed: { id: string; from: string; to: string }[];
  };
  frontMatter?: { field: string; from: string; to: string }[];
  text: {
    unified: string;
    rows: {
      kind: "same" | "add" | "remove" | "change";
      left: string | null;
      right: string | null;
      leftLine: number | null;
      rightLine: number | null;
    }[];
  };
  summary: string[];
  markdown: string;
  visualSource: string | null;
  fromSource: string;
  toSource: string;
};

export type DiagramMeta = {
  path: string;
  title: string | null;
  description: string;
  notes: string;
  tags: string[];
  theme: string | null;
  look: string | null;
  layout: string | null;
  /** True when this flowchart has layered views turned on. */
  layers?: boolean;
  malformed: boolean;
  error: string | null;
  /** 1-based file line when the settings block failed. Null when it is readable. */
  errorLine: number | null;
  cacheKey: string;
};

export type DiagramSearchHit = {
  path: string;
  name: string;
  title: string | null;
  rank: number;
  field: string;
  element: string | null;
  label: string;
  line: number | null;
  snippet: string;
  matchStart: number;
  matchLength: number;
};

export type DiagramSearchResponse = {
  query: string;
  truncated: boolean;
  hits: DiagramSearchHit[];
  /** Present when the browser search route is asked for a page. */
  nextCursor?: string | null;
  /** Every match, including those on other pages. */
  total?: number;
};

export type TemplateSummary = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  category: string;
  /** Optional subgroup inside the category, from `nerdgram.group`. */
  group?: string;
  theme: string | null;
  diagramType: string;
  cacheKey: string;
  malformed: boolean;
  error: string | null;
  source: string;
  /** Shipped templates are builtin. Create as template writes user. */
  origin?: "builtin" | "user";
};

export type ThumbnailPayload = {
  hit: boolean;
  path: string;
  cacheKey: string;
  mtimeMs: number;
  svg?: string;
};

export type FolderListing = {
  path: string;
  folders: TreeNode[];
  files: TreeNode[];
};

export type ImportFileResult = {
  name: string;
  status: "created" | "renamed" | "replaced" | "skipped" | "collision" | "error";
  path?: string;
  suggestedPath?: string;
  code?: string;
  error?: string;
};

export type SyncConflict = {
  path: string;
  reason: "both_changed" | "locked" | "remote_deleted" | "local_deleted" | "documents_missing" | "damaged";
  locked: boolean;
  localPreview: string | null;
  remotePreview: string | null;
};

export type BackupEvery = "off" | "daily" | "weekly";
export type BackupRestoreMode = "copy" | "replace";

export type BackupEntry = {
  name: string;
  createdAt: string;
  sizeBytes: number;
  own: boolean;
  beforeRestore: boolean;
  /** Null when the archive cannot be read. */
  manifest: { createdAt: string; version: string; instanceName: string; documents: number; files: number } | null;
};

export type HttpsCertificate = {
  subject: string;
  issuer: string;
  names: string[];
  validFrom: string;
  validTo: string;
  selfSigned: boolean;
  fingerprint: string;
  caution: string | null;
};

export type HttpsStatus = {
  /** True when the server refuses clear text. */
  active: boolean;
  source: "environment" | "settings" | null;
  certificate: (HttpsCertificate & { expired: boolean; expiresSoon: boolean; daysLeft: number }) | null;
  /** Set when NerdGram made the certificate. */
  generated: { keySize: number; autoRenew: boolean; /** When automatic renewal is due. */ renewsAt: string } | null;
  renewalProblem: string | null;
  /** Why the last automatic renewal failed. */
  autoRenewProblem: string | null;
  disabled: "environment" | "development" | null;
  local: boolean;
  docker: boolean;
  /** Certificate names that the Host or origin check still refuses. */
  needsAllowing: string[];
  /** The same, for addresses that Address and port takes care of. */
  needsAddress: string[];
  /** How the container was started. Null outside a container. */
  dockerStart: "compose" | "run" | "podman" | "unknown" | null;
  /** A signing request that waits for its certificate. */
  request: HttpsSigningRequest | null;
  /** False when this install keeps its settings in the diagram folder, where a key cannot be saved. */
  canRequest: boolean;
  /** Addresses other than this machine's own that NerdGram already answers to. */
  suggestedNames: string[];
};

/** `csr` is null on another computer. */
export type HttpsSigningRequest =
  | {
      id: string;
      createdAt: string;
      names: string[];
      keySize: number;
      subject: { organization?: string; city?: string; state?: string; country?: string };
      csr: string | null;
      damaged: false;
    }
  | { id: string; damaged: true };

export type HttpsRequestDetails = { names: string[]; keySize: number; organization: string; city: string; state: string; country: string };

/** The last two are only for a certificate made from a signing request. */
export type CheckedCertificate = { certificate: HttpsCertificate; needsAllowing: string[]; needsAddress: string[]; missingNames?: string[]; chainMissing?: boolean };

export type HttpsExpiry = {
  /** When the server last checked. Its answer is kept for 12 hours. */
  checkedAt: string;
  warning: { fingerprint: string; validTo: string; daysLeft: number; expired: boolean; source: "environment" | "settings"; /** Automatic renewal is on and did not work. */ autoRenewFailed: boolean } | null;
  local: boolean;
};

/** A certificate of another server, or of the authority that signed it. */
export type TrustedCertificate = {
  id: string;
  subject: string;
  issuer: string;
  fingerprint: string;
  validTo: string;
  expired: boolean;
  /** It can vouch for any server, not only one. */
  authority: boolean;
};

export type TrustedStatus = {
  supported: boolean;
  certificates: TrustedCertificate[];
  problem: string | null;
  restartNeeded: boolean;
  local: boolean;
  docker: boolean;
};

/** Files as base64. */
export type CertificateUpload = { certificate?: string; key?: string; ca?: string; pfx?: string; passphrase?: string; /** The key is the one from the signing request. */ request?: true };

export type BackupStatus = {
  folder: string | null;
  folderSource: "env" | "saved" | null;
  every: BackupEvery;
  keep: number;
  running: boolean;
  last: { at: string; ok: boolean; message: string } | null;
  nextAt: string | null;
  folderError: string | null;
  backups: BackupEntry[];
};

export type BackupRestorePreview = {
  name: string;
  createdAt: string;
  added: number;
  changed: number;
  same: number;
  onlyHere: number;
  settings: number;
  paths: { path: string; change: "added" | "changed" }[];
  open: string[];
};

export type BackupRestoreResult = {
  mode: BackupRestoreMode;
  written: number;
  folder: string | null;
  safetyBackup: string | null;
};

/** Files that are open in another NerdGram on the same repository. */
export type SyncOpenElsewhere = {
  /** `unknown`: the server cannot be reached, so nobody can say who has a file open. */
  state: "off" | "ok" | "unknown";
  /** The server did not accept this install's note, so the others are not warned. */
  refused: boolean;
  /** An empty name is a person who has not entered one. */
  files: { path: string; people: string[]; you: boolean }[];
};

/** How other computers can open this NerdGram. */
export type NetworkAccess = {
  /** Empty when it listens everywhere and no address was found. */
  addresses: string[];
  source: "host-setting" | "host-env" | "allowed-hosts";
};

/** The small answer the sidebar, the dashboard, and the editors ask for. */
export type SyncSummary = {
  enabled: boolean;
  /** Signed in, with nothing copied yet: a repository is still to be chosen, or syncing started. */
  unfinished?: boolean;
  place: string;
  autoPull: boolean;
  syncing: boolean;
  behind: number;
  conflicts: number;
  waiting: string[];
  openElsewhere?: SyncOpenElsewhere;
  /** Set while other computers can open this NerdGram. */
  network?: NetworkAccess | null;
  error: { code: string; message: string } | null;
  lastSyncAt: string | null;
  lastPullAt: string | null;
};

export type SyncStatus = {
  enabled: boolean;
  /** Signed in, with nothing copied yet. */
  unfinished?: boolean;
  /** `git` is any server other than github.com. */
  provider: "github" | "git";
  /** What to call the other side: "GitHub", or the server's host. */
  place: string;
  server: {
    url: string;
    branch: string;
    signIn: "token" | "gitlab" | "github-enterprise";
    username: string | null;
    commitName?: string | null;
    commitEmail?: string | null;
  } | null;
  login: string | null;
  /** The name and email the next commit carries. */
  commitAuthor?: { name: string; email: string } | null;
  clientId: string | null;
  clientIdSource: "env" | "config" | null;
  tokenSource: "env" | "file" | null;
  repo: { owner: string; name: string; private: boolean; htmlUrl: string } | null;
  /** Whether cable maps and the other tool documents are synced. Null until someone chooses. */
  documents: boolean | null;
  /** Tool documents in the library that are not being synced. */
  documentsLeftOut: number;
  /** Whether changes from the server come in on their own. */
  autoPull?: boolean;
  /** Whether to warn when a teammate has a file open. It does nothing while `autoPull` is off. */
  openWarnings?: boolean;
  openElsewhere?: SyncOpenElsewhere;
  /** Set while other computers can open this NerdGram. */
  network?: NetworkAccess | null;
  /** Open files an automatic pull is waiting for. */
  waiting?: string[];
  /** When a pull last changed files here. */
  lastPullAt?: string | null;
  lastSyncAt: string | null;
  pending: boolean;
  ahead: number;
  behind: number;
  idleMs: number;
  syncing: boolean;
  error: { code: string; message: string; docsUrl?: string } | null;
  conflicts: SyncConflict[];
  device: { userCode: string; verificationUri: string; expiresAt: string } | null;
  docsUrl: string;
  /** Repo path, such as docs/github-sync.md. docsUrl is the in-app route. */
  docsGuide?: string;
  mirror: string;
  disconnected?: boolean;
  repoRemains?: boolean;
  grantRevoked?: boolean;
  revokeUrl?: string;
};

export type InstallKind = "git" | "docker" | "zip" | "unknown";

export type DataHealthIssue = {
  code: string;
  severity: "info" | "warn" | "degraded";
  message: string;
  file?: string;
};

export type InstanceConflict = {
  instanceId: string;
  hostname: string;
  pid: number;
  startedAt: string;
  heartbeatAt: string;
};

export type QuarantineSet = {
  id: string;
  path: string;
  file: string;
  reason: string;
};

export type NameClash = {
  kind: "case" | "conflict-copy";
  paths: string[];
};

export type UpgradeBlocker = {
  code: "not-writable" | "low-space" | "instance-conflict" | "newer-schema";
  message: string;
};

export type DataDoctorReport = {
  ok: boolean;
  dataDir: string;
  status: "ok" | "warn" | "degraded";
  issues: DataHealthIssue[];
  syncFolder: boolean;
  instanceConflict: InstanceConflict | null;
  freeBytes: number | null;
  quarantined: number;
  writable: boolean;
  tempsRemoved: number;
  quarantineSets: QuarantineSet[];
  clashes: NameClash[];
  caseInsensitive: boolean;
  blockers: UpgradeBlocker[];
};

export type DiskUse = {
  fileSystem: {
    type: string | null;
    name: string;
    place: "local" | "network" | "host" | "container" | "memory" | "unknown";
    source: string | null;
    mountPoint: string | null;
  };
  space: {
    totalBytes: number;
    usedBytes: number;
    freeBytes: number;
    reservedBytes: number;
    level: "ok" | "low" | "full";
  } | null;
};

export type DocumentGroup = "diagrams" | "cablemaps" | "circuits" | "runbooks" | "racks" | "ipplans" | "sites" | "data" | "other";
export type KeptGroup = "history" | "trash" | "previews" | "sync" | "settings";
export type StorageAmount = { bytes: number; files: number };

/** `GET /api/storage`. The same shape as `server/src/disk/measure.ts`. */
export type StorageReport = {
  measuredAt: string;
  canCleanUp: boolean;
  docker: boolean;
  disk: DiskUse;
  library: {
    folder: string;
    total: StorageAmount;
    onDiskBytes: number | null;
    documents: Record<DocumentGroup, StorageAmount>;
    kept: Record<KeptGroup, StorageAmount>;
    largest: { path: string; bytes: number }[];
    unreadable: number;
  };
  sync: {
    place: string;
    repository: string | null;
    htmlUrl: string | null;
    files: StorageAmount;
    history: StorageAmount;
    disk: DiskUse | null;
  } | null;
  backups: {
    folder: string;
    total: StorageAmount;
    error: string | null;
    disk: DiskUse | null;
    sameDisk: boolean;
  } | null;
};

export type ThinHistoryResult = { revisions: number; bytes: number; documents: number; skipped: number };

export type VersionInfo = {
  name: string;
  version: string;
  codename: string | null;
  commit: string | null;
  installKind: InstallKind;
  /** True when this TCP connection is loopback. Host and forwarding headers do not change it. */
  isLocalPeer?: boolean;
  /** True when this browser can use the Git sync sign-in steps. Docker published on 127.0.0.1 can allow them. */
  isSyncLocal?: boolean;
};

export type UpdateRelease = {
  tag: string;
  version: string;
  codename: string | null;
  name: string;
  body: string;
  htmlUrl: string;
  publishedAt: string | null;
  prerelease: boolean;
};

export type UpdateStatus = {
  enabled: boolean;
  automatic: boolean;
  includePrerelease: boolean;
  installKind: InstallKind;
  currentVersion: string;
  codename: string | null;
  commit: string | null;
  phase: "disabled" | "current" | "available" | "ahead" | "unknown" | "no_release";
  updateAvailable: boolean;
  skipped: boolean;
  dismissed: boolean;
  skippedVersions: string[];
  latest: UpdateRelease | null;
  checkedAt: string | null;
  error: { code: string; message: string } | null;
  canApply: boolean;
  matchesLatest: boolean;
  docker: {
    image: string;
    tag: string;
    steps: { title: string; command: string }[];
    compose: { title: string; command: string }[];
    composeNote: string;
    persistNote: string;
    detected?: "compose" | "run" | "podman" | "unknown";
    unsureLabel?: string | null;
    watchtowerNote?: string;
    variants?: {
      id: "compose" | "run" | "pin";
      title: string;
      highlighted: boolean;
      note: string;
      steps: { title: string; command: string }[];
    }[];
  } | null;
};

export type UpdateJob = {
  running: boolean;
  phase: string;
  lines: string[];
  error: { code: string; message: string } | null;
  result: {
    ok: true;
    previousCommit: string;
    commit: string;
    version: string;
    tag: string;
    restart: { required: true; mode: string; instructions: string };
  } | null;
};
