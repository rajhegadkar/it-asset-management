import { customizationApi } from './customizationApi.js';

const WORKFLOW_ONLY_STATUSES = new Set(['ASSIGNED', 'DISPOSED', 'RETIRED']);

/**
 * Safely parses stored customFields JSON strings or objects.
 */
export function parseCustomFieldsObject(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as Record<string, any>) } : {};
}

export interface EditableAssetStatusOption {
  code: string;
  name: string;
}

const FALLBACK_EDITABLE_STATUSES: EditableAssetStatusOption[] = [
  { code: 'AVAILABLE', name: 'AVAILABLE (In Stock)' },
  { code: 'UNDER_MAINTENANCE', name: 'UNDER_MAINTENANCE' },
  { code: 'REPAIR', name: 'REPAIR' },
  { code: 'DAMAGED', name: 'DAMAGED' },
  { code: 'LOST', name: 'LOST' },
  { code: 'STOLEN', name: 'STOLEN' },
];

/**
 * Loads active custom workflow statuses suitable for manual Asset Edit forms,
 * excluding workflow-only states (ASSIGNED, DISPOSED, RETIRED) unless preserving currentStatus.
 */
export async function fetchEditableAssetStatuses(currentStatus?: string): Promise<EditableAssetStatusOption[]> {
  const byCode = new Map<string, EditableAssetStatusOption>();
  try {
    const custom = await customizationApi.getStatuses();
    for (const s of custom || []) {
      if (s.isArchived) continue;
      if (WORKFLOW_ONLY_STATUSES.has(s.code)) continue;
      byCode.set(s.code, { code: s.code, name: `${s.code} (${s.name})` });
    }
  } catch {
    /* fallback to built-ins */
  }
  for (const base of FALLBACK_EDITABLE_STATUSES) {
    if (!byCode.has(base.code)) byCode.set(base.code, base);
  }
  if (currentStatus && !byCode.has(currentStatus)) {
    byCode.set(currentStatus, { code: currentStatus, name: `${currentStatus} (Current Custody/State)` });
  }
  return Array.from(byCode.values());
}
