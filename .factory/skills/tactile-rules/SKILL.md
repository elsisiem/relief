---
name: tactile-rules
description: Rulebook for turning a print figure into a tactile graphic (swell paper + 3D plate with UEB Braille). Core rules follow the BANA Guidelines and Standards for Tactile Graphics (2010) and ADA 703.3; the "Learned rules" section grows from every teacher (TVI) send-back. Load before writing or reviewing any figure.py.
user-invocable: true
---

# Tactile rules (RELIEF)

Apply every rule below when you design a plate. Learned rules override core rules when they conflict,
because they are this teacher's decisions for this student. Cite rule ids (R1, L3 ...) in figure.py comments
where a rule changed what you drew.

## Core rules (BANA Guidelines and Standards for Tactile Graphics 2010, ADA 703.3)

- **R1 Purpose first.** Draw only what the student needs to answer the worksheet question. Remove decoration,
  shading, 3-D effects, drop shadows, colour-only cues, background grids and repeated gridlines. A figure that
  carries no content (clip-art, photo, mascot) is described in words, not embossed.
- **R2 Rebuild meaning, not pixels.** Graphs are re-plotted from their equation or data values; charts from their
  numbers; diagrams from their parts. Never trace raster edges. Key points (intercepts, vertex, maxima) get a
  raised point marker so they can be found by touch.
- **R3 Separation 3.2 mm.** Distinct raised features (lines, areas, points, Braille cells) are at least 3.2 mm
  (1/8 in) apart unless they are meant to touch (a leader line meeting its object). Two things closer than this
  feel like one under a fingertip.
- **R4 Few textures, few line types.** At most 5 area textures per plate (fewer is better; 3 is typical) and they
  must be clearly different (dots, lines, grid, solid). At most 3 line weights: data/outline lines thickest
  (about 1.2-1.5 mm), axes medium (about 1.0 mm), ticks/leaders thin (about 0.6-0.8 mm). Textured areas are at
  least about 6 mm across, otherwise use an outline or a solid fill.
- **R5 Braille is fixed size.** UEB Braille cannot be scaled; enlarge the drawing, not the dots. Labels are
  horizontal, never overlap a line or texture, and keep 3.2 mm clearance from other features except their own
  leader. Fit everything inside the 250 x 180 mm plate with a 10 mm margin.
- **R6 Keys for long labels.** A label longer than 8 Braille cells (or one that will not fit near its
  object) becomes a 1-2 letter key (e.g. "nu" for nucleus, "m" for mitochondrion) and the full word goes in the
  key/legend. Keep the same key letters across a worksheet.
- **R7 Uncluttered axes.** Axes are raised lines with ticks at a readable interval (every 1 or 2 units; 5-10 ticks
  per axis, never more than 12). Label the axes ("x", "y", or a short name) and only the tick values the question
  needs (usually the ends and zero). Bar charts: bars are separated by >= 3.2 mm gaps, each bar is a textured or
  outlined area on the baseline, category names under bars (keyed if long).
- **R8 Title, key page and count.** The Braille title and the key (keyed labels with their full words) go on the
  key page that precedes the graphic, as BANA prescribes; the engine puts `p.meta(title=...)` and every key on
  page 2 of plate.pdf (listed in braille.json). Do not repeat the title as a label on the plate unless there is
  clear room; keep it short and lower-case. Declare how many separate things the fingertip should find
  (`p.expect(features=N)`) so the inspector can count them.

## Learned rules (from teacher send-backs; newest last)

<!-- factory/learn.mjs appends below this line. Do not edit by hand. -->
- **L1** Give each bar a different texture (dots, lines, grid) so students can tell neighbouring bars apart by touch. _(learned 2026-12-13 from plate fig2-bar-chart-foesp, by TVI; teacher's words: "Give each bar a different texture (dots, lines, grid) so students can tell neighbouring bars apart by touch.")_
