import { documentGuides } from './guides';
export type DocumentPreset = {
  id: string;
  title: string;
  department: string;
  roles: string;
  experience: string;
  purpose: string;
  scope: string;
  prerequisites: string;
  resources: string;
  procedure: string;
  decisions: string;
  exceptions: string;
  quality: string;
  governance: string;
  approval: string;
};

export const KIND_PRESETS: Record<string, DocumentPreset[]> = {
  sop: [
    {
      id: 'client-onboarding',
      title: 'Client Onboarding & Project Kickoff',
      department: 'Client Operations & Success',
      roles: 'Onboarding Lead (Responsible), Account Director (Accountable), Client Project Sponsor (Consulted)',
      experience: 'Account Executives, Customer Success Managers, and Delivery Leads',
      purpose: 'Establish a seamless, standardized 14-day transition from contract signing to project kickoff, ensuring complete alignment on deliverables, security access, and milestones.',
      scope: 'Applies to all new B2B client accounts. Covers commercial handover, workspace provisioning, stakeholder briefing, and kickoff meeting. Excludes contractual renegotiations.',
      prerequisites: 'Fully executed Master Services Agreement (MSA), Statement of Work (SOW), and completed client technical contact dossier.',
      resources: 'ScribeOps Workspace, Client Portal Link, Project Management Board template, and Secure Communications Channel.',
      procedure: '1. Handover Verification: Review signed SOW and scope boundaries within 24 hours of contract completion.\n2. Welcome Communications: Dispatch branded welcome dossier and scheduling link for the kickoff conference within 48 hours.\n3. Workspace Provisioning: Configure access credentials, document repositories, and security permissions.\n4. Kickoff Alignment: Facilitate 45-minute kickoff meeting reviewing scope, milestone dates, and escalation contacts.\n5. Post-Kickoff Documentation: Publish meeting minutes and finalized milestone schedule within 4 business hours.',
      decisions: 'If the client requests customized communication protocols outside standard channels, require Security and Lead sign-off prior to kickoff.',
      exceptions: 'If client onboarding contact is unresponsive after 3 business days, notify Account Executive and escalate to Client Executive Sponsor.',
      quality: 'Verify all access permissions enforce least-privilege principles. Validate all milestone dates against team capacity.',
      governance: 'Compliance with ISO 27001 access controls, client NDA boundaries, and regional data privacy regulations (GDPR/CCPA).',
      approval: 'Final sign-off by Onboarding Lead and Client Success Director before moving to active project delivery.',
    },
    {
      id: 'incident-response',
      title: 'Critical Incident Triage & Outage Recovery',
      department: 'Engineering & Infrastructure',
      roles: 'Incident Commander (Responsible), Lead Systems Architect (Accountable), Customer Communications Lead (Informed)',
      experience: 'DevOps Engineers, Site Reliability Engineers, and On-Call Technical Leads',
      purpose: 'Provide rapid, structured containment and remediation for severity-1 service interruptions, minimizing customer impact and downtime.',
      scope: 'Applies to any unplanned outage, security alert, or service degradation affecting customer-facing services or data integrity.',
      prerequisites: 'PagerDuty / OpsGenie alert acknowledgment, active status dashboard access, and break-glass administrator credentials.',
      resources: 'Live incident bridge, Datadog / CloudWatch telemetry dashboards, rollback scripts, and incident log template.',
      procedure: '1. Severity Classification: Triage incoming alert within 5 minutes and assign Severity level (P1-P4).\n2. Bridge Assembly: Launch dedicated incident voice bridge and assign Incident Commander and Scribe roles.\n3. Containment & Rollback: Check recent deployment diffs; initiate automated rollback or traffic shedding if applicable.\n4. Public Communication: Post initial public status update within 15 minutes of confirmed P1 outage.\n5. Root Cause & Restoration: Identify failing dependency, apply targeted patch, and verify metric recovery for 15 steady minutes.\n6. Post-Mortem Scheduling: Schedule blameless post-incident review within 48 hours.',
      decisions: 'If rollback exceeds 10 minutes without service restoration, immediately switch to standby failover database cluster.',
      exceptions: 'If data breach or exfiltration is suspected, immediately pause diagnostic bridge and invoke Corporate Security Breach Protocol.',
      quality: 'Ensure all command actions are timestamped in the incident timeline. Validate system health metrics across all production regions.',
      governance: 'Adherence to SOC 2 Type II operational change controls and 99.95% SLA availability commitments.',
      approval: 'Incident resolution confirmed by Incident Commander and VP of Engineering.',
    },
    {
      id: 'qa-audit',
      title: 'Monthly Operational Quality Assurance Audit',
      department: 'Quality Management & Compliance',
      roles: 'QA Auditor (Responsible), Operations Director (Accountable), Department Process Owners (Consulted)',
      experience: 'Certified Quality Specialists, Team Leads, and Internal Auditors',
      purpose: 'Systematically assess operational records, customer deliverables, and compliance checkpoints against corporate quality standards.',
      scope: 'Covers random sampling of client work products, adherence to documentation checklists, and exception resolution rates over the preceding 30 days.',
      prerequisites: 'Access to monthly document logs, sampling extraction script, and previous audit corrective action items.',
      resources: 'Audit rubric checklist, discrepancy tracker, and monthly performance scorecard.',
      procedure: '1. Sample Selection: Extract randomized 10% sample of completed client documents and project deliverables.\n2. Rubric Evaluation: Score each artifact against technical accuracy, formatting compliance, and approval trails.\n3. Discrepancy Logging: Record non-conformances in discrepancy tracker with severity ranking (Minor/Major/Critical).\n4. Process Owner Debrief: Present findings to department leads to review corrective actions.\n5. Formal Reporting: Compile Executive QA Summary and publish to leadership dashboard by the 5th of each month.',
      decisions: 'If major non-conformance rate exceeds 3% in any single team, initiate immediate targeted retraining within 5 business days.',
      exceptions: 'Critical compliance failures require immediate escalation to Head of Legal and freezing of related customer outputs.',
      quality: 'Cross-check auditor scoring consistency by performing dual-blind audits on 3 sample documents.',
      governance: 'ISO 9001 Quality Management System standards and internal corporate governance mandates.',
      approval: 'Audit findings accepted by Lead QA Auditor and Operations Director.',
    },
    {
      id: 'customer-escalation',
      title: 'Customer Support Escalation & Dispute Resolution',
      department: 'Customer Support & Service',
      roles: 'Tier 2 Support Specialist (Responsible), Customer Support Manager (Accountable), Product/Engineering Liaison (Consulted)',
      experience: 'Tier 1 and Tier 2 Customer Support Representatives',
      purpose: 'Ensure escalated customer complaints, technical blockers, and billing disputes are investigated, resolved, and documented within defined SLA targets.',
      scope: 'Applies when Tier 1 frontline support cannot resolve an issue within 60 minutes or when an account executive flags customer dissatisfaction.',
      prerequisites: 'CRM support ticket history, error reproduction logs, and account subscription tier information.',
      resources: 'Support ticketing platform, internal knowledge base, refund approval matrix, and customer communication macros.',
      procedure: '1. Ticket Review: Review customer correspondence, error reproduction steps, and account SLA within 15 minutes of escalation.\n2. Direct Outreach: Send personalized acknowledgment message setting clear expectations for next update.\n3. Cross-Functional Triage: Collaborate with engineering or finance for technical debugging or invoice adjustments.\n4. Solution Delivery: Provide verified workaround or permanent resolution with clear step-by-step instructions.\n5. Post-Resolution Follow-up: Check in with the customer 48 hours post-resolution to confirm satisfaction and close ticket.',
      decisions: 'Refunds under $250 can be authorized directly by Tier 2 Specialist; refunds over $250 require Customer Support Manager approval.',
      exceptions: 'Threats of legal action or regulatory complaints must be immediately forwarded to Legal & Compliance without substantive reply.',
      quality: 'Maintain empathetic, professional tone complying with brand voice guidelines. Ensure all internal troubleshooting notes are saved.',
      governance: 'Customer satisfaction SLA benchmarks and consumer financial protection fair billing practices.',
      approval: 'Ticket closure approved by Customer Support Manager.',
    },
    {
      id: 'data-backup',
      title: 'Automated Data Backup & Disaster Recovery Verification',
      department: 'IT & Security Infrastructure',
      roles: 'Systems Administrator (Responsible), IT Security Director (Accountable), DevOps Team (Informed)',
      experience: 'Systems Engineers and IT Infrastructure Administrators',
      purpose: 'Ensure all critical databases, configurations, and customer data repositories are backed up daily, encrypted, and routinely verified through restoration drills.',
      scope: 'Encompasses all production databases, file stores, secret managers, and infrastructure-as-code manifests.',
      prerequisites: 'Multi-factor authenticated admin access to backup vaults and isolated recovery testing sandbox.',
      resources: 'Cloud backup service, checksum verification tool, isolated recovery VPC, and disaster recovery logbook.',
      procedure: '1. Snapshot Verification: Inspect automated 24-hour snapshot logs for completion and zero error flags.\n2. Replication Confirmation: Confirm secondary geo-replicated snapshots arrived in the off-site disaster recovery vault.\n3. Sandbox Restoration: Execute weekly automated restore script into isolated sandbox environment.\n4. Data Integrity Check: Run synthetic database queries and cryptographic hash checks against original tables.\n5. Audit Log Update: Record recovery time objective (RTO) and recovery point objective (RPO) metrics in compliance register.',
      decisions: 'If backup snapshot size differs by >20% from baseline, inspect for abnormal data purge or runaway process before approving replication.',
      exceptions: 'If off-site replication fails for two consecutive cycles, trigger emergency IT paging alert immediately.',
      quality: 'Ensure test restoration environment is automatically sanitized and destroyed after verification to prevent lingering data exposure.',
      governance: 'SOC 2 Type II Confidentiality/Availability criteria, ISO 27001, and HIPAA compliance mandates.',
      approval: 'Monthly DR compliance report signed by IT Security Director.',
    },
    {
      id: 'employee-offboarding',
      title: 'Employee Offboarding & Digital Asset Deprovisioning',
      department: 'Human Resources & IT Operations',
      roles: 'HR Business Partner (Responsible), IT Operations Lead (Accountable), Department Manager (Consulted)',
      experience: 'Human Resources Specialists and IT Systems Administrators',
      purpose: 'Execute timely, respectful, and legally compliant offboarding while securing corporate data, hardware assets, and proprietary knowledge.',
      scope: 'Applies to all voluntary resignations, involuntary departures, and contractor contract terminations.',
      prerequisites: 'Official departure notice, signed separation agreement (if applicable), and list of assigned company hardware and systems.',
      resources: 'Identity Management Console (SSO), Asset Tracking Register, Exit Interview Questionnaire, and Shipping Label Generator.',
      procedure: '1. Departure Notification: HR registers offboarding ticket with exact termination date and time.\n2. Access Revocation: IT terminates SSO credentials, email forwarding, and VPN certificates at the exact scheduled departure time.\n3. Hardware Recovery: Provide pre-paid return shipping box or collect company laptop, security keys, and badges in person.\n4. Exit Interview: Conduct 30-minute exit feedback session and review post-employment confidentiality obligations.\n5. Final Settlement: Coordinate with payroll for final compensation, PTO payout, and benefits transition notices.',
      decisions: 'For involuntary departures, access revocation must take place immediately upon notification meeting.',
      exceptions: 'If company property is not returned within 14 calendar days, escalate to Legal Counsel for formal asset recovery.',
      quality: 'Verify 100% of identity directory entries are confirmed deactivated via automated audit scan.',
      governance: 'Strict adherence to employment labor laws, intellectual property agreements, and corporate confidentiality policies.',
      approval: 'Offboarding sign-off confirmed by HR Director and IT Operations Lead.',
    },
  ],
  'work-instruction': [
    {
      id: 'workstation-setup',
      title: 'Secure Workstation Setup & Hardening',
      department: 'IT Operations',
      roles: 'IT Support Engineer (Responsible), IT Security Lead (Accountable)',
      experience: 'IT Helpdesk and Desktop Support Specialists',
      purpose: 'Standardize workstation configuration with full-disk encryption, endpoint protection, and required productivity suites prior to deployment.',
      scope: 'All corporate-issued Mac and Windows laptops.',
      prerequisites: 'New laptop inventory unit, MDM enrollment credentials, and corporate asset tag.',
      resources: 'Mobile Device Management (MDM) portal, Asset Management Database, Hardening Checklist.',
      procedure: '1. Hardware Inspection: Unbox device, apply physical asset tag, and log serial number in inventory.\n2. OS Installation: Run corporate clean install image via automated MDM enrollment.\n3. Encryption & Security: Enable FileVault / BitLocker; verify firewall and endpoint detection agent are active.\n4. Software Deployment: Push required office productivity, browser, and security certificate packages.\n5. Handoff Verification: Confirm user login credentials and deliver secure setup instructions to employee.',
      decisions: 'If device fails automated encryption verification, halt deployment and re-image from scratch.',
      exceptions: 'Hardware defects must be returned to vendor under warranty with RMA logged.',
      quality: 'Verify all hardening checks pass CIS Level 1 benchmarks before delivery.',
      governance: 'Corporate Information Security Policy and Endpoint Protection Guidelines.',
      approval: 'Approved by IT Support Team Lead.',
    },
    {
      id: 'release-packaging',
      title: 'Production Release Packaging & Deployment',
      department: 'DevOps & Engineering',
      roles: 'Release Engineer (Responsible), Engineering Manager (Accountable)',
      experience: 'Software Engineers and Release Managers',
      purpose: 'Execute deterministic, zero-downtime production deployments with automated testing and rollback capabilities.',
      scope: 'All microservices, web frontend bundles, and database migration scripts.',
      prerequisites: 'Approved pull requests, passing CI/CD pipeline, and green staging environment smoke tests.',
      resources: 'GitHub Actions, Kubernetes deployment console, Canary monitoring dashboard.',
      procedure: '1. Release Tagging: Create semantic version git tag and generate automated changelog.\n2. Artifact Verification: Verify SHA256 checksums of container images and frontend bundles.\n3. Canary Rollout: Deploy candidate image to 10% canary traffic pool; monitor error rates for 10 minutes.\n4. Full Promotion: If canary metrics are nominal, promote release to 100% of production traffic.\n5. Post-Deployment Smoke Test: Run automated synthetic user test suite against live endpoints.',
      decisions: 'If 5xx HTTP error rate spikes by >0.1% during canary, trigger automated one-click rollback immediately.',
      exceptions: 'Database schema migration failures require locking write queue and applying reverse migration script.',
      quality: 'Zero unhandled exceptions or latency degradation in telemetry.',
      governance: 'Change Management Approval process under SOC 2 requirements.',
      approval: 'Release approved by Release Manager.',
    },
  ],
  'training-guide': [
    {
      id: 'new-hire-orientation',
      title: 'New Team Member Orientation & First 30 Days',
      department: 'People Operations & Culture',
      roles: 'People Partner (Responsible), Hiring Manager (Accountable), Peer Buddy (Consulted)',
      experience: 'All incoming full-time employees and long-term contractors',
      purpose: 'Accelerate new hire ramp-up, establish cultural belonging, and ensure rapid competency in tools and workflows.',
      scope: 'The first 30 days of employment from day one welcome to 30-day review.',
      prerequisites: 'Signed employment contract, provisioned accounts, and assigned peer buddy.',
      resources: 'Company handbook, 30-day onboarding checklist, and learning management system.',
      procedure: '1. Day 1 Welcome: Meet peer buddy, configure laptop, and review company mission and values.\n2. Week 1 Foundations: Complete mandatory compliance and security modules; attend team standup.\n3. Week 2 Tooling: Complete hands-on training with ScribeOps and core departmental software.\n4. Week 3 First Deliverable: Ship first starter project with paired guidance from peer mentor.\n5. Day 30 Checkpoint: Conduct two-way feedback discussion with hiring manager.',
      decisions: 'If additional tool coaching is requested, allocate 5 hours of paired sessions with lead specialist.',
      exceptions: 'If onboarding milestones slip by >1 week, HR partner meets with manager to adjust workload.',
      quality: 'New hire scores $\\ge 90\\%$ on core security and operational compliance quizzes.',
      governance: 'Equal employment guidelines and company conduct standards.',
      approval: 'Orientation completed and signed off by Hiring Manager.',
    },
  ],
  'qa-checklist': [
    {
      id: 'pre-deployment-qa',
      title: 'Pre-Deployment Release & Accessibility Verification',
      department: 'Quality Assurance',
      roles: 'Lead QA Engineer (Responsible), Product Manager (Accountable)',
      experience: 'Manual & Automation QA Testers, Frontend Engineers',
      purpose: 'Verify application functionality, performance, and WCAG 2.2 AA accessibility prior to production release.',
      scope: 'All user-facing web views, modal dialogs, and critical form submissions.',
      prerequisites: 'Staging environment deployed with candidate release version.',
      resources: 'Axe DevTools, Screen reader (NVDA/VoiceOver), Network throttler, Responsive device lab.',
      procedure: '1. Automated Linting: Run automated axe-core accessibility audit ensuring zero critical violations.\n2. Keyboard Navigation: Verify all interactive controls are operable via Tab, Space, and Enter with visible focus rings.\n3. Responsive Reflow: Test viewports at 320px, 768px, 1440px, and 2560px without horizontal scroll or truncated text.\n4. Color Contrast: Verify text meets minimum 4.5:1 contrast in both Light and Dark themes.\n5. Core Workflow Walkthrough: Perform end-to-end user journeys for authentication, document creation, and export.',
      decisions: 'Any blocker or critical accessibility failure automatically vetos the deployment candidate.',
      exceptions: 'Minor visual defects may be approved for fast-follow hotfix with Product Manager concurrence.',
      quality: 'Zero Sev-1/Sev-2 bugs open in issue tracker.',
      governance: 'WCAG 2.2 AA standard compliance and corporate quality release gate policy.',
      approval: 'QA sign-off provided by Lead QA Engineer.',
    },
  ],
  policy: [
    {
      id: 'remote-work-security',
      title: 'Remote Work & Mobile Device Security Policy',
      department: 'Information Security & Compliance',
      roles: 'Chief Information Security Officer (Accountable), All Remote Personnel (Responsible)',
      experience: 'All company personnel working remotely or traveling',
      purpose: 'Establish mandatory security controls, data protection practices, and physical safeguards for remote work environments.',
      scope: 'Covers all home offices, coworking spaces, mobile devices, and remote networks used to access company data.',
      prerequisites: 'Corporate security training completion and device MDM enrollment.',
      resources: 'Corporate VPN, Password Manager, Endpoint Protection software.',
      procedure: '1. Network Security: Remote workers must use WPA3/WPA2 encrypted Wi-Fi or corporate VPN; open public Wi-Fi is prohibited without VPN.\n2. Device Physical Security: Screens must be locked whenever unattended; devices must never be left in public vehicles.\n3. Data Segregation: Company data must never be saved to personal devices, unapproved cloud drives, or USB sticks.\n4. Incident Notification: Any lost device or suspicious login must be reported to IT Security within 2 hours.\n5. Annual Attestation: All personnel must re-attest adherence to this policy annually.',
      decisions: 'Exceptions for emergency personal device access require written authorization from the CISO.',
      exceptions: 'Violations of security policy may result in immediate access revocation and disciplinary review.',
      quality: '100% compliance audit logged annually across all active employees.',
      governance: 'SOC 2 Trust Services Criteria, ISO 27001, and HIPAA compliance.',
      approval: 'Ratified by CISO and Chief Legal Officer.',
    },
  ],
};

