import { VisaChecklistItem, VisaWorkflowStageConfig } from '@/lib/types/erp';

export const DEFAULT_VISA_STAGES: VisaWorkflowStageConfig[] = [
  { key: 'document_collection', label: 'Document Collection', order: 1 },
  { key: 'verification', label: 'Verification & Review', order: 2 },
  { key: 'embassy_submission', label: 'Embassy Submission', order: 3 },
  { key: 'biometrics_interview', label: 'Biometrics / Interview', order: 4 },
  { key: 'processing', label: 'Under Processing', order: 5 },
  { key: 'approved', label: 'Visa Approved', order: 6 },
  { key: 'delivered', label: 'Passport Delivered', order: 7 },
  { key: 'rejected', label: 'Rejected', order: 8 },
];

export const DEFAULT_VISA_CHECKLIST: VisaChecklistItem[] = [
  { id: 'doc_passport', name: 'Original Passport (min. 6 months validity)', required: true, received: false, verified: false },
  { id: 'doc_photo', name: '2 Recent White-Background Visa Photos', required: true, received: false, verified: false },
  { id: 'doc_bank', name: '6-Month Bank Statement & Solvency Certificate', required: true, received: false, verified: false },
  { id: 'doc_noc', name: 'Employer NOC / Trade License Copy', required: true, received: false, verified: false },
  { id: 'doc_itinerary', name: 'Flight Reservation & Hotel Booking', required: false, received: false, verified: false },
];
