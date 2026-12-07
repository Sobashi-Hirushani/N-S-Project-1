# Stitch audit and design system

## Source and precedence

The original ZIP was extracted to an inspection folder. Its dashboard HTML and supplied screenshots were compared with its token specification and appearance settings. The supplied standalone copy and bundled copy match after normalizing line endings and the Unicode byte-order marker. Marketing claims, plan prices and policies are reference copy for a later milestone.

W02 Fully Responsive defines the application shell and hierarchy. W02 desktop dark and the mobile dark screen inform palette and compact navigation. The full token specification explicitly pairs Syntropic Enterprise with Obsidian Violet and is the main palette and typography reference. U05 provides evidence for the appearance control. W04 guides the read-only sample document list.

## Reusable components in the references

- Shell with a workspace identity, grouped navigation, selected item, breadcrumb header and profile block.
- Mobile navigation drawer and bottom shortcuts, plus a compact header.
- Three metric tiles, status tags, document rows, verified document tiles, generator cards, short profile list and telemetry/promotion panels.
- Buttons, icon actions, search inputs, option pickers, progress indicators, navigation links, wizard steps, selectable cards, tables, preview panes and review panels.
- Light, charcoal dark, purple dark and compact dark mobile treatments. The same component model and meaningful status labels cover both implemented palettes.

## Reconciliation

- Original W02 and W02 Fully Responsive are overlapping light renders. W02 Dark is the same workspace with differences in density and context header. W02 Mobile Dark uses a different information architecture and telemetry. Use one workspace hierarchy with adaptive columns and the mobile navigation pattern.
- S01 guided and animated-preview variants depict the same Step 3 content with different previews. S01 dark and mobile add separate treatments. Keep the preview optional for future design review.
- Product Home 1/2 and Pricing 1/2 are parallel alternatives. Policy, reporting, library, billing, team, governance, review and other repeated screens are primarily theme or responsive variants. SHA-256 comparisons found zero byte-identical duplicate HTML or PNG files.
- The exports include Inter, Plus Jakarta Sans and monospace accents. Apply Plus Jakarta Sans locally and retain numeric emphasis through weight and scale.
- The W02 light nav often uses solid indigo and the dark screens use both charcoal and violet. Use semantic selected-background and accent-text roles for nav in both themes. Paired text and button colors, high-visibility field outlines, and a 2px focus indicator adjust the reference colors where needed.
- Use stacked document metadata at narrow widths. Replace proposed system health, live synchronization, countdowns, usage quotas, operational IDs and decorative status labels with static, clearly labeled fixture content or omit them.
- The large prototype contains linked destinations and the architecture index describes projected screens. Dedicated reference gaps include signup/sign-in and recovery, workspace onboarding, a standalone editing and version-history flow, export delivery/error states, and fully specified design states for every intermediate SOP step. S01 mobile depicts Step 1, S01 light depicts Step 3, and S04/S05 each have dedicated day/night screens. Step 2 has no clearly identified standalone export. B10 has no standalone light reference. Most dark mobile variants lack matching standalone light mobile images.
- The supplied logo is a screenshot without a standalone production mark asset. The application uses a replaceable book icon.

## Semantic tokens

| Role | Light | Dark |
| --- | --- | --- |
| Canvas | `#f8fafc` | `#0f0d15` |
| Panel | `#ffffff` | `#1a1722` |
| Subtle panel | `#f1f5f9` | `#24202d` |
| Main text | `#0f172a` | `#f3f0f9` |
| Secondary text | `#475569` | `#b8b1c7` |
| Primary accent | `#4f46e5` | `#a98afa` |
| Text on primary | `#ffffff` | `#19112e` |
| Selected container | `#eef2ff` | `#302445` |
| Focus | `#4338ca` | `#c4b5fd` |
| Status text, verified | `#14532d` | `#a7f3d0` |
| Status text, review | `#78350f` | `#fde68a` |

The app uses a rem-based type scale and fluid page title, a baseline 44px target at default text size, 12px panel radius and a 240px desktop sidebar. The 576px breakpoint introduces metric columns. The 768px breakpoint introduces dashboard columns. Desktop navigation starts at 1024px. Page content is capped at 1680px to maintain readable relationships at ultrawide widths. Reduced motion suppresses animated effects. Native fields and dialogs honor the resolved browser color scheme.

## Full export inventory

The archive contains 45 HTML exports, 45 PNG screenshots and nine additional document, copy or configuration files. Each listed folder contains the named conventional files.

