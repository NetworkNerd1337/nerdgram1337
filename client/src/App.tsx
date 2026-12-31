import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { CommandPaletteRoot } from "./components/CommandPalette";
import { CertificateNotice } from "./components/CertificateNotice";
import { DataHealthNotice } from "./components/DataHealthNotice";
import { LibraryActionsHost } from "./components/LibraryActionsHost";
import { ShortcutHost } from "./components/ShortcutHost";
import { UpdateHost } from "./components/UpdateHost";
import { WorkspaceReplaceHost } from "./components/WorkspaceReplaceDialog";
import { DashboardPage } from "./pages/DashboardPage";
import { EditorPage } from "./pages/EditorPage";
import { GeneratePage } from "./pages/GeneratePage";
import { NewDiagramPage } from "./pages/NewDiagramPage";
import { PresentPage } from "./pages/PresentPage";
import { ReferencePage } from "./pages/ReferencePage";
import { SettingsPage } from "./pages/SettingsPage";
import { DocsGuidePage } from "./pages/DocsGuidePage";
import { ImpactPage } from "./pages/ImpactPage";
import { HealthPage } from "./pages/HealthPage";
import { EditorsPage } from "./pages/EditorsPage";
import { StoragePage } from "./pages/StoragePage";
import { TemplatePresentPage } from "./pages/TemplatePresentPage";
import { TemplatesPage } from "./pages/TemplatesPage";
import { CableNewPage } from "./pages/CableNewPage";
import { CircuitNewPage } from "./pages/CircuitNewPage";
import { RunbookNewPage } from "./pages/RunbookNewPage";
import { RackNewPage } from "./pages/RackNewPage";
import { IpPlanNewPage } from "./pages/IpPlanNewPage";
import { SiteNewPage } from "./pages/SiteNewPage";

const TopologyPage = lazy(() => import("./pages/TopologyPage").then((mod) => ({ default: mod.TopologyPage })));
const ConfigExplorerPage = lazy(() => import("./pages/ConfigExplorerPage").then((mod) => ({ default: mod.ConfigExplorerPage })));
const CableMapPage = lazy(() => import("./pages/CableMapPage").then((mod) => ({ default: mod.CableMapPage })));
const RunbookPage = lazy(() => import("./pages/RunbookPage").then((mod) => ({ default: mod.RunbookPage })));
const RackElevationPage = lazy(() =>
  import("./pages/RackElevationPage").then((mod) => ({ default: mod.RackElevationPage })),
);
const SitePackagePage = lazy(() => import("./pages/SitePackagePage").then((mod) => ({ default: mod.SitePackagePage })));
const IpPlanPage = lazy(() => import("./pages/IpPlanPage").then((mod) => ({ default: mod.IpPlanPage })));
const CircuitInventoryPage = lazy(() =>
  import("./pages/CircuitInventoryPage").then((mod) => ({ default: mod.CircuitInventoryPage })),
);

export default function App() {
  return (
    <BrowserRouter>
      <CommandPaletteRoot>
        <WorkspaceReplaceHost />
        <UpdateHost>
        <DataHealthNotice />
        <CertificateNotice />
        <ShortcutHost />
        <LibraryActionsHost>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/new" element={<NewDiagramPage />} />
          <Route path="/generate" element={<GeneratePage />} />
          <Route path="/templates" element={<TemplatesPage />} />
          <Route path="/templates/edit/:id" element={<EditorPage />} />
          <Route path="/templates/present/:id" element={<TemplatePresentPage />} />
        <Route path="/edit/*" element={<EditorPage />} />
        <Route path="/present/*" element={<PresentPage />} />
        <Route path="/reference" element={<ReferencePage />} />
        <Route path="/docs/*" element={<DocsGuidePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/storage" element={<StoragePage />} />
          <Route path="/impact" element={<ImpactPage />} />
          <Route path="/health" element={<HealthPage />} />
          <Route path="/editing" element={<EditorsPage />} />
          <Route
            path="/tools/cables/new"
            element={
              <Suspense fallback={<p className="reference-hint">Loading Cable map…</p>}>
                <CableNewPage />
              </Suspense>
            }
          />
          <Route
            path="/tools/cables"
            element={
              <Suspense fallback={<p className="reference-hint">Loading Cable map…</p>}>
                <CableMapPage />
              </Suspense>
            }
          />
          <Route
            path="/tools/cables/*"
            element={
              <Suspense fallback={<p className="reference-hint">Loading Cable map…</p>}>
                <CableMapPage />
              </Suspense>
            }
          />
          <Route path="/tools/circuits/new" element={<CircuitNewPage />} />
          <Route
            path="/tools/circuits"
            element={
              <Suspense fallback={<p className="reference-hint">Loading Circuit inventory…</p>}>
                <CircuitInventoryPage />
              </Suspense>
            }
          />
          <Route
            path="/tools/circuits/*"
            element={
              <Suspense fallback={<p className="reference-hint">Loading Circuit inventory…</p>}>
                <CircuitInventoryPage />
              </Suspense>
            }
          />
          <Route path="/tools/runbooks/new" element={<RunbookNewPage />} />
          <Route
            path="/tools/runbooks"
            element={
              <Suspense fallback={<p className="reference-hint">Loading Change runbook…</p>}>
                <RunbookPage />
              </Suspense>
            }
          />
          <Route
            path="/tools/runbooks/*"
            element={
              <Suspense fallback={<p className="reference-hint">Loading Change runbook…</p>}>
                <RunbookPage />
              </Suspense>
            }
          />
          <Route path="/tools/racks/new" element={<RackNewPage />} />
          <Route
            path="/tools/racks"
            element={
              <Suspense fallback={<p className="reference-hint">Loading Rack elevation…</p>}>
                <RackElevationPage />
              </Suspense>
            }
          />
          <Route
            path="/tools/racks/*"
            element={
              <Suspense fallback={<p className="reference-hint">Loading Rack elevation…</p>}>
                <RackElevationPage />
              </Suspense>
            }
          />
          <Route path="/tools/sites/new" element={<SiteNewPage />} />
          <Route
            path="/tools/sites"
            element={
              <Suspense fallback={<p className="reference-hint">Loading site packages…</p>}>
                <SitePackagePage />
              </Suspense>
            }
          />
          <Route
            path="/tools/sites/*"
            element={
              <Suspense fallback={<p className="reference-hint">Loading site packages…</p>}>
                <SitePackagePage />
              </Suspense>
            }
          />
          <Route path="/tools/ipplans/new" element={<IpPlanNewPage />} />
          <Route
            path="/tools/ipplans"
            element={
              <Suspense fallback={<p className="reference-hint">Loading IP and VLAN plan…</p>}>
                <IpPlanPage />
              </Suspense>
            }
          />
          <Route
            path="/tools/ipplans/*"
            element={
              <Suspense fallback={<p className="reference-hint">Loading IP and VLAN plan…</p>}>
                <IpPlanPage />
              </Suspense>
            }
          />
          <Route
            path="/tools/config"
            element={
              <Suspense fallback={<p className="reference-hint">Loading Config explorer…</p>}>
                <ConfigExplorerPage />
              </Suspense>
            }
          />
          <Route
            path="/topology/*"
            element={
              <Suspense fallback={<p className="reference-hint">Loading topology…</p>}>
                <TopologyPage />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </LibraryActionsHost>
        </UpdateHost>
      </CommandPaletteRoot>
    </BrowserRouter>
  );
}
