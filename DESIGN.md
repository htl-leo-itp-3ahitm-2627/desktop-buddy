---
name: Lunatics Console
description: A compact desktop design system with monospaced type and paired violet themes.
colors:
  light-canvas: "#FAFAFF"
  light-surface: "#E8E5F0"
  light-ink: "#24232B"
  light-accent: "#504094"
  light-divider: "#C8C3D5"
  dark-canvas: "#24232B"
  dark-surface: "#383251"
  dark-ink: "#FAFAFF"
  dark-accent: "#CFC5FF"
  dark-divider: "#746B94"
typography:
  title: {fontFamily: "IBM Plex Mono", fontSize: "22px", fontWeight: 700}
  emphasis: {fontFamily: "IBM Plex Mono", fontSize: "16px", fontWeight: 700}
  control: {fontFamily: "IBM Plex Mono", fontSize: "15px", fontWeight: 700}
  input: {fontFamily: "IBM Plex Mono", fontSize: "15px", fontWeight: 400}
  body: {fontFamily: "IBM Plex Mono", fontSize: "14px", fontWeight: 400}
  link: {fontFamily: "IBM Plex Mono", fontSize: "14px", fontWeight: 700}
  label: {fontFamily: "IBM Plex Mono", fontSize: "13px", fontWeight: 700}
rounded:
  panel: "3px"
  control: "3px"
spacing:
  cell: "14px"
  surface: "18px"
  header: "22px"
components:
  panel-light: {width: "360px", height: "360px", backgroundColor: "{colors.light-canvas}", textColor: "{colors.light-ink}", rounded: "{rounded.panel}"}
  panel-dark: {width: "360px", height: "360px", backgroundColor: "{colors.dark-canvas}", textColor: "{colors.dark-ink}", rounded: "{rounded.panel}"}
  button-light: {backgroundColor: "{colors.light-accent}", textColor: "{colors.light-canvas}", rounded: "{rounded.control}", typography: "{typography.control}"}
  button-dark: {backgroundColor: "{colors.dark-accent}", textColor: "{colors.dark-canvas}", rounded: "{rounded.control}", typography: "{typography.control}"}
---

# Lunatics Console

## Overview

Lunatics Console pairs the precision of a compact desktop console with a soft violet palette. Monospaced type aligns numbers and short labels. Whitespace, weight and thin rules establish hierarchy within a single square window.

Light and dark modes share the same dimensions, type scale and reading order. Only the color roles change.

## Colors

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| Canvas | `#FAFAFF` | `#24232B` | Window background and lettering on primary buttons |
| Surface | `#E8E5F0` | `#383251` | Grouped rows, previews and secondary controls |
| Ink | `#24232B` | `#FAFAFF` | Titles, body copy and primary data |
| Accent | `#504094` | `#CFC5FF` | Key values, links, short labels and primary fills |
| Divider | `#C8C3D5` | `#746B94` | Hairlines and field outlines |

Pair accent fills with canvas-colored text from the same theme. This gives primary buttons a text contrast ratio of 8.1:1 in light mode and 9.7:1 in dark mode. Reserve divider colors for non-text details.

## Typography

Use **IBM Plex Mono** throughout. Regular and Bold carry the entire hierarchy.

| Role | Size | Weight | Treatment |
| --- | ---: | ---: | --- |
| Title | 22 px | 700 | Lowercase pane name with a terminal period |
| Emphasis | 16 px | 700 | Main question, names and aligned numeric values |
| Control | 15 px | 700 | Buttons and preference rows |
| Input | 15 px | 400 | Entered text and placeholders |
| Body | 14 px | 400 | Supporting sentences |
| Link | 14 px | 700 | Compact header links |
| Label | 13 px | 700 | Short uppercase column headings |

Use sentence case for prose and controls. Keep the same baseline for values in each row. Align time strings by their first digit.

## Layout

The reference window measures **360 × 360 px**. All measurements are relative to the window.

- Inset the header by 22 px on each side. Place a 316 px horizontal rule 56 px from the top.
- Inset grouped surfaces and fields by 18 px on each side for a width of 324 px.
- Give table content 14 px of horizontal padding inside the surface. Start the first column 32 px from the window edge.
- Keep the desktop character beside the window with clear space around the text and controls.

## Elevation & Depth

Use one soft shadow on the desktop window. The shadow falls downward with a 5 px offset, 10 px blur and zero spread.

```css
box-shadow: 0 5px 10px 0 rgba(18, 23, 38, 0.12);
```

Keep interior surfaces flat. Separate related content with a tonal fill and adjacent rows with a single-pixel rule.

## Shapes

Use a 3 px corner radius for the window, tables, fields and buttons. Keep dividers square. A rounded switch track and circular thumb distinguish the switch from rectangular controls.

## Components

| Component | Visual specification |
| --- | --- |
| Header | Left-aligned title, right-aligned accent link and a full-width inset rule |
| Data table | Tinted surface with uppercase headings, accent values and bold ink text. Reference column starts are 32 px and 121 px from the window edge. |
| Preference list | Left-aligned labels and right-aligned values. Space horizontal dividers 57 px apart. |
| Text field | 324 × 48 px with a 1 px outline and 14 px left inset |
| Inline button | 78 × 36 px with a 6 px inset from the field's top, bottom and right edges |
| Full-width button | 320 × 46 px with 20 px side margins and a centered label |
| Secondary button | Surface fill with accent lettering and the same type weight as the primary button |
| Switch | 40 × 23 px track with a 17 px circular thumb and 3 px clearance |
