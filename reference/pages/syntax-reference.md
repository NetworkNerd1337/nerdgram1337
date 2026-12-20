<!-- Source: https://mermaid.js.org/intro/syntax-reference.html -->
<!-- License: MIT (Mermaid documentation) -->

# Syntax Basics

> Offline mirror for NerdGram1337. Upstream: [https://mermaid.js.org/intro/syntax-reference.html](https://mermaid.js.org/intro/syntax-reference.html)

# Syntax Basics [​](#syntax-basics)

Every diagram has an optional **YAML frontmatter** block, a **diagram header keyword** on the first non-comment line, and statements.

## Headers & Comments [​](#headers-comments)

Lines starting with `%%` are ignored:

```
%% Entity-relationship diagram
erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE-ITEM : contains
```

Try editing the code

## Quoting Special Characters [​](#quoting-special-characters)

Wrap a label in double quotes `"…"` whenever it contains reserved words or shape delimiters:

Case

Fix

Lowercase `end` label (closes `subgraph` / `sequence` blocks)

`A["end"]` or `A[End]`

Shape brackets/braces inside text (`[ ]`, `( )`, `{ }`)

`A["fn(x) -> [y]"]`

Braces in a comment (`%%{ … }%%` parses as a directive)

Keep `{` off `%%` openers

## Markdown & Line Breaks [​](#markdown-line-breaks)

Wrap text in **backticks inside quotes** (``"`…`"``) for Markdown (`**bold**`, `*italic*`, word wrap), or use `\n` for line breaks (set `markdownAlwaysOn: true` in config to parse all labels as Markdown). For full rules on supported HTML tags, native images, and inline links, see **[Common Label Handling](https://mermaid.js.org/common-label-handling.html)**:

```
flowchart LR
    A["`**Bold** and *italic*`"] --> B["Line 1\nLine 2"]
```

Try editing the code

## Frontmatter Config (`---`) [​](#frontmatter-config)

Place a YAML block at the top of any diagram to set `title` and per-diagram `config:` options (`theme`, `layout`, spacing, curves):

```
---
title: Order Pipeline
config:
  theme: neutral
  flowchart:
    curve: monotoneX
---
flowchart LR
    Cart --> Validate --> Charge --> Ship
```

Try editing the code

_(For hand-drawn sketches, register `@mermaid-js/plugin-hand-drawn` and set `handDrawn: true`. For `layout: elk` or `layout: tidy-tree`, see **[Plugins & Layouts](https://mermaid.js.org/config/plugins.html#layouts)**.)_

## Accessibility (`accTitle` & `accDescr`) [​](#accessibility)

Mermaid sets `aria-roledescription` on every `<svg>` automatically. Add `accTitle` and `accDescr` inside a diagram to emit `<title>` and `<desc>` wired via `aria-labelledby` and `aria-describedby`:

```
flowchart LR
    accTitle: Deployment pipeline
    accDescr {
      Builds on commit, runs tests, and deploys to production.
    }
    Commit --> Test --> Deploy
```

Try editing the code

Single-line descriptions use a colon: `accDescr: Builds, tests, and deploys.`

`mindmap` and `ishikawa` diagrams have no `accTitle` or `accDescr`: those lines are read as diagram text.
