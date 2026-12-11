# PLAN-IT DESIGN.md
Read this before building or changing any UI. If a choice is not here, pick the quieter option.
The look follows the team's slide deck: same logo, same typeface, same colors.

## The look in one line
Calm and clean, like the slides: an off-white page, white cards, bold dark type, one deep green. Photos of the places carry the color. The chrome stays quiet.

## Principles
1. Photos are the hero. Every Activity Card, vote card and map pin leads with the place photo.
2. Motion is spent on two moments only: a message becoming a card, and "Make the plan". Everything else is instant.
3. Written by a friend. Short, warm, specific copy. No hype.
4. Dense views stay legible. Calendar and map use small type and no decoration.
5. Every default is a decision. Never ship a library default unstyled.
6. Feedback at the point of action. Buttons answer. Toasts are for async results and undo only.

## Brand
The name is written PLAN-IT, in capitals, bold, next to the logo (public/logo.png: a globe inside a chat bubble on a dark green square).
Tagline: "Out of the chat, into the world."

## Color (light mode only; color-scheme: light)
--bg: #F6F6F2          page
--surface: #FFFFFF     cards, sheets
--sunk: #ECEDE7        inputs, placeholders, empty blocks
--ink: #141A17         primary text
--ink-2: #55605A       secondary text
--ink-3: #7C857F       metadata only, 13px and up, never body
--hairline: rgba(20,26,23,0.09)
--forest: #1E3B2C      the brand green: primary button, selected tab, selected chip
--marigold: #D9822B    orange: highlights, new-item ring, an idea being tried on the map
--petal: #C2577A       rose accents
--dusk: #2B3A6E        navy: links, focus ring, map route
--clover: #2E7D57      like, success
--cherry: #E4493B      pass, destructive, errors
Tints for calendar blocks: #FBEFD9, #F7E1E8, #E2E5F1, #E3EBE5, #FBE3E0.
(The variable names marigold, petal and dusk are from the first design; the values are the slide colors.)
Orange is an accent, not a fill for every button. The primary button is forest green.
Never: purple, violet, gradient fills on UI, emoji, colored stripes down the side of a card.

## Type
One typeface: Inter, loaded with next/font/google. Headings are Inter in bold.
display-xl  Inter 700, 56/60, -0.02em   (landing, share page hero)
display     Inter 700, 36/40, -0.015em  (trip title, page titles)
title       Inter 700, 24/30, -0.01em   (day headers, sheet titles)
heading     Inter 600, 18/24, -0.01em
body        Inter 400, 16/24
body-sm     Inter 400, 14/20
label       Inter 600, 13/16
eyebrow     Inter 600, 11/14, +0.08em, uppercase, at most one per screen
Numbers: font-variant-numeric: tabular-nums wherever counts, times or prices change.
Serif only at 24px and up. Never serif inside calendar blocks, chips or buttons.

## Spacing and radius
Spacing scale (px): 4, 8, 12, 16, 20, 24, 32, 40, 56, 80.
Card padding 16. Screen gutter 20 on phone, 32 on laptop. Section gap 40.
Radius: chip and button 999, input 14, card 20, image inside card 14, sheet 28 (top corners),
popover 16, calendar block 12, map pin 999. Nested radius = outer radius minus padding.

## Elevation
e0  none (sections, lists)
e1  card: 0 1px 2px rgba(28,25,23,.06), 0 4px 12px rgba(28,25,23,.06), inset 0 0 0 1px var(--hairline)
e2  popover and sheet: 0 2px 6px rgba(28,25,23,.08), 0 16px 40px rgba(28,25,23,.12)
e3  dragging: 0 8px 16px rgba(28,25,23,.12), 0 24px 48px rgba(28,25,23,.16)
Use shadow and the hairline, not solid borders. Only floating things get shadow.
Translucent blur only on the floating nav pill and map controls.

## Components
Button primary: ink background, white text, pill, 48px tall, Inter 600 15px, :active scale(.97) 140ms.
Button secondary: white background, ink text, e1. Ghost: no background, ink-2 text.
Activity Card: 4:5 photo (radius 14) at the top of a 20-radius card. Name in heading. Area in body-sm ink-2.
  At most two chips (budget, duration). "from Maya" with avatar at the bottom. Like count as a small number
  with a heart, not a multi-colored ring. Liked state: filled clover heart, not a yellow pill.