| Export folder | HTML | Screenshot or reference |
| --- | --- | --- |
| `b01_business_memory_overview` | code.html | screen.png (1084 × 1600) |
| `b01_business_memory_overview_dark_mode` | code.html | screen.png (917 × 1600) |
| `b10_client_profiles_dark_mode` | code.html | screen.png (1337 × 1600) |
| `b10_client_profiles_mobile_dark` | code.html | screen.png (341 × 1600) |
| `c01_team_members_mobile_dark` | code.html | screen.png (524 × 1600) |
| `c01_team_members_role_access` | code.html | screen.png (1542 × 1600) |
| `c01_team_members_role_access_dark_mode` | code.html | screen.png (1550 × 1600) |
| `clickable_master_prototype_all_screens_scribeops` | code.html | screen.png (1600 × 1280) |
| `h01_help_support_center` | code.html | screen.png (1465 × 1600) |
| `h01_help_support_center_dark_mode` | code.html | screen.png (1499 × 1600) |
| `obsidian_violet` | — | DESIGN.md |
| `p01_billing_subscription_mobile_dark` | code.html | screen.png (360 × 1600) |
| `p01_billing_subscription_usage` | code.html | screen.png (1600 × 1428) |
| `p01_billing_subscription_usage_dark_mode` | code.html | screen.png (1477 × 1600) |
| `policies_page` | code.html | screen.png (522 × 1600) |
| `policies_page_dark_mode` | code.html | screen.png (515 × 1600) |
| `pricing_page_1` | code.html | screen.png (613 × 1600) |
| `pricing_page_2` | code.html | screen.png (604 × 1600) |
| `product_page_home_1` | code.html | screen.png (340 × 1600) |
| `product_page_home_2` | code.html | screen.png (339 × 1600) |
| `r01_client_report_generator` | code.html | screen.png (1183 × 1600) |
| `r01_client_report_generator_dark_mode` | code.html | screen.png (1197 × 1600) |
| `r01_report_generator_mobile_dark` | code.html | screen.png (399 × 1600) |
| `s01_ai_sop_generator_guided_wizard` | code.html | screen.png (1495 × 1600) |
| `s01_ai_sop_generator_with_animated_interactive_preview` | code.html | screen.png (951 × 1600) |
| `s01_ai_sop_generator_wizard_dark_mode` | code.html | screen.png (1600 × 1368) |
| `s01_sop_generator_mobile_dark` | code.html | screen.png (459 × 1600) |
| `s04_quality_governance_gates_dark_mode` | code.html | screen.png (1600 × 1478) |
| `s04_quality_governance_gates_review_screen` | code.html | screen.png (869 × 1600) |
| `s05_final_review_compile_sop_screen` | code.html | screen.png (1050 × 1600) |
| `s05_final_review_compile_sop_screen_dark_mode` | code.html | screen.png (1035 × 1600) |
| `scribeops_dark` | — | DESIGN.md |
| `scribeops_modern_geometric_logo` | — | screen.png (800 × 256) |
| `scribeops_operational_clarity` | — | DESIGN.md |
| `syntropic_enterprise_ai` | — | DESIGN.md |
| `t01_templates_library` | code.html | screen.png (987 × 1600) |
| `t01_templates_library_dark_mode` | code.html | screen.png (851 × 1600) |
| `t01_templates_library_mobile_dark` | code.html | screen.png (391 × 1600) |
| `three.js` | code.html | — |
| `u05_appearance_theme_settings_universal_light_dark` | code.html | screen.png (1313 × 1600) |
| `w01_workspace_sitemap_architecture_index` | code.html | screen.png (413 × 1600) |
| `w02_active_workspace_dashboard` | code.html | screen.png (1368 × 1600) |
| `w02_active_workspace_dashboard_dark_mode` | code.html | screen.png (975 × 1600) |
| `w02_active_workspace_dashboard_fully_responsive` | code.html | screen.png (1268 × 1600) |
| `w02_dashboard_mobile_dark` | code.html | screen.png (362 × 1600) |
| `w03_create_document_selector` | code.html | screen.png (1278 × 1600) |
| `w03_create_document_selector_dark_mode` | code.html | screen.png (1600 × 1358) |
| `w04_all_documents_deliverables` | code.html | screen.png (1314 × 1600) |
| `w04_all_documents_deliverables_dark_mode` | code.html | screen.png (1164 × 1600) |
| `w04_all_documents_mobile_dark` | code.html | screen.png (367 × 1600) |

Root reference files

- `build_scripts_tooling_guide_vite_postcss_eslint.md`
- `package.json_scribeops_frontend.json`
- `scribeops_full_design_system_token_specification.md`
- `tailwind.config.js_scribeops_design_tokens.txt`
- `webcopy.txt`

## Authenticated routes

The authenticated workspace and read-only sample use the same workspace shell, desktop navigation layout, mobile drawer and dock. The authenticated shell connects the persisted document library and workspace controls. The [Stitch design coverage matrix](DESIGN_COVERAGE.md) maps the supplied reference screens to implemented routes and later dependencies.
