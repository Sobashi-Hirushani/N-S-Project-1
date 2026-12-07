# Stitch design coverage

Reviewed the 45 HTML exports and 45 PNG screens in `stitch_sop.zip`, including the desktop, mobile and dark variants. The separately supplied `Webcopy.txt` informed the public content hierarchy. The prototype navigation and example data describe design intent.

| Reference and variants | Coverage in v1.1.0 |
| --- | --- |
| W01 workspace sitemap and integrated prototypes | Dashboard, create, library, memory, team, settings, billing and help routes share one shell. Product, pricing and policies use public routes. |
| W02 dashboard, responsive, dark and mobile | Workspace name, live document counts, recent documents and primary creation action. Integrations and operational health require production telemetry. |
| W03 creation selector, light and dark | Six actual document types, keyboard-selectable cards, required title, and transition into the saved draft editor. |
| W04 deliverables, light, dark and mobile | Tenant-scoped titles and status, search, filters, pagination, editor, approval, PDF access and deletion confirmation. Additional lifecycle actions are scheduled for Milestone 06. |
| U05 appearance | Light, Dark and System preferences persist per browser. Settings also hosts account controls, email verification and PDF branding. |
| C01 team, light, dark and mobile | Existing real membership listing, invitations and removals are grouped on the Team route. Role changes and commercial seat management belong to Milestone 07. |
| P01 billing, light, dark and mobile | Installed Paddle status, plan and allowance disclosure, trial dates, checkout recovery and cancellation portal. Usage history and invoice presentation belong to Milestone 07. |
| H01 support, light and dark | Working guides and installation-configured support email. |
| Product variants 1 and 2 | Hero, workspace action, feature sections, workflow and FAQ. Current features and terms determine the copy. |
| Pricing variants 1 and 2 | Existing USD monthly prices, Business allowance from the API, trial and cancellation copy, and workspace links. |
| Policies, light and dark | Data access, AI data flow, account controls, subscription terms and optional contact. Final legal terms and refund policy require review. |
| B01 Business Memory, light and dark | Existing workspace guidance and profiles are reachable. Structured profile fields and context selection belong to Milestone 03. |
| B10 client profiles, dark and mobile | Client-specific structure and reporting preferences belong to Milestone 03. |
| S01 guided, preview, dark and mobile, S04 governance variants, S05 review variants | The basic draft editor works. The guided SOP workflow and structured review belong to Milestone 04. |
| R01 report generator, light, dark and mobile | Supported file import works in a report draft. Dedicated reporting workflow and comparison belong to Milestone 05. |
| T01 template library, light, dark and mobile | Local outline generation works. Saved reusable document templates and library belong to Milestone 06. |
| Geometric logo, token references and design-system variants | Existing centrally configurable mark and semantic indigo and violet palette reflected in authenticated and public views. |
| Tooling and prototype references | Vite, React, TypeScript and Tailwind are retained. Prototype assets remain reference material. |

Product copy omits performance guarantees, implied model training, unlimited AI allowances, guaranteed refunds, and service claims that need approval or measurements. Business AI allowances and product pricing follow the approved implementation. Keep the public copy aligned with verified features as later milestones ship.