Bank layout: cards vary in height with the photo. A "Most wanted" row of the top three sits above the grid.
Chip: pill, 28px tall, sunk background, label type. Selected: ink background, white text.
Input: 48px, sunk background, radius 14, no border. Focus: 2px dusk ring with 2px offset.
Chat bubble: friend = white e1, radius 20. Me = ink background, white text. Under a message that made a card,
  show a mini card (photo thumbnail + name), not a yellow pill.
Vote card: full-bleed place photo, name in white display type over a bottom scrim, details below.
  "Pass" and "Into it" buttons underneath. No map on this screen.
Day column (Plan): italic serif date header, stops as calendar blocks with a leading 8px colored dot,
  travel time between stops in ink-3. Day score (light, balanced, packed) as one small chip.
Map pin: 36px round photo, 2px white ring, e1. Selected: 44px with dusk ring. Route line in dusk.
Bottom sheet (phone): radius 28 top, grab handle 36x4 in ink-3, flick to dismiss.
Toast: bottom-center on phone, top-center on laptop.

## Imagery
Use the place's own photo first, then a free stock photo of the place, then a sunk-color block with the initial.
Detail views may use a heavily blurred copy of the photo as a backdrop.
Grain: SVG noise at 5% opacity on the landing and share page hero only.
Never: stock 3D blobs, AI-generated people, fake logos, fake testimonials.

## Voice
Warm, plain, lightly playful. At most one exclamation mark per screen. No emoji in UI chrome.
"Nothing here yet. Forward a TikTok to start the pile."
"Make the plan"   then   "Grouping by neighborhood…"  "Checking opening hours…"
"Into it" / "Pass"
"Copy link" becomes "Copied"
"That link didn't open for us. Paste the place name instead?"
"Unlock this trip · $12"
"Maya added 3 ideas"

## Motion
--ease-out: cubic-bezier(0.23, 1, 0.32, 1)       enter and exit
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)   movement on screen
--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)    sheets
Durations: press 140ms, tooltip 150ms, menu 200ms, general UI 250ms, sheet 400ms.
Layout spring: { type: "spring", duration: 0.5, bounce: 0.15 }. Snap back: { duration: 0.4, bounce: 0.25 }.
Enter from scale(.95) + opacity 0, or translateY(8px). Never from scale(0). Never ease-in.
Stagger 40ms, at most 8 items. Animate only transform and opacity. Never transition: all.
Hover effects only inside @media (hover: hover) and (pointer: fine).

Key moments:
- Message becomes card: the bubble shows "Reading the link…", then a mini card appears in place and a new card
  enters the top of the bank (opacity 0 and translateY(-8px) to rest, 250ms ease-out) with a marigold ring
  that fades over 1.2s.
- Make the plan: button presses, label steps through the real stages, then day columns enter with
  translateY(8px) + opacity, 300ms, 60ms stagger per day.
- Swipe to vote: card follows the finger, rotates up to 12deg, flies out past 30% of width or on a fast flick,
  otherwise springs back. Buttons vote with no travel.
- Moving a stop: lifted item scales to 1.02 with e3, others reflow, times update instantly.
- Copy link: label swaps to "Copied" for 2s. No toast.

Do not animate: tab switches, filters, sorting, typing, route changes, calendar navigation, hover on dense lists.

## Do not
Left-border accent stripes. Gradient text. Purple. Inter, Geist or Instrument Serif. Untouched shadcn defaults.
Emoji as icons. Sparkle icons for AI. Glass on content. Shadows on flat sections. More than two chips per card.
Centered app layouts (center only empty states and the vote card). Shimmer skeletons. Yellow pills as the
default button. Filler words like "seamless", "unlock your", "elevate".

## Accessibility
Body text contrast at least 4.5:1. Tap targets at least 44x44. Visible focus ring, never removed.
prefers-reduced-motion: keep fades, remove movement. Every swipe has a button. Images get alt text.
