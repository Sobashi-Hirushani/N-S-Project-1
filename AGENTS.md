# Shared development instructions

- Work one approved milestone at a time. Inspect the current source and the supplied Stitch exports before changing workflows or design.
- Use React, TypeScript, Vite and Tailwind for this frontend. Keep branding, theme tokens and demo data centralized. Reuse controls, dialogs, navigation and feedback states.
- Keep sample content visibly labeled. The frontend milestone uses fictional data and browser storage only for appearance. Future persistence, AI and multi-tenant features require a separate reviewed implementation.
- Target WCAG 2.2 AA. Check semantics, keyboard focus, mobile reflow, both palettes and reduced motion. Report verified results and remaining manual coverage.
- Use honest status labels and clear recovery. Prohibit fabricated urgency, testimonials, hidden charges, coercion and obstructive cancellation.
- Keep credentials and real business data out of source, logs, demos and archives. Treat uploads and model input as untrusted in future milestones. Verify provider terms before sending real customer data.
- Before handoff run build, type-check, lint and relevant tests. Update decisions, status, changelog and QA notes. Package complete versioned source with the lockfile, excluding dependencies, build residue, secrets and test output. Preserve prior release archives.

- Keep app routes and fixture data frontend-only until a backend milestone is approved. Verify that route changes dismiss dialogs and that focus moves to the destination or the search field as applicable.
- Check both scheme overrides before the lazy app loads and scan both themes at 320, 768, 1440 and 2560px. Keep development tools in devDependencies and put raw command logs in the release verification folder.
