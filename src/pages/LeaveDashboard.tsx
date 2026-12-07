import React, { useEffect, useState, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useHistory } from "react-router-dom";
import {
  IonContent,
  IonPage,
  IonIcon,
  IonSpinner,
  IonToast,
  IonModal
} from "@ionic/react";
import {
  arrowBackOutline,
  calendarOutline,
  searchOutline,
  closeCircle,
  checkmarkCircle,
  downloadOutline,
  timeOutline,
  alertCircleOutline,
  layersOutline,
  informationCircleOutline,
  personOutline,
  closeOutline,
  refreshOutline,
  medkitOutline,
  chevronDownOutline,
  chevronForwardOutline,
  hourglassOutline
} from "ionicons/icons";
import axios from "axios";
import moment from "moment";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { API_BASE } from "../config";
import { apiService } from "../utils/apiService";
import "./LeaveDashboard.css";

/* ---------------- helpers ---------------- */
const getUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "{}");
  } catch {
    return {};
  }
};

const getAuthHeaders = () => {
  const token = localStorage.getItem("token")?.replace(/"/g, "");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const checkIsAdmin = (user: any) => {
  if (!user) return false;
  const designation = String(user.designation || user.Designation || user.UserDesig || "").trim().toLowerCase();
  const empCode = String(user.empCode || user.EmpCode || user.empcode || user.Empcode || user.id || "").trim();
  const adminEmpCodes = ["1501", "1635", "1509", "1601", "1508", "1541"];
  return (
    designation === "hr" ||
    designation === "in-charge f&a" ||
    designation === "director" ||
    adminEmpCodes.includes(empCode)
  );
};

const generateMonthList = () => {
  const current = moment();
  const currentYear = current.year();
  const currentMonthStr = current.format("MMM-YYYY");
  const prevMonthStr = moment().subtract(1, "month").format("MMM-YYYY");

  return [
    `Year-${currentYear}`,
    currentMonthStr,
    prevMonthStr
  ];
};

const getApiDateFromMonthStr = (monthStr: string) => {
  const parts = monthStr.split("-");
  if (parts.length === 2) {
    const monthIndex = moment().month(parts[0]).month();
    const year = parseInt(parts[1], 10);
    const m = String(monthIndex + 1).padStart(2, "0");
    return `${year}-${m}-01`;
  }
  return moment().format("YYYY-MM-DD");
};

const safeStr = (v: any) => {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return "";
  return String(v);
};

const getCategoryTypeDisplay = (typeDisp: string, leaveCategory: string) => {
  if (!typeDisp) return "";
  const cleanType = typeDisp.trim();
  const cleanCat = leaveCategory ? leaveCategory.trim() : "";

  if (!cleanCat) return cleanType;

  if (cleanType.toLowerCase().includes(cleanCat.toLowerCase())) {
    return cleanType;
  }

  const capitalizedCat = cleanCat.charAt(0).toUpperCase() + cleanCat.slice(1);
  return `${cleanType}(${capitalizedCat})`;
};

const deduceStatus = (x: any, fallbackMgr: string = "Team. Manager") => {
  if (!x) return "Pending";

  let rawStatus = "";
  if (Array.isArray(x)) {
    rawStatus = safeStr(x[7]);
  } else {
    rawStatus = safeStr(x.L_status || x.L_Status || x.status || x.Status || "");
  }

  let statusStr = rawStatus.trim();
  if (statusStr.toLowerCase() === "pending at") {
    statusStr = "Pending";
  }

  if (!statusStr.toLowerCase().includes("pending")) {
    return statusStr || "Pending";
  }

  let pendingRA: any = "";
  if (Array.isArray(x)) {
    pendingRA = x.length > 23 ? x[23] : "";
    if (!pendingRA) {
      const r1 = x.length > 13 ? x[13] : "";
      const r2 = x.length > 14 ? x[14] : "";
      const r3 = x.length > 15 ? x[15] : "";
      const r4 = x.length > 16 ? x[16] : "";
      const rs1 = safeStr(x.length > 17 ? x[17] : "");
      const rs2 = safeStr(x.length > 18 ? x[18] : "");
      const rs3 = safeStr(x.length > 19 ? x[19] : "");

      const isP = (s: string) => !s || (!s.toLowerCase().includes("accepted") && !s.toLowerCase().includes("approved") && !s.toLowerCase().includes("rejected"));

      if (r1 && isP(rs1)) pendingRA = r1;
      else if (r2 && isP(rs2)) pendingRA = r2;
      else if (r3 && isP(rs3)) pendingRA = r3;
      else if (r4) pendingRA = r4;
    }
  } else {
    pendingRA = x.PendingAt || x.pendingAt || x.PendingRA || x.pendingRA || x.CurrentRA || x.currentRA || x.currentRa || "";

    if (!pendingRA) {
      const r1 = x.RA1 || x.ra1 || x.rA1 || "";
      const r2 = x.RA2 || x.ra2 || x.rA2 || "";
      const r3 = x.RA3 || x.ra3 || x.rA3 || "";
      const r4 = x.RA4 || x.ra4 || x.rA4 || "";
      const rs1 = safeStr(x.RA1_Status || x.ra1_Status || x.RA1Status || x.ra1Status || "");
      const rs2 = safeStr(x.RA2_Status || x.ra2_Status || x.RA2Status || x.ra2Status || "");
      const rs3 = safeStr(x.RA3_Status || x.ra3_Status || x.RA3Status || x.ra3Status || "");

      const isP = (s: string) => !s || (!s.toLowerCase().includes("accepted") && !s.toLowerCase().includes("approved") && !s.toLowerCase().includes("rejected"));

      if (r1 && isP(rs1)) pendingRA = r1;
      else if (r2 && isP(rs2)) pendingRA = r2;
      else if (r3 && isP(rs3)) pendingRA = r3;
      else if (r4) pendingRA = r4;
    }
  }

  let raString = "";
  if (pendingRA) {
    if (typeof pendingRA === "object") {
      raString = safeStr(pendingRA.designation || pendingRA.Designation || pendingRA.name || pendingRA.empName || pendingRA.role || "");
    } else {
      raString = String(pendingRA);
      if (raString.startsWith("{") && raString.endsWith("}")) {
        try {
          const parsed = JSON.parse(raString);
          raString = parsed.designation || parsed.Designation || parsed.name || parsed.empName || parsed.role || "";
        } catch { }
      }
    }
  }

  raString = raString.trim();

  if (raString.toLowerCase() === "[object object]" || raString === "") {
    if (statusStr.toLowerCase().startsWith("pending at ")) {
      return statusStr;
    }
    return `Pending at ${fallbackMgr}`;
  }

  return `Pending at ${raString}`;
};

/* ---------------- component ---------------- */
const LeaveDashboard: React.FC = () => {
  const history = useHistory();
  const loggedInUser = useMemo(() => getUser(), []);
  const isAdmin = useMemo(() => checkIsAdmin(loggedInUser), [loggedInUser]);

  // Filters & State
  const [months] = useState<string[]>(generateMonthList());
  const [selectedMonth, setSelectedMonth] = useState<string>(
    moment().format("MMM-YYYY")
  );
  const [employees, setEmployees] = useState<{ id: string; name: string }[]>([]);
  const [canSelectEmployee, setCanSelectEmployee] = useState<boolean>(false);
  const [selectedEmpCode, setSelectedEmpCode] = useState<string>("");
  const [selectedEmpName, setSelectedEmpName] = useState<string>("");
  const [fallbackManager, setFallbackManager] = useState("Team. Manager");

  // Loading & logs
  const [loading, setLoading] = useState<boolean>(false);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);
  const [rows, setRows] = useState<any[]>([]);

  // Balances states
  const [balances, setBalances] = useState({
    cl: { balance: 0, used: 0 },
    sl: { balance: 0, used: 0 },
    perm: { balance: 0, used: 0, usedSessions: 0, maxSessions: 0, otMin: 0 },
    lop: { balance: 0, used: 0 },
    grace: { used: 0, max: 4, usedMins: 0, todayUsed: false, todayMins: 0 }
  });

  // Late-Comings Extra Layer States
  const [isLateModalOpen, setIsLateModalOpen] = useState(false);
  const [lateLogs, setLateLogs] = useState<any[]>([]);
  const [lateFilter, setLateFilter] = useState<"ALL" | "Morning" | "Lunch" | "Grace" | "Permission" | "LOP">("ALL");
  const [lateSummary, setLateSummary] = useState({
    totalLateMins: 0,
    morningLateMins: 0,
    lunchLateMins: 0,
    lateOccasions: 0,
    graceOccasions: 0,
    permOccasions: 0,
    lopOccasions: 0,
    totalPresentDays: 0,
    onTimeDays: 0
  });

  // UI Helpers & Grid filters
  const [searchTerm, setSearchTerm] = useState("");
  const [gridSearch, setGridSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "Approved" | "Pending" | "Rejected" | "LateComing">("ALL");

  const [toastOpen, setToastOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [toastColor, setToastColor] = useState<"success" | "danger">("success");

  // Custom Dropdown States
  const [isEmployeeDropdownOpen, setIsEmployeeDropdownOpen] = useState(false);
  const [isPeriodDropdownOpen, setIsPeriodDropdownOpen] = useState(false);
  const [employeeDropdownPos, setEmployeeDropdownPos] = useState({ top: 0, left: 0, width: 0 });
  const [periodDropdownPos, setPeriodDropdownPos] = useState({ top: 0, left: 0, width: 0 });
  const employeeTriggerRef = useRef<HTMLDivElement>(null);
  const periodTriggerRef = useRef<HTMLDivElement>(null);

  // Position logic for employee dropdown
  useEffect(() => {
    if (isEmployeeDropdownOpen && employeeTriggerRef.current) {
      const rect = employeeTriggerRef.current.getBoundingClientRect();
      setEmployeeDropdownPos({
        top: rect.bottom + window.scrollY + 6,
        left: rect.left + window.scrollX,
        width: Math.max(rect.width, 240)
      });
    }
  }, [isEmployeeDropdownOpen]);

  // Position logic for period dropdown
  useEffect(() => {
    if (isPeriodDropdownOpen && periodTriggerRef.current) {
      const rect = periodTriggerRef.current.getBoundingClientRect();
      setPeriodDropdownPos({
        top: rect.bottom + window.scrollY + 6,
        left: rect.left + window.scrollX,
        width: rect.width
      });
    }
  }, [isPeriodDropdownOpen]);

  // Load employee list on mount using role-based hierarchy API
  useEffect(() => {
    let isMounted = true;

    const fetchEmployees = async () => {
      const code = String(loggedInUser?.empCode || loggedInUser?.EmpCode || "").trim();
      const name = String(loggedInUser?.empName || loggedInUser?.EmpName || "Me").trim();

      setSelectedEmpCode(code);
      setSelectedEmpName(name);

      if (!code) {
        setEmployees([]);
        setCanSelectEmployee(false);
        return;
      }

      try {
        let rawData: any[] = [];
        // 1. Try calling the role-based API endpoint
        try {
          const res = await apiService.loadEmployeesByRole(code);
          rawData = Array.isArray(res) ? res : (res?.data && Array.isArray(res.data) ? res.data : []);
        } catch (apiErr) {
          console.warn("Load_Employees_By_Role endpoint not available, falling back:", apiErr);
          // Fallback A: Call Load_Employees?SearchEmp=code
          try {
            const res = await apiService.loadEmployees(code);
            rawData = Array.isArray(res) ? res : (res?.data && Array.isArray(res.data) ? res.data : []);
          } catch {
            // Fallback B: If admin, load all employees
            if (isAdmin) {
              const res = await apiService.loadEmployees("");
              rawData = Array.isArray(res) ? res : (res?.data && Array.isArray(res.data) ? res.data : []);
            }
          }
        }

        const mapped = (rawData || [])
          .map((emp: any) => ({
            id: (Array.isArray(emp) ? emp[0] : emp.EmpCode || emp.empCode || "").toString().trim(),
            name: (Array.isArray(emp) ? emp[1] : emp.EmpName || emp.empName || "").toString().trim()
          }))
          .filter((emp) => emp.id);

        if (isMounted) {
          const isEligibleToSelect = isAdmin || mapped.length > 1 || (mapped.length === 1 && mapped[0].id !== code);

          if (isEligibleToSelect) {
            // Ensure logged in user is at the top if not already present
            const hasSelf = mapped.some((e) => e.id === code);
            const finalList = hasSelf
              ? mapped
              : [{ id: code, name: `${code} - ${name} (Me)` }, ...mapped];

            setEmployees(finalList);
            setCanSelectEmployee(true);
          } else {
            // Only self returned (normal employee) -> lock dropdown to self
            setEmployees(mapped.length > 0 ? mapped : [{ id: code, name: `${code} - ${name} (Me)` }]);
            setCanSelectEmployee(false);
          }
        }
      } catch (err) {
        console.error("Error loading employees list:", err);
        if (isMounted) {
          setEmployees([{ id: code, name: `${code} - ${name} (Me)` }]);
          setCanSelectEmployee(isAdmin);
        }
      }
    };

    fetchEmployees();

    return () => {
      isMounted = false;
    };
  }, [isAdmin, loggedInUser]);

  // Load details and balance on employee or month change
  useEffect(() => {
    if (selectedEmpCode && selectedMonth) {
      loadEmployeeReport(selectedEmpCode, selectedMonth);
    }
  }, [selectedEmpCode, selectedMonth]);

  const showToast = (msg: string, color: "success" | "danger" = "success") => {
    setToastMsg(msg);
    setToastColor(color);
    setToastOpen(true);
  };

  const loadEmployeeReport = async (empCode: string, month: string) => {
    if (!empCode || empCode === "0") {
      setRows([]);
      setLateLogs([]);
      setBalances({
        cl: { balance: 0, used: 0 },
        sl: { balance: 0, used: 0 },
        perm: { balance: 0, used: 0, usedSessions: 0, maxSessions: 6, otMin: 0 },
        lop: { balance: 0, used: 0 },
        grace: { used: 0, max: 4, usedMins: 0, todayUsed: false, todayMins: 0 }
      });
      setLateSummary({
        totalLateMins: 0,
        morningLateMins: 0,
        lunchLateMins: 0,
        lateOccasions: 0,
        graceOccasions: 0,
        permOccasions: 0,
        lopOccasions: 0,
        totalPresentDays: 0,
        onTimeDays: 0
      });
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      try {
        const empRes = await axios.get(`${API_BASE}Employee/Get_Employee?_Ecode=${empCode}`, {
          headers: getAuthHeaders()
        });
        const empData = empRes.data;
        const row = Array.isArray(empData) ? empData[0] : (empData?.data ? empData.data[0] : empData);
        if (row) {
          const mgr = row[15] || row._RequestTo || row.RequestTo || row.requestTo || row.RA1 || "Team. Manager";
          setFallbackManager(mgr);
        } else {
          setFallbackManager("Team. Manager");
        }
      } catch (e) {
        console.error("Failed to fetch employee manager", e);
        setFallbackManager("Team. Manager");
      }

      let rawLeaves: any[] = [];
      let rawPerms: any[] = [];
      const isYearly = month.startsWith("Year");
      const yearVal = isYearly ? (month.includes("-") ? month.split("-")[1] : String(moment().year())) : "";
      const targetMonths: string[] = [];
      if (isYearly) {
        const y = parseInt(yearVal, 10) || moment().year();
        const currentMoment = moment();
        const maxMonth = (y === currentMoment.year()) ? currentMoment.month() : 11;
        for (let m = maxMonth; m >= 0; m--) {
          targetMonths.push(moment().year(y).month(m).format("MMM-YYYY"));
        }
      }

      if (isYearly) {
        const fetchPromises = targetMonths.map(async (mStr) => {
          const leavesUrl = `${API_BASE}Permission/Load_Leave_Permission?Empcode=${empCode}&Seachdate=${mStr}&LType=leave`;
          const permsUrl = `${API_BASE}Permission/Load_Leave_Permission?Empcode=${empCode}&Seachdate=${mStr}&LType=permission`;
          try {
            const [leavesRes, permsRes] = await Promise.all([
              axios.get(leavesUrl, { headers: getAuthHeaders() }).catch(() => ({ data: [] })),
              axios.get(permsUrl, { headers: getAuthHeaders() }).catch(() => ({ data: [] }))
            ]);
            return {
              leaves: Array.isArray(leavesRes.data) ? leavesRes.data : [],
              perms: Array.isArray(permsRes.data) ? permsRes.data : []
            };
          } catch {
            return { leaves: [], perms: [] };
          }
        });
        const results = await Promise.all(fetchPromises);
        results.forEach((res) => {
          rawLeaves.push(...res.leaves);
          rawPerms.push(...res.perms);
        });
      } else {
        const leavesUrl = `${API_BASE}Permission/Load_Leave_Permission?Empcode=${empCode}&Seachdate=${month}&LType=leave`;
        const permsUrl = `${API_BASE}Permission/Load_Leave_Permission?Empcode=${empCode}&Seachdate=${month}&LType=permission`;
        const [leavesRes, permsRes] = await Promise.all([
          axios.get(leavesUrl, { headers: getAuthHeaders() }).catch((err) => {
            console.error("Failed to load leaves for grid:", err);
            return { data: [] };
          }),
          axios.get(permsUrl, { headers: getAuthHeaders() }).catch((err) => {
            console.error("Failed to load permissions for grid:", err);
            return { data: [] };
          })
        ]);
        rawLeaves = Array.isArray(leavesRes.data) ? leavesRes.data : [];
        rawPerms = Array.isArray(permsRes.data) ? permsRes.data : [];
      }

      const rawRows = [...rawLeaves, ...rawPerms];

      rawRows.sort((a, b) => {
        const idA = parseInt(a.lid || (Array.isArray(a) ? a[0] : 0), 10) || 0;
        const idB = parseInt(b.lid || (Array.isArray(b) ? b[0] : 0), 10) || 0;
        return idB - idA;
      });

      setRows(rawRows);

      let clBalance = 0, clUsed = 0;
      let slBalance = 0, slUsed = 0;
      let permBalance = 0, permUsed = 0, permUsedSessions = 0, permMaxSessions = 0, permOtMin = 0;
      let usedGracePermBal = false;
      let lopBalance = 0, lopUsed = 0;
      let graceUsed = 0, graceMax = 4, graceUsedMins = 0;
      let todayGraceUsed = false, todayGraceMins = 0;
      let aiGracesUsed = 0, aiGraceMins = 0;
      const todayStr = moment().format("YYYY-MM-DD");

      const otPromise = axios
        .get(`${API_BASE}OverTime/load_overtime_duties?EmpCode=${encodeURIComponent(empCode)}`, {
          headers: getAuthHeaders()
        })
        .catch(() => ({ data: [] }));

      if (isYearly && targetMonths.length > 0) {
        const balancePromises = targetMonths.map((mStr) => {
          const mDate = getApiDateFromMonthStr(mStr);
          const categories = ["Casual", "Sick", "Permission", "LOP"];
          return Promise.all(
            categories.map((cat) =>
              axios.get(`${API_BASE}Leave/GetLeaveBalance`, {
                params: { empCode, leaveCategory: cat, date: mDate },
                headers: getAuthHeaders()
              }).catch(() => ({ data: null }))
            )
          );
        });

        const balanceResults = await Promise.all(balancePromises);

        const latestResult = balanceResults[0];
        if (latestResult) {
          clBalance = latestResult[0]?.data?.balance ?? 0;
          clUsed = latestResult[0]?.data?.used ?? 0;
          slBalance = latestResult[1]?.data?.balance ?? 0;
          slUsed = latestResult[1]?.data?.used ?? 0;
        }

        balanceResults.forEach((res) => {
          if (res) {
            permUsed += res[2]?.data?.used ?? 0;
            permUsedSessions += res[2]?.data?.usedSessions ?? 0;
            permMaxSessions += res[2]?.data?.maxSessions ?? 0;
            lopUsed += res[3]?.data?.used ?? 0;
          }
        });

        if (permMaxSessions === 0) {
          permMaxSessions = 6 * targetMonths.length;
        }
      } else {
        const apiDate = getApiDateFromMonthStr(month);
        const categories = ["Casual", "Sick", "Permission", "LOP"];
        const balancePromises = categories.map((cat) =>
          axios.get(`${API_BASE}Leave/GetLeaveBalance`, {
            params: { empCode, leaveCategory: cat, date: apiDate },
            headers: getAuthHeaders()
          }).catch(() => ({ data: null }))
        );

        // Fetch dynamic AI Attendance Grace & Permission Summary in parallel
        const isCurrentMonth = month === moment().format("MMM-YYYY");
        const graceSummaryPromise = axios
          .get(`${API_BASE}Checkin/GetEmployeeGraceSummary?empId=${encodeURIComponent(empCode)}`, {
            headers: getAuthHeaders()
          })
          .catch(() => ({ data: null }));

        const [clRes, slRes, permRes, lopRes, graceSummaryRes] = await Promise.all([
          ...balancePromises,
          graceSummaryPromise
        ]);

        clBalance = clRes.data?.balance ?? 0;
        clUsed = clRes.data?.used ?? 0;
        slBalance = slRes.data?.balance ?? 0;
        slUsed = slRes.data?.used ?? 0;
        permBalance = permRes.data?.balance ?? 0;
        permUsed = permRes.data?.used ?? 0;
        permMaxSessions = permRes.data?.maxSessions ?? 0;
        const rawUsedSessions = permRes.data?.usedSessions ?? 0;
        permUsedSessions = permMaxSessions > 0 && rawUsedSessions > permMaxSessions ? permMaxSessions : rawUsedSessions;
        lopBalance = lopRes.data?.balance ?? 0;
        lopUsed = lopRes.data?.used ?? 0;

        // Merge dynamic AI Attendance telemetry (permissions, negative balances, dynamic sessions & free graces)
        const graceData = graceSummaryRes?.data?.success ? graceSummaryRes.data : graceSummaryRes?.data;
        aiGracesUsed = 0;
        aiGraceMins = 0;

        if (graceData) {
          if (isCurrentMonth) {
            if (graceData.permissionBalance !== undefined && graceData.permissionBalance !== null) {
              permBalance = Number(graceData.permissionBalance);
              usedGracePermBal = true;
            }
            if (graceData.usedPermission !== undefined && Number(graceData.usedPermission) > 0) {
              permUsed = Math.max(permUsed, Number(graceData.usedPermission));
            }
          }

          const aiPermUsed = Number(
            graceData.permissionGraceUsed ??
            (graceData.permissionSessionsMax !== undefined && graceData.permissionSessionsLeft !== undefined
              ? graceData.permissionSessionsMax - graceData.permissionSessionsLeft
              : 0)
          ) || 0;

          if (aiPermUsed > 0) {
            permUsedSessions = Math.max(permUsedSessions, aiPermUsed);
          }

          if (graceData.permissionSessionsMax) {
            permMaxSessions = Number(graceData.permissionSessionsMax);
          }

          aiGracesUsed = Number(
            graceData.freeGracesUsed ??
            (graceData.freeGracesMax !== undefined && graceData.gracesLeft !== undefined
              ? graceData.freeGracesMax - graceData.gracesLeft
              : 0)
          ) || 0;

          if (graceData.freeGracesMax) {
            graceMax = Number(graceData.freeGracesMax);
          }

          if (Array.isArray(graceData.history)) {
            graceData.history.forEach((h: any) => {
              const gt = (h.graceType || h.GraceType || h.status || "").toLowerCase();
              if (gt.includes("grace")) {
                aiGraceMins += (Number(h.lateMinutes || h.lateMin || h.LateMinutes || h.mins || 0) || 0);
              }
            });
          }
        }
      }

      // Calculate eligible OT (< 60 mins) added to Permission (including 1-month carry-forward)
      try {
        const otRes = await otPromise;
        if (Array.isArray(otRes?.data)) {
          const isDateLike = (v: any) => /\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4}/.test(String(v || "").trim());
          const parseOtHHmm = (t: string) => {
            if (!t) return "";
            const s = String(t).trim();
            if (/^\d{2}:\d{2}$/.test(s)) return s;
            if (/^\d{1}:\d{2}$/.test(s)) return `0${s}`;
            if (/^\d{2}:\d{2}:\d{2}/.test(s)) return s.substring(0, 5);
            const m = moment(s, ["hh:mm A", "h:mm A", "HH:mm:ss", "HH:mm"]);
            return m.isValid() ? m.format("HH:mm") : s;
          };

          const getEligibleOTMins = (ot: any): number => {
            const is24Col = Array.isArray(ot) && (ot.length >= 20 || isDateLike(ot[3]));
            const rawStatus = String(
              (Array.isArray(ot) ? (is24Col ? ot[23] : ot[14]) : (ot?.L_status || ot?.Status || ot?.status)) || ""
            ).toLowerCase().trim();
            const rs1 = String((Array.isArray(ot) && is24Col ? ot[19] : ot?.RA1_Status) || "").toLowerCase().trim();
            const rs2 = String((Array.isArray(ot) && is24Col ? ot[20] : ot?.RA2_Status) || "").toLowerCase().trim();
            const rs3 = String((Array.isArray(ot) && is24Col ? ot[21] : ot?.RA3_Status) || "").toLowerCase().trim();
            const rs4 = String((Array.isArray(ot) && is24Col ? ot[22] : ot?.RA4_Status) || "").toLowerCase().trim();

            if (
              rawStatus.includes("reject") ||
              rawStatus.includes("cancel") ||
              rs1.includes("reject") ||
              rs2.includes("reject") ||
              rs3.includes("reject") ||
              rs4.includes("reject")
            ) {
              return 0;
            }

            const fromRaw = String(
              (Array.isArray(ot) ? (is24Col ? ot[5] : ot[4]) : (ot?.Fromtime || ot?.fromtime || ot?.FromTime)) || ""
            ).trim();
            const toRaw = String(
              (Array.isArray(ot) ? (is24Col ? ot[6] : ot[5]) : (ot?.Totime || ot?.totime || ot?.ToTime)) || ""
            ).trim();
            const rawMinDiff = parseFloat(
              String(
                (Array.isArray(ot) ? (is24Col ? ot[8] : (ot[11] ?? ot[8] ?? ot[7])) : (ot?.MinDiff || ot?.minDiff || ot?.OT_MIN)) || "0"
              )
            ) || 0;

            let workedMins = 0;
            const parsedFrom = parseOtHHmm(fromRaw);
            const parsedTo = parseOtHHmm(toRaw);
            if (parsedFrom && parsedTo && parsedFrom.includes(":") && parsedTo.includes(":")) {
              const [fH, fM] = parsedFrom.split(":").map(Number);
              const [tH, tM] = parsedTo.split(":").map(Number);
              if (!isNaN(fH) && !isNaN(fM) && !isNaN(tH) && !isNaN(tM)) {
                let diff = (tH * 60 + tM) - (fH * 60 + fM);
                if (diff < 0) diff += 24 * 60;
                workedMins = diff;
              }
            }

            if (workedMins >= 120) return 0;
            if (workedMins > 0 && workedMins < 120) {
              const halfMins = Math.floor(workedMins / 2);
              return (rawMinDiff > 0 && rawMinDiff < 60) ? rawMinDiff : (halfMins < 60 ? halfMins : 0);
            }
            return (rawMinDiff > 0 && rawMinDiff < 60) ? rawMinDiff : 0;
          };

          const targetMonthSet = new Set(isYearly ? targetMonths : [month]);
          const prevMonthMoment = !isYearly ? moment(month, "MMM-YYYY").subtract(1, "month") : null;
          const prevMonthStr = prevMonthMoment && prevMonthMoment.isValid() ? prevMonthMoment.format("MMM-YYYY") : "";
          let prevMonthOT = 0;
          let earliestPrevOtMoment: moment.Moment | null = null;

          otRes.data.forEach((ot: any) => {
            const is24Col = Array.isArray(ot) && (ot.length >= 20 || isDateLike(ot[3]));
            const otEmp = String((Array.isArray(ot) ? ot[1] : (ot?.empcode || ot?.EmpCode)) || "").trim();
            if (otEmp && otEmp !== String(empCode).trim()) return;

            const otDateStr = String(
              (Array.isArray(ot) ? (is24Col ? ot[3] : ot[2]) : (ot?.lfrom || ot?.date || ot?.Date)) || ""
            ).trim();
            if (!otDateStr) return;

            const cleanOtDate = otDateStr.includes("T") ? otDateStr.split("T")[0] : otDateStr.split(" ")[0];
            const otMoment = moment(cleanOtDate, ["YYYY-MM-DD", "DD-MM-YYYY", "MM/DD/YYYY", "YYYY/MM/DD"], false);
            if (!otMoment.isValid()) return;

            const eligibleMins = getEligibleOTMins(ot);
            if (eligibleMins <= 0) return;

            const otMonthStr = otMoment.format("MMM-YYYY");
            if (targetMonthSet.has(otMonthStr)) {
              permOtMin += eligibleMins;
            } else if (!isYearly && prevMonthStr && otMonthStr === prevMonthStr) {
              prevMonthOT += eligibleMins;
              if (!earliestPrevOtMoment || otMoment.isBefore(earliestPrevOtMoment, "day")) {
                earliestPrevOtMoment = otMoment.clone().startOf("day");
              }
            }
          });

          if (!isYearly && prevMonthOT > 0 && prevMonthStr) {
            const prevM = prevMonthMoment!.month() + 1;
            const prevY = prevMonthMoment!.year();
            const [prevPermRes, prevDashRes] = await Promise.all([
              axios.get(`${API_BASE}Permission/Load_Leave_Permission?Empcode=${empCode}&Seachdate=${prevMonthStr}&LType=permission`, {
                headers: getAuthHeaders()
              }).catch(() => null),
              axios.get(`${API_BASE}Permission/GetPermissionDashboard?EmpCode=${empCode}&Month=${prevM}&Year=${prevY}`, {
                headers: getAuthHeaders()
              }).catch(() => null),
            ]);

            const prevDashItem = Array.isArray(prevDashRes?.data)
              ? (prevDashRes.data.find((d: any) => String(d?.empCode || d?.EmpCode || "").trim() === String(empCode).trim()) || prevDashRes.data[0])
              : null;
            const prevBaseAllocated = Number(prevDashItem?.defaultPermissionMin || 60);

            const sumNonLopPerm = (list: any[]) =>
              list.reduce((acc, row) => {
                const st = String(row?.L_status || row?.Status || (Array.isArray(row) ? row[7] : "") || "").toLowerCase();
                if (st === "rejected" || st === "cancelled") return acc;
                const cat = String(row?.LeaveCategory || row?.leaveCategory || (Array.isArray(row) ? row[11] : "") || "").toLowerCase();
                const rem = String(row?.Remarks || row?.remarks || (Array.isArray(row) ? (row[9] || row[10]) : "") || "").toLowerCase();
                if (cat.includes("lop") || rem.includes("converted to lop")) return acc;
                const m = parseFloat(String(row?.ptime || row?.pTime || row?.PTime || (Array.isArray(row) ? row[5] : "") || "0")) || 0;
                return acc + m;
              }, 0);

            let usedFromPrevOT = 0;
            if (Array.isArray(prevPermRes?.data)) {
              const prevRows = prevPermRes.data;
              const prevAppliedMins = sumNonLopPerm(prevRows);
              if (earliestPrevOtMoment) {
                const rowsAfterOt = prevRows.filter((row: any) => {
                  const dStr = String(row?.lfrom || row?.LFrom || (Array.isArray(row) ? row[2] : "") || "").trim();
                  if (!dStr) return false;
                  const cleanD = dStr.includes("T") ? dStr.split("T")[0] : dStr.split(" ")[0];
                  const m = moment(cleanD, ["YYYY-MM-DD", "DD-MM-YYYY", "MM/DD/YYYY", "YYYY/MM/DD"], false);
                  return m.isValid() && m.isAfter(earliestPrevOtMoment, "day");
                });
                const minsAfterOt = sumNonLopPerm(rowsAfterOt);
                const minsBeforeOrOnOt = Math.max(0, prevAppliedMins - minsAfterOt);
                const baseRemainingAfterOt = Math.max(0, prevBaseAllocated - minsBeforeOrOnOt);
                usedFromPrevOT = Math.max(0, minsAfterOt - baseRemainingAfterOt);
              } else {
                usedFromPrevOT = Math.max(0, prevAppliedMins - prevBaseAllocated);
              }
            } else {
              const fallbackPrevUsed = Number(prevDashItem?.usedMin || 0);
              usedFromPrevOT = Math.max(0, fallbackPrevUsed - prevBaseAllocated);
            }

            const carryForwardOT = Math.max(0, prevMonthOT - usedFromPrevOT);
            permOtMin += carryForwardOT;
          }

          if (usedGracePermBal && permOtMin > 0) {
            permBalance += permOtMin;
          }
        }
      } catch (e) {
        console.warn("Failed to compute OT permission minutes:", e);
      }

      // ==========================================
      // Late Comings & Attendance Matrix Processor
      // ==========================================
      const extractedLateLogs: any[] = [];
      let totMins = 0;
      let mTotMins = 0;
      let lTotMins = 0;
      let occCount = 0;
      let gCount = 0;
      let pCount = 0;
      let lopCount = 0;
      let presentCount = 0;
      let onTimeCount = 0;

      try {
        if (!isYearly) {
          const parts = month.split("-");
          if (parts.length === 2) {
            const mIndex = moment().month(parts[0]).month() + 1;
            const y = parts[1];
            const matrixUrl = `${API_BASE}Checkin/GetHRMonthlyAttendanceMatrix?year=${y}&month=${mIndex}`;
            const mRes = await axios.get(matrixUrl, { headers: getAuthHeaders() });
            const matrix = mRes.data?.matrix || {};
            const daysInMonth = mRes.data?.daysInMonth || 31;

            for (let day = 1; day <= daysInMonth; day++) {
              const dStr = String(day).padStart(2, "0");
              const mStr = String(mIndex).padStart(2, "0");
              const fullDateStr = `${y}-${mStr}-${dStr}`;
              const key = `${empCode}_${fullDateStr}`;
              const att = matrix[key];

              if (att) {
                const mIn = att.morningIn || att.Morning_In || "";
                const lOut = att.lunchOut || att.Lunch_Out || "";
                const lIn = att.lunchIn || att.Lunch_In || "";
                const eOut = att.eveningOut || att.Evening_Out || "";

                const mLate = parseInt(String(att.morningLate || att.MorningLate || 0), 10) || 0;
                const lLate = parseInt(String(att.lunchLate || att.LunchLate || 0), 10) || 0;
                const pOverstay = parseInt(String(att.permOverstay || 0), 10) || 0;
                let tLate = parseInt(String(att.totalLate || att.TotalLate || (mLate + lLate + pOverstay)), 10) || 0;
                const lopMins = parseInt(String(att.lopMinutes || att.LOPMinutes || 0), 10) || 0;
                const graceType = att.graceType || att.GraceType || "";
                const attStatus = att.attendanceStatus || att.AttendanceStatus || "";

                if (mIn || lIn || eOut || tLate > 0) {
                  presentCount++;
                  if (tLate === 0) {
                    onTimeCount++;
                  }
                }

                const gtLower = graceType.toLowerCase();
                const stLower = attStatus.toLowerCase();

                const isGraceCandidate = (gtLower.includes("grace") && graceType !== "-") ||
                  (mLate > 0 && mLate <= 15 && lLate === 0 && pOverstay === 0 && graceUsed < graceMax);

                if (isGraceCandidate) {
                  graceUsed++;
                  const gMins = mLate > 0 ? mLate : tLate;
                  graceUsedMins += gMins;
                  if (fullDateStr === todayStr) {
                    todayGraceUsed = true;
                    todayGraceMins = gMins;
                  }
                }

                if (tLate > 0 || mLate > 0 || lLate > 0 || (graceType && graceType !== "-" && gtLower.includes("grace"))) {
                  occCount++;
                  totMins += tLate;
                  mTotMins += mLate;
                  lTotMins += lLate;

                  if (gtLower.includes("grace") || stLower.includes("grace")) gCount++;
                  else if (gtLower.includes("perm") || stLower.includes("perm")) pCount++;
                  else if (gtLower.includes("lop") || stLower.includes("lop") || lopMins > 0) lopCount++;

                  const dMoment = moment(fullDateStr, "YYYY-MM-DD");
                  const isThisLop = gtLower.includes("lop") || stLower.includes("lop") || lopMins > 0;
                  extractedLateLogs.push({
                    id: `${empCode}_${fullDateStr}`,
                    date: fullDateStr,
                    dayName: dMoment.format("ddd"),
                    formattedDate: dMoment.format("DD-MMM-YYYY (ddd)"),
                    morningIn: mIn,
                    lunchOut: lOut,
                    lunchIn: lIn,
                    eveningOut: eOut,
                    morningLate: mLate,
                    lunchLate: lLate,
                    permOverstay: pOverstay,
                    totalLate: tLate,
                    occasionNumber: occCount,
                    lopOccasionNumber: isThisLop ? lopCount : 0,
                    graceType: graceType || (tLate > 0 ? (tLate <= 15 && gCount <= 4 ? "FREE_GRACE" : "PERMISSION") : "PRESENT"),
                    attendanceStatus: attStatus || (tLate > 0 ? "Late" : "Present"),
                    lopMinutes: lopMins
                  });
                }
              }
            }
          }
        } else {
          graceMax = 2 * targetMonths.length;
          // Yearly Matrix aggregation
          const matrixPromises = targetMonths.map(async (mStr) => {
            const parts = mStr.split("-");
            if (parts.length === 2) {
              const mIndex = moment().month(parts[0]).month() + 1;
              const y = parts[1];
              const matrixUrl = `${API_BASE}Checkin/GetHRMonthlyAttendanceMatrix?year=${y}&month=${mIndex}`;
              try {
                const mRes = await axios.get(matrixUrl, { headers: getAuthHeaders() });
                return { matrix: mRes.data?.matrix || {}, daysInMonth: mRes.data?.daysInMonth || 31, year: y, monthIndex: mIndex };
              } catch {
                return null;
              }
            }
            return null;
          });

          const matrixResults = await Promise.all(matrixPromises);
          matrixResults.forEach((resItem) => {
            if (!resItem) return;
            const { matrix, daysInMonth, year, monthIndex } = resItem;
            for (let day = 1; day <= daysInMonth; day++) {
              const dStr = String(day).padStart(2, "0");
              const mStr = String(monthIndex).padStart(2, "0");
              const fullDateStr = `${year}-${mStr}-${dStr}`;
              const key = `${empCode}_${fullDateStr}`;
              const att = matrix[key];

              if (att) {
                const mIn = att.morningIn || att.Morning_In || "";
                const lOut = att.lunchOut || att.Lunch_Out || "";
                const lIn = att.lunchIn || att.Lunch_In || "";
                const eOut = att.eveningOut || att.Evening_Out || "";

                const mLate = parseInt(String(att.morningLate || att.MorningLate || 0), 10) || 0;
                const lLate = parseInt(String(att.lunchLate || att.LunchLate || 0), 10) || 0;
                const pOverstay = parseInt(String(att.permOverstay || 0), 10) || 0;
                let tLate = parseInt(String(att.totalLate || att.TotalLate || (mLate + lLate + pOverstay)), 10) || 0;
                const lopMins = parseInt(String(att.lopMinutes || att.LOPMinutes || 0), 10) || 0;
                const graceType = att.graceType || att.GraceType || "";
                const attStatus = att.attendanceStatus || att.AttendanceStatus || "";

                if (mIn || lIn || eOut || tLate > 0) {
                  presentCount++;
                  if (tLate === 0) onTimeCount++;
                }

                const gtLower = graceType.toLowerCase();
                const stLower = attStatus.toLowerCase();

                if (gtLower.includes("grace") && graceType !== "-") {
                  graceUsed++;
                  graceUsedMins += tLate;
                }

                if (tLate > 0 || mLate > 0 || lLate > 0 || (graceType && graceType !== "-" && gtLower.includes("grace"))) {
                  occCount++;
                  totMins += tLate;
                  mTotMins += mLate;
                  lTotMins += lLate;

                  if (gtLower.includes("grace") || stLower.includes("grace")) gCount++;
                  else if (gtLower.includes("perm") || stLower.includes("perm")) pCount++;
                  else if (gtLower.includes("lop") || stLower.includes("lop") || lopMins > 0) lopCount++;

                  const dMoment = moment(fullDateStr, "YYYY-MM-DD");
                  const isThisLop = gtLower.includes("lop") || stLower.includes("lop") || lopMins > 0;
                  extractedLateLogs.push({
                    id: `${empCode}_${fullDateStr}`,
                    date: fullDateStr,
                    dayName: dMoment.format("ddd"),
                    formattedDate: dMoment.format("DD-MMM-YYYY (ddd)"),
                    morningIn: mIn,
                    lunchOut: lOut,
                    lunchIn: lIn,
                    eveningOut: eOut,
                    morningLate: mLate,
                    lunchLate: lLate,
                    permOverstay: pOverstay,
                    totalLate: tLate,
                    occasionNumber: occCount,
                    lopOccasionNumber: isThisLop ? lopCount : 0,
                    graceType: graceType || (tLate > 0 ? "Late" : "Present"),
                    attendanceStatus: attStatus || (tLate > 0 ? "Late" : "Present"),
                    lopMinutes: lopMins
                  });
                }
              }
            }
          });
        }
      } catch (err) {
        console.error("Error fetching grace from matrix", err);
      }

      // Calculate LOP Leave Days strictly from actual LEAVES (exclude permissions and face attendance)
      let calculatedLeaveLopDays = 0;
      rawLeaves.forEach((item) => {
        const r = normalizeRow(item);
        if (!r) return;

        // Skip rejected records
        if (r.statusClass === "rejected" || (r.status && r.status.toLowerCase().includes("reject"))) {
          return;
        }

        // Strictly ensure this is a Leave, not a Permission
        const isPerm = (r.typeDisp || "").toLowerCase().includes("permission") || (r.leaveCategory || "").toLowerCase().includes("permission");
        if (isPerm) {
          return;
        }

        const cat = (r.leaveCategory || "").trim().toLowerCase();
        const typeStr = (r.typeDisp || "").trim().toLowerCase();
        const isLop =
          cat.includes("lop") ||
          cat.includes("loss of pay") ||
          cat.includes("lossofpay") ||
          typeStr.includes("lop") ||
          typeStr.includes("loss of pay");

        if (isLop) {
          const isHalfDay =
            typeStr.includes("forenoon") ||
            typeStr.includes("afternoon") ||
            cat.includes("forenoon") ||
            cat.includes("afternoon") ||
            typeStr.includes("half");

          const parsedDays = parseFloat(String(r.days));
          if (!isNaN(parsedDays) && parsedDays > 0) {
            calculatedLeaveLopDays += isHalfDay && parsedDays > 0.5 ? 0.5 : parsedDays;
          } else if (isHalfDay) {
            calculatedLeaveLopDays += 0.5;
          } else if (r.from && r.to && r.from !== r.to) {
            const d1 = moment(r.from);
            const d2 = moment(r.to);
            if (d1.isValid() && d2.isValid()) {
              calculatedLeaveLopDays += Math.max(1, d2.diff(d1, "days") + 1);
            } else {
              calculatedLeaveLopDays += 1;
            }
          } else {
            calculatedLeaveLopDays += 1;
          }
        }
      });

      // Calculate Applied Permissions & Sessions directly from loaded permission records
      let appliedPermSessions = 0;
      let appliedPermMins = 0;
      rawPerms.forEach((item) => {
        const r = normalizeRow(item);
        if (!r) return;
        // Skip rejected records
        if (r.statusClass === "rejected" || (r.status && r.status.toLowerCase().includes("reject"))) {
          return;
        }
        appliedPermSessions++;
        const pMins = parseInt(String(r.ptime || 0), 10) || 0;
        appliedPermMins += pMins;
      });

      extractedLateLogs.sort((a, b) => b.date.localeCompare(a.date));
      setLateLogs(extractedLateLogs);
      setLateSummary({
        totalLateMins: totMins,
        morningLateMins: mTotMins,
        lunchLateMins: lTotMins,
        lateOccasions: occCount,
        graceOccasions: gCount,
        permOccasions: pCount,
        lopOccasions: lopCount,
        totalPresentDays: presentCount,
        onTimeDays: onTimeCount
      });

      const calculatedMaxPermSessions = permMaxSessions > 0 ? permMaxSessions : (isYearly ? 6 * targetMonths.length : 6);
      const calculatedUsedPermSessions = Math.min(
        calculatedMaxPermSessions,
        Math.max(permUsedSessions, pCount, appliedPermSessions)
      );

      const finalGraceUsed = Math.min(graceMax, Math.max(graceUsed, aiGracesUsed));
      const finalGraceUsedMins = Math.max(graceUsedMins, aiGraceMins);

      setBalances({
        cl: { balance: clBalance, used: clUsed },
        sl: { balance: slBalance, used: slUsed },
        perm: {
          balance: permBalance,
          used: Math.max(permUsed, appliedPermMins),
          usedSessions: calculatedUsedPermSessions,
          maxSessions: calculatedMaxPermSessions,
          otMin: permOtMin
        },
        lop: {
          balance: lopBalance,
          used: calculatedLeaveLopDays
        },
        grace: { used: finalGraceUsed, max: graceMax, usedMins: finalGraceUsedMins, todayUsed: todayGraceUsed, todayMins: todayGraceMins }
      });
    } catch (err) {
      console.error("Error loading report details:", err);
      showToast("Failed to retrieve dashboard details.", "danger");
    } finally {
      setLoading(false);
    }
  };

  const normalizeRow = (x: any) => {
    if (!x) return null;
    const from = safeStr(x.lfrom || (Array.isArray(x) ? x[2] : ""));
    const to = safeStr(x.lto || (Array.isArray(x) ? x[3] : ""));
    const typeDisp = x.ltype || x.LType || (Array.isArray(x) ? x[6] : "");
    const status = deduceStatus(x, fallbackManager);
    const ptime = safeStr(x.PTime || x.ptime || x.Ptime || (Array.isArray(x) ? x[5] : ""));
    const remarks = safeStr(x.Remarks || x.remarks || (Array.isArray(x) ? x[9] : ""));
    let days = x.Days || x.days || (Array.isArray(x) ? x[8] : 0);
    const leaveCategory = safeStr(x.LeaveCategory || x.leaveCategory || (Array.isArray(x) ? (x.length === 32 ? x[25] : x[11]) : ""));

    const isSameDay = !to || from === to;

    const typeLower = (typeDisp || "").toLowerCase();
    const catLower = (leaveCategory || "").toLowerCase();
    const isPerm = typeLower.includes("permission") || catLower.includes("permission");

    if (!isPerm) {
      const parsedDays = parseFloat(String(days));
      if (typeLower.includes("forenoon") || typeLower.includes("afternoon") || catLower.includes("forenoon") || catLower.includes("afternoon") || typeLower.includes("half")) {
        days = (!isNaN(parsedDays) && parsedDays > 0) ? (parsedDays > 0.5 ? 0.5 : parsedDays) : 0.5;
      } else if (isNaN(parsedDays) || parsedDays === 0) {
        if (from && to && from !== to) {
          const d1 = moment(from);
          const d2 = moment(to);
          days = (d1.isValid() && d2.isValid()) ? Math.max(1, d2.diff(d1, "days") + 1) : 1;
        } else if (from) {
          days = 1;
        }
      }
    }

    let statusClass = "pending";
    const lStatus = status.toLowerCase();
    if (lStatus === "accepted" || lStatus === "approved") {
      statusClass = "approved";
    } else if (lStatus === "rejected") {
      statusClass = "rejected";
    }

    const fullCatLower = (leaveCategory || typeDisp || "").toLowerCase();
    let typeClass = "default";
    if (fullCatLower.includes("casual")) typeClass = "casual";
    else if (fullCatLower.includes("sick")) typeClass = "sick";
    else if (fullCatLower.includes("permission") || fullCatLower.includes("perm")) typeClass = "perm";
    else if (fullCatLower.includes("lop") || fullCatLower.includes("loss")) typeClass = "lop";

    const rawSlip = safeStr(
      x.Slip ||
      x.slip ||
      x.SlipType ||
      x.slipType ||
      (Array.isArray(x) ? (x.length === 32 ? x[26] : x.length === 30 ? x[24] : x[24] || x[26] || "") : "")
    );

    return {
      id: x.lid || (Array.isArray(x) ? x[0] : ""),
      from,
      to,
      isSameDay,
      typeDisp,
      status,
      ptime,
      remarks,
      days,
      statusClass,
      typeClass,
      leaveCategory,
      slip: rawSlip,
      isPerm
    };
  };

  const filteredEmployees = useMemo(() => {
    if (!searchTerm.trim()) return employees;
    const term = searchTerm.toLowerCase();
    return employees.filter(
      (emp) =>
        emp.id.toLowerCase().includes(term) ||
        emp.name.toLowerCase().includes(term)
    );
  }, [employees, searchTerm]);

  const displayedRows = useMemo(() => {
    return rows.filter((rowItem) => {
      const r = normalizeRow(rowItem);
      if (!r) return false;

      if (statusFilter !== "ALL") {
        const s = r.status.toLowerCase();
        if (statusFilter === "Approved" && !s.includes("approved") && !s.includes("accepted")) return false;
        if (statusFilter === "Pending" && !s.includes("pending")) return false;
        if (statusFilter === "Rejected" && !s.includes("rejected")) return false;
      }

      if (gridSearch.trim()) {
        const q = gridSearch.toLowerCase();
        const fullDate = `${r.from} ${r.to}`.toLowerCase();
        const fullCat = `${r.typeDisp} ${r.leaveCategory}`.toLowerCase();
        const fullRemarks = r.remarks.toLowerCase();
        const fullStatus = r.status.toLowerCase();
        const fullSlip = (r.slip || "").toLowerCase();
        return fullDate.includes(q) || fullCat.includes(q) || fullRemarks.includes(q) || fullStatus.includes(q) || fullSlip.includes(q);
      }

      return true;
    });
  }, [rows, statusFilter, gridSearch, fallbackManager]);

  const displayedLateRows = useMemo(() => {
    return lateLogs.filter((r) => {
      if (lateFilter !== "ALL") {
        const gt = (r.graceType || "").toLowerCase();
        const st = (r.attendanceStatus || "").toLowerCase();
        if (lateFilter === "Morning" && r.morningLate <= 0) return false;
        if (lateFilter === "Lunch" && r.lunchLate <= 0) return false;
        if (lateFilter === "Grace" && !gt.includes("grace") && !st.includes("grace")) return false;
        if (lateFilter === "Permission" && !gt.includes("perm") && !st.includes("perm")) return false;
        if (lateFilter === "LOP" && !gt.includes("lop") && !st.includes("lop") && r.lopMinutes <= 0) return false;
      }

      if (gridSearch.trim()) {
        const q = gridSearch.toLowerCase();
        const fullDate = `${r.formattedDate} ${r.date}`.toLowerCase();
        const fullTimes = `${r.morningIn || ""} ${r.lunchOut || ""} ${r.lunchIn || ""} ${r.eveningOut || ""}`.toLowerCase();
        const fullType = `${r.graceType} ${r.attendanceStatus}`.toLowerCase();
        return fullDate.includes(q) || fullTimes.includes(q) || fullType.includes(q);
      }

      return true;
    });
  }, [lateLogs, lateFilter, gridSearch]);

  const exportLatePDF = () => {
    if (lateLogs.length === 0) {
      showToast("No late coming records to export for this period.", "danger");
      return;
    }

    const doc = new jsPDF("portrait", "mm", "a4");

    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text("LATE COMINGS & PUNCTUALITY AUDIT", 14, 20);

    doc.setFontSize(9.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 116, 139);
    doc.text(`Employee Code : ${selectedEmpCode}`, 14, 28);
    doc.text(`Employee Name : ${selectedEmpName}`, 14, 34);
    doc.text(`Report Period : ${selectedMonth}`, 14, 40);
    doc.text(`Generated On  : ${moment().format("DD-MM-YYYY HH:mm:ss")}`, 14, 46);

    doc.setDrawColor(226, 232, 240);
    doc.line(14, 50, 196, 50);

    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text("Monthly Punctuality & Late Coming Summary", 14, 58);

    const summaryData = [
      ["Total Late Time", `${lateSummary.totalLateMins} Mins`, `Morning: ${lateSummary.morningLateMins}m | Lunch: ${lateSummary.lunchLateMins}m`],
      ["Late Occasions", `${lateSummary.lateOccasions} Occasions`, `Allowed monthly cap: 10 occasions`],
      ["Free Graces Used", `${balances.grace.used} / ${balances.grace.max}`, `${balances.grace.usedMins} mins forgiven`],
      ["Permission Sessions", `${balances.perm.usedSessions} / ${balances.perm.maxSessions}`, `${balances.perm.used} mins deducted`],
      ["LOP Deductions", `${lateSummary.lopOccasions} Occasion(s)`, `Unpaid Loss of Pay`]
    ];

    autoTable(doc, {
      startY: 62,
      head: [["Metric", "Value", "Policy Notes"]],
      body: summaryData,
      theme: "striped",
      styles: { fontSize: 8.5 },
      headStyles: { fillColor: [245, 158, 11] }
    });

    const nextY = (doc as any).lastAutoTable.finalY + 10;
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text("Daily Late Punch Logs", 14, nextY);

    const logBody = lateLogs.map((r) => [
      r.formattedDate,
      r.morningIn || "-",
      r.morningLate > 0 ? `${r.morningLate}m` : "-",
      r.lunchLate > 0 ? `${r.lunchLate}m` : "-",
      `${r.totalLate}m`,
      r.graceType || r.attendanceStatus || "-"
    ]);

    autoTable(doc, {
      startY: nextY + 4,
      head: [["Date", "Morning In", "Morning Late", "Lunch Late", "Total Late", "Grace / Status"]],
      body: logBody,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 41, 59] }
    });

    doc.save(`Late_Comings_Report_${selectedEmpCode}_${selectedMonth}.pdf`);
    showToast("Late comings PDF downloaded successfully.", "success");
  };

  const exportPDF = async () => {
    if (statusFilter === "LateComing") {
      exportLatePDF();
      return;
    }

    if (exportingPdf) return;
    setExportingPdf(true);

    try {
      // Dynamically resolve period: uses current month by default (e.g. Dec-2026 now, Jan-2027 in Jan),
      // or the selected month if the user picked a specific MMM-YYYY period.
      const isYearFilter = selectedMonth.startsWith("Year-");
      const parsedSelected = moment(selectedMonth, "MMM-YYYY", true);
      const targetMoment = !isYearFilter && parsedSelected.isValid() ? parsedSelected : moment();
      const periodLabel = targetMoment.format("MMM-YYYY");
      const apiDate = targetMoment.isSame(moment(), "month")
        ? moment().format("YYYY-MM-DD")
        : targetMoment.startOf("month").format("YYYY-MM-DD");

      // 1. Fetch active employees list with Designation, Department, Location
      let rawEmployees: any[] = [];
      try {
        const res = await apiService.loadActiveEmployeesExport("");
        const parsed = typeof res === "string" ? JSON.parse(res) : res;
        rawEmployees = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.data)
            ? parsed.data
            : [];
      } catch (err) {
        console.warn("App_Get_ActiveEmployeesListExport failed, falling back to Load_Employees:", err);
        const res = await apiService.loadEmployees("");
        const parsed = typeof res === "string" ? JSON.parse(res) : res;
        rawEmployees = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.data)
            ? parsed.data
            : [];
      }

      const activeEmployees = rawEmployees
        .map((emp: any) => {
          if (Array.isArray(emp)) {
            const empCode = safeStr(emp[0]).trim();
            const rawName = safeStr(emp[1]).trim();
            const empName = rawName.replace(new RegExp(`^${empCode}\\s*-\\s*`, "i"), "").trim();
            return {
              empCode,
              empName,
              designation: safeStr(emp[2] || emp[3]).trim() || "-",
              department: safeStr(emp[11] || emp[2]).trim() || "-",
              location: safeStr(emp[21]).trim() || "-",
            };
          }
          const empCode = safeStr(emp.EmpCode || emp.empCode || emp.EMPID || emp.id).trim();
          const rawName = safeStr(emp.EmpName || emp.empName || emp.name).trim();
          const empName = rawName.replace(new RegExp(`^${empCode}\\s*-\\s*`, "i"), "").trim();
          return {
            empCode,
            empName,
            designation: safeStr(emp.Designation || emp.designation).trim() || "-",
            department: safeStr(emp.Department || emp.department).trim() || "-",
            location: safeStr(emp.Location || emp.location || emp.WorkLocation).trim() || "-",
          };
        })
        .filter(
          (e) =>
            e.empCode &&
            e.empCode !== "0" &&
            e.empName.toLowerCase() !== "all employees"
        );

      if (activeEmployees.length === 0) {
        showToast("No active employees found to export.", "danger");
        return;
      }

      // 2. Fetch Casual & Sick available balances for the target month in parallel batches
      const headers = getAuthHeaders();
      const fetchCategoryBalance = async (empCode: string, leaveCategory: "Casual" | "Sick") => {
        try {
          const res = await axios.get(`${API_BASE}Leave/GetLeaveBalance`, {
            params: { empCode, leaveCategory, date: apiDate },
            headers,
          });
          return Number(res.data?.balance ?? 0);
        } catch {
          return 0;
        }
      };

      const records: Array<{
        empCode: string;
        empName: string;
        designation: string;
        department: string;
        location: string;
        period: string;
        clAvailable: number;
        slAvailable: number;
      }> = [];

      const batchSize = 10;
      for (let i = 0; i < activeEmployees.length; i += batchSize) {
        const batch = activeEmployees.slice(i, i + batchSize);
        const batchResults = await Promise.all(
          batch.map(async (emp) => {
            const [clAvailable, slAvailable] = await Promise.all([
              fetchCategoryBalance(emp.empCode, "Casual"),
              fetchCategoryBalance(emp.empCode, "Sick"),
            ]);
            return {
              ...emp,
              period: periodLabel,
              clAvailable,
              slAvailable,
            };
          })
        );
        records.push(...batchResults);
      }

      // 3. Sort by CL Available descending (highest on top), tie-break by Emp Code ascending
      records.sort((a, b) => {
        if (b.clAvailable !== a.clAvailable) return b.clAvailable - a.clAvailable;
        return String(a.empCode).localeCompare(String(b.empCode), undefined, { numeric: true });
      });

      // 4. Generate Landscape A4 PDF matching All_Employees_Casual_Leave_Balance PDF layout
      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      doc.setTextColor(15, 23, 42);
      doc.text(`All Employees Casual & Sick Leave Available Balance (${periodLabel})`, 12.5, 15);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Total Active Employees: ${records.length}  |  Sorted by: CL Available (Highest to Lowest)  |  Generated: ${moment().format("DD-MM-YYYY")}`,
        12.5,
        21
      );

      const tableBody = records.map((row, idx) => [
        idx + 1,
        row.empCode,
        row.empName,
        row.designation,
        row.department,
        row.location,
        row.period,
        row.clAvailable,
        row.slAvailable,
      ]);

      autoTable(doc, {
        head: [[
          "S.No",
          "Emp Code",
          "Employee Name",
          "Designation",
          "Department",
          "Location",
          "Period",
          "CL Available (Days)",
          "SL Available (Days)",
        ]],
        body: tableBody,
        startY: 25,
        margin: { left: 12.5, right: 12.5, top: 14, bottom: 14 },
        theme: "striped",
        headStyles: {
          fillColor: [15, 118, 110],
          textColor: [255, 255, 255],
          fontStyle: "bold",
          fontSize: 8.5,
          halign: "left",
          valign: "middle",
          cellPadding: { top: 2.5, right: 2, bottom: 2.5, left: 2 },
        },
        bodyStyles: {
          fontSize: 8.2,
          textColor: [51, 65, 85],
          valign: "middle",
          cellPadding: { top: 2.3, right: 2, bottom: 2.3, left: 2 },
        },
        alternateRowStyles: {
          fillColor: [241, 245, 249],
        },
        columnStyles: {
          0: { cellWidth: 12, halign: "center" },
          1: { cellWidth: 18, halign: "left" },
          2: { cellWidth: 58, halign: "left" },
          3: { cellWidth: 52, halign: "left" },
          4: { cellWidth: 34, halign: "left" },
          5: { cellWidth: 24, halign: "left" },
          6: { cellWidth: 22, halign: "left" },
          7: { cellWidth: 26, halign: "center", fontStyle: "bold", textColor: [15, 118, 110] },
          8: { cellWidth: 26, halign: "center", fontStyle: "bold", textColor: [30, 64, 175] },
        },
        didParseCell: (hookData) => {
          if (hookData.section === "head" && [0, 7, 8].includes(hookData.column.index)) {
            hookData.cell.styles.halign = "center";
          }
        },
      });

      doc.save(`All_Employees_Leave_Balance_${periodLabel}.pdf`);
      showToast(`Leave balance PDF (${periodLabel}) downloaded successfully.`, "success");
    } catch (err) {
      console.error("Failed to export leave balance PDF:", err);
      showToast("Failed to export leave balance PDF. Please try again.", "danger");
    } finally {
      setExportingPdf(false);
    }
  };

  const selectedInitial = (selectedEmpName.replace(/^.*-\s*/, "").charAt(0) || "E").toUpperCase();

  return (
    <IonPage>
      <IonContent className="ld-page-container">
        {/* Sleek Dark-Accented Executive Header */}
        <div className="ld-header-card">
          <div className="ld-header-left">
            <button className="ld-back-btn" onClick={() => history.goBack()} title="Go Back">
              <IonIcon icon={arrowBackOutline} />
            </button>
            <div className="ld-title-group">
              <h1>
                Leave Dashboard
                <span className="ld-title-badge">Overview</span>
              </h1>
              <p>Real-time leave balance, utilization metrics & approval logs</p>
            </div>
          </div>
          <div className="ld-header-actions">
            <button
              className="ld-refresh-btn"
              onClick={() => selectedEmpCode && selectedMonth && loadEmployeeReport(selectedEmpCode, selectedMonth)}
              title="Refresh Data"
            >
              <IonIcon icon={refreshOutline} />
            </button>
            <button
              className="ld-header-action-btn"
              onClick={exportPDF}
              disabled={exportingPdf}
              style={exportingPdf ? { opacity: 0.75, cursor: "wait" } : undefined}
            >
              {exportingPdf ? (
                <IonSpinner name="crescent" style={{ width: 14, height: 14 }} />
              ) : (
                <IonIcon icon={downloadOutline} />
              )}
              {exportingPdf
                ? "Exporting..."
                : statusFilter === "LateComing"
                  ? "Export Late PDF"
                  : "Export PDF"}
            </button>
          </div>
        </div>

        {/* Compact Filter Command Bar */}
        <div className="ld-controls-panel">
          {/* Employee Selector */}
          <div className="ld-control-group">
            <span className="ld-control-label">
              <IonIcon icon={personOutline} /> Employee
            </span>
            {canSelectEmployee ? (
              <div
                className="ld-selector-trigger"
                ref={employeeTriggerRef}
                onClick={() => {
                  setSearchTerm("");
                  setIsEmployeeDropdownOpen(!isEmployeeDropdownOpen);
                }}
              >
                <div className="ld-selector-value">
                  <div className="ld-selector-avatar">{selectedInitial}</div>
                  <div className="ld-selector-text-box">
                    <span className="ld-selector-main-text">{selectedEmpName || "Select Employee"}</span>
                    <span className="ld-selector-sub-text">Code: {selectedEmpCode || "N/A"}</span>
                  </div>
                </div>
                <div className="ld-selector-arrow-box">
                  <IonIcon icon={chevronDownOutline} />
                </div>
              </div>
            ) : (
              <div className="ld-selector-trigger" style={{ cursor: "default" }}>
                <div className="ld-selector-value">
                  <div className="ld-selector-avatar">{selectedInitial}</div>
                  <div className="ld-selector-text-box">
                    <span className="ld-selector-main-text">{selectedEmpName}</span>
                    <span className="ld-selector-sub-text">Code: {selectedEmpCode || "N/A"}</span>
                  </div>
                </div>
                <IonIcon icon={informationCircleOutline} style={{ color: "var(--ld-text-dim)" }} />
              </div>
            )}
          </div>

          {/* Period Selector */}
          <div className="ld-control-group">
            <span className="ld-control-label">
              <IonIcon icon={calendarOutline} /> Report Period
            </span>
            <div
              className="ld-inline-period-card"
              ref={periodTriggerRef}
              onClick={() => setIsPeriodDropdownOpen(!isPeriodDropdownOpen)}
            >
              <div className="ld-period-left-icon-box">
                <IonIcon icon={calendarOutline} />
              </div>
              <div className="ld-period-middle-content">
                <span className="ld-period-label">PERIOD</span>
                <span className="ld-period-value">{selectedMonth}</span>
              </div>
              <div className="ld-period-right-icon-box">
                <IonIcon icon={chevronDownOutline} />
              </div>
            </div>
          </div>
        </div>

        {/* Bento Metric KPI Cards (4 Clean Original Cards) */}
        <div className="ld-summary-grid">
          {/* Casual Leave */}
          <div className="ld-card cl">
            <div className="ld-card-header">
              <div className="ld-card-title-wrap">
                <span className="ld-card-title">Casual Leave</span>
              </div>
              <div className="ld-card-icon-wrap">
                <IonIcon icon={calendarOutline} />
              </div>
            </div>
            <div className="ld-card-body">
              <div className="ld-card-value">
                {balances.cl.balance} <span className="ld-card-unit">Days</span>
              </div>
              <span className="ld-card-subvalue">Available</span>
            </div>
            <div className="ld-card-footer">
              <div className="ld-footer-row">
                <span>Month Used</span>
                <span className="ld-footer-highlight">{balances.cl.used} Day(s)</span>
              </div>
            </div>
          </div>

          {/* Sick Leave */}
          <div className="ld-card sl">
            <div className="ld-card-header">
              <div className="ld-card-title-wrap">
                <span className="ld-card-title">Sick Leave</span>
              </div>
              <div className="ld-card-icon-wrap">
                <IonIcon icon={medkitOutline} />
              </div>
            </div>
            <div className="ld-card-body">
              <div className="ld-card-value">
                {balances.sl.balance} <span className="ld-card-unit">Days</span>
              </div>
              <span className="ld-card-subvalue">Available</span>
            </div>
            <div className="ld-card-footer">
              <div className="ld-footer-row">
                <span>Month Used</span>
                <span className="ld-footer-highlight">{balances.sl.used} Day(s)</span>
              </div>
            </div>
          </div>

          {/* Permissions */}
          <div className="ld-card perm">
            <div className="ld-card-header">
              <div className="ld-card-title-wrap">
                <span className="ld-card-title">Permissions</span>
              </div>
              <div className="ld-card-icon-wrap">
                <IonIcon icon={timeOutline} />
              </div>
            </div>
            <div className="ld-card-body" style={{ flexWrap: "wrap", gap: "4px" }}>
              <div
                className="ld-card-value"
                style={{
                  display: "inline-flex",
                  alignItems: "baseline",
                  flexWrap: "wrap",
                  gap: "6px",
                  color: balances.perm.balance < 0 ? "#ef4444" : "#15803d",
                }}
              >
                <span style={{ color: balances.perm.balance < 0 ? "#ef4444" : "#15803d", fontWeight: 700 }}>
                  {balances.perm.balance} <span className="ld-card-unit">Min</span>
                </span>
                {balances.perm.otMin > 0 && (
                  <span
                    style={{
                      fontSize: "11.5px",
                      fontWeight: 700,
                      color: "#15803d",
                    }}
                    title="Eligible OT (< 60 mins) added to Permission"
                  >
                    +{balances.perm.otMin} OT Min
                  </span>
                )}
              </div>
              <span
                className="ld-card-subvalue"
                style={balances.perm.balance < 0 ? { color: "#ef4444", fontWeight: 600 } : undefined}
              >
                {balances.perm.balance < 0 ? "Deficit (Exceeded)" : "Remaining"}
              </span>
            </div>
            <div className="ld-card-footer">
              <div className="ld-footer-row">
                <span>Sessions</span>
                <span
                  className="ld-footer-highlight"
                  style={balances.perm.usedSessions >= balances.perm.maxSessions ? { color: "#ef4444" } : undefined}
                >
                  {balances.perm.usedSessions}/{balances.perm.maxSessions} ({balances.perm.used}m)
                </span>
              </div>
              <div className="ld-footer-row">
                <span>Grace</span>
                <span className="ld-footer-highlight">
                  {balances.grace.used}/{balances.grace.max} ({balances.grace.usedMins}m)
                </span>
              </div>
              {balances.grace.todayUsed && (
                <div className="ld-grace-badge">
                  <IonIcon icon={hourglassOutline} />
                  <span>Today's Grace ({balances.grace.todayMins}m)</span>
                </div>
              )}
            </div>
          </div>

          {/* Loss of Pay (LOP) */}
          <div className="ld-card lop">
            <div className="ld-card-header">
              <div className="ld-card-title-wrap">
                <span className="ld-card-title">Loss of Pay</span>
              </div>
              <div className="ld-card-icon-wrap">
                <IonIcon icon={closeCircle} />
              </div>
            </div>
            <div className="ld-card-body">
              <div className="ld-card-value">
                {balances.lop.used} <span className="ld-card-unit">Days</span>
              </div>
              <span className="ld-card-subvalue">Deductions</span>
            </div>
            <div className="ld-card-footer">
              <div className="ld-footer-row">
                <span>Policy</span>
                <span className="ld-footer-highlight" style={{ color: "var(--ld-lop-accent)" }}>
                  Unpaid
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Detailed Data Grid Table */}
        <div className="ld-table-card">
          <div className="ld-table-header">
            <div className="ld-table-title-sec">
              <h2 className="ld-table-title">
                {statusFilter === "LateComing" ? "Late Comings & Punch Audit" : "Leaves & Permissions History"}
              </h2>
              <span
                className="ld-table-count-chip"
                style={statusFilter === "LateComing" ? { background: "var(--ld-late-accent, #f59e0b)" } : {}}
              >
                {statusFilter === "LateComing"
                  ? `${lateLogs.length} Late Occasion${lateLogs.length === 1 ? "" : "s"}`
                  : `${rows.length} Total`}
              </span>
            </div>

            <div className="ld-table-toolbar">
              {/* Status Filter Pills with Late Coming */}
              <div className="ld-status-filter-pills">
                <button
                  className={`ld-status-tab ${statusFilter === "ALL" ? "active" : ""}`}
                  onClick={() => setStatusFilter("ALL")}
                >
                  All ({rows.length})
                </button>
                <button
                  className={`ld-status-tab ${statusFilter === "Approved" ? "active" : ""}`}
                  onClick={() => setStatusFilter("Approved")}
                >
                  Approved
                </button>
                <button
                  className={`ld-status-tab ${statusFilter === "Pending" ? "active" : ""}`}
                  onClick={() => setStatusFilter("Pending")}
                >
                  Pending
                </button>
                <button
                  className={`ld-status-tab ${statusFilter === "Rejected" ? "active" : ""}`}
                  onClick={() => setStatusFilter("Rejected")}
                >
                  Rejected
                </button>
                <button
                  className={`ld-status-tab ld-status-tab-late ${statusFilter === "LateComing" ? "active" : ""}`}
                  onClick={() => setStatusFilter("LateComing")}
                  title="View Late Comings & Timings"
                >
                  <IonIcon icon={hourglassOutline} style={{ marginRight: "3px", fontSize: "11px" }} />
                  Late Coming ({lateSummary.totalLateMins}m)
                </button>
              </div>

              {/* Instant Search Box */}
              <div className="ld-grid-search-box">
                <IonIcon icon={searchOutline} className="ld-grid-search-icon" />
                <input
                  type="text"
                  className="ld-grid-search-input"
                  placeholder="Filter logs..."
                  value={gridSearch}
                  onChange={(e) => setGridSearch(e.target.value)}
                />
                {gridSearch && (
                  <button className="ld-grid-search-clear" onClick={() => setGridSearch("")}>
                    <IonIcon icon={closeOutline} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="ld-loader-container">
              <IonSpinner name="crescent" color="primary" />
              <span>Fetching employee records...</span>
            </div>
          ) : statusFilter === "LateComing" ? (
            /* ── LATE COMINGS DATA VIEW ── */
            displayedLateRows.length > 0 ? (
              <div className="ld-table-responsive">
                <table className="ld-table">
                  <thead>
                    <tr>
                      <th>Date & Day</th>
                      <th>Punch Details (In / Lunch / Out)</th>
                      <th>Morning Delay</th>
                      <th>Lunch Delay</th>
                      <th>Total Late</th>
                      <th>Policy Category</th>
                      <th>Salary / Balance Impact</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedLateRows.map((r, idx) => {
                      const isGrace = (r.graceType || "").toLowerCase().includes("grace");
                      const isPerm = (r.graceType || "").toLowerCase().includes("perm");
                      const isLop = (r.graceType || "").toLowerCase().includes("lop") || r.lopMinutes > 0;

                      let statusClass = "ld-late-pill-default";
                      let impactText = "Regular punch";

                      if (isGrace) {
                        statusClass = "ld-late-pill-grace";
                        impactText = "Covered by Free Grace (0m deduction)";
                      } else if (isPerm) {
                        statusClass = "ld-late-pill-perm";
                        impactText = `Deducted from monthly P_Time balance (${r.totalLate}m)`;
                      } else if (isLop) {
                        statusClass = "ld-late-pill-lop";
                        // Strictly LOP-based: 1st LOP = No Slip, 2nd LOP and subsequent = Yellow Slip
                        const hasSlip = (r.lopOccasionNumber !== undefined && r.lopOccasionNumber >= 2) ||
                          Boolean(r.slip && String(r.slip).toLowerCase().includes("slip"));

                        impactText = hasSlip
                          ? `Converted to Loss of Pay (LOP) + Yellow Slip`
                          : `Converted to Loss of Pay (LOP)`;
                      }

                      return (
                        <tr key={r.id || idx}>
                          {/* Date & Day */}
                          <td>
                            <div className="ld-date-badge">
                              <IonIcon icon={calendarOutline} />
                              <span>{r.formattedDate}</span>
                            </div>
                          </td>

                          {/* Punch Details */}
                          <td>
                            <div className="ld-punch-badge-group">
                              {r.morningIn && (
                                <span className="ld-punch-chip in" title="Morning In Punch">
                                  In: {r.morningIn}
                                </span>
                              )}
                              {(r.lunchOut || r.lunchIn) && (
                                <span className="ld-punch-chip lunch" title="Lunch Break Window">
                                  Lunch: {r.lunchOut || "?"} → {r.lunchIn || "?"}
                                </span>
                              )}
                              {r.eveningOut && (
                                <span className="ld-punch-chip out" title="Evening Out Punch">
                                  Out: {r.eveningOut}
                                </span>
                              )}
                              {!r.morningIn && !r.lunchIn && !r.eveningOut && (
                                <span className="ld-punch-chip neutral">Logged</span>
                              )}
                            </div>
                          </td>

                          {/* Morning Delay */}
                          <td>
                            {r.morningLate > 0 ? (
                              <span className="ld-delay-tag morning">+{r.morningLate} min</span>
                            ) : (
                              <span className="ld-delay-tag on-time">On-time</span>
                            )}
                          </td>

                          {/* Lunch Delay */}
                          <td>
                            {r.lunchLate > 0 ? (
                              <span className="ld-delay-tag lunch">+{r.lunchLate} min</span>
                            ) : (
                              <span className="ld-delay-tag on-time">-</span>
                            )}
                          </td>

                          {/* Total Late */}
                          <td>
                            <span className="ld-late-total-pill">
                              {r.totalLate} Min{r.totalLate === 1 ? "" : "s"}
                            </span>
                          </td>

                          {/* Policy Category */}
                          <td>
                            <span className={`ld-pill ${statusClass}`}>
                              <span className="ld-pill-dot" />
                              {r.graceType || r.attendanceStatus || "Late"}
                            </span>
                          </td>

                          {/* Salary / Balance Impact */}
                          <td>
                            <div className="ld-impact-cell">
                              <span className="ld-impact-text">{impactText}</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="ld-empty-state">
                <div className="ld-empty-icon-wrap" style={{ background: "rgba(16, 185, 129, 0.1)", color: "#10b981" }}>
                  <IonIcon icon={checkmarkCircle} />
                </div>
                <h3 className="ld-empty-title">100% Punctual Record!</h3>
                <p className="ld-empty-text">
                  {gridSearch
                    ? "No late comings match your filter."
                    : `No late arrivals logged for ${selectedEmpName} in ${selectedMonth}.`}
                </p>
              </div>
            )
          ) : displayedRows.length > 0 ? (
            /* ── STANDARD LEAVES & PERMISSIONS VIEW ── */
            <div className="ld-table-responsive">
              <table className="ld-table">
                <thead>
                  <tr>
                    <th>Date(s)</th>
                    <th>Category / Type</th>
                    <th>Duration</th>
                    <th>Approval Status</th>
                    <th>Remarks / Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedRows.map((rowItem, idx) => {
                    const r = normalizeRow(rowItem);
                    if (!r) return null;

                    const pVal = parseInt(r.ptime, 10);
                    const durationText = (r.isPerm && !isNaN(pVal) && pVal > 0) ? `${pVal} Mins` : `${r.days} Day(s)`;

                    return (
                      <tr key={r.id || idx}>
                        {/* Date */}
                        <td>
                          <div className="ld-date-badge">
                            <IonIcon icon={calendarOutline} />
                            <span>{r.isSameDay ? r.from : `${r.from} to ${r.to}`}</span>
                          </div>
                        </td>

                        {/* Category */}
                        <td>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <span className={`ld-type-chip ${r.typeClass}`}>
                              {getCategoryTypeDisplay(r.typeDisp, r.leaveCategory) || "Leave"}
                            </span>
                            {r.slip && (
                              <span
                                className={`ld-slip-chip ${r.slip.toLowerCase().includes("yellow") ? "yellow" : "default"}`}
                                title={r.slip}
                              >
                                {r.slip}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Duration */}
                        <td>
                          <span className="ld-duration-pill">{durationText}</span>
                        </td>

                        {/* Status */}
                        <td>
                          <span className={`ld-pill ${r.statusClass}`}>
                            <span className="ld-pill-dot" />
                            {r.status}
                          </span>
                        </td>

                        {/* Remarks */}
                        <td>
                          <div className="ld-remarks-cell" title={r.remarks}>
                            {r.remarks || "-"}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ld-empty-state">
              <div className="ld-empty-icon-wrap">
                <IonIcon icon={layersOutline} />
              </div>
              <h3 className="ld-empty-title">No matching records found</h3>
              <p className="ld-empty-text">
                {gridSearch || statusFilter !== "ALL"
                  ? "Try resetting your search query or filter tab."
                  : `No leaves or permissions logged for ${selectedMonth}.`}
              </p>
            </div>
          )}
        </div>

        {/* Employee Dropdown Portal */}
        {isEmployeeDropdownOpen &&
          createPortal(
            <>
              <div
                className="ld-dropdown-outside-click-layer"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsEmployeeDropdownOpen(false);
                }}
              />
              <div
                className="ld-custom-dropdown"
                style={{
                  position: "absolute",
                  top: `${employeeDropdownPos.top}px`,
                  left: `${employeeDropdownPos.left}px`,
                  width: `${employeeDropdownPos.width}px`
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="ld-dropdown-search-sec">
                  <IonIcon icon={searchOutline} className="ld-dropdown-search-icon" />
                  <input
                    type="text"
                    className="ld-dropdown-pure-input"
                    placeholder="Search name or code..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    autoFocus
                  />
                  {searchTerm && (
                    <button className="ld-dropdown-clear-btn" onClick={() => setSearchTerm("")}>
                      <IonIcon icon={closeOutline} />
                    </button>
                  )}
                </div>
                <div className="ld-dropdown-body">
                  {filteredEmployees.map((emp) => {
                    const isSelected = selectedEmpCode === emp.id;
                    const cleanName = emp.name.includes("-") ? emp.name.split("-")[1].trim() : emp.name;
                    const initials = (cleanName.charAt(0) || "?").toUpperCase();
                    const gradIndex = parseInt(emp.id, 10) % 5 || 0;

                    return (
                      <div
                        key={emp.id}
                        className={`ld-dropdown-emp-item ${isSelected ? "selected" : ""}`}
                        onClick={() => {
                          setSelectedEmpCode(emp.id);
                          setSelectedEmpName(emp.name);
                          setIsEmployeeDropdownOpen(false);
                          setSearchTerm("");
                        }}
                      >
                        <div className={`ld-dr-avatar grad-${gradIndex}`}>
                          {emp.id === "0" ? <IonIcon icon={layersOutline} style={{ fontSize: "14px" }} /> : initials}
                        </div>
                        <div className="ld-dr-info">
                          <span className="ld-dr-name">{emp.name}</span>
                          <span className="ld-dr-code">ID: {emp.id}</span>
                        </div>
                        {isSelected && <IonIcon icon={checkmarkCircle} className="ld-dr-check" />}
                      </div>
                    );
                  })}
                  {filteredEmployees.length === 0 && (
                    <div className="ld-dr-no-results">No matches for "{searchTerm}"</div>
                  )}
                </div>
              </div>
            </>,
            document.body
          )}

        {/* Period Dropdown Portal */}
        {isPeriodDropdownOpen &&
          createPortal(
            <>
              <div
                className="ld-dropdown-outside-click-layer"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPeriodDropdownOpen(false);
                }}
              />
              <div
                className="ld-custom-dropdown"
                style={{
                  position: "absolute",
                  top: `${periodDropdownPos.top}px`,
                  left: `${periodDropdownPos.left}px`,
                  width: `${periodDropdownPos.width}px`
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="ld-dropdown-body">
                  {months.map((m, idx) => {
                    const isSelected = m === selectedMonth;
                    return (
                      <div
                        key={idx}
                        className={`ld-dropdown-item ${isSelected ? "selected" : ""}`}
                        onClick={() => {
                          setSelectedMonth(m);
                          setIsPeriodDropdownOpen(false);
                        }}
                      >
                        <span>{m}</span>
                        {isSelected && <IonIcon icon={checkmarkCircle} className="ld-dropdown-check" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>,
            document.body
          )}

        <IonToast
          isOpen={toastOpen}
          onDidDismiss={() => setToastOpen(false)}
          message={toastMsg}
          duration={2500}
          color={toastColor}
          position="top"
        />
      </IonContent>
    </IonPage>
  );
};

export default LeaveDashboard;

