// DEVELOPMENT-ONLY UI FIXTURES — Isolated sample data for Client Module Phase 1 UI preview.
// Never used for production authentication or backend persistence.

export const CLIENT_PREVIEW_USER = {
  id: 'preview_client_01',
  name: 'Ayesha Khan',
  email: 'ayesha.khan@acmelogistics.com',
  role: 'client',
  status: 'Active',
  activatedAt: '2026-12-08T10:15:00Z',
};

export const CLIENT_PREVIEW_PROJECTS = [
  {
    projectId: 'SP-2026-4821',
    name: 'Fleet & Warehouse Dispatch Portal',
    description:
      'Replace manual spreadsheet dispatch tracking with a centralized web portal for shipment booking, driver assignment, proof-of-delivery capture, and automated client billing alerts.',
    status: 'Active',
    consultationStatus: 'Awaiting Backend AI',
    createdAt: '2026-12-05T09:00:00Z',
    manager: {
      name: 'Hadia Tufail',
      email: 'hadiatufail571@gmail.com',
      role: 'Requirements Manager / Engineer',
    },
  },
  {
    projectId: 'SP-2026-5190',
    name: 'Vendor Invoice Reconciliation Module',
    description:
      'Streamline quarterly supplier invoice matching against warehouse purchase orders and flag pricing discrepancies before finance sign-off.',
    status: 'In Review',
    consultationStatus: 'Scheduled',
    createdAt: '2026-12-10T14:30:00Z',
    manager: {
      name: 'Raheel Ahmad',
      email: 'raheel.ahmad@specpilot.dev',
      role: 'Requirements Manager / Engineer',
    },
  },
];

export const CLIENT_PREVIEW_INVITATION = {
  token: 'inv_preview_valid_token',
  clientName: 'Ayesha Khan',
  clientEmail: 'ayesha.khan@acmelogistics.com',
  projectId: 'SP-2026-4821',
  projectName: 'Fleet & Warehouse Dispatch Portal',
  projectDescription:
    'Replace manual spreadsheet dispatch tracking with a centralized web portal for shipment booking, driver assignment, proof-of-delivery capture, and automated client billing alerts.',
  managerName: 'Hadia Tufail',
  managerEmail: 'hadiatufail571@gmail.com',
  expiresAt: '2026-12-19T18:00:00Z',
};

