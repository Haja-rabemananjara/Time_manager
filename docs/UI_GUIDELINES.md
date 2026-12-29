# UI Guidelines

This file describes how the PrimeBank Time Manager front end looks and behaves. Read it before you build a new page, and check your PR against the list at the end.

People will open this app several times a day to clock in, check their hours or manage a team. So we keep it quiet: white surfaces, readable text, and green only where it helps you find your way. Our first sidebar was dark green and it felt heavy after a few minutes, which is why the app is mostly white today.

## 1. General idea

Each screen should have one obvious thing to do. If a page has a main action (add a user, save a form), it gets the green button, and everything else uses an outline or ghost button.

Never leave the user guessing. A list that is loading shows a skeleton, an empty list says so, and an error comes with a "Réessayer" button.

## 2. Colors

All colors live in `frontend/src/index.css` as HSL variables and are exposed to Tailwind. In components, use the token names (`bg-primary`, `text-muted-foreground`) rather than hex codes or raw Tailwind colors like `bg-green-600`. If a color you need is missing, add a token instead of hard-coding it.

The palette comes from the PrimeBank logo: a deep green, a mint highlight and a touch of gold.

The colors are shown here in hex because it is easier to read. In `index.css` the same colors are written in HSL, which is the format Tailwind and shadcn expect.

| Token | Color | Where we use it |
|---|---|---|
| `--primary` | `#1E7B48` | Main buttons, active menu item, links, focus ring |
| `--primary-soft` | `#E6F4EC` | Background of the active menu item and of small icons |
| `--background` | `#F3F4F1` | Page background |
| `--card` | `#FFFFFF` | Cards, tables, dialogs, sidebar |
| `--foreground` | `#13201A` | Main text |
| `--muted-foreground` | `#57665E` | Secondary text and labels |
| `--border` | `#E1E5E0` | Card and input borders |

For statuses we have `success`, `warning`, `danger` and `info`, each with a `-soft` version for backgrounds. The "Actif" badge, for example, is `text-success` on `bg-success-soft`. A status should never rely on color alone, so always put a word next to it.

The dark green panel and the `--sky-*` tokens belong to the login page only. The panel changes shade with the current weather, which is a nice detail there but would be distracting inside the app.

## 3. Text

We use Inter, loaded from Google Fonts in `index.html`. Page titles are `text-2xl font-bold`, section titles `text-base font-semibold`, and most of the interface is `text-sm`. Times and durations get `tabular-nums` so the digits don't shift when the clock moves.

The interface is in French and uses sentence case: "Ajouter un utilisateur", not "Ajouter Un Utilisateur". Durations are written "6 h 32" and times use the 24-hour clock.

## 4. Layout

Every page after login sits inside `AppLayout`: a white sidebar on the left (it turns into a slide-out menu under 1024 px), a top bar with notifications and the account menu, and the page itself.

Pages start with an `h1` and one line of description. Forms and the profile page are limited to `max-w-5xl`, tables and dashboards to `max-w-6xl`. Check every page at 390 px wide: nothing should scroll sideways. In tables, we hide the less useful columns on small screens (`hidden md:table-cell`) instead of shrinking the text.

Cards use `rounded-xl`, a thin border and `shadow-soft`. We keep shadows very light; if a card needs a heavy shadow to stand out, the layout probably needs more space instead.

## 5. Actions and feedback

**Confirmations.** Anything hard to undo, like deactivating an account, goes through `ConfirmDialog`. The title asks the question ("Désactiver Marie Dupont ?") and the text explains what will happen. The confirm button is on the left and "Annuler" on the right, so people don't click through out of habit. Deleting your own account asks for one more step: you have to type your e-mail before the button unlocks.

**No tricks.** We don't pre-check options for the user, we don't make "Annuler" harder to find than "Confirmer", and a button that deletes something says so.

**Disabled buttons.** A disabled button should explain itself, usually with a tooltip. The clock button on the dashboard, for instance, says the feature is coming soon. While a request is running, the button is disabled and shows "Un instant…" so it can't be sent twice.

**Toasts.** After an action, a short toast confirms it in the bottom right corner ("Sophie Martin a été ajoutée."). Error toasts say what to do next, not just that something failed. Form errors appear under the field concerned.

