// Shared Reporting Matrix (RA1-RA4) higher-level auto-approval helpers.
// Mirrors dbo.fn_NormRole and the SQL approval SPs so frontend button gating,
// tab filtering, and "Approved by <Role>" status displays stay 100% in sync.

export interface ApprovalSlot {
  level: 1 | 2 | 3 | 4;
  role: string;
  normRole: string;
  status: string;
  approved: boolean;
  autoApproved: boolean;
  rejected: boolean;
}

export interface HierarchyActionInfo {
  canAct: boolean;
  myLevel: number | null;
  currentLevel: number;
  isHigherOverride: boolean;
  skippedRoles: string[];
}

export const safeApprovalText = (val: any): string => {
  if (val === null || val === undefined) return "";
  if (typeof val === "object") return "";
  return String(val).trim();
};

export const normalizeRole = (val: any): string => {
  const s = safeApprovalText(val).toLowerCase();
  if (!s || s === "-" || s === "select" || s === "null" || s === "none" || s === "undefined") {
    return "";
  }
  return s.replace(/[\.\s]+/g, "");
};

export const isSlotAutoApproved = (status: any): boolean => {
  const s = safeApprovalText(status).toLowerCase();
  return s === "auto approved" || s === "auto-approved" || s.includes("auto approved");
};

export const isSlotApproved = (status: any): boolean => {
  const s = safeApprovalText(status).toLowerCase();
  return s === "approved" || s === "accepted" || isSlotAutoApproved(s);
};

export const isSlotRejected = (status: any): boolean => {
  const s = safeApprovalText(status).toLowerCase();
  return s === "rejected" || s.includes("reject");
};

const pickField = (item: any, ...keys: string[]): any => {
  if (!item) return undefined;
  for (const k of keys) {
    if (item[k] !== undefined && item[k] !== null && item[k] !== "") {
      if (typeof item[k] === "object" && Object.keys(item[k]).length === 0) continue;
      return item[k];
    }
  }
  return undefined;
};

export const getApprovalSlots = (item: any): ApprovalSlot[] => {
  if (!item) return [];
  const raw: Array<{ level: 1 | 2 | 3 | 4; role: any; status: any }> = [
    {
      level: 1,
      role: pickField(item, "RA1", "rA1", "ra1"),
      status: pickField(item, "RA1_Status", "rA1_Status", "ra1_Status", "RA1Status", "rA1Status", "ra1Status"),
    },
    {
      level: 2,
      role: pickField(item, "RA2", "rA2", "ra2"),
      status: pickField(item, "RA2_Status", "rA2_Status", "ra2_Status", "RA2Status", "rA2Status", "ra2Status"),
    },
    {
      level: 3,
      role: pickField(item, "RA3", "rA3", "ra3"),
      status: pickField(item, "RA3_Status", "rA3_Status", "ra3_Status", "RA3Status", "rA3Status", "ra3Status"),
    },
    {
      level: 4,
      role: pickField(item, "RA4", "rA4", "ra4"),
      status: pickField(item, "RA4_Status", "rA4_Status", "ra4_Status", "RA4Status", "rA4Status", "ra4Status"),
    },
  ];

  const slots: ApprovalSlot[] = [];
  for (const entry of raw) {
    const roleStr = safeApprovalText(entry.role);
    const norm = normalizeRole(roleStr);
    if (!norm) continue;
    const stStr = safeApprovalText(entry.status);
    slots.push({
      level: entry.level,
      role: roleStr,
      normRole: norm,
      status: stStr,
      approved: isSlotApproved(stStr),
      autoApproved: isSlotAutoApproved(stStr),
      rejected: isSlotRejected(stStr),
    });
  }
  return slots;
};

export const roleMatches = (
  slotRole: any,
  userDesignation: any,
  userEmpCode?: any,
  allowSubstring: boolean = false
): boolean => {
  const slotNorm = normalizeRole(slotRole);
  if (!slotNorm) return false;
  const userNorm = normalizeRole(userDesignation);
  const empCodeStr = safeApprovalText(userEmpCode).toLowerCase();
  const rawSlot = safeApprovalText(slotRole).toLowerCase();

  if (empCodeStr && rawSlot === empCodeStr) return true;
  if (!userNorm) return false;
  if (slotNorm === userNorm) return true;
  if (allowSubstring && userNorm.length >= 3 && slotNorm.length >= 3) {
    if (slotNorm.includes(userNorm) || userNorm.includes(slotNorm)) return true;
  }
  return false;
};

export const getEffectiveCurrentLevel = (item: any): number => {
  const raw = Number(pickField(item, "CurrentLevel", "currentLevel") || 0);
  if (raw >= 1 && raw <= 4) return raw;
  const slots = getApprovalSlots(item);
  const firstPending = slots.find((s) => !s.approved && !s.rejected);
  return firstPending ? firstPending.level : 1;
};

