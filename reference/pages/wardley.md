<!-- Source: https://mermaid.js.org/syntax/wardley.html -->
<!-- License: MIT (Mermaid documentation) -->

# Wardley

> Offline mirror for NerdGram1337. Upstream: [https://mermaid.js.org/syntax/wardley.html](https://mermaid.js.org/syntax/wardley.html)

# Wardley Maps (v11.14.0+) [​](#wardley-maps-v11-14-0)

> Wardley Maps are visual representations of business strategy that map value chains and component evolution. They help identify strategic opportunities, dependencies, and guide technology decisions.

## Introduction [​](#introduction)

Wardley Maps position components along two axes:

-   **Visibility** (Y-axis): How visible/valuable a component is to users (0.0 = infrastructure, 1.0 = user-facing)
-   **Evolution** (X-axis): How evolved/mature a component is (0.0 = genesis/novel, 1.0 = commodity/utility)

This dual positioning enables strategic analysis of:

-   Value chain dependencies
-   Evolution of components over time
-   Build vs. buy decisions
-   Inertia and resistance to change

## Basic Example [​](#basic-example)

```
wardley
title Tea Shop Value Chain

anchor Business [0.95, 0.63]
component Cup of Tea [0.79, 0.61]
component Tea [0.63, 0.81]
component Hot Water [0.52, 0.80]
component Kettle [0.43, 0.35]
component Power [0.10, 0.70]

Business -> Cup of Tea
Cup of Tea -> Tea
Cup of Tea -> Hot Water
Hot Water -> Kettle
Kettle -> Power

evolve Kettle 0.62
evolve Power 0.89

note "Standardising power allows Kettles to evolve faster" [0.30, 0.49]
```

Try editing the code

## Syntax [​](#syntax)

### Diagram Declaration [​](#diagram-declaration)

Every Wardley diagram starts with the `wardley` keyword (available from v13; earlier versions require `wardley-beta`, which still works as an alias):

-   `wardley` - Required diagram type identifier (earlier versions require `wardley-beta`, which still works as an alias)
-   `title` - Optional title displayed at top
-   `size` - Optional canvas dimensions in pixels (default: `[1100, 600]`)

### Coordinate System [​](#coordinate-system)

**IMPORTANT**: Wardley Maps use the OnlineWardleyMaps (OWM) format: `[visibility, evolution]`

-   **First value (Visibility)**: 0.0-1.0 (bottom to top) - Y-axis position
-   **Second value (Evolution)**: 0.0-1.0 (left to right) - X-axis position

This is **opposite** of typical (x, y) notation!

### Components and Anchors [​](#components-and-anchors)

#### Components [​](#components)

txt

```
component Name [visibility, evolution]
component Name [visibility, evolution] label [offsetX, offsetY]
component Name [visibility, evolution] (decorator)
```

Example:

```
wardley
title Components

component API [0.60, 0.70]
component Database [0.40, 0.85] label [-50, 10]
component "Custom Service" [0.55, 0.35]
```

Try editing the code

Names may contain hyphens (`real-time processing`, `end-user`) without quoting. Quote a name only if it begins with a non-letter or contains a character the grammar does not otherwise accept.

```
wardley
title Hyphenated Names

component real-time processing [0.55, 0.40]
component end-user [0.90, 0.95]

end-user -> real-time processing
```

Try editing the code

#### Anchors [​](#anchors)

Anchors represent users or customers with bold labels:

```
wardley
title Anchors

anchor Customer [0.90, 0.95]
anchor Business [0.85, 0.90]

component Service [0.70, 0.75]

Customer -> Service
Business -> Service
```

Try editing the code

### Decorators [​](#decorators)

#### Inertia [​](#inertia)

Mark components resistant to change:

```
wardley
title Inertia

component Legacy System [0.45, 0.40] (inertia)
component New Platform [0.65, 0.45]

Legacy System -> New Platform
```

Try editing the code

#### Source Strategy [​](#source-strategy)

Indicate build/buy/outsource decisions:

-   `(build)` - Triangle symbol
-   `(buy)` - Diamond symbol
-   `(outsource)` - Square symbol
-   `(market)` - Circle symbol

```
wardley
title Sourcing Strategy

anchor Customer [0.80, 0.95]
component Custom App [0.45, 0.85] (build)
component Off-the-shelf Tool [0.85, 0.65] (buy)
component Managed Service [0.60, 0.40] (outsource)
component Cloud Platform [0.95, 0.25] (market)

Customer -> Custom App
Custom App -> Off-the-shelf Tool
Custom App -> Managed Service
Off-the-shelf Tool -> Cloud Platform
```

Try editing the code

### Links and Dependencies [​](#links-and-dependencies)

txt

```
A -> B              %% Basic dependency
A --> B             %% Basic dependency (alternative style)
A -> B; label       %% With annotation
A -.-> B            %% Dashed flow
A +> B              %% Flow (with arrow marker)
A +< B              %% Reverse flow
A +<> B             %% Bi-directional flow
A +'text'> B        %% Labeled flow
```

Example:

```
wardley
title Link Types

component User [0.90, 0.95]
component App [0.75, 0.75]
component API [0.60, 0.60]
component Cache [0.65, 0.45]
component Database [0.15, 0.80]

User -> App
App +> API
API -> Database
API +<> Cache
Cache +'backup'> Database
```

Try editing the code

### Evolution and Movement [​](#evolution-and-movement)

#### Evolution Arrows [​](#evolution-arrows)

Show component evolution with red dashed arrows:

```
wardley
title Evolution

component Database [0.40, 0.50]
component API [0.55, 0.60]

Database -> API

evolve Database 0.75
evolve API 0.80
```

Try editing the code

#### Trend Indicators [​](#trend-indicators)

Show predicted future position:

txt

```
Component -.- (x, y)
```

Note: Trends use standard (x, y) order, not \[visibility, evolution\]!

### Pipelines [​](#pipelines)

Pipeline components share visibility and only vary by evolution:

```
wardley
title Pipeline Evolution

component Database [0.40, 0.60]

pipeline Database {
  component "File System" [0.25]
  component "SQL DB" [0.50]
  component "NoSQL" [0.70]
  component "Cloud DB" [0.85]
}
```

Try editing the code

### Custom Evolution Stages [​](#custom-evolution-stages)

Define custom axis labels:

```
wardley
title Custom Stages

evolution Unmodelled -> Divergent -> Convergent -> Modelled

component Raw Data [0.15, 0.20]
component Analysis [0.45, 0.50]
component Reports [0.75, 0.70]
```

Try editing the code

#### Dual Labels [​](#dual-labels)

```
wardley
title Dual Label Stages

evolution Genesis / Concept -> Custom / Emerging -> Product / Converging -> Commodity / Accepted

component Novel Idea [0.05, 0.20]
component Custom Solution [0.35, 0.50]
component Product [0.65, 0.70]
component Utility [0.95, 0.90]
```

Try editing the code

#### Custom Stage Widths [​](#custom-stage-widths)

Specify custom boundary widths using `@` notation:

```
wardley
title Custom Widths

evolution Genesis@0.2 -> Custom@0.4 -> Product@0.75 -> Commodity@1.0

component Novel [0.75, 0.15]
component Bespoke [0.70, 0.35]
component Product [0.65, 0.65]
component Utility [0.60, 0.90]
```

Try editing the code

### Annotations and Notes [​](#annotations-and-notes)

#### Notes [​](#notes)

Add contextual notes at specific coordinates:

```
note "text" [visibility, evolution]
```

> **Note**: Text must be enclosed in quotes.

```
wardley
title Notes

component API [0.60, 0.70]
component Database [0.40, 0.50]

API -> Database

note "Critical decision point" [0.65, 0.55]
note "High risk area" [0.40, 0.35]
```

Try editing the code

#### Numbered Annotations [​](#numbered-annotations)

Create numbered references with optional annotation box:

```
annotations [x, y]              # Optional: position for annotation numbers
annotation number,[x, y] "text"
```

> **Note**: Annotation text must be enclosed in quotes.

```
wardley
title Annotations

component API [0.60, 0.70]
component Cache [0.50, 0.55]
component Database [0.40, 0.40]

API -> Cache
Cache -> Database

annotations [0.10, 0.90]
annotation 1,[0.60, 0.65] "Critical component"
annotation 2,[0.50, 0.50] "Performance layer"
annotation 3,[0.40, 0.35] "Data persistence"
```

Try editing the code

### Visual Elements [​](#visual-elements)

#### Accelerators and Deaccelerators [​](#accelerators-and-deaccelerators)

Forces affecting evolution:

```
wardley
title Forces

component Legacy [0.20, 0.85]
component Modern [0.55, 0.60]
component AI [0.70, 0.35]

Legacy -> Modern
Modern -> AI

accelerator "AI Adoption" [0.55, 0.25]
deaccelerator "Legacy Constraints" [0.15, 0.75]
```

Try editing the code

## Advanced Features [​](#advanced-features)

### Label Positioning [​](#label-positioning)

Fine-tune label placement:

txt

```
component Name [visibility, evolution] label [offsetX, offsetY]
```

Negative X moves left, positive X moves right. Negative Y moves up, positive Y moves down.

### Custom Canvas Size [​](#custom-canvas-size)

## Complete Example [​](#complete-example)

```
wardley
title Software Platform Strategy
size [1100, 800]

evolution Genesis@0.25 -> Custom@0.5 -> Product@0.75 -> Commodity@1.0

anchor Customer [0.90, 0.95]

component "Mobile App" [0.80, 0.85] (build)
component "Web App" [0.75, 0.80] label [-60, 10] (build)
component "API Gateway" [0.70, 0.65] (buy)
component "Auth Service" [0.60, 0.55] (outsource)
component "Database" [0.50, 0.45] (buy) (inertia)
component "Cloud Platform" [0.30, 0.95] (market)

Customer -> "Mobile App"
Customer -> "Web App"
"Mobile App" -> "API Gateway"
"Web App" -> "API Gateway"
"API Gateway" -> "Auth Service"
"API Gateway" -> "Database"
"Database" -> "Cloud Platform"

evolve "API Gateway" 0.85
evolve "Database" 0.75

accelerator "Cloud Native" [0.20, 0.85]
deaccelerator "Legacy Data" [0.45, 0.35]

annotations [0.10, 0.20]
annotation 1,[0.78, 0.82] "User touchpoints"
annotation 2,[0.70, 0.60] "Integration layer"
annotation 3,[0.50, 0.40] "Data persistence"

note "Build mobile-first experience" [0.85, 0.90]
note "Migrate to cloud-native database" [0.60, 0.50]
```

Try editing the code

## Configuration [​](#configuration)

Wardley Maps support Mermaid's theme system. Use standard Mermaid configuration to customize appearance.

## Resources [​](#resources)

-   [Wardley Mapping Book](https://medium.com/wardleymaps) by Simon Wardley
-   [OnlineWardleyMaps](https://onlinewardleymaps.com/) - Interactive mapping tool
-   [Wardley Maps Community](https://community.wardleymaps.com/)
-   [Learn Wardley Mapping](https://learnwardleymapping.com/)

## Syntax Summary [​](#syntax-summary)

Element

Syntax

Example

Diagram

`wardley`

`wardley`

Title

`title Text`

`title My Map`

Size

`size [width, height]`

`size [1100, 800]`

Component

`component Name [vis, evo]`

`component API [0.6, 0.7]`

Anchor

`anchor Name [vis, evo]`

`anchor User [0.9, 0.95]`

Link

`A -> B`

`API -> Database`

Flow

`A +> B`

`User +> API`

Evolve

`evolve Name targetEvo`

`evolve API 0.85`

Note

`note "Text" [vis, evo]`

`note "Key insight" [0.4, 0.5]`

Annotation

`annotation N,[x,y] "Text"`

`annotation 1,[0.5,0.5] "Critical"`

Inertia

`(inertia)`

`component DB [0.4, 0.6] (inertia)`

Strategy

`(build|buy|outsource|market)`

`component API [0.6, 0.7] (buy)`

Pipeline

`pipeline Parent { ... }`

See pipeline example above

Evolution

`evolution Stage1 -> Stage2 -> ...`

See evolution examples above

## Limitations [​](#limitations)

-   Hand-drawn/rough mode (`handDrawn: true`) is not currently supported for Wardley Maps. The diagram uses a custom D3 renderer rather than the shared shape system.