## 6. Tables, figures and charts

Tables sit inside a card. The first column stacks the name and the e-mail, and row actions are hidden behind a `...` menu at the end of the row. Sortable columns show a small arrow.

On the dashboard, each figure is a small tile with a label above and the value below. The weekly chart uses a single green, lighter for past days and full for today. Add a text alternative to every chart (an `aria-label` is enough) for people who can't see it.

## 7. Components

The base components come from shadcn/ui and live in `frontend/src/components/ui/`: avatar, badge, button, calendar, card, checkbox, dialog, dropdown-menu, input, label, popover, radio-group, select, separator, sheet, skeleton, sonner, switch, table, tabs and tooltip. Chaymae looks after this folder, so don't edit those files in a feature PR. If you need a variation, build it in `components/shared/` on top of them.

Shared components (`AppLayout`, `AppSidebar`, `AppTopbar`, `ConfirmDialog`) go through their own PR, reviewed by the front-end referent.

Icons come from `lucide-react`, at `size-4` in buttons and text. Purely decorative icons get `aria-hidden`.

## 8. Accessibility

Every field has a visible label; the placeholder is only an example. Every page must be usable with the keyboard alone: Tab and Shift+Tab move between controls in a logical order, Enter or Space activates a button, and Esc closes any dialog, menu or popover without applying anything. The focus ring must stay visible, and a dialog never traps the focus without a way out.

Buttons with only an icon need an `aria-label`, for example "Actions pour Marie Dupont". A dialog or popover needs an accessible name too (`aria-label` or `DialogTitle`).

Contrast follows WCAG AA: 4.5:1 for normal text, 3:1 for large text (18 px bold or 24 px) and for UI components such as input borders and focus rings. Check every new color pair.

**How it is checked.** Each main page has an axe test (`*.a11y.test.tsx`, helper `checkA11y` in `src/test/axe.ts`) that runs in the `frontend-test` CI job, so a violation blocks the PR. jsdom cannot compute colors, so contrast is checked separately. Automated tools find only part of the problems, which is why the keyboard check and the checklist below stay manual.

## Before opening a front-end PR

- [ ] No hard-coded colors, only tokens
- [ ] Loading, empty and error states are handled
- [ ] Destructive actions use `ConfirmDialog`
- [ ] The page works at 390 px and with the keyboard (Tab, Enter, Esc)
- [ ] Fields have labels, icon buttons and dialogs have an accessible name
- [ ] Text contrast reaches AA (4.5:1, or 3:1 for large text and UI components)
- [ ] An axe test covers any new page or dialog
- [ ] Dark patterns checked (section 9)
- [ ] Compared with the mockup

## 9. Dark patterns

A dark pattern pushes people toward a choice they would not make with a clear view. Time tracking is sensitive (working hours, personal data, GDPR), so we avoid them. Check every new text and every new dialog against this list.

- **Consent.** Nothing is pre-checked. Refusing is as easy as accepting.
- **Symmetry.** "Annuler" is as visible as "Confirmer" (same size and contrast). We never hide the way out.
- **Honest labels.** A button says what it does ("Supprimer l'équipe", not "Continuer"). A text never announces something the app does not do.
- **Neutral wording.** We describe the situation, never the person: "Aucun pointage en cours", not "Vous n'avez pas encore pointé". `wording.test.ts` and `test_wording.py` refuse the usual guilt-tripping phrases; a person still has to read the rest.
- **Destructive actions.** Always confirmed through `ConfirmDialog`, with the consequences written out. When both answers are final, we say so for both, not only for the refusal.
- **No hidden steps.** Account deletion and data export are easy to find, not buried.
- **No pressure.** No fake urgency, no countdowns, no nagging pop-ups. One exception: the idle logout shows the seconds left, because the deadline is real and protects the data. It can be extended in one click.
- **Default settings.** Clock reminders and e-mails are on by default, because a forgotten clock costs the person hours. Each one is turned off with one switch in Paramètres. Push notifications and location stay off until the person asks for them.
- **Clock in and out.** The buttons never change meaning, and a mistaken action can be corrected and is logged.