export const isRequestFinalized = (item: any): boolean => {
  const st = safeApprovalText(pickField(item, "L_status", "l_status", "Status", "status", "FinalStatus")).toLowerCase();
  if (st.includes("approved") || st.includes("accepted") || st.includes("rejected")) {
    return true;
  }
  const slots = getApprovalSlots(item);
  if (slots.length > 0) {
    if (slots.some((s) => s.rejected)) return true;
    if (slots.every((s) => s.approved)) return true;
  }
  return false;
};

/**
 * Determines whether the logged-in user can act on a pending request under
 * the Reporting Matrix hierarchy (RA1 Level 1 -> RA4 Level 4).
 * Any configured RA at or above CurrentLevel can approve/reject.
 */
export const getHierarchyActionInfo = (
  item: any,
  userDesignation: any,
  userEmpCode?: any,
  options?: { allowSubstring?: boolean; isPermission?: boolean }
): HierarchyActionInfo => {
  const currentLevel = getEffectiveCurrentLevel(item);
  if (!item || isRequestFinalized(item)) {
    return { canAct: false, myLevel: null, currentLevel, isHigherOverride: false, skippedRoles: [] };
  }

  const allowSub = !!options?.allowSubstring;
  const minLevel = options?.isPermission ? 1 : currentLevel;
  const slots = getApprovalSlots(item);

  let myLevel: number | null = null;
  for (const slot of slots) {
    if (slot.level < minLevel) continue;
    if (slot.approved || slot.rejected) continue;
    if (roleMatches(slot.role, userDesignation, userEmpCode, allowSub)) {
      if (myLevel === null || slot.level > myLevel) {
        myLevel = slot.level;
      }
    }
  }

  // Fallback for legacy requests where only CurrentRA is set
  if (myLevel === null) {
    const currentRA = pickField(item, "CurrentRA", "currentRA", "currentRa");
    if (currentRA && roleMatches(currentRA, userDesignation, userEmpCode, allowSub)) {
      myLevel = currentLevel;
    }
  }

  if (myLevel === null) {
    return { canAct: false, myLevel: null, currentLevel, isHigherOverride: false, skippedRoles: [] };
  }

  const skippedRoles = slots
    .filter((s) => s.level < myLevel! && !s.approved && !s.rejected)
    .map((s) => s.role);

  return {
    canAct: true,
    myLevel,
    currentLevel,
    isHigherOverride: myLevel > currentLevel && skippedRoles.length > 0,
    skippedRoles,
  };
};

export const isDirectApprovalItem = (item: any): boolean => {
  if (!item) return false;
  const flag = pickField(item, "IsDirectApproval", "isDirectApproval");
  if (flag === true || flag === 1 || String(flag).toLowerCase() === "true" || String(flag) === "1") {
    return true;
  }
  const slots = getApprovalSlots(item);
  return slots.some((s) => s.autoApproved);
};

export const getDirectApproverRole = (item: any): string => {
  if (!item) return "";

  const actionByRole = safeApprovalText(pickField(item, "ActionByRole", "actionByRole"));
  if (isDirectApprovalItem(item) && actionByRole) {
    return actionByRole;
  }

  // Fallback from formatted status text "Approved by <Role>"
  const rawStatus = safeApprovalText(pickField(item, "L_status", "l_status", "Status", "status", "FinalStatus"));
  const m = /^approved\s+by\s+(.+)$/i.exec(rawStatus);
  if (m && m[1]?.trim()) {
    return m[1].trim();
  }

  // Fallback from chain: highest explicitly-approved (non-auto) slot when any lower slot was auto-approved
  const slots = getApprovalSlots(item);
  if (slots.some((s) => s.autoApproved)) {
    const explicit = [...slots].reverse().find((s) => s.approved && !s.autoApproved);
    if (explicit) return explicit.role;
  }

  return "";
};

export const formatApprovedStatusLabel = (item: any): string => {
  const directRole = getDirectApproverRole(item);
  if (directRole) {
    return `Approved by ${directRole}`;
  }
  return "Approved";
};

export const formatApprovedBySummary = (item: any): string => {
  if (!item) return "Not Approved Yet";

  const directRole = getDirectApproverRole(item);
  if (directRole) {
    return `${directRole} (Direct Approval)`;
  }

  const slots = getApprovalSlots(item);
  const approvedRoles = slots.filter((s) => s.approved && !s.autoApproved).map((s) => s.role);
  if (approvedRoles.length > 0) {
    return approvedRoles.join(" → ");
  }

  const actionByRole = safeApprovalText(pickField(item, "ActionByRole", "actionByRole"));
  if (actionByRole) return actionByRole;

  return "Not Approved Yet";
};
