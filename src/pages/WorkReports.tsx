import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import {
  IonPage,
  IonHeader,
  IonToolbar,
  IonContent,
  IonSelect,
  IonSelectOption,
  IonToast,
  IonModal,
  IonDatetime,
  IonButton,
} from "@ionic/react";
import axios from "axios";
import {
  ClipboardCheck,
  History,
  PlusCircle,
  FileText,
  MapPin,
  User,
  Calendar,
  Send,
  RefreshCcw,
  Search,
  Layout,
  Edit2,
  ChevronDown,
  XCircle,
  Check,
  X,
  ChevronLeft,
  ShieldAlert,
  Clock,
  Lock,
  ListChecks,
  AlertTriangle,
  Layers,
  Sparkles,
  AlertCircle,
  Building
} from "lucide-react";
import {
  personOutline,
  layersOutline,
  searchOutline,
  closeCircle,
  checkmarkCircle,
  calendarOutline
} from "ionicons/icons";
import { IonIcon } from "@ionic/react";
import moment from "moment";
import { API_BASE } from "../config";
import { apiService } from "../utils/apiService";
import { workReportQueueService, QueuedActivity } from "../services/workReportQueueService";
import { PendingTasksAlertModal, PendingTaskItem } from "../components/PendingTasksAlertModal";
import "./WorkReports.css";
import { useHistory } from "react-router-dom";

const generateMonthList = () => {
  const months: string[] = [];
  const startYear = 2014;
  const current = moment().utcOffset("+05:30").add(1, 'month');
  const currentYear = current.year();

  for (let y = currentYear; y >= startYear; y--) {
    const endMonth = y === currentYear ? current.month() : 11;
    for (let m = endMonth; m >= 0; m--) {
      months.push(moment().utcOffset("+05:30").year(y).month(m).format("MMM-YYYY"));
    }
  }
  return months;
};