export const CLIENT_PREVIEW_FILES = [
  {
    id: 'file_01',
    projectId: 'SP-2026-4821',
    name: 'Dispatch_Process_Overview.pdf',
    kind: 'PDF',
    category: 'document',
    size: 428600,
    description: 'Current manual warehouse dispatch SOP and handoff steps.',
    uploadedAt: '2026-12-08T11:20:00Z',
    previewUrl: null,
  },
  {
    id: 'file_02',
    projectId: 'SP-2026-4821',
    name: 'Billing_Rules_Notes.docx',
    kind: 'DOCX',
    category: 'document',
    size: 96400,
    description: 'Late delivery penalty tiers and invoice approval workflow.',
    uploadedAt: '2026-12-09T09:45:00Z',
    previewUrl: null,
  },
  {
    id: 'file_03',
    projectId: 'SP-2026-4821',
    name: 'Whiteboard_Dispatch_Flow.png',
    kind: 'Image',
    category: 'image',
    size: 214500,
    description: 'Whiteboard workflow sketch showing driver check-in and barcode scan steps.',
    uploadedAt: '2026-12-09T15:10:00Z',
    previewUrl:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
          <rect width="640" height="360" fill="#F8FAFC"/>
          <rect x="24" y="24" width="592" height="312" rx="12" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
          <text x="48" y="64" font-family="Inter, sans-serif" font-size="16" font-weight="700" fill="#172B4D">Whiteboard Sketch — Dispatch Workflow</text>
          <rect x="52" y="120" width="136" height="72" rx="8" fill="#EFF6FF" stroke="#1E4F91" stroke-width="2"/>
          <text x="120" y="152" text-anchor="middle" font-family="Inter, sans-serif" font-size="12" font-weight="600" fill="#1E4F91">1. Order Intake</text>
          <text x="120" y="170" text-anchor="middle" font-family="Inter, sans-serif" font-size="10" fill="#64748B">Client Portal</text>
          <path d="M196 156 H244" stroke="#1E4F91" stroke-width="2" marker-end="url(#arrow)"/>
          <rect x="252" y="120" width="140" height="72" rx="8" fill="#EFF6FF" stroke="#1E4F91" stroke-width="2"/>
          <text x="322" y="152" text-anchor="middle" font-family="Inter, sans-serif" font-size="12" font-weight="600" fill="#1E4F91">2. Assign Driver</text>
          <text x="322" y="170" text-anchor="middle" font-family="Inter, sans-serif" font-size="10" fill="#64748B">Dispatch Desk</text>
          <path d="M400 156 H448" stroke="#1E4F91" stroke-width="2"/>
          <rect x="456" y="120" width="136" height="72" rx="8" fill="#EFF6FF" stroke="#1E4F91" stroke-width="2"/>
          <text x="524" y="152" text-anchor="middle" font-family="Inter, sans-serif" font-size="12" font-weight="600" fill="#1E4F91">3. Proof of Delivery</text>
          <text x="524" y="170" text-anchor="middle" font-family="Inter, sans-serif" font-size="10" fill="#64748B">Photo + Sign-Off</text>
          <text x="48" y="280" font-family="Inter, sans-serif" font-size="11" fill="#64748B">Sample requirement image preview (UI fixture — OCR not enabled in Phase 1)</text>
        </svg>`
      ),
  },
];

export const CLIENT_PREVIEW_REQUIREMENTS = [
  {
    id: 'FR-001',
    projectId: 'SP-2026-4821',
    title: 'Shipment Booking & Tracking Reference',
    description:
      'The system shall allow authorized operations staff to create shipment bookings with pickup address, delivery destination, cargo weight, and target delivery window, and automatically generate a unique tracking identifier.',
    category: 'Functional',
    status: 'Approved',
    sharedAt: '2026-12-10T11:00:00Z',
  },
  {
    id: 'FR-002',
    projectId: 'SP-2026-4821',
    title: 'Driver Assignment & Dispatch Notification',
    description:
      'The system shall allow dispatch supervisors to assign an available driver and vehicle to a scheduled shipment and notify the assigned driver within 30 seconds of confirmation.',
    category: 'Functional',
    status: 'Approved',
    sharedAt: '2026-12-10T11:05:00Z',
  },
  {
    id: 'FR-003',
    projectId: 'SP-2026-4821',
    title: 'Digital Proof-of-Delivery Capture',
    description:
      'The system shall record recipient signature, delivery timestamp, and an optional photo attachment upon shipment completion and link the proof-of-delivery record to the shipment ID.',
    category: 'Functional',
    status: 'Updated',
    sharedAt: '2026-12-11T09:15:00Z',
  },
  {
    id: 'NFR-001',
    projectId: 'SP-2026-4821',
    title: 'Dispatch Board Response Time',
    description:
      'The dispatch overview and shipment search views shall load and return filtered results within 2.0 seconds for up to 10,000 active shipment records under normal operating load.',
    category: 'Non-Functional',
    status: 'Approved',
    sharedAt: '2026-12-10T11:15:00Z',
  },
  {
    id: 'NFR-002',
    projectId: 'SP-2026-4821',
    title: 'Role-Restricted Access & Audit Logging',
    description:
      'The system shall restrict shipment modification and billing actions by user role and log all status transitions with user identity and UTC timestamp for audit compliance.',
    category: 'Non-Functional',
    status: 'In Review',
    sharedAt: '2026-12-11T13:40:00Z',
  },
];

export const CLIENT_PREVIEW_CONVERSATIONS = [
  {
    id: 'sess_01',
    projectId: 'SP-2026-4821',
    title: 'Initial Dispatch Scope Clarification',
    status: 'Pending Backend AI',
    updatedAt: '2026-12-10T14:20:00Z',
    messages: [
      {
        id: 'm1',
        sender: 'assistant',
        text: 'Welcome to the SpecPilot AI Consultation workspace for Fleet & Warehouse Dispatch Portal (SP-2026-4821). Share your operational goals, user roles, or attach reference files to begin.',
        timestamp: '2026-12-10T14:00:00Z',
        isSystemFixture: true,
      },
      {
        id: 'm2',
        sender: 'client',
        text: 'We need dispatchers to assign drivers to daily warehouse orders and capture signed proof-of-delivery photos so finance can issue invoices on the same day.',
        timestamp: '2026-12-10T14:05:00Z',
      },
      {
        id: 'm3',
        sender: 'system',
        text: 'Phase 1 UI Preview: Live AI follow-up question generation will activate once the FastAPI consultation model is connected in Phase 2.',
        timestamp: '2026-12-10T14:05:02Z',
      },
    ],
  },
];

export const CLIENT_PREVIEW_NOTIFICATIONS = [
  {
    id: 'notif_01',
    category: 'invitation',
    title: 'Project Invitation Accepted',
    message: 'You were granted Client access to Fleet & Warehouse Dispatch Portal (SP-2026-4821).',
    timestamp: '2026-12-08T10:15:00Z',
    read: true,
  },
  {
    id: 'notif_02',
    category: 'requirements',
    title: 'Shared Requirements Updated',
    message: 'Manager Hadia Tufail shared 5 approved/reviewed requirements for SP-2026-4821.',
    timestamp: '2026-12-11T09:15:00Z',
    read: false,
  },
  {
    id: 'notif_03',
    category: 'files',
    title: 'Reference Document Received',
    message: 'Dispatch_Process_Overview.pdf and Whiteboard_Dispatch_Flow.png are listed in your workspace.',
    timestamp: '2026-12-09T15:10:00Z',
    read: false,
  },
  {
    id: 'notif_04',
    category: 'consultation',
    title: 'AI Consultation Workspace Ready',
    message: 'You can draft consultation notes and attach context files for your upcoming elicitation session.',
    timestamp: '2026-12-10T14:00:00Z',
    read: true,
  },
];

export const CLIENT_PREVIEW_ACTIVITY = [
  {
    id: 'act_01',
    title: 'Shared requirement FR-003 updated by Manager',
    timestamp: '2026-12-11T09:15:00Z',
    type: 'requirements',
  },
  {
    id: 'act_02',
    title: 'Uploaded Whiteboard_Dispatch_Flow.png (209.5 KB)',
    timestamp: '2026-12-09T15:10:00Z',
    type: 'files',
  },
  {
    id: 'act_03',
    title: 'Uploaded Dispatch_Process_Overview.pdf (418.6 KB)',
    timestamp: '2026-12-08T11:20:00Z',
    type: 'files',
  },
  {
    id: 'act_04',
    title: 'Client account activated for project SP-2026-4821',
    timestamp: '2026-12-08T10:15:00Z',
    type: 'invitation',
  },
];