export type GeneratedSopResult = {
  markdown: string;
  fields: Record<string, string>;
  stats: {
    words: number;
    sections: number;
    readTimeMinutes: number;
  };
};

/**
 * Synthesizes an enterprise-grade standard operating procedure or document
 * locally with 0 API budget, zero external calls, and instant response time.
 */
export function synthesizeDocument({
  kind,
  subject,
  department = '',
  roles = '',
  experience = '',
  targetAudience = '',
  purpose: customPurpose = '',
  scope: customScope = '',
  prerequisites: customPrereqs = '',
  resources: customResources = '',
  procedure: customProcedure = '',
  decisions: customDecisions = '',
  exceptions: customExceptions = '',
  quality: customQuality = '',
  governance: customGovernance = '',
  approval: customApproval = '',
  customInstructions = '',
}: {
  kind: string;
  subject: string;
  department?: string;
  roles?: string;
  experience?: string;
  targetAudience?: string;
  purpose?: string;
  scope?: string;
  prerequisites?: string;
  resources?: string;
  procedure?: string;
  decisions?: string;
  exceptions?: string;
  quality?: string;
  governance?: string;
  approval?: string;
  customInstructions?: string;
}): GeneratedSopResult {
  const cleanSubject = subject.trim() || 'Standard Operating Procedure';
  const cleanDept = department.trim() || 'Operations';
  const cleanRoles = roles.trim() || 'Process Operator (Responsible), Team Lead (Accountable)';
  const cleanAudience = targetAudience.trim() || experience.trim() || 'All authorized team members and trained specialists';
  const extraGuidance = customInstructions.trim() ? ` Additional guidance: ${customInstructions.trim()}` : '';
  const kindTitles: Record<string, string> = {
    sop: 'Standard Operating Procedure',
    'work-instruction': 'Work Instruction',
    'training-guide': 'Training Guide',
    'qa-checklist': 'QA Checklist',
    policy: 'Department Policy',
  };
  const titlePrefix = kindTitles[kind] ?? 'Standard Operating Procedure';
  const docId = (kind.toUpperCase().slice(0, 3)) + '-' + Math.random().toString(36).substring(2, 7).toUpperCase();
  const effectiveDate = new Date().toISOString().slice(0, 10);

  // Look up if there's a closely matching preset for richer domain depth
  const presets = KIND_PRESETS[kind] ?? KIND_PRESETS.sop;
  const matchedPreset = presets.find(p =>
    p.title.toLowerCase().includes(cleanSubject.toLowerCase()) ||
    cleanSubject.toLowerCase().includes(p.title.toLowerCase())
  );

  const purpose = customPurpose.trim() || ((matchedPreset?.purpose ??
    `Establish a rigorous, standardized operational workflow for ${cleanSubject}, ensuring predictable quality, adherence to compliance standards, and systematic error reduction across the ${cleanDept} department.`) + extraGuidance);

  const scope = customScope.trim() || (matchedPreset?.scope ??
    `Applies to all activities associated with ${cleanSubject} within ${cleanDept}. Governs standard operational cycles and baseline quality expectations. Excludes unauthorized manual overrides.`);

  const prerequisites = customPrereqs.trim() || (matchedPreset?.prerequisites ??
    `1. Verified user credentials and system authorization within corporate identity management.\n2. Standard workstations configured with required productivity and security software.\n3. Documented inputs, ticket requests, or customer specifications ready for processing.`);

  const resources = customResources.trim() || (matchedPreset?.resources ??
    `ScribeOps Documentation Portal, Departmental Workflow Board, Issue Tracker, and standard operating templates.`);

  const procedure = customProcedure.trim() || (matchedPreset?.procedure ??
    `1. Intake & Verification: Review input requirements and verify all required documentation is present before initiating work.\n2. Execution Phase: Perform step-by-step tasks strictly adhering to documented specifications and safety protocols.\n3. In-Line Verification: Inspect preliminary work outputs against defined quality rubrics.\n4. Logging & Documentation: Record action logs, timestamps, and work item IDs in the central audit tracking register.\n5. Handoff & Closure: Notify downstream stakeholders and mark the workflow item as complete.`);

  const decisions = customDecisions.trim() || (matchedPreset?.decisions ??
    `If input data is ambiguous or contradictory, pause execution and consult the Process Lead rather than making discretionary assumptions.`);

  const exceptions = customExceptions.trim() || (matchedPreset?.exceptions ??
    `In the event of critical system failures, data discrepancies, or security alerts, immediately halt operations, notify the designated Incident Lead, and log an incident ticket within 30 minutes.`);

  const quality = customQuality.trim() || (matchedPreset?.quality ??
    `Verify 100% of checklist items before final sign-off. Ensure zero unhandled discrepancies and complete audit trail attachment.`);

  const governance = customGovernance.trim() || (matchedPreset?.governance ??
    `Mandatory compliance with corporate data integrity policies, ISO 9001 quality management guidelines, and regional regulatory mandates.`);

  const approval = customApproval.trim() || (matchedPreset?.approval ??
    `Formal review and authorization by ${cleanDept} Team Lead or Operations Director prior to archiving or client delivery.`);

  const fields: Record<string, string> = {
    subject: cleanSubject,
    department: cleanDept,
    roles: cleanRoles,
    experience: cleanAudience,
    purpose,
    scope,
    prerequisites,
    resources,
    procedure,
    decisions,
    exceptions,
    quality,
    governance,
    approval,
  };

  const markdown = [
    `# ${titlePrefix}: ${cleanSubject}`,
    '',
    `**Document ID:** ${docId}  `,
    `**Department:** ${cleanDept}  `,
    `**Target Audience:** ${cleanAudience}  `,
    `**Effective Date:** ${effectiveDate}  `,
    `**Review Cycle:** Annual (or upon major operational change)  `,
    '',
    '---',
    '',
    '## 1. Purpose & Objectives',
    purpose,
    '',
    '## 2. Scope & Applicability',
    scope,
    '',
    '## 3. Roles & Responsibilities',
    cleanRoles,
    '',
    '## 4. Prerequisites & Required Tools',
    prerequisites,
    '',
    '### Required Resources',
    resources,
    '',
    kind === 'sop' ? '## 5. Step-by-Step Execution Procedure' : `## 5. ${documentGuides[kind]?.headings[2] ?? 'Steps'}`,
    procedure,
    '',
    '### Decision Criteria & Branching Rules',
    decisions,
    '',
    '## 6. Exceptions, Edge Cases & Escalation',
    exceptions,
    '',
    '## 7. Quality Standards & Verification Checklist',
    quality,
    '',
    '## 8. Governance & Approvals',
    `- **Governance Mandate:** ${governance}`,
    `- **Reviewer & Final Sign-Off:** ${approval}`,
    `- **Status:** Draft ready for stakeholder review`,
  ].join('\n');

  const words = markdown.split(/\s+/).filter(Boolean).length;
  const sections = 8;
  const readTimeMinutes = Math.max(1, Math.ceil(words / 200));

  return {
    markdown,
    fields,
    stats: {
      words,
      sections,
      readTimeMinutes,
    },
  };
}
