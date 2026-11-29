# ONYA Calm Mobility Design System

## Direction

ONYA should feel simple, trustworthy and easy to scan while moving. The interface uses warm neutral surfaces, direct language and one restrained cobalt action colour. Maps and the next required action lead; decoration never competes with the task.

## Colour

- Canvas `#F6F7F5` — warm app background and status-bar continuation.
- Surface `#FFFFFF` — cards, sheets and navigation.
- Ink `#17181A` — primary text and high-emphasis icons.
- Muted `#5F625F` — supporting copy.
- Outline `#DDDEDA` — quiet separators and field boundaries.
- Brand `#2455E6` — primary actions, selected states and route emphasis.
- Brand soft `#E8EDFF` — informational cards and selected backgrounds.
- Success `#187653` and danger `#B42318` — state only, always paired with words or icons.

Do not use a full bright-blue page when a neutral surface and blue action will communicate the same hierarchy.

## Typography

- Inter is the only product typeface.
- Display: `Inter_800ExtraBold`, sentence case where possible.
- Strong: `Inter_700Bold`.
- Labels: `Inter_600SemiBold`.
- Body: `Inter_400Regular`.
- Avoid condensed display type, excessive tracking and long all-caps passages.

## Geometry and spacing

- Screen padding: 20px; compact card gutters: 16px.
- Cards: 20–24px radius.
- Inputs: 16px radius.
- Primary controls and compact status chips: pill radius.
- Touch targets are at least 44px.
- Prefer space and surface changes to heavy rules. One-pixel outlines are the maximum for ordinary controls.

## Core patterns

- Home: next task first, useful map, short status, four-item bottom navigation.
- Lists: independent rounded cards with one obvious tap target; do not recreate spreadsheet rows.
- Forms: one decision per section, plain labels, persistent primary action.
- Delivery state: show the current state, what happens next and who is responsible.
- Verification/payment: make success unmistakable with an icon, explicit title and next action.
- Navigation: white surface, quiet inactive icons, cobalt selected state. Bottom safe-area fill belongs to the navigation surface, not stretched buttons.

## Motion and accessibility

- Use 150–220ms ease-out transitions only for selection, sheets and feedback.
- Respect reduced motion.
- Status cannot rely on colour alone.
- Text and controls must maintain WCAG AA contrast.
- Errors state what happened and what the user can do next.

## Voice

Plain Australian English. Prefer “Payment successful”, “Add photo evidence” and “Location update needed” over codes or operational jargon.