const WorkReports: React.FC = () => {
  const [activeSection, setActiveSection] = useState<"submit" | "reports">(
    "submit"
  );
  const [selectedClient, setSelectedClient] = useState<string | null>(null);
  const [workLocation, setWorkLocation] = useState<string>("In-House");
  const [reportContent, setReportContent] = useState<string>("");
  const [reportDate, setReportDate] = useState<string>(new Date().toISOString());
  const [showDateModal, setShowDateModal] = useState(false);

  const [clients, setClients] = useState<{ id: number; name: string }[]>([]);
  // ... (rest of states remain same)
  const [employees, setEmployees] = useState<
    { empCode: string; name: string }[]
  >([]);
  const [selectedEmployee, setSelectedEmployee] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [months, setMonths] = useState<string[]>([]);
  const [reportList, setReportList] = useState<any[]>([]);

  const _user = JSON.parse(localStorage.getItem("user") || "{}");
  const canViewAllEmployees =
    _user?.designation === "HR" ||
    _user?.designation === "Director" ||
    _user?.designation === "In-Charge F&A";

  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState<"success" | "danger" | "warning">("success");

  const [showSuccessModal, setShowSuccessModal] = useState(false);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editingReportId, setEditingReportId] = useState<number | null>(null);
  const [editingReportContent, setEditingReportContent] = useState<string>("");
  const history = useHistory();

  const [isTodayReportSubmitted, setIsTodayReportSubmitted] = useState<boolean>(() => {
    try {
      const now = moment().utcOffset("+05:30");
      const todayKey = `${now.year()}-${now.month() + 1}-${now.date()}`;
      const todayKeyPadded = now.format("YYYY-MM-DD");
      return (
        localStorage.getItem(`work_report_submitted_${todayKey}`) === "true" ||
        localStorage.getItem(`work_report_submitted_${todayKeyPadded}`) === "true"
      );
    } catch {
      return false;
    }
  });

  const checkIsAllowedTime = (): boolean => {
    const now = moment().utcOffset("+05:30");
    const hour = now.hour();
    const minute = now.minute();
    return hour > 18 || (hour === 18 && minute >= 30);
  };

  const [isAllowedTime, setIsAllowedTime] = useState<boolean>(checkIsAllowedTime);
  const [timeRemainingStr, setTimeRemainingStr] = useState<string>("");
  const [isUnlockedByLeave, setIsUnlockedByLeave] = useState<boolean>(false);
  const [unlockReasonText, setUnlockReasonText] = useState<string>("");

  const checkLeaveUnlockStatus = async (empCodeToVerify?: string) => {
    let emp = empCodeToVerify;
    if (!emp) {
      try {
        const u = JSON.parse(localStorage.getItem("user") || "{}");
        emp = u?.empCode || u?.EmpCode || _user?.empCode || _user?.EmpCode || "";
      } catch {
        emp = _user?.empCode || _user?.EmpCode || "";
      }
    }
    if (!emp) return;

    try {
      const res = await axios.get(
        `${baseUrl}/Workreport/CheckSubmissionUnlockStatus`,
        {
          params: { empCode: emp },
          headers: getAuthHeaders(),
          timeout: 6000
        }
      );
      if (res.data?.isUnlocked && !res.data?.isStandardTime) {
        setIsUnlockedByLeave(true);
        setUnlockReasonText(res.data?.unlockReason || "Afternoon Leave / Permission Applied");
      } else {
        setIsUnlockedByLeave(false);
        setUnlockReasonText("");
      }
    } catch (e) {
      console.warn("[WorkReports] Could not verify unlock status from CheckSubmissionUnlockStatus, fallback to GetEmployeeLeaveDates:", e);
      try {
        const fallbackRes = await axios.get(
          `${baseUrl}/Leave/GetEmployeeLeaveDates?empCode=${emp}`,
          { headers: getAuthHeaders(), timeout: 6000 }
        );
        const todayStr = moment().utcOffset("+05:30").format("YYYY-MM-DD");
        const list = Array.isArray(fallbackRes.data) ? fallbackRes.data : [];
        const hasTodayAfternoonOrPerm = list.some((item: any) => {
          const itemDate = typeof item === "string" ? item : (item.date || item.Date);
          if (itemDate !== todayStr) return false;
          const lMode = String(item.leaveMode || item.LeaveMode || "").trim().toLowerCase();
          const lCat = String(item.leaveCategory || item.LeaveCategory || "").trim().toLowerCase();
          const lType = String(item.lType || item.LType || "").trim().toLowerCase();
          return lMode === "afternoon" || lCat === "afternoon" || lType === "permission" || lMode === "permission" || lCat === "permission";
        });
        if (hasTodayAfternoonOrPerm) {
          setIsUnlockedByLeave(true);
          setUnlockReasonText("Afternoon Leave / Permission Applied");
        } else {
          setIsUnlockedByLeave(false);
          setUnlockReasonText("");
        }
      } catch (fallbackErr) {
        console.warn("[WorkReports] Fallback leave check also failed:", fallbackErr);
      }
    }
  };

  useEffect(() => {
    const updateClock = () => {
      const now = moment().utcOffset("+05:30");
      const allowed = now.hour() > 18 || (now.hour() === 18 && now.minute() >= 30);
      setIsAllowedTime(allowed);

      if (!allowed) {
        const target = moment().utcOffset("+05:30").hour(18).minute(30).second(0);
        const diffMs = target.diff(now);
        if (diffMs > 0) {
          const dur = moment.duration(diffMs);
          const h = String(Math.floor(dur.asHours())).padStart(2, '0');
          const m = String(dur.minutes()).padStart(2, '0');
          const s = String(dur.seconds()).padStart(2, '0');
          setTimeRemainingStr(`${h}h ${m}m ${s}s`);
        } else {
          setTimeRemainingStr("00h 00m 00s");
        }
      } else {
        setTimeRemainingStr("");
      }
    };

    updateClock();
    checkLeaveUnlockStatus();

    const timer = setInterval(updateClock, 1000);
    const leaveCheckTimer = setInterval(() => checkLeaveUnlockStatus(), 60000);

    const handleLeaveRefresh = () => checkLeaveUnlockStatus();
    window.addEventListener("refreshRequests", handleLeaveRefresh);
    window.addEventListener("leaveRequestAdded", handleLeaveRefresh);

    return () => {
      clearInterval(timer);
      clearInterval(leaveCheckTimer);
      window.removeEventListener("refreshRequests", handleLeaveRefresh);
      window.removeEventListener("leaveRequestAdded", handleLeaveRefresh);
    };
  }, []);

  const markTodaySubmitted = () => {
    try {
      const now = moment().utcOffset("+05:30");
      const todayKey = `${now.year()}-${now.month() + 1}-${now.date()}`;
      const todayKeyPadded = now.format("YYYY-MM-DD");
      const slot = (now.hour() > 20 || (now.hour() === 20 && now.minute() >= 30))
        ? "20_30"
        : (now.hour() > 19 || (now.hour() === 19 && now.minute() >= 30))
          ? "19_30"
          : "18_30";
      localStorage.setItem(`work_report_submitted_${todayKey}`, "true");
      localStorage.setItem(`work_report_submitted_${todayKeyPadded}`, "true");
      localStorage.setItem("work_report_dismissed_time", `${todayKey}_${slot}`);
      setIsTodayReportSubmitted(true);
      window.dispatchEvent(new CustomEvent("work-report-submitted"));
      import("../services/pushNotification")
        .then(({ clearWorkReportLocalAlarms }) => clearWorkReportLocalAlarms())
        .catch(() => { });
    } catch (err) {
      console.error("Error setting work report submitted state", err);
    }
  };

  // Activity Queue & Submission Loader States
  const [queuedActivities, setQueuedActivities] = useState<QueuedActivity[]>([]);
  const [ticketClientMap, setTicketClientMap] = useState<Record<string, { clientName: string; clientId?: number }>>({});
  const ticketClientMapRef = useRef<Record<string, { clientName: string; clientId?: number }>>({});
  const [isResolvingTicketClients, setIsResolvingTicketClients] = useState(false);
  const manuallyEditedClientIdsRef = useRef<Set<string>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);
  const pendingSubmitActionRef = useRef<"manual" | "queue">("manual");
  const [submittingMode, setSubmittingMode] = useState<"manual" | "queue">("manual");
  const [submittingStepText, setSubmittingStepText] = useState<string>("Submitting your work report...");
  const [submitProgress, setSubmitProgress] = useState<{ current: number; total: number }>({ current: 0, total: 1 });
  const [successModalTitle, setSuccessModalTitle] = useState<string>("Work Report Submitted Successfully!");
  const [successModalSubtitle, setSuccessModalSubtitle] = useState<string>("Your daily work report has been saved and recorded.");
  const [successModalBadge, setSuccessModalBadge] = useState<string>("✓ Report Recorded");
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerSuccessModal = (title: string, subtitle: string, badge: string) => {
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
    }
    setSuccessModalTitle(title);
    setSuccessModalSubtitle(subtitle);
    setSuccessModalBadge(badge);
    setShowSuccessModal(true);
    successTimerRef.current = setTimeout(() => {
      setShowSuccessModal(false);
    }, 4200);
  };

  const normalizeClientKey = (val: string) =>
    val.trim().toLowerCase().replace(/\s+/g, " ");

  const normalizeClientAlphaNum = (val: string) =>
    val.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  const stripClientParens = (val: string) =>
    normalizeClientAlphaNum(val.replace(/\([^)]*\)/g, " "));

  const findExactClientMatch = (
    rawName: string | undefined,
    clientList: { id: number; name: string }[]
  ): { id: number; name: string } | undefined => {
    if (!rawName || !rawName.trim() || clientList.length === 0) return undefined;

    const targetNorm = normalizeClientKey(rawName);
    const exact = clientList.find(c => normalizeClientKey(c.name) === targetNorm);
    if (exact) return exact;

    const targetAlpha = normalizeClientAlphaNum(rawName);
    if (targetAlpha) {
      const alphaMatch = clientList.find(c => normalizeClientAlphaNum(c.name) === targetAlpha);
      if (alphaMatch) return alphaMatch;
    }

    const targetBase = stripClientParens(rawName);
    if (targetBase && targetBase.length >= 2) {
      const baseMatches = clientList.filter(c => stripClientParens(c.name) === targetBase);
      if (baseMatches.length === 1) return baseMatches[0];
    }

    return undefined;
  };

  const enrichQueuedTicketClients = async (list: QueuedActivity[], empCode: string) => {
    if (!empCode || !Array.isArray(list) || list.length === 0) return;

    const clientOneName = normalizeClientKey(clients.find(c => c.id === 1)?.name || "");

    const missingIds = Array.from(
      new Set(
        list
          .filter(item => {
            if (
              item.type !== "ticket" ||
              !item.referenceId ||
              manuallyEditedClientIdsRef.current.has(item.id) ||
              ticketClientMapRef.current[String(item.referenceId).trim()]
            ) {
              return false;
            }
            const itemName = item.clientName?.trim() || "";
            if (!itemName) return true;
            if (Number(item.clientId) === 1 && (!clientOneName || normalizeClientKey(itemName) === clientOneName)) {
              return true;
            }
            return false;
          })
          .map(item => String(item.referenceId).trim())
      )
    );

    if (missingIds.length === 0) return;

    const targetIds = new Set(missingIds);
    const resolved: Record<string, { clientName: string; clientId?: number }> = {};

    const parsePayloadRows = (data: any): any[] => {
      let parsed = data;
      if (typeof parsed === "string") {
        try {
          parsed = JSON.parse(parsed);
        } catch {
          return [];
        }
      }
      if (typeof parsed === "string") {
        try {
          parsed = JSON.parse(parsed);
        } catch {
          return [];
        }
      }
      if (Array.isArray(parsed)) return parsed;
      if (Array.isArray(parsed?.Table)) return parsed.Table;
      if (Array.isArray(parsed?.table)) return parsed.table;
      return [];
    };

    const collectRows = (rows: any[]) => {
      for (const r of rows) {
        if (!r) continue;
        const isArr = Array.isArray(r);
        const tid = isArr
          ? [r[1], r[0]].map(v => String(v ?? "").trim()).find(v => v && targetIds.has(v)) || ""
          : String(r.TICKETID || r.TicketID || r.ticketId || "").trim();
        if (!tid || !targetIds.has(tid) || resolved[tid]) continue;

        const cName = String(
          isArr ? (r[2] || "") : (r.Client || r.CLIENT || r.client || r.Client_Name || "")
        ).trim();
        const cId = isArr
          ? 0
          : Number(r.ClientID || r.ClientId || r.Client_Id || r.CLIENTID || 0);

        if (cName || (!isNaN(cId) && cId > 0)) {
          resolved[tid] = {
            clientName: cName,
            clientId: !isNaN(cId) && cId > 0 ? cId : undefined
          };
        }
      }
    };

    const allResolved = () => missingIds.every(id => Boolean(resolved[id]));

    setIsResolvingTicketClients(true);
    try {
      const headers = getAuthHeaders();
      const dFrom = moment().subtract(90, "days").format("MM-DD-YYYY");
      const dTo = moment().format("MM-DD-YYYY");

      const endpoints: string[] = [
        `${baseUrl}/Tickets/LOADEMPTASKSLIST?empcode=${encodeURIComponent(empCode)}&CLIENTID=0&PROJECTID=0&_nocache=${Date.now()}`,
        `${baseUrl}/Tickets/Load_LOADSUPPORTTICKETS_DateWise_FromTo?ClientID=0&ProjectID=0&Date=${dFrom}&ToDate=${dTo}&status=C&EMPCODE=${encodeURIComponent(empCode)}`,
        `${baseUrl}/Tickets/Load_AllSupportTickets?Date=${dFrom}&ToDate=${dTo}&status=C&ClientID=0&ProjectID=0`,
        `${baseUrl}/Tickets/Load_LOADSUPPORTTICKETS_DateWise_FromTo?ClientID=0&ProjectID=0&Date=${dFrom}&ToDate=${dTo}&status=C&EMPCODE=0`
      ];

      for (const url of endpoints) {
        if (allResolved()) break;
        try {
          const res = await axios.get(url, { headers, timeout: 10000 });
          const rows = parsePayloadRows(res.data);
          collectRows(rows);
        } catch (err) {
          console.warn("[WorkReports] Ticket client lookup failed for endpoint:", url, err);
        }
      }

      if (Object.keys(resolved).length > 0) {
        ticketClientMapRef.current = { ...ticketClientMapRef.current, ...resolved };
        setTicketClientMap({ ...ticketClientMapRef.current });
      }
    } finally {
      setIsResolvingTicketClients(false);
    }
  };

  const loadQueue = async () => {
    let empCode = "";
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      empCode = u?.empCode || u?.EmpCode || _user?.empCode || _user?.EmpCode || "";
    } catch {
      empCode = _user?.empCode || _user?.EmpCode || "";
    }
    const list = await workReportQueueService.fetchQueuedActivities(empCode);
    setQueuedActivities(list);
    void enrichQueuedTicketClients(list, empCode);
  };

  const resolveTicketClientInfo = (
    item: QueuedActivity
  ): { clientId: number; clientName: string; isMatched: boolean } => {
    if (manuallyEditedClientIdsRef.current.has(item.id)) {
      const num = Number(item.clientId);
      if (!isNaN(num) && num > 0) {
        return {
          clientId: num,
          clientName: item.clientName || clients.find(c => c.id === num)?.name || "",
          isMatched: clients.some(c => c.id === num)
        };
      }
    }

    const refKey = item.referenceId ? String(item.referenceId).trim() : "";
    const lookup = refKey ? (ticketClientMap[refKey] || ticketClientMapRef.current[refKey]) : undefined;
    const ticketClientName = lookup?.clientName?.trim() || item.clientName?.trim() || "";

    const matchedByName = findExactClientMatch(ticketClientName, clients);
    if (matchedByName) {
      return { clientId: matchedByName.id, clientName: matchedByName.name, isMatched: true };
    }

    if (lookup?.clientId && lookup.clientId > 0) {
      const matchedByLookupId = clients.find(c => c.id === lookup.clientId);
      if (matchedByLookupId) {
        return { clientId: matchedByLookupId.id, clientName: matchedByLookupId.name, isMatched: true };
      }
    }

    const itemCid = Number(item.clientId);
    if (!isNaN(itemCid) && itemCid > 0 && clients.length > 0) {
      const byItemCid = clients.find(c => c.id === itemCid);
      if (byItemCid) {
        if (ticketClientName) {
          if (findExactClientMatch(ticketClientName, [byItemCid])) {
            return { clientId: byItemCid.id, clientName: byItemCid.name, isMatched: true };
          }
        } else if (itemCid !== 1) {
          return { clientId: byItemCid.id, clientName: byItemCid.name, isMatched: true };
        }
      }
    }

    return { clientId: 0, clientName: ticketClientName, isMatched: false };
  };

  const resolveItemClientId = (item: QueuedActivity): number => {
    if (item.type === "ticket") {
      return resolveTicketClientInfo(item).clientId;
    }
    // 1. Valid numeric clientId on item
    if (item.clientId !== undefined && item.clientId !== null && item.clientId !== "") {
      const num = Number(item.clientId);
      if (!isNaN(num) && num > 0) return num;
    }
    // 2. Match by clientName in loaded clients list
    if (item.clientName && clients.length > 0) {
      const targetName = item.clientName.trim().toLowerCase();
      const matched = clients.find(c => {
        const cName = c.name.trim().toLowerCase();
        return cName === targetName || cName.includes(targetName) || targetName.includes(cName);
      });
      if (matched) return matched.id;
    }
    // 3. User's selected client on the form
    if (selectedClient) {
      const num = Number(selectedClient);
      if (!isNaN(num) && num > 0) return num;
    }
    // 4. Default to In-House / Internal / DBASE or first client
    if (clients.length > 0) {
      const inHouse = clients.find(c =>
        c.name.toLowerCase().includes("in-house") ||
        c.name.toLowerCase().includes("internal") ||
        c.name.toLowerCase().includes("dbase")
      );
      return inHouse ? inHouse.id : clients[0].id;
    }
    return 1;
  };

  const handleUpdateItemLocation = (id: string, newLocation: "In-House" | "On-Site") => {
    let empCode = "";
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      empCode = u?.empCode || u?.EmpCode || _user?.empCode || _user?.EmpCode || "";
    } catch {
      empCode = _user?.empCode || _user?.EmpCode || "";
    }
    workReportQueueService.updateQueuedActivity(empCode, id, { workLocation: newLocation });
    setQueuedActivities(prev =>
      prev.map(item => item.id === id ? { ...item, workLocation: newLocation } : item)
    );
  };

  const handleUpdateItemClient = (id: string, newClientId: number, newClientName: string) => {
    manuallyEditedClientIdsRef.current.add(id);
    let empCode = "";
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      empCode = u?.empCode || u?.EmpCode || _user?.empCode || _user?.EmpCode || "";
    } catch {
      empCode = _user?.empCode || _user?.EmpCode || "";
    }
    workReportQueueService.updateQueuedActivity(empCode, id, { clientId: newClientId, clientName: newClientName });
    setQueuedActivities(prev =>
      prev.map(item => item.id === id ? { ...item, clientId: newClientId, clientName: newClientName } : item)
    );
  };

  const handleRemoveQueueItem = (id: string) => {
    let empCode = "";
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      empCode = u?.empCode || u?.EmpCode || _user?.empCode || _user?.EmpCode || "";
    } catch {
      empCode = _user?.empCode || _user?.EmpCode || "";
    }
    workReportQueueService.removeQueuedActivity(empCode, id);
    setQueuedActivities(prev => prev.filter(item => item.id !== id));
    setToastType("warning");
    setToastMessage("Item removed from activity queue");
    setShowToast(true);
  };

  useEffect(() => {
    loadQueue();
    const handleQueueUpdated = () => {
      const updated = [...workReportQueueService.getQueuedActivities()];
      setQueuedActivities(updated);
      if (updated.some(item => item.type === "ticket")) {
        let code = "";
        try {
          const u = JSON.parse(localStorage.getItem("user") || "{}");
          code = u?.empCode || u?.EmpCode || _user?.empCode || _user?.EmpCode || "";
        } catch {
          code = _user?.empCode || _user?.EmpCode || "";
        }
        void enrichQueuedTicketClients(updated, code);
      }
      if (!canViewAllEmployees) {
        checkPendingTasksDailyUpdates();
      }
    };
    window.addEventListener("work-report-queue-updated", handleQueueUpdated);
    return () => window.removeEventListener("work-report-queue-updated", handleQueueUpdated);
  }, []);

  // Pending Tasks Validation States
  const [pendingTasksModalOpen, setPendingTasksModalOpen] = useState(false);
  const [unupdatedPendingTasks, setUnupdatedPendingTasks] = useState<PendingTaskItem[]>([]);
  const [isCheckingPendingTasks, setIsCheckingPendingTasks] = useState(false);
  const pendingCheckPromiseRef = useRef<Promise<PendingTaskItem[]> | null>(null);

  const checkPendingTasksDailyUpdates = async (): Promise<PendingTaskItem[]> => {
    if (pendingCheckPromiseRef.current) {
      return pendingCheckPromiseRef.current;
    }

    const runCheck = async (): Promise<PendingTaskItem[]> => {
      let empCode = "";
      try {
        const u = JSON.parse(localStorage.getItem("user") || "{}");
        empCode = u?.empCode || u?.EmpCode || _user?.empCode || _user?.EmpCode || "";
      } catch {
        empCode = _user?.empCode || _user?.EmpCode || "";
      }
      if (!empCode) return [];

      setIsCheckingPendingTasks(true);
      try {
        let receivedRaw: any = [];
        try {
          receivedRaw = await apiService.loadReceivedTasks(empCode);
        } catch (e: any) {
          // Only treat HTTP 400 / 404 as "no tasks"; on transient network timeout, preserve existing state
          const status = e?.response?.status;
          if (status && status !== 400 && status !== 404) {
            console.warn("Transient error loading received tasks, preserving current banner state:", e);
            return unupdatedPendingTasks;
          }
          if (!status && unupdatedPendingTasks.length > 0) {
            console.warn("Network timeout loading received tasks, preserving current banner state:", e);
            return unupdatedPendingTasks;
          }
          console.log("No received tasks found or API 400 error:", e);
          receivedRaw = [];
        }

        let receivedList: any[] = [];
        if (Array.isArray(receivedRaw)) {
          receivedList = receivedRaw;
        } else if (typeof receivedRaw === "string") {
          try {
            receivedList = JSON.parse(receivedRaw);
          } catch {
            receivedList = [];
          }
        }

        // Filter for active pending tasks assigned to this employee
        const pending = receivedList.filter((t: any) => {
          const status = String(t.Status || t.status || "").trim().toLowerCase();
          if (status === "closed" || status === "quit" || status === "cancelled" || status === "completed") {
            return false;
          }
          // Exclude CC'd / tagged tasks where employee is not the primary assignee
          if (t.IsTagged === true || t.isTagged === true || t.IsTagged === 1 || t.isTagged === 1) {
            return false;
          }
          return true;
        });

        const now = moment().utcOffset("+05:30");
        const todayFormats = [
          now.format("DD-MM-YYYY"),
          now.format("D-MM-YYYY"),
          now.format("DD/MM/YYYY"),
          now.format("D/M/YYYY"),
          now.format("YYYY-MM-DD")
        ];

        const queueActivities = await workReportQueueService.fetchQueuedActivities(empCode);

        // Check all pending tasks in parallel concurrently
        const checkPromises = pending.map(async (task: any) => {
          const tid = task.TID ?? task.tid ?? task[0];
          if (!tid) return null;

          // Check if employee already recorded an update or 'No Change' in today's local queue
          const hasQueuedUpdate = queueActivities.some(
            q => q.type === "task" && String(q.referenceId) === String(tid)
          );

          if (hasQueuedUpdate) {
            return null;
          }

          let hasUpdateToday = false;
          try {
            const rawHistory = await apiService.loadViewTask(String(tid));
            let historyList: any[] = [];
            if (Array.isArray(rawHistory)) {
              historyList = rawHistory;
            } else if (typeof rawHistory === "string") {
              try {
                historyList = JSON.parse(rawHistory);
              } catch {
                historyList = [];
              }
            }

            if (Array.isArray(historyList) && historyList.length > 0) {
              hasUpdateToday = historyList.some((item: any) => {
                const dateVal = String(
                  (Array.isArray(item) ? item[9] : (item?.date || item?.Date || item?._StatusDate || item?.[9])) || ""
                ).trim();
                if (!dateVal) return false;
                return todayFormats.some(fmt => dateVal.includes(fmt));
              });
            }
          } catch (e) {
            hasUpdateToday = false;
          }

          if (!hasUpdateToday) {
            return {
              TID: tid,
              TDesc: task.TDesc || task.tdesc || task[7] || `Task #${tid}`,
              TPriority: task.TPriority || task.tpriority || task[10] || "Normal",
              TDt: task.TDt || task.tdt || task[4] || "",
              SenEName: task.SenEName || task.senename || task[1] || ""
            } as PendingTaskItem;
          }
          return null;
        });

        const results = await Promise.all(checkPromises);
        const unupdated = results.filter((item): item is PendingTaskItem => item !== null);

        setUnupdatedPendingTasks(unupdated);
        return unupdated;
      } catch (e) {
        console.error("Error checking pending tasks:", e);
        return unupdatedPendingTasks;
      } finally {
        setIsCheckingPendingTasks(false);
        pendingCheckPromiseRef.current = null;
      }
    };

    pendingCheckPromiseRef.current = runCheck();
    return pendingCheckPromiseRef.current;
  };

  // Run pending tasks check on component mount if employee
  useEffect(() => {
    if (!canViewAllEmployees) {
      checkPendingTasksDailyUpdates();
    }
  }, []);
  // Searchable Dropdown States
  const [isEmployeeDropdownOpen, setIsEmployeeDropdownOpen] = useState(false);
  const [empSearchTerm, setEmpSearchTerm] = useState("");
  const triggerRef = useRef<HTMLDivElement>(null);
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0, width: 0 });
  const [showTeamReports, setShowTeamReports] = useState(false);

  // Client & Location Dropdown States
  const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);
  const [clientDropdownPos, setClientDropdownPos] = useState({ top: 0, left: 0, width: 0 });
  const [clientSearchTerm, setClientSearchTerm] = useState("");
  const clientTriggerRef = useRef<HTMLDivElement>(null);

  const [isLocationDropdownOpen, setIsLocationDropdownOpen] = useState(false);
  const [locationDropdownPos, setLocationDropdownPos] = useState({ top: 0, left: 0, width: 0 });
  const locationTriggerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isClientDropdownOpen && clientTriggerRef.current) {
      const rect = clientTriggerRef.current.getBoundingClientRect();
      setClientDropdownPos({
        top: rect.bottom + window.scrollY + 4,
        left: rect.left + window.scrollX,
        width: rect.width
      });
    }
  }, [isClientDropdownOpen]);

  useEffect(() => {
    if (isLocationDropdownOpen && locationTriggerRef.current) {
      const rect = locationTriggerRef.current.getBoundingClientRect();
      setLocationDropdownPos({
        top: rect.bottom + window.scrollY + 4,
        left: rect.left + window.scrollX,
        width: rect.width
      });
    }
  }, [isLocationDropdownOpen]);

  // Filtering for Client Dropdown
  const filteredClients = clients.filter(c =>
    c.name.toLowerCase().includes(clientSearchTerm.toLowerCase()) ||
    String(c.id).toLowerCase().includes(clientSearchTerm.toLowerCase())
  );

  useEffect(() => {
    if (isEmployeeDropdownOpen && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setDropdownPos({
        top: rect.bottom + window.scrollY + 8,
        left: rect.left + window.scrollX,
        width: rect.width
      });
    }
  }, [isEmployeeDropdownOpen]);

  const filteredEmployees = employees.filter(emp =>
    emp.name.toLowerCase().includes(empSearchTerm.toLowerCase()) ||
    emp.empCode.toLowerCase().includes(empSearchTerm.toLowerCase())
  );

  const baseUrl = API_BASE.endsWith('/') ? API_BASE.slice(0, -1) : API_BASE;

  const getAuthHeaders = () => {
    const token = localStorage.getItem("token")?.replace(/"/g, "");
    return { Authorization: `Bearer ${token}` };
  };

  useEffect(() => {
    const fetchInitialData = async () => {
      loadTeamReportAccess().catch(err => console.error("Error loading team access:", err));
      try {
        const clientsRes = await axios.get(
          `${baseUrl}/Workreport/Load_Clients?College`,
          { headers: getAuthHeaders(), timeout: 10000 }
        );
        setClients(
          clientsRes.data.map(([id, name]: [number, string]) => ({
            id,
            name: name || `Client ${id}`,
          }))
        );
      } catch (error) {
        console.error("Error loading clients", error);
      }

      try {
        const user = JSON.parse(
          localStorage.getItem("user") || "{}"
        );

        const designation =
          user?.designation || "";

        const isAdminUser =
          designation === "HR" ||
          designation === "Director" ||
          designation === "In-Charge F&A";

        if (isAdminUser) {
          const empRes = await axios.get(
            `${baseUrl}/Employee/Load_Employees?SearchEmp`,
            {
              headers: getAuthHeaders(),
              timeout: 10000
            }
          );

          const formatted = empRes.data.map(
            (e: string[]) => ({
              empCode: e[0],
              name: e[1]
            })
          );

          setEmployees(formatted);

        } else {

          setEmployees([
            {
              empCode: user.empCode,
              name: `${user.empCode} - ${user.empName}`
            }
          ]);
        }

        if (user?.empCode) {
          const defaultEmpCode =
            user.empCode;

          const defaultMonth =
            getCurrentMonthYear();

          setSelectedEmployee(
            defaultEmpCode
          );

          setSelectedMonth(
            defaultMonth
          );

          await Promise.allSettled([
            fetchMonths(defaultEmpCode),
            fetchReports(defaultEmpCode, defaultMonth)
          ]);
        }
      } catch (err) {
        console.error("Error loading employees", err);
      }
    };

    fetchInitialData();
  }, []);

  const loadTeamReportAccess = async () => {
    try {
      const user = JSON.parse(localStorage.getItem("user") || "{}");

      const res = await axios.get(
        `${baseUrl}/Sources/Load_GETRAS`,
        {
          headers: getAuthHeaders()
        }
      );

      const allowedDesignations = res.data.map(
        (x: any) => x.name?.trim().toLowerCase()
      );

      const userDesignation =
        user?.designation?.trim().toLowerCase();

      setShowTeamReports(
        allowedDesignations.includes(userDesignation)
      );
    } catch (err) {
      console.error("Error loading designation access", err);
      setShowTeamReports(false);
    }
  };

  const getCurrentMonthYear = (): string => {
    return moment().utcOffset("+05:30").format("MMM-YYYY");
  };

  const isReportToday = (dateStr: string) => {
    if (!dateStr) return false;
    return moment(
      dateStr,
      ["DD-MM-YYYY", "YYYY-MM-DD", "DD-MMM-YYYY", "D-MMM-YYYY", "DD/MM/YYYY", "YYYY/MM/DD", "D-MM-YYYY", moment.ISO_8601]
    ).isSame(moment().utcOffset("+05:30"), "day");
  };

  const fetchMonths = async (empCode: string) => {
    const list = generateMonthList();
    setMonths(list);
  };

  const deduplicateReports = (rawReports: any[]): any[] => {
    const formattedTickets = new Set<string>();
    for (const r of rawReports) {
      const dateKey = String(r?.[5] || "").trim();
      const desc = String(r?.[4] || "").split("__")[0].trim();
      const queueMatch = desc.match(/^(?:Closed\s+)?Ticket\s+#(\d+)\s*:/i);
      if (queueMatch?.[1]) {
        formattedTickets.add(`${dateKey}|${queueMatch[1]}`);
      }
    }

    const result: any[] = [];
    const seenExact = new Set<string>();

    for (const r of rawReports) {
      const dateKey = String(r?.[5] || "").trim();
      const clientKey = String(r?.[1] || "").trim();
      const desc = String(r?.[4] || "").split("__")[0].trim();

      // Drop legacy "<ticketId>_..." row only when a formatted "(Closed )?Ticket #<ticketId>:" row exists for the same date
      const legacyMatch = desc.match(/^(\d{4,})_/);
      if (legacyMatch?.[1] && formattedTickets.has(`${dateKey}|${legacyMatch[1]}`)) {
        continue;
      }

      const exactKey = `${dateKey}|${clientKey}|${desc.toLowerCase()}`;
      if (seenExact.has(exactKey)) {
        continue;
      }
      seenExact.add(exactKey);
      result.push(r);
    }

    return result;
  };

  const fetchReports = async (empCode: string, month: string) => {
    let searchMonth = month || getCurrentMonthYear();
    if (searchMonth && searchMonth.startsWith("Sept-")) {
      searchMonth = searchMonth.replace("Sept-", "Sep-");
    }
    console.log("Fetching reports for:", { empCode, month: searchMonth });
    try {
      const res = await axios.get(`${baseUrl}/Workreport/Load_WorkReport`, {
        params: new URLSearchParams({ EmpCode: empCode, SearchDate: searchMonth }),
        headers: getAuthHeaders(),
      });
      console.log("Fetch Reports Response:", res.data);
      const rawReports = Array.isArray(res.data) ? res.data : [];
      const reports = deduplicateReports(rawReports);
      setReportList(reports);

      const loginEmpCode = _user?.empCode || _user?.EmpCode;
      if (reports.length > 0 && empCode === loginEmpCode) {
        const hasTodayReport = reports.some((r: any) => {
          const rDate = r[5];
          return rDate && moment(rDate, ["DD-MM-YYYY", "YYYY-MM-DD", "DD-MMM-YYYY", moment.ISO_8601]).isSame(moment().utcOffset("+05:30"), 'day');
        });
        if (hasTodayReport) {
          markTodaySubmitted();
        }
      }

      if (reports.length === 0) {
        setToastMessage(`No work reports found for ${searchMonth}`);
        setToastType("danger");
        setShowToast(true);
      }
    } catch (err) {
      console.error("Error loading reports", err);
      setReportList([]);
      setToastMessage("No work reports found.");
      setToastType("danger");
      setShowToast(true);
    }
  };

  const handleSubmit = async (bypassPendingCheck: boolean = false) => {
    // Immediate synchronous guard against multiple rapid clicks
    if (isSubmittingRef.current || isSubmitting) {
      return;
    }

    // 1. Time restriction: Work report must be taken 6:30 PM onwards (or unlocked early via Afternoon Leave / Permission)
    const nowMoment = moment().utcOffset("+05:30");
    const isStandardTimeAllowed = nowMoment.hour() > 18 || (nowMoment.hour() === 18 && nowMoment.minute() >= 30);
    const isPermittedToSubmit = isStandardTimeAllowed || isUnlockedByLeave || canViewAllEmployees;
    if (!isPermittedToSubmit) {
      setToastType("danger");
      setToastMessage("Work report submission is only allowed from 6:30 PM onwards (or earlier if Afternoon Leave / Permission applied)!");
      setShowToast(true);
      return;
    }

    let empCode = "";
    try {
      const userData = JSON.parse(localStorage.getItem("user") || "{}");
      empCode = userData?.empCode || userData?.EmpCode || _user?.empCode || _user?.EmpCode || "";
    } catch {
      empCode = _user?.empCode || _user?.EmpCode || "";
    }

    if (!empCode) {
      setToastType("danger");
      setToastMessage("Employee Code not found!");
      setShowToast(true);
      return;
    }

    const manualText = reportContent.trim();
    if (!manualText) {
      setToastType(queuedActivities.length > 0 ? "warning" : "danger");
      setToastMessage(
        queuedActivities.length > 0
          ? "Please enter a work report description, or click 'Submit Queue Tickets/Task' below to submit your queued activities."
          : "Please enter a work report description!"
      );
      setShowToast(true);
      return;
    }

    // Lock submission immediately BEFORE any async operation (including pending task check)
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmittingMode("manual");
    setSubmitProgress({ current: 0, total: 1 });
    setSubmittingStepText("Verifying daily task updates...");

    try {
      // 2. Pending tasks check: Verify today's update while loader is already visible
      const shouldCheckPending = !canViewAllEmployees && bypassPendingCheck !== true;
      if (shouldCheckPending) {
        const unupdated = await checkPendingTasksDailyUpdates();
        if (unupdated.length > 0) {
          pendingSubmitActionRef.current = "manual";
          isSubmittingRef.current = false;
          setIsSubmitting(false);
          setPendingTasksModalOpen(true);
          setToastType("warning");
          setToastMessage(`Please give today's update on ${unupdated.length} pending task(s) before submitting work report!`);
          setShowToast(true);
          return;
        }
      }

      let manualClientId = selectedClient ? Number(selectedClient) : null;
      if (!manualClientId && clients.length > 0) {
        const inHouse = clients.find(c =>
          c.name.toLowerCase().includes("in-house") ||
          c.name.toLowerCase().includes("internal") ||
          c.name.toLowerCase().includes("dbase")
        );
        manualClientId = inHouse ? inHouse.id : clients[0].id;
      }
      if (!manualClientId) manualClientId = 1;

      setSubmitProgress({ current: 1, total: 1 });
      setSubmittingStepText("Saving your daily work report...");

      const payload = {
        _clientId: manualClientId,
        _work_location: workLocation || "In-House",
        _work_report: manualText,
        _empcode: empCode
      };

      const response = await axios.post(`${baseUrl}/Workreport/saveworkReport`, payload, {
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json; charset=utf-8'
        }
      });

      const isSuccess = response.data && (
        typeof response.data === 'string'
          ? (response.data.includes("saved successfully") || response.data.includes("Save successfully"))
          : (response.data.message?.includes("success") || response.data.status === "success")
      );

      if (isSuccess) {
        markTodaySubmitted();
        // Clear description immediately so it can never be submitted a second time
        handleClear();

        setSubmittingStepText("Updating your work history...");
        const currentMonth = getCurrentMonthYear();
        setSelectedMonth(currentMonth);
        await fetchMonths(empCode);
        await fetchReports(empCode, currentMonth);

        try {
          Haptics.impact({ style: ImpactStyle.Heavy });
          setTimeout(() => Haptics.impact({ style: ImpactStyle.Medium }), 150);
          setTimeout(() => Haptics.impact({ style: ImpactStyle.Light }), 300);
        } catch (e) { console.log('Haptics not available'); }

        setToastType("success");
        setToastMessage("✅ Work report submitted successfully!");
        setShowToast(true);

        isSubmittingRef.current = false;
        setIsSubmitting(false);
        triggerSuccessModal(
          "Work Report Submitted Successfully!",
          "Your daily work report has been saved and added to your work history.",
          "✓ Daily Work Report Saved"
        );
      } else {
        const errMsg = typeof response.data === 'string' ? response.data : (response.data?.message || "Failed to submit work report.");
        setToastType("danger");
        setToastMessage(errMsg);
        setShowToast(true);
      }
    } catch (globalErr: any) {
      console.error("Manual submit error:", globalErr);
      setToastType("danger");
      setToastMessage(
        globalErr.response?.data?.message ||
        (typeof globalErr.response?.data === 'string' ? globalErr.response?.data : "") ||
        globalErr.message ||
        "Error submitting work report."
      );
      setShowToast(true);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSubmitQueue = async (bypassPendingCheck: boolean = false) => {
    // Immediate synchronous guard against multiple rapid clicks
    if (isSubmittingRef.current || isSubmitting) {
      return;
    }

    let empCode = "";
    try {
      const userData = JSON.parse(localStorage.getItem("user") || "{}");
      empCode = userData?.empCode || userData?.EmpCode || _user?.empCode || _user?.EmpCode || "";
    } catch {
      empCode = _user?.empCode || _user?.EmpCode || "";
    }

    if (!empCode) {
      setToastType("danger");
      setToastMessage("Employee Code not found!");
      setShowToast(true);
      return;
    }

    if (!bypassPendingCheck && queuedActivities.length === 0) {
      setToastType("danger");
      setToastMessage("No queued tickets or tasks to submit.");
      setShowToast(true);
      return;
    }

    // Lock submission immediately BEFORE any async operation
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmittingMode("queue");
    setSubmitProgress({ current: 0, total: Math.max(queuedActivities.length, 1) });
    setSubmittingStepText("Preparing queued tickets & tasks...");

    try {
      const activeQueue = bypassPendingCheck
        ? await workReportQueueService.fetchQueuedActivities(empCode)
        : [...queuedActivities];

      if (activeQueue.length === 0) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        setToastType("danger");
        setToastMessage("No queued tickets or tasks to submit.");
        setShowToast(true);
        return;
      }

      setSubmitProgress({ current: 0, total: activeQueue.length });
      await enrichQueuedTicketClients(activeQueue, empCode);

      // Check pending tasks if employee
      const shouldCheckPending = !canViewAllEmployees && bypassPendingCheck !== true;
      if (shouldCheckPending) {
        setSubmittingStepText("Verifying daily task updates...");
        const unupdated = await checkPendingTasksDailyUpdates();
        if (unupdated.length > 0) {
          pendingSubmitActionRef.current = "queue";
          isSubmittingRef.current = false;
          setIsSubmitting(false);
          setPendingTasksModalOpen(true);
          setToastType("warning");
          setToastMessage(`Please give today's update on ${unupdated.length} pending task(s) before submitting!`);
          setShowToast(true);
          return;
        }
      }

      let successCount = 0;
      const failedItems: { item: QueuedActivity; error: string }[] = [];

      for (let i = 0; i < activeQueue.length; i++) {
        const item = activeQueue[i];
        const itemLabel = item.type === "ticket" ? "Ticket" : "Task";
        setSubmitProgress({ current: i + 1, total: activeQueue.length });
        setSubmittingStepText(`Submitting ${itemLabel} (${i + 1} of ${activeQueue.length}): ${item.title}...`);

        const itemClientId = resolveItemClientId(item);
        if (item.type === "ticket" && (!itemClientId || itemClientId <= 0)) {
          failedItems.push({
            item,
            error: `Could not resolve client for ${item.title}`
          });
          continue;
        }
        const itemLoc = item.workLocation || "In-House";
        const itemText = item.remarks
          ? `${item.title}: ${item.description}\nDetails: ${item.remarks}`
          : `${item.title}: ${item.description}`;

        try {
          const payload = {
            _clientId: itemClientId,
            _work_location: itemLoc,
            _work_report: itemText,
            _empcode: empCode
          };

          const response = await axios.post(`${baseUrl}/Workreport/saveworkReport`, payload, {
            headers: {
              ...getAuthHeaders(),
              'Content-Type': 'application/json; charset=utf-8'
            }
          });

          const isSuccess = response.data && (
            typeof response.data === 'string'
              ? (response.data.includes("saved successfully") || response.data.includes("Save successfully"))
              : (response.data.message?.includes("success") || response.data.status === "success")
          );

          if (isSuccess) {
            successCount++;
            // Immediately remove this item from queue so it can never be submitted again
            await workReportQueueService.removeQueuedActivity(empCode, item.id);
          } else {
            failedItems.push({
              item,
              error: typeof response.data === 'string' ? response.data : (response.data?.message || "Failed to save")
            });
          }
        } catch (err: any) {
          failedItems.push({
            item,
            error: err.response?.data?.message || (typeof err.response?.data === 'string' ? err.response?.data : "") || err.message || "Network error"
          });
        }
      }

      if (successCount > 0) {
        markTodaySubmitted();
        if (failedItems.length === 0) {
          await workReportQueueService.clearQueuedActivities(empCode);
          setQueuedActivities([]);
        } else {
          setQueuedActivities(failedItems.map(f => f.item));
        }

        setSubmittingStepText("Updating your work history...");
        const currentMonth = getCurrentMonthYear();
        setSelectedMonth(currentMonth);
        await fetchMonths(empCode);
        await fetchReports(empCode, currentMonth);

        try {
          Haptics.impact({ style: ImpactStyle.Heavy });
          setTimeout(() => Haptics.impact({ style: ImpactStyle.Medium }), 150);
          setTimeout(() => Haptics.impact({ style: ImpactStyle.Light }), 300);
        } catch (e) { console.log('Haptics not available'); }

        if (failedItems.length === 0) {
          setToastType("success");
          setToastMessage(
            `✅ Successfully submitted ${successCount} queued ${successCount === 1 ? "ticket/task" : "tickets/tasks"}!`
          );
        } else {
          setToastType("warning");
          setToastMessage(`Submitted ${successCount} items (${failedItems.length} failed: ${failedItems[0].error})`);
        }
        setShowToast(true);

        isSubmittingRef.current = false;
        setIsSubmitting(false);
        triggerSuccessModal(
          "Queue Tickets/Task Submitted Successfully!",
          `All ${successCount} queued ${successCount === 1 ? "ticket/task has" : "tickets/tasks have"} been submitted into your daily work report without duplicating in Description.`,
          `✓ ${successCount} Queued ${successCount === 1 ? "Report" : "Reports"} Submitted`
        );
      } else {
        setToastType("danger");
        setToastMessage(failedItems[0]?.error || "Failed to submit queued tickets/tasks.");
        setShowToast(true);
      }
    } catch (globalErr: any) {
      console.error("Queue submit error:", globalErr);
      setToastType("danger");
      setToastMessage(globalErr.message || "Error submitting queued tickets/tasks.");
      setShowToast(true);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleClear = () => {
    setSelectedClient(null);
    setWorkLocation("In-House");
    setReportContent("");
    setReportDate(new Date().toISOString());
  };

  const handleEditClick = (report: any) => {
    const userData = JSON.parse(localStorage.getItem("user") || "{}");
    const loginEmpCode = userData?.empCode || userData?.EmpCode;

    if (loginEmpCode && selectedEmployee && String(loginEmpCode) !== String(selectedEmployee) && !canViewAllEmployees) {
      setToastType("danger");
      setToastMessage("You can't edit others work report!");
      setShowToast(true);
      return;
    }

    if (!isReportToday(report[5])) {
      setToastType("danger");
      setToastMessage("Only today's work report can be edited!");
      setShowToast(true);
      return;
    }

    console.log("Report selected for editing:", report);
    setEditingReportId(report[0]); // report[0] is workId
    setEditingReportContent((report[4] || "").split("__")[0]); // clean report description
    setShowEditModal(true);
  };

  const handleUpdate = async () => {
    if (!editingReportContent.trim() || !editingReportId) {
      setToastType("danger");
      setToastMessage("Report content cannot be empty!");
      setShowToast(true);
      return;
    }

    const userData = JSON.parse(localStorage.getItem("user") || "{}");
    const empCode = userData?.empCode || userData?.EmpCode;

    if (!empCode) {
      setToastType("danger");
      setToastMessage("Employee Code not found!");
      setShowToast(true);
      return;
    }

    if (String(empCode) !== String(selectedEmployee) && !canViewAllEmployees) {
      setToastType("danger");
      setToastMessage("You can't edit others work report!");
      setShowToast(true);
      setShowEditModal(false);
      return;
    }

    const payload = {
      workId: editingReportId,
      _empcode: selectedEmployee || empCode,
      _work_report: editingReportContent.trim()
    };

    console.log("Updating Work Report Payload:", payload);

    try {
      const url = `${baseUrl}/Workreport/Update_WorkReport`;
      console.log("Update API URL:", url);
      console.log("Update Payload:", payload);

      const response = await axios.post(url, payload, {
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json; charset=utf-8'
        },
      });

      console.log("Update Response Received:", {
        status: response.status,
        data: response.data,
        headers: response.headers
      });

      const respStr = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
      if (respStr.toLowerCase().includes("success") || respStr.includes("Updated")) {
        setToastType("success");
        setToastMessage("Work report updated successfully!");
        setShowEditModal(false);

        // Refresh reports
        if (selectedEmployee && selectedMonth) {
          await fetchReports(selectedEmployee, selectedMonth);
        }
      } else {
        setToastType("danger");
        setToastMessage(typeof response.data === 'string' ? response.data : "Update failed.");
      }
    } catch (error: any) {
      console.error("Update operation failed:", {
        message: error.message,
        response: error.response?.data,
        status: error.response?.status,
        stack: error.stack
      });
      setToastType("danger");
      setToastMessage(error.response?.data?.message || error.response?.data || "Error updating report.");
    }
    setShowToast(true);
  };

  const formatDate = (iso: string) => {
    if (!iso) return "";
    const d = new Date(iso);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const defaultMonths = [
    "Aug-2024", "Sep-2024", "Oct-2024", "Nov-2024", "Dec-2024",
    "Jan-2025", "Feb-2025", "Mar-2025", "Apr-2025",
  ];



  return (
    <IonPage>
      <IonContent style={{ "--background": "var(--ion-background-color)", "--padding-top": "0px" }}>
        <div className="wr-container">
          {/* Custom Premium Header */}
          <div className="page-wr-header">
            <div className="page-wr-header-left">
              <button className="page-wr-back-btn" onClick={() => history.goBack()}>
                <ChevronLeft size={22} color="white" />
              </button>
              <div>
                <h1 className="page-wr-title">Work Reports</h1>
                <p className="page-wr-subtitle">Submit and review your daily activities</p>
              </div>
            </div>
            <div className="page-wr-header-right">
              <div className="page-wr-header-icon-box">
                <FileText size={26} color="var(--ion-color-primary)" />
              </div>
            </div>
          </div>



          {/* TEST BUTTONS BAR FOR WORK REPORT REMINDER */}
          {/* <div style={{
            background: "rgba(220, 38, 38, 0.08)",
            border: "1.5px dashed rgba(220, 38, 38, 0.4)",
            borderRadius: "16px",
            padding: "14px 18px",
            marginBottom: "24px",
            display: "flex",
            flexDirection: "column",
            gap: "10px"
          }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "#dc2626", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                🧪 Notification Testing Toolbar
              </span>
              <span style={{ fontSize: "12px", color: "#888" }}>Test Red Alert & Push System</span>
            </div>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("test-work-report-alert", { detail: { isUrgent: false } }))}
                style={{
                  background: "#dc2626",
                  color: "#ffffff",
                  border: "none",
                  padding: "10px 16px",
                  borderRadius: "10px",
                  fontWeight: 600,
                  fontSize: "13px",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  boxShadow: "0 4px 12px rgba(220, 38, 38, 0.3)"
                }}
              >
                <ShieldAlert size={16} />
                Test 6:00 PM Red Alert Modal
              </button>

              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("test-work-report-alert", { detail: { isUrgent: true } }))}
                style={{
                  background: "linear-gradient(135deg, #b91c1c 0%, #7f1d1d 100%)",
                  color: "#ffffff",
                  border: "none",
                  padding: "10px 16px",
                  borderRadius: "10px",
                  fontWeight: 600,
                  fontSize: "13px",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  boxShadow: "0 4px 12px rgba(185, 28, 28, 0.4)"
                }}
              >
                <ShieldAlert size={16} />
                Test 6:20 PM Final Red Alert Modal
              </button>

              <button
                type="button"
                onClick={async () => {
                  try {
                    setToastMessage("Triggering Server Push to All Employees...");
                    setToastType("success");
                    setShowToast(true);
                    await axios.post(`${baseUrl}/Notifications/SendWorkReportReminderAll?isSecondReminder=false`, {}, { headers: getAuthHeaders() });
                    setToastMessage("✅ Server Push Notification dispatched!");
                  } catch (e: any) {
                    console.error("Test push error:", e);
                    setToastMessage("Server push sent (check browser/mobile push)");
                  }
                  setShowToast(true);
                }}
                style={{
                  background: "#1e293b",
                  color: "#ffffff",
                  border: "none",
                  padding: "10px 16px",
                  borderRadius: "10px",
                  fontWeight: 600,
                  fontSize: "13px",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                📡 Trigger Server Push (FCM + SignalR)
              </button>
            </div>
          </div> */}

          {/* Custom Segments - Visible only on Mobile via CSS */}
          <div className="wr-segment-container">
            <div
              className={`wr-segment-btn ${activeSection === "submit" ? "active" : ""}`}
              onClick={() => setActiveSection("submit")}
            >
              <PlusCircle size={18} />
              <span>Submit</span>
            </div>
            <div
              className={`wr-segment-btn ${activeSection === "reports" ? "active" : ""}`}
              onClick={() => setActiveSection("reports")}
            >
              <History size={18} />
              <span>History</span>
            </div>
          </div>

          <div className="wr-main-grid">
            {/* Submit Section */}
            <div className={`wr-side-section ${activeSection === "submit" ? "wr-show" : "wr-hide-on-mobile"}`}>
              <div className="wr-card">
                <div className="wr-card-top-header">
                  <div className="wr-section-title" style={{ margin: 0 }}>
                    <ClipboardCheck size={20} />
                    Submit Daily Report
                  </div>
                  {showTeamReports && (
                    <button
                      type="button"
                      className="team-report-btn"
                      onClick={() => history.push("/workreport-dashboard")}
                    >
                      Team Work Reports
                    </button>
                  )}
                </div>

                {/* 6:30 PM Timing Constraint Banner & Afternoon Leave / Permission Early Unlock */}
                {!canViewAllEmployees && (
                  <div className={`wr-timing-banner ${isAllowedTime ? "wr-tb-open" : isUnlockedByLeave ? "wr-tb-unlocked" : "wr-tb-locked"}`}>
                    <div className="wr-tb-icon-box">
                      {isAllowedTime ? <Check size={18} /> : isUnlockedByLeave ? <Check size={18} /> : <Clock size={18} />}
                    </div>
                    <div className="wr-tb-text-sec">
                      <span className="wr-tb-title">
                        {isAllowedTime
                          ? "Submissions Open"
                          : isUnlockedByLeave
                            ? <>Submissions Unlocked <span className="wr-unlocked-pill">{unlockReasonText || "Leave/Permission"}</span></>
                            : "Submissions Locked Until 6:30 PM"}
                      </span>
                      <span className="wr-tb-subtitle">
                        {isAllowedTime
                          ? "Evening submissions are active. Review your activities and submit before leaving."
                          : isUnlockedByLeave
                            ? `Early submission is enabled for you today because of your active ${unlockReasonText.toLowerCase()} in tbl_leaves.`
                            : <>Work reports are only accepted 6:30 PM onwards. Opens in <strong className="wr-countdown-pill">{timeRemainingStr || "calculating..."}</strong></>}
                      </span>
                    </div>
                  </div>
                )}

                {/* Pending Tasks Enforcement Warning Banner */}
                {!canViewAllEmployees && unupdatedPendingTasks.length > 0 && (
                  <div
                    className="wr-pending-tasks-banner"
                    onClick={() => setPendingTasksModalOpen(true)}
                    style={{
                      background: "linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(220, 38, 38, 0.04) 100%)",
                      border: "1.5px solid rgba(239, 68, 68, 0.3)",
                      borderRadius: "14px",
                      padding: "12px 16px",
                      marginBottom: "16px",
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                      cursor: "pointer",
                      boxShadow: "0 2px 8px rgba(239, 68, 68, 0.08)"
                    }}
                  >
                    <div
                      style={{
                        width: "36px",
                        height: "36px",
                        borderRadius: "10px",
                        background: "#fee2e2",
                        color: "#dc2626",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0
                      }}
                    >
                      <AlertCircle size={20} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: "14px", fontWeight: 700, color: "#b91c1c", marginBottom: "2px" }}>
                        Action Required: {unupdatedPendingTasks.length} Pending Task{unupdatedPendingTasks.length > 1 ? "s" : ""} Need Today&apos;s Update
                      </div>
                      <div style={{ fontSize: "12px", color: "#64748b" }}>
                        Work report cannot be submitted until each pending task has at least a &quot;No Change&quot; or progress update for today.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingTasksModalOpen(true);
                      }}
                      style={{
                        background: "#dc2626",
                        color: "#ffffff",
                        border: "none",
                        padding: "8px 14px",
                        borderRadius: "8px",
                        fontWeight: 600,
                        fontSize: "12px",
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                        boxShadow: "0 2px 6px rgba(220, 38, 38, 0.3)"
                      }}
                    >
                      Update Tasks
                    </button>
                  </div>
                )}

                <div className={`wr-form-row-1 ${canViewAllEmployees ? 'has-emp-col' : 'no-emp-col'}`}>
                  {/* Field 1: Client Name (Custom Dropdown) */}
                  {(() => {
                    const selectedClientObj = clients.find(c => String(c.id) === String(selectedClient));
                    return (
                      <div className="ntv-form-group">
                        <label className="ntv-form-label">Client Name</label>
                        <div
                          className={`ntv-form-input-wrapper ${isClientDropdownOpen ? 'active' : ''}`}
                          ref={clientTriggerRef}
                          onClick={() => setIsClientDropdownOpen(!isClientDropdownOpen)}
                        >
                          <User size={16} className="ntv-form-input-icon" />
                          <span className="ntv-form-text-display">
                            {selectedClientObj ? selectedClientObj.name : "Choose Client"}
                          </span>
                          <ChevronDown size={15} style={{ marginLeft: 'auto', opacity: 0.7 }} />

                          {isClientDropdownOpen && createPortal(
                            <>
                              <div
                                className="dropdown-outside-click-layer"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setIsClientDropdownOpen(false);
                                }}
                              />
                              <div
                                className="custom-inline-dropdown"
                                onMouseDown={(e) => e.stopPropagation()}
                                style={{
                                  position: 'absolute',
                                  top: `${clientDropdownPos.top}px`,
                                  left: `${clientDropdownPos.left}px`,
                                  width: `${clientDropdownPos.width}px`
                                }}
                              >
                                <div className="dropdown-search-sec">
                                  <Search size={16} className="dropdown-search-icon" />
                                  <input
                                    type="text"
                                    className="dropdown-pure-input"
                                    placeholder="Search client name..."
                                    value={clientSearchTerm}
                                    onChange={(e) => setClientSearchTerm(e.target.value)}
                                    autoFocus
                                    onMouseDown={(e) => e.stopPropagation()}
                                  />
                                  {clientSearchTerm && (
                                    <button
                                      className="dropdown-clear-btn"
                                      onClick={() => setClientSearchTerm("")}
                                    >
                                      <X size={16} />
                                    </button>
                                  )}
                                </div>

                                <div className="dropdown-body">
                                  {filteredClients.length > 0 ? (
                                    filteredClients.map((c, index) => {
                                      const isSelected = String(selectedClient) === String(c.id);
                                      const initials = (c.name.charAt(0) || "?").toUpperCase();
                                      return (
                                        <div
                                          key={index}
                                          className={`dropdown-emp-item ${isSelected ? 'selected' : ''}`}
                                          onMouseDown={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setSelectedClient(String(c.id));
                                            setIsClientDropdownOpen(false);
                                            setClientSearchTerm("");
                                          }}
                                        >
                                          <div className={`dr-avatar grad-${(c.id % 5) || 0}`}>
                                            {initials}
                                          </div>
                                          <div className="dr-info">
                                            <span className="dr-name">{c.name}</span>
                                            <span className="dr-id">ID: {c.id}</span>
                                          </div>
                                          {isSelected && <Check size={18} className="dr-check" />}
                                        </div>
                                      );
                                    })
                                  ) : (
                                    <div className="dr-no-results">No clients found</div>
                                  )}
                                </div>
                              </div>
                            </>,
                            document.body
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Field 2: Work Location (Custom Dropdown) */}
                  <div className="ntv-form-group">
                    <label className="ntv-form-label">Work Location</label>
                    <div
                      className={`ntv-form-input-wrapper ${isLocationDropdownOpen ? 'active' : ''}`}
                      ref={locationTriggerRef}
                      onClick={() => setIsLocationDropdownOpen(!isLocationDropdownOpen)}
                    >
                      <MapPin size={16} className="ntv-form-input-icon" />
                      <span className="ntv-form-text-display">
                        {workLocation || "Choose Location"}
                      </span>
                      <ChevronDown size={15} style={{ marginLeft: 'auto', opacity: 0.7 }} />

                      {isLocationDropdownOpen && createPortal(
                        <>
                          <div
                            className="dropdown-outside-click-layer"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsLocationDropdownOpen(false);
                            }}
                          />
                          <div
                            className="custom-inline-dropdown"
                            onMouseDown={(e) => e.stopPropagation()}
                            style={{
                              position: 'absolute',
                              top: `${locationDropdownPos.top}px`,
                              left: `${locationDropdownPos.left}px`,
                              width: `${locationDropdownPos.width}px`
                            }}
                          >
                            <div className="dropdown-body" style={{ height: 'auto', maxHeight: '180px' }}>
                              {["In-House", "On-Site"].map((loc, index) => {
                                const isSelected = workLocation === loc;
                                const initials = loc.charAt(0);
                                return (
                                  <div
                                    key={index}
                                    className={`dropdown-emp-item ${isSelected ? 'selected' : ''}`}
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setWorkLocation(loc);
                                      setIsLocationDropdownOpen(false);
                                    }}
                                  >
                                    <div className={`dr-avatar grad-${(index % 5) || 0}`}>
                                      {initials}
                                    </div>
                                    <div className="dr-info">
                                      <span className="dr-name">{loc}</span>
                                    </div>
                                    {isSelected && <Check size={18} className="dr-check" />}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </>,
                        document.body
                      )}
                    </div>
                  </div>

                  {/* Field 3: Employee (Custom Dropdown) */}
                  {canViewAllEmployees && (
                    <div className="ntv-form-group">
                      <label className="ntv-form-label">Employee</label>
                      <div className="custom-dropdown-container" ref={triggerRef}>
                        <div
                          className={`premium-filter-trigger ${isEmployeeDropdownOpen ? 'active' : ''}`}
                          onClick={() => setIsEmployeeDropdownOpen(!isEmployeeDropdownOpen)}
                        >
                          <div className="trigger-content">
                            <div className="trigger-icon-box">
                              <IonIcon icon={personOutline} />
                            </div>
                            <div className="trigger-text-sec">
                              <span className="trigger-main">
                                {employees.find(e => e.empCode === selectedEmployee)?.name || "Select Employee"}
                              </span>
                            </div>
                          </div>
                          <IonIcon icon={layersOutline} className="trigger-icon-arrow" />
                        </div>

                        {isEmployeeDropdownOpen && createPortal(
                          <>
                            <div className="dropdown-outside-click-layer" onClick={() => setIsEmployeeDropdownOpen(false)} />
                            <div
                              className="custom-inline-dropdown"
                              style={{
                                position: 'absolute',
                                top: `${dropdownPos.top}px`,
                                left: `${dropdownPos.left}px`,
                                width: `${dropdownPos.width}px`
                              }}
                            >
                              <div className="dropdown-search-sec">
                                <IonIcon icon={searchOutline} className="dropdown-search-icon" />
                                <input
                                  type="text"
                                  className="dropdown-pure-input"
                                  placeholder="Search name or code..."
                                  value={empSearchTerm}
                                  onChange={(e) => setEmpSearchTerm(e.target.value)}
                                  autoFocus
                                />
                                {empSearchTerm && (
                                  <button className="dropdown-clear-btn" onClick={() => setEmpSearchTerm("")}>
                                    <IonIcon icon={closeCircle} />
                                  </button>
                                )}
                              </div>

                              <div className="dropdown-body">
                                {filteredEmployees.map((emp) => {
                                  const isSelected = selectedEmployee === emp.empCode;
                                  const nameWithoutId = emp.name.includes("-") ? emp.name.split("-")[1].trim() : emp.name;
                                  const initials = nameWithoutId.charAt(0).toUpperCase();

                                  return (
                                    <div
                                      key={emp.empCode}
                                      className={`dropdown-emp-item ${isSelected ? 'selected' : ''}`}
                                      onMouseDown={async (e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setSelectedEmployee(emp.empCode);
                                        setReportList([]);
                                        const targetMonth = selectedMonth || getCurrentMonthYear();
                                        setSelectedMonth(targetMonth);
                                        setIsEmployeeDropdownOpen(false);
                                        setEmpSearchTerm("");
                                        await fetchMonths(emp.empCode);
                                        await fetchReports(emp.empCode, targetMonth);
                                      }}
                                    >
                                      <div className={`dr-avatar grad-${(parseInt(emp.empCode) % 5) || 0}`}>
                                        {initials}
                                      </div>
                                      <div className="dr-info">
                                        <span className="dr-name">{emp.name}</span>
                                        <span className="dr-id">ID: {emp.empCode}</span>
                                      </div>
                                      {isSelected && <IonIcon icon={checkmarkCircle} className="dr-check" />}
                                    </div>
                                  );
                                })}
                                {filteredEmployees.length === 0 && (
                                  <div className="dr-no-results">
                                    <p>No matches for "{empSearchTerm}"</p>
                                  </div>
                                )}
                              </div>
                            </div>
                          </>,
                          document.body
                        )}
                      </div>
                    </div>
                  )}

                  {/* Field 4: Month Dropdown */}
                  <div className="ntv-form-group">
                    <label className="ntv-form-label">Month</label>
                    <div className="custom-dropdown-container">
                      <div className="premium-filter-trigger">
                        <div className="trigger-content">
                          <div className="trigger-icon-box">
                            <IonIcon icon={calendarOutline} />
                          </div>
                          <div className="trigger-text-sec">
                            <span className="trigger-main">{selectedMonth || "Select Month"}</span>
                          </div>
                        </div>
                        <IonIcon icon={layersOutline} className="trigger-icon-arrow" />

                        <IonSelect
                          className="hidden-select-overlay"
                          interface="popover"
                          value={selectedMonth}
                          onIonChange={(e) => {
                            const month = e.detail.value;
                            setSelectedMonth(month);
                            if (selectedEmployee) {
                              fetchReports(selectedEmployee, month);
                            }
                          }}
                        >
                          {months.map((month, idx) => (
                            <IonSelectOption key={idx} value={month}>
                              {month}
                            </IonSelectOption>
                          ))}
                        </IonSelect>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Row 2: Description and Buttons */}
                <div className={`wr-form-row-2 ${canViewAllEmployees ? 'has-emp-col' : 'no-emp-col'}`}>
                  <div className="wr-input-group wr-desc-group">
                    <div className="wr-desc-header-row">
                      <label className="wr-label">Description</label>
                    </div>
                    <textarea
                      className="wr-textarea"
                      value={reportContent}
                      onChange={(e) => setReportContent(e.target.value)}
                      rows={3}
                      placeholder="Tell us what you worked on today..."
                      disabled={isSubmitting}
                    />
                  </div>

                  <div className="wr-action-buttons-wrap">
                    <button
                      type="button"
                      className="wr-btn wr-btn-outline"
                      onClick={handleClear}
                      disabled={isSubmitting}
                    >
                      <RefreshCcw size={14} />
                      Clear
                    </button>

                    <button
                      type="button"
                      className={`wr-btn ${(!isAllowedTime && !isUnlockedByLeave && !canViewAllEmployees) ? "wr-btn-locked" : "wr-btn-primary"}`}
                      onClick={() => handleSubmit(false)}
                      disabled={isSubmitting || (!isAllowedTime && !isUnlockedByLeave && !canViewAllEmployees)}
                      title={!isAllowedTime && !isUnlockedByLeave && !canViewAllEmployees ? `Submission opens at 6:30 PM (in ${timeRemainingStr})` : "Submit report"}
                    >
                      {isSubmitting && submittingMode === "manual" ? (
                        <>
                          <RefreshCcw size={15} className="wr-spin" />
                          <span>Submitting Report...</span>
                        </>
                      ) : !isAllowedTime && !isUnlockedByLeave && !canViewAllEmployees ? (
                        <>
                          <Lock size={15} />
                          <span>Locked Until 6:30 PM ({timeRemainingStr || "Wait"})</span>
                        </>
                      ) : (
                        <>
                          <Send size={16} />
                          <span>Submit Report</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Today's Activity Queue Section (Tasks & Tickets) */}
              <div className="wr-queue-container-card">
                <div className="wr-queue-header">
                  <div className="wr-queue-header-left">
                    <div className="wr-queue-icon-circle">
                      <Layers size={18} />
                    </div>
                    <div>
                      <h3 className="wr-queue-title">Today&apos;s Activity Queue</h3>
                      <p className="wr-queue-subtitle">Tasks completed & tickets closed today awaiting submission</p>
                    </div>
                  </div>
                  <div className="wr-queue-header-right">
                    <span className="wr-queue-counter-pill">
                      {queuedActivities.length} {queuedActivities.length === 1 ? "Activity" : "Activities"}
                    </span>
                    {queuedActivities.length > 0 && (
                      <button
                        type="button"
                        className="wr-queue-quick-fill-btn"
                        onClick={() => handleSubmitQueue(false)}
                        disabled={isSubmitting}
                      >
                        {isSubmitting && submittingMode === "queue" ? (
                          <>
                            <RefreshCcw size={14} className="wr-spin" />
                            <span>Submitting Queue...</span>
                          </>
                        ) : (
                          <>
                            <Send size={14} />
                            <span>Submit Queue Tickets/Task</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {queuedActivities.length > 0 ? (
                  <div className="wr-queue-items-list">
                    <div className="wr-queue-batch-notice">
                      <Layers size={14} />
                      <span>Each queued ticket/task will be submitted directly as its own individual work report (with its selected Client and Location) when you click &quot;Submit Queue Tickets/Task&quot;.</span>
                    </div>
                    {queuedActivities.map((item) => {
                      const currentLoc = item.workLocation || "In-House";
                      const ticketClientInfo = item.type === "ticket" ? resolveTicketClientInfo(item) : null;
                      const currentClientId = ticketClientInfo ? ticketClientInfo.clientId : resolveItemClientId(item);
                      const canPickTicketClient =
                        !!ticketClientInfo &&
                        clients.length > 0 &&
                        !isResolvingTicketClients &&
                        (!ticketClientInfo.isMatched || manuallyEditedClientIdsRef.current.has(item.id));
                      return (
                        <div key={item.id} className={`wr-queue-item-card wr-queue-type-${item.type}`}>
                          <div className="wr-qi-content">
                            <div className="wr-qi-top-row">
                              <div className="wr-qi-tags">
                                <span className={`wr-qi-type-badge ${item.type}`}>
                                  {item.type === "ticket" ? "Ticket" : "Task"}
                                </span>
                                <span className="wr-qi-time">
                                  <Clock size={12} />
                                  {item.timeFormatted}
                                </span>
                              </div>

                              <button
                                type="button"
                                className="wr-qi-remove-btn"
                                onClick={() => handleRemoveQueueItem(item.id)}
                                title="Remove from today's queue"
                              >
                                <X size={15} />
                              </button>
                            </div>

                            <h4 className="wr-qi-title">{item.title}</h4>
                            <p className="wr-qi-desc">{item.description}</p>
                            {item.remarks && (
                              <p className="wr-qi-remarks">
                                <strong>Details:</strong> {item.remarks}
                              </p>
                            )}

                            {/* Client & Work Location Controls for this individual item */}
                            <div className="wr-qi-controls-row">
                              <div className="wr-qi-ctrl-group">
                                <label className="wr-qi-ctrl-label">
                                  <Building size={11} /> Client:
                                </label>
                                {item.type === "ticket" && !canPickTicketClient ? (
                                  <span
                                    title={ticketClientInfo?.clientName || ""}
                                    style={{
                                      display: "inline-block",
                                      background: "#f8fafc",
                                      border: "1px solid #e2e8f0",
                                      borderRadius: "6px",
                                      padding: "3px 10px",
                                      fontSize: "12px",
                                      fontWeight: 600,
                                      color: "#1e293b",
                                      cursor: "default",
                                      userSelect: "text"
                                    }}
                                  >
                                    {ticketClientInfo?.clientName ||
                                      (isResolvingTicketClients ? "Loading client..." : "—")}
                                  </span>
                                ) : (
                                  <select
                                    className="wr-qi-client-select"
                                    value={currentClientId}
                                    onChange={(e) => {
                                      const newCid = Number(e.target.value);
                                      if (!newCid) return;
                                      const match = clients.find(c => c.id === newCid);
                                      handleUpdateItemClient(item.id, newCid, match ? match.name : "");
                                    }}
                                  >
                                    {canPickTicketClient && !currentClientId && (
                                      <option value={0}>
                                        Select client ({ticketClientInfo?.clientName || "not set"})
                                      </option>
                                    )}
                                    {clients.map(c => (
                                      <option key={c.id} value={c.id}>
                                        {c.name}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>

                              <div className="wr-qi-ctrl-group">
                                <label className="wr-qi-ctrl-label">
                                  <MapPin size={11} /> Location:
                                </label>
                                <div className="wr-qi-loc-toggle">
                                  <button
                                    type="button"
                                    className={`wr-qi-loc-btn ${currentLoc === "In-House" ? "active" : ""}`}
                                    onClick={() => handleUpdateItemLocation(item.id, "In-House")}
                                  >
                                    In-House
                                  </button>
                                  <button
                                    type="button"
                                    className={`wr-qi-loc-btn ${currentLoc === "On-Site" ? "active" : ""}`}
                                    onClick={() => handleUpdateItemLocation(item.id, "On-Site")}
                                  >
                                    On-Site
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <div className="wr-queue-footer-submit-wrap">
                      <button
                        type="button"
                        className="wr-queue-submit-all-btn"
                        onClick={() => handleSubmitQueue(false)}
                        disabled={isSubmitting}
                      >
                        {isSubmitting && submittingMode === "queue" ? (
                          <>
                            <RefreshCcw size={16} className="wr-spin" />
                            <span>Submitting Queue Tickets/Task...</span>
                          </>
                        ) : (
                          <>
                            <Send size={16} />
                            <span>
                              Submit Queue Tickets/Task ({queuedActivities.length} {queuedActivities.length === 1 ? "Item" : "Items"})
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="wr-queue-empty">
                    <ListChecks size={30} className="wr-queue-empty-icon" />
                    <p className="wr-queue-empty-text">No activities queued today yet.</p>
                    <span className="wr-queue-empty-hint">When you close tickets or progress tasks, they will be accumulated here for 6:30 PM submission.</span>
                  </div>
                )}
              </div>
            </div>

            {/* History Section */}
            <div className={`wr-main-section ${activeSection === "reports" ? "wr-show" : "wr-hide-on-mobile"}`}>
              <div className="wr-view-section">
                <div className="wr-history-header-compact">
                  <div className="wr-section-title" style={{ marginBottom: 0 }}>
                    <Search size={18} />
                    Work History
                  </div>
                </div>

                <div className="wr-reports-list">
                  {reportList.length > 0 ? (
                    reportList.map((report: any, index: number) => (
                      <div className={`wr-premium-card ${report[7]}`} key={index}>
                        <div className="wr-premium-card-header">
                          <div className="wr-header-left">
                            <div className="wr-date-wrap">
                              <Calendar size={13} className="wr-header-icon" />
                              <span>{report[5]}</span>
                            </div>
                            <div className="wr-premium-location">
                              <MapPin size={12} className="wr-header-icon" />
                              <span>{report[2]}</span>
                            </div>
                          </div>
                          <div className="wr-status-wrap" style={{ backgroundColor: report[8] }}>
                            <span className="wr-status-dot"></span>
                            {report[6]}
                          </div>
                        </div>
                        <div className="wr-premium-card-body">
                          <h3 className="wr-premium-title">{report[1]}</h3>
                          <div className="wr-premium-desc-box">
                            <FileText size={14} className="wr-desc-icon" />
                            <p className="wr-premium-text">{(report[4] || "").split("__")[0]}</p>
                            {(report[6]?.toLowerCase() === "pending" || !report[6]) && isReportToday(report[5]) && (canViewAllEmployees || String(_user?.empCode || _user?.EmpCode) === String(selectedEmployee)) && (
                              <button
                                className="wr-edit-btn-small"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditClick(report);
                                }}
                                title="Edit Work Report"
                              >
                                <Edit2 size={15} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="wr-empty-state">
                      <FileText className="wr-empty-icon" />
                      <p>No reports found for the selected period.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <IonToast
          isOpen={showToast}
          onDidDismiss={() => setShowToast(false)}
          message={toastMessage}
          duration={2000}
          color={toastType}
          position="bottom"
          style={{ "--border-radius": "12px", "--margin": "16px" }}
        />

        <IonModal
          isOpen={showDateModal}
          onDidDismiss={() => setShowDateModal(false)}
          className="pwt-date-modal"
        >
          <div className="pwt-modal-content">
            <h3 className="pwt-modal-title">Select Report Date</h3>
            <IonDatetime
              presentation="date"
              value={reportDate}
              onIonChange={(e) => {
                if (typeof e.detail.value === "string") {
                  setReportDate(e.detail.value);
                }
                setShowDateModal(false);
              }}
            />
            <div style={{ marginTop: '16px' }}>
              <IonButton
                expand="block"
                mode="ios"
                fill="outline"
                onClick={() => setShowDateModal(false)}
              >
                Cancel
              </IonButton>
            </div>
          </div>
        </IonModal>

        {/* Full-Screen Animated Submission Loader Overlay */}
        {isSubmitting && createPortal(
          <div className="wr-submit-loader-backdrop" role="status" aria-live="polite">
            <div className="wr-submit-loader-card">
              <div className="wr-ldr-visual">
                <div className="wr-ldr-glow-ring wr-ldr-glow-1" />
                <div className="wr-ldr-glow-ring wr-ldr-glow-2" />
                <div className="wr-ldr-orbit wr-ldr-orbit-outer" />
                <div className="wr-ldr-orbit wr-ldr-orbit-inner" />
                <div className="wr-ldr-center-icon">
                  {submittingMode === "queue" ? (
                    <Layers size={28} className="wr-ldr-icon-float" />
                  ) : (
                    <Send size={26} className="wr-ldr-icon-float" />
                  )}
                </div>
              </div>

              <div className="wr-ldr-badge">
                <Sparkles size={13} />
                <span>
                  {submittingMode === "queue"
                    ? `Queue Submission (${submitProgress.current}/${submitProgress.total})`
                    : "Processing Submission"}
                </span>
              </div>

              <h3 className="wr-ldr-title">
                {submittingMode === "queue"
                  ? "Submitting Queue Tickets/Task..."
                  : "Submitting Work Report..."}
              </h3>

              <p className="wr-ldr-step-text">{submittingStepText}</p>

              <div className="wr-ldr-progress-track">
                <div
                  className="wr-ldr-progress-bar"
                  style={{
                    width:
                      submitProgress.total > 1
                        ? `${Math.max(20, Math.round((submitProgress.current / submitProgress.total) * 100))}%`
                        : "100%"
                  }}
                />
              </div>

              <span className="wr-ldr-hint">
                Please wait a moment — do not tap again or refresh the page
              </span>
            </div>
          </div>,
          document.body
        )}

        {/* Ultra-Premium Success Message Modal with Logo Inside Circle */}
        <IonModal
          isOpen={showSuccessModal}
          className="premium-success-modal"
          backdropDismiss={true}
          onDidDismiss={() => setShowSuccessModal(false)}
        >
          <div className="us-content" onClick={() => setShowSuccessModal(false)}>
            <div className="us-confetti-dots" aria-hidden="true">
              <span className="us-dot us-dot-1" />
              <span className="us-dot us-dot-2" />
              <span className="us-dot us-dot-3" />
              <span className="us-dot us-dot-4" />
              <span className="us-dot us-dot-5" />
              <span className="us-dot us-dot-6" />
            </div>

            {/* Central Animated Emblem with Logo & Right-Tick Badge */}
            <div className="us-emblem-wrapper">
              <div className="us-pulse-ring us-pulse-1"></div>
              <div className="us-pulse-ring us-pulse-2"></div>

              {/* White Glossy Circle containing the Company Logo */}
              <div className="us-logo-circle">
                <img src="./images/dbs-logo-short.png" alt="Company Logo" className="us-circle-logo" />
              </div>

              {/* Front Right-Tick Animated Checkmark Badge */}
              <div className="us-check-badge">
                <svg className="us-checkmark-svg" viewBox="0 0 52 52">
                  <path className="us-checkmark-check" fill="none" d="M14.5 27.2l7.6 7.6 15.4-15.6" />
                </svg>
              </div>
            </div>

            <div className="us-status-pill">{successModalBadge}</div>

            <div className="us-text-wrapper">
              <h2 className="us-success-title">{successModalTitle}</h2>
              <p className="us-success-subtitle">{successModalSubtitle}</p>
            </div>

            <button
              type="button"
              className="us-done-btn"
              onClick={(e) => {
                e.stopPropagation();
                setShowSuccessModal(false);
              }}
            >
              <Check size={16} />
              <span>Great, Done!</span>
            </button>
          </div>
        </IonModal>

        {/* Edit Report Modal */}
        <IonModal
          isOpen={showEditModal}
          onDidDismiss={() => setShowEditModal(false)}
          className="wr-edit-modal"
        >
          <div className="wr-modal-content">
            <div className="wr-modal-header">
              <h3 className="wr-modal-title">
                <Edit2 size={18} color="var(--ion-color-primary)" />
                Edit Work Report
              </h3>
              <button
                className="wr-modal-close-btn"
                onClick={() => setShowEditModal(false)}
                type="button"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="wr-input-group" style={{ width: '100%' }}>
              <label className="wr-label">Work Description</label>
              <textarea
                className="wr-textarea"
                value={editingReportContent}
                onChange={(e) => setEditingReportContent(e.target.value)}
                rows={6}
                placeholder="Update your work report..."
                style={{ resize: "vertical", minHeight: "130px" }}
              />
            </div>
            <div className="wr-button-group" style={{ width: '100%', marginTop: '6px' }}>
              <button className="wr-btn wr-btn-outline" onClick={() => setShowEditModal(false)}>
                <X size={15} />
                Cancel
              </button>
              <button className="wr-btn wr-btn-primary" onClick={handleUpdate}>
                <Check size={16} />
                Update Report
              </button>
            </div>
          </div>
        </IonModal>

        {/* Pending Tasks Daily Update Alert Modal */}
        <PendingTasksAlertModal
          isOpen={pendingTasksModalOpen}
          tasks={unupdatedPendingTasks}
          currentEmpCode={(() => {
            try {
              const u = JSON.parse(localStorage.getItem("user") || "{}");
              return u?.empCode || u?.EmpCode || _user?.empCode || _user?.EmpCode || "";
            } catch {
              return _user?.empCode || _user?.EmpCode || "";
            }
          })()}
          currentEmpName={(() => {
            try {
              const u = JSON.parse(localStorage.getItem("user") || "{}");
              return u?.empName || u?.EmpName || _user?.empName || _user?.EmpName || "";
            } catch {
              return _user?.empName || _user?.EmpName || "";
            }
          })()}
          onDismiss={() => setPendingTasksModalOpen(false)}
          onAllUpdated={() => {
            setPendingTasksModalOpen(false);
            setUnupdatedPendingTasks([]);
            setToastType("success");
            setToastMessage("All pending tasks updated! Submitting now...");
            setShowToast(true);
            setTimeout(() => {
              if (pendingSubmitActionRef.current === "queue") {
                handleSubmitQueue(true);
              } else {
                handleSubmit(true);
              }
            }, 400);
          }}
          onTasksChanged={(remaining) => {
            setUnupdatedPendingTasks(remaining);
          }}
        />
      </IonContent>
    </IonPage>
  );
};

export default WorkReports;
