<!-- Source: https://mermaid.js.org/syntax/treemap.html -->
<!-- License: MIT (Mermaid documentation) -->

# Treemap

> Offline mirror for NerdGram1337. Upstream: [https://mermaid.js.org/syntax/treemap.html](https://mermaid.js.org/syntax/treemap.html)

# Treemap Diagram [​](#treemap-diagram)

> A treemap diagram displays hierarchical data as a set of nested rectangles. Each branch of the tree is represented by a rectangle, which is then tiled with smaller rectangles representing sub-branches.

## Introduction [​](#introduction)

Treemap diagrams are an effective way to visualize hierarchical data and show proportions between categories and subcategories. The size of each rectangle is proportional to the value it represents, making it easy to compare different parts of a hierarchy.

Treemap diagrams are particularly useful for:

-   Visualizing hierarchical data structures
-   Comparing proportions between categories
-   Displaying large amounts of hierarchical data in a limited space
-   Identifying patterns and outliers in hierarchical data

## Syntax [​](#syntax)

Diagrams start with the `treemap` keyword (`treemap-beta` still works as an alias).

```
treemap
"Section 1"
    "Leaf 1.1": 12
    "Section 1.2"
      "Leaf 1.2.1": 12
"Section 2"
    "Leaf 2.1": 20
    "Leaf 2.2": 25
```

### Node Definition [​](#node-definition)

Nodes in a treemap are defined using the following syntax:

-   **Section/Parent nodes**: Defined with quoted text `"Section Name"`
-   **Leaf nodes with values**: Defined with quoted text followed by a colon and value `"Leaf Name": value`
-   **Hierarchy**: Created using indentation (spaces or tabs)
-   **Styling**: Nodes can be styled using the `:::class` syntax

## Examples [​](#examples)

### Basic Treemap [​](#basic-treemap)

```
treemap
"Category A"
    "Item A1": 10
    "Item A2": 20
"Category B"
    "Item B1": 15
    "Item B2": 25
```

Try editing the code

### Hierarchical Treemap [​](#hierarchical-treemap)

```
treemap
"Products"
    "Electronics"
        "Phones": 50
        "Computers": 30
        "Accessories": 20
    "Clothing"
        "Men's": 40
        "Women's": 40
```

Try editing the code

### Treemap with Styling [​](#treemap-with-styling)

```
treemap
"Section 1"
    "Leaf 1.1": 12
    "Section 1.2":::class1
      "Leaf 1.2.1": 12
"Section 2"
    "Leaf 2.1": 20:::class1
    "Leaf 2.2": 25
    "Leaf 2.3": 12

classDef class1 fill:#991b1b,color:#ffffff,stroke:#f59e0b;
```

Try editing the code

## Styling and Configuration [​](#styling-and-configuration)

Treemap diagrams can be customized using Mermaid's styling and configuration options.

### Using classDef for Styling [​](#using-classdef-for-styling)

You can define custom styles for nodes using the `classDef` syntax, which is a standard feature across many Mermaid diagram types:

```
treemap
"Main"
    "A": 20
    "B":::important
        "B1": 10
        "B2": 15
    "C": 5

classDef important fill:#f96,stroke:#333,stroke-width:2px;
```

Try editing the code

### Theme Configuration [​](#theme-configuration)

You can customize the colors of your treemap using the theme configuration:

```
---
config:
    theme: 'forest'
---
treemap
"Category A"
    "Item A1": 10
    "Item A2": 20
"Category B"
    "Item B1": 15
    "Item B2": 25
```

Try editing the code

### Diagram Padding [​](#diagram-padding)

You can adjust the padding around the treemap diagram using the `diagramPadding` configuration option:

```
---
config:
  treemap:
    diagramPadding: 200
---
treemap
"Category A"
    "Item A1": 10
    "Item A2": 20
"Category B"
    "Item B1": 15
    "Item B2": 25
```

Try editing the code

## Configuration Options [​](#configuration-options)

The treemap diagram supports the following configuration options:

Option

Description

Default

useMaxWidth

When true, the diagram width is set to 100% and scales with available space

true

padding

Internal padding between nodes

10

diagramPadding

Padding around the entire diagram

8

showValues

Whether to show values in the treemap

true

nodeWidth

Width of nodes

100

nodeHeight

Height of nodes

40

borderWidth

Width of borders

1

valueFontSize

Font size for values

12

labelFontSize

Font size for labels

14

valueFormat

Format for values (see Value Formatting section)

','

## Advanced Features [​](#advanced-features)

### Value Formatting [​](#value-formatting)

Values in treemap diagrams can be formatted to display in different ways using the `valueFormat` configuration option. This option primarily uses [D3's format specifiers](https://github.com/d3/d3-format#locale_format) to control how numbers are displayed, with some additional special cases for common formats.

Some common format patterns:

-   `,` - Thousands separator (default)
-   `$` - Add dollar sign
-   `.1f` - Show one decimal place
-   `.1%` - Show as percentage with one decimal place
-   `$0,0` - Dollar sign with thousands separator
-   `$.2f` - Dollar sign with 2 decimal places
-   `$,.2f` - Dollar sign with thousands separator and 2 decimal places

The treemap diagram supports both standard D3 format specifiers and some common currency formats that combine the dollar sign with other formatting options.

Example with currency formatting:

```
---
config:
  treemap:
    valueFormat: '$0,0'
---
treemap
"Budget"
    "Operations"
        "Salaries": 700000
        "Equipment": 200000
        "Supplies": 100000
    "Marketing"
        "Advertising": 400000
        "Events": 100000
```

Try editing the code

Example with percentage formatting:

```
---
config:
  treemap:
    valueFormat: '.1%'
---
treemap
"Market Share"
    "Company A": 0.35
    "Company B": 0.25
    "Company C": 0.15
    "Others": 0.25
```

Try editing the code

## Common Use Cases [​](#common-use-cases)

Treemap diagrams are commonly used for:

1.  **Financial Data**: Visualizing budget allocations, market shares, or portfolio compositions
2.  **File System Analysis**: Showing disk space usage by folders and files
3.  **Population Demographics**: Displaying population distribution across regions and subregions
4.  **Product Hierarchies**: Visualizing product categories and their sales volumes
5.  **Organizational Structures**: Representing departments and team sizes in a company

## Limitations [​](#limitations)

-   Treemap diagrams work best when the data has a natural hierarchy
-   Very small values may be difficult to see or label in a treemap diagram
-   Deep hierarchies (many levels) can be challenging to represent clearly
-   Treemap diagrams are not well suited for representing data with negative values

## Related Diagrams [​](#related-diagrams)

If treemap diagrams don't suit your needs, consider these alternatives:

-   [**Pie Charts**](https://mermaid.js.org/syntax/pie.html): For simple proportion comparisons without hierarchy
-   **Sunburst Diagrams**: For hierarchical data with a radial layout (yet to be released in Mermaid).
-   [**Sankey Diagrams**](https://mermaid.js.org/syntax/sankey.html): For flow-based hierarchical data

## Notes [​](#notes)

The treemap diagram implementation in Mermaid is designed to be simple to use while providing powerful visualization capabilities. As this is a newer diagram type, feedback and feature requests are welcome through the Mermaid GitHub repository.
