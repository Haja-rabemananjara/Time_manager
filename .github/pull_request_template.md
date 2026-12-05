## What and why

<!-- Short description of the change and the task number (e.g. 5.4). -->

## Checks

- [ ] CI is green (lint, tests, coverage, security gates)
- [ ] Tests added or updated

## Front-end PR only (UI_GUIDELINES, sections 5, 8 and 9)

Accessibility:
- [ ] Usable with the keyboard alone (Tab, Enter, Esc), focus always visible
- [ ] Text contrast is at least 4.5:1 (3:1 for large text and UI components)
- [ ] An axe test covers any new page or dialog

Dark patterns:
- [ ] No option is pre-checked for the user (consent, newsletters, sharing)
- [ ] "Annuler" is as easy to find as "Confirmer"
- [ ] A button that deletes or deactivates says so, and asks for confirmation
- [ ] No guilt-tripping or misleading wording
- [ ] Declining or leaving takes no more effort than accepting
- [ ] Costs, consequences and data use are stated before the action, not after