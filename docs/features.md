# Features

The dashboard lists folders and diagrams in a tree, with search and grid or list view.

[Back to the documentation index](README.md)

## Contents

- [Dashboard](#dashboard)
- [Placeholders](#placeholders)
- [Editor at a glance](#editor-at-a-glance)
- [Preview](#preview)
  - [Pan, zoom, and Fit](#pan-zoom-and-fit)
  - [Code and preview split](#code-and-preview-split)
  - [Preview toolbar](#preview-toolbar)
  - [Long node labels](#long-node-labels)
- [Editing](#editing)
  - [Header and rename](#header-and-rename)
  - [Editor lock](#editor-lock)
  - [Save conflict](#save-conflict)
- [Who's editing](#whos-editing)
- [Config explorer](#config-explorer)
  - [Check against an IP plan](#check-against-an-ip-plan)
  - [Masking rules](#masking-rules)
- [Site packages](#site-packages)
  - [Site package screen](#site-package-screen)
  - [Build a site package](#build-a-site-package)
  - [Whole documents and one site's rows](#whole-documents-and-one-sites-rows)
  - [Site page](#site-page)
  - [Rename or delete a linked document](#rename-or-delete-a-linked-document)
  - [Export a site package](#export-a-site-package)
- [Topology view](#topology-view)
  - [When it opens](#when-it-opens)
  - [How it looks](#how-it-looks)
  - [Controls](#controls)
  - [Lenses in the topology view](#lenses-in-the-topology-view)
  - [Routing and MAC views](#routing-and-mac-views)
  - [Limits](#limits)
- [Layered views](#layered-views)
  - [How linked data fits together](#how-linked-data-fits-together)
  - [Turning layers on](#turning-layers-on)
  - [Lenses and the layer picker](#lenses-and-the-layer-picker)
  - [Inspector](#inspector)
  - [Tag lines](#tag-lines)
  - [Tag syntax](#tag-syntax)
  - [Which elements a view shows](#which-elements-a-view-shows)
  - [Clear and the layers lock](#clear-and-the-layers-lock)
  - [Link a diagram to an IP plan](#link-a-diagram-to-an-ip-plan)
  - [Link a diagram to a rack elevation](#link-a-diagram-to-a-rack-elevation)
- [Dashboard refresh](#dashboard-refresh)
- [Files](#files)
  - [Sidebar navigation](#sidebar-navigation)
  - [Folders header and tree](#folders-header-and-tree)
  - [Folder tree](#folder-tree)
  - [Folder cards and counts](#folder-cards-and-counts)
  - [Sidebar width](#sidebar-width)
  - [Recent](#recent)
  - [Bookmarks](#bookmarks)
    - [Actions menu](#actions-menu)
    - [Reordering](#reordering)
  - [Diagram health count](#diagram-health-count)
  - [File and folder menu](#file-and-folder-menu)
  - [Table row menu](#table-row-menu)
  - [Drawing menu](#drawing-menu)
  - [Select](#select)
  - [Move to](#move-to)
  - [Folder chooser](#folder-chooser)
  - [Duplicate](#duplicate)
  - [Rename, move, and data files](#rename-move-and-data-files)
  - [Import](#import)
    - [Lucid and Visio](#lucid-and-visio)
    - [Name already taken](#name-already-taken)
- [Trash and history](#trash-and-history)
  - [Trash](#trash)
  - [Restore](#restore)
  - [Revisions](#revisions)
  - [Baselines](#baselines)
  - [Compare](#compare)
  - [Escalate to change runbook](#escalate-to-change-runbook)
  - [Confirmations](#confirmations)
  - [History API](#history-api)
  - [Where bookkeeping is stored](#where-bookkeeping-is-stored)
- [Titles, themes, and notes](#titles-themes-and-notes)
  - [Front matter](#front-matter)
  - [Diagram info](#diagram-info)
  - [Font family](#font-family)
  - [Built-in values](#built-in-values)
  - [Dashboard create row](#dashboard-create-row)
  - [Choosing a file name](#choosing-a-file-name)
  - [File name and title](#file-name-and-title)
  - [Notes and comments](#notes-and-comments)
- [Style presets](#style-presets)
  - [What a preset stores](#what-a-preset-stores)
  - [Apply and undo](#apply-and-undo)
  - [Names](#names)
  - [Preset file](#preset-file)
  - [New diagrams](#new-diagrams)
  - [Style preset API](#style-preset-api)
  - [Command palette](#command-palette)
  - [Custom font suggestions](#custom-font-suggestions)
  - [Color swatches](#color-swatches)
- [Appearance](#appearance)
  - [Settings page](#settings-page)
  - [What follows the choice](#what-follows-the-choice)
- [Add a shortcut](#add-a-shortcut)
  - [Shortcut address](#shortcut-address)
- [Date and time format](#date-and-time-format)
  - [Choices](#choices)
  - [Where the format is used](#where-the-format-is-used)
- [Cable maps](#cable-maps)
  - [Start screen](#start-screen)
  - [Views](#views)
  - [Fiber strands and splices](#fiber-strands-and-splices)
  - [Check a cable map against CDP or LLDP output](#check-a-cable-map-against-cdp-or-lldp-output)
  - [Where a cable map is used](#where-a-cable-map-is-used)
  - [Export](#export)
  - [Sharing and locks](#sharing-and-locks)
- [Circuit inventories](#circuit-inventories)
- [Change runbooks](#change-runbooks)
  - [Circuit inventory screen](#circuit-inventory-screen)
  - [Circuit columns](#circuit-columns)
  - [Circuit editor](#circuit-editor)
  - [Where a circuit inventory is used](#where-a-circuit-inventory-is-used)
  - [Import a circuit table](#import-a-circuit-table)
  - [Circuit export](#circuit-export)
  - [Circuit templates](#circuit-templates)
- [Rack elevations](#rack-elevations)
  - [Rack elevation screen](#rack-elevation-screen)
  - [Site](#site)
  - [Racks, devices, and power](#racks-devices-and-power)
  - [Device ports](#device-ports)
  - [Find a free port](#find-a-free-port)
  - [Find rack space](#find-rack-space)
  - [Elevation](#elevation)
  - [Rack elevation editor](#rack-elevation-editor)
  - [Import a rack table](#import-a-rack-table)
  - [Rack elevation export](#rack-elevation-export)
  - [Rack elevation templates](#rack-elevation-templates)
  - [Diagrams that link a rack elevation](#diagrams-that-link-a-rack-elevation)
- [IP and VLAN plans](#ip-and-vlan-plans)
  - [IP and VLAN plan screen](#ip-and-vlan-plan-screen)
  - [Plan, subnets, and VLANs](#plan-subnets-and-vlans)
  - [Overlapping subnets](#overlapping-subnets)
  - [Where is this used?](#where-is-this-used)
  - [IP and VLAN plan editor](#ip-and-vlan-plan-editor)
  - [Import a subnet table](#import-a-subnet-table)
  - [IP and VLAN plan export](#ip-and-vlan-plan-export)
  - [IP and VLAN plan templates](#ip-and-vlan-plan-templates)
- [Storage](#storage)
  - [What the numbers mean](#what-the-numbers-mean)
  - [Clean up](#clean-up)
- [Diagram checks](#diagram-checks)
  - [Diagram health page](#diagram-health-page)
  - [Document checks](#document-checks)
  - [Check cache](#check-cache)
  - [Problem-count badge](#problem-count-badge)
  - [The open diagram](#the-open-diagram)
  - [Mute warnings](#mute-warnings)
  - [Checks while you type](#checks-while-you-type)
  - [Quick fixes](#quick-fixes)
  - [Warning rules](#warning-rules)
  - [Linked-data checks](#linked-data-checks)
  - [Cards and badges](#cards-and-badges)
- [Linked diagrams](#linked-diagrams)
  - [Link to diagram](#link-to-diagram)
  - [The click line](#the-click-line)
  - [Paths](#paths)
  - [Opening a link](#opening-a-link)
  - [Links panel](#links-panel)
  - [Autocomplete and warnings](#autocomplete-and-warnings)
  - [What is not a diagram link](#what-is-not-a-diagram-link)
  - [Repair links](#repair-links)
  - [What can navigate](#what-can-navigate)
- [Thumbnails, find, and shortcuts](#thumbnails-find-and-shortcuts)
  - [Thumbnails](#thumbnails)
  - [Shortcuts](#shortcuts)
  - [Find in the preview](#find-in-the-preview)
  - [Large diagrams](#large-diagrams)
  - [Find and replace in the editor](#find-and-replace-in-the-editor)
  - [Palette actions](#palette-actions)
- [Search](#search)
  - [Sidebar search](#sidebar-search)
  - [Find a value](#find-a-value)
  - [Replace across diagrams](#replace-across-diagrams)
  - [Replace API](#replace-api)
- [Presentation](#presentation)
  - [Opening Present](#opening-present)
  - [Leaving and drill-down](#leaving-and-drill-down)
  - [Control bar](#control-bar)
  - [Fit modes](#fit-modes)
  - [Phone](#phone)
  - [Zoom limits](#zoom-limits)
- [Path tracing](#path-tracing)
  - [Trace path panel](#trace-path-panel)
  - [Routing tables](#routing-tables)
  - [Drawn links](#drawn-links)
  - [Not supported](#not-supported)
- [Share a diagram](#share-a-diagram)
  - [HTML file](#html-file)
  - [Other formats](#other-formats)
- [Suggest groups](#suggest-groups)
  - [In the editor](#in-the-editor)
  - [Nodes already grouped](#nodes-already-grouped)
  - [Command line](#command-line)
- [Template gallery](#template-gallery)
  - [Opening the gallery](#opening-the-gallery)
  - [Categories](#categories)
  - [Cards](#cards)
  - [Use template](#use-template)
  - [Create as template](#create-as-template)
  - [Shipped templates](#shipped-templates)
  - [User templates](#user-templates)
- [Syntax reference](#syntax-reference)
  - [Where the mirror lives](#where-the-mirror-lives)
  - [Sync](#sync)
- [Generate from data](#generate-from-data)
- [New release notice](#new-release-notice)
- [See also](#see-also)

## Dashboard

You can create, rename, and delete folders and diagrams. Delete moves them to trash. The paste flow is `/new`, and it uses the same folder picker as move and import.

**Folders**, **Diagrams**, and **Cable maps** fold with a chevron at every folder depth. The heading stays, with a count such as **Diagrams (3)**. That count is the full total, not the page size. One setting for each section is saved in this browser and is shared by every folder, so collapsing Diagrams at the root collapses it inside a folder too. **Expand all** and **Collapse all** use that same setting. A folder with nothing in it is left out, the same as at the root. Diagrams and Cable maps stay, with a count of 0, when that level has none. They start open. An empty Diagrams section says to create one, import a `.mmd` file, paste Mermaid markdown, or browse **templates**. That word opens the template gallery. A tag filter that matches nothing still says **No diagrams with the selected tags.** **Layered only** with no layered diagrams still says **No layered diagrams here.** A tag filter or **Layered only** updates that count. **Import** does not print that sentence on the page. The sentence is the button's description, and it is shown only while **Import** is hovered or focused. It goes away when the pointer leaves, focus moves, the page scrolls, or you click the button.

Each of those sections pages on its own, in **Grid** and in **List**. The size starts at 20 per page, with **20**, **50**, **100**, and **All**. This browser remembers the size for each section. **First**, **Previous**, **Next**, and **Last** appear when the list is longer than the page. The status line reads **Showing 1–20 of 48. Page 1 of 3**. Changing the page scrolls the window so the section heading stays below the sticky bar on a narrow window, with a little room above it on a wide window. At 20 per page, a section that fits on one page does not show the pager. **50**, **100**, and **All** hide the page buttons and keep the size control, so the size can be changed back. An empty section stays as it is, with no pager. Opening another folder, or changing the tag filter or **Layered only**, returns each section to the first page. A move, delete, or trash clamps the page when the current page is gone. Auto-refresh keeps the page and does not jump the scroll.

The tools use the same pager, with the same **Per page** choices, buttons, and status line:

- **Start screens.** Each tag section on the cable map, circuit inventory, change runbook, rack elevation, IP and VLAN plan, and site package start screens pages on its own. It starts at 20 per page, the same as the dashboard. One size is kept for all the sections of a tool. A new search, **Names only**, or tag filter returns each section to the first page.
- **Tables.** The cable schedule, the circuit grid, the runbook steps, the rack **Racks**, **Devices**, and **Power** tables, the IP plan **Subnets** and **VLANs** tables, **Fiber strands**, and **Splices** page their rows. A table starts at 50 rows per page, and a table that fits on one page shows no pager. This browser keeps the size for each kind of table. Group headings stay above their rows on every page. A new filter, grouping, table, fiber cable, or splice point returns to the first page.
- **Rows on another page.** **Add row**, **Duplicate**, **Move up**, **Move down**, and **Add splice** open the page that holds the row. Arrow keys move onto the next or previous page. A warning or prefix link in an IP plan opens the page with that row and focuses it.
- **What a page does not limit.** Paste, **Fill down**, **Copy**, bulk edit, select every strand or splice, exports, and the warnings below a table still cover every row the filter keeps, not only the page on screen. Splices are numbered across pages, so the first splice on page 2 at 50 per page is splice 51.
- **Present.** Present shows the same pager under the table. Choose **All** to show every row.

The tag chips next to **Filter by tag** are the tags on diagrams and cable maps in the folder you are viewing. A chip can show how many of those items use it. A tag that the next folder also uses stays selected. A tag it does not use is cleared, so the folder does not open already filtered to nothing. **All tags** clears the filter. A folder whose items have no tags says **No tags in this folder**.

A flowchart with layered views turned on shows a **Layered** tag in the tree and in the list, and that tag plus an accent border on its grid card.

- The tag's tooltip says layered views are on.
- A grid card that already has a warning or error border keeps that border. The Layered accent does not replace it, and the two are not mixed. The Layered tag still shows.
- An error border is a parse error, a broken settings block, or one or more diagram errors.
- A warning border is one or more warnings that are not muted. Muted warnings do not draw a border.
- **Grid** and **List**, next to **Layered only**, switch the cards. This browser remembers that choice. A missing or invalid saved choice starts on Grid. Opening another folder, leaving Trash, and reloading the page keep it. Hovering a folder, diagram, or cable map, in either view, draws an accent ring inside the edge. On a diagram or cable map card the ring is drawn above the thumbnail. Keyboard focus in that item does the same. A selected outline and a warning or error border stay visible with the ring. A drop target keeps its own outline.
- **Layered only**, next to Grid and List, hides every other diagram. Folders with no layered diagram drop out of the tree. Search still narrows that set.
- The choice lasts for this visit. A reload starts with it off.
- Turning layers on or off in the editor shows up the next time the dashboard loads or refreshes the list. **Auto-refresh** on the toolbar can re-read that list.

Bookmarks are stored in `<data>/.meta/favorites.json` and return when you restore a diagram from trash. An older favorites list in that same file is kept.

## Placeholders

Paths in this document use two placeholders, always in code formatting so GitHub does not treat the angle brackets as HTML tags.

| Placeholder | Meaning |
| --- | --- |
| `<data>` | The data directory: `NERDGRAM_DATA_DIR` when that variable is set, and `diagrams/` inside the project when it is not. |
| `<repo>` | The project folder, the git clone or the extracted ZIP. |

## Editor at a glance

The editor is split code and live preview, with autosave about **500 ms** after you stop typing and an **Auto-Update** preview.

The code pane has Mermaid syntax highlighting, autocomplete (diagram types, keywords, arrows, snippets, and existing node IDs), bracket matching, and inline parse errors. A long file scrolls inside the code pane, and the view follows the caret. A parse error underlines the line and column Mermaid reported, and the last diagram that rendered stays on screen, marked out of date.

Export from the editor is SVG, PNG, JPG, PDF, or one HTML file, and a lab or inventory file under **Lab and automation**.

- That group is enabled when the diagram has network JSON beside it. When it does not, the entries stay visible and disabled, and the menu says to generate the diagram from data.
- If that export returns warnings, a dismissible note lists them after the download. No warnings means no note.
- Each picture uses the diagram's theme and background, the same colors you see in the editor. PNG can be saved transparent from the export menu.
- PNG, JPG, and a PDF that is drawn from the picture scale down from 2× when that canvas would pass the browser's size limit, and a note says the scale that was used.
- Mermaid 13 draws every label as SVG text, so the words are in the SVG, PDF, and HTML files. Those exports are drawn again with fixed colors in place of theme CSS variables, so the file looks the same in any viewer. If that PDF cannot be built, the PDF is the same picture as the PNG.
- The HTML file is one page you can send to someone who does not have NerdGram. **Share** on the dashboard writes the same kind of file. The API renders SVG or PNG. The CLI can also write the HTML file.

[Share a diagram](#share-a-diagram) and [Suggest groups](#suggest-groups) are the two 2.5.5 pieces. [Diagram checks](#diagram-checks) lists the warnings and the quick fixes.

## Preview

### Pan, zoom, and Fit

The preview canvas uses the diagram theme's page color, so a dark theme stays readable when the app is light, and a light theme stays readable when the app is dark. A `themeVariables.background` value, including one from a style preset, wins. Classic dark, Neo dark, and the Redux dark themes use Mermaid's `#333` page color. Mermaid 13's Dark theme uses its navy `#13141f`. A theme set in a `%%{init}%%` directive counts, because Mermaid applies it over the front matter. The Theme menu shows it, and the preview, Present, HTML share, and exports use its page color. Picking another theme moves the directive into the front matter first, so the new theme shows. The graph-paper grid is tinted for that surface. The preview toolbar and the code pane stay on the app theme. Theme, Look, and Layout are as wide as their longest choice, and the spare space stays between Preview and Theme. Exports are unchanged, and a transparent PNG stays transparent.

The preview pane shows the diagram from the file. Drag anywhere on the picture to pan. The mouse wheel zooms toward the pointer. A trackpad pinch zooms, and a two-finger scroll pans.

**Fit** clears the pan. Its tooltip and screen-reader name are **Fit diagram to view**.

- It shows the whole diagram when that zoom stays at least 25%, and it does not open past 200%.
- A diagram that would shrink below 25% fits the shorter side instead, and you pan along the long side.
- The percent next to **Fit** is the zoom.
- Typing in the code pane does not reset that view.

### Code and preview split

Drag the divider between the code pane and the preview to give either side more room. The preview fits again as the pane changes size, while you are still on the fitted view.

- Double-click the divider to put the split back.
- The choice is saved in this browser when you drag it or move it with the keyboard.
- Resizing the window only clamps what you see, and the saved split comes back when there is room.
- The divider is a separator: arrow keys move it when it is focused, and the value it reports is a whole number.
- A narrow window stacks the panes and hides the divider.

### Preview toolbar

The toolbar sets the diagram theme, look, and layout, and it has the zoom percent, **Fit**, **Present**, and **Diagram tools**.

- At a desktop width, 1280 pixels and wider, **Preview** and those controls stay on one row. **Present** is a play icon there, and its name is still Present. The **Theme**, **Look**, and **Layout** labels shrink before the row overflows, so **Theme** stays inside the preview pane. A narrower window can wrap that row.
- **Diagram tools** groups its items under small headings: **View** has **Layers**, and **3-D view** and **2-D view** on a CDP or LLDP diagram. **Linked data** has **Add from IP plan**, **Add from cable map**, and **Add from circuit inventory**, each with its lens color, and **Write labels into file** while labels are on. **Navigate** has **Link to diagram**, **Links**, and **Trace path**. **Assist** has **Suggest groups**. A group with nothing to show is left out. The headings are not menu items, so Up and Down skip them. On a read-only diagram, Up and Down also skip the items that are turned off, so **Links** and **Trace path** stay in reach. **Trace path** opens over the canvas instead of pushing the diagram down.
- **Diagram info**, **History**, **Create as template**, **Syntax reference**, and **Refresh from data** (when the diagram has a data file) are under **More** in the editor header. Editing a user-created template leaves out **History** and **Refresh from data**.
- Those controls are not part of the pan. Text outside the preview, including the code pane, still selects as usual.

### Long node labels

A flowchart node keeps the same inner padding when a line is a long address, such as `2001:db8::1/128`. The preview, presentation, and SVG and PNG exports all do this, in the light and dark themes. A label that already has a line break still shows every line. Edge labels are unchanged. A file that sets `flowchart.wrappingWidth` keeps that width.

## Editing

### Header and rename

The editor header is the folder path: **Local files**, then each folder, then the file name without `.mmd`, then the save state. That state reads **Saving…**, **Saved to disk**, **Save failed**, **Autosave paused**, or **Read-only**.

- Each folder is a link to that folder on the dashboard, and **Local files** returns to the dashboard root.
- Click the file name, or run **Rename file** from the command palette, to rename the file in place. That does not change the front matter title, and renaming the title does not rename the file. Unsaved edits are saved first.
- The editor that holds the lock can rename the open file. The address changes to the new path, the editor stays on that file, and edits that were not saved yet stay in the editor. A second window that has the same diagram open is still told it is open elsewhere.
- A long path collapses the middle folders to an ellipsis, and the tooltip is the full path.
- The logo leaves the editor for the folder that contains the diagram. A diagram at the root returns to the dashboard root. If that folder is gone, the link opens the nearest folder that is still there. Editing a template returns to the template gallery.
- The browser tab is the diagram name, for example **Campus · NerdGram1337**. Renaming the file updates it. Other pages name themselves the same way: **Dashboard · NerdGram1337**, **Diagram health · NerdGram1337**, **Settings · NerdGram1337**, and the page you are on. The browser Back button is unchanged.

The buttons on the right of that header are **About**, **Docs**, **Commands**, **Back to dashboard**, **More**, and **Export**.

| Control | What it does |
| --- | --- |
| **More** | Holds **Diagram info**, which toggles the info panel and stays marked while the panel is open. **History**, **Create as template**, and **Syntax reference** are in that menu too. **Refresh from data** is there when the diagram has a data file. Editing a user-created template leaves out History and Refresh from data. |
| **Export** | Opens image, document, and lab formats. |
| **Edit diagram info** | The command palette command still opens the panel. The other commands are still in the palette. |

### Editor lock

Opening a diagram takes a lock for that browser tab. Another tab, or a second NerdGram process pointed at the same data directory with a different `PORT`, can open it read-only and is told that it is already open.

- The editor sends a heartbeat every **15 seconds**. If the heartbeat is missing for **90 seconds**, or the server process that held the lock has exited, the lock is stale.
- The read-only banner then offers **Take over editing**. After you confirm, that window takes the lock. A window that is still sending heartbeats keeps the lock, so two editors do not write the same file.
- Closing the tab, or leaving the editor, releases the lock with a beacon the browser can deliver while the page is going away. If that release does not arrive, the lock still expires on the heartbeat timer.
- These locks are not accounts, and they do not stop you from editing the `.mmd` file in another program.

A lock from another instance names that instance and when the diagram was opened. The server sends `acquiredAt` as an ISO timestamp and does not put a clock time in the error. The banner formats that timestamp with [Date and time format](#date-and-time-format). A lock on this computer still says the diagram is open in another window, with no clock time.

From the dashboard, you cannot rename, move, or trash a diagram, or a folder that contains it, while an editor still holds its lock. Close that editor first. The editor that holds the lock can rename the open file from its header.

A lock blocks saving the `.mmd` file, and rename, move, trash, and restore, on `/api`, `/api/v1`, `nerdgram`, and MCP. It does not block baselines. Saving a baseline, naming a revision, renaming a baseline, and removing a baseline name still work while another client holds the lock. Those calls do not change the `.mmd` file.

### Save conflict

Each save sends the modification time and a content hash from the last time this editor loaded or saved the file. If the bytes on disk are different, autosave stops. You can reload the disk copy, overwrite the disk with your copy, or keep your copy without saving. Overwrite stores the disk copy as a revision first.

Creating a diagram does not need a baseline. Saving over a file that already exists does: a second write with no baseline is refused, so a new diagram will not silently replace one that is already there.

## Layered views

### How linked data fits together

A diagram can use four other documents in the library: an IP and VLAN plan, a cable map, a circuit inventory, and a rack elevation. You link each one once. The link is stored under `nerdgram:` in the diagram's front matter. Then tags on nodes and links pick the rows they mean, such as `vlan:10,30`, `cable:MDF-IDF1-01`, `circuit:EXT-DIA-10001`, or `device:core-sw-01`. Labels, checks, hover details, the inspector, and the lenses all read those tags. Nothing is copied into the diagram.

Tags you type yourself, such as `l1`, `l2`, `l3`, `site:HQ`, or a word like `guest`, sit on the same lines. Every tag is saved as a `%% nerdgram:tag` comment in the `.mmd` file. Mermaid skips those lines, so the file still opens in any Mermaid tool. **Write labels into file** turns the labels into plain text when you share the file outside the app.

![Four linked documents on the left, each with an example tag, feed a diagram in the middle. The tag comment lines are on the right, and the five lenses are along the bottom.](images/linked-data-explainer.png)

**How linked data works** at the foot of the [linked data panel](#linked-data-panel) opens this section.

### Turning layers on

**Layers** is in **Diagram tools** on the preview header of a flowchart, with **Add from IP plan**, **Add from cable map**, **Add from circuit inventory**, **Add from rack elevation**, **Link to diagram**, **Links**, **Suggest groups**, and **Trace path**. It is off until the diagram opts in. Turning it on writes `layers: true` under `nerdgram:` in the front matter and saves like any other diagram setting, so the editor needs the lock. Turning it off removes that key. With layers off, the file draws as it does today. Tag lines are ordinary Mermaid comments, and the picker is not shown.

### Lenses and the layer picker

With layers on, the picker starts with a **Lens** row. A lens picks the view and the labels together, so one click sets what the preview shows:

| Lens | View | Labels |
| --- | --- | --- |
| **Physical** | L1 | Cable labels |
| **Switching** | L2 | VLAN labels: the VLAN part of IP labels, without subnets |
| **Routing** | L3 | IP labels |
| **WAN** | Links with a `circuit:` tag, and their end nodes | Circuit labels |
| **Everything** | All | Every label kind the file turns on |

**Everything** is the default. A lens with no tagged element is disabled, and its tooltip says why, such as **Nothing is tagged l1.** or **No link has a circuit tag.** If the saved lens no longer has a matching tag, the picker returns to **Everything** and the dimming clears.

A lens only narrows the labels the file turns on. It never turns on a kind the file has off. The hint after the lens buttons names what the preview draws, such as **Cable labels**, or **Cable labels are off** when the file has them off. Choosing a lens dims the other nodes and links in place. The layout does not move, and nothing is hidden.

The lens changes the preview only. The file, the dashboard thumbnail, plain **Present**, and every export keep the full diagram and the labels the file turns on, whichever lens is showing, unless you ask for the lens as described in [Present and export a lens](#present-and-export-a-lens). The lens is stored in this browser, one per diagram path. It is not written to the file, to `<data>/.meta/`, or to the server. Another browser on the same library keeps its own lens. A save, an external edit, or **Refresh from data** re-renders and applies the saved lens again.

**View** on the lens row picks a finer view: one VLAN, subnet, VRF, or site found in the tags. It is shown when the tags have any of those, and it reads **View: Lens view** until you pick one, then names it, such as **View: VLAN 10 · Users**. It opens a list with a search box, **Find a VLAN, subnet, VRF, or site**. **Lens view** is first and goes back to the lens's own view. Then come **VLANs**, **Subnets**, **VRFs**, and **Sites**, each row with how many nodes and links carry that value. When the diagram links an [IP and VLAN plan](#link-a-diagram-to-an-ip-plan), VLANs and subnets show their names from the plan. A long subnet list shows the first six and a **+ N more** row. Typing filters every group by value, name, or group. Up and Down move, Enter picks, and Escape closes. A finer view dims everything outside it and keeps the labels of the current lens. It stays until you choose a lens again, and it is stored in this browser with the lens. In a narrow preview, the **Lens** title and the label hint are hidden so the row stays on one line. With no tag lines at all, the lens row shows a short hint that links to this section.

The **N linked** button at the end of the lens row opens the [linked data panel](#linked-data-panel). Turning layers off clears the dimming.

### Present and export a lens

When a lens other than **Everything**, or a finer **View**, is showing, two more controls take it out of the editor. Both use the same view the preview shows: its labels, with the nodes and links outside it dimmed in place. The layout is the same as the full diagram. Nothing is hidden, and the file is not changed.

- **Present this lens** sits next to **Present** on the preview toolbar. It opens Present on that view. A caption under the title names it, such as **WAN lens. Parts outside it are dimmed.** or **View: VLAN 10 · Users. Parts outside it are dimmed.** A diagram that Present opens through a link draws in full. Plain **Present**, **F5**, and the command palette still open the full diagram.
- **Use current lens**, at the top of the editor's **Export** menu, is a checkbox that names the lens. It is off each time the editor opens. Checking it keeps the menu open. While it is on, SVG, PNG, the transparent PNG, JPG, PDF, and HTML draw the lens view. The title adds the lens, such as **Campus (WAN lens)**, and so does the file name, written the way every export writes it: `Campus_WAN_lens_.svg`. An SVG keeps the caption as its description, and an HTML file shows it after the diagram's description. **Mermaid with labels** and the lab exports keep the full file.

With **Everything** showing and no finer view, neither control is shown. The dashboard thumbnail and **Share** on a card always draw the full diagram.

Scripts and agents draw the same views without the editor. `lens` and `view` on [`/api/v1/render`](api.md#render-a-lens-or-view), `--lens` and `--view` on [`nerdgram render`](cli.md), and the same arguments on the [`nerdgram_render`](mcp.md) MCP tool dim what the view leaves out, narrow the labels to the lens, and caption the SVG the same way. They name the lens or view in the request, so the lens stored in a browser does not matter. A finer view is named by its tag, such as `VLAN 10`, without the IP plan's VLAN name. The editor's Export menu has no Print. Use PDF, or print the HTML file, for a printed copy.

### Inspector

With layers on, clicking a node or a link in the preview opens the **inspector** at the right edge of the preview. It shows everything linked to that one element, so you do not have to read the labels, the hover text, and the tag lines separately. The preview keeps its zoom and pan, and the clicked element is outlined. Clicking the code still moves the cursor to the element, as before. Clicking the empty canvas, **Escape**, or the close button closes the inspector.

- The header names the element, such as **Core switch → IDF 1 switch** for a link, with its tag ref, such as `core>idf1#0`.
- **Physical**, **Switching**, **Routing**, and **WAN** sections, with the lens colors, show what the linked documents say about the element's own tags: the cable from the [cable map](#link-a-diagram-to-a-cable-map), the VLANs from the [IP plan](#link-a-diagram-to-an-ip-plan), the subnets and VRFs, and the circuit from the [circuit inventory](#link-a-diagram-to-a-circuit-inventory). On a node, **Physical** also shows the device from a [rack elevation](#link-a-diagram-to-a-rack-elevation): its rack, units, face, status, role, model, and power feeds. Each section has **Open in cable map**, **Open in rack elevation**, **Open in IP plan**, or **Open in circuit inventory** for the document that defines the value. A value no linked document defines is marked ⚠. A section with nothing tagged says so, such as **No circuit on this link.**
- **Tags** lists the element's tags as chips. **×** on a chip removes that tag from the element's tag lines, and a line left with no tags is removed. **Add tag** adds one or more tags typed in the box, separated by spaces, and suggests the tags the diagram already uses. Both edit the `%% nerdgram:tag` lines in the code, so they save and undo like typing.
- **Show in code** selects the element's tag line in the code, or the element itself when it has no tag line.
- Right-click an element for **Show in code**, **Add tag**, and its linked documents without opening the inspector. See [Drawing menu](#drawing-menu).
- **Add from** opens **Add from IP plan**, **Add from cable map**, **Add from circuit inventory**, or **Add from rack elevation**.

A read-only diagram shows the inspector without the chip buttons, **Add tag**, and **Add from**. The inspector is not in the file, Present, or the exports.

Scripts and agents get the same view and the same edits without the editor. `GET /api/v1/diagrams/inspect` returns what the inspector shows for one element. `GET` and `PATCH /api/v1/diagrams/tags` read and edit the tags as the chips do, and `POST` and `DELETE /api/v1/diagrams/links` link and unlink a document as the Link dialogs do. The CLI is `nerdgram tags`, and the MCP tools are `nerdgram_tags`, `nerdgram_tags_update`, `nerdgram_inspect`, `nerdgram_link_document`, and `nerdgram_unlink_document`. See [Diagram tags and linked documents](api.md#diagram-tags-and-linked-documents).

### Tag lines

Tags are comment lines in the diagram body:

```text
%% nerdgram:tag core-rtr l1 l3 site:atl
%% nerdgram:tag core-rtr>dist-sw#0 l1 l2 vlan:10,20,30-40
%% nerdgram:tag core-rtr>dist-sw#1 l3 vrf:GUEST
```

Those comment lines are the layer. Turning layers on also writes `layers: true` under `nerdgram:` in the front matter. There is no separate layers file. Add a view by writing another `%% nerdgram:tag` line. Removing a layer means deleting its tag line, or the tokens on that line, in the code. **Remove tags**, described below, deletes those tokens for you and drops a line that has nothing left. You can edit the same lines by hand. Change which views a node or a link belongs to by editing its tokens.

Before:

```text
%% nerdgram:tag core-rtr l1
```

After L3 is added and L1 is removed:

```text
%% nerdgram:tag core-rtr l3
```

Deleting `layers: true` turns the picker off. Tag lines that remain stay as comments.

### Tag syntax

The ref is a node id, or a link written `source>target`. `#n` is the 0-based order of that directed pair in the source. Without `#n` it means `#0`. Mermaid draws the first of those links as `L_<source>_<target>_0` and the second as `L_<source>_<target>_2`. You still write `#1` for the second link. A tag is one token. Several lines for one ref add together, and a duplicate is ignored. The reserved tags are `l1`, `l2`, `l3`, `vlan:` with ids and ranges, `vrf:<name>`, `site:<name>`, and `subnet:<prefix>`, such as `subnet:10.20.10.0/24` or `subnet:2001:db8:10::/64`. `site:<name>` adds a view under **View** > **Sites**, and [Suggest groups](#suggest-groups) uses it to propose a group per site. The inspector shows it as a tag chip. It draws no label on the diagram. `cable:<ID>` and `circuit:<ID>` name a cable or a circuit for [cable labels](#link-a-diagram-to-a-cable-map) and [circuit labels](#link-a-diagram-to-a-circuit-inventory). They are not views, they do not lock layers, and no **Clear** button removes them. `device:<name>` on a node names a device in a [linked rack elevation](#link-a-diagram-to-a-rack-elevation) the same way. Any other token is a free tag. A ref that matches nothing, and a line that is not in this form, is ignored. The diagram still renders, lints, and saves.

### Which elements a view shows

A link is in a view when it carries a matching tag. `l1`, `l2`, and `l3` are one kind. A link that carries any of them is in an L1, L2, or L3 view only when it carries that view's tag. A link with no `l1`, `l2`, or `l3` tag is in one of those views when both ends are in it by their own tags. A VLAN, VRF, or site view still includes a link that has no tag of that kind when both ends are in the view. A node is in the view when it carries a matching tag, or it is an end of a link that is in the view. `vlan:35` matches a tag such as `vlan:30-40`. **L1** is the base diagram. It does not keep the toggle locked.

### Clear and the layers lock

**Layers** cannot be turned off while L2, L3, VLAN, VRF, site, subnet, or a free tag still has content. The menu entry stays focusable and disabled, and its tooltip names those views. **Toggle layers** in the command palette shows the same message and does nothing.

**Remove tags**, in the **Maintenance** row of the [linked data panel](#linked-data-panel), opens a menu. It lists only the kinds of tag the diagram has, each with a count: **L1 tags**, **L2 tags**, **L3 tags**, **VLAN tags**, **VRF tags**, **Site tags**, **Subnet tags**, **Free tags**, **Cable tags**, **Circuit tags**, and **Device tags**. With more than one kind, it also has **Every tag**, which removes every tag line. While **Layers** is locked, it also has **Tags that keep Layers on**, which removes every tag except `l1`, `cable:`, `circuit:`, and `device:` so the toggle unlocks. Each choice asks first, in a dialog that says how many tags it removes. A line that has no tags left is dropped. Removing tags never unlinks an IP plan, cable map, circuit inventory, or rack elevation. A read-only diagram has **Remove tags** turned off.

Nodes, links, labels, styles, and every line that is not a tag stay as they were. When every view except L1 is empty, the toggle unlocks. Turning layers off then removes only the `layers` key. A diagram that only has `l1` tags can turn layers off, and those lines stay as comments. Editing the text by hand is not blocked. Removing `layers: true` yourself leaves the tag lines as comments.

The dashboard, thumbnails, Present, and the exports draw the full diagram. The dashboard tag filter and `nerdgram.tags` are unchanged. A diagram generated with a layered view, or from CDP or LLDP with [Tag for lenses](generate-from-data.md#tag-for-lenses), rewrites its tag lines on **Refresh from data**, so a view you cleared can come back and lock the toggle again.

### Link a diagram to an IP plan

**Add from IP plan** tags nodes and links with VLANs and subnets from an [IP and VLAN plan](#ip-and-vlan-plans) in the same library, so a layered diagram uses the values the plan already defines instead of numbers typed by hand. It is in **Diagram tools** on a flowchart, and under **Link a document** in the [linked data panel](#linked-data-panel) while layers are on. It is one dialog with two steps, **Back** and **Next**.

1. **Choose a plan.** Plans this diagram already links are listed first, under **Linked to this diagram**, then the other plans in the library. Each row shows the plan name, its folder, its site, and its VLAN and subnet counts. **Find a plan** matches the name, path, site, owner, tags, and VLAN and subnet names. The arrow keys move through the list, and a double-click opens the next step.
2. **Choose VLANs and subnets.** The plan's VLANs and subnets are listed with their names, VLANs, and VRFs, each with a check box, **Select all**, and **Clear**. **Apply to** lists every node and link in the diagram. The node at the cursor is checked. When two or more checked nodes have links between them, **Also tag the links between the chosen nodes** adds the same values to those links. It is off by default. **Show IP labels on the diagram** turns on [IP labels](#ip-labels). It starts on the first time a diagram links a plan, and otherwise matches the diagram. **Add tags** writes the tags.

Adding tags writes the plan's library path under `nerdgram.ipPlans` in the front matter, turns layers on, and adds `vlan:` and `subnet:` tokens to the tag lines of the chosen nodes and links. VLAN IDs merge into one token, such as `vlan:10-12`, and a value the element already has is not added again. An element with no tag line gets a new line after the last one:

```text
---
nerdgram:
  layers: true
  ipPlans:
    - Sites/Campus.ipplan.json
---
flowchart LR
  core --> access
  %% nerdgram:tag core vlan:10,20 subnet:10.20.10.0/24
  %% nerdgram:tag core>access#0 vlan:10
```

#### Linked data panel

With layers on, the lens row ends with one button for every linked document. It reads **3 linked**, for example, with ✓ when every check passes, or a ⚠ count of the checks that need a look, including a linked file that is not in the library. With nothing linked, it reads **Link data**. Selecting it opens the **Linked to this diagram** panel. Escape or a click outside closes it.

- **Link a document** at the top opens a menu of **Add from IP plan**, **Add from cable map**, **Add from circuit inventory**, and **Add from rack elevation**.
- One section for each kind with a link: **IP plan**, **Cable map**, **Circuits**, and **Rack elevation**. Its colored dot matches the lens that uses it. Each section lists each linked document with a link that opens it, its path, and **Unlink**, then the checks with their actions, then a one-line summary, such as **2 cables tagged, all found in the map.**
- The labels button in each section header, **IP labels**, **Cable labels**, or **Circuit labels**, turns that kind of label on or off in the file. **Rack elevation** has no labels button, because device tags draw no label. It saves like any other diagram setting.
- **Maintenance** at the bottom has **Remove tags**, described in [Clear and the layers lock](#clear-and-the-layers-lock), and **Write labels into file**, described in [Write labels into the file](#write-labels-into-the-file), when labels are on.
- **How linked data works** at the foot opens [How linked data fits together](#how-linked-data-fits-together) in a new tab.

The panel fits inside the window. When it holds more than fits, it scrolls, and a soft shadow at its top or bottom edge shows there is more to see. **Link a document** and **Remove tags** open their menu inside the panel, on its own row below the button, so every choice stays in view.

On a read-only diagram the panel only shows what is linked. **Link a document**, **Unlink**, and **Write labels into file** are not shown. The labels buttons and **Remove tags** are shown but turned off. The links that open each document still work.

The picker checks the tags against the linked plans when the diagram opens and after each edit. Nothing is polled, and the code is never changed for you. The same checks are warnings in the problems list under the code and in [Diagram health](#linked-data-checks). The **IP plan** section of the panel lists:

- A linked plan that is not in the library is named, with **Remove link**. Its VLANs and subnets cannot be read, so removing the link leaves the tags.
- A VLAN or subnet tag that no linked plan defines is listed, with **Open plan**.

**Unlink** takes a plan off the diagram. It appears beside each plan in the **IP plan** section of the [linked data panel](#linked-data-panel), and on each row under **Linked to this diagram** in **Add from IP plan**. The dialog's button works with layers off too. A confirmation names the plan and says how many VLAN and subnet values will be removed, on how many nodes and links. **Unlink plan** then:

- Removes the plan's path from `nerdgram.ipPlans`. Removing the last plan removes the `ipPlans` key.
- Removes every VLAN ID and subnet prefix the plan defines from every tag line. A VLAN range keeps the IDs the plan does not define. For example, `vlan:10-12` becomes `vlan:11,12` when the plan defines only 10. A tag line left with no tags is removed.
- Keeps layer tags such as `l2`, and values the plan does not define, such as a hand-typed `subnet:` tag.
- Keeps a value that another plan still linked to the diagram also defines.
- Turns IP labels off when it unlinks the last plan, by removing `ipLabels`. The confirmation says so.
- Leaves layered views on.

**Unlink** waits until every linked plan has loaded, so a shared value is never removed by mistake. A read-only diagram has no **Unlink**.

#### IP labels

IP labels show the tagged VLANs and subnets on the diagram as text. Turn them on with **IP labels** in the [linked data panel](#linked-data-panel), or with **Show IP labels on the diagram** in **Add from IP plan**. The setting is `nerdgram.ipLabels` in the front matter:

```text
---
nerdgram:
  layers: true
  ipLabels: true
  ipPlans:
    - Sites/Campus.ipplan.json
---
flowchart LR
  core[Core] --> dist[Dist]
  dist --> access[Access]
  %% nerdgram:tag core vlan:10-12 subnet:10.0.0.0/31
  %% nerdgram:tag dist vlan:10-12,50 subnet:10.0.0.0/31
  %% nerdgram:tag access vlan:10-12
```

The preview draws this as if the code were:

```text
flowchart LR
  core[Core] -->|"VLAN 10-12 · 10.0.0.0/31"| dist["Dist<br/>VLAN 50"]
  dist -->|"VLAN 10-12"| access[Access]
```

The labels are drawn from the tags and the linked plans each time the diagram renders. The `.mmd` file keeps only the setting and the tags, so a label follows the plan when a name changes, and turning labels off leaves nothing behind. Node ids do not change, so layered views, find, and links still work.

Where a value goes:

- **Links.** A link shows its own tags. It also shows the VLANs that both of its ends carry, and the point-to-point subnets that both ends carry. A subnet is point-to-point when its purpose in the plan is Point-to-point or Transit, or when it is an IPv4 /30 or /31 or an IPv6 /127.
- **Nodes.** A node shows the values that no labeled link next to it already shows. A LAN subnet that both ends of a link share, such as a /24, stays on the nodes, because it is not the link's own addressing. To put it on the link, tag the link.
- VLAN IDs are grouped into ranges, such as `VLAN 10-12, 20`. A run of three or more IDs becomes a range.
- A label has at most two lines. The rest are counted, such as `+3 more`.
- A tag value that no linked plan defines is still shown.

To change what labels show, write an object instead of `true`. Only the keys you change are needed:

| Key | Default | Effect |
| --- | --- | --- |
| `names` | `false` | Adds the plan's name after each VLAN and subnet, such as `VLAN 10 Users`. |
| `vrf` | `false` | Groups the values by VRF, such as `CORP: VLAN 10-12`. |
| `links` | `true` | Moves shared values onto links. With `false`, every value stays on its node and only a link's own tags go on the link. |

```text
nerdgram:
  ipLabels:
    names: true
    vrf: true
```

**Add from IP plan** offers the same three choices as **Plan names**, **VRF**, and **Shared values on links**. Labels work on flowcharts. Other diagram kinds render as they are. Exports, **Present**, dashboard thumbnails, and renders through the [automation API](api.md) and [MCP](mcp.md) draw the labels too. The code in the editor and the saved file never contain the labels.

Renaming or moving a plan rewrites `nerdgram.ipPlans` in the diagrams that link it, after the same confirmation as a renamed link target. Changing a VLAN ID or a prefix that a diagram uses offers to update those diagrams too. See [Where is this used?](#where-is-this-used).

### Link a diagram to a cable map

**Add from cable map** tags links with Cable IDs from a [cable map](#cable-maps) in the same library. With cable labels on, each tagged link shows its Cable ID, media, and length from the map. It is in **Diagram tools** on a flowchart, and under **Link a document** in the [linked data panel](#linked-data-panel) while layers are on. It works like [Add from IP plan](#link-a-diagram-to-an-ip-plan), in two steps.

1. **Choose a cable map.** Maps this diagram already links are listed first, then the other maps in the library. **Find a cable map** matches the name, path, Cable IDs, and tags.
2. **Choose cables and links.** **Cables** lists each run that has a Cable ID, with its media, length, and ends, then each fiber trunk that has a label. **Apply to links** lists every link in the diagram. **Show cable labels on the diagram** starts on the first time a diagram links a cable map, and otherwise matches the diagram. **Add tags** writes the tags.

Adding tags writes the map's path under `nerdgram.cableMaps`, turns layers on, and adds a `cable:` tag to each chosen link. White space and `%` in an ID are written as `%20` and `%25`, so `Patch 7` becomes `cable:Patch%207`. A Cable ID the link already has, in any case, is not added again.

```text
---
nerdgram:
  layers: true
  cableLabels: true
  cableMaps:
    - Sites/HQ.cablemap.json
---
flowchart LR
  hq[HQ] --> idf2[IDF 2]
  %% nerdgram:tag hq>idf2#0 cable:B1-02-R3-P1-12
```

The preview draws this as if the code were:

```text
flowchart LR
  hq[HQ] -->|"B1-02-R3-P1-12 · OS2 · 30 m"| idf2[IDF 2]
```

- A tag matches a run's Cable ID or a fiber trunk's label, case ignored. When two linked maps name the same ID, the first map in the list wins.
- A field that is blank in the map is left out of the label.
- A tag that no linked map defines shows the ID and `⚠ not in cable map`. While a linked map is still loading, the ID shows alone.
- Labels draw only on links, in the same places as [IP labels](#ip-labels): the preview, exports, **Present**, dashboard thumbnails, and renders through the [automation API](api.md) and [MCP](mcp.md). The saved file keeps only the setting and the tags.

With layers on, the **Cable map** section of the [linked data panel](#linked-data-panel) has a link to each linked map and **Unlink**. **Cable labels** in its header turns `nerdgram.cableLabels` on or off. The panel's checks list a linked map that is not in the library, with **Remove link**, and Cable IDs that no linked map defines, with **Open cable map**.

**Unlink** asks first, then removes the map's path from `nerdgram.cableMaps` and the `cable:` tags of every ID that only this map defines. An ID that another linked map also defines stays. Unlinking the last map also removes `cableLabels`, so cable labels turn off, and the confirmation says so. Layered views stay on. **Unlink** waits until every linked map has loaded. Renaming or moving a cable map rewrites `nerdgram.cableMaps` in the diagrams that link it. Changing a Cable ID that a diagram uses offers to update those diagrams. See [Where a cable map is used](#where-a-cable-map-is-used).

### Link a diagram to a circuit inventory

**Add from circuit inventory** tags WAN links with circuit IDs from a [circuit inventory](#circuit-inventories) in the same library. With circuit labels on, each tagged link shows the carrier, bandwidth, and circuit ID, and a warning when the term is ending. It is in **Diagram tools** on a flowchart, and under **Link a document** in the [linked data panel](#linked-data-panel) while layers are on. The two steps match [Add from cable map](#link-a-diagram-to-a-cable-map): choose an inventory, then choose circuits and links. **Find a circuit inventory** matches the name, path, circuit IDs, carriers, and tags. Each circuit row shows its carrier, bandwidth, service type, and sites.

Adding tags writes the inventory's path under `nerdgram.circuitInventories`, turns layers on, and adds a `circuit:` tag to each chosen link. `nerdgram.circuitLabels: true` turns the labels on.

```text
---
nerdgram:
  layers: true
  circuitLabels: true
  circuitInventories:
    - WAN/Circuits.circuits.json
---
flowchart LR
  hq[HQ] --> br1[Branch 1]
  %% nerdgram:tag hq>br1#0 circuit:EXA-100
```

The preview draws the link label `Example Fiber · 1 Gbps · EXA-100`. A second line warns about the term:

- `⚠ ends 2027-01-15` when the circuit's contract end is within 90 days, the same window as the inventory's contract warning.
- `⚠ ended 2026-11-30` when the contract end has passed.
- No warning for a disconnected circuit, or one with no contract end.
- A tag that no linked inventory defines shows the ID and `⚠ not in inventory`.

The **Circuits** section of the [linked data panel](#linked-data-panel) has **Unlink**, and **Circuit labels** in its header turns circuit labels on or off. The **WAN** lens shows only the links with a circuit tag. The panel's checks list a missing inventory, circuit IDs that no linked inventory defines, and each tagged circuit whose term ends within 90 days or has ended. **Unlink**, rename repair, and where the labels draw work as they do for [cable maps](#link-a-diagram-to-a-cable-map). Unlinking the last inventory removes `circuitLabels`.

Changing a circuit ID that a diagram uses offers to update those diagrams. See [Where a circuit inventory is used](#where-a-circuit-inventory-is-used).

IP, cable, and circuit labels can all be on at once. On one link the lines are combined in that order, IP first, then cable, then circuit.

### Link a diagram to a rack elevation

**Add from rack elevation** tags nodes with device names from a [rack elevation](#rack-elevations) in the same library, so the inspector and the hover text can say where a device sits and how it is powered. It is in **Diagram tools** on a flowchart, and under **Link a document** in the [linked data panel](#linked-data-panel) while layers are on. The two steps match [Add from cable map](#link-a-diagram-to-a-cable-map): choose an elevation, then choose devices and nodes. **Find a rack elevation** matches the name, path, site, room, tenant, rack names, device names, and tags. Each device row shows its rack, units, role, and model. Choosing a device also picks the node whose label or ID is the device name, with case ignored. You can change that pick before **Add tags**.

Adding tags writes the elevation's path under `nerdgram.rackElevations`, turns layers on, and adds a `device:` tag to each chosen node. A name with spaces is written with `%20`, the same as a cable ID.

```text
---
nerdgram:
  layers: true
  rackElevations:
    - Sites/HQ.racks.json
---
flowchart LR
  core[core-sw-01] --> edge[edge-fw-01]
  %% nerdgram:tag core device:core-sw-01
```

A device tag is an ID tag, not a view. It does not change the lens or the **View** list, it does not lock layers, and it draws no label. Clicking the node opens the [inspector](#inspector), whose **Physical** section shows the device:

- The rack, the units, such as `U40–U41`, and the face.
- The status and role, and the manufacturer and model.
- Each power supply's PDU and outlet, with the PDU's feed, such as `PSU 1: PDU-A (feed A), outlet 5`.
- **Open in rack elevation**, which opens the elevation that lists the device.

The same lines are the node's hover text. A device name that no linked elevation lists shows `⚠` and `not in a linked rack elevation`.

The **Rack elevation** section of the [linked data panel](#linked-data-panel) lists each linked elevation with **Unlink**, and a one-line summary, such as **2 devices tagged, all found in the elevation.** Its checks list a linked elevation that is not in the library, and device names that no linked elevation lists, with **Open rack elevation**. The same check is the **Unknown devices** rule in [Diagram checks](#diagram-checks). **Unlink** asks first, then removes the elevation's path and the `device:` tags of every name that only this elevation lists. Layered views stay on. Renaming or moving a rack elevation rewrites `nerdgram.rackElevations` in the diagrams that link it, after the same confirmation as a renamed link target. Nothing in the rack elevation changes when you link, tag, or unlink it.

### Hover details for tagged nodes and links

Hover a tagged node, link, or link label in the preview or in Present to see what its linked documents say about each tag:

- **VLAN.** The ID and name, the VRF, purpose, and status, and the subnets whose VLAN column names it.
- **Subnet.** The prefix and name, the VRF, VLAN, purpose, and status, the gateway, the DHCP range and server, and the reserved range and location.
- **Cable.** The Cable ID, media, connector, length, and status, both ends, and the test result. A fiber trunk shows its strand count and panels.
- **Circuit.** The circuit ID, carrier, service type, bandwidth, and status, both ends, the handoff, VLAN, and addressing, and the contract end with its warning.
- **Device.** The device name, rack, units, face, status, role, model, and power feeds, from a linked rack elevation.

A tag that no linked document defines says so, for example `VLAN 99 · not in a linked IP plan`. A kind adds hover text only when the diagram links a document of that kind. The hover text does not need the label settings on, and it never goes into the file. SVG exports keep it as `<title>` elements, which most browsers show on hover. A wide VLAN range describes its first 6 VLANs and counts the rest.

### Write labels into the file

The labels above are drawn at render time, so a bare `.mmd` file opened in another Mermaid viewer does not show them. To share a file with its labels:

- **Diagram tools → Write labels into file** writes the IP, cable, and circuit labels into the diagram's text and removes the `ipLabels`, `cableLabels`, and `circuitLabels` settings, so the labels are not added twice. The links to plans, maps, and inventories, layered views, and tags stay. A confirmation comes first and says that the labels are then plain text you edit by hand. To go back, use Undo, or restore the earlier version from [Version history](#trash-and-history). It shows only while a label setting is on, and waits until every linked document has loaded. The same action is in the **Maintenance** row of the [linked data panel](#linked-data-panel).
- **Export → Mermaid with labels (.mmd)** downloads `<name>-labels.mmd` with the labels written in and leaves the diagram as it is.
- `GET /api/v1/diagrams/content?labels=bake`, `nerdgram get <path> --bake-labels`, and `nerdgram_get` with `bakeLabels: true` return the same text. None of them change the file.

Written labels are plain text. A later change to a plan, map, or inventory does not update them. Turn a label setting back on only after removing the written labels, or the labels show twice.

## Dashboard refresh

**Auto-refresh** sits in its toolbar pill, with a refresh icon and the words Auto-refresh to the left of **Off**, **30 s**, **60 s**, and **5 min**. Off is the default. The choice stays in this browser and is not written to the data folder. The timer runs only while the dashboard is open. The editor, Present, and the other pages do not start it. It re-reads the diagram list. It does not check for a new release. That check is the server's own timer. A drag-and-drop warning, and the other short messages at the top of the dashboard, clear on the next tick when an interval is on. With auto-refresh off they stay until you dismiss them, refresh by doing the next successful action, or turn an interval on and wait for that tick. Each of those messages has a close button. A new message replaces the one already showing. A failure that still needs attention, such as the library not loading, stays until you dismiss it.

A tick re-reads the folder list in place. The open folder, the search text, the tag filter, grid or list, the page within a section, the scroll position, and keyboard focus stay. If that page no longer exists, the page clamps. A diagram that is gone leaves the recent list. A thumbnail is fetched again only when that file's modified time changed. The control's tooltip says when the list last refreshed, such as **Updated 12 s ago**.

The timer waits while the browser tab is hidden, and refreshes once when the tab is visible again. It also waits while a dialog, a menu, a rename, a drag, or a bulk action such as move, trash, or replace is open, and while the previous refresh has not finished. A failed refresh leaves the list that is already on screen and shows a short note. The next try waits longer. Reloading the page still loads the list the same way it does today.

## Files

### Sidebar navigation

The sidebar navigation is, from top to bottom:

1. **Workspace:** Dashboard, Recent, Bookmarks, Template gallery
2. **Tools:** Cable map, Circuit inventory, Change runbook, Rack elevation, IP and VLAN plan, Site package, Config explorer, Impact view, Diagram health, Who's editing
3. The folder tree, under a divider
4. A thin bar with the size of the library and the free space on its disk, which opens [Storage](#storage)
5. **Syntax**, which opens the Syntax reference, **Settings**, and **Trash**, in a bar with item 4 that stays at the bottom while the rest scrolls

Each item has an icon. The arrow beside **Workspace** or **Tools** shrinks that section to a row of icons, which leaves more room for folders. Every item is still one click away, and pointing at an icon shows its name. A dot on the Diagram health icon means it has issues. Choose the arrow again to bring the names back. This browser remembers the choice for each section, on every page with this sidebar.

Workspace and Tools are section headings. Recent and Bookmarks are compact rows in that list; clicking one opens a roomy dialog with the full list. The navigation keeps its own accessible name.

**Trash** shows how many items are in the trash, such as **Trash (3)**, and no number when it is empty. The count shows on every page that has this sidebar, not only the dashboard: Settings, the Template gallery, each tool, the Config explorer, Diagram health, and Who's editing. It updates when you move something to the trash from that page. **Trash** opens the trash view on the dashboard from any of those pages.

### Folders header and tree

When the workspace has at least one folder, a Folders header sits under the divider. It is a small uppercase label in the accent color, with a folder icon, the folder count, a New folder button, and a collapse caret. This browser remembers whether that section is open, the same way it remembers Recent and Bookmarks. The tree under the header is labeled by it.

With no folders, or when the folder list cannot be loaded, the header and the tree are not shown, and the empty bar is not drawn. The divider stays.

### Folder tree

In the sidebar, a folder that contains a diagram or another folder has a chevron.

- The chevron expands or collapses that branch, including a branch you currently have open. The folder name still opens the folder.
- Empty folders have no chevron, and the names stay lined up.
- **Expand all** and **Collapse all** sit together above the tree when any folder has something inside it. **Expand all** opens every branch. **Collapse all** closes every branch except the folders you need to see the one you have open.
- **Root** sits directly under those buttons. It is the library top level, the same place **Dashboard** opens, and it stays expanded. The folders and diagrams at the top of the tree are indented under it. Root is not a folder on disk, so it cannot be renamed, moved, duplicated, deleted, dragged, or bookmarked. A folder that is actually named Root is still a normal folder. Dropping a diagram, a cable map, or a folder on Root moves it to the library top level. An item that is already there stays put.
- The choice is saved in this browser. Opening a folder expands the folders above it so the current one stays visible. A later click on a caret can close that branch again.
- A button that would change nothing stays visible and is marked disabled.

### Folder cards and counts

A folder card counts what is directly inside it: diagrams, cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, site packages, and folders. For example, **1 diagram · 1 cable map · 1 site package**, or **0 diagrams · 2 folders**. A type the folder has none of is left out, except diagrams. The count is not a total of everything nested further down. The same line is used in every folder you open.

The folder tree in the sidebar shows the same line under every folder. **Root** has no line, because it holds the whole library.

### Sidebar width

Drag the divider between the sidebar and the page to widen or narrow the sidebar. The main area takes the space that is left. The divider matches the editor split: the pointer is a column resize, a hover shows the grab, and the drag does not select text.

- The width stays between 200 pixels and the smaller of 560 pixels and half the window.
- Double-click, Home, or Enter puts it back to 280 pixels. Arrow keys move it when the divider is focused.
- The width is saved in this browser and kept across pages that use this sidebar, which are the dashboard, a folder, Diagram health, Who's editing, Config explorer, and Cable map.
- A window that is too narrow for the saved width clamps what you see and does not replace the saved width.
- A narrow window, the same 960 pixel width that stacks the editor, hides this divider. The page comes first. **Library** in the top bar opens the sidebar, including the folder tree, as a panel. It starts closed. Choosing a folder, Escape, a tap outside, or **×** closes it. Focus moves into the panel and returns to **Library**. The page heading is the folder you have open, so you can see that without opening the panel. Expand, collapse, counts, and Root stay as they are. A wide window keeps the sidebar beside the page.
- The editor's code and preview split keeps its own saved ratio. Presentation does not use this divider.

### Recent

Recent is the last 100 diagrams or cable maps opened in this browser. An older list still loads, and anything past 100 is dropped. It is stored in the browser, not on the server. A cable map opens in Cable map. A diagram opens in the editor.

In the sidebar, Recent is a compact row showing how many items are in the list. Clicking it opens a dialog with all entries, each with its type icon, name, path, and the time it was opened, plus a filter box. Clicking an entry opens it.

- A rename or move keeps the row.
- A deleted or trashed diagram drops off.
- Each card has a remove control. Removing one item leaves the dialog open and updates the sidebar count. Removing the last item closes the dialog.
- **Clear all** empties the list and closes the dialog. A filter that matches nothing leaves the dialog open.

The dialog pages that list the same way History does. It starts at 5 per page. **Per page** offers **5**, **10**, **20**, and **All**. **First**, **Previous**, **Next**, and **Last** appear when the list is longer than the page. The status line reads **Showing 1–5 of 100. Page 1 of 20** when the list is full. Changing the page scrolls the dialog list to the top. The dashboard behind the dialog stays where it is, including on the first page change when the list is not overflowing. The filter pages the matches and returns to the first page. A filter that matches nothing keeps the empty box. That box, and the one shown when Recent is empty, uses the same gap above the footer as History and the Bookmarks pop-up. Removing a card stays on the current page, or the last page that still has cards. Closing Recent and opening it again starts at 5 per page on the first page. Changing the page does not reload the browser page or close the dialog. Focus moves into the dialog, Tab stays inside it, and closing returns focus to Recent. When Next or Last becomes disabled, focus moves to Previous, and the other way around for First and Previous. On a narrow window the pager stays on one row and stays visible.

The dialog shows entries in a responsive grid — two or more columns on wide windows, a single column on narrow ones. Each item shows the same preview as its dashboard card (Mermaid render for diagrams, the cable map's own preview for `.cablemap.json` items, with the "Cable map" picture only when that map has no preview) with pending, empty, and failed states plus retry, alongside the name, path, open time, and a type badge.

### Bookmarks

Bookmarks are the old favorites, with folders that can sit inside other folders. In the sidebar, Bookmarks is a compact row showing how many items are bookmarked. Clicking it opens a roomy dialog showing the same bookmark list as **Settings → Bookmarks**, with folders, one-line rows, tooltips, and drag-and-drop reordering. In that dialog a folder name sits in a rounded chip with a folder icon, and a diagram or cable map row has a small type icon, so a folder is distinct from an item. When the dialog has no bookmarks and no folders, it shows the same empty box as Recent, centred the same way, with the same gap above **Close**. The sidebar row only opens that dialog. A folder with nothing in it still shows the folder, not that box. An empty dialog still accepts a drop, and one highlight stays on the box. Two folders beside each other cannot share a name, ignoring case and extra spaces. A saved list that already has those names still opens. **Move to folder** shows a folder path, such as `Sites / North`, and a repeated saved name gets a number so the choices can be told apart. **Manage**, **New folder**, **Add**, **Cancel**, and **Actions** are buttons. The dialog footer is a single **Close** button. On a shared library, everyone sees the same bookmarks. See [Team use](team-use.md#what-the-team-shares).

The sidebar and **Settings → Bookmarks** show the folders as a tree. A folder expands and collapses, and a folder inside another is indented the same way as the diagram tree.

- **New folder** adds one at the top and lines up with the other sidebar actions.
- **New subfolder** adds one inside the folder you have open.
- **Manage** opens `/settings#bookmarks`.
- Deleting a bookmark folder keeps its bookmarks and the folders inside it, and moves them up to that folder's parent. A folder at the top level still sends them to the top level.
- Moving a folder into itself, or into a folder inside it, is refused.
- An older bookmarks file that has no parent on a folder still loads. A parent that is missing is treated as the top level.
- A bookmark whose file is gone is marked Missing and can be removed.

#### Actions menu

**Actions** on a bookmark or a bookmark folder opens over the list, so the other rows stay put. With one menu open, one click on another row's **Actions** switches to that menu. Escape closes the menu and returns to the button. A second Escape closes the Bookmarks dialog. The menu has Up, Down, Move, Rename, Delete, and Remove, so the name keeps the width.

| Item | What it does |
| --- | --- |
| Up, Down | Reorder within the same folder. |
| Move | Lists nested folders as a path, such as `Sites / Lab`. **Actions → Move to folder** still moves a folder from the keyboard. |
| Rename, Delete, Remove | On the same menu. Delete on a folder, and Remove on a missing bookmark, are described above. |

#### Reordering

You can also drag a bookmark to reorder it, or to drop it into a folder at a chosen spot.

- A line shows where it will land. The line is drawn over the list, so the row under the pointer stays put, and no line is drawn when the item would stay where it is.
- While a bookmark is dragging, the list does not change height.
- The top level and each folder, including one that is empty or collapsed, highlight with an outline when the bookmark is over them.
- The end of each list is a small drop area the whole time.
- The bookmark box scrolls when the pointer is near its top or bottom.

You can drag a bookmark folder in the sidebar and in **Settings → Bookmarks**. Dragging a folder does not change the list height in either place.

- The middle of another folder's row nests the folder you are dragging, and that row highlights.
- The top or bottom edge of the row reorders it among the folders beside it, and the same line shows where it will land.
- Dropping it on the top level, outside a folder, moves it back to the top.
- A drop on the folder itself, or on a folder inside it, is refused and does not highlight.

### Diagram health count

The **Diagram health** link carries the problem count. It reads `GET /api/diagram-lint/summary`.

- The count is hidden until a check has run, and a zero is shown only after a check that found nothing.
- The count is the number of diagrams and documents with a problem, not each problem.
- A warning that is muted in that file is left out of the count. An error is not.
- An old `?attention=1` link opens Diagram health. There is no separate Needs attention view.

### File and folder menu

Right-click any file or folder in the library, anywhere it is listed, and you get a menu of its actions. The **⋮** button on the item opens the same menu, so it also works on a phone or tablet.

| Where | What the menu offers |
| --- | --- |
| A file on the dashboard, in search results, on a tool's start screen, or in the sidebar tree, Recent, Bookmarks, Diagram health, or Who's editing | Open, Open in new tab, Present, Bookmark, Share, Add to site package, Rename, Move to folder, Duplicate, Delete |
| A folder on the dashboard or in the sidebar tree | Open, Open in new tab, New diagram here, Rename, Move to folder, Duplicate, Delete |
| **Root** in the sidebar tree | Open, Open in new tab, New diagram here |
| An item in Trash, by right-click. Its row already has both buttons, so it has no ⋮. | Restore, Delete permanently |
| One of several selected items on the dashboard | Move to folder, Tag, Add to site package, Move to trash, and Clear selection, for the whole selection |

- **Bookmark** and **Present** also stay on the cards and rows. Tags stay where they were.
- In Recent, **Remove from Recent** takes the entry off the list and leaves the file alone. In Bookmarks, **Actions** still arranges the bookmark. A missing file has no ⋮ menu.
- The Menu key, or Shift+F10, opens the menu on the focused item. Up, Down, Home, End, and the first letter of an action move through it. Enter chooses, and Escape closes it and returns to the item.
- In the sidebar tree, ⋮ appears when you point at a row or focus it. A touch screen always shows it.
- Table rows in the tools and devices in drawings have menus too. See [Table row menu](#table-row-menu) and [Drawing menu](#drawing-menu).
- Everywhere else, such as text boxes, the code, and empty space, right-click opens the browser's own menu, with paste and spelling. Hold Shift to get the browser's menu on a file or folder.

### Table row menu

Right-click a row in any table you can edit in a tool, or choose **⋮** beside its checkbox, for the actions that apply to that row.

| Table | What the menu offers |
| --- | --- |
| Cable map **Schedule** | Duplicate, Fill down, Impact, Open in circuit inventory, Delete |
| Cable map **Fiber strands** | Trace, Open in circuit inventory |
| Cable map **Splices** | Trace, Delete |
| Circuit inventory | Duplicate, Fill down, Impact, Delete |
| Change runbook steps | Duplicate, Fill down, Move up, Move down, Open target, Delete |
| Rack elevation **Racks**, **Devices**, **Ports**, and **Power** | Duplicate, Fill down, Move up, Move down, Show ports or Add ports, Impact, Delete |
| IP and VLAN plan **Subnets**, **VLANs**, and **Hosts** | Duplicate, Fill down, Move up, Move down, Next free subnet, Open rack, Delete |

- The menu lists only what works on that row. **Impact** needs a name or ID, and **Move up** and **Move down** need the table in its own order, with no group, sort, or filter.
- **Fill down** appears when you right-click a cell. It copies that cell to the rows below it.
- Right-click one of several selected rows and the menu acts on all of them, with the number in each action, such as **Delete 3 rows**. **Bulk edit** joins the menu then. Right-click a row that is not selected and the menu acts on that row alone. The selection stays as it is.
- Pasting works as before. In the cell you are typing in, and on selected text, right-click opens the browser's menu with paste and spelling. So does a long press in a cell on a touch screen, and so does a link in a row. Hold Shift to get the browser's menu anywhere on a row.
- A read-only document offers only what changes nothing, such as **Impact** and **Trace**. Present has no row menus.

### Drawing menu

Right-click a device, link, or port in a drawing for the actions that apply to it.

| Drawing | What the menu offers |
| --- | --- |
| The editor's preview, on a node or link | Open link, Show in code, Inspect, Add tag, Impact, and Open in cable map, rack elevation, circuit inventory, or IP plan |
| The 3-D and 2-D [topology views](#topology-view), on a device or link | Show details, Impact, and Open in cable map, rack elevation, circuit inventory, or IP plan |
| The picture of a rack [elevation](#elevation), on a device, PDU, or rack | Show in the Devices, Power, or Racks table, Show ports or Add ports, Impact, Show only this rack or Show every rack |
| The **Rack and panel** view of a cable map, on a port with a cable | Show in schedule, Trace, Impact, Open in circuit inventory |

- **Inspect** and **Add tag** need [layers on](#turning-layers-on). **Impact** and the **Open in** actions come from the element's tags and the documents the diagram links. When a tool has several, each action names its item, such as **Open VLAN 10 in IP plan**, up to four for each tool. The [inspector](#inspector) lists them all.
- In the 3-D view, dragging with the right button still pans. The menu opens only for a right-click without a drag.
- Empty space, selected text, and drawings with no nodes or links, such as a pie chart, keep the browser's menu. Hold Shift to get the browser's menu on an item. The 3-D view has no browser menu.
- On a touch screen, a long press opens the menu where the browser reports one. Safari on iPhone and iPad does not. Tap the item there to open the inspector or the device's details.
- In **Rack and panel**, clicking or tapping a port opens the same menu. An open port and a cable with no ID have none. The **Connection** and **Hierarchy** views have no menu.
- A read-only document offers only what changes nothing. Present has no drawing menus.

### Select

**Select** in the dashboard toolbar shows a checkbox on each folder, diagram, and cable map, in Grid and in List. Ctrl or Cmd-click toggles one item, and Shift-click selects a range in that section, even before you press **Select**. Each section has **Select all** for every item that matches the tag filter, Layered only, and search, including items on other pages. The count reads **Select all 137**. Changing folders clears the selection. A filter drops items that no longer match. Escape, **Clear**, or × clears the selection and leaves select mode.

While items are selected, a bar stays at the bottom of the page. It says how many are selected and the breakdown, such as 3 folders, 12 diagrams, 2 cable maps. **Move to folder** opens the folder picker once and moves every selected item. A folder cannot move into itself or a subfolder. A name that is already in the destination is kept as **Name (copy)**, the same as a single move. **Tag** adds or removes a tag on the selected diagrams and cable maps. Folders are skipped, and the dialog says so. Existing tags sit under the field and filter as you type. Enter, **Add**, and a suggestion all stage that tag on the **Will add:** or **Will remove:** line, and the list does not cover it. Remove suggests the tags on the selected diagrams and cable maps. **Move to trash** asks once, with the counts, then trashes every selected item. You can restore them from Trash. If one item is locked or fails, the rest still run, and a message lists what finished and what failed. Dragging one selected item drags the whole selection. The same edge scroll applies.

A toast appears at the bottom of the window after a trash (including a drag onto Trash), a move (including a drag onto a folder), or a rename, and after a bulk move, tag, or trash. It offers **Undo** for about 8 seconds, pauses while the pointer is over it or while it has focus, and stacks up to 3, newest on top. × closes it. **Undo** puts the item back. A bulk toast undoes the whole action. If the name is taken, the item is open in an editor, the file was edited, or the trash was emptied, Undo leaves that item as it is and says what could not be undone. Ctrl+Z (Cmd+Z on a Mac) undoes the newest toast when focus is not in a text field. The command palette lists **Undo** while a toast is showing. The toast is kept in this tab only. Nothing is saved for the next visit. It uses the same colors in light and dark, and it sits above the selection bar.

### Move to

**Move to folder** is in the [menu](#file-and-folder-menu) of every diagram and folder, next to Rename and Delete. It opens the folder chooser. You can also drag the item onto a folder in the dashboard or the sidebar tree. The Dashboard item at the top of the sidebar, and Root in the folder tree, are both the workspace root.

Drag a diagram, a folder, or a tool document onto **Trash** at the bottom of the sidebar to delete it. This works on the dashboard and on the start screens for cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages. Trash is outlined while the item is over it. The drop asks the same question as **Delete**, and **Undo** or Trash puts the item back. On the dashboard, dragging one selected item offers to trash the whole selection. Files from your computer cannot be dropped on Trash.

While that drag is in progress, holding the pointer near the top or bottom of the window scrolls the page. The closer the pointer is to the edge, the faster it scrolls. The top edge sits below the sticky bar, using the same offset as a page change. The sidebar folder tree scrolls the same way when that list is taller than its box, so a folder that is out of view can still be a drop target. Letting go, pressing Escape, or moving the pointer away from the edge stops the scroll. A browser that asks for less motion scrolls more slowly, at one speed. The Bookmarks pop-up keeps its own edge scroll.

A move that would land in the item's current folder, or put a folder inside itself or one of its subfolders, is refused. Dragging onto a diagram does nothing. If the destination already has that name, the drag is refused and nothing is overwritten. Move to folder offers **Move as Name (copy)** (then **Name (copy 2)**, and so on). Bookmarks and revision history follow the file or folder.

### Folder chooser

Every place that asks for a folder uses the same chooser: **Move to folder**, moving several selected items, **Import diagrams**, **Use template**, the new diagram page, **Generate from data**, the new pages for cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages, and **Export as Mermaid** in a cable map. It is a collapsible tree, the same as in [Link to diagram](#link-to-diagram).

- **Workspace root** is the first row and can always be chosen.
- It opens with the top-level folders showing, and with the path down to the chosen folder already open. A chooser that starts in a nested folder, such as the current folder in **Move to folder**, shows that folder without opening anything.
- A folder with subfolders has a chevron. Click the chevron to open or close it. Click the folder's name to choose it.
- Up and Down move through the rows and choose each folder they reach. Right opens a folder, or steps into one that is open. Left closes a folder, or steps to its parent. Home and End go to the first and last rows.
- A folder the chooser refuses, such as moving a folder into itself, stays in the tree, dimmed, with the reason. It can still be opened, and it is never chosen.

### Duplicate

**Duplicate** copies a diagram, a cable map, or a whole folder. A diagram copy is `Name (copy).mmd`. A cable map copy is `Name (copy).cablemap.json`. A folder copy is `Name (copy)`. The next copy adds ` 2`. It never overwrites an existing item.

- The copy is not favorited, it does not share the source's editor lock, and it starts with no revision history.
- Other files in the folder are copied with it, including notes, images, and nested folders.
- Hidden files, including anything under `.meta` or `.git`, are not copied. A symlink is not followed. A file that cannot be read is left out of the copy.
- If the diagram was generated from a data file that sits next to it, duplicate asks whether to copy that file or keep sharing the original.
- Copying writes `Name (copy).csv` (or `.json`, `.network.json`, `.cdp`, `.lldp`, `.route`, and an edges file when there is one) and points only the duplicate at it. Sharing leaves both diagrams on the original file. The original file is left unchanged either way.

### Rename, move, and data files

Renaming or moving a diagram asks first when other diagrams link to it, then updates those `click` targets and lists the files it changed. A tool document asks the same way when a diagram, another document, or a [site package](#site-packages) links it, also from its own editor and start screen. A relative link inside a diagram that moved is updated too, so it still points at the same file.

A data file that sits in the same folder moves with the diagram, and `nerdgram.source` is updated so **Refresh from data** still finds it. Renaming `Campus.mmd` to `Core.mmd` also renames `Campus.csv` to `Core.csv` and `Campus.lldp` to `Core.lldp`.

- A data file that lives in a different folder stays where it is.
- If another diagram already shares that file, the move copies it for the diagram that left and leaves the original bytes in place.
- A rename or move made outside the app does not do this by itself.
- **Repair links** can fix the `click` targets after you confirm a preview, and it updates `nerdgram.source` when the data file moved with the diagram. See [Linked diagrams](#linked-diagrams).

### Import

**Import** copies a diagram into the folder you are viewing, or into a folder you pick. Use **Import**, or drop a file onto the dashboard or a folder. The button lists Mermaid (`.mmd`, `.mermaid`, `.md`, `.markdown`, `.txt`), Lucid CSV or JSON, and Visio `.vsdx`. The app looks at the contents, and uses the extension only as a hint.

| What you drop | What happens |
| --- | --- |
| Mermaid, including a `.txt` paste and a Markdown file that contains a `mermaid` fence | Stored as `.mmd`. |
| CSV, JSON, Cisco CDP, LLDP, a Cisco `show ip route` paste, ARP and MAC tables, and `.network.json` | Open in **From data**. |
| A NerdGram style-preset JSON file | Opens in **Style presets**. |
| draw.io, PlantUML, Graphviz, D2, Excalidraw, SVG, PNG, JPEG, and PDF | Named and left as not supported yet. |
| Anything else | Says it is not a recognized format. |

Those messages list the supported types and link to From data.

A Mermaid file can be up to 512 KB. A Lucid or Visio file can be up to 4 MiB, the same cap as From data. One import is at most 25 files and 3 MB of Mermaid text. A dropped folder is not imported as a tree.

#### Lucid and Visio

Lucid is the CSV of shape data (File, Export, CSV of shape data) or the Lucid JSON export. Rows with a line source and destination become edges. Other rows become nodes, labeled from the text area, then the name. A name that ends in `.N`, such as `Rectangle.15`, drops that suffix. A shape with no text and no name is labelled `(no text)`. A container named in Contained By becomes a subgraph.

Visio is a `.vsdx` file, a zip of XML. Each page's shapes become nodes and the Connects section becomes edges, with the connector text as the label. A group becomes a subgraph. Exact positions, colors, and stencil art are dropped, and NerdGram lays the diagram out. A file with more than one page can come in as one diagram per page, or you pick a page. A shape with no text, a connector with no ends, and anything else that cannot be mapped is listed in the dialog. A connector with one free end is a stub labelled `unconnected`, and the connector text stays on the edge. The dialog says the line is missing one end.

A diagram of about 200 nodes, or a hub of 50 leaf neighbors, offers **Default rank**, **Compact hub layout**, or **Radial hub layout** before the file is saved. Those choices appear only when the diagram is the hub and its leaves. On a hub that large, the note says Default rank is one long column and that Compact or Radial stays readable. Older binary `.vsd` and `.vss` files are refused: save them as `.vsdx` in Visio. Samples are [lucid-campus.csv](samples/imports/lucid-campus.csv), [lucid-campus.json](samples/imports/lucid-campus.json), and [visio-campus.vsdx](samples/imports/visio-campus.vsdx).

#### Name already taken

If a name is already in that folder, choose **Skip**, **Rename** (`Name 2.mmd`, then `Name 3.mmd`), or **Replace**. Nothing is overwritten unless you choose Replace. Replace keeps the previous text as a revision. A diagram that is open in an editor is not replaced. If Mermaid cannot parse a file, the dialog warns you and still lets you import it. The imported file is a normal diagram, not a link back to the original path.

## Trash and history

### Trash

Delete moves a diagram or a folder into the trash. It does not erase the files. On a shared library, everyone sees that trash and can restore it. See [Team use](team-use.md#what-the-team-shares).

- If other diagrams or [site packages](#site-packages) link to it, the app lists those files and asks you to confirm before the move. The links become broken-link warnings; they are not deleted for you.
- If a data file sits next to the diagram, delete asks whether to move that file to the trash too or leave it in the workspace. Trash takes the data file with the diagram, and restore puts it back beside the diagram. Keep leaves the file where it is.
- **Trash** in the sidebar restores an item or deletes it permanently. The row shows the absolute time, using [Date and time format](#date-and-time-format), and a relative age such as **deleted 3 days ago**.
- The list uses the same pager as History and Recent. It starts at 5 per page, with **5**, **10**, **20**, and **All**. **First**, **Previous**, **Next**, and **Last** appear when the list is longer than the page. The status line reads **Showing 1–5 of 12. Page 1 of 3**. Leaving Trash and opening it again starts at 5 per page on the first page. Changing the page scrolls the window so the top of the list is visible, and does not reload the browser page.
- **Sort** is **Newest deleted** by default, or **Oldest deleted**, **Name**, or **Type**. Changing the sort returns to the first page.
- A filter matches the name and the original path. **All**, **Diagrams**, **Cable maps**, and **Folders** limit the type. Changing the filter returns to the first page. **No items match this filter** offers **Clear filter**.
- Each row has a checkbox. **Select all** covers the filtered items on every page and the count reads **12 selected**. **Restore selected** and **Delete selected permanently** act on that selection. Permanent delete asks first and states the count, and that confirm focuses Cancel. **Restore selected** keeps going when a path is taken. Cancel skips only that item. Replace, or restore as a copy, finishes that item and the rest continue. A message such as **Restored 3 of 4. 1 skipped.** appears afterward. Items that were not restored stay selected. A finished selection clears, and opening Trash again clears it too. The row buttons still restore or delete one item, and those buttons name the item.
- A deleted folder shows how many diagrams and cable maps it holds, such as **Folder · 7 items**.
- When the original folder is gone, the row says so and names the path restore uses. Restore still puts the item back at that path and recreates the missing folders.
- After a restore, a permanent delete, a bulk action, or **Empty trash**, the list moves to a page that still has rows, and the sidebar Trash count matches what is left.
- **Empty trash** removes everything in the trash for good.

### Restore

Restore puts the item back at its original path. If that folder is gone, restore recreates it and still uses the original path. If something is already there, the app asks you to restore a copy (`Name (restored).mmd`, or `Name (restored 2)` and so on) or to replace the current item. Replacing moves that current item to the trash first. A folder is one trash entry. Restore puts the whole folder back.

Bookmarks come off the sidebar while an item is in the trash and go back when you restore it. If you restore to a different path, the bookmark follows that path. A move or rename does the same.

### Revisions

Every save that changes a diagram keeps the previous contents as a revision. **History** in the editor lists those revisions, shows the old text, and can restore one.

- Each new revision stores the instance name from **Instance name** in Settings, when one is set. The list shows that name next to the time.
- That time, and the times in Compare, follow [Date and time format](#date-and-time-format).
- A revision with no name, including one saved before this, says Unknown instance.
- Restoring writes the text you are replacing into history first.
- The last **100** unnamed revisions are kept for each diagram and each cable map. Older unnamed ones are dropped. There is no age limit.
- Diagram History and cable map History use the same pager. The list starts at **5** per page. **Per page** offers **5**, **10**, **20**, and **All**. **First**, **Previous**, **Next**, and **Last** move between pages when the list is longer than the page. The status line reads **Showing 1–5 of 12. Page 1 of 3**. The pager sits above **Close** with the same gap Recent uses, including when the page buttons are hidden.
- Naming a revision or saving a baseline leaves you on that page. If the page no longer has rows, the list shows the last page that does.
- Closing History and opening it again starts over at 5 per page, on the first page.
- A new page or a new page size scrolls the revision list to the top. The page behind the dialog stays where it is. At 5 per page those five rows fit in the dialog on a normal desktop, and the list grows with the dialog. **10**, **20**, and **All** can scroll inside the list. On a narrow window the pager stays on one row, with the page controls as icons, and it stays visible.
- Opening History moves focus into the dialog. Tab and Shift+Tab stay inside it. Closing returns focus to the control that opened it. In the editor and in Cable map that control is **More**, because History is in that menu. When Next or Last becomes disabled, focus moves to Previous. When First or Previous becomes disabled, focus moves to Next.
- Changing the page does not reload the browser page, close the dialog, or clear the revision you are viewing or a compare you have open.
- Rename, move, and trash carry that history. Permanently deleting an item deletes its history. A duplicate starts with no history, including no baselines.

### Baselines

A revision can be given a name and an optional note, such as `Baseline - pre-change CHG-1234`. When a diagram or cable map has no earlier versions, History shows the same empty box as Recent, including the gap above **Close**, and the line still says that **Save baseline** keeps the current diagram or map. **Save baseline** stores the current saved diagram under a name even when nothing has changed since the last save. Named baselines are not dropped by the 100-revision limit. Saving, naming, or renaming one leaves the History dialog on the same page. Saving, naming, renaming, and removing a baseline still work while another editor holds the lock, in the History dialog, on `/api` and `/api/v1`, with `nerdgram baseline`, and with `nerdgram_baseline`. The live `.mmd` file is not modified.

Each diagram and cable map keeps up to **100** named baselines (`NERDGRAM_BASELINE_CAP`, a whole number from 1 to 1000; anything else stays at 100). At the limit, saving another baseline is refused with a message that states the number and says to remove one first. Removing a name puts that revision back under the 100-revision limit, and an older one can then be dropped.

The name, note, and the time it was named live in the same `.meta` revision index as the rest of history. They follow rename, move, and trash, and they are deleted with the history on a permanent delete.

### Compare

**Compare** in History shows what changed between two revisions, or between a revision and the current diagram. **Compare with baseline** starts from a named one.

The compare window stays within the screen, about 90% of the window height, including when the window is not maximized. The title, From and To, and the Merged, Side by side, and Text choices stay put. The footer stays at the bottom of the comparison, under a divider. Export buttons are on the left, and **Back to history** and **Close** are on the right, in the same row. When the two versions differ, **Escalate to change runbook** comes first on the right, for a diagram, cable map, circuit inventory, rack elevation, or IP and VLAN plan. On a narrow window the row wraps. **Back to history** returns to the revision list. **Close** closes Version history. Escape does that too. The comparison itself scrolls inside that frame. From, To, the picture, and the Save baseline Name and Note fields follow the app theme in dark, light, and the default theme.

| View | What you see |
| --- | --- |
| Flowcharts | A node and edge diff. |
| Other diagram types | The text diff, and the panel says so. |
| Merged picture | Added items green, removed items red and dashed, and changed items amber, with a legend. |
| Side by side | Scales each diagram to its column and uses those same colours. |
| Text | The left column is From (older) and the right column is To (newer), with the version label and time. Added, removed, and changed lines use the same colours. Unchanged lines stay quieter. |

**Change Summary** lists the changes in words. **Copy** puts those lines on the clipboard, one per line, and the button says Copied. Export writes an SVG, PNG, JPG, or PDF of the merged picture, or a Markdown summary. **Present** shows the same picture full screen. None of this writes the diagram. Restore is still the way to put an old revision back.

### Escalate to change runbook

A comparison can become a [change runbook](#change-runbooks). **Escalate to change runbook** is in the compare footer of Version history for diagrams, cable maps, circuit inventories, rack elevations, and IP and VLAN plans, only when the two versions differ. Change runbook and site package history do not have it. For a tool document, a change in formatting alone does not count: the button shows when a row or a document field changed.

It opens the **New change runbook** dialog, the same one **Start a change runbook** uses. The file name starts as `<document name> change`, or the next free name in that folder, and the folder starts as the document's folder. Choose any folder there. **Cancel** returns to the document and writes nothing. **Create** writes the `.runbook.json` file and opens it in the runbook editor. If a diagram has unsaved edits, the editor asks before it leaves. A tool editor saves its open edits first, the same way it does before any other page opens. If they cannot be saved, for example while the editor shows a conflict, it stays open and says to save or undo them first.

Only the parts that describe the difference are filled in. For a diagram:

| Field | Filled with |
| --- | --- |
| Short description | `Update <diagram name>` |
| Description | The diagram path, the two versions compared, and the change summary |
| Configuration items | The nodes added, removed, or changed, as `label (id)` |
| In scope | The changed nodes, links, subgraphs, click links, and front matter, one group per line |
| Implementation plan summary | The change summary, then only the changed lines of the text diff, `-` for From and `+` for To, with line numbers |
| Backout or rollback plan | Restore the From version from Version history |

Steps get one **Implementation** step per change in the summary, up to 100, and one more that points at the plan for the rest. A diagram type with no node and edge diff gets one text step.

For a cable map, circuit inventory, rack elevation, or IP and VLAN plan, the short description is `Update <document name>`, and the description names the path, the two versions compared, and the change summary. The other fields come from the rows that were added, removed, or changed:

| Tool | Configuration items | Implementation steps |
| --- | --- | --- |
| Cable map | Added, removed, and changed cables and fiber cables, as `label (ID)` | One per changed cable, fiber cable, strand, splice point, or splice |
| Circuit inventory | Changed circuits, by circuit ID | One per changed circuit |
| Rack elevation | Changed racks, devices, and PDUs, such as `Device core-sw-01` | One per changed rack, device, or PDU |
| IP and VLAN plan | Changed subnets, VLANs, and hosts, such as `Subnet 10.0.0.0/24 (Users)` | One per changed subnet, VLAN, or host |

A step reads **Add**, **Remove**, or **Change**, then the row, such as `Change device core-sw-01`. Its details list each field that changed, such as `Position (U): 40 → 38`, or the filled fields of an added or removed row. A change to the document itself, such as its name, tags, site or plan fields, hidden columns, or linked rack elevations, gets one step each, worded as the change summary words it. **In scope** has one line per kind of row, such as `Devices changed: core-sw-01`, then those document changes. The implementation plan lists every step with its details, then only the changed rows of the comparison, `-` for From and `+` for To. The step cap is the same: up to 100, and one more that points at the plan for the rest. Every changed row stays in Configuration items and in the plan.

Then, for every kind of document, a **Validation** step compares the document with the From version again, and the last step is a **Rollback** step to restore the previous version. Each step targets the document path and starts as Not started. The runbook is a Normal change in Draft. Owners, dates, approvers, risk, and impact stay blank for you to fill in. The document and its history are not changed.

### Confirmations

Delete, permanent delete, empty trash, and a reload that would close a presentation or drop unsaved edits ask in that same themed dialog. Escape cancels. Enter confirms. A destructive action uses the danger button. The reload warning does not.

### History API

History for scripts is on `/api`, and the same calls are on `/api/v1` with a bearer token.

`GET /api/history?path=Welcome.mmd` returns `path`, `retention`, `baselineCap`, `baselineCount`, and `revisions`. The browser History dialog uses this full list and pages it on screen. `GET /api/v1/history` is the same list, and it accepts optional `limit` and `cursor`. Omit both and the response is still the full list. `retention` is 100 unnamed revisions. `baselineCap` is 100 unless `NERDGRAM_BASELINE_CAP` sets another whole number from 1 to 1000. Each revision's id is the field `id`, alongside `createdAt`, `mtimeMs`, `size`, `hash`, `name`, `note`, `namedAt`, and `instanceName`. `name`, `note`, and `namedAt` are null when the revision is not a baseline. `instanceName` is the configured instance name that saved that revision, or null when none was set.

`POST /api/history/restore` expects `{"path","id"}`, and `id` is that revision id. A body that names `revisionId` instead is **400** (`path and id are required`). A save can return `revisionId` for the previous bytes it just archived. That value is a revision id, and the restore body still names the field `id`.

`GET /api/history/diff?path=Welcome.mmd&from=<id|name|current>&to=<id|name|current>` returns the text diff, front matter changes, and, for a flowchart, nodes and edges that were added, removed, or changed. `from` and `to` accept a revision id, a baseline name, or `current`. The response includes `summary`, `markdown`, and `visualSource`. `from` and `to` include `label` and `createdAt`, the revision time or the current file's modification time. `visualSource` is a Mermaid document for the coloured picture. It is not written to the file.

| Call | Body | Token |
| --- | --- | --- |
| `POST /api/history/baseline` | `{"path","name","note"?}` saves the current diagram as a baseline. Add `"id"` to name an existing revision instead. | Read-write |
| `PATCH /api/history/baseline` | `{"path","id"}` and `name` or `note` renames it or edits the note. | Read-write |
| `DELETE /api/history/baseline` | `{"path","id"}` removes the name. | Read-write |
| Listing and diff | `GET` on `/api/history` and `/api/history/diff`. | Read |

Mutating calls need `Content-Type: application/json`. The same paths are under `/api/v1` (`/api/v1/history`, `/api/v1/history/diff`, `/api/v1/history/baseline`). Creating, renaming, and removing a baseline need a read-write token. Listing and diff need a read token.

```bash
curl -fsS -X POST "http://127.0.0.1:8787/api/history/restore" \
  -H "Content-Type: application/json" \
  -d '{"path":"Welcome.mmd","id":"REVISION_ID"}'
```

### Where bookkeeping is stored

The file you edit stays a plain `.mmd` file. Bookkeeping lives under the data directory:

- `.meta/trash/items/<id>/` — one soft-deleted file or folder, plus the bookmarks and revisions that belonged to it
- `.meta/versions/p_<encoded-path>/` — the previous contents of one diagram
- `.meta/locks/p_<encoded-path>.json` — the editor lock for one path
- `.meta/style-presets.json` — named style presets and the optional default for new diagrams. The values are copied into each diagram. The preset file is not a diagram.
- `.meta/favorites.json` — bookmarks
- `.meta/syntax-overrides.json` — notes on syntax-reference pages
- `.templates/` — templates you saved with **Create as template**. The name starts with a dot, so the folder tree skips it.

## Titles, themes, and notes

### Front matter

A diagram can start with [Mermaid's YAML front matter](https://mermaid.js.org/config/configuration.html). The title, theme, look, and layout are stored in the `.mmd` file, so they stay with it when you duplicate, import, or copy the folder.

```yaml
---
title: Network overview
config:
  theme: forest
  look: handDrawn
  layout: elk
nerdgram:
  description: Edge path into the lab
  tags:
    - network
  notes: |
    Draft for the lab write-up.
---
flowchart LR
  Internet --> Firewall
```

### Diagram info

**Diagram info** in the editor edits the title, description, notes, and tags, and sets the theme, look, layout, and font. On a flowchart it also sets **Hub layout**. **Compact grid** or **Radial rings** is stored as `nerdgram.hubLayout` in the file. A hub with many leaf neighbors then draws roughly square in the preview, in Present, and in SVG and PNG export. The grid and rings are spaced by the size of the drawn nodes, so no node sits on another and none is cut off at the edge. Unset, the rank layout is unchanged. The grid and rings apply only when the diagram is the hub and its leaves. A diagram with a subgraph, or with any other node, such as an uplink, keeps the rank layout, so nothing is drawn on top of the hub.

The tag field is a combobox. As you type, it suggests tags already used in the workspace, up to about eight. A prefix match comes before a match later in the word, and a more-used tag comes before a rarer one. Matching ignores case, and the matching letters are underlined.

An empty field, once focused, lists the most-used tags. Tags already on this diagram are left out. Up and Down move through the list. Enter or Tab uses the highlighted tag. Escape closes the list.

Enter or a comma with nothing highlighted adds the text you typed. When that text is not an existing spelling, the last row is **Create** followed by the text. If you type a different case of a tag that already exists, that existing spelling is the first suggestion, so `Firewall` offers `firewall` before a new variant.

`GET /api/tags` returns each stored spelling and how many diagrams use it. Trash is not included. The same spelling on one diagram counts once, and `firewall` and `Firewall` stay two tags. The dashboard tag row uses the same suggestions to filter. The chips stay.

The editor header has the same theme, look, and layout controls on the preview toolbar. **Diagram info** itself is the header button, not a second button on that toolbar.

The preview, dashboard thumbnails, and the editor's SVG, PNG, JPG, and PDF export use the theme in the file. If the file does not set one, they use **Classic dark**, the dark theme Mermaid 12 drew. Diagram info calls that choice **App default (classic dark)**. The preview toolbar shortens it to **App default**. When the toolbar is narrow, a long choice is cut short there; hover over the menu to see the full name. [Appearance](#appearance) changes the app around the diagram. It does not change this theme.

### Font family

Font family is a list: **Default**, **System UI**, **Sans-serif**, **Serif**, **Monospace**, and **Custom**. Default clears `config.fontFamily` and the diagram uses the engine font.

Custom is a CSS font list. It is saved when you leave the box or press Enter, and spaces between words stay. The fonts have to be installed on the computer that views or renders the diagram. Separate fallbacks with commas.

A file that already names one of the presets opens on that preset. Any other value opens as Custom. Custom suggests families already stored on diagrams in this workspace. Theme variable color fields show swatches of colors those diagrams already use. **Save as preset** and **Apply preset** are in the same panel. [Style presets](#style-presets) describes both.

### Built-in values

NerdGram bundles Mermaid 13. Its built-in themes are `default`, `dark`, `auto`, `classic`, `classic-dark`, `neutral`, `forest`, `base`, `neo`, `neo-dark`, `redux`, `redux-dark`, `redux-color`, and `redux-dark-color`.

- `default` and `dark` are Mermaid 13's new themes. `classic` and `classic-dark` are the themes Mermaid 12 called `default` and `dark`. A file that sets `theme: default` or `theme: dark` draws with the new look. Set `classic` or `classic-dark` to keep the old one.
- `auto` follows the light or dark setting of the computer that draws the diagram.
- Looks are `classic` and `handDrawn`. Mermaid 13 has no `neo` look. A file that still sets `look: neo` and no theme is drawn with the `neo-dark` theme, the Neo theme on NerdGram's dark default, and a warning suggests setting `theme: neo-dark` and removing the look. A theme in the file wins, and the warning names that theme. Applying a style preset saved on Mermaid 12 with `look: neo` writes `theme: neo-dark`, or the preset's own theme, and no look. The menu shows that value as **Neo (Mermaid 12)** until you change it.
- Layouts are `layered` (Mermaid's default), `grid`, `tidy-tree`, `elk`, `elk.stress`, `elk.force`, `elk.mrtree`, and `elk.radial`. `tidy-tree` is for mindmaps. `dagre` still works and is shown as **Layered (dagre)**. The ELK options in Diagram info show for every `elk` layout.
- Flowchart curves add `rounded`.

### Dashboard create row

On the dashboard the create row is **New diagram**, **New folder**, **Templates**, **From data**, **Paste Mermaid**, **Import**, then a divider and **Replace across diagrams**. **Paste Mermaid** uses the same style as the other create buttons. The command palette still lists **Paste Mermaid**.

The Paste Mermaid page heading is **What do you want to diagram?**, with a short description under it and the same spacing as **From data**. There is no mode pill.

The top-right of that page is **About**, **Docs**, and **Commands** on one row. Commands is not in the sidebar. Full pages that leave the dashboard (Settings, Template gallery, From data, Paste Mermaid, and the editor) end that row with **Back to dashboard**.

The Syntax Reference Library opens in its own tab and has no back button. Diagram health shows **About**, **Docs**, **Commands**, **Back to dashboard**, and **Rule settings**. On a narrow window, Diagram health does not repeat those buttons in the bar above the sidebar.

If update status cannot be loaded, About still shows Version, Code name, and Engine, and a line that starts with Update status unavailable and gives the reason. **About** lists Version, with **latest** or **upgrade available** when a check confirms it, Code name when this release has one, Engine, Install, and Commit when the build has one. Under those rows, a sentence explains any state the badge does not cover: the newer release's name when an upgrade is available, a skipped release, an install newer than the latest release, a check that failed or could not reach GitHub, checks turned off, no check yet, or no stable release yet. When the badge reads **latest**, there is no sentence, because it would only repeat the version and code name. The update checkboxes in About do not repeat the version line that **Settings** shows above them.

The line under the name describes a local Mermaid tool for network engineers. The copyright line includes ryanthomashuff.com. Engine is the Mermaid.js version bundled in this copy. The value reads **Mermaid** and that version, for example **Mermaid 13.0.0**, and the version is a link to the matching mermaid-js release. The row is left out when the build did not record a version. You cannot change the engine from About.

### Choosing a file name

**New diagram**, **Paste Mermaid**, **From data**, and **Use template** ask for a **File name** before the `.mmd` file is written. The field starts empty. Paste Mermaid fills it from the front matter title, then a leading `%%` comment, then the first node label, and stops filling it once you type. An empty name is not saved as `Untitled.mmd`. If the folder already has that name, the page says so and offers the next free name, such as `Name 2`. Those screens also offer a style preset. New diagram, Paste Mermaid, and From data start on the default preset when one is set, and can choose **No preset**. Use template starts on **Keep template style**.

### File name and title

The editor header and the dashboard show the file name, without `.mmd`. A front matter title does not replace that name. When a title is set and it is not the same as the file name, the card shows it on a smaller second line. A title that matches the file name does not repeat.

The rendered diagram and **Present** still use the title, as Mermaid does. A description is shown under the name. Tags are chips. Click a chip, or use the tag row, to filter the dashboard.

Search matches the file name and the title, and also the description, notes, and tags. A file name match is listed before a title, tag, description, note, or label match.

### Notes and comments

Description, notes, and tags live under `nerdgram:` because Mermaid has no field for them. Mermaid still reads `title` and `config` from the same header. A diagram with no front matter previews the same way as before. An older `%%{init: ...}%%` line still renders. The editor can move that config into the front matter. If the header is not valid YAML, the editor shows the error and leaves the file text alone.

`%%` at the start of a line is a Mermaid comment. In the code pane, Ctrl+/ (Cmd+/ on a Mac) comments or uncomments the selected lines.

## Style presets

### What a preset stores

A style preset is a named copy of the style fields in Diagram info: theme, look, hand-drawn seed, layout, font family, theme variables, flowchart curve, ELK options (`mergeEdges` and node placement), and Gantt display. Title, description, notes, and tags stay on the diagram and are not part of a preset.

### Apply and undo

**Save as preset** in Diagram info stores the style of the diagram that is open. **Apply preset** lists what will change. **Apply** copies those values into the file's front matter. **Undo** puts that file text back. The file does not store the preset name or id, so editing or deleting a preset does not change diagrams that already used it. The diagram still renders the same way in GitHub or any other Mermaid tool. `config.flowchart.wrappingWidth` is not part of a preset. Applying one leaves that width as it is. A file that does not set it still uses the 480px default when the diagram is drawn. A file that sets its own width keeps that width.

### Names

A name you type for a new preset, or when you rename one, is at most 40 characters. The field shows a count. A preset file that already has a longer name still loads, and importing that file does not reject it or cut the name. Duplicating a preset builds `Copy of …` and trims that generated name so it fits in 40 characters. A token name you type is 1 to 40 characters. A token that was saved with a longer name still works. Long names in the History badge, the instance hostname line, the token list, and the preset list are shortened with an ellipsis. The full name is in the tooltip.

### Preset file

Presets are stored in `<data>/.meta/style-presets.json`. That file is not a diagram. The folder tree, search, diagram checks, and trash skip it. Git sync does not copy it. On a shared library, the team shares this file. See [Team use](team-use.md#what-the-team-shares).

**Style presets** on the settings page (`/settings#style-presets`) renames, duplicates, edits, and deletes a preset, and chooses the default for new diagrams. **Export JSON** downloads the list. **Import JSON** adds the presets in a file.

Check **Replace the presets on this computer** to use the file as the whole list instead. Diagrams are not changed either way. The file is version 1. A field it does not recognize is rejected.

### New diagrams

**New diagram**, **Paste Mermaid**, and **From data** start on the default preset when one is set. Each of those screens can choose another preset or **No preset**. **Use template** starts on **Keep template style**. Choosing a preset copies it into the new file and leaves the template itself alone.

### Style preset API

`GET /api/style-presets` returns `version`, `defaultId`, and `presets`. `POST /api/style-presets` creates one from `name` and `style`. `default: true` makes it the default. `PUT /api/style-presets/<id>` changes `name`, `style`, or `default`. `DELETE /api/style-presets/<id>` removes it and, if it was the default, clears the default. `POST /api/style-presets/import` reads a version 1 document. `mode` is `add` or `replace`. Unknown fields are rejected. These routes write the library's preset file. They are not under `/api/v1`.

### Command palette

The command palette commands **Apply style preset** and **Save style as preset** open Diagram info on those controls.

### Custom font suggestions

When Font family is **Custom**, the box suggests font families already stored in the workspace, with how many diagrams use each one. The list works like the [tag field](#diagram-info), except a comma stays in the value, because a font list uses commas between fallbacks.

`GET /api/fonts` returns each stored spelling and the count. Trash is not included. The same spelling on one diagram counts once. `IBM Plex Sans` and `ibm plex sans` stay two families.

### Color swatches

Color fields under Theme variables show a row of swatches. Workspace colors come first, most-used first, then colors picked in this browser that are not already in that row. A swatch is a button. Arrow keys move between them. Enter or Space uses the focused swatch. `GET /api/colors` returns each color and how many diagrams use it. A color counts once per diagram. Trash is not included. `#fff` and `#ffffff` are the same swatch. Recent picks stay in this browser, not on the server.

## Appearance

### Settings page

**Appearance** on the settings page (`/settings#appearance`) is **Light**, **Dark**, or **Match system**. Match system is the default. The choice is saved in this browser. It is not an account, and it is not stored on the server. Each settings card collapses to its title, a one-line summary, and a chevron that points right when closed and down when open. Appearance starts open. The other cards start collapsed. This browser remembers which ones you opened. **Expand all** and **Collapse all** sit with the jump links, as two small buttons.

The cards are in four groups:

| Group | Cards |
| --- | --- |
| **Look and feel** | Appearance, Date and time format, Style presets |
| **Files and sync** | Data folder, Diagram folder, Backups, Git sync |
| **Network and security** | Address and port, HTTPS for NerdGram, Servers NerdGram trusts, Automation tokens |
| **This app** | Instance name, Diagram checks, Bookmarks, Shortcut, App updates |

The jump links along the top are in the same groups and order, with short labels such as Look, Data, HTTPS, and Updates. Each link's name and tooltip are the full card title. The bar stays on one line and scrolls sideways when it does not fit. Those links stay pinned while you scroll and mark the section in view. Opening a link for a collapsed card expands it, highlights it, and scrolls it into view. A deep link such as `/settings#host` does the same. On a wide window the cards of a group sit in two columns of about the same height, so a tall card does not leave a large empty gap.

**HTTPS for NerdGram** asks how you want to set up HTTPS, and shows the steps for your choice. NerdGram can make a self-signed certificate, which it can also [renew automatically](https.md#automatic-renewal). Or make your own CA with a guide for macOS, Windows, and Linux, or add a certificate you already have. See [Pick a way to set it up](https.md#pick-a-way-to-set-it-up). It can also create a signing request (CSR) for a public authority or a company CA, and install the certificate that comes back. See [Have an authority sign one](https.md#have-an-authority-sign-one). It shows when the certificate ends, and the dashboard warns from 60 days before. See [Expiry warnings](https.md#expiry-warnings). Docker published on `127.0.0.1` works the same way. In any other Docker setup, the card shows the commands instead. The restart help at the bottom has the commands for a change that needs one.

**Servers NerdGram trusts** takes the certificates of other servers that NerdGram connects to, such as a company Git server with a private or self-signed certificate. It shows the name, the fingerprint, and the end date before you add one. Adding and removing work without a restart. Docker published on `127.0.0.1` works the same way. In any other Docker setup, the card shows the commands instead. See [Trust another server](https.md#trust-another-server).

**Backups** is a full-width card in **Files and sync**. It sets the folder, the schedule, and how many to keep, lists the backups, and restores one. See [Scheduled backups](data-and-backups.md#scheduled-backups).

**Git sync** is the full-width card after it. When the browser is not on the NerdGram machine, including Docker, that card lists the OAuth app steps and the `nerdgram sync` commands for this install. **Not set up** is shown once, in the card header. **Setup guide** opens [Git sync](github-sync.md). When sync is on, **Status** has the full repository name, the name and email that commits carry, **Sync now**, **Pull**, the choice to include tool documents, and [**Pull automatically**](github-sync.md#automatic-pull). The sidebar then has a **Git sync** section under the folder tree, with the state, **Pull now**, and the same switch. Between the sign-in and the first sync, that place says **Setup is not finished** and links to the card that finishes it. That card, and **Status** on GitHub, have **How to share**, which opens the [steps to share one repository](github-sync.md#share-a-repository-with-a-team). Below about 1100 pixels every card stacks in one column, in the same order.

![Settings in four groups with a heading each. The cards are in two columns, with Backups and Git sync full width.](images/settings.png)

### What follows the choice

The dashboard, sidebar, settings, dialogs, the reference, and the editor, including the code pane, follow that choice. The page is painted with the saved choice before the first frame, so a dark choice does not flash light. Match system follows the computer, including when the computer changes.

Text boxes, drop-down lists, and text areas have a border with at least 3:1 contrast against the page in light and dark, and placeholder text uses the same readable gray as hint text. **Choose File** buttons for uploads are styled like the app's other buttons. Card titles use the display font. Card summaries and body text use IBM Plex Sans.

Fraunces, IBM Plex Sans, and IBM Plex Mono are bundled as local font files. A page, including a self-hosted or air-gapped install, does not request Google Fonts. Exported Config explorer HTML uses a system font stack so the file stays offline.

A diagram's theme, look, and layout stay in the file. Diagram **Present** uses that diagram theme on its own light control bar, the same as before.

**Present** for a cable map, circuit inventory, change runbook, rack elevation, IP and VLAN plan, or site package follows Appearance. In dark, the page, the tables, the pictures, and the control bar are dark. In light, they use a softer palette than the editor, made for projectors and large screens: a sage-gray page, off-white tables, cards, and panels in place of pure white, and slightly softer text and lines. Body text keeps at least 7:1 contrast and secondary text at least 4.5:1. The editors and diagram Present keep their usual colors. Changing Appearance while Present is open, or the computer switching under Match system, updates it without leaving Present. **Print** still prints black on white.

## Add a shortcut

**Add shortcut** puts an icon named **NerdGram1337** on the desktop, Dock, or Home Screen. Open it from the **Shortcut** card in Settings (`/settings#shortcut`), from About, or from the command palette. It is a link to the running app, not a separate program. NerdGram still has to be running.

The dialog shows what this browser can do:

| Browser | What you get |
| --- | --- |
| Chrome or Edge | An **Install NerdGram1337** button when the browser offers it. The browser asks you to confirm. When it does not offer it, such as when NerdGram is already installed or the page is plain HTTP on a network address, the dialog lists the menu steps |
| Safari on a Mac | The steps for **File > Add to Dock**, in macOS Sonoma or later |
| iPhone and iPad | The steps for **Share > Add to Home Screen** |
| Android | The steps for **Add to Home screen** in the browser menu |
| Any browser on a computer | **Download shortcut**: `NerdGram1337.webloc` on a Mac, and `NerdGram1337.html` on Windows and Linux. It opens the default browser and has a plain icon |

### Shortcut address

The default address is `http://localhost:8787`. The dialog starts with the address you are using now. You can change it for the downloaded file. The browser's own install, Dock, and Home Screen commands always use the page that is open, so open NerdGram at the address you want first. After you change the host or port, create the shortcut again.

`localhost` means the device you are on. A phone needs the network address of the computer that runs NerdGram, and that computer has to accept it. See [Host](configuration.md).

A Dock app from Safari and an iPhone or iPad Home Screen icon keep their own browser settings. Appearance and other choices saved in the browser start at their defaults there. Diagrams are on the server, so they are the same.

NerdGram adds no service worker and keeps no offline copy.

## Date and time format

### Choices

**Date and time format** on the settings page (`/settings#date-time`) is **Browser default**, **24-hour**, **12-hour**, or **ISO**. Browser default is the default. It is this browser's own date and time, from `toLocaleString`, in this browser's time zone. **24-hour** looks like `29 Nov 2026, 14:05`. **12-hour** looks like `Nov 29, 2026, 2:05 PM`. **ISO** looks like `2026-11-29 14:05`. Every choice uses this browser's time zone. The choice is saved in this browser. It is not an account, and it is not stored on the server. There is no environment variable for it. Changing it updates the times already on screen. A reload is not required.

### Where the format is used

History, Compare, trash, Diagram health's last checked line, Git sync's last sync, an automation token's created and last used times, the syntax reference's last sync, and an editor lock from another instance all use that choice. A large-diagram count, such as the render wait and the import note, uses this browser's number format. The server keeps a lock time as an ISO timestamp in `acquiredAt`. The lock error names the instance and does not include a clock time. `nerdgram` prints that same sentence. The time stays in the lock details, and the editor formats it.

## Storage

The thin bar at the bottom of the sidebar shows how large the library is and how much room its disk has left. Each document type has its own color in it, and gray is what NerdGram keeps. When the disk is 90% used it says **Nearly full**, and under 200 MB free it says **Low on space**.

Select it to open **Storage** (`/storage`). It is also in Commands, and in **Settings** under **Data folder**. The numbers are read when a page with the sidebar opens and when the library changes. There is no timer. When measuring is slow, as it can be for a large library on a network share, the last answer is kept for up to five minutes. **Measure again** always reads the folder.

### What the numbers mean

- **The disk** is the disk that holds the library folder: its size, what is used, and what is free, with this library as one part of it. **Kept back by the system** is room that is free but that NerdGram may not use.
- **The file system** is named beside it, such as ext4, APFS, NTFS, or SMB. A network share says so and names the server and the share. A user name or password in the mount is never shown. For a mapped Windows drive the name is **Network drive**, because Windows does not say which protocol it uses. For a share, the numbers are the ones the server gives this computer, which can be a quota.
- **In Docker**, the numbers are what the container sees. A folder mounted from the computer shows that computer's disk. With Docker Desktop, a volume is on the disk of its virtual machine. A folder inside the container is named as one that is lost with it.
- **This library** counts the files in the library folder. **Your documents by type** has each document type with its number of files, size, and share. **Data beside diagrams** is the file a generated diagram was made from. **What NerdGram keeps for them** is version history, Trash, cached previews, the Git sync copy, and settings and templates.
- **Git sync repository** is there only while Git sync is on. It splits the copy on this computer into files and Git history. **Size on GitHub** is asked from GitHub when the page opens. GitHub works it out now and then, so it can be old. Another Git server does not report a size.
- **Backups** adds up the backups in the backup folder, and says when they are on the same disk as the library.
- **Largest documents** opens the largest files in their editor.

Sizes are file sizes, and 1 KB is 1,024 bytes. A disk stores files in whole blocks, so many small files take more room than their sizes add up to. Links are not followed. Hidden folders that NerdGram did not make, such as the snapshots on a NAS, are not counted as the library.

### Clean up

None of these changes a document, and each one says what it frees and asks first.

- **Empty trash** deletes everything in Trash for good.
- **Clear previews** deletes the cached card pictures. NerdGram draws each one again when its card is shown.
- **Thin out** deletes earlier saves from version history, beyond the newest 50, 25, 10, or 5 of each document. The number to keep is shown when there are earlier saves. Named versions always stay. A document that is open in any window is left alone. Without this, NerdGram keeps the newest 100.

They are off when NerdGram cannot write to the library folder. They still work when the disk is full.

## Diagram checks

### Diagram health page

**Diagram health** (`/health`) is the library-wide check. It covers every document type: diagrams, cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages. Its link is under **Tools** in the sidebar, after Config explorer.

The page header is **About**, **Docs**, **Commands**, **Back to dashboard**, and **Rule settings**. The page uses the same sidebar width and divider as the dashboard, so the findings use the rest of the window.

Opening the dashboard does not run the library-wide check. The page runs it when you open it, and **Check again** runs it again. Before the first check the page says **Not checked yet**. When nothing is wrong it says **Everything looks good**.

A summary strip shows how many files were checked, and the error, warning, unreadable, and muted counts, plus when the library was last checked. That time uses [Date and time format](#date-and-time-format). Filters narrow the list by severity, by type, by folder, and by name.

Findings are grouped by file, and each group names its type.

- A diagram finding gives the line, and the link opens the editor on that line.
- A document finding gives the part of the document, such as **Schedule** or **Devices**, and the link opens the editor on that row. See [Document checks](#document-checks).
- Groups collapse. **Expand all** and **Collapse all** use the same control as the folder tree.
- A click that names a diagram that is not in this library is a warning, with a hint to use **Link to diagram** or **Repair links**.
- **Repair links** is there when a diagram link is broken.
- Files that could not be read are listed in plain words.
- Muted files are named without repeating the warning text.

**Rule settings** opens `/settings#diagram-checks`, which is only the on/off switches for the diagram warning rules. They do not change document checks. Those switches stay in this browser. The sidebar link for them is **Check rules**, so it is not the results page.

### Document checks

Diagram health runs the same checks on a tool document that its editor shows under the table, so the two always agree. All of them are warnings. Only one stops a save in the editor: two subnets that overlap in an IP and VLAN plan, until the overlap is allowed.

| Document | What is checked |
| --- | --- |
| Cable map | A Cable ID on more than one run, a port used twice, port numbers that cannot be right, fiber cables and strands that are not on the map or are past the cable's count, splices, a linked rack elevation that is missing, a device or port that is not on the linked rack, and a circuit that is in no inventory |
| Circuit inventory | A blank or repeated circuit ID, dates that cannot be read, a contract term that has ended or is close, and a circuit whose ends do not match the cable maps and IP plans that use it |
| Change runbook | A blank change number, a missing backout plan, justification, Rollback step, or Validation step, a step with no task, times and durations that cannot be read, a planned end before its start, and steps that take longer than the planned window |
| Rack elevation | Devices that overlap or do not fit, space, weight, power, and port problems, a serial number, asset tag, or management address on more than one device, a management address that is not valid, and ports and addresses that disagree with linked cable maps and IP plans |
| IP and VLAN plan | Overlapping or invalid subnets, gateways, DHCP ranges, VLANs, and host addresses, and a linked rack elevation that is missing or disagrees with the plan |
| Site package | A linked document that is missing or cannot be read, a document with no included rows, and a picked row that is gone |

A document file that is not valid JSON, or is not the kind its name says, is an **error**. Its dashboard card gets the same red count and border as a diagram with an error.

### Check cache

The check keeps a memory cache. A second pass over an unchanged library does not re-read or re-parse the files. Editing one diagram parses that diagram again. Renaming or deleting a diagram updates broken-link findings from the click targets already parsed. An edit made outside the app, in a file manager or `git pull`, is seen on the next full check, and on the check that runs when the server starts, because the file's size or modification time changed. The cache is discarded when the process stops. It is not written under `.meta`. `GET /api/diagram-lint` returns `checked`, `relinted`, `durationMs`, and `cachedAt` for the diagrams, and the same kind of result for the other document types under `documents`.

Tool documents have their own cache. A document is read again when it changes, or when a document it is checked against changes, such as the cable maps for a circuit inventory.

`relinted` is how many files were parsed on that pass. A diagram that links an IP plan, cable map, or circuit inventory is checked against it again when that document is saved, renamed, moved, trashed, or changed outside the app, without parsing the diagram again. The cache notices from the document's size and modification time. Circuit term warnings are worked out again when the day changes, so a result from an earlier day never hides one. `GET /api/diagram-lint/summary` is what the dashboard reads. When diagrams were saved, renamed, moved, or deleted in NerdGram, that request re-parses only those files and patches the last result. It does not parse the rest of the library.

### Problem-count badge

The problem-count badge on **Diagram health** does not run a library-wide check. It reads `GET /api/diagram-lint/summary`. Mute, unmute, and other edits show up on the next read, including after a reload, without opening Diagram health. If no check has run since the server started, or a check found nothing, the link is just **Diagram health**. After a check that found problems, it shows that number, such as **Diagram health (3)**. The number is how many diagrams and documents are in that list. It appears and disappears as that number changes, and the row stays one line. The accessible name is **Diagram health** when there is no count, and **Diagram health, 3 issues** when there is one.

### The open diagram

The code pane still checks the diagram you are editing. That check is not the library-wide pass.

### Mute warnings

**Mute warnings** on the problems list under the code pane hides that diagram's warnings. **Unmute** puts them back. The switch is there when the diagram has warnings, or when warnings are already muted. While they are muted, the editor shows **Warnings muted** and **Unmute**, and it does not show a warning count or warning marks in the code. The dashboard counts and the Diagram health badge drop that diagram's warnings. `nerdgram lint`, `POST /api/lint`, and `GET /api/diagram-lint` omit them too. Other diagrams are unchanged. Errors are never muted.

A muted diagram that gains a parse error still shows that error, and it still appears in Diagram health for the error. The open checks panel and Diagram health can say how many files have muted warnings and name them. They do not repeat the warning text.

Cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages have the same switch, on the warnings of the document. It covers every check in that document. It is saved in the document as `"warningsMuted": true`, so it travels with the file. **Undo** takes it back. A read-only document and Present do not show the button.

In a diagram the mute is a Mermaid comment, so the rendered picture does not change:

```text
%% nerdgram: warnings=muted
```

The editor writes that line near the top of the file, after the YAML front matter when the file has a header, and saves it like any other edit. Undo, history, and Git sync see it. Deleting the line unmutes. A rename or a move keeps the line because it is in the file. The mute is the whole diagram. It is not one warning, and it is not every diagram.

### Checks while you type

The code pane checks the diagram while you type. The check waits about **400 ms** after the last key so a large file does not lag. Mermaid's parser supplies the syntax error, including the line and column. Each problem shows that place once, as **Line N, column M:**. A broken settings block is only that one error. It says **Settings error** in the editor banner, the preview, the problems list, Diagram health, Diagram info, and Present. The tooltip names the settings block (front matter) and includes the parser message, the line, and the column. It is not also reported as invalid Mermaid. The other checks are warnings.

They do not block the preview or autosave. A warning is a gutter mark and a row in the problems list under the code. Click a row to jump to that line. `nerdgram lint` runs the same checks on a file, or on the workspace when you point it at a running server. A Mermaid syntax error is reported as an error, with the line and column, and the command exits non-zero. `POST /api/lint` and `POST /api/v1/lint` do the same for one diagram. `GET /api/diagram-lint` and `GET /api/v1/lint` run the checks on the workspace.

### Quick fixes

The problems list can also offer a fix. **Rename** gives a duplicate id, or a class defined again with a different label, a new name. **Remove unused class** deletes a `classDef` nothing uses. **Create class** inserts a `classDef` for a name you already applied. **Declare class** and **Declare entity** insert the missing name. **Remove duplicate attribute** deletes the extra attribute line. **Remove duplicate** and **Remove empty node** delete a repeated or blank mindmap node, or a repeated or blank timeline event, when that line has no children.

**Jump to definition** moves the cursor to the first definition of a duplicate id or class. Each of those can be undone with Ctrl+Z (Cmd+Z on a Mac). **Repair links** on a broken diagram link opens a preview of the rewrites. Confirming it saves the diagrams. Nothing is written before that confirmation.

### Warning rules

Turn a warning off under **Check rules** on the settings page (`/settings#diagram-checks`). The sidebar has one **Settings** link to `/settings`. The page's own links still jump to each card. The switches are saved in this browser. A diagram Mermaid cannot parse is always marked. **Repair links** stays disabled when no renamed diagram matches a broken link.

| Rule | What it warns about |
| --- | --- |
| Duplicate ids | The same id is defined again with a different label. Flowcharts, sequence diagrams, and state diagrams. |
| Unconnected nodes | A flowchart node is defined but never used in a connection. A single node with no connections is left alone. Text written inside a link, as in `A -- text --> B`, `A == text ==> B`, `A -. text .-> B`, or `A -. text .- B`, is the link's label, not a node. |
| Unlabeled endpoints | A connection names a node that was never given a label. That is usually a typo. These are not that warning: a link to a subgraph id (`subgraph ID`, `subgraph ID["Label"]`, `subgraph "Title only"`, or a subgraph inside another); a flowchart that mostly uses bare ids, such as `A --> B`, including when one extra node has a label; a dotted `-.->` link. A case-only mismatch, such as `SouthBound` against `Southbound`, still warns, and the message names the closest id when there is one. |
| Unused classes | A `classDef` is never applied with `class` or `:::`. `classDef default` is treated as used. |
| Undefined classes | A `class` or `:::` name has no `classDef`. |
| Front matter | The YAML header cannot be parsed, or a theme, look, layout, curve, ELK placement, title, description, or tag list is not one the file format accepts. `look: neo` and a `themeCSS` value also warn, because Mermaid 13 no longer draws either. |
| Broken diagram links | A `click` target that points at a workspace diagram (`nerdgram:`, `diagram:`, or a relative `.mmd` path) is missing, or the path leaves the workspace. Web links are not checked. |
| Duplicate classes | The same class name is defined again with a different label. Repeating `class Animal` to add members is left alone. |
| Undeclared classes | A class diagram relationship names a class that was never declared with `class` or a member line. A diagram that only uses relationships, with no `class` statement and no member line, is left alone. |
| Duplicate attributes | An entity lists the same attribute name more than once. The same name on two entities is left alone. |
| Undeclared entities | An ER relationship names an entity that was never declared with an attribute block or a bare entity line. A diagram that only uses relationships is left alone. |
| Missing task ids | A Gantt task uses `after` or `until` with an id that no task defines. An id defined later in the file still counts. |
| Invalid dates | A Gantt date does not match the diagram's `dateFormat`, or is not a real calendar date. Durations such as `3d`, and `excludes weekends`, are left alone. A `dateFormat` this check does not understand is left alone. |
| Duplicate siblings | A mindmap repeats a label under the same parent, or a timeline repeats an event in one period. The same label under a different parent, or the same event in a different period, is left alone. |
| Empty nodes | A mindmap node or a timeline event has no text. An icon line (`::icon(...)`) is not a node. |
| Missing linked documents | An IP plan, cable map, circuit inventory, or rack elevation that the diagram links is not in the library, or the path is not that kind of document. See [Linked-data checks](#linked-data-checks). |
| Unknown cables | A link carries a `cable:` tag that no linked cable map defines. |
| Unknown circuits | A link carries a `circuit:` tag that no linked circuit inventory defines. |
| Circuit terms | A tagged circuit's term ends within its inventory's warning window (90 days), or has ended. A disconnected circuit is left alone. |
| Unknown devices | A node carries a `device:` tag that no linked rack elevation lists. |
| Unknown VLANs | A `vlan:` tag names a VLAN that no linked IP plan defines. |
| Unknown subnets | A `subnet:` tag names a prefix that no linked IP plan defines. |

### Linked-data checks

A diagram that links an [IP and VLAN plan](#link-a-diagram-to-an-ip-plan), a [cable map](#link-a-diagram-to-a-cable-map), a [circuit inventory](#link-a-diagram-to-a-circuit-inventory), or a [rack elevation](#link-a-diagram-to-a-rack-elevation) is checked against those documents, the same checks the [linked data panel](#linked-data-panel) shows. They are the last seven rows of the table above. Each one is a warning on the line that carries the value: the tag line for a tag, and the front matter line for a linked file. They never block a save.

- **Diagram health**, its sidebar badge, and the dashboard card badges count them, so a diagram nobody opens still shows an expired circuit or a cable that was taken out of the map.
- In the editor they are rows in the problems list under the code, as well as checks in the linked data panel. [Mute warnings](#mute-warnings) mutes them with the diagram's other warnings. They have no gutter mark in the code.
- `nerdgram lint` through a server, `GET /api/v1/lint`, `POST /api/v1/lint`, `POST /api/lint`, and the MCP `nerdgram_lint` tool report them. A `.mmd` file on disk that `nerdgram lint` checks without a server has no library to read, so it skips them.
- A diagram that links nothing gets none of them, even when it has `vlan:`, `subnet:`, `cable:`, `circuit:`, or `device:` tags.
- Unknown IDs and values are only reported once every linked document of that kind has been read. A linked file that cannot be read for another reason, such as a permission error, holds those checks back rather than calling every ID unknown.
- The **Check rules** switches turn each rule off in this browser's editor, like any other rule.

### Cards and badges

**Diagram health** is that list for the whole library. It is not a box on the dashboard.

A thumbnail whose file could not be read still shows **Can't read file**, with the reason and **Retry**. A thumbnail whose diagram cannot be drawn shows a **Parse error** badge, and the card border is the same red as that badge. A diagram that still draws, but has error-level check problems, shows a red error count and the same red border. Warnings that are not muted show a yellow pill, such as **3 warnings**, and a yellow border. The yellow is the warning color already used for checks, and the pill text is dark in the light theme and the dark theme. Muted warnings add no pill and no yellow border. An error hides the warning pill.

The card reads the workspace check summary, the same one Diagram health and its sidebar badge use. Opening the dashboard re-checks only diagrams that changed in NerdGram, so a mute or unmute updates the yellow pill without a library-wide check. A folder, a search result, and a list row use the same treatment. So do the cards of every tool document, on the dashboard and on each tool's start screen.

A header that cannot be parsed shows **Settings error** on the grid and in the list, with that same red border. Hovering the pill says the settings block at the top of the file (front matter) has an error, and it includes the line when the file has one. It does not say **Parse error**. **Parse error** stays the badge when Mermaid cannot draw the diagram, on the card and in the list. A syntax error is not shown as a count such as **1 error**. When the header is the only problem and the diagram body can still be drawn, the thumbnail draws the body and leaves the broken header out, so the card is not left on Preview unavailable.

One unreadable diagram does not stop the server, the dashboard, search, sync, or link checks. The log names that file in one line, and those walks skip it. The diagram list, the tag list, and **Repair links** name it as unreadable and still return the rest. Opening the file itself, or asking for its thumbnail, still reports the error.

![Diagram health lists findings for the library, with a summary strip and filters.](images/diagram-health.png)

## Who's editing

**Who's editing** is in the sidebar. It lists every diagram and cable map that is open in this library. Each row names the file, the instance, that instance's release, when the lock was taken, and whether the lock looks stale. A lock written by 3.2.10 or earlier has no release and shows **Older release**. Every install on a shared folder must run the same release. See [Upgrade a shared data folder](upgrading.md#upgrade-a-shared-data-folder). A row for this computer uses that instance's name, the same as every other row, and the current tab is not marked. A cable map opens in Cable map. On one computer the list is that copy's open edits. When several instances share the library, the same list shows the other instances too. It reads the lock files that are already there. It does not take a lock, break a lock, or add accounts. The page refreshes when you open it and about every 15 seconds. Closing the editor removes that row.

## Config explorer

**Config explorer** is under **Tools** in the sidebar, after Cable map, and it is also in the command palette. Paste a Cisco IOS, IOS-XE, or NX-OS configuration, an Arista EOS configuration, or a Junos configuration in braces or `set` form. Nothing in the paste is saved, uploaded, or written into a diagram. It stays in this browser.

**Platform** starts on Auto-detect and can be set to Cisco IOS, Cisco NX-OS, Arista EOS, Junos, or Junos set. Auto-detect treats an EOS `! device: NAME (MODEL, EOS-x.y)` header, before the first command, as EOS on its own. The same is true of these commands:

- `management api http-commands`
- `daemon TerminAttr`
- `service routing protocols model`
- `transceiver qsfp default-mode`
- `vrf instance`
- `peer group`
- `ip routing vrf`
- `interface EthernetN` with `switchport`

A banner, a description, or a comment after the configuration that only mentions EOS stays IOS or NX-OS. A synthetic EOS spine and leaf sample is `docs/samples/configs/eos-spine-leaf.cfg`.

NerdGram draws the paste as a collapsible map. Interfaces, routing, ACLs, route policy, QoS, VLANs, and management commands are grouped. **Expand all**, **Collapse all**, a level control, **Fit**, and zoom use the same buttons as the rest of the app. Search keeps the matching branch and the groups above it. Click a node to read its lines.

The map pane moves on its own, apart from the page. The mouse wheel or a trackpad pinch zooms the map at the pointer, and a drag pans it. The page does not scroll or zoom. The map has no scroll bars. Drag it to reach a branch past the edge. Click a circle to open or close a branch. Opening a branch keeps your zoom and position, so a large branch runs past the edge of the pane instead of shrinking the whole tree to fit. **Fit** brings the whole tree back into view. The map refits by itself when the window or the split between the panes changes size, until you zoom, pan, or open a branch. A node with many lines scrolls inside the lines pane, and the map pane keeps its size.

A large configuration takes a few seconds. While it is read, a dialog shows the step, how much of the file is done, and **Cancel**, which leaves the page as it was. The last step draws the map, and that has no percentage because the browser does it in one piece. A 4 MB file, about 160,000 lines, works.

**Export SVG**, **Export HTML**, and a copy of the shown lines use the masked text. A file that is not one of those configurations shows a message and does not draw a map. **Export SVG** and **Export HTML** save the current map with no link to a CDN. Every colour is written into the file, with no `var(--…)` left, so lines, text, and open circles look the same outside the app. The Markmap engine is bundled with the app, the same way Mermaid is, so the page works offline. The colours follow the active theme, including a live switch between light and dark.

![Config explorer with an Arista EOS paste. The map and the line panel hide the password and say Secret hidden.](images/config-explorer.png)

**References** on the same page switches the map from the stanza tree to a policy reference tree. **Uses** shows what an interface, neighbor, or protocol uses, and what those objects use in turn. **Used by** shows the other direction. A missing object is named and not defined. An orphaned object is defined and never used. `class-default` and route targets are left out of those lists. IOS and NX-OS follow ACLs, route maps, prefix lists, communities, peer groups, service policies, NAT, SNMP, and VRFs, including `vrf member` and `vrf forwarding`.

EOS adds `vrf instance`, `peer group`, management access groups, interface NAT, VLAN ranges, and route maps on BGP and IS-IS. Junos follows policy statements, prefix lists, firewall filters, and import or export on BGP, OSPF, OSPFv3, and IS-IS. The paste is still not saved.

### Present the map

**Present**, after **Zoom out**, shows the map full screen. It opens with the same branches open as the page. The map stays interactive: the wheel zooms, a drag pans, and a click on a circle opens or closes a branch. A click on a node selects it on the page, so its lines are shown when you leave. The control bar has zoom out, zoom in, **Fit**, **Expand all**, **Collapse all**, **Title**, and **Exit**. **Full screen** shows when the browser did not enter full screen. **Exit**, **Esc**, or leaving full screen returns to the page. Present follows Appearance, light or dark, the same as cable map Present. **Check against IP plan** has no map, so it has no **Present**. The paste is still not saved.

### Check against an IP plan

**Check against IP plan**, after **References**, compares the paste with one [IP and VLAN plan](#ip-and-vlan-plans) in the library. The first time, it opens the same plan list as **Add from IP plan**: type to find a plan, use the arrow keys, and choose **Check**. With one plan in the library, that plan is checked without asking. **Change plan** picks another. The plan is only read, and it is read again when the window regains focus, so an edit made in another tab is checked. The comparison runs in this page. The configuration is not sent to the server.

A script or an agent can run the same check with `nerdgram check-config` in the [CLI](cli.md), `POST /api/v1/ipplans/check-config` in the [automation API](api.md), or `nerdgram_ipplan_check_config` in [MCP](mcp.md). Those send the text to your NerdGram server, which does not save or log it.

The check reads interface addresses written as `ip address 10.1.1.1 255.255.255.0` or `ip address 10.1.1.1/24`, VRFs from `vrf forwarding`, `ip vrf forwarding`, `vrf member`, and EOS `vrf NAME`, and VLANs from `vlan` stanzas and their `name`, `switchport access vlan`, `switchport trunk native vlan`, `switchport trunk allowed vlan` (with `add`), and `interface VlanN`. Junos reads `family inet` and `family inet6` unit addresses as `ge-0/0/0.0`, `vlans` with `vlan-id` and `l3-interface`, VLAN `members` by name, ID, or range, `native-vlan-id`, and the interfaces of each `routing-instances` entry, in braces or `set` form. Secondary addresses are skipped.

It lists:

- an interface address in no subnet of the plan
- a prefix length that differs from the plan subnet's
- an SVI or IRB address that is not the plan subnet's gateway, when the plan names one
- a subnet in a different VRF from the plan, where a VRF named `default` or `global` is the global table
- an address used on two interfaces in the same VRF
- a VLAN that is not in the plan: defined, an access or native VLAN, an SVI, or allowed on a trunk
- a VLAN name that differs from the plan, with case ignored

VLAN 1 and VLANs 1002 to 1005 are not listed when the plan leaves them out. A trunk range of 256 VLANs or more, such as `1-4094`, means every VLAN and is not listed one by one. Each finding shows its line. **Line N** selects that line in the **Configuration** box. If the paste changed after the check read it, choose **Show map** first. **Open in IP plan** opens the plan on its **Subnets** or **VLANs** tab. A finding names interfaces, addresses, VLANs, and VRFs only, so no other configuration text, such as a secret, is shown.

### Masking rules

Passwords, secrets, keys, and SNMP communities are masked before they are drawn. The panel says **Secret hidden**. Masking looks for those command words and then hides the value. A type digit such as `5` or `7` stays visible, as in `secret 5 ••••`. `encryption vlan ... key 1 transmit-key size 128bit` hides the PSK and keeps the key id, `transmit-key`, and the size.

These stay as written:

- A description, including `interface ... description` on the same line
- A name, a remark, a banner, and a comment
- An SSH public key, `key-hash ssh-rsa`, `crypto key generate`, a `key chain` name, and a bare `key` id

A name that only contains the word description is still masked when a secret follows it. The same pass also hides:

- Both passwords on an SNMP user line, for every privacy cipher
- The community on `snmp-server host`, whether it uses traps, informs, version, `vrf`, `use-vrf`, `source-interface`, or a plain community. The name after `vrf`, `use-vrf`, and `source-interface` stays visible, and so does `udp-port` and its port
- An NTP authentication key after md5, sha, sha1, sha2, sha256, sha384, sha512, hmac-sha1, hmac-sha2-256, hmac-sha2-384, hmac-sha2-512, aes-cmac, cmac, cmac-aes-128, or cmac-aes-256
- A RADIUS or TACACS `key`
- `security wpa psk set-key`
- `standby authentication`
- Both keys on an OSPFv3 IPsec line
- A Junos `firewall-user password`, `password-hash`, and `plain-text-password-value`

A Junos brace block on one line, such as `system { host-name x; }`, is the same tree as the multi-line form.

The hidden token is the one in the secret slot, after the algorithm, cipher, key length, and type digit are read. A password is still hidden when that token is a keyword, a cipher name, a key length, or a type word, such as `read`, `256`, `type`, or `localizedkey`. The word `localized` in front of a password stays visible, and so does a trailing `localizedkey` after both SNMP passwords. On an SNMP group, `priv read`, `priv write`, `priv notify`, `priv access`, and `priv context` stay visible, along with the view name. `key-chain` names, a bare key-chain id, `spi` numbers, and `timeout`, `udp-port`, and `vrf` stay visible.

A line that starts as a secret command but is not in the usual order still hides the trailing value. `auth sha 7 KEY`, `standby 1 authentication text 7 KEY`, and `security wpa psk KEY` hide `KEY` and keep the type digit when one is present. Junos `value` introduces the NTP key whether it comes before or after `type`, including a line with no `type`. On IOS, NX-OS, and EOS, `ntp authentication-key 1 md5 value 7` hides `value` and keeps `7`. `ntp authentication-key 1 hmac-sha1 sha1 7` hides the key `sha1` and keeps `7`. `ntp authentication-key 1 aes-cmac` hides the key after `aes-cmac`.

Junos `type cmac value` hides the key after `value`, including when that key is the word `value`. A Junos `type <algo> value` with no semicolon hides the key on the next line, and a block comment before that key stays visible while the key is hidden. A semicolon ends that statement, and a `{` opens a block, so the next line stays as written. A trailing `value` with nothing after it is the key. The word `value` after `authentication-key`, with no `type`, is the key. A `password`, `secret`, `pre-shared-key`, or `community` line that opens a block does not hide the first line inside it. MACsec `cak` hides the key only on a `cak` or `pre-shared-key cak` command, and `ckn` stays visible.

An all-digit IKE key after `ascii-text` or `hexadecimal` is hidden. A number after `trusted-key`, `ntp … key`, a key-chain `key`, or `authentication-key N` stays visible. On IOS, NX-OS, and EOS the word `type` or `value` after the NTP algorithm is the key, including when a comment follows it.

The Config explorer map follows the window, and a large paste does not log a relative-length error. Labels are drawn as SVG text, so a label is never read as Markdown or HTML. A block comment before a community or a password does not leave that secret visible. A quoted secret keeps its quotes and hides the whole value, including one that contains an escaped quote. `standby 1 authentication md5 key-string 5 KEY` and `vrrp 1 authentication text key-string KEY` hide `KEY`. A `key-string` in the secret slot, and a Junos `authentication-key type`, hide the token after them.

A description that contains `secret`, `password`, `key`, or `key-string` hides the next word, even when the rest of the line is a sentence. `my secret life` hides `life`, because that is the same shape as the command `secret VALUE`, and the next word may be a real password. A description with no secret word stays as written. So does `secret-lab`, and a line that ends on `key` with no value after it.

## Cable maps

**Cable map** is the first entry under **Tools**, and **Cable map** is in the command palette. It is a schedule for a cable plant, not a Mermaid diagram. A map is a `.cablemap.json` file in the library. Opening, saving, searching, bookmarking, and trash use that file. A `.mmd` file is never rewritten, moved, or deleted by this tool. The same library folder is what [Mode A and Mode B](team-use.md) share, so a saved map is there for every instance on that folder. [Git sync](github-sync.md#tool-documents) copies `.cablemap.json` files when you include tool documents.

### Start screen

The start screen offers **Generate from data**, **Start a cable schedule** (an empty grid), and the maps already in the library. While the library is loading, the page says **Loading cable maps…** and does not say the library is empty. A failed load, and a failed rename, move, duplicate, bookmark, or share, is a dismissible banner at the top. Rename, move, and trash show a toast with **Undo**. Duplicate and bookmark do not, the same as on the dashboard. Dragging a cable map card onto a folder in the left pane, including Root, moves it the same way as **Move to folder** and shows that toast with **Undo**. A folder highlights while the card is over it. If that folder already has a cable map of the same name, nothing moves and the red banner says to use **Move to folder** to keep both. That message appears when the card is released on the folder. Releasing the card outside a folder shows nothing. Dropping the card on the folder it is already in does nothing. Cable map templates live in **Template gallery** under **Cable maps**; choosing one opens it in the cable editor, writing the `.cablemap.json` file right away. It does not create a `.mmd` file. Those maps use the same cards as the dashboard: a short preview, the file name, and when the file was updated. **Grid** and **List** sit at the right of the search row, next to the same **Auto-refresh** control the dashboard uses. That choice is one setting for both screens. **Filter by tag** works the same way, and the maps are grouped into collapsible tag sections with **Expand all** and **Collapse all**. A map with several tags is listed in each of those sections. Maps with no tags are in **Untagged**, last. An empty library says to generate one from data, start a cable schedule, or browse templates, and **templates** opens the Cable maps section of the gallery. A library with no tags says **No tags in this folder**. Search on that page matches the name, the path, tags, and cable IDs. **Names only** in the left pane limits that search to the file name and path. The search field matches the tag filter's height, radius, and focus ring, and it still searches cable maps only. The Diagram health count in the left pane is the same count the dashboard uses, including on Config explorer and Who's editing. The dashboard keeps cable maps in their own collapsible section, with the same heading, cards, and grid and list toggle as diagrams. Grid cards keep the preview. List rows do not, so they line up with diagram rows. They are not mixed into the diagram grid. An empty folder says none are here yet and links to the Cable maps templates in the gallery. Rename, move, duplicate, bookmark, Present, and Share use the same actions as a diagram card. **Share** downloads one offline HTML file for that cable map. A large map's preview is a short summary, not one line per run. Recent and Bookmarks open a map in the cable editor when the path ends in `.cablemap.json`.

A folder card, including an empty folder, counts cable maps with the diagrams (`0 diagrams · 1 cable map`, or `2 diagrams · 1 cable map`). That count is on the folder card and in the sidebar on every page. A cable card uses the file name, and the preview picture uses that same name. The preview follows the light and dark theme on the dashboard, the cable start screen, and Recent. Bookmarks show a themed icon. Print and a shared HTML file stay paper-white. A cable card does not add a folder line, in a folder or at the workspace root, the same way a diagram card does not. On the dashboard, Folders comes first, then Diagrams, then Cable maps. Search results list Diagrams, then Cable maps, each under that same collapsible heading. Search that finds only cable maps counts those matches, and **Names only** limits cable maps to the file name and path. A stored document name is not part of that search. A file name match is labeled File name. The matching file name, path, tag, or cable ID is shown on the card. **Trash** in the cable map sidebar opens the dashboard trash. Move to trash on a card says you can restore it later. The dashboard command palette says Search, the same label as the sidebar search box. A stored document name that does not match the file is not a second line, the same way an untitled diagram is only the file name. Closing Present removes `?present=1`, so a reload stays in the editor. A rename that types `.mmd` is refused.

**Generate from data** uses the same step shape as diagram From data: one heading, then the intro, then source, paste, and review. A dismissible note says the schedule reflects the pasted data. It does not change the diagram source list. The library sidebar stays on this page. The cabling sources are:

- **Cable labels.** A TIA-606 style label such as `B1-F2-IDF3-R02-PP1-14`, with a pattern you can change. A line that does not match is kept as a label and called out.
- **CDP or LLDP plus descriptions.** `show cdp neighbors detail` or `show lldp neighbors detail`, plus optional `show interfaces description` lines such as `PP2-14 to IDF3`. The result is a draft.
- **NetBox cable export.** A cables JSON list, a `results` list, a CSV with `termination_a` and `termination_b`, or a cable trace whose JSON has a `trace` or `path` list of hops. A hop is a termination, a cable, and the next termination. A NetBox 3.3 hop is a list of near ends, a cable or null, and a list of far ends. Each pair becomes a row. Length and colour are kept when the cable has them. `smf` is single-mode fiber with an LC connector.
- **Cable schedule CSV.** A spreadsheet paste with a column map. The export CSV uses the same columns, so a round trip keeps the rows.

An empty paste, a file that is not the chosen format, and a partial read each stay on the review step with a message. Rows that could be read open in the schedule. Nothing is saved until you save there. The grid is the source of truth.

The schedule columns are the cable ID, source and destination building, floor, room, rack, RU, panel, and port, the outlet, media, connector, pairs, length, jacket, color, pathway, status, test result, test date, notes, trunk, strand, and circuit. Columns can be hidden. The **Circuit** cell suggests the circuit IDs from every [circuit inventory](#circuit-inventories) in the library, the same way a strand's Circuit cell does. You can still type any text. A run whose circuit an inventory lists shows **Open in circuit inventory** under the cell. The schedule warns about a run whose circuit is not in any circuit inventory, such as **C-12 carries LOCAL-9, which is not in any circuit inventory.** IDs match with case and outer spaces ignored. That check is off while the library has no circuit inventory, and it never blocks a save. A blank Circuit is left out of the file, so a map with no run circuits saves exactly as before. CSV import reads a `Circuit` or `Circuit ID` column. The grid supports arrow keys, a spreadsheet paste, fill down, a series fill such as ports 1 to 48, duplicate, bulk edit, a column heading that sorts, filter, and grouping by room, rack, or panel. Fill down with no extra rows selected fills from the active cell through the rest of the visible column.

A paste while the grid is sorted, grouped, or filtered lands in that visible order. A quote that is opened and not closed is an error, and those rows are not merged in. Rooms, racks, panels, and ports already in the map are suggested as you type. **Generate labels** fills the cable ID from the pattern. A port used twice, a port past the panel size, a missing end, or copper with a fiber connector is a warning. Save is still allowed. **Fiber trunk** adds one row per strand between two panels.

The open map uses the same full-bleed editor as a diagram: no sidebar, and a header with the folder breadcrumb, the status pill, **Back to cable map**, **More**, and **Export**. **Back to cable map** opens the cable map start screen. The logo returns to the map's folder, or to that start screen when the map is at the workspace root. Editing a template says **Back to gallery** instead, and the logo returns to the gallery. History and Bookmark are in **More**. CSV, JSON, Mermaid, SVG, PNG, PDF, Print, and Labels are in **Export**. A picture view can also export JPG and a transparent PNG. The transparent file is named `name-transparent.png` and does not paint a page background. Present can rotate a picture, and a narrow window puts those extra controls in More. The schedule in Present uses the screen height. The Cable ID column stays as wide as it is in the editor, and the title sits above the schedule, inset from the edge. CSV, JSON, PDF, labels, Mermaid, and the picture files all download under the file name. Reloading does not heartbeat a lock this window already released. **Present** (F5 or Ctrl+Shift+Enter, unless a field is focused) is read-only. The schedule hides its edit toolbar. Hierarchy Present fills the screen. Fit keeps the whole tree on screen and centered, including after a quarter turn. Rotate turns that tree, the same way it turns the other pictures. Connection and Hierarchy Present draw with the light surface, so dark-theme labels, leaf dots, and branch rings stay readable. A picture view uses the diagram presentation bar: zoom, Fit, and Title. The breadcrumb file name renames the `.cablemap.json` file and keeps the edit lock. Typing `.mmd` is refused. The name stored in the file is saved with that rename, so there is no second Name field. A file that cannot be read shows **Can't read file**, with the file name and **Retry**.

A new map writes `.cablemap.json` to disk right away, in the folder you pick, with a free name such as `Cable map` or `Cable map 2`. After that, the editor saves on its own, about **500 ms** after a change, the same wait the diagram editor uses. Typing in a schedule cell is kept until you leave the cell or press Enter, so a save is not started on every key. A save that runs while the cell still has focus leaves that cell in place, and the next keys stay. Adding, deleting, filling, or changing columns uses that same wait, and a burst of those edits becomes one save. The status pill stays hidden until the first edit. It then shows **Saving…** while that wait is running, and **Saved to disk**, **Save failed**, **Autosave paused**, or **Read-only** after that. Closing the tab, or leaving the page, flushes a pending save, and does not ask when the open cell already matches the saved file. Autosave does not run while the map is read-only, while another session holds the lock, or while the document is not valid cable-map JSON. The server still checks the file.

### Views

**Connection view** draws rooms and the runs in Mermaid, using the light or dark theme. A panel or device that several runs share is one node, keyed by building, room, rack, and panel or outlet. **Trace a cable** follows a cable ID or a port from end to end, including the next run that starts on that port and a trunk strand. **Rack and panel** draws the full panel. Unused ports stay dimmed, and an outlet with no panel is drawn. Ports are colored by status. Click or right-click a port with a cable for its [menu](#drawing-menu). **Hierarchy** is a Markmap of building, room, rack, panel, and port, with each cable at both of its ends. The Markmap engine is the one already bundled. An SVG, PNG, PDF, or print of the Hierarchy view shows the folds as they are on screen, with the colours written in.

The view tabs are a tab list: arrow keys move between them, and the view is a tab panel. **Present** shows the current view on its own, in the app theme. Switching the app theme updates the page, the grid, the rack colors, and the connection view without a reload. Dialogs move focus inside and put it back when they close.

### Fiber strands and splices

**Fiber strands** and **Splices** are the last two view tabs. They extend the same `.cablemap.json` file. There is no new document type, and a map with no fiber data loads and saves the same way it did before.

**Fiber strands** lists the map's fiber cables. A fiber trunk from the schedule is a fiber cable here, and **Add fiber cable** adds one here. It can also add one schedule row per strand. Each cable has a label, fiber type (OS2, OM3, OM4, or OM5), connector, strand count (up to 288), strands per tube, construction (loose tube, tight buffer, ribbon, or micro), jacket (plenum, riser, or OSP), length, A end, Z end, and notes. The A end and Z end are the trunk's source and destination panels.

- **Picture.** Tubes and strands are drawn in TIA-598 colors: blue, orange, green, brown, slate, white, red, black, yellow, violet, rose, and aqua. Strands 13 to 24 in a tube carry a black tracer, and black carries a yellow one. Each strand is numbered. A solid ring is lit, a dashed ring is reserved, a dotted ring is spare, and a cross is damaged. A diamond marks a strand assigned to a circuit. The fiber colors are a fixed standard palette. Lines and labels use the theme.
- **Strand table.** Strand, tube color, fiber color, status (lit, dark, spare, reserved, or damaged), circuit, service, A end, Z end, wavelength, loss in dB, and notes. **Patched as** lists schedule rows that use the strand. **Spliced at** lists the splice points that join it. **Bulk edit** sets status, circuit, service, or wavelength on the selected strands.
- **Circuits.** The Circuit cell and **Bulk edit** suggest the circuit IDs from every [circuit inventory](#circuit-inventories) in the library. You can still type any text, and a circuit that no inventory lists yet still saves. A strand whose circuit an inventory lists shows **Open in circuit inventory** under the cell. When the same ID is in more than one inventory, the link opens the first by path. The list is read when the tab opens and again when the window regains focus.
- **Trace.** **Trace** on a strand follows it through every splice, from the A end to the Z end, with each splice's loss and the total. The same trace is `nerdgram trace` with `--strand` in the [CLI](cli.md), and `strand` on `GET /api/v1/cablemaps/trace` in the [automation API](api.md) and `nerdgram_cable_trace` in [MCP](mcp.md).
- **Delete fiber cable** asks first. It removes the cable's strand details and splices. Schedule rows that name it stay.

**Splices** lists splice points: closures, panels, pedestals, and vaults. A splice point has a label, kind, building, room, location, make and model, trays, status (planned, installed, tested, or abandoned), and notes. A fiber cable whose A or Z end names the splice point is in it already. Other cables can be checked in. Each splice has a tray, slot, from cable and strand, to cable and strand, type (fusion, mechanical, connector, or express), loss in dB, date, and notes. Both strand colors are shown beside the strand numbers.

- **Add splice** picks the next free strands and slot.
- **Splice straight through** joins strand 1 to 1, 2 to 2, and so on, between two cables, for a range you choose. A strand that is already spliced there is skipped.
- **Splice diagram** draws the splices by cable pair. Express splices are dashed.
- **Delete splice point** asks first and removes its splices.

Both tabs list warnings below the table: an unknown splice point or cable, a strand past a cable's count, a strand spliced to itself, a strand spliced more than twice, and a strand spliced twice in one splice point. **Fiber strands** also warns about a strand whose circuit is not in any circuit inventory, such as **Strand 2 of FDR-1 carries LOCAL-9, which is not in any circuit inventory.** IDs match with case and outer spaces ignored. That check is off while the library has no circuit inventory. Save is still allowed.

On these tabs, **Export** writes the strand report or the splice report. CSV has one row per strand or splice. SVG, PNG, JPG, and transparent PNG draw the chosen cable or splice point. The PDF has one page per fiber cable or splice point, then the report table. **Print** uses the same pages. **Share** adds each picture and both reports after the schedule. **Present** shows the picture in the app theme. Library search matches fiber cable labels, splice point labels, strand circuits and services, and run circuits. **History** lists added, removed, and changed strands, splice points, and splices.

### Check a schedule against rack elevations

**Rack elevations**, in the schedule toolbar after **Columns**, links the map to `.racks.json` files in the library, up to 50. The button shows the count, such as **Rack elevations (2)**. Linking only reads those files. Neither the map nor the rack elevation is changed by the check. Once a rack elevation is linked, the schedule warns about:

- a rack at the A end or Z end that no linked rack elevation lists, such as **C-2: rack R9 at the A end is not in the linked rack elevations.**
- an RU where the linked rack has no device or patch panel, such as **C-2: R1 U20 at the Z end has no device or patch panel in the linked rack elevations.**
- a linked file that cannot be read, such as **Linked rack elevation Racks/Hall.racks.json could not be read.**

Racks match by name, with case ignored. Building, floor, and room narrow the match only when both the cable end and the rack elevation fill them in. An RU can be written `12`, `U12`, or `RU 12`. A device covers every unit of its height, and a rack numbered top to bottom is read by its own rail labels. An end with no rack is not checked, and an end with a rack and no RU checks the rack only. The warnings sit with the schedule's own and never block a save.

Renaming or moving a linked rack elevation, or a folder that holds one, asks first, as a renamed diagram link target does, then rewrites the link in each cable map, the same way it does for [IP and VLAN plans](#hosts). A map with no rack links is saved exactly as before. The `/api/v1/cablemaps` routes and the MCP document tools read and write `rackElevations` with the rest of the document, and `GET /api/v1/cablemaps/check` adds the rack warnings. See [Tool documents](api.md#tool-documents).

### Check a cable map against CDP or LLDP output

**Check neighbors**, after **Where used**, compares the map with what your devices report. Run `show cdp neighbors detail` or `show lldp neighbors detail` on a device yourself, paste the output with its prompt, and choose **Check**. Output from several devices can go in one paste, with one protocol at a time. If the output has no prompt, type the device name. NerdGram does not connect to a device. The paste goes to your NerdGram server, which does not save or log it, and the map is not changed. Open edits are saved first.

Each neighbor is looked up by its port. The recorded cabling is followed through patch panels, fiber strands, and splices to the next device, across every cable map in the library, and that device and port are compared with the neighbor. The result is grouped:

| Group | What it means |
| --- | --- |
| **Goes to another device** | The port has a cable in the map, and it leads to a different device |
| **Goes to another port** | The device is right and the port is not |
| **Not in the map** | No cable in use is recorded on either port |
| **Port left blank in the map** | The cable is recorded between the two devices, with a port missing |
| **Path stops at a panel** | The cable leads to a patch panel, and nothing is recorded past it |
| **Neighbor gives no name** | The neighbor reports only an address, so it cannot be compared with the recorded device |
| **Not seen** | A cable is recorded on a port that reports no neighbor |

**Not seen** does not mean the map is wrong. The port may be down, or the device at the other end may not run CDP or LLDP. Planned and abandoned cables are left out of it. **Show in schedule** filters the schedule to that cable.

- `Gi1/0/1` matches `GigabitEthernet1/0/1`, and `core-sw1` matches `core-sw1.example.com`. Two different full names are two devices.
- CDP and LLDP do not see patch panels. A match means that the right two devices are connected, not that the panel ports on the way are right.
- A device whose **Role** in a rack elevation is **Patch panel** is a panel. With no role recorded, so is one whose cable end has a side of front or rear, and one with two cables on the same port, unless it is in the output.
- A server or phone may report a MAC address or a description as its port. That is not compared with the recorded port.
- When a phone and a recorded device share a port, the phone is counted in a note and not compared.
- One paste can be up to 5 MB and 50,000 neighbors. Each check lists up to 500 findings. A check that takes more than a moment shows a dialog with **Cancel**.

A script or an agent can run the same check with `nerdgram check-neighbors` in the [CLI](cli.md), `POST /api/v1/cablemaps/check-neighbors` in the [automation API](api.md), or `nerdgram_cablemap_check_neighbors` in [MCP](mcp.md).

### Where a cable map is used

**Where used**, after the view tabs, opens a panel above the current view. It lists the diagrams that link this map, each Cable ID with the diagrams whose nodes or links carry it in a `cable:` tag, and each diagram's tagged elements. A fiber trunk's label counts as a Cable ID. A diagram that links the map but tags none of its IDs is listed under **Linked, no tagged elements**. A diagram links a map with **Add from cable map**, described in [Link a diagram to a cable map](#link-a-diagram-to-a-cable-map). The panel reloads when the map opens, after each save, and with **Refresh**. It changes nothing. **Change runbooks**, at the end, lists the change runbooks with a step whose **Target or CI** names this map, with each step as the steps table numbers it, such as **Rollback 2**, and its task, and **Open in runbook**. See [Steps](#steps).

Changing a Cable ID or a trunk label that a diagram uses opens a dialog that lists those diagrams, with a checkbox each. A typed ID waits in its cell until you leave the cell. **Update documents** saves the map, then rewrites the matching `cable:` tags in each checked diagram. The old ID matches with case ignored. A diagram that someone is editing, or that changed since it was read, is skipped and named in the message that follows. **Change only this cable map** leaves the diagrams as they are, and the linked-data checks then report the old tag as not in a linked map. **Cancel** keeps the old ID. A blank ID, a change of case alone, and a deleted row do not ask: a deleted row is not a rename, and the [linked-data checks](#linked-data-checks) report its tags.

Renaming or moving a map rewrites `nerdgram.cableMaps` in each diagram that links it, after the same confirmation as a renamed link target.

### Export

Exports are CSV, JSON, a new Mermaid `.mmd` of the connection view (a new file, never an overwrite), **from any folder you pick**, SVG, PNG, a PDF cut sheet, Print, and a label CSV.

SVG and PNG follow the view you are on. The grid exports a table. Trace exports the cable or port in the trace field, and those buttons stay off until that field has text. In the **Export** menu, Up and Down skip an item that is turned off, so every item that works stays in reach from the keyboard. Saved SVG uses the colours you see, written as colour values, so the file still has colour outside the app. Rack SVG uses the same status colours as the rack view. PNG uses the picture's view box, so a connection view is not a 300 pixel thumbnail. A picture that would become too narrow is saved as more than one PNG, and the page says how many. A map with more than 48 runs draws the connection view as a list.

The PDF is a white landscape page. It includes every column that has a value, including building, floor, rack, RU, connector, jacket, pathway, test result, test date, trunk, strand, and circuit, and continues on another page when those columns do not fit. It repeats the column headings on each page. An empty field stays an empty cell in its column. It uses a Latin font. A character outside that set is shown as `?`, and the page says to use **Print**, then print to PDF, when the schedule has other scripts.

A saved map is compact JSON, up to 8 MB. The editor says when a map is close to that limit. Other requests stay at 5 MB. Samples live in `docs/samples/cables/`.

### History

**History** lists earlier saves of the open cable map. The pager is the same one diagram History uses: 5 per page, with 5, 10, 20, and All, First, Previous, Next, and Last, and the same page status, scroll, and focus behavior. Each row has the time and the instance name, the same way a diagram revision does. Preview shows the saved JSON with line breaks. **Diff** compares every schedule column, including rack, notes, and status. The views are **Merged**, **Side by side**, and **Text**, the same three a diagram compare offers. Merged is one read-only schedule: added, removed, changed, and unchanged rows use the legend colours, and a changed cell is marked. Name, tags, and trunk changes sit above that schedule. **Change Summary** lists the words, and **Copy** puts those lines on the clipboard. A tags-only edit is listed in Change Summary as added, removed, or changed tags, without a zero schedule count, and those lines are highlighted in Text and Side by side. The tag row is not numbered as a schedule row. Clearing the last tag says no tags. A change to the name, the label pattern, or a trunk is listed in Change Summary and marked in the Text view too. Side by side highlights the lines that changed, including a repeated line on the copy that changed. Side by side shows each version as JSON. Picture export and Present stay on diagrams. When the two versions differ, [Escalate to change runbook](#escalate-to-change-runbook) drafts a runbook with one step per changed cable, fiber cable, strand, splice point, or splice. Rename and move take the history with the file. A duplicate starts with no history, the same way a copied diagram does. **Restore** writes that revision back through the lock. The copy you had open becomes the newest revision, so it is not discarded. Autosave and **Save** both store the previous bytes. History lives in `.meta/versions`, so two installs that share one data folder (Mode B) see the same history. Git sync does not copy this history.

### Tags

A cable map can store tags in its JSON as an optional `tags` list. A file that has no `tags` field loads and saves the same way it did before. The editor adds and removes tags with the same tag box diagrams use, and the list is the workspace tag list, so a tag on a cable map and a tag on a diagram are the same tag. In the cable editor that box stays about 24rem wide, with Add beside it, and it shrinks when the window is narrow. The suggestion count says how many diagrams and how many cable maps use that spelling. A number or true or false in the list is kept as text. There is no separate cap on how many tags a cable map can store, or how long one tag can be. The dashboard tag filter, tag search, and cable cards use that list. Title, description, owner, status, warning mutes, and presentation settings stay out of the cable map file. Those belong to Mermaid front matter.

### Sharing and locks

**Bookmark** says whether the map was added or removed, and the sidebar updates without a reload. A map that is moved to the trash leaves Recent on the dashboard, Diagram health, Config explorer, Who's editing, and the diagram editor. In Mode B the open map takes the same kind of lock as a diagram. Who's editing lists it and opens the cable editor. A lost lock stops autosave and says another window took over. If the file changed while you were editing, autosave pauses because the file on disk is different. You can reload, save your schedule as a copy, reload and keep your edits as a copy, or overwrite. The copy keeps your edits. The original file is what reloads. Overwrite moves the previous file to the trash. A saved map does not ask you to leave when autosave has already written the edit. Leaving waits for a save that blur started, and asks only when that save did not land. Leaving always waits for the pending save to land.

![Cable map schedule for a synthetic IDF, with a duplicate-port warning.](images/cable-map.png)

## Circuit inventories

**Circuit inventory** is under **Tools**, after **Cable map**, and **Circuit inventory** is in the command palette. It lists carrier circuits: who provides them, where they land, what they cost, and when the contract ends. An inventory is a `.circuits.json` file in the library, next to diagrams and cable maps. You can keep as many as you like, for example one per region or one per carrier, in any folder. A `.mmd` file and a cable map are never rewritten, moved, or deleted by this tool. [Git sync](github-sync.md#tool-documents) copies `.circuits.json` files when you include tool documents.

### Circuit inventory screen

The screen works the same way as the cable map start screen. It offers **Start a circuit inventory**, **Import CSV**, and the inventories already in the library. Search matches the file name, the path, tags, circuit IDs, and carriers. **Names only** limits that search to the file name and path. **Grid** and **List**, **Auto-refresh**, **Filter by tag**, the collapsible tag sections with **Expand all** and **Collapse all**, and **Untagged** last all behave as they do for cable maps. Each card has a short preview with the circuit count and the first few circuits, then **Bookmark**, **Present**, **Share**, **Rename**, **Move to folder**, **Duplicate**, and **Delete**. Rename, move, and trash show a toast with **Undo**. A card can be dragged onto a folder in the left pane. A rename that types `.mmd` or `.cablemap.json` is refused. An empty library says to start one, import a CSV or TSV export, or browse templates, and **templates** opens the Circuit inventories section of the gallery. The empty dashboard section links there too.

On the dashboard, inventories have their own collapsible **Circuit inventories** section after **Cable maps**, with the same cards, grid and list toggle, and page size choice. Dashboard search lists matching inventories under that heading, after Diagrams and Cable maps, and the card shows the circuit ID, carrier, tag, or name that matched. **Select** includes inventories, so they can be moved, tagged, or trashed with diagrams and cable maps, with **Undo**. A folder card and the sidebar count inventories (`2 diagrams · 1 circuit inventory`). Trash has a **Circuit inventories** filter, and a restore keeps the `.circuits.json` extension. Recent, Bookmarks, and Who's editing open an inventory in the circuit editor.

### Circuit columns

Every value is plain text, so nothing you type is rejected. These columns are available:

| Group | Columns |
| --- | --- |
| Circuit | Circuit ID, Carrier, Account number, Service type, Bandwidth, Status |
| A end | A site, A address, A demarc, A device, A port |
| Z end | Z site, Z address, Z demarc, Z device, Z port |
| Handoff | Handoff, VLAN, IP addressing |
| Contract | Contract term, Contract start, Contract end, Install date, Monthly cost |
| Support | Support contact, Support phone, Support email |
| Other | Notes |

A new inventory hides A and Z address, Z device, Z port, IP addressing, install date, support contact, and support email. **Columns** shows or hides any of them. Status suggests planned, ordered, installing, active, pending disconnect, and disconnected. Service type suggests DIA, Broadband, MPLS, Ethernet (EPL), Ethernet (EVPL), Wavelength, Dark fiber, SD-WAN underlay, LTE/5G, SIP trunk, and PRI. Every column also suggests the values already in that inventory. **A device** and **Z device** suggest the devices in the library's rack elevations, and **A port** and **Z port** suggest the [ports recorded](#device-ports) on that row's device. Dates use `YYYY-MM-DD`.

### Circuit editor

The open inventory uses the same full-bleed editor as a cable map: the folder breadcrumb, the status pill, **Back to circuit inventory**, **More** (Create as template, History, and Bookmark), and **Export**. The breadcrumb file name renames the file and keeps the edit lock. A line above the grid totals the circuits, the active circuits, the carriers, and the monthly cost. The monthly cost adds values that are plain numbers, with an optional currency sign or commas. Tags use the same tag box as diagrams and cable maps.

The grid has **Add row**, **Copy** (the visible rows with a header row, ready to paste into a spreadsheet), **Duplicate**, **Delete**, **Fill down**, **Bulk edit**, **Columns**, **Filter**, and **Group** by carrier, status, service type, or A site. A column heading sorts. Arrow keys move between cells, and a spreadsheet paste fills the visible rows from the active cell and adds rows for the rest. **Bulk edit** sets the status, carrier, service type, bandwidth, term, contract end, or support contact and phone on the selected rows. A field left blank keeps what each row has.

Warnings sit under the grid. Nothing blocks a save. They name a row with no circuit ID, a circuit ID on more than one row, a date that is not `YYYY-MM-DD`, a contract end before its start, a contract that has ended, and a contract that ends within 90 days. A disconnected circuit is not warned about its contract.

The A and Z ends are also checked against the library's rack elevations and cable maps, as you type. These warnings, most with a link to the document that explains them, name:

- a device that is in no rack elevation, once per device
- a port that the device does not list, when the device has ports recorded
- cabling that carries the circuit and lands on another port of the device
- a demarc that names a rack device, such as `PP-01 port 3`, when the circuit's cabling at that site never reaches it

Cabling carries a circuit when a cable run or fiber strand has its ID in **Circuit**, as in [Physical path](#where-a-circuit-inventory-is-used). Names match with case ignored, and common port spellings match, so `Gi0/1` is `GigabitEthernet0/1`. Some ends are left alone: a disconnected circuit, an end whose site is not the site, building, or name of any rack elevation, and a device name that more than one rack elevation or rack holds, unless the end's site tells them apart. Abandoned runs are not counted. The rack elevations and cable maps are read when the inventory opens and when the window regains focus. Neither they nor the circuits are changed.

Saving works the same way as a cable map: a new inventory is written to disk right away, the editor saves about 500 ms after a change, a cell is kept until you leave it or press Enter, and the lock, the read-only state, **Take over**, and the conflict dialog behave the same. **History** lists earlier saves, and **Compare** shows **Side by side** and **Text** with a change summary. When the two versions differ, [Escalate to change runbook](#escalate-to-change-runbook) drafts a runbook with one step per changed circuit. **Present** (F5) shows the grid read-only, with the totals line, zoom, Fit, and Title. A saved inventory is up to 8 MB and up to 20,000 circuits.

### Where a circuit inventory is used

**Where used**, before **Present**, opens a panel above the grid. It lists the diagrams that link this inventory, each circuit ID with the diagrams whose nodes or links carry it in a `circuit:` tag, and each diagram's tagged elements. A diagram links an inventory with **Add from circuit inventory**, described in [Link a diagram to a circuit inventory](#link-a-diagram-to-a-circuit-inventory). The panel reloads when the inventory opens, after each save, and with **Refresh**. It changes nothing. **Change runbooks**, at the end, lists the change runbooks with a step whose **Target or CI** names this inventory, with each step as the steps table numbers it, such as **Rollback 2**, and its task, and **Open in runbook**. See [Steps](#steps).

**Physical path**, at the end of the panel, answers where each circuit physically goes. It reads every cable map in the library and groups what it finds by circuit ID, in inventory order. Each circuit shows its **A** and **Z** ends from the inventory: site, demarc, device, and port. Under it, a table lists:

- each cable run whose **Circuit** is that ID, with its cable map, Cable ID, A end and Z end (building, floor, room, rack, RU, panel, and port), and status. A run with a blank Circuit that is patched to a strand carrying the circuit is listed too, marked **via strand N of** its fiber cable.
- each fiber strand whose Circuit is that ID, with its trace: the A end, every splice point it passes through, the Z end, and the total splice loss when the splices record one.

IDs match with case ignored. **Open in cable map** opens a run on the **Schedule** tab, filtered to its Cable ID, and a strand on the **Fiber strands** tab with its fiber cable chosen. A cable map that cannot be read is skipped. When nothing carries one of its circuits, the section says how to set one. A circuit ID change does not rewrite run or strand circuits.

### Change a circuit ID everywhere

Changing a circuit ID that another document uses opens the same dialog as a cable map. It lists each diagram that tags the circuit, and each cable map with a cable run or a fiber strand whose **Circuit** is the old ID, with how many:

- **Update documents** saves the inventory, then changes each checked document: the `circuit:` tags in a diagram, and the **Circuit** of the runs and strands in a cable map. If the inventory does not save, nothing else is changed.
- **Change only this circuit inventory** leaves the other documents as they are. A cable map then warns that the old ID is not in any circuit inventory.
- **Cancel** puts the old ID back.

A cable map starts unchecked, and the dialog says why, when another circuit inventory lists the old ID too, or this one lists it in more than one row. A cable map does not say which inventory it means.

A document that someone is editing, or that changed since it was read, is skipped and named. Each document that changes keeps a revision in **History**. A blank ID, a change of case alone, and a deleted row do not ask. An ID changed right after the inventory opens can wait a moment, while NerdGram reads which documents use it. **Change without checking** goes on without the answer. A cable map, a rack elevation, and an IP and VLAN plan do the same.

Renaming or moving an inventory rewrites `nerdgram.circuitInventories` in each diagram that links it, after the same confirmation as a renamed link target.

### Import a circuit table

**Import CSV** reads a CSV or tab-separated table with a header row, pasted or uploaded as `.csv`, `.tsv`, or `.txt`. Headers are matched by column name, so `Circuit ID`, `Carrier`, and `Contract end` land in those columns. Common spellings such as `Provider`, `Speed`, `CID`, and `MRC` are matched too. A column that matches nothing is listed as skipped. Review shows the first rows and the count. **Continue** asks for the file name and folder, and nothing is written until you create it. Columns that the file filled are shown in the new inventory, even ones a new inventory would hide.

### Circuit export

**Export** offers CSV, JSON, PDF, Print, and **Share (HTML)**. CSV, PDF, Print, and Share (HTML) first open **Export columns**, which picks the columns and their order. The command palette export commands open it too. JSON skips it, because JSON is the inventory file itself and is always whole.

**Export columns** has **Available columns** on the left and **Columns to export** on the right. It opens with the common columns chosen: Circuit ID, Carrier, Service type, Bandwidth, Status, A site, Z site, Contract end, and Monthly cost.

- **>** adds the selected available columns, and **>>** adds every column. **<** removes the selected columns, and **<<** removes them all.
- Click selects a column, Ctrl+click (Cmd+click on a Mac) adds one to the selection, and Shift+click selects a range. In a list, the arrow keys, Home, and End move, Shift with an arrow extends the selection, Space toggles a column, and Enter moves the selection to the other list. A double-click moves one column.
- **Move up** and **Move down** change the order of the selected export columns. The export uses that order.
- **Reset to suggested** puts the common columns back.
- With no columns chosen, the dialog says **Choose at least one column to export.**, and the export button stays off. **Cancel** and Escape close it without exporting.
- On a narrow window, the lists stack, and the arrows point down to add and up to remove.

The grid's **Columns** setting is not changed by an export, and the file is not saved because of one.

- **CSV** has the chosen columns, with their names as the header row, so any set of columns imports back with **Import CSV**. A cell that starts with `=`, `+`, `-`, or `@` is written so a spreadsheet does not run it as a formula.
- **PDF** is a white landscape table of the chosen columns. It repeats the first chosen column, Circuit ID by default, when the columns continue on another page.
- **Print** prints a table of the chosen columns, in black on white, and the grid on screen does not change.
- **Share (HTML)** is one offline HTML file with the chosen columns. **Share** in a card's ⋮ menu on the circuit inventory screen and the dashboard downloads the visible columns without asking.

### Circuit templates

The Template gallery has a **Circuit inventories** section after **Cable maps**. It ships five starters: Branch office internet, Data center dual carrier, MPLS hub and spokes, SD-WAN underlay, and Voice trunks. Each card shows the service types, the circuit count, and the carrier (or how many carriers). Every carrier, site, address block, phone number, and email in them is synthetic, and the contract dates are blank, so a new inventory does not open with contract warnings. Columns a template fills are shown, even ones a new inventory would hide.

**Use template** opens the same `Use <title>` dialog as a cable map: a **File name** and a folder. **Create circuit inventory** writes the `.circuits.json` file and opens it in the circuit editor. If that folder already has an inventory with that name, the dialog says so and nothing is written. The command palette lists each one as **New circuit inventory from template:**, which opens **New circuit inventory** starting from that template.

In the circuit editor, **More** → **Create as template** (also in the command palette) opens the same **Create as template** dialog as a cable map: Name, Description, and Tags, and the category is always User created. It saves a copy of the inventory as it is now. The file is not changed. A name already used by a circuit template shows the clash with **Replace**. After it saves, the editor shows **Saved as a circuit inventory template.** with **Open gallery** and **Dismiss**. The saved template is a card in **User created** with **Use template**, **Rename**, and **Delete**. Delete asks first and does not change inventories already created from it. To change a saved template, use it, edit the inventory, and save it again with **Create as template** and **Replace**.

Saved circuit templates are `<data>/.templates/circuits/<id>.json`, next to the saved cable map templates. `GET` and `POST /api/circuit-templates`, `GET` and `DELETE /api/circuit-templates/:id`, and `POST /api/circuit-templates/:id/rename` list, create, read, delete, and rename them. They are browser routes. `GET /api/v1/circuits/templates` lists the built-in and saved templates, and `POST /api/v1/circuits` with a `template` id creates a file from one. See [Tool documents](api.md#tool-documents).

## Change runbooks

**Change runbook** is under **Tools**, after **Circuit inventory**, and **Change runbook** is in the command palette. A change runbook is a method of procedure (MOP) for one change: the change record that an ITSM platform such as ServiceNow asks for, plus the numbered steps for pre-checks, implementation, validation, rollback, and communication. It is written so it can be attached to a change request for a Change Approval Board (CAB) review, then followed and filled in during the window. A runbook is a `.runbook.json` file in the library, next to diagrams, cable maps, and circuit inventories. You can keep as many as you like, in any folder. A `.mmd` file, a cable map, and a circuit inventory are never rewritten, moved, or deleted by this tool. [Git sync](github-sync.md#tool-documents) copies `.runbook.json` files when you include tool documents.

### Change runbook screen

The screen works the same way as the cable map and circuit inventory start screens. It offers **Start a change runbook**, **Import CSV**, and the runbooks already in the library. Search matches the file name, the path, tags, the change number, step tasks, and targets. **Names only** limits that search to the file name and path. **Grid** and **List**, **Auto-refresh**, **Filter by tag**, the collapsible tag sections with **Expand all** and **Collapse all**, and **Untagged** last all behave as they do for cable maps. Each card has a short preview with the name, the change number, type, and state, the step count, and the first few tasks, then **Bookmark**, **Present**, **Share**, **Rename**, **Move to folder**, **Duplicate**, and **Delete**. Rename, move, and trash show a toast with **Undo**. A card can be dragged onto a folder in the left pane. A rename that types `.mmd`, `.cablemap.json`, or `.circuits.json` is refused. An empty library says to start one, import a step table, or browse templates, and **templates** opens the Change runbooks section of the gallery. Version history for a diagram, cable map, circuit inventory, rack elevation, or IP and VLAN plan can also start one from a comparison. See [Escalate to change runbook](#escalate-to-change-runbook).

On the dashboard, runbooks have their own collapsible **Change runbooks** section after **Circuit inventories**, with the same cards, grid and list toggle, and page size choice. Dashboard search lists matching runbooks under that heading, and the card shows the change number, task, target, tag, or name that matched. **Select** includes runbooks, so they can be moved, tagged, or trashed with the other documents, with **Undo**. A folder card and the sidebar count runbooks (`2 diagrams · 1 change runbook`). Trash has a **Change runbooks** filter, and a restore keeps the `.runbook.json` extension. Recent, Bookmarks, and Who's editing open a runbook in the runbook editor.

### Change record

The editor has three tabs, **Change record**, **Steps**, and [**Run**](#run-a-change). The left and right arrow keys, Home, and End move between them. A new runbook opens on **Change record**, and a change that is under way opens on **Run**. The record fields are grouped. Each group folds, shows how many of its fields are filled (`3 of 5`), and remembers whether it is folded.

| Group | Fields |
| --- | --- |
| Change record | Change number, Change type, Category, State, Priority |
| Risk and impact | Risk, Impact, Expected outage or service impact, Risk and impact analysis |
| People | Requested by, Change owner, Implementer, Assignment group, Approvers or CAB, Peer reviewer |
| Schedule | CAB date, Planned start, Planned end, Actual start, Actual end, Maintenance window, Time zone |
| Scope | Short description, Affected services, Configuration items, Locations, Description, Justification, In scope, Out of scope, Prerequisites and dependencies |
| Plans | Implementation plan summary, Test plan, Backout or rollback plan, Rollback trigger and decision point, Communication plan |
| Closure | Outcome, Close notes |

Every value is plain text, so nothing you type is rejected. Long fields are multi-line. Change type suggests Standard, Normal, and Emergency. State suggests Draft, Assess, Ready for CAB, Approved, Scheduled, Implement, Review, Closed, and Cancelled. Risk suggests Low, Moderate, and High, and Impact suggests Low, Medium, and High. Priority suggests 1 - Critical through 4 - Low. Outcome suggests Successful, Successful with issues, Unsuccessful, Rolled back, and Cancelled. The CAB date uses `YYYY-MM-DD`, and the planned and actual start and end use `YYYY-MM-DD HH:MM`. A new runbook is a Normal change in Draft.

### Steps

**Steps** is a grid with these columns: Phase, Task, Details or commands, Target or CI, Owner, Expected result, Duration (min), Planned time, Status, Started, Finished, Actual result, and Notes. A new runbook hides Planned time, Started, Finished, and Actual result, and starting the change shows Started and Finished. **Columns** shows or hides any of them. The first column numbers the steps within each phase, so the third rollback step is **Rollback 3**. Phase suggests Pre-check, Implementation, Validation, Rollback, Communication, and Post-implementation. Status suggests Not started, In progress, Done, Failed, and Skipped, and the status cell is colored by its value. Details, Expected result, Actual result, and Notes are multi-line. Enter adds a line there, and Ctrl+Enter (Cmd+Enter on a Mac) keeps the cell.

**Target or CI** is free text: a hostname, a CI number, or a library path. Typing in it suggests the targets this runbook already uses, then the library's diagrams, cable maps, circuit inventories, rack elevations, and IP and VLAN plans. When a target is the path of one of those documents, with case ignored, the cell shows **Open**, which opens it in its editor. A path to a document that is not in the library, an absolute path, and a path with `..` stay free text. The editor reads the library list when it opens and when the window regains focus. A cable map, circuit inventory, rack elevation, or IP and VLAN plan lists the runbooks that target it under **Where used**. Renaming or moving a document, or a folder that holds it, rewrites the step targets that name it, after the same confirmation as a renamed link target. A runbook that someone is editing is skipped and named.

The grid has **Add row**, **Copy** (the visible rows with a header row, ready to paste into a spreadsheet), **Duplicate**, **Delete**, **Move up**, **Move down**, **Fill down**, **Bulk edit**, **Columns**, **Filter**, and **Group** by phase, owner, status, or target. **Move up** and **Move down** keep the order of the procedure, so they are off while a filter or grouping is on. A new row takes the phase of the last row. Arrow keys move between cells, and a spreadsheet paste fills the visible rows from the active cell and adds rows for the rest. **Bulk edit** sets the status, phase, owner, target, duration, or planned time on the selected rows. A field left blank keeps what each row has.

A line above the grid counts the steps, the steps done, failed, and in rollback, and adds up the durations of every step that is not a rollback step (`About 2 h 15 min before rollback`).

Warnings sit at the top of the record and under the grid. Nothing blocks a save. They name a blank change number, a date that does not match its format, a planned end before the planned start, an actual end before the actual start, a step that finished before it started, an emergency change with no justification, a high risk change with no backout plan, a runbook with steps but no Rollback or no Validation steps, a step with no task, and a duration that is not a number of minutes.

### Run a change

**Run** is the tab to follow during the window. It shows one step at a time and records when things really happened. The times are ordinary fields in the runbook. Nothing connects to an outside system, and no command is sent to a device.

1. **Start change** records **Actual start** and sets **State** to Implement.
2. The open step shows its task, its commands with **Copy**, its target with **Open** when that is a library document, the owner, the expected result, and the planned duration. The list beside it has every step with its status. Choose any step to open it.
3. **Start step** records the time and sets the status to In progress. **Done**, **Failed**, or **Skipped** records the finish. Done and Skipped open the next step. A step that is not needed can be skipped before it starts.
4. **Failed** asks what to do next, and shows the rollback trigger from the change record: **Go to rollback**, **Continue**, or **Try this step again**, which starts it over with a new time. Nothing moves by itself.
5. **Finish change** lists the steps with no result, asks for the outcome and the close notes, records **Actual end**, and sets **State** to Review.

Rollback steps are listed apart. They count in **Steps with a result** only after one of them starts.

- The top of the tab shows the time since the start, how many steps have a result, and the planned time. **Timed steps so far** compares what the finished steps took with what was planned for them.
- Each press saves at once. Close the page, reload it, or let someone else **Take over**, and the change carries on from the saved file. If a save fails, the page says so, keeps the entry, and tries again.
- **Undo start** and **Reopen step** take back a mistaken press, and **Reopen change** takes back **Finish change**. Every time can also be typed or corrected, here, on **Steps**, or on **Change record**. A finish before its start is a warning and never blocks a save.

#### Time zone of the actual times

Times use the runbook's **Time zone** when it is a zone name, such as `UTC` or `America/New_York`. Otherwise they use the time of the computer that records them. The tab always names the zone and the time there, and when the runbook has no zone it knows, it offers to set this computer's. Set it before you start when people in different places run the change. Durations are right across a daylight saving change when the zone is known.

#### Use a runbook again

**Duplicate** and **Create as template** leave out what the run recorded: actual times, step statuses and results, the outcome, and the close notes. A state of Implement, Review, Closed, or Cancelled goes back to Draft. **Clear run record**, under **More**, does the same to the open runbook, after asking. The plan and each step's notes stay. Duplicating a folder copies its runbooks as they are.

An older release drops the actual times when it saves a runbook. See [Actual times in runbooks and older releases](upgrading.md#actual-times-in-runbooks-and-older-releases).

### Runbook editor

The open runbook uses the same full-bleed editor as a cable map: the folder breadcrumb, the status pill, **Back to change runbook**, **More** (Create as template, Clear run record, History, and Bookmark), and **Export**. The breadcrumb file name renames the file and keeps the edit lock. Tags use the same tag box as diagrams and cable maps.

Saving works the same way as a cable map: a new runbook is written to disk right away, the editor saves about 500 ms after a change, a cell is kept until you leave it or press Enter, and the lock, the read-only state, **Take over**, and the conflict dialog behave the same. **History** lists earlier saves, and **Compare** shows **Side by side** and **Text** with a change summary, such as ``Changed State from `Draft` to `Scheduled`.`` **Present** (F5) shows the runbook read-only, with zoom, Fit, and Title. It opens on the steps, and the bar switches to the change record, which lists only the filled fields. A saved runbook is up to 8 MB and up to 5,000 steps.

### Import a step table

**Import CSV** reads a CSV or tab-separated table with a header row, pasted or uploaded as `.csv`, `.tsv`, or `.txt`. Headers are matched by column name, so `Phase`, `Task`, and `Expected result` land in those columns. Common spellings such as `Stage`, `Action`, `Command`, `CI`, `Assignee`, `Success criteria`, and `Minutes` are matched too. A `Step`, `Step number`, `No`, or `Sequence` column is ignored, because steps are numbered from their order. A column that matches nothing is listed as skipped. A CSV exported from a change runbook also fills the change record: fields are matched by name, and a field that matches nothing is listed as skipped. Review shows the first rows and the count of steps and record fields. **Continue** asks for the file name and folder, and nothing is written until you create it. A blank status becomes Not started.

### Runbook export

**Export** offers **Markdown (MOP)**, CSV, JSON, PDF, Print, and **Share (HTML)**. Each one has the change record and the steps. After a run, that includes the actual times, and an **Actual (min)** column after **Finished** says how long each step took, beside its planned **Duration (min)**. CSV and JSON always hold every time. The others show the step times while the **Finished** column is shown.

- **Markdown (MOP)** is the document to attach to the change request. Its title is the change number and name. Each record group is a Field and Value table, long fields are their own sections, and each phase is a numbered step table.
- **CSV** is the whole runbook in one file, `<name>-runbook.csv`. A **Change record** title row comes first, then a `Group,Field,Value` header and one row for every record field in the order above, blank or not. One blank row and a **Steps** title row follow, then the step table with a Step column first and every step column. It imports back with **Import CSV**. A cell that starts with `=`, `+`, `-`, or `@` is written so a spreadsheet does not run it as a formula. Line breaks stay inside the quoted cell.
- **PDF** is a white landscape document. The change record comes first: the title, then each record group that has text as a heading with a Field and Value table. Long text such as the plans wraps in full and continues onto the next page. The steps start on a new page under a **Steps** heading, as a table of the visible step columns with a Step column (`Rollback 2`) first. It repeats the Step column when the columns continue on another page.
- **Print** prints the change record, then the steps on a new page, whichever tab is open. The printout is the same layout as the PDF, in black on white, and the editor on screen does not change.
- **Share (HTML)** is one offline HTML file with the record and a step table per phase. **Share** in a card's ⋮ menu downloads that same file.

### Runbook templates

The Template gallery has a **Change runbooks** section after **Circuit inventories**. It ships five starters: Router OS upgrade, Firewall rule change, Carrier circuit cutover, Access switch replacement, and BGP peer turn-up. Each one fills the record, including the test, backout, and communication plans, and has steps in every phase. The change number and dates are blank, so the only warning on a new runbook is the change number. Every host, address, and team name in them is synthetic.

**Use template**, **Create as template**, and the **User created** cards work the same way as [circuit templates](#circuit-templates). The command palette lists each one as **New change runbook from template:**. Saved runbook templates are `<data>/.templates/runbooks/<id>.json`. `GET` and `POST /api/runbook-templates`, `GET` and `DELETE /api/runbook-templates/:id`, and `POST /api/runbook-templates/:id/rename` list, create, read, delete, and rename them. They are browser routes. `GET /api/v1/runbooks/templates` lists the built-in and saved templates, and `POST /api/v1/runbooks` with a `template` id creates a file from one. See [Tool documents](api.md#tool-documents).

## Impact view

**Impact view**, under **Tools** in the sidebar and in the command palette, lists what the library records as depending on one thing, or on [several at once](#several-things-at-once), before you change it. Search for a device, a PDU, a cable, a fiber cable, or a circuit, and choose a match. Or open it on a row: choose a cell or select one row, then **Impact**, in a cable map's **Schedule**, a circuit inventory, or a rack elevation's **Devices** or **Power** tab. The **Fiber strands** tab has **Impact** for the chosen fiber cable. Open edits are saved first.

The page reads the saved library and changes nothing. It answers "if this is out of service, what goes with it?" in up to six tables, each with links that open the row:

| Table | What it lists |
| --- | --- |
| Power | For a PDU, each device with a power supply on it, the outlet, and the result. See [Power](#power-in-the-impact-view) |
| Devices | Each device that loses a recorded connection, with the cable or circuit and the port, and how many other cables the device keeps. The far end of an affected circuit is included. A device that keeps none comes first |
| Circuits | Circuits carried on the affected cabling, and circuits whose A or Z device is the chosen device. An ID that no inventory lists is marked |
| Cabling | The cable runs, fiber cables, and strands on the path. Cabling reached through a panel or splice is marked **Further along the path** |
| Addresses | For a device, the hosts an IP and VLAN plan records on it. For a PDU, the hosts on the devices that lose power |
| Documents to check | Diagrams with a `device:`, `cable:`, or `circuit:` tag for any of it, and change runbooks with a step that targets it |

Cabling is followed through patch panels, fiber strands, and splices to the next device, and stops there. A device is a patch panel when its **Role** in a rack elevation is **Patch panel**. With no role recorded, a cable end on the front or rear of a port counts as a panel. Two cables meet at a panel when they name the same port, and not when both are on its front or both on its rear.

It covers recorded cabling only. It does not know about routing, spanning tree, link aggregation, or failover, so a device that loses one cable may keep working, and a missing record is not proof that nothing depends on a cable. Abandoned runs, disconnected circuits, and runbooks with an outcome are left out. When another device has the same name, the page says so, because a circuit or an address gives only the name. Each table lists at most 500 rows.

### Power in the Impact view

Choose a PDU to see what losing it does. Each device's **PSU 1 PDU** and **PSU 2 PDU** columns decide the result:

| Result | When |
| --- | --- |
| **Loses power** | Every recorded power supply is on this PDU |
| **Stays up** | Another PDU in the rack still feeds it |
| **Check** | The record cannot say: a power supply names a PDU that is not in the device's rack, or **Power supplies** is higher than the number that name a PDU |

The other tables follow every device that loses power, as if you had chosen all of them. **Connected devices** lists the devices on the far side of their cabling and circuits. A device marked **Check** or **Stays up** is not followed. Choose **Impact** on its own row to see what it carries. A patch panel's cabling is not followed either, because a panel passes a signal without power.

A note names any PDU in the rack that would carry more than 80% of its rating once the load moves to it. The load is the same as in **Space and power by rack**: typical power, or max power when typical is blank. A PDU with no amps gets no note.

It starts at the PDU. A UPS, a breaker, or a source panel cannot be chosen, and two PDUs with the same **Source panel** are not treated as one. Check those by hand.

### Several things at once

A change often takes out more than one thing. Choose the first, then **Add another**, and choose a match for each of the rest, up to 20. Each is shown as a chip with a **×** that removes it. **Stop adding** or Escape goes back to a search that starts a new report. The page address holds the whole selection, so Back, a reload, and a copied link keep it.

The items are worked out as one outage, not as separate reports put together:

- A server with a power supply on each of two PDUs **Stays up** when you choose either one, and **Loses power** when you choose both. The **Loses** column names the PDU of each power supply.
- **Other cables** counts what a device keeps after all of the chosen items are out.
- A chosen device or circuit is not listed among the things it affects.

### Create a runbook from Impact view

**Create runbook** starts a [change runbook](#change-runbooks) from the report on screen. It asks for a file name and a folder, as a new runbook does. Nothing is written before **Create**, and **Cancel** goes back to the same selection.

| Field | Filled with |
| --- | --- |
| Short description | `Change to core-sw-01`, or the first item and how many more |
| Configuration items | The chosen items, then the devices that lose power or a connection |
| Affected services | The circuits, with the carrier |
| Locations | The sites and racks involved, where the library records them |
| Risk and impact analysis | When the report was taken, what is out of service, the totals, the notes, and each list. Devices marked **Check** or **Stays up** are listed as not counted |
| Pre-check and Validation steps | One of each for every affected device and circuit, and for a chosen device or circuit |

- Implementation and rollback steps, the schedule, the people, and **Risk** and **Impact** stay blank, because they need a person's judgment. The runbook's warnings point out what is missing.
- With more than 20 devices there is one step for each rack, naming its devices. With more than 20 circuits there is one for each carrier. A draft has at most 100 steps.
- A list that is too long for the runbook ends with how many it left out.
- The draft is a snapshot. It does not change when the library does.

The same report is `GET /api/v1/impact`, `nerdgram impact`, and the `nerdgram_impact` MCP tool. The draft is `POST /api/v1/impact/runbook`, `nerdgram impact` with `--runbook`, and `nerdgram_impact_runbook`.

## Rack elevations

**Rack elevation** is under **Tools**, after **Change runbook**, and in the command palette. A rack elevation records the racks in a room, the devices at their rack units, and the PDUs and feeds that power them. It draws the racks as you would see them standing in the aisle, one rack unit at a time. A rack elevation is a `.racks.json` file in the library, next to diagrams, cable maps, circuit inventories, and change runbooks. You can keep as many as you like, in any folder. A `.mmd` file, a cable map, a circuit inventory, and a change runbook are never rewritten, moved, or deleted by this tool. [Git sync](github-sync.md#tool-documents) copies `.racks.json` files when you include tool documents.

### Rack elevation screen

The screen works the same way as the cable map, circuit inventory, and change runbook start screens. It offers **Start a rack elevation**, **Import CSV**, and the rack elevations already in the library. Search matches the file name, the path, tags, the site, room, and tenant, rack names and rows, and device names, models, serials, and asset tags. **Names only** limits that search to the file name and path. **Grid** and **List**, **Auto-refresh**, **Filter by tag**, the collapsible tag sections with **Expand all** and **Collapse all**, and **Untagged** last all behave as they do for cable maps. Each card has a small picture of the racks with the name, the site, and the rack and device counts, then **Bookmark**, **Present**, **Share**, **Rename**, **Move to folder**, **Duplicate**, and **Delete**. Rename, move, and trash show a toast with **Undo**. A card can be dragged onto a folder in the left pane. A rename that types `.mmd`, `.cablemap.json`, `.circuits.json`, or `.runbook.json` is refused. An empty library says to start one, import a table, or browse templates. A new rack elevation starts with one empty 42U rack.

On the dashboard, rack elevations have their own collapsible **Rack elevations** section after **Change runbooks**, with the same cards, grid and list toggle, and page size choice. Dashboard search lists matching rack elevations under that heading. **Select** includes them, so they can be moved, tagged, or trashed with the other documents, with **Undo**. A folder card and the sidebar count them (`2 diagrams · 1 rack elevation`). Trash has a **Rack elevations** filter, and a restore keeps the `.racks.json` extension. Recent, Bookmarks, and Who's editing open a rack elevation in its editor.

### Site

The editor has six tabs: **Elevation**, **Site**, **Racks**, **Devices**, **Ports**, and **Power**. The left and right arrow keys, Home, and End move between them. **Site** has folding groups, the same as a change record.

| Group | Fields |
| --- | --- |
| Site | Data center or site, Building, Floor, Room or hall, Cage or suite, Tenant, Address |
| Contacts | Site contact, Contact phone or email, Remote hands |
| Defaults | Weight unit, Default rack height (U), Default PDU voltage |
| Notes | Notes |

A new rack elevation uses kg, 42U racks, and 208 V. A rack with no height uses the default height, and a PDU with no voltage uses the default voltage.

### Racks, devices, and power

**Racks**, **Devices**, **Ports**, and **Power** are grids with the same toolbar as the other tools: **Add**, **Copy**, **Duplicate**, **Delete**, **Move up**, **Move down**, **Fill down**, **Bulk edit**, **Columns**, **Filter**, and **Group**. **Columns** shows or hides any column. Arrow keys move between cells, and a spreadsheet paste fills the visible rows from the active cell.

| Grid | Columns | Hidden in a new document |
| --- | --- | --- |
| Racks | Rack, Row, Position in row, Height (U), U numbering, Width, Depth (mm), Role, Status, Facility ID, Asset tag, Serial, Manufacturer, Model, Max weight, Power budget (W), Airflow, Notes | Width, Depth, Facility ID, Asset tag, Serial, Manufacturer, Model, Airflow |
| Devices | Rack, Position (U), Height (U), Face, Full depth, Name, Role, Manufacturer, Model, Serial, Asset tag, Status, Management address, Weight, Typical power (W), Max power (W), Power supplies, PSU 1 PDU, PSU 1 outlet, PSU 2 PDU, PSU 2 outlet, Airflow, Notes | Serial, Asset tag, Management address, Max power, Power supplies, Airflow |
| Power | Rack, Name, Feed, Mounting, Position (U), Height (U), Voltage, Amps, Phase, Outlets, Outlet type, Source panel, Source circuit, Manufacturer, Model, Notes | Position, Height, Source panel, Source circuit, Manufacturer, Model |

- **Position (U)** is the lowest unit a device fills, so a 2U server at U10 fills U10 and U11. A rack numbers its units from the bottom unless **U numbering** is Top to bottom. The Devices grid also shows the units each device fills (`U10–U11`).
- **Face** is Front or Rear. A **Full depth** device shows from both faces.
- Role suggests Router, Switch, Firewall, Load balancer, Server, Storage, Patch panel, Cable manager, UPS, KVM or console, Optical, Shelf, Blank panel, and Other. Device status suggests Planned, Staged, Active, Failed, Decommissioning, and Offline.
- A PDU's **Feed** is A, B, or Single, and its **Mounting** is 0U left, 0U right, or Rack mounted. A device's PSU columns name the PDU and outlet each power supply plugs into.
- Renaming a rack in the Racks grid renames it on its devices, ports, and PDUs too.
- Renaming a device that other documents use asks whether to rename it there too. See [Rename a device everywhere](#rename-a-device-everywhere).

Under the Power grid, **Space and power by rack** lists each rack's units used and free, typical power against its budget, the load on feed A and feed B, the watts with no PDU connection, and the weight against the rack's max weight. A PDU is planned to 80% of its rating. A device on two feeds splits its draw between them, and **on failover** shows what one feed carries when the other is lost. A value over its limit is shown in the warning color.

Warnings sit under the grids and the elevation. Nothing blocks a save. They name a rack with no name or listed twice, a device with no rack, a rack that is not in the Racks grid, a missing or bad position or height, a device that runs past the top of its rack, two devices that share a unit, a PSU on a PDU that is not in its rack, an outlet past the PDU's outlet count or already in use, a device that draws power with no PDU connection, a PDU over 80% of its rating, a feed that cannot carry the load on failover, and a rack over its power budget or max weight.

#### Management addresses and IP plans

The Devices warnings also check each device's **Management address** against every IP and VLAN plan that links this rack elevation with its **Rack elevations** button. The rack elevation finds those plans through their links. It keeps no list of its own. Each warning has **Open in IP plan**:

- an address in no subnet of the plan, in any VRF, such as **lab-sw-3: management address 192.0.2.50 is in no subnet of IP plan Lab plan.**
- an address that a host row for another device already uses, such as **lab-sw-2: management address 10.40.0.12 is used by core-1 in IP plan Lab plan.** A host row with no device is not counted.

The plans are read when the rack elevation opens and again when the window regains focus, so a plan edited in another tab is seen. Edits to the Devices grid are checked as you type. Neither document is changed. A rack elevation that no plan links shows none of these warnings. In the plan, the matching check is under [Hosts](#hosts).

### Device ports

**Ports** records the ports on a switch, router, firewall, patch panel, server, or any other named device. Each row is one port. Its **Rack** and **Device** say which device it is on. The columns are Rack, Device, Port, Description, Type, Speed, Mode, VLAN, Tagged VLANs, Port channel, PoE, IP address, Status, and Notes. PoE and IP address start hidden. Ports are typed, pasted, or imported. NerdGram does not contact the device.

**Add ports** fills a device from a pattern. Choose the device, type the names, and set a type, speed, mode, VLAN, and status for all of them:

| Pattern | Adds |
| --- | --- |
| `Gi1/0/1-48, Te1/1/1-4` | 48 access ports and 4 uplinks |
| `Gi[1-2]/0/[1-48]` | 48 ports on each member of a two-switch stack |
| `ge-0/0/0-47` | 48 ports that count from 0 |
| `1-24` | 24 patch panel ports |

The dialog shows how many ports it adds. A name the device already has is skipped. One pattern adds up to 1,000 ports. **Add one port** adds one, with the next name after the last port.

The Devices grid has a **Ports** column after **Name**. A count opens that device's ports, and a device with none offers **Add ports** when its role usually has ports. On the Ports tab, **Device** shows one device or every device. Rows pasted past the end go on the device that is showing.

Ports stay with their device. Renaming a device, moving it to another rack, or renaming its rack changes its ports too. A deleted device leaves its ports in the grid with a warning, so you can move or delete them.

**VLAN** is the access or native VLAN, from 1 to 4094. **Tagged VLANs** is a list such as `10,20-30`, or `all` or `none`. Warnings name a port with no name or no device, a port listed twice on one device, a device that is not in the Devices grid, and a VLAN that does not read as one. Nothing blocks a save.

**Connected to** shows the cable runs and circuits that name the port, each with its other end. A link opens that row. Nothing is typed here, and it is not saved in the rack elevation. A cable end matches when its **Panel** and **Rack** are the device's name and rack, and its **Port** is the port. A circuit matches by its A or Z device and port. Common spellings match, so `Gi1/0/1` finds `GigabitEthernet1/0/1`, and panel port `1` finds `01`. The column reads the saved files when the rack elevation opens, after a port or device changes, and when the window regains focus. It is not in exports or Present.

These warnings cover only devices that have ports recorded:

- A cable map or circuit inventory uses a port the device does not list. The ports are listed once per device and document.
- A port is marked **Free**, and a cable in use or an active circuit is on it.
- A port has more than one cable. A patch panel port may have one on the front and one on the rear. Strands of one fiber cable count as one cable. Abandoned runs are not counted.
- A port's VLAN is in no IP and VLAN plan that links this rack elevation. VLAN 1 is not checked. A tagged range passes when a plan has any VLAN in it.

`GET /api/v1/racks/ports` and the MCP tool `nerdgram_port_usage` return each port's connections and every kind of warning except the VLAN one. The document check returns them all.

A NerdGram release from before device ports drops them when it saves the file. If several installs share one folder, upgrade them all before you record ports.

### Find a free port

**Find a free port** on the Ports tab, or in the command palette while a rack elevation is open, lists the ports nothing recorded uses, by device. Narrow it with **Device**, **Rack**, **Type**, **Speed**, and **PoE**. A port with a higher PoE level than you choose matches too.

A port is offered when its **Status** is **Free** or blank, no cable in use names it, and no active circuit names it. Common spellings match, so a cable on `GigabitEthernet1/0/1` keeps `Gi1/0/1` out of the list. An abandoned run or a disconnected circuit does not hold a port.

- **Reserve** sets the ports you check to **Reserved**. A description is optional, and leaving it blank keeps what each port has. The change saves like any other edit, and **History** has it.
- **Open** goes to the port's row.
- **Check these** lists ports marked Free that a cable or circuit is on, with that cable or circuit. The Ports tab warns about them too.
- Under the list, a count says how many ports were left out for each other status, such as Reserved, Planned, Disabled, Failed, or Active. A new port starts as **Active**, so set its status to **Free**, or clear it, when nothing uses it.

The search includes edits that are not saved yet. The cables and circuits come from the saved files, so a new or renamed port is not offered until the rack elevation saves. Results are what is recorded, not what is plugged in. Look at the device before you patch.

### Find rack space

**Find rack space** on the Devices and Elevation tabs, or in the command palette while a rack elevation is open, finds where a device fits. Enter its height in rack units. The rest is optional: the face, full depth, power, weight, number of power supplies, and a row or rack.

Each result is one gap, such as **R3 · U20 to U25 · 6U free**, in that rack's own numbering. The units are next to each other and free on every face the device needs. A rack-mounted PDU counts as used. The smallest gap that fits is first.

Each result also says what the rack would have left with the device added, using the limits in [Space and power by rack](#racks-devices-and-power):

| Value | Compared with |
| --- | --- |
| **Power budget** | The rack's power budget, against the typical power of its devices |
| **PDU feeds** | 80% of the feed's rating when another feed is lost. A device with two supplies needs room on two feeds |
| **Weight** | The rack's max weight |
| **Outlets** | The outlets on its PDUs that no power supply is connected to |

**Not recorded** means the budget, rating, max weight, or outlet count is blank, so NerdGram cannot say. It is not a sign that there is room. A rack that would go over a limit is listed last, with the reason. Planned and Reserved racks are marked. Retired and Decommissioning racks are left out and named under the list. A device with no readable position is named on each result in its rack, because it may be in that gap.

- **Add device here** adds a Planned device at the lowest unit number of the gap, with the values you entered, and opens its row so you can name it.
- **Show in elevation** outlines the gap in the picture. Dismiss the message above it to clear the outline. It is not in exports.

Nothing changes until you choose **Add device here** or **Reserve**. Someone with a read-only copy can still search. Both searches cover the open rack elevation, not several at once, and do not check cooling or cable length.

The same searches are `GET /api/v1/racks/free-ports` and `GET /api/v1/racks/space` in the [automation API](api.md#tool-documents), `nerdgram free-ports` and `nerdgram rack-space` in the [CLI](cli.md), and `nerdgram_free_ports` and `nerdgram_rack_space` in [MCP](mcp.md). They read the saved files and change nothing.

### Elevation

**Elevation** draws each row of racks side by side, as you would see them standing in the cold aisle. Each rack has its rails, a unit number on both sides of every unit, and each device drawn at its units and height, colored by role, with its name, model, and units. Cable managers show their fingers, and empty units stay open so free space is easy to see. A Planned or Staged device has a dashed outline, a Failed device has a red status light, and two devices that share a unit are outlined in red. Under each rack are its units used, power by feed, and weight.

A device with rows on the **Ports** tab shows one mark for each port, in the order of that tab. That is not always where the ports are on the hardware. Hover over a mark for the port's name and status. The key above the racks lists the marks in the picture:

| Mark | Port status |
| --- | --- |
| Solid green square | Active |
| White outline | Free |
| Amber outline, lower half filled | Reserved or Planned |
| Red cross | Failed |
| Small gray square | Any other status, such as Disabled, or none |
| Faint squares with no dark panel | No ports are recorded. Switches, patch panels, routers, consoles, and optical devices show this pattern, and its count means nothing. |

A mark shows the **Status** column only. A cable or circuit on the port does not change it. When the ports do not fit on the device, it shows a count, such as **96 ports**. The rear of a full-depth device shows its power supplies, not its ports.

**Face** chooses **Front**, **Rear**, or **Front and rear**. The rear view is drawn from the hot aisle, so the racks in a row are in reverse order, and the 0U PDUs show as vertical strips in the side channels, red for feed A and blue for feed B. **Row** and **Rack** limit the picture to one row or one rack. The legend lists only the roles in the racks shown. The racks use a fixed hardware palette, so they look the same in light and dark mode. The page around them follows the theme.

### Rack elevation editor

The open rack elevation uses the same full-bleed editor as a cable map: the folder breadcrumb, the status pill, **Back to rack elevation**, **More** (Create as template, History, and Bookmark), and **Export**. The breadcrumb file name renames the file and keeps the edit lock. Tags use the same tag box as diagrams and cable maps.

Saving works the same way as a cable map: a new rack elevation is written to disk right away, the editor saves about 500 ms after a change, a cell is kept until you leave it or press Enter, and the lock, the read-only state, **Take over**, and the conflict dialog behave the same. **History** lists earlier saves, and **Compare** shows **Side by side** and **Text** with a change summary. When the two versions differ, [Escalate to change runbook](#escalate-to-change-runbook) drafts a runbook with one step per changed rack, device, port, or PDU. **Present** (F5) shows the elevation read-only, with zoom, Fit, and Title, and the bar switches to the site and each grid. A saved rack elevation is up to 8 MB, 2,000 racks, 20,000 devices, 20,000 ports, and 5,000 PDUs.

### Import a rack table

**Import CSV** reads a CSV or tab-separated table with a header row, pasted or uploaded as `.csv`, `.tsv`, or `.txt`. A plain table is read as devices. Headers are matched by column name, and common spellings such as `U`, `RU`, `Hostname`, and `Size` are matched too. A device, port, or PDU that names a rack the file does not list adds that rack. A CSV exported from a rack elevation fills the site, racks, devices, ports, and PDUs. A column that matches nothing is listed as skipped. Review shows the first rows and the counts. **Continue** asks for the file name and folder, and nothing is written until you create it.

### Rack elevation export

**Export** offers CSV, JSON, SVG, PNG, PNG (transparent), JPG, PDF, Print, and **Share (HTML)**. The pictures use the face, row, and rack chosen on the Elevation tab.

- **SVG**, **PNG**, and **JPG** are the elevation picture, `<name>-elevation.svg`. A very tall picture is saved as numbered PNG or JPG pages so it stays readable. **PNG (transparent)** leaves out the page background.
- **PDF** is a white landscape document. Each row of racks is on its own page, scaled to fit. The site record and the Racks, Devices, Ports, and Power tables follow, each on a new page.
- **Print** prints the same pages, whichever tab is open, and the editor on screen does not change.
- **CSV** is the whole document in one file, `<name>-racks.csv`: a **Site** section, then **Racks**, **Devices**, **Ports** when there are any, and **PDUs**, each with a title row and a header row. It imports back with **Import CSV**. A cell that starts with `=`, `+`, `-`, or `@` is written so a spreadsheet does not run it as a formula.
- **Share (HTML)** is one offline HTML file with the row pictures, the site, and the tables. **Share** in a card's ⋮ menu downloads that same file.

### Rack elevation templates

The Template gallery has a **Rack elevations** section after **Change runbooks**. It ships five starters: Branch network rack, Core network pair, Compute row, Colocation cage, and MDF and IDF closets. Each one has racks, devices at their units, A and B PDUs, and power connections, and opens with no warnings. Every name and address in them is synthetic.

**Use template**, **Create as template**, and the **User created** cards work the same way as [circuit templates](#circuit-templates). The command palette lists each one as **New rack elevation from template:**. Saved rack elevation templates are `<data>/.templates/racks/<id>.json`. `GET` and `POST /api/racks-templates`, `GET` and `DELETE /api/racks-templates/:id`, and `POST /api/racks-templates/:id/rename` list, create, read, delete, and rename them. They are browser routes. `GET /api/v1/racks/templates` lists the built-in and saved templates, and `POST /api/v1/racks` with a `template` id creates a file from one. See [Tool documents](api.md#tool-documents).

### Diagrams that link a rack elevation

A diagram links a rack elevation with **Add from rack elevation**, and tags its nodes with device names. See [Link a diagram to a rack elevation](#link-a-diagram-to-a-rack-elevation). Renaming or moving an elevation rewrites `nerdgram.rackElevations` in each diagram that links it, after the same confirmation as a renamed link target. The elevation itself is not changed by a link or a tag.

### Cable maps that link a rack elevation

**Where used**, after the view tabs, opens a panel above the current view. It lists the [devices other documents use](#where-a-rack-device-is-used), then the cable maps that link this rack elevation with **Rack elevations** on their Schedule tab, each with **Open in cable map**. Under **Patch panels**, each device whose role is **Patch panel** shows its rack, its RU, how many distinct ports the linked cable maps land on it, those ports, and each map with its own count. A cable end lands on a panel when it names the same rack and either the panel's name or an RU the panel covers. Ports compare with case ignored. A cable map that does not link this rack elevation is not counted. **Refresh** reads the library again. With no link, the panel explains how to add one. See [Check a schedule against rack elevations](#check-a-schedule-against-rack-elevations). **Change runbooks**, at the end, lists the change runbooks with a step whose **Target or CI** names this rack elevation, with each step as the steps table numbers it, such as **Rollback 2**, and its task, and **Open in runbook**. See [Steps](#steps).

### Where a rack device is used

Under **Devices**, **Where used** lists each named device that another document names, its rack, and each document with links to the first three places. A link opens that row, or that line of a diagram. The name matches the whole field, with case ignored, in:

| Document | Field |
| --- | --- |
| Diagram | `device:` tags |
| Cable map | The panel at either end of a run, and a fiber cable's A or Z end |
| Circuit inventory | A device and Z device |
| IP and VLAN plan | A host's Device |
| Change runbook | A step's Target or CI |
| Another rack elevation | A device's Name |

- A diagram, cable map, or plan that links rack elevations counts only when it links this one. One that links none counts by name.
- A cable end counts when it names the device's rack, and its building, floor, and room do not disagree with this rack elevation. An end with no rack counts only when the cable map links this rack elevation and one rack holds a device with that name. A fiber cable's end takes its rack from a run patched to it. An end that names a splice point is not a panel.
- Notes, node labels, hostnames, and a target that lists several devices are not read. [Find a value](#find-a-value) finds those.

The list is read when the rack elevation opens, after a device's name or rack is saved, and on **Refresh**.

### Rename a device everywhere

Change a device's **Name** on the Devices tab. When other documents use the old name, a dialog lists them with a checkbox each:

- **Rename in documents** saves the rack elevation, then changes the name in each checked document. If the rack elevation does not save, nothing else is changed.
- **Change only this rack elevation** leaves the other documents as they are.
- **Cancel** puts the old name back.

A document starts unchecked when the name could mean something else, and says why: another rack holds a device with the same name and the document does not say which rack, the document is another rack elevation with its own device of that name, or it is a runbook with an **Outcome**, which is a finished record. The dialog also warns when the rack elevation already has a device with the new name.

A document someone is editing, or one that changed since it was read, is skipped. So is one that cannot be saved as it stands, such as a plan with an overlap that has no approval. The message afterward names what was changed and what was skipped. Each changed document keeps a revision in **History**. A change of case alone does not ask, because names match with case ignored.

`GET /api/v1/racks/usage` and `POST /api/v1/racks/rename-devices` do the same from a script. See [Tool documents](api.md#tool-documents).

## IP and VLAN plans

**IP and VLAN plan** is under **Tools**, after **Rack elevation**, and in the command palette. A plan records a site's VLANs and subnets: prefixes, gateways, DHCP scopes, reserved ranges, VRFs, and the address blocks they come from. It works out masks and usable ranges, checks the plan as you type, and shows which diagrams use each VLAN and subnet. A plan is a `.ipplan.json` file in the library, next to diagrams and the other tools. Keep one plan for the whole network, one per site folder, or both. A diagram, cable map, circuit inventory, change runbook, and rack elevation are never rewritten, moved, or deleted by this tool, except for the diagram tag updates you confirm, described in [Where is this used?](#where-is-this-used). [Git sync](github-sync.md#tool-documents) copies `.ipplan.json` files when you include tool documents. Nothing here scans, pings, or reads a device. Every value is typed, pasted, or imported.

### IP and VLAN plan screen

The screen works the same way as the other tool start screens. It offers **Start an IP and VLAN plan**, **Import CSV**, and the plans already in the library. Search matches the file name, the path, tags, the site and owner, and subnet and VLAN names. **Names only** limits that search to the file name and path. **Grid** and **List**, **Auto-refresh**, **Filter by tag**, the collapsible tag sections, and **Untagged** last behave as they do for cable maps. Each card has a small picture of the plan with the name, the site, and the subnet and VLAN counts, then **Bookmark**, **Present**, **Share**, **Rename**, **Move to folder**, **Duplicate**, and **Delete**. A card can be dragged onto a folder in the left pane. A rename that types another tool's extension is refused.

On the dashboard, plans have their own collapsible **IP and VLAN plans** section after **Rack elevations**, with the same cards, grid and list toggle, and page size choice. Dashboard search, **Select**, tags, trash, **Undo**, folder counts (`2 diagrams · 1 IP plan`), Recent, Bookmarks, and Who's editing include them. Trash has an **IP and VLAN plans** filter.

### Plan, subnets, and VLANs

The editor has seven tabs: **Overview**, **Subnets**, **VLANs**, **Hosts**, **Plan**, **Config snippets**, and **Where used**. **Plan** has folding groups:

| Group | Fields |
| --- | --- |
| Plan | Site, Location or address, Owner or team |
| Allocations | IPv4 allocations, IPv6 allocations |
| Services | Domain name, DNS servers, NTP servers, DHCP servers or relay targets |
| Notes | Notes |

**Subnets** and **VLANs** are grids with the same toolbar as the other tools, including **Columns**, **Filter**, **Group**, **Fill down**, **Bulk edit**, and spreadsheet paste.

| Grid | Columns |
| --- | --- |
| Subnets | Prefix, Name, VLAN, VRF, Gateway, DHCP start, DHCP end, DHCP server or relay, Reserved ranges, Purpose, Location, Status, Notes |
| VLANs | VLAN ID, Name, Purpose, VRF, Status, Notes |

The Subnets grid also shows **Mask**, **Usable**, and **Usable range**, worked out from the prefix, for IPv4 and IPv6. When the plan has [host rows](#hosts), it also shows **Hosts**, the number of host rows in each subnet. Changing a VLAN ID in the VLANs grid changes it on the subnets that use it. **Duplicate** on a subnet leaves the copy's prefix blank, so it does not overlap the original.

**Overview** shows the totals, the checks, and each VRF's address blocks with how much of each block is in subnets and the subnets nested by prefix. Choosing a check or a prefix opens its row.

The checks name a missing or bad prefix, a prefix with host bits set, a VLAN that is not a number from 1 to 4094, listed twice, or missing from the VLANs table, a subnet outside the plan's allocations, a DHCP scope with no start or end, in the wrong order, or covering the gateway or a reserved range, and a reserved range that is not an address or a range or is outside its subnet. These checks never block a save.

### Hosts

**Hosts** is a third grid, with one row per planned address. It is IPAM-lite: it records the plan and is not a live address database. NerdGram does not ping, scan, resolve, or lease anything, and keeps no address history beyond the file's [History](#ip-and-vlan-plan-editor). The grid has the same toolbar as Subnets and VLANs, and **Add host** is also in the command palette.

| Column | What it holds |
| --- | --- |
| Address | One IPv4 or IPv6 address. A trailing `/len`, such as `10.20.0.5/24`, is accepted and ignored |
| VRF | Blank is the global table, as on Subnets |
| Hostname, Device, Interface | Free text. **Device** suggests the device names in the linked rack elevations |
| Role | Gateway, Server, Switch, Router, Firewall, Access point, Printer, Camera, Load balancer, Management, Loopback, Reserved, or Other. Other text is allowed |
| Status | Planned, Reserved, Active, or Deprecated |
| MAC address | `00:1a:2b:3c:4d:5e`, `00-1a-…`, `001a.2b3c.4d5e`, or 12 hex digits |
| Notes | Several lines |

Two read-only columns are worked out:

- **Subnet** is the smallest subnet in the host's VRF that holds the address. **Group** by **Subnet** uses it.
- **Rack** links to the linked rack elevation that lists the host's device.

**Add host** copies the VRF of the last host. It fills in the next free address in that host's subnet, skipping:

- the gateway
- the DHCP scope
- reserved ranges
- addresses already listed in that VRF
- the network address, for IPv4. An IPv6 subnet also skips its first address, the subnet-router anycast address.

**Duplicate** leaves the copy's address blank.

The checks name:

- a host with no address, or an address that does not parse
- an address listed twice in one VRF
- an address in no subnet of its VRF
- the network or broadcast address of an IPv4 subnet of /30 or larger
- an address inside the subnet's DHCP scope
- a **Gateway** role on an address that is not the subnet's gateway
- a bad MAC address
- a device that is not in a linked rack elevation, when the plan links one

The checks never block a save. **Overview** adds a **Hosts** total. When the plan has hosts, each subnet in the tree also shows its host rows and its free addresses. Free means not the gateway, not in the DHCP scope, not reserved, and not a host.

**Rack elevations** in the Hosts toolbar links the plan to `.racks.json` files in the library, up to 50. Linking only reads those files. Once a rack is linked:

- the device check and the Device suggestions use its device names
- **Rack** shows **Open rack**
- **Add from rack devices** adds one host per device **Management address** that the table does not list yet, with the device name, the **Management** role, the `Mgmt` interface, and **Active** when the device is Active, or **Planned** otherwise
- a host whose device has a different **Management address** in a linked rack elevation is flagged, such as **10.40.0.21: device lab-sw-1 has management address 10.40.0.11 in a linked rack elevation.** A device with several host rows passes when any of them holds that address. Otherwise the warning is on its management rows (role **Management**, or an interface named `Mgmt` or `Management`), or on its first row when it has none. Addresses compare with any `/len` ignored, in any VRF

Renaming or moving a linked rack elevation, or a folder that holds one, asks first, as a renamed diagram link target does, then rewrites the link in each plan.

A plan with no host rows and no rack links is saved exactly as before, so older NerdGram versions and scripts read it unchanged. The `/api/v1/ipplans` routes and the MCP plan tools read and write `hosts` and `rackElevations` with the rest of the document. See [Tool documents](api.md#tool-documents).

### Overlapping subnets

Two subnets overlap when they are in the same VRF and their ranges share an address. A blank VRF is the global table, and VRF names ignore case. An edit that makes a new overlap opens **Allow overlap?**, which names the subnets and has a **Note** field. **Allow overlap** keeps the edit and records the approval with the date and the note. **Cancel** throws the edit away.

An allowed overlap stays visible. Both rows get a different background and border, and an **Overlap allowed** badge with the other prefix. **Revoke** removes the approval. An approval is for that pair of prefixes in that VRF only, so changing either prefix needs a new approval. The server refuses to save a plan with an overlap that is not allowed, so another browser, the API, or a restored revision cannot slip one in. Until it is resolved, the editor shows **Not saved** with **Allow overlap** and **Show the subnet**.

### Next free subnet

**Next free subnet** in the Subnets toolbar, or in the command palette, finds the lowest free prefixes of one size inside a block. Pick:

| Field | What it does |
| --- | --- |
| Parent block | One of the plan's IPv4 or IPv6 allocations, or **Another prefix** to type a block such as `10.20.0.0/22` |
| VRF | The VRF to search. **Global table** is a blank VRF. The toolbar starts with the VRF of the selected row |
| Size | A **Prefix length** such as `/24`, or **Hosts**, the number of usable addresses you need. For IPv4, 1 host is a /32, 2 is a /31, and more add the network and broadcast addresses |
| How many | 1 to 64 prefixes |

The dialog lists each free prefix with its usable range and count, lowest first and aligned to its size. Every subnet in that VRF and family counts as taken, whatever its status, and an allowed overlap does not free space, so the result keeps the [overlap protection](#overlapping-subnets). A subnet with the same prefix as the block counts as the block itself. When fewer prefixes are free than you asked for, the dialog says how many are left. **Add subnet** adds one row per prefix with the VRF and the **Planned** status.

The same search is `GET /api/v1/ipplans/next-free` in the [automation API](api.md) and `nerdgram_ipplan_next_free` in [MCP](mcp.md). Both only read the plan.

### Block usage map

**Overview** has a **Tree** and **Map** switch above the address blocks. **Tree** is the nested subnet list. **Map** draws each block as a grid of equal cells, so you can see where the space is used and where it is free. The choice stays in this browser.

- **Which blocks.** Each allocation that holds subnets in a VRF gets a map. Outside the allocations, a subnet that holds smaller subnets gets its own map, and the other subnets stay in the tree.
- **Cells.** A block has at most 256 cells. The cell size is the smallest that fits: a /16 has /24 cells, and a /22 has /30 cells. A cell is:
  - **Used**, colored by the purpose of the most specific subnet that holds it. Colors repeat after eight purposes. **No purpose** and **Several subnets** (smaller subnets that fill the cell) have their own colors.
  - **Partly used**, striped, when it holds smaller subnets and some free space.
  - **Free**, the plain cell.
- **Naming a cell.** Hover or focus a cell to see what it holds, under the map and in its tooltip. The grid is one tab stop: arrow keys, Home, and End move between cells.
- **Clicking.** A used or partly used cell opens its subnet on the Subnets tab. A free cell opens [Next free subnet](#next-free-subnet) with that block and VRF.
- **Under each map.**
  - percent used
  - the number of free ranges
  - the largest free prefix
  - a **Fragmented** badge when the largest free prefix is less than half the free space
  - the free space as the fewest CIDR prefixes, largest first, with up to 16 shown and then **+N more**

Every subnet in the VRF counts as used, whatever its status, the same as Next free subnet. Present shows the map when **Map** is chosen, and Print adds a **Block usage** page for each map.

### Config snippets

**Config snippets**, a tab in the plan editor and a command in the palette, writes VLAN, gateway interface, and DHCP relay config from the plan for **Cisco IOS / IOS XE**, **Arista EOS**, or **Juniper Junos**. Choose the vendor in **Vendor**, and the choice stays in this browser. The text is read-only, with **Copy**, **Download** (`<plan>-<vendor>.txt`), and **Print**. NerdGram never connects to a device.

| Control | What it does |
| --- | --- |
| VRF | **All VRFs**, the **Global table**, or one VRF |
| VLANs | Writes each VLAN with its name. Spaces become `_`, other characters a device name cannot hold are left out, and a blank name becomes `VLAN<id>` |
| Gateway interfaces | Writes an SVI (`interface Vlan<id>`) for IOS and EOS, or `irb.<id>` for Junos, for each subnet with a VLAN and a gateway: description, VRF, address and mask (IPv4) or prefix (IPv6), and `no shutdown` on IOS and EOS. Two subnets on one VLAN share one interface, and a second IPv4 subnet is `secondary` |
| DHCP relay | IOS and EOS use `ip helper-address` (EOS adds `vrf`), and `ipv6 dhcp relay destination` for IPv6. Junos uses `forwarding-options dhcp-relay` server groups and groups, inside the routing instance when the subnet has a VRF |
| Leave out Deprecated rows | On by default |

The relay targets come from the subnet's **DHCP server or relay** column. A subnet with a DHCP scope and no server of its own uses the plan's **DHCP servers or relay targets**, and only the addresses of its own IP family. A subnet with no scope and no server gets no relay.

**No secret is written.** A value the plan does not know is `CHANGE_ME`, the same placeholder as the [design exports](exports.md): the route distinguisher and VRF target of a VRF, and a relay target when a subnet has a DHCP scope and nobody named a server. The text opens with a comment that says so. Names and descriptions are one line with no quotes, so plan text cannot add a command.

A subnet is skipped, with a note under the text, when it has no VLAN, no gateway, a prefix that does not parse, or a gateway outside its prefix. Other notes name a VLAN missing from the VLANs table, a VLAN listed twice, and a server that is not an address. Port and access config, routing protocols, ACLs, and NX-OS are out of scope.

The same text is `GET /api/v1/ipplans/config` in the [automation API](api.md) and `nerdgram_ipplan_config` in [MCP](mcp.md).

### Where is this used?

**Where used** lists the diagrams that link this plan, each VLAN and subnet with the diagrams whose nodes or links carry it, each diagram's tagged elements, and the ports in linked rack elevations that use each VLAN. A diagram links a plan with **Add from IP plan**, described in [Link a diagram to an IP plan](#link-a-diagram-to-an-ip-plan). The tab reloads when the plan opens, after each save, and with **Refresh**. **Change runbooks**, at the end, lists the change runbooks with a step whose **Target or CI** names this plan, with each step as the steps table numbers it, such as **Rollback 2**, and its task, and **Open in runbook**. See [Steps](#steps).

### Change a VLAN ID or a prefix everywhere

Changing a VLAN ID or a prefix that another document uses opens a dialog that lists those documents, with a checkbox each: the diagrams that tag it and, for a VLAN ID, the rack elevations this plan links that have it on a port.

- **Update documents** saves the plan, then changes each checked document: the `vlan:` and `subnet:` tags in a diagram, and the **VLAN** and **Tagged VLANs** of the ports in a rack elevation. If the plan does not save, nothing else is changed.
- **Change only this plan** leaves the other documents as they are. A diagram's layer picker then lists the old value as not in a linked plan, and the rack elevation warns that its ports use a VLAN the plan does not have.
- **Cancel** puts the old value back.

A range in **Tagged VLANs** is split only where it has to be. Changing 25 to 125 in `20-30` gives `20-24,26-30,125`. `all` and `none` stay as they are.

A rack elevation starts unchecked, and the dialog says why, when another plan links it too, or this plan lists the VLAN in more than one row, such as in two VRFs. A rack elevation that this plan does not link is not listed, because the same number can mean another VLAN there. A changed prefix does not change ports, and a circuit's VLAN is never changed: it is often the carrier's number.

A document that someone is editing, or that changed since it was read, is skipped and named. Each document that changes keeps a revision in **History**.

Renaming or moving a plan rewrites `nerdgram.ipPlans` in each diagram that links it, after the same confirmation as a renamed link target.

### IP and VLAN plan editor

The open plan uses the same full-bleed editor as the other tools: the folder breadcrumb, the status pill, **Back to IP and VLAN plan**, **More** (Create as template, History, and Bookmark), and **Export**. Saving, the lock, **Take over**, the conflict dialog, **History**, and **Compare** behave the same way. When the two versions differ, [Escalate to change runbook](#escalate-to-change-runbook) drafts a runbook with one step per changed subnet, VLAN, or host. **Present** (F5) shows the plan read-only. A saved plan is up to 8 MB.

### Import a subnet table

**Import CSV** reads a CSV or tab-separated table with a header row. A plain table is read as hosts when it has an address column (`Address`, `IP`, `IP address`), as subnets when it has a prefix column, and as VLANs when it has a VLAN ID column and no prefix column. Headers are matched by column name and common spellings. A subnet that names a VLAN the file does not list adds that VLAN. A CSV exported from a plan fills the plan fields, subnets, VLANs, and hosts. Review shows the counts and any overlaps before anything is written.

### IP and VLAN plan export

**Export** offers CSV, JSON, PDF, Print, and **Share (HTML)**. **CSV** is the whole plan in one file, with **Plan**, **Subnets**, and **VLANs** sections, plus **Hosts** when the plan has host rows. The subnet facts and the host **Subnet** are extra read-only columns. It imports back with **Import CSV**, which ignores those columns. **PDF** and **Print** put the plan record, then each table, on white pages. **Present** adds a **Hosts** part when the plan has hosts. **Share (HTML)** is one offline HTML file. A cell that starts with `=`, `+`, `-`, or `@` is written so a spreadsheet does not run it as a formula.

### IP and VLAN plan templates

The Template gallery has an **IP and VLAN plans** section after **Rack elevations**. It ships four starters: Small office, Branch office, Campus building, and Data center pod. Every address in them is from a private or documentation range. **Use template**, **Create as template**, and the **User created** cards work the same way as [circuit templates](#circuit-templates). Saved plan templates are `<data>/.templates/ipplans/<id>.json`, served by `/api/ipplans-templates`. They are browser routes. `GET /api/v1/ipplans/templates` lists the built-in and saved templates, and `POST /api/v1/ipplans` with a `template` id creates a file from one. See [Tool documents](api.md#tool-documents).

## Site packages

**Site package** is under **Tools**, after **IP and VLAN plan**, and in the command palette. A site package puts everything about one site on one page: its diagrams, cable maps, racks, circuits, subnets, and upcoming changes. You build it from documents that are already in the library, and you can export it as one archive that opens without NerdGram.

A package is a `.site.json` file in the library, next to diagrams and the other tools. It holds links and a few site details, never copies. A linked document stays where it is, is edited in its own editor, and can be in several packages. Make one package per site, for as many sites as you document. A package never deletes a document it links, and changes one only when you choose [**Link documents**](#link-the-documents-to-each-other). [Git sync](github-sync.md#tool-documents) copies `.site.json` files when you include tool documents.

### Site package screen

The screen works the same way as the other tool start screens. It offers **Start a site package** and the packages already in the library, with search, **Names only**, **Grid** and **List**, **Auto-refresh**, tags, and drag and drop. Search matches the file name, the path, tags, the site name, code, address, and contacts, and the names of the linked documents. Each card has **Bookmark**, **Present**, **Share**, **Rename**, **Move to folder**, **Duplicate**, and **Delete**. **Duplicate** copies the package and its links, not the linked documents.

On the dashboard, packages have their own collapsible **Site packages** section after **IP and VLAN plans**. Dashboard search, **Select**, tags, trash, **Undo**, folder counts, Recent, Bookmarks, and Who's editing include them. Site packages are not in the Template gallery, because a package is a set of links and there is nothing useful to start from.

### Build a site package

- **Site details** are optional: site name, site code, address, contact, contact phone or email, and notes. When a linked rack elevation has some of them on its **Site** tab, **Fill in the empty details** copies them.
- **Add documents** lists every diagram, cable map, rack elevation, circuit inventory, IP and VLAN plan, and change runbook in the library, with search, **Folder**, and **Type**. Tick as many as you like. Those already in the package are marked.
- **Add to site package** is also in the ⋮ menu of every diagram and tool document, and in the bar at the bottom of the dashboard when items are selected. Choose a saved package, or **New site package**. A package that is open in an editor is refused by name. Add the documents there instead.
- **Suggested documents** lists documents that are connected to the package and not in it, each with the reason, such as **linked from Core network**. Nothing is added until you choose **Add**.
- The ⋮ menu of a linked document has **Move up** and **Move down**, which order it among documents of its type, **Choose another document**, and **Remove from site package**, which removes the link only.

### Link the documents to each other

Being in the same package does not make two documents check each other. An IP and VLAN plan is checked against a rack elevation only when the plan links it, and the same is true for a cable map, and for the tags in a diagram. When documents in a package could check each other and are not linked, the site page says how many. **Review links** lists each missing link, grouped by the document it is saved in:

| Link | What it checks |
| --- | --- |
| IP and VLAN plan to rack elevation | Management addresses, port VLANs, and host devices |
| Cable map to rack elevation | Rack names and rack units on cable ends |
| Diagram to IP and VLAN plan, cable map, circuit inventory, or rack elevation | The VLAN, subnet, cable, circuit, and device tags in the diagram |

- Each link says what the two documents have in common, such as **18 of 20 management addresses in the plan**. A diagram is listed only for a document it already matches, because a link to any other would check nothing.
- Some links start unchecked, with the reason. A plan included for only this site's rows is shared, so its racks at other sites would warn. A cable map that also names racks no elevation in the package has would warn about each. Linking a diagram adds `%% nerdgram` lines to it and turns its layers on.
- Nothing is written until you choose **Link documents**. Each changed document keeps a revision in [History](#trash-and-history). A document that someone is editing, that changed meanwhile, or that cannot be saved is skipped and named. The package file is not changed.
- Afterward the dialog lists the links it made and the problems the checks find now, each with a link to the document.

Close the notice with **×** and it stays closed in that browser until another link is missing. **Review links** stays in the toolbar while any link is missing. To remove a link, open the document that holds it and use its own list of linked documents.

`nerdgram site link`, `POST /api/v1/sites/link`, and the MCP tool `nerdgram_site_link` do the same.

### Whole documents and one site's rows

Some people keep one circuit inventory or IP plan per site. Others keep one for the whole company. Both work. **Change**, beside **Included** on a linked circuit inventory or IP and VLAN plan, offers two choices:

| Choice | What is included |
| --- | --- |
| **Whole document** | Everything. The default, for a document that covers only this site |
| **Only this site's rows** | The rows that match a site name, plus the rows you tick, without the rows you clear |

- Circuits match on **A site** or **Z site**, and subnets on **Location**. Type one name on each line. Case and outer spaces are ignored. The first name is the package's site name.
- A row added to the shared document later is included when it matches.
- The dialog shows a live count, such as **12 of 340 circuits**, and why each row is in.
- When only some rows of a linked document match the site name, the page says so and offers **Only this site's rows**.
- When nothing matches, nothing is included. It never falls back to the whole document.

For a plan, the VLANs that the included subnets use come along, and you can tick others. A host comes along when the smallest subnet that holds its address is included. These parts of a shared plan can describe other sites, so they are left out:

- The plan's site, location, notes, and its DNS, NTP, and DHCP servers
- Address blocks that hold no included subnet
- Overlap approvals, unless both subnets are included
- Linked rack elevations that are not in the package

The choice is saved in the package and never changes the shared document. The site page, **Present**, **Share**, and the export all follow it.

A row that you ticked is remembered by its ID and its circuit ID, prefix, or VLAN. If the row is gone after a new import, the page says so and does not include another row in its place.

### Site page

The open package is the site page. It reads the saved version of each linked document, and checks for newer ones when you come back to the window and about every 20 seconds.

- **Upcoming changes** lists change runbooks with no outcome that are in the package, or that have a step targeting a document in it, by planned start. A change that has started and not finished is marked **In progress**. A change whose window has passed stays listed and is marked. One found only through its steps says so and has **Add**. A runbook that targets a document included in part can be about another site, so it is under **Suggested documents** instead.
- **Diagrams** and **Cable maps** are cards with pictures. **Rack elevations**, **Circuit inventories**, **IP and VLAN plans**, and **Change runbooks** are lists, with tables of the circuits, subnets, and VLANs. A type with nothing linked is not shown.
- Every name opens its document, and a circuit, subnet, or VLAN opens on its own row. Back returns to the site page.
- Problems that [Diagram health](#document-checks) found in a linked document are counted beside it.
- A linked document that is not in the library is marked **Missing**, with **Choose another** and **Remove**.

Each table lists up to 500 rows. The export has all of them.

Saving, the lock, **Take over**, the conflict dialog, **History**, and **Compare** work as in the other tools. **Present** (F5) shows the page without the building controls. **Share (HTML)** is one offline HTML file of the page, without the linked documents. Up to 500 documents can be linked.

### Rename or delete a linked document

- Renaming or moving a linked document, or a folder that holds one, asks first and then updates the packages that link it. A package that someone is editing is skipped and named.
- Moving a linked document to the trash lists the packages that link it and asks first. The package then shows it as missing. Restoring it at the same place repairs the link.
- **Where used** in a cable map, circuit inventory, rack elevation, and IP and VLAN plan lists the site packages that link it.

### Export a site package

**Export**, then **.zip or .tar.gz**, lists what the archive will hold before anything is made. It names each document that is missing, cannot be read, or cannot be drawn, each document that is open in an editor, and each link that leads outside the package. You can cancel, or export without them.

```text
Dallas DC/
  index.html                 the site page, with links to everything below
  documents/                 the linked documents, in their library folders
    Dallas/
      Core network.mmd       the original
      Core network.pdf       the same diagram, for anyone
      Core network.png
      Core network.html
  manifest.json              what is included, with library paths and the export time
```

Nobody needs NerdGram or a Mermaid viewer to use it. Each document has copies in common formats beside the original:

| Document | Copies |
| --- | --- |
| Diagram | PDF, PNG, and HTML with pan and zoom |
| Cable map | PDF, PNG, and CSV |
| Rack elevation | PDF, PNG, and CSV |
| Circuit inventory | PDF and CSV |
| IP and VLAN plan | PDF and CSV |
| Change runbook | PDF and CSV |

- The copies come from the same saved version as the original beside them, on white, whatever theme you use.
- The PDF font covers Latin characters only. A document with others also gets an HTML copy.
- `index.html` and every copy open with no internet connection.
- **Original NerdGram files** can be turned off. The copies stay. **Data files of generated diagrams** are off by default, because they can hold rows about other sites.
- The original of a document included in part holds only the chosen rows. It is a valid document of its type, and `manifest.json` marks it `partial`.
- A diagram, cable map, rack elevation, or change runbook is always whole. Check for other sites' names in those before you send the archive.
- Exporting changes nothing in the library. The archive is a download. It is not added to the library or sent by Git sync.

Documents can hold costs, account numbers, serial numbers, and addresses. The archive is not encrypted, so check who will receive it.

Scripts can make the same archive with [`nerdgram site export`](cli.md#use), `GET /api/v1/sites/export`, or the `nerdgram_site_export` MCP tool. See [Site packages](api.md#site-packages) in the API.

## Topology view

### When it opens

A diagram generated from CDP or LLDP, a MAC address table, or Routing (L3) can open a **3-D view** or a **2-D view**. The commands are in **Diagram tools**, and only for those diagrams. They are not in template editing, Present, or the dashboard. Nothing is created until you pick one. The view opens in its own tab and does not change the Mermaid diagram.

The picture is saved as `<name>.topology.json` next to the diagram, and the path is stored in the file header. **Refresh from data**, a later save of the data file, and opening the tab when the data has changed rebuild that file. A refresh you do not apply changes nothing. A diagram you never opt in for stays as it was. If a rebuild fails, the previous picture stays and the tab says why. **Remove 3-D/2-D view** deletes only that file.

### How it looks

Both views use the same starburst, and each device looks like the equipment it is:

| Role | What it looks like |
| --- | --- |
| Router | A chassis with interface cards, vents, and the four-arrow mark |
| Switch | A rack unit with two rows of ports, SFP cages, and the two-arrow mark |
| Firewall | A chassis with a shield and a lit brick pattern |
| Access point | A flat unit on a stand with a Wi-Fi mark |
| Phone | A desk phone with a handset, a screen, and keys |
| Server | A tower of drive bays |
| Other | A small appliance with a light band |

In a routing view, **Upstream** is a cloud. In a MAC view, a switch port is a network jack. The device the paste came from is larger and has a ring around it. A device that is not known is see-through in 3-D and dashed in 2-D. The legend and the neighbor list use a small symbol for each role.

The colours come from the app theme. Router, switch, firewall, phone, access point, server, and other each have their own hue, tuned for light and dark. Links use one colour and a port-channel bundle uses another. In 3-D those colours stay the same from every camera angle. Selecting or hovering a device lights it in the theme accent. A selected device grows a little, and the devices it connects to stay lit while the rest fade.

In 3-D the devices reflect light, cast soft shadows, and stand on a ringed floor. Links are round cables that plug into the side of each device. With more than 80 devices, the models leave out their smallest parts so that the picture stays smooth.

Switching the theme updates both views. A legend sits on the picture. Links are gentle curves, and parallel links between the same pair fan apart. **Link pulses** sends light along each link and makes the status lights blink. In 2-D the status lights hold still with more than 80 devices. When your system asks for reduced motion, the lights stay still and the camera moves at once. Labels are cards sized to the whole name, so a long hostname is not cut off at either end. The card stays wider than that name after the picture is fitted to the pane. **Short names** shows only the first label of the name. The full name stays on the button and in the details. This browser remembers the choice. With nothing saved, a diagram of 24 or more neighbors starts on short names, and you can switch back to the full name.

Each card sits next to its device, offset along that device's spoke. In 3-D the card moves as you orbit so that it does not cover its device, and it stops growing when it is close to the camera. A card that has to move to avoid another card keeps a thin line back to the device. A card that cannot find a free spot stays off until you select, focus, or hover that device. Hovering shows the full name, including when short names are on.

![A synthetic lab in 3-D: a switch, routers, a firewall, access points, a phone, and servers, joined by curved links to the device in the middle.](images/topology-3d.png)

![The same synthetic lab in 2-D, with the same devices drawn from the front.](images/topology-2d.png)

### Controls

The side list shows a role symbol, the platform, the management address, and how many links that device has. Choosing a row or a device highlights that device and its links and quiets the rest. The detail card names the platform, the role, the address, the software, and each interface.

**Top view** looks down on the starburst. **Reset view** returns to the first angle. Both glide there, and both set the distance so that every device and card is in the picture. **Auto-rotate** turns the 3-D picture until you drag it. Drag orbits and stays above the floor, scroll moves, and Ctrl or Cmd with the wheel, or a pinch, zooms. `T` is Top view when focus is not in a text field. The 3-D scene is lit from the theme. There is no separate colour picked for one theme only.

Both views list neighbors, stats, and the device you select, including the management address, software version, and MTU when the paste had them. The diagram and the details panel fill the window, and each one scrolls on its own. The page itself does not scroll. A plain wheel scroll moves the 2-D diagram and pans the 3-D diagram. Shift and the wheel moves sideways. Hold Ctrl or Cmd and scroll, or pinch, to zoom. **Zoom in**, **Zoom out**, and **Reset view** do the same, and `+` and `-` zoom when focus is not in a text field. A short hint on the picture says so.

The line between the diagram and the details panel drags, the same way the sidebar does. The right arrow widens the diagram and the left arrow narrows it. Home, Enter, or a double-click restores the default width. This browser remembers the width. Neither pane can be dragged away. Dragging the line does not pan, zoom, or change the selection. The picture keeps its zoom and selection while the line moves, and the canvas is drawn again at the new size.

**Back to diagram** returns to the editor. When that editor tab is still open, this tab closes and the editor is focused, so you do not get a second editor or the note that the diagram is open in another window. When the editor tab is gone, or this address was opened on its own, **Back to diagram** opens the editor in this tab and the tab stays open. If the browser will not close the tab, it opens the editor here instead. The same control stays available in presentation. **Full screen** and the `F` key fill the window with the diagram, and Escape leaves it. **Presentation** is that same split with the toolbar hidden.

The divider, the scrolling, the zoom, and the selection stay as they were. **Exit presentation** puts the toolbar back. **Back to diagram** stays in the corner. **Auto-rotate** is off until you turn it on. Colors come from the app theme and follow Light, Dark, and Match system.

### Lenses in the topology view

When the diagram has layers on and at least one tag line, a **Lens** row sits under the toolbar. It has the same lens buttons and **View** picker as the [editor preview](#lenses-and-the-layer-picker). With no tag lines, or with layers off, the row is not shown and every device and link is drawn as before. A CDP or LLDP diagram generated with [Tag for lenses](generate-from-data.md#tag-for-lenses) has `l1`, `l2`, and `l3` tags and layers on, so the row is there from the start. Without that option, the row appears once you tag nodes or links, in the [inspector](#inspector) or with `nerdgram tags`.

Choosing a lens or a finer view dims the devices and links outside it, in 3-D and in 2-D, and in 2-D with WebGL off. The layout does not move and nothing is hidden. A dimmed link has no pulse. The hint after the buttons says how many devices are in the view, such as **2 of 4 devices**.

A device matches the diagram node whose label is its name, or else the node whose ID is its name. Parallel links between two devices pair up, in order, with the diagram's links between those two nodes. A device the diagram does not draw, or a link between devices it does not join, is dimmed by any lens but **Everything**.

The topology view reads and stores the lens and view for that diagram in this browser, the same ones the editor uses. A pick in either tab is followed by the other one. Tags edited in the editor show up when you come back to the topology tab. The lens never changes the Mermaid file or `<name>.topology.json`. The lens row is hidden in presentation, and the dimming stays.

### Routing and MAC views

A Routing (L3) diagram opens the same views. That includes a `show ip route` paste and a diagram built from an OSPF database or BGP-LS. Routers keep the router shape. A link is an adjacency or a shared subnet, labeled with the subnet and, when the paste has it, the cost and protocol. Prefixes stay collapsed when a router has more than a few, so a large table does not flood the view. A default route or a BGP or external prefix points at an **Upstream** cloud. A next hop whose router is not in the paste is an **Unknown neighbor**, drawn with a dashed outline that follows the theme.

The side panel says how much of the fabric was seen, for example route tables for 3 of 7 routers, or whether an OSPF area is complete or partial. A link seen from only one side stays on the view and says so in the details. One routing table is enough: the local router, its connected subnets, the next hops, and the upstream cloud. When Trace path has a result for this diagram, **Highlight trace path** marks those hops, including a hop that leaves known data.

A MAC-table diagram opens the same views as a port inventory. The switch is the hub, each port is a spoke, and the learned MAC is a leaf. A port with 8 or more MACs is one **uplink (N MACs)** node. The vendor name comes from a bundled IEEE snapshot, so the view works offline. The image ships that snapshot. If the file cannot be read, the view still opens and every unmatched vendor is Unknown. The snapshot date is shown on that view. **Refresh vendor data** downloads the IEEE MA-L, MA-M, MA-S, and CID tables into a local cache and rebuilds the open view. It never runs by itself. A locally administered MAC is **Private/random**.

A well-known virtual or protocol MAC, such as VMware, HSRP, or VRRP, keeps that name. Anything else with no assignment is **Unknown vendor**, drawn with the same dashed outline as an unknown neighbor. A guess such as phone or camera is a hint in the details, next to the MAC, VLAN, and port.

### Limits

The canvas is measured after the panes are laid out. It is never drawn at 0×0. The drawing buffer stays within 4096 pixels on a side, including a 1920×1080 window and a 3440×1440 window. A long neighbor list scrolls in the details panel and does not stretch the picture. CDP detail and LLDP detail at 10, 50, 100, and 200 neighbors, including parallel links, parse and lay out in under a second. The picture stays a starburst. Each layout step is limited, so a capture of 100 or more neighbors still draws instead of flying past the camera. If a layout ever stops being a finite picture, the tab says so.

The view does not add a neighbor cap of its own. The data file limit is still 4 MiB, about 3,000 CDP detail neighbors. If the 3-D view cannot render, the tab says why and offers **Switch to 2-D**. It does not swap over by itself, and it does not leave a blank picture. Three.js is bundled with the app and loads only on that tab. A browser without WebGL shows that reason and the same switch. Rename, move, duplicate, delete, and trash keep the file with the diagram, the same way they keep the CDP or LLDP file.

## Linked diagrams

### Link to diagram

A node can open another diagram. The link is Mermaid's own `click` line, so the file stays valid Mermaid. **Link to diagram** in **Diagram tools**, and the same command in the command palette, picks a diagram from this library and inserts a path relative to the diagram you are editing. The finder uses the same search as the dashboard: file name, path, title, tags, description, notes, and the words in the diagram. The library is a folder tree under that box. Folders open and close, the current diagram is marked **This diagram**, and the tree scrolls on its own so the dialog stays on the screen. The tree uses the same rows and folder icons as the folder list in **Use template**.

Arrow keys, Home, and End move through it, and Enter picks a diagram. Escape closes the picker. The link mark uses the same Light, Dark, and Match system colors as the rest of the app. A missing target stays a quieter dashed mark.

![A flowchart node named Atlanta carries the link mark, and the click line is visible in the code editor.](images/linked-diagrams.png)

```text
flowchart LR
  Core[Core] --> Atlanta[Atlanta]
  click Atlanta "Sites/Atlanta.mmd" "Open Atlanta"
```

### The click line

The link is that `click` line in the code editor. There is no Remove button. The file stays plain Mermaid. Delete the line to remove the link. The link mark and the drill-down go away. Change the target by editing the path in the quotes.

Before:

```text
click Atlanta "Sites/Atlanta.mmd" "Open Atlanta"
```

After the node opens the core site instead:

```text
click Atlanta "Sites/Core.mmd" "Open Core"
```

### Paths

The path is counted from the folder that holds the current diagram. `Sites/Atlanta.mmd` written in `WAN.mmd` is that file. `../WAN.mmd` written in `Sites/Atlanta.mmd` is the overview. The last quoted string is an optional tooltip. An older `nerdgram:Sites/Atlanta.mmd` line, and the older `diagram:` prefix, still open. Those are counted from the library root, which is the data directory. The strings are in the `.mmd` file, so Git sync copies them with the diagram and they still resolve after a pull.

### Opening a link

A linked node shows a small link mark in the preview and in presentation. Clicking it opens that diagram in this window. The trail along the top of the preview, and again in presentation, is the path you took, for example **WAN > Atlanta > Rack 3**, with **Back** and **Forward**. It does not open a new tab. Presentation keeps that drill-down in the same full-screen view.

The sample pair is `WAN.mmd` and `Sites/Atlanta.mmd`. Click Atlanta on the overview to open the site.

### Links panel

**Links** in **Diagram tools** lists **Links to** and **Linked from** for this diagram, including when Diagram info is closed. A missing file, or a path that leaves the library, is named there in the same quiet words as the preview. **Diagram info** lists those links too. The panel, the health finding, and the rename and move confirmation follow Light, Dark, and Match system. A link you can open, a missing target, and the confirmation buttons keep a readable color when you point, press, focus, or disable them.

### Autocomplete and warnings

On a `click` line, autocomplete offers the diagrams in the workspace, with the relative path first. A missing target is a warning in the problems list and on **Diagram health**, with a hint to use **Link to diagram** or **Repair links** when the file was renamed. Clicking it shows that message on the current diagram instead of opening a blank page.

### What is not a diagram link

Only a library-relative `.mmd` path is a diagram link. An absolute path, and a `..` that leaves the library, are refused. `javascript:`, `data:`, `file:`, and an `http` or `https` address are not opened. The node shows a quieter mark, and a short note says the link stays in this library. There is no error banner. Mermaid's security level is unchanged.

**Links stay inside one library.** A link is part of the files in that folder, so it still works when you copy the library, share it on one process ([Mode A](team-use.md#mode-a-one-instance-on-the-lan)), or share the folder across installs ([Mode B](team-use.md#mode-b-several-instances-on-one-library)). It also cannot point at a path or address outside that folder.

### Repair links

Renaming or moving a diagram inside the app asks first, and lists the diagrams whose click lines would change. The folder list is hidden while that confirmation is open. Escape returns to the list and moves nothing. Confirming updates those lines. A diagram that is open in an editor is skipped and named afterward, on one shared process and on a shared folder. A rename from the file manager, `git mv`, or a Git sync pull does not, so those links break. NerdGram remembers the path and content hash of each diagram it has seen, in `<data>/.meta/diagram-sightings.json`. **Repair links** compares that memory with the files now on disk.

A path that disappeared and a new file that appeared in the same gap are a match when the content is the same, or, if the content is not, when the file name is the same and only one file fits. The dialog lists every rewrite. When the data file moved into the diagram's new folder, the same confirmation updates `nerdgram.source`. Confirming it saves those diagrams the same way an edit does, including revision history. Cancel, a dry run, or a preview writes nothing. If two files fit equally well, both are listed and neither is chosen. The same preview is `GET /api/link-repairs`, `GET /api/v1/link-repairs`, and `nerdgram repair-links`.

### What can navigate

Only `nerdgram:`, `diagram:`, and a relative `.mmd` path navigate inside the app. An absolute path does not. `javascript:`, `data:`, `file:`, `http`, and `https` stay on the current diagram, with a short note. A path that would leave the data directory is blocked the same way as a file operation. Links stay inside one library so a copied or shared folder still resolves, in both a shared process and a shared folder, and so a click cannot leave that folder.


## Thumbnails, find, and shortcuts

### Thumbnails

Dashboard cards keep a thumbnail of each diagram. The whole drawing fits on the card. A drawing whose colors would not show on the card, such as a dark theme in the light appearance, gets a page of its own behind it. The first time a card is on screen, the app draws it. After that, the picture is saved under `.meta/thumbs` and reused until the diagram changes. Scrolling a large folder only draws the cards you are about to see. A diagram that cannot be drawn shows “Preview unavailable” and a **Parse error** badge, and the card border turns the same red. A broken YAML header is not that failure. The grid and the list both say **Settings error**, the border stays red, and the thumbnail still draws the diagram when the body can be drawn.

Under the name, the card and the list row also say **Settings need a fix**. Hovering that pill names the settings block (front matter) and the line when one is known. A diagram Mermaid cannot parse says **Parse error** in the list, with the same red pill and red border as the card. Unmuted warnings show a yellow pill and a yellow border in both views. Muted warnings and a clean diagram stay plain. Those counts come from the workspace check in [Diagram checks](#diagram-checks), not from a separate check on each card. The rest of the grid stays up.

### Shortcuts

**Ctrl** below means **Cmd** on a Mac. Find and go-to-line apply while the code pane is focused. The command palette applies everywhere except during presentation.

### Find in the preview

**Ctrl+F** in the diagram preview, or in Present, finds a node by its name or id. An IP, platform, or interface matches when the diagram names a data file in its own folder (`.cdp`, `.lldp`, `.route`, `.csv`, `.json`, `.network.json`, or `.txt`). The picture usually shows hostnames only, so those values are read from that file and mapped back to the node. The read returns only the file named in `nerdgram.source.file`, in that same folder. `GET /api/file` still accepts only `.mmd`. A diagram with no data file does not match an IP. The match is centered, zoomed in, and outlined.

**Next** and **Previous**, or Down and Up, move through the matches. Enter moves to the next one. **Esc** closes the box and leaves Present open. In Present the box sits in the top-right corner, including on a narrow phone, and does not take a column beside the diagram. The same Ctrl+F while the code pane is focused stays with the code editor's own find.

### Large diagrams

A diagram of about 200 nodes or more shows **Rendering 1,001 nodes…** with **Cancel** on the preview, in Present, and during export, before the draw starts. Mermaid draws on the page's main thread, so the elapsed time does not tick during that draw. Cancel during the draw is kept and applied when the draw returns: the picture is dropped, and the editor says the render was cancelled. That notice stays on top of a preview that was already drawn, and the next successful render clears it. Leaving Present with Esc, or leaving fullscreen, while a draw is still running does the same thing. A smaller diagram shows no overlay.

| Action | Keys |
| --- | --- |
| Command palette | Ctrl+K. The **Commands** button does the same thing when the browser takes the shortcut. |
| Undo | Ctrl+Z on the dashboard, while an Undo toast is showing and focus is not in a text field. |
| Find | Ctrl+F |
| Find next | Ctrl+G or F3 |
| Find previous | Ctrl+Shift+G or Shift+F3 |
| Close find | Esc, while the find panel is open |
| Select matches of the current selection | Ctrl+Shift+L |
| Go to line | Ctrl+Alt+G |
| Comment or uncomment | Ctrl+/ |
| Present | F5, or Ctrl+Shift+Enter |
| Address bar | Ctrl+L stays with the browser. The app does not bind it. |

### Find and replace in the editor

The find panel can match case, whole words, or a regular expression, and it can replace one match or all of them in the open diagram. **Replace across diagrams** on that panel opens the workspace replace with the same search filled in. The editor does not change any other file.

On Windows, AltGr is reported as Ctrl+Alt. On a layout where AltGr+G types a character, Ctrl+Alt+G can type that character instead of opening Go to line. Use **Go to line** in the command palette.

### Palette actions

The palette lists the actions already in the app: new diagram, paste, folder, import, generate from data, refresh from data, search, replace across diagrams, undo, open, rename, move, duplicate, trash, restore, diagram info, apply style preset, save style as preset, link to diagram, history, theme, export, present, find, go to line, templates, Git sync, About, and check for updates. **Undo** is listed on the dashboard while an Undo toast is showing. Template, sync, and update commands do not add a shortcut. The app also leaves Ctrl+D for the browser bookmark and does not bind F11.

## Search

### Sidebar search

A 320px page does not scroll sideways. The sidebar search box is labeled **Search**. It matches file names and paths, titles, tags, descriptions, notes, and the visible text in a diagram: node and edge labels, subgraph titles, sequence messages, and similar labels. It does not match a diagram only because the file says `flowchart` or `sequenceDiagram`. Results show the matching text. Opening a result jumps to that line in the editor. The command palette uses the same search, and also [finds a value](#find-a-value). **Names only**, under the search box, limits the dashboard to file names and paths. Diagrams in the trash are not included. The gallery has its own search. Dashboard search does not list the bundled templates.

Dashboard search pages **Diagrams** and **Cable maps** separately, with the same sizes as the folder lists. The heading count is every match. A new query, **Names only**, or a tag or **Layered only** filter returns to the first page. The old “Showing the first matches.” line is gone. Opening a result leaves the dashboard. Browser Back opens the dashboard again with an empty search box, so that result page is not restored. The command palette and link finder still use the unpaged search, which returns at most 40 hits.

### Find a value

Engineers often start from a value, not a document. With **Names only** off, dashboard search also looks inside every cable map, circuit inventory, change runbook, rack elevation, IP and VLAN plan, and site package, and lists each one whose fields hold the value, in its own section. The card says where the value is and in which field, such as **Cable C-12 · Circuit CKT-1001** or **Device core-sw1 · Serial SN-0001**, and counts any other matches in that document. A match on the file name, path, name, or a tag keeps its own label. Search understands a few kinds of value:

- An IPv4 or IPv6 address, such as `10.20.30.7`, matches a subnet that holds it and a host with that address.
- A prefix, such as `10.20.0.0/16`, matches that subnet, the subnets and hosts inside it, and a larger block that holds it.
- `VLAN 30`, `vlan:30`, and a bare `30` match VLAN fields, including lists such as `10, 30` and ranges such as `20-40`, and `vlan 30` written in text.
- Anything else, such as a circuit ID, a serial number, an asset tag, or a device name, matches with case ignored.

A card found by its value opens the document on the first match:

- A cable map opens the schedule filtered to the Cable ID, **Fiber strands** on that fiber cable, or **Splices** on that splice point.
- A circuit inventory, change runbook, rack elevation, or IP and VLAN plan opens the tab and the page that hold the row, with the cursor in the matched field. A match in the change record, **Site**, or **Plan** form opens the group that holds the field.
- A column the document hides, such as **Serial** on rack devices, shows while you are there. The document's **Columns** choice does not change.

A card found by its file name, path, name, or a tag opens at the top. The link holds the place, so a copied link opens there too. A row that was deleted since then opens the tab and moves nowhere.

The command palette finds values too. Press **Ctrl+K**, or **Cmd+K** on a Mac, and type two or more characters. Each value row shows the document, its kind, the row, the field, and the value, and opens on that match, also when the document is already open. The palette lists at most 12 value rows and 3 for one document, exact matches first. It lists a diagram by value for an address, a prefix, or a VLAN, and opens it on the source line. A diagram that the text search already lists is not repeated.

On the dashboard, diagrams keep their own text search. The server reads the library on each search and keeps no index. It lists at most 200 documents and 20 matches in each. The same search is `GET /api/v1/find`, `nerdgram find`, and the `nerdgram_find_value` MCP tool, which also look in diagram source lines. See [API](api.md), [CLI](cli.md), and [MCP](mcp.md).

### Replace across diagrams

**Replace across diagrams**, on the dashboard, on the editor's find panel, and in the command palette, replaces text in more than one diagram. The default scope is every diagram. You can limit it to the current folder, with or without subfolders, and uncheck diagrams or individual matches in the preview. Match case, whole word, and regular expressions (including `$1` in the replacement) match the editor's find bar. The default search is the diagram body. **Include front matter** also searches the YAML header. Hidden files, `.meta`, the trash, and templates are never changed.

Nothing is written until you preview and then replace. The preview shows each match with the line before and after, and a total such as “23 replacements in 9 diagrams”. A long list shows the first matches and says how many were left out. Those unlisted matches are still replaced in a diagram you leave selected. After the replacement, each diagram is checked. One that would not parse, or that gains a new error, is unchecked. A diagram generated from a CSV, JSON, network JSON, CDP, or LLDP file warns that **Refresh from data** would overwrite the change. A match inside a node id, a `click` target, or a path is marked, because changing an id can break styles or links from other diagrams. The data file itself is not edited.

Replace saves each selected diagram the usual way, so the previous text is a revision first. Thumbnails, search, link sightings, and Git sync then update as they do for any save. A diagram open in an editor is skipped. A file that changed after the preview is skipped. The summary lists what changed and what was skipped. **Undo this replace** restores that batch and skips any file edited since. One diagram can also be restored from History.

### Replace API

`POST /api/replace/preview`, `POST /api/replace/apply`, and `POST /api/replace/undo` do the same work. Apply sends each file's preview hash and any match ids to skip. The same paths are under `/api/v1` (`/api/v1/replace/preview`, `/api/v1/replace/apply`, `/api/v1/replace/undo`). Preview needs a read token. Apply and undo need a read-write token. Mutating calls need `Content-Type: application/json`. `nerdgram replace` prints the preview. `--yes` applies it. See [docs/cli.md](cli.md).

## Presentation

### Opening Present

**Present** shows the diagram on its own, using the theme, look, and layout stored in the file. The title is the front-matter title when the file has one, and the file name otherwise. The control bar can hide the title. Node labels use the same inner padding as the preview, including a long IPv6 address.

In the editor, use **Present** on the preview toolbar, press **F5**, or press **Ctrl+Shift+Enter** (**Cmd+Shift+Enter** on a Mac). **Present diagram** is also in the command palette. On the dashboard, the palette lists **Present:** and the diagram name next to **Open**. That opens `/present/` for that file. The browser tab reads **Present ·** the diagram name. **F5** is the browser reload key. NerdGram uses it for presentation only when a diagram is open and the cursor is not in a form field (search, rename, diagram info, go to line, or the command palette). It does work from the code pane.

On the dashboard, the new-diagram page, and the reference, F5 still reloads the page. Ctrl+F5, Alt+F5, and Shift+F5 stay a reload. Pan and zoom keys do not run while you are typing in the editor. They run only during presentation.

### Leaving and drill-down

**Esc** or **Exit** leaves presentation and returns to the editor or the dashboard. If the browser is showing its own fullscreen and blocks the first Esc, press Esc again or use **Exit**.

A linked node drills into that diagram without leaving full screen. **Back**, **Forward**, and the trail (**WAN > Atlanta > Rack 3**) move through the diagrams you opened. The control bar still hides until you move the pointer or press Tab. Leaving presentation returns to the diagram you started from.

On the dashboard, **Present** on a card or a list row opens that diagram without the editor. The address looks like `/present/Welcome.mmd`. Presentation does not save the file and does not take the editor lock. A template opens at `/templates/present/<id>` and is not copied.

**Present** on a cable map, circuit inventory, change runbook, rack elevation, IP and VLAN plan, or site package card works the same way. That covers the dashboard, each tool's start screen, and list rows. It opens `/present/<path>`, such as `/present/Changes/Core swap.runbook.json`, in full screen. It is read-only, does not save the file, and does not take the edit lock, so a teammate who opens the document can still edit it. While the document loads, the screen says **Opening** and the file name. A file that cannot be read says **Could not open** and the reason. **Exit**, **Esc**, or leaving the browser's full screen returns to the view you left, such as the same dashboard folder or start screen. A direct link returns to the dashboard. **Present** inside a tool's editor still opens there, and **Exit** returns to that editor.

### Control bar

The bar hides after about 2.5 seconds. Move the pointer, or press Tab, to bring it back. It has zoom in, zoom out, the zoom percent, rotate left, rotate right, fit, title, full screen, and exit. On a narrow window, about 520 pixels and below, the bar is one row under the diagram. Rotate, title, and full screen move into **More**. Fit uses the height above that bar. A wider window keeps every control on the bar, over the diagram.

### Fit modes

**Fit** cycles the sizes that change the picture. **Fit page** shows the whole diagram. **Fit height** matches the height, up to 200%, and lets you pan sideways. That is the readable size for a wide diagram on a phone. **Fit width** matches the width, up to 200%, and lets you pan up and down. That is the readable size for a tall diagram. The first click leaves **Fit page** for whichever of those two shows more. **Fit** skips a mode that matches **Fit page**, and it skips one that would only stop at 200% without showing more than **Fit page**. The button name is the mode you are in. **0** or **F** still clears zoom, pan, and rotation and returns to **Fit page**.

### Phone

On a phone, a pinch zooms around the point between your fingers. One finger pans once you have left the page fit, including after **Fit height** or **Fit width**. A double-tap switches between **Fit page** and 100% at the place you tapped. A mouse wheel, keyboard, and **Rotate** stay as they are on a desktop.

A very wide diagram in portrait shows a short note under the diagram: turn the phone, or use **Fit height** and pan sideways. **Dismiss** hides that note for the rest of this browser session. The note sits between the diagram and the bar, so it does not cover the picture.

| Action | Keys and pointer |
| --- | --- |
| Zoom toward the pointer | Mouse wheel, a trackpad pinch, or a two-finger pinch on a touch screen |
| Zoom toward the last pointer position, or the center | + or =, and - |
| Pan | Drag, one finger after you have zoomed, a trackpad two-finger scroll, W A S D, or Shift+arrow |
| Pan after you have left the fitted view | Plain arrow keys. At **Fit page** they do nothing, so a later slideshow can use them for the next diagram. **Fit width** and **Fit height** leave that fitted view, so the arrows pan. |
| Switch between fit page and 100% at the tap | Double-tap on a touch screen |
| Rotate 90° | R clockwise, Shift+R the other way. Alt+drag rotates by any angle. |
| Cycle the fit modes that change the size | **Fit** |
| Fit page, and clear zoom, pan, and rotation | 0 or F |
| Leave | Esc or **Exit** |

### Zoom limits

Zoom from the keys and buttons stays between 10% and 800% of the diagram's own size. **Fit page** can go outside that range so the whole diagram is visible. **Fit width** and **Fit height** stop at 200%, and they never go above 800%. A quarter turn uses the rotated size, so a tall diagram turned sideways fills a landscape screen. If fullscreen is unavailable, the diagram still fills the window. **Full screen** tries again after a click. A bad header or a diagram that cannot be drawn shows the error. The last good picture stays up when a later refresh fails. Animated fades are skipped when the system asks for reduced motion.

## Path tracing

### Trace path panel

**Trace path** is in **Diagram tools** on a flowchart. It opens over the canvas. **From** and **To** each list the nodes Mermaid parsed. A chip shows the label once, and the id only when it is not the same as the label. That includes a node that is only named in a chain such as `A --> B --> C`. Clicking a chip fills that field with the label and marks the chip. The same node is outlined in the preview. Typing narrows the list, and a whole name or id picks that node. When several nodes share the name, choose one from the list. Up and Down move through it, and Enter uses the highlighted chip. **Trace** highlights the path. **Clear** empties From and To and removes the highlight and the outlines.

**Cancel**, or a click outside the panel, closes it and leaves that highlight. Escape closes the panel. **Trace path** is also in the command palette. The file, `<data>/.meta/`, and the server are not changed. Switching to another diagram drops the pick. Present, thumbnails, and the exports are not affected. The node search and Source-jump stay as they are.

### Routing tables

When the diagram was generated from `show ip route` and both nodes are in that table, the path is a route-table walk. The result says so, and that it reflects routing data only, not ACLs, PBR, NAT, or other policy. The saved paste is read again with the same parser that built the diagram. A host uses its IP. A device tries each of its local addresses in the order they appear in the file, and the first one that is delivered is the one shown. At each device the longest matching prefix is used. A local address ends the walk.

A connected subnet continues to the device that owns the address, or to the host that ARP and MAC data placed on a port. Several next hops of that same length are all followed. The walk stops on a loop, or after 16 hops. The list shows each hop with the prefix, the protocol, and the next hop. A hop that has no drawn link is still listed, with a note. A destination with no route says where the walk stopped. A next hop that belongs to no pasted device stops at that unknown-next-hop node, for example **Stopped at unknown next hop 192.0.2.1**. That is not a delivered path, so another local address on the destination is still tried.

Neither result is replaced with a path along the drawn links.

### OSPF and BGP-LS

When the diagram was generated from an OSPF link-state database or from BGP-LS, the path is link-state SPF over the link costs. The result says **Link-state SPF from costs**, and that it reflects routing data only, not ACLs, PBR, NAT, or other policy. The source and destination can be routers, or a prefix drawn on the diagram. A prefix is attached to the router that advertised it. Equal-cost paths are all listed. Each hop shows the router and the cost of the link used to reach it, and the result shows the total cost.

An inter-area prefix is traced to the ABR that advertised the summary, then through the other area when that area's database was pasted. Otherwise the walk stops at the ABR and says the destination area is not in the paste. An external prefix stops at the ASBR, with a note. A destination that the pasted links cannot reach stops with that message. It does not guess a path along the drawn links.

### Drawn links

Anything else uses the links in the diagram: no routing file, a file that is not a routing table, or a node that is not in the table, such as a subnet, a stub, or a box you added. The result says it was drawn from the links, not from routing data. Each hop in that list shows the node label and its id. The path is the shortest by the number of links. Every link can be followed in either direction. When two paths are the same length, the one that uses the earlier link in the source is kept. If there is no path, the preview says so. When layers are on and a view other than All is chosen, this walk uses only the links that view shows.

### Not supported

IPv6, VRFs, and administrative distance are not supported on a show ip route walk. OSPF and BGP-LS traces use the link cost. Tracing to an address that is not a node is not supported. Nothing is fetched from the network.

## Share a diagram

### HTML file

**HTML** in the editor's Export menu, and **Share** in the ⋮ menu of a dashboard card or list row, download one `.html` file. `nerdgram render file.mmd -o file.html` writes the same kind of file from a diagram on this computer. The page holds the diagram as an inline SVG, plus the title and description from the file. Node labels and subgraph titles are SVG text, not HTML inside the picture. It opens in a browser with no network. Drag pans. The scroll wheel zooms. There is no editor in the file, and it does not call NerdGram. A label is text. A `url()` or an `@import` in the diagram's theme CSS that points off the page is removed. A diagram that is not ready to draw is not exported.

**Share** in the ⋮ menu of a cable map card or list row, in Grid or List, on any page, and in search results, downloads one `.html` file for that map. **Share (HTML)** in the cable map editor's Export menu writes the same file. The page has the map name, the grid and rack pictures with their export colours inlined, and the cable schedule as a table. It uses the same page background and text colour as a diagram share file, so it stays readable in a light or dark theme. It does not call NerdGram, and it does not load anything from the network. `nerdgram render` still writes a diagram HTML file.

### Other formats

The API still renders SVG or PNG. HTML is built from that SVG on this computer. JPG and PDF stay in the browser export menu.

## Suggest groups

### In the editor

**Suggest groups** is in **Diagram tools** on the preview header. On a flowchart it opens a preview. It can propose a site, a tier (core, distribution, or access), a zone or VLAN, or a shared name prefix. Each node is offered once, in that order. A group needs two nodes. Nothing is written until you accept, and you can uncheck a group first. Escape closes the preview the same way Cancel does, and focus returns to the control that opened it. Accepted groups are ordinary Mermaid subgraphs. Cancel leaves the file as it is.

### Nodes already grouped

A node that is already in a subgraph stays there. That includes a subgraph you wrote, a group column from generate-from-data, a CDP or LLDP group, and a Visio group or Lucid container that came in as a subgraph. If the suggested title matches a top-level subgraph, the new nodes are added to that subgraph instead of starting a second one with the same title. A nested subgraph with that title is left alone, and those nodes stay ungrouped. A diagram that is not a flowchart explains that and does not change.

### Command line

`nerdgram cluster file.mmd` prints the same preview and does not write. `nerdgram cluster file.mmd --accept site:Atlanta -o grouped.mmd` writes a copy. `--accept all` takes every suggestion. The original file stays put unless you name it with `-o`.

## Template gallery

### Opening the gallery

**New diagram** on the dashboard, **Browse templates** on the Paste Mermaid page, **Template gallery** in the sidebar, and the command palette all open the gallery at `/templates`. The gallery header is **About**, **Docs**, **Commands**, and **Back to dashboard**. It does not include **Paste Mermaid**. The command palette still lists **Paste Mermaid**. The palette lists **Open template gallery** and **New from template:** plus each template name. Those commands do not add a shortcut.

### Categories

The gallery opens on an overview of categories. It does not list every template at once. Each category is drawn as a folder, with a tab and the edges of papers showing above the front. The folder shows the category name, one line about what it holds, and how many templates are inside, such as **15 templates**. It does not show a template preview or diagram types, so a folder never looks like a template. The folders sit on three shelves:

| Shelf | Categories |
| --- | --- |
| **Diagrams** | Network, Software, Internet & Cloud, Security, OT & Industrial, Data Center, Operations & Planning, Project Planning, Workflows, Data, Analytics & Frameworks, AI & ML |
| **Tools** | Cable maps, Circuit inventories, Change runbooks, Rack elevations, IP and VLAN plans |
| **Yours** | User created |

Every category has a folder, including one with no templates. An empty folder has a dashed outline, no papers, and says **No templates yet**.

With **List** chosen (see [Grid and List](#grid-and-list)), each shelf shows one row per category instead: a small folder, the name, the same one-line description, and the count. An empty category's row has a dashed outline. Rows open a category the same way folders do.

**Sort**, beside the Type and Tag menus on the overview, orders the categories:

| Sort | Order |
| --- | --- |
| **Gallery order** | The order in the table above. This is the default. |
| **Name, A to Z** | By category name. |
| **Name, Z to A** | By category name, reversed. |
| **Most templates** | Largest count first. Categories with the same count sort by name. |
| **Fewest templates** | Smallest count first, so empty categories lead. Ties sort by name. |

Each shelf is sorted on its own, and the shelves stay in the order Diagrams, Tools, Yours. The category list beside an open category and the groups of search results follow the same order. The choice is saved in this browser and is not stored on the server. Sort is not shown inside a category.

Click a folder to open that category. The address becomes `/templates?category=<name>`, so Back returns to the overview and a link opens the same category. Older links that end in `#template-<category>`, such as `/templates#template-cable-maps`, open that category too. The category view has:

- a breadcrumb, **Template gallery / <category>**. **Template gallery** returns to the overview.
- a list of every category on the left, with counts, grouped by the same shelves. The open category is marked. On a narrow window the list is a row of chips above the templates that scrolls sideways and keeps the open category in view.
- the category name, its template count, and its one-line description.
- the templates, under subgroup headings when the category has them. See [Subgroups](#subgroups).

An empty category says “No templates here yet.” User created also says to open a diagram, cable map, or circuit inventory and choose **Create as template**.

### Search and filters

The search field, the **Type** menu, and the **Tag** menu sit in one toolbar on both the overview and a category. They always cover the whole gallery, wherever you use them. The Type and Tag menus list every type and tag in the gallery. **Clear** appears while any of them is set.

- On the overview, the folders are replaced by the matches, grouped by category, with a count such as **3 templates match across the gallery.**
- In a category, the matches replace that category's list. The open category's matches come first, marked **This category**, followed by the other categories. The breadcrumb and the category list stay, so you can see where you started.
- Each other category's group has **Open category**. Opening a category from a group, a folder, the category list, or the breadcrumb clears the search and the menus, and shows that whole category.

Search matches the name, description, tags, category, subgroup, and diagram type. When nothing matches, the page says so and offers **Clear search and filters**, which returns to what you were browsing.

### Grid and List

**Grid** and **List** sit at the right of the toolbar, with the same names as the dashboard's view switch. On the overview, Grid shows each category as a folder and List shows one row per category. In a category and in search results, Grid shows a card per template: a preview, the name, a short description, the category and diagram type, and the actions. List shows one compact row per template: a small preview, the name, the description, tags, a diagram type chip, and the same actions. The choice applies to the overview, every category, and search results. It is saved in this browser, and Grid is the default. It is not stored on the server. A choice saved by an earlier release, when Grid was called **Cards**, opens as Grid.

### Subgroups

A category can split its templates under headings. Each heading shows a count. Network has **Topologies** and **Protocols & specifications**. Project Planning has **Schedules & Boards** and **Trees & Brainstorming**. Workflows has **Specialized Flows** and **Data & Metadata**. Data, Analytics & Frameworks has **Charts & Flows** and **Analysis Models**. AI & ML has **Agents & Pipelines**, **Model Architectures**, and **Evaluation & Data**. A shipped template names its heading with `group` in the `nerdgram` front matter block. Headings appear in the order of their first template. A template with no group, in a category that has groups, is listed last under **More templates**. A category with no groups is one list. User templates have no subgroup.

### Cards

Each template shows a preview, the name, a short description, a category, and the diagram type. **Present** opens a diagram template full screen without copying it. Shipped templates have no Edit, Rename, or Delete.

A diagram template's preview is drawn from its Mermaid source. A template for one of the tools has no Mermaid source, so its preview is a small picture drawn from the template's own document, and its counts and summary sit in the line under the description:

| Template | Picture |
| --- | --- |
| Cable map | Each building as a column with its floors stacked, top floor first, and its rooms or closets as boxes. Runs between two rooms are one line with a count, such as **×6**. Fiber is the accent color and copper is the warm color. A run past a building in between arcs over it. When every run stays in one room, the boxes are racks or panels. |
| Circuit inventory | Sites on the left and carriers, carrier POPs, or far sites on the right, with one line per circuit. A faster circuit draws a thicker line. LTE, 5G, and other wireless circuits are dashed. A circuit pending disconnect is dashed in the error color. |
| Change runbook | A bar of the phases in step order, each sized by its steps' durations, then the step count, the total time, and the first steps with a checkbox, a phase mark, and the duration. Rollback is in the error color. |
| Rack elevation | Up to six racks side by side, drawn to their heights, with each front-mounted device on its units in a color for its role. Each rack's name is underneath. |
| IP and VLAN plan | A bar per address family, IPv4 and IPv6, with a segment per subnet in address order, colored by purpose. Then the first subnets, each with a VLAN chip in the same color, the prefix, and the name. |

The pictures use the theme colors, so they follow Light, Dark, and Match system. In **List**, the small preview drops the text and keeps the shapes. A user template is drawn from the document saved with it. A template whose document has nothing to draw, such as an empty cable map, shows the tool's name instead. Tool templates do not offer Present. Presentation for a cable map is the Present control in the cable editor, after the draft is open.

### Use template

**Use template** on a diagram asks for a **File name** and a folder. The folder is picked in the [folder chooser](#folder-chooser), the same one used when you move a diagram. The app writes a new `.mmd` file and opens that copy in the editor. If the name is already there, the new file is `Name 2.mmd`, then `Name 3.mmd`. The existing file is left as it is. Editing the copy does not change the template.

**Use template** on a cable map asks for a **File name** and a folder in the same `Use <title>` dialog as a diagram, then opens `/tools/cables/new` with that template, writing the `.cablemap.json` file right away. Nothing is written until you confirm the name and folder. The command palette entry **New cable map from template:** does the same thing. In the cable editor, **Commands** lists History, Present cable map, Rename file, Bookmark, the exports, Print, each view, Add row, and Create as template. **Create as template** saves a copy in the User created category. After it saves, the editor shows a confirmation banner — **Saved as a cable map template.** with an **Open gallery** link to `/templates` and a **Dismiss** button — so you can confirm it went to User created and open the gallery from there. The original file is not changed. Edit, Rename, and Delete on that card change the cable template. Edit opens it in the cable editor, marked Editing template, and Back returns to the User created gallery. Rename applies immediately and says so. A refused name clears that note, and Escape clears the error. The unsaved-draft line is not shown after Save. Save writes the template. A name with no letter or number stays in the dialog. The palette uses the same names and groups as the diagram editor: Present diagram, Export as, Editor, Preview, and Export. The schedule does not offer JPG or a transparent PNG. Present ignores Ctrl+K, the same way a diagram does. Diagram entries still open the file-name dialog.

### Create as template

**Create as template** in the editor, and the same command in the palette, saves a copy of the open diagram under User created. A diagram with no front matter still saves. The original diagram is not changed. The dialog starts from the title, description, and tags. The category is always User created. A matching user template asks whether to rename or replace it. **Edit** opens that template in the editor. The header says **Editing template**, and the path reads Templates / User created / the name. History and Refresh from data are not offered, and the logo returns to the gallery. Saving writes the template, not a diagram folder. **Rename** and **Delete** are on the card. Delete asks first and does not change diagrams already created from the template.

### Shipped templates

Shipped templates include a network topology, a home lab, and enterprise starters for a dual-datacenter hub-and-spoke with a DCI, a datacenter east-west breakout, a three-tier campus, a collapsed-core branch, an SD-WAN overlay, dual-ISP BGP, and out-of-band management (Network), a flowchart and a sequence (Software), WAN, internet edge, a cloud VPC, and hub networks for Azure, AWS, and GCP (Internet and Cloud), a firewall rule policy, a physical security system, and an IT and OT segmentation map (Security), Purdue, SCADA, an electric cooperative, a water plant, and a refinery (OT and Industrial), and a rack elevation (Data Center), plus the remaining WAN, security, industrial, data center, and planning starters. Planning includes radial maps for a project, a network refresh, and an incident postmortem.

Templates for the other Mermaid diagram types:

| Category | Subgroup | Templates |
| --- | --- | --- |
| Network | Protocols & specifications | IPv4, TCP, and VXLAN header layouts (packet), network design requirements (requirement), ACL entry syntax and IPv4 prefix grammar (railroad) |
| Project Planning | Schedules & Boards | network rollout schedule (Gantt), network ops board (Kanban), site build-out timeline |
| Project Planning | Trees & Brainstorming | site survey mindmap, project budget treemap, automation repo tree view |
| Workflows | Specialized Flows | new hire access journey, switch port request (event modeling), NOC alert triage agent (agentflow) |
| Workflows | Data & Metadata | device record (JSON data card), automation inventory (YAML data card), config change branches (Git graph), renderer diagnostics (info) |
| Data, Analytics & Frameworks | Charts & Flows | WAN traffic mix (pie), link utilization (XY chart), platform comparison (radar), risk priority matrix (quadrant), traffic flow (Sankey) |
| Data, Analytics & Frameworks | Analysis Models | NetDevOps skills (Venn), packet loss fishbone (Ishikawa), network services Wardley map, incident response Cynefin |
| AI & ML | Agents & Pipelines | RAG support assistant and multi-agent change research (agentflow, with tool calls, decisions, and failure paths), MLOps training pipeline (flowchart), LLM tool call with a timeout fallback (sequence) |
| AI & ML | Model Architectures | CNN image classifier, transformer encoder block, and LSTM traffic forecaster, drawn layer by layer as flowcharts |
| AI & ML | Evaluation & Data | model benchmark radar, training loss curve and inference latency by batch size (XY chart), AI use case matrix (quadrant), model routing and token flow (Sankey), training data mix (treemap) |

All of them use diagram types that ship with Mermaid 13 in NerdGram. No extra plug-in is needed, and they render with no internet connection. **Renderer diagnostics** draws Mermaid's `info` diagram, which shows the Mermaid version this copy of NerdGram uses. Addresses in them are documentation ranges from [RFC 1918](https://www.rfc-editor.org/rfc/rfc1918) and [RFC 5737](https://www.rfc-editor.org/rfc/rfc5737). Autonomous system numbers are documentation values (64496–64511) or private values (65000 and up).

The model architecture templates use flowcharts, one node per layer, because Mermaid 13 has no neural network diagram type. A `neuralnet` type has been proposed upstream but is not in a Mermaid release. Model names in the AI & ML templates are generic, such as Model A, B, and C, and the scores and counts are made up.

Cable maps are not files in `templates/`. The gallery adds Single IDF, MDF and two IDFs, Branch office, Campus backbone, Data center row, and Multi-floor riser. The names in those schedules are synthetic. They are not read from a `.mmd` file, and saving one writes a `.cablemap.json` file right away.

Circuit inventory templates are not files in `templates/` either. The gallery adds Branch office internet, Data center dual carrier, MPLS hub and spokes, SD-WAN underlay, and Voice trunks. See [Circuit templates](#circuit-templates).

Shipped files live in `templates/` at the project root, next to `reference/`. They are not in `diagrams/`, and they are not under `.meta`. To add a shipped template, drop a `.mmd` file in `templates/` and refresh the gallery. The file name is lowercase letters, numbers, and hyphens, such as `lab-wireless.mmd`. Files in subfolders are skipped. Start the file with Mermaid front matter: `title`, `config.theme` set to a built-in Mermaid theme (shipped templates use `classic` or `classic-dark` for the Mermaid 12 light and dark looks, not `default` or `dark`), and a `nerdgram` block with `description`, `tags`, and `category`, and optionally `group` for a [subgroup](#subgroups) heading. The diagram has to be valid Mermaid or the preview shows “Preview unavailable.” No manifest is required. Put `category` in one of the category names above.

### User templates

`templates/` is part of the app. The image copies that folder in and leaves it read-only, the same way it copies `reference/`.

User templates are `<data>/.templates/<id>.mmd`. The dashboard, trash, and search skip that hidden folder. They stay on the data volume across a container rebuild. Git sync does not copy hidden paths. They stay in the library, so a shared folder shares them. See [Team use](team-use.md#what-the-team-shares).

`POST /api/templates` creates one from diagram content or a workspace path. `PUT /api/templates/:id` saves it. `POST /api/templates/:id/rename` renames it. `DELETE /api/templates/:id` deletes it. A shipped id answers **403**. `nerdgram template save <diagram>` and `nerdgram template rm <id>` do the same on this computer. They do not call the API. `--replace` overwrites a user template with the same id.


## Syntax reference

### Where the mirror lives

NerdGram1337 ships a local mirror of the Mermaid diagram syntax docs so you can look up syntax with no internet connection. In the sidebar, **Syntax reference** sits under **Workspace**, after **Template gallery**. The same link under **More** in the editor, and **Syntax reference** in the command palette, open `/reference` in a new tab. The dashboard or editor stays where it was. The reference tab shows only the Syntax Reference Library, with no workspace sidebar, so you can keep it open beside a diagram or on a second monitor. The NerdGram1337 name in its header is not a link, so the tab stays on the reference.

- Bundled mirror: `reference/manifest.json` and `reference/pages/*.md`, checked into the repo and copied read-only into the image.
- When `NERDGRAM_DATA_DIR` is set, a sync writes to `<data>/.meta/reference`. Reads use that copy when it has a manifest and was synced for the Mermaid major version NerdGram bundles. Otherwise they use the bundled tree. A copy synced on another major, such as one synced on Mermaid 12 before an upgrade, stays on disk until the next sync replaces it, and the reference page says that it is showing the bundled pages.
- When `NERDGRAM_DATA_DIR` is unset, sync replaces `reference/` at the repo root.
- Local annotations: `diagrams/.meta/syntax-overrides.json`, or `<data>/.meta/syntax-overrides.json` when `NERDGRAM_DATA_DIR` is set. These notes are per page and are not part of the replace.

### Sync

While online, **Sync Syntax Reference** on the reference page fetches [the Mermaid syntax reference](https://mermaid.js.org/intro/syntax-reference.html) and every page its sidebar lists for the syntax reference, rebuilds the mirror in a staging folder, then replaces the live copy. The sync rewrites a few retired Mermaid URLs, including the old Getting Started page, onto the current docs pages so they are not copied back in. A successful sync updates `lastSyncedAt` in the manifest and records the bundled Mermaid version as `mermaidVersion`. The page shows that time with [Date and time format](#date-and-time-format). A failed sync leaves the existing copy in place and the UI shows the error. A sync also stops when one page is larger than 5 MB or takes more than 30 seconds to read. From the project root:

```bash
npm run sync:reference --prefix server
```

The mirror is the whole Mermaid 13 syntax reference. A sync reads the sidebar of the syntax reference page on mermaid.js.org and copies every page in its **Getting started**, **Diagram syntax**, and **Customization** sections, in the site's order. A page Mermaid adds to one of those sections is picked up by the next sync. The table of contents in NerdGram1337 shows the same three sections. Install, integration, contributing, and release pages are not syntax and are not copied. If the sidebar cannot be read, such as after a site redesign, the sync uses the page list built into NerdGram1337.

A page that drops its connection or answers with a server error is tried up to three times. A page that still fails stops the sync, and the copy you have stays in place, so a sync never leaves a page out. A page the site no longer has (404) is left out. A note saved on a diagram page keeps working after a sync, because those pages keep their names, such as `flowchart`.

The pages are Mermaid's own text, so they cover everything Mermaid 13 offers. NerdGram1337 bundles every theme on the **Themes** page, the hand-drawn look, **TeX Math**, and the `layered`, `grid`, `tidy-tree`, and ELK layouts. All of them draw here, with no network. The **Configuration Reference** page is a search tool on the site. The mirror keeps the options it shows when it opens, the global options with their defaults. Use the site, while online, to search every option. The themes, looks, and layouts that work here are in [Upgrading to Mermaid 13](upgrading.md#upgrading-to-mermaid-13).

Mirrored content is from the Mermaid documentation (MIT License). Each page keeps attribution and a link back to its source on [mermaid.js.org](https://mermaid.js.org/).

## Generate from data

**From data** on the dashboard, and **Generate diagram from data** in the command palette, open `/generate`. The source list starts with **Auto-detect**, then CSV, JSON, network JSON, CDP, LLDP, **Routing (L3)**, and **ARP and MAC tables (L2)**, and adds each installed translator beside those. Every source shows the same note, **Your diagram reflects your data**, with a tip that opens that source's section. **Don't show again** remembers the choice for that source. A routing-table paste uses the same 4 MiB limit as the other sources. Prefixes that share a next hop collapse to one edge.

When reading the data takes more than a moment, a dialog names the step and offers **Cancel**. The server does this work, so the dialog shows no percentage. Creating the diagram writes files, so that step has no **Cancel**.

The layer 2 source places hosts from a MAC table, and a busy port is an uplink stub. The list is loaded from the server. A note above the input says the diagram reflects that export, and **Don't show again** hides it for that translator. An optional diagram column splits the import into an overview and child diagrams. The plan is shown first, and nothing is written until you confirm. The steps are in [Generate from data](generate-from-data.md). The field tables are in [Translators](translators.md).

## New release notice

When this install is behind the latest GitHub release, the side pane shows **New release available!** under the name, with the new version under that line. The chip uses the same accent as the rest of the theme, in light and dark. Click it, or press Enter or Space while it is focused, to open About. The check is the one About already runs. An equal or newer version shows nothing, including a pre-release that is ahead of the latest release. A failed or offline check shows nothing. It does not call GitHub on its own. While this notice is showing, the bottom update toast stays hidden so the two cues do not stack. About and **Check for updates** are unchanged.

## See also

- [Generate from data](generate-from-data.md)
- [Git sync](github-sync.md)
- [Configuration](configuration.md)
- [Upgrading](upgrading.md)
- [nerdgram command](cli.md)
