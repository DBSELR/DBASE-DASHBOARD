import React, { useState, useEffect } from "react";
import {
  IonPage,
  IonContent,
  IonGrid,
  IonRow,
  IonCol,
  IonIcon,
  IonToast
} from "@ionic/react";
import {
  downloadOutline,
  closeOutline,
  documentTextOutline,
  arrowDownCircleOutline,
  arrowUpCircleOutline,
  filterOutline,
  checkmarkCircleOutline,
  listOutline,
  receiptOutline,
  walletOutline,
  chevronBackOutline,
  addOutline,
  trashOutline,
  printOutline,
  createOutline,
  pencilSharp
} from "ionicons/icons";
import { useHistory } from "react-router-dom";
import axios from "axios";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

import { API_BASE } from "../config";
import "./Invoices.css";

const getUser = () => JSON.parse(localStorage.getItem("user") || "{}");

type ToastType = "success" | "error" | "warning";
let toastListener: ((msg: string, type: ToastType) => void) | null = null;
const showToast = (msg: string, type: ToastType = "success") => {
  if (toastListener) toastListener(msg, type);
};

// Color mapping:
// Transport -> PURPLE (#7c3aed)
// Stationery / Part-B -> RED (#dc2626)
// Remaining all services -> BLUE (#0066cc)
const getCollegeColor = (college: string = "", description: string = "", index: number = 0, invoiceNo: string = "", workType: string = "", selectedBillType: string = "") => {
  const text = `${college || ""} ${description || ""}`.toUpperCase();
  const typeText = `${workType || ""} ${selectedBillType || ""}`.toUpperCase();

  // Transport is PURPLE
  if (
    typeText.includes("TRANSPORT") ||
    text.includes("TRANSPORT") ||
    text.includes("FREIGHT") ||
    text.includes("VEHICLE") ||
    /\bT\d{2}\b/.test(text)
  ) {
    return "#7c3aed"; // Purple
  }

  // Stationery / Part-B are RED
  if (
    typeText.includes("STATIONERY") ||
    typeText.includes("STATIONARY") ||
    text.includes("PART-B") ||
    text.includes("PART -B") ||
    text.includes("PART B") ||
    text.includes("STATIONERY") ||
    text.includes("STATIONARY") ||
    text.includes("OMR BOOKLET") ||
    text.includes("ANSWER BOOKLET")
  ) {
    return "#dc2626"; // Red
  }

  return "#0066cc"; // Blue for all remaining services
};

const formatDateForInput = (val: any) => {
  if (!val) return "";
  const str = String(val).trim();
  if (str === "null" || str === "undefined" || str === "N/A" || str === "") return "";

  if (str.includes("T")) {
    return str.split("T")[0];
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(str)) {
    const parts = str.split(/[-/]/);
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  try {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split("T")[0];
    }
  } catch (e) { }
  return "";
};

const FormLabel = ({ children, required }: { children: React.ReactNode; required?: boolean }) => (
  <label className="inv-form-label">
    {children} {required && <span className="req">*</span>}
  </label>
);

export interface BillTypeSummary {
  totalBills: number;
  totalPaid: number;
  balance: number;
}

const fetchActualAmount = async (bType: string): Promise<BillTypeSummary | null> => {
  if (!bType || bType === "Select Bill Type" || bType === "Select Type" || bType === "Software") {
    return null;
  }
  try {
    const [bRes, oRes] = await Promise.all([
      axios.get(`${API_BASE}Invoices/Load_InWardBills?BillType=${bType}`),
      axios.get(`${API_BASE}Invoices/Load_OutStandings?BillType=${bType}&Vendor=`)
    ]);
    const bills = bRes.data || [];
    const outstandings = oRes.data || [];
    const totalBills = Math.round(bills.reduce((sum: number, r: any) => sum + (Number(r[12]) || 0), 0));
    const totalPaid = Math.round(outstandings.reduce((sum: number, r: any) => sum + (Number(r[3]) || 0), 0));
    const balance = Math.round(totalBills - totalPaid);
    return { totalBills, totalPaid, balance };
  } catch (e) {
    console.error(e);
    return null;
  }
};

function numberToWords(num: number): string {
  if (!num || isNaN(num)) return "Zero";
  const a = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const inWords = (n: number): string => {
    let str = "";
    if (n > 19) {
      str += b[Math.floor(n / 10)] + (n % 10 !== 0 ? " " + a[n % 10] : "");
    } else {
      str += a[n];
    }
    return str;
  };

  let n = Math.floor(num);
  let crore = Math.floor(n / 10000000);
  n %= 10000000;
  let lakh = Math.floor(n / 100000);
  n %= 100000;
  let thousand = Math.floor(n / 1000);
  n %= 1000;
  let hundred = Math.floor(n / 100);
  let rem = n % 100;

  let res = "";
  if (crore > 0) res += inWords(crore) + " Crore ";
  if (lakh > 0) res += inWords(lakh) + " Lakh ";
  if (thousand > 0) res += inWords(thousand) + " Thousand ";
  if (hundred > 0) res += inWords(hundred) + " Hundred ";
  if (rem > 0) {
    if (res !== "") res += "And ";
    res += inWords(rem) + " ";
  }
  return res.trim();
}

const roundCurrency = (val: number) =>
  Math.round(((Number(val) || 0) + Number.EPSILON) * 100) / 100;

const isInvoiceSideHeading = (val: any) =>
  val === "SH" || val === "true" || val === "1" || val === true || val === 1;

const normalizeInvoiceNum = (val: any) => {
  if (val === null || val === undefined || String(val).trim() === "") return "0";
  const num = Number(val);
  return Number.isNaN(num) ? String(val).trim() : String(num);
};

const dedupeInvoiceRows = (rows: any[]) => {
  const validRows = (rows || []).filter(
    (r: any) => (r[7] && String(r[7]).trim() !== "") || r[9] || r[10] || r[11] || r[6]
  );
  const seen = new Set<string>();
  let currentSideHeading = "";

  return validRows.filter((r: any) => {
    const isSH = isInvoiceSideHeading(r[8]);
    const sno = String(r[6] || "").trim();
    const desc = String(r[7] || "").trim();
    if (isSH) {
      currentSideHeading = desc;
    }
    const key = [
      isSH ? "SH" : currentSideHeading,
      sno,
      desc,
      normalizeInvoiceNum(r[9]),
      normalizeInvoiceNum(r[10]),
      normalizeInvoiceNum(r[11])
    ].join("||");

    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const generateInvoicePDF = (
  invNo: string,
  finYr: string,
  clientName: string,
  invoiceWork: string,
  invoiceType: string,
  rawData: any[],
  fallbackDate: string = ""
) => {
  const rows = rawData || [];
  const firstRow = rows[0] || [];

  const invoiceNo = invNo || firstRow[2] || "";
  const financialYear = finYr || firstRow[22] || "";
  const rawDate = firstRow[18] || firstRow[25] || fallbackDate || "";
  let invoiceDate = "";
  if (rawDate) {
    if (String(rawDate).includes("-") && String(rawDate).length === 10 && String(rawDate).indexOf("-") === 2) {
      invoiceDate = String(rawDate).replace(/-/g, "/");
    } else {
      const d = new Date(rawDate);
      if (!isNaN(d.getTime())) {
        const day = String(d.getDate()).padStart(2, "0");
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const year = d.getFullYear();
        invoiceDate = `${day}/${month}/${year}`;
      } else {
        invoiceDate = String(rawDate);
      }
    }
  }
  const toAddr = firstRow[21] || firstRow[19] || "";
  const refNo = firstRow[24] || (firstRow[23] !== "true" && firstRow[23] !== "false" ? firstRow[23] : "") || "";

  const totalAmount = Number(firstRow[12]) || 0;
  const cgstP = Number(firstRow[13]) || 0;
  const cgstAmount = Number(firstRow[14]) || 0;
  const sgstP = Number(firstRow[15]) || 0;
  const sgstAmount = Number(firstRow[16]) || 0;
  const grandTotal = Number(firstRow[17]) || (totalAmount + cgstAmount + sgstAmount);

  const doc = new jsPDF({ orientation: "p", unit: "mm", format: "a4" });

  // 1. Header Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("SERVICE BILL", 105, 18, { align: "center" });
  const textWidth = doc.getTextWidth("SERVICE BILL");
  doc.setLineWidth(0.4);
  doc.line(105 - textWidth / 2, 19, 105 + textWidth / 2, 19);

  doc.setFontSize(10);
  doc.text("ORIGINAL COPY", 105, 25, { align: "center" });

  // 2. Header Meta
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text(`INVOICE NUMBER : ${invoiceNo}/${financialYear}`, 14, 34);
  doc.text("PAN : AAICD1854G", 196, 34, { align: "right" });
  doc.text(`DATE :${invoiceDate}`, 196, 39, { align: "right" });

  // 3. To Address
  const addrParts = toAddr.split("&").map((l: string) => l.trim()).filter(Boolean);
  let curY = 44;
  addrParts.forEach((l: string) => {
    doc.text(l, 14, curY);
    curY += 4.5;
  });

  // 4. Ref No
  curY += 1;
  doc.text(`Ref.No.: ${refNo}`, 14, curY);
  curY += 3;

  // 5. Table Data
  const rawValidRows = rows.filter((r: any) => (r[7] && String(r[7]).trim() !== "") || r[9] || r[10] || r[11] || r[6]);
  const validRows = dedupeInvoiceRows(rows);
  const hadDuplicates = validRows.length < rawValidRows.length;
  const effectiveTotalAmount = hadDuplicates
    ? validRows.reduce((sum: number, r: any) => sum + (isInvoiceSideHeading(r[8]) ? 0 : (Number(r[11]) || 0)), 0)
    : totalAmount;
  const effectiveCgstAmount = hadDuplicates ? (effectiveTotalAmount * cgstP) / 100 : cgstAmount;
  const effectiveSgstAmount = hadDuplicates ? (effectiveTotalAmount * sgstP) / 100 : sgstAmount;
  const effectiveGrandTotal = hadDuplicates
    ? effectiveTotalAmount + effectiveCgstAmount + effectiveSgstAmount
    : grandTotal;

  const tableBody: any[] = validRows.map((r: any) => {
    const isSH = isInvoiceSideHeading(r[8]);
    return [
      { content: isSH ? "" : (r[6] || ""), styles: { fontStyle: isSH ? "bold" : "normal", halign: "center" } },
      { content: r[7] || "", styles: { fontStyle: isSH ? "bold" : "normal" } },
      { content: isSH ? "" : (r[9] ? String(r[9]) : ""), styles: { halign: "center" } },
      { content: isSH ? "" : (r[10] ? Number(r[10]).toString() : ""), styles: { halign: "center" } },
      { content: isSH ? "" : (r[11] ? Number(r[11]).toFixed(2) : ""), styles: { halign: "right", fontStyle: "bold" } }
    ];
  });

  // Add Totals Rows
  tableBody.push([
    { content: "TOTAL AMOUNT", colSpan: 4, styles: { halign: "right", fontStyle: "bold" } },
    { content: effectiveTotalAmount.toFixed(2), styles: { halign: "right", fontStyle: "bold" } }
  ]);
  tableBody.push([
    { content: `CGST (${cgstP}%)`, colSpan: 4, styles: { halign: "right", fontStyle: "bold" } },
    { content: effectiveCgstAmount.toFixed(2), styles: { halign: "right" } }
  ]);
  tableBody.push([
    { content: `SGST ( ${sgstP}%)`, colSpan: 4, styles: { halign: "right", fontStyle: "bold" } },
    { content: effectiveSgstAmount.toFixed(2), styles: { halign: "right" } }
  ]);

  const wordsText = `Amount In Words : Rupees (in words) ${numberToWords(effectiveGrandTotal)} Only.`;
  tableBody.push([
    { content: wordsText, colSpan: 4, styles: { halign: "left", fontStyle: "italic" } },
    { content: effectiveGrandTotal.toFixed(2), styles: { halign: "right", fontStyle: "bold" } }
  ]);

  autoTable(doc, {
    startY: curY,
    head: [["SNo.", "DESCRIPTION OF THE WORK", "NO'S", "PER\nCANDIDATE\nin Rs.", "AMOUNT (Rs.)"]],
    body: tableBody,
    theme: "plain",
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      textColor: [0, 0, 0],
      font: "helvetica"
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      halign: "center",
      valign: "middle",
      lineColor: [0, 0, 0],
      lineWidth: 0.3
    },
    columnStyles: {
      0: { cellWidth: 12, halign: "center" },
      1: { cellWidth: 104, halign: "left" },
      2: { cellWidth: 20, halign: "center" },
      3: { cellWidth: 26, halign: "center" },
      4: { cellWidth: 24, halign: "right" }
    },
    margin: { left: 14, right: 14 }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 200;

  // 6. Footer
  const footerY = Math.max(finalY + 8, 235);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("For  D BASE SOLUTIONS Pvt.Ltd.", 196, footerY, { align: "right" });

  doc.setFont("helvetica", "bolditalic");
  doc.setFontSize(9);
  doc.text("Receiver's Signature", 30, footerY + 28);
  doc.text("Authorised Signature", 180, footerY + 28, { align: "right" });

  doc.save(`Invoice_${clientName}_${invoiceNo}_${financialYear}.pdf`);
};

const generateAbstractPDF = (
  sno: string,
  clientName: string,
  yr: string,
  rawData: any[]
) => {
  const rows = rawData || [];
  const firstRow = rows[0] || [];

  const abstractNo = firstRow[1] || sno || "";
  const financialYear = firstRow[2] || yr || "";
  const client = firstRow[5] || clientName || "";
  const rawDate = firstRow[4] || "";
  let abstractDate = "";
  if (rawDate) {
    if (String(rawDate).includes("-") && String(rawDate).length === 10 && String(rawDate).indexOf("-") === 2) {
      abstractDate = String(rawDate).replace(/-/g, "/");
    } else {
      const d = new Date(rawDate);
      if (!isNaN(d.getTime())) {
        const day = String(d.getDate()).padStart(2, "0");
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const year = d.getFullYear();
        abstractDate = `${day}/${month}/${year}`;
      } else {
        abstractDate = String(rawDate);
      }
    }
  }

  const toAddr = firstRow[7] || "";
  const subject = firstRow[8] || "";
  const refNo = firstRow[9] || "";

  const doc = new jsPDF({ orientation: "p", unit: "mm", format: "a4" });

  // 1. Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("OUTWARD ABSTRACT", 105, 18, { align: "center" });
  const textWidth = doc.getTextWidth("OUTWARD ABSTRACT");
  doc.setLineWidth(0.4);
  doc.line(105 - textWidth / 2, 19, 105 + textWidth / 2, 19);

  // 2. Meta
  doc.setFontSize(9);
  doc.text(`ABSTRACT NO : ${abstractNo}/${financialYear}`, 14, 32);
  doc.text("PAN : AAICD1854G", 196, 32, { align: "right" });
  doc.text(`DATE :${abstractDate}`, 196, 37, { align: "right" });

  // 3. To Address
  const addrParts = toAddr.split(/[\n&]/).map((l: string) => l.trim()).filter(Boolean);
  let curY = 42;
  addrParts.forEach((l: string) => {
    doc.text(l, 14, curY);
    curY += 4.5;
  });

  // 4. Ref No
  if (refNo) {
    curY += 1;
    doc.text(`Ref.No.: ${refNo}`, 14, curY);
    curY += 5;
  }

  // 5. Subject
  if (subject) {
    doc.setFont("helvetica", "bold");
    doc.text("Sub: ", 14, curY);
    doc.setFont("helvetica", "normal");
    const subLines = doc.splitTextToSize(subject, 160);
    doc.text(subLines, 24, curY);
    curY += subLines.length * 4.5 + 3;
  }

  // 6. Table
  let total = 0;
  const tableBody: any[] = rows.map((r: any, i: number) => {
    const amt = Number(r[12]) || 0;
    total += amt;
    return [
      { content: String(i + 1), styles: { halign: "center" } },
      { content: r[11] || "", styles: { halign: "center", fontStyle: "bold" } },
      { content: r[10] || "", styles: { halign: "center" } },
      { content: amt.toFixed(2), styles: { halign: "right", fontStyle: "bold" } }
    ];
  });

  tableBody.push([
    { content: "TOTAL AMOUNT", colSpan: 3, styles: { halign: "right", fontStyle: "bold" } },
    { content: total.toFixed(2), styles: { halign: "right", fontStyle: "bold" } }
  ]);

  tableBody.push([
    { content: `Amount In Words : Rupees (in words) ${numberToWords(total)} Only.`, colSpan: 3, styles: { halign: "left", fontStyle: "italic" } },
    { content: total.toFixed(2), styles: { halign: "right", fontStyle: "bold" } }
  ]);

  autoTable(doc, {
    startY: curY,
    head: [["S.No", "Invoice No", "Invoice Date", "Amount (Rs.)"]],
    body: tableBody,
    theme: "plain",
    styles: { fontSize: 9, cellPadding: 3, lineColor: [0, 0, 0], lineWidth: 0.25, textColor: [0, 0, 0], font: "helvetica" },
    headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: "bold", halign: "center", valign: "middle", lineColor: [0, 0, 0], lineWidth: 0.3 },
    columnStyles: {
      0: { cellWidth: 15, halign: "center" },
      1: { cellWidth: 60, halign: "center" },
      2: { cellWidth: 50, halign: "center" },
      3: { cellWidth: 57, halign: "right" }
    },
    margin: { left: 14, right: 14 }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 200;

  // 7. Footer
  const footerY = Math.max(finalY + 8, 235);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("For  D BASE SOLUTIONS Pvt.Ltd.", 196, footerY, { align: "right" });

  doc.setFont("helvetica", "bolditalic");
  doc.setFontSize(9);
  doc.text("Receiver's Signature", 30, footerY + 28);
  doc.text("Authorised Signature", 180, footerY + 28, { align: "right" });

  doc.save(`Abstract_${client}_${abstractNo}_${financialYear}.pdf`);
};

const ALLOWED_INVOICE_DESIGNATIONS = [
  "senior operations manager",
  "in-charge f&a",
  "incharge f&a",
  "maintenance in-charge",
  "maintenance incharge",
  "accountant"
];

const Invoices: React.FC = () => {
  const [mainTab, setMainTab] = useState("tracking");
  const [toastMessage, setToastMessage] = useState("");
  const [toastColor, setToastColor] = useState<"success" | "danger" | "warning">("success");
  const history = useHistory();

  useEffect(() => {
    toastListener = (msg: string, type: ToastType) => {
      setToastColor(type === "error" ? "danger" : type === "warning" ? "warning" : "success");
      setToastMessage(msg);
    };
    return () => {
      toastListener = null;
    };
  }, []);
  const user = getUser();
  const userDesignation = String(user?.designation || user?.Designation || "").trim().toLowerCase();
  const isAuthorized = ALLOWED_INVOICE_DESIGNATIONS.includes(userDesignation);

  if (!isAuthorized) {
    return (
      <IonPage>
        <IonContent>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "center",
              height: "80vh",
              textAlign: "center",
              padding: "0 16px"
            }}
          >
            <h2 style={{ fontSize: "28px", marginBottom: "10px", color: "#4d7c4f", fontWeight: 700 }}>
              Access Denied
            </h2>
            <h5 style={{ fontSize: "18px", margin: "0 0 10px", color: "#4d7c4f", fontWeight: 600 }}>
              You don’t have permission to access the Invoice Management module.
            </h5>
            <p style={{ fontSize: "16px", margin: "4px 0", color: "#444" }}>
              Please contact the IT Administrator.
            </p>
          </div>
        </IonContent>
      </IonPage>
    );
  }

  return (
    <IonPage>
      <IonContent className="inv-page-content inv-flat-mode">
        <div className="inv-flat-shell">
          {/* Hero Header */}
          <div className="inv-hero-header">
            <div className="inv-header-left">
              <button
                type="button"
                className="inv-back-btn"
                onClick={() => history.goBack()}
                title="Back"
              >
                <IonIcon icon={chevronBackOutline} />
              </button>
              <div>
                <h1 className="inv-header-title">Invoice Management</h1>
                <p className="inv-header-subtitle">
                  <span className="inv-pulse-dot" />
                  FINANCIAL INWARD, OUTWARD &amp; STATUS TRACKING HUB
                </p>
              </div>
            </div>
            <div className="inv-header-badge">
              <IonIcon icon={documentTextOutline} />
              <span>
                {mainTab === "tracking"
                  ? "TRACKING MODE"
                  : mainTab === "inward"
                    ? "INWARD MODE"
                    : "OUTWARD MODE"}
              </span>
            </div>
          </div>

          {/* Main Tabs */}
          <div className="inv-main-tabs-container">
            <button
              type="button"
              className={`inv-main-tab-btn ${mainTab === "tracking" ? "active" : ""}`}
              onClick={() => setMainTab("tracking")}
            >
              <IonIcon icon={documentTextOutline} className="inv-tab-icon" />
              <span>Invoice Tracking</span>
            </button>
            <button
              type="button"
              className={`inv-main-tab-btn ${mainTab === "inward" ? "active" : ""}`}
              onClick={() => setMainTab("inward")}
            >
              <IonIcon icon={arrowDownCircleOutline} className="inv-tab-icon" />
              <span>Inward Invoices</span>
            </button>
            <button
              type="button"
              className={`inv-main-tab-btn ${mainTab === "outward" ? "active" : ""}`}
              onClick={() => setMainTab("outward")}
            >
              <IonIcon icon={arrowUpCircleOutline} className="inv-tab-icon" />
              <span>Outward Invoices</span>
            </button>
          </div>

          {/* Tab Content */}
          <div className="inv-flat-body">
            {mainTab === "tracking" && <TrackingTab />}
            {mainTab === "inward" && <InwardTab />}
            {mainTab === "outward" && <OutwardTab />}
          </div>
        </div>

        <IonToast
          isOpen={!!toastMessage}
          message={toastMessage}
          color={toastColor}
          duration={2000}
          onDidDismiss={() => setToastMessage("")}
        />
      </IonContent>
    </IonPage>
  );
};

// ==========================================
// TRACKING TAB
// ==========================================
const TrackingTab = () => {
  const [finYrs, setFinYrs] = useState<string[]>([]);
  const [finYr, setFinYr] = useState("");
  const [billType, setBillType] = useState("Select Bill Type");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [actualAmount, setActualAmount] = useState<BillTypeSummary | null>(null);

  const [abstractData, setAbstractData] = useState<any[]>([]);
  const [billsDetails, setBillsDetails] = useState<any[]>([]);
  const [selectedFilter, setSelectedFilter] = useState<{ client: string; status: string } | null>(null);

  const billTypes = ["Select Bill Type", "Service", "Software", "Stationery", "Transport", "Miscellaneous"];

  useEffect(() => {
    axios.get(`${API_BASE}Invoices/Load_FinYr`).then(res => {
      if (res.data && res.data.length > 0) {
        const years = res.data.map((item: any) => item[0] || item);
        setFinYrs(years);
        setFinYr(years[0]);
      }
    }).catch(console.error);
  }, []);

  useEffect(() => {
    setSelectedFilter(null);
  }, [finYr, billType]);

  useEffect(() => {
    if (billType && billType !== "Select Bill Type") {
      fetchActualAmount(billType).then(setActualAmount);
    } else {
      setActualAmount(null);
    }
  }, [billType]);

  useEffect(() => {
    if (finYr) {
      if (billType === "Miscellaneous") {
        setAbstractData([]);
        return;
      }
      axios.get(`${API_BASE}Invoices/LoadInvoiceStatusAbstract?FinYr=${finYr}&gWorkMode=${billType}`)
        .then(res => setAbstractData(res.data))
        .catch(console.error);
    }
  }, [finYr, billType]);

  useEffect(() => {
    if (finYr) {
      const clientParam = selectedFilter ? (selectedFilter.client.trim() === "TOTAL" ? "ALL" : selectedFilter.client.trim()) : "ALL";
      const statusParam = selectedFilter ? selectedFilter.status : "ALL";
      const workTypeParam = billType === "Miscellaneous" ? "Select Bill Type" : billType;

      axios.get(`${API_BASE}Invoices/LoadInvoiceBillsDetails?client=${clientParam}&FinYr=${finYr}&workType=${workTypeParam}&gInv_Status=${statusParam}`)
        .then(res => setBillsDetails(res.data))
        .catch(err => {
          console.error(err);
          setBillsDetails([]);
        });
    }
  }, [finYr, billType, selectedFilter]);

  const handleDownload = () => {
    const header = ['Category', 'Raised', 'Inprogress', 'Settled'];
    const rows = abstractData.map(row => [
      row[0] ?? '',
      row[1] ?? '',
      row[2] ?? '',
      row[3] ?? ''
    ]);
    const csvContent = [header, ...rows].map(e => e.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const fileName = `InvoiceStatus_${finYr || 'All'}_${billType.replace(/\s+/g, '') || 'All'}.csv`;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const isSelected = (client: string, status: string) => {
    return selectedFilter !== null && selectedFilter.client.trim() === client.trim() && selectedFilter.status === status;
  };

  return (
    <div className="inv-trk-shell">
      {/* Filters Bar */}
      <div className="inv-trk-filter-bar">
        <div className={`inv-trk-field ${finYr ? "has-val" : ""}`}>
          <label className="inv-trk-floating-label">
            Fin. Year<span className="req">*</span>
          </label>
          <select className="inv-trk-control" value={finYr} onChange={e => setFinYr(e.target.value)}>
            {finYrs.map((yr, i) => <option key={i} value={yr}>{yr}</option>)}
          </select>
        </div>

        <div className={`inv-trk-field ${billType && billType !== "Select Bill Type" ? "has-val" : ""}`}>
          <label className="inv-trk-floating-label">
            Bill Type<span className="req">*</span>
          </label>
          <select className="inv-trk-control" value={billType} onChange={e => setBillType(e.target.value)}>
            {billTypes.map((bt, i) => <option key={i} value={bt}>{bt}</option>)}
          </select>
          {billType && billType !== "Select Bill Type" && actualAmount !== null && (
            <div className="inv-actual-amount-text">
              {billType} Amount - ₹ {actualAmount.balance.toLocaleString('en-IN')}
            </div>
          )}
        </div>

        <div className={`inv-trk-field ${fromDate ? "has-val" : ""}`}>
          <label className="inv-trk-floating-label">
            Inv. Date From<span className="req">*</span>
          </label>
          <input
            type={fromDate ? "date" : "text"}
            placeholder="Inv. Date From*"
            onFocus={e => (e.currentTarget.type = "date")}
            onBlur={e => { if (!e.currentTarget.value) e.currentTarget.type = "text"; }}
            className="inv-trk-control"
            value={fromDate}
            onChange={e => setFromDate(e.target.value)}
          />
        </div>

        <div className={`inv-trk-field ${toDate ? "has-val" : ""}`}>
          <label className="inv-trk-floating-label">
            Inv. Date To<span className="req">*</span>
          </label>
          <input
            type={toDate ? "date" : "text"}
            placeholder="Inv. Date To*"
            onFocus={e => (e.currentTarget.type = "date")}
            onBlur={e => { if (!e.currentTarget.value) e.currentTarget.type = "text"; }}
            className="inv-trk-control"
            value={toDate}
            onChange={e => setToDate(e.target.value)}
          />
        </div>

        <div className="inv-trk-download-wrap">
          <button
            type="button"
            className="inv-trk-download-btn"
            onClick={handleDownload}
          >
            DOWNLOAD
          </button>
        </div>
      </div>

      {/* Split Grid: Left Abstract Cards + Right Invoice Details Cards */}
      <div className="inv-trk-split">
        {/* Left Column: Abstract Summary Cards */}
        <div className="inv-trk-col">
          <div className="inv-trk-col-header inv-trk-abstract-header">
            <span>RAISED</span>
            <span>INPROGRESS</span>
            <span>SETTLED</span>
          </div>

          <div className="inv-trk-scroll-list inv-scrollable">
            {abstractData.map((row, i) => (
              <div key={i} className="inv-trk-abstract-card">
                <div className="inv-trk-card-tag">{row[0]}</div>
                <div className="inv-trk-abstract-vals">
                  <div
                    className={`inv-trk-val-cell ${isSelected(row[0], 'RAISED') ? 'selected' : ''}`}
                    onClick={() => row[2] && setSelectedFilter({ client: row[0], status: 'RAISED' })}
                    title={row[2] ? `Click to view Raised invoices for ${row[0]}` : undefined}
                  >
                    {row[2] ? <span className="inv-trk-val-link">{row[2]}</span> : null}
                  </div>
                  <div
                    className={`inv-trk-val-cell ${isSelected(row[0], 'INPROGRESS') ? 'selected' : ''}`}
                    onClick={() => row[1] && setSelectedFilter({ client: row[0], status: 'INPROGRESS' })}
                    title={row[1] ? `Click to view Inprogress invoices for ${row[0]}` : undefined}
                  >
                    {row[1] ? <span className="inv-trk-val-link">{row[1]}</span> : null}
                  </div>
                  <div
                    className={`inv-trk-val-cell ${isSelected(row[0], 'SETTLED') ? 'selected' : ''}`}
                    onClick={() => row[3] && setSelectedFilter({ client: row[0], status: 'SETTLED' })}
                    title={row[3] ? `Click to view Settled invoices for ${row[0]}` : undefined}
                  >
                    {row[3] ? <span className="inv-trk-val-link">{row[3]}</span> : null}
                  </div>
                </div>
              </div>
            ))}
            {abstractData.length === 0 && (
              <div className="inv-trk-empty">
                No abstract data available for selected year
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Invoice Details Cards */}
        <div className="inv-trk-col">
          <div className="inv-trk-col-header inv-trk-details-header">
            <span>INVOICE DETAILS</span>
            {selectedFilter && (
              <span className="inv-trk-filter-pill">
                <span>{selectedFilter.status} &bull; {selectedFilter.client}</span>
                <button
                  type="button"
                  onClick={() => setSelectedFilter(null)}
                  className="inv-trk-filter-clear"
                  title="Clear Filter"
                >
                  <IonIcon icon={closeOutline} />
                </button>
              </span>
            )}
          </div>

          <div className="inv-trk-scroll-list inv-scrollable">
            {billsDetails.map((bill, i) => {
              const itemColor = getCollegeColor(bill[1], bill[7], i, bill[2], bill[3], billType);
              const submitVal = formatDateForInput(bill[5]);
              const settleVal = formatDateForInput(bill[6]);
              return (
                <div key={i} className="inv-trk-detail-card">
                  <div className="inv-trk-card-tag">
                    {bill[2]} -- {bill[0]} -- {bill[4]}/-
                  </div>
                  <div className="inv-trk-detail-desc" style={{ color: itemColor }}>
                    {bill[1]} -- {bill[7]}
                  </div>
                  <div className="inv-trk-date-row">
                    <div className="inv-trk-date-box">
                      <input
                        type={submitVal ? "date" : "text"}
                        placeholder="Submit Date"
                        onFocus={e => (e.currentTarget.type = "date")}
                        onBlur={e => { if (!e.currentTarget.value) e.currentTarget.type = "text"; }}
                        className="inv-trk-date-input"
                        value={submitVal}
                        onChange={(e) => {
                          const updated = [...billsDetails];
                          updated[i][5] = e.target.value;
                          setBillsDetails(updated);
                        }}
                      />
                      {submitVal && (
                        <button
                          type="button"
                          className="inv-trk-date-clear"
                          title="Clear Submit Date"
                          onClick={() => {
                            const updated = [...billsDetails];
                            updated[i][5] = "";
                            setBillsDetails(updated);
                          }}
                        >
                          <IonIcon icon={closeOutline} />
                        </button>
                      )}
                    </div>
                    <div className="inv-trk-date-box">
                      <input
                        type={settleVal ? "date" : "text"}
                        placeholder="Settle Date"
                        onFocus={e => (e.currentTarget.type = "date")}
                        onBlur={e => { if (!e.currentTarget.value) e.currentTarget.type = "text"; }}
                        className="inv-trk-date-input"
                        value={settleVal}
                        onChange={(e) => {
                          const updated = [...billsDetails];
                          updated[i][6] = e.target.value;
                          setBillsDetails(updated);
                        }}
                      />
                      {settleVal && (
                        <button
                          type="button"
                          className="inv-trk-date-clear"
                          title="Clear Settle Date"
                          onClick={() => {
                            const updated = [...billsDetails];
                            updated[i][6] = "";
                            setBillsDetails(updated);
                          }}
                        >
                          <IonIcon icon={closeOutline} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {billsDetails.length === 0 && (
              <div className="inv-trk-empty">
                <IonIcon icon={receiptOutline} style={{ fontSize: "32px", marginBottom: "6px", opacity: 0.5 }} />
                <p style={{ margin: 0, fontSize: "13.5px", fontWeight: 500 }}>No invoice records found for current criteria</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ==========================================
// INWARD TAB
// ==========================================
const InwardTab = () => {
  const [subTab, setSubTab] = useState("entry");

  return (
    <div className="inv-inw-shell">
      <div className="inv-flat-subtabs">
        <button
          type="button"
          className={`inv-flat-subtab ${subTab === "entry" ? "active" : ""}`}
          onClick={() => setSubTab("entry")}
        >
          Inward Entry
        </button>
        <button
          type="button"
          className={`inv-flat-subtab ${subTab === "payment" ? "active" : ""}`}
          onClick={() => setSubTab("payment")}
        >
          Inward Payment
        </button>
      </div>

      <div className="inv-inw-body">
        {subTab === "entry" && <InwardEntry />}
        {subTab === "payment" && <InwardPayment />}
      </div>
    </div>
  );
};

const InwardEntry = () => {
  const [billType, setBillType] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [vendor, setVendor] = useState("");
  const [client, setClient] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState<number>(0);
  const [cgst, setCgst] = useState<number>(0);
  const [sgst, setSgst] = useState<number>(0);
  const [igst, setIgst] = useState<number>(0);
  const [actualAmount, setActualAmount] = useState<BillTypeSummary | null>(null);

  const [cid, setCid] = useState("");
  const [ident, setIdent] = useState("");
  const [billStatus, setBillStatus] = useState("");
  const [inwardRefNo, setInwardRefNo] = useState("");

  const [vendors, setVendors] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [inwardBills, setInwardBills] = useState<any[]>([]);

  const billTypes = ["Service", "Stationery", "Transport", "Miscellaneous"];

  const handleRowClick = (b: any[]) => {
    // Populate Inward Reference Number (e.g. T09/2025-26, T11/2026-27, etc.) into the Invoice No field
    setInwardRefNo(b[2] || "");
    setInvoiceNo(b[2] || "");
    setBillType(b[1] || "");
    if (b.length > 14) setCid(b[14] || "");
    if (b[4]) setInvoiceDate(b[4].split('T')[0]);
    setVendor(b[5] || "");
    setDescription(b[6] || "");
    setCgst(Number(b[7]) || 0);
    setSgst(Number(b[8]) || 0);
    setIgst(Number(b[9]) || 0);
    setAmount(Number(b[11]) || 0);
    setBillStatus(b[17] || "");
    setIdent(String(b[0] || "0"));
    setClient(b[20] || "");
  };

  useEffect(() => {
    axios.get(`${API_BASE}Invoices/Load_Invoice_Client`).then(res => setClients(res.data)).catch(console.error);
  }, []);

  useEffect(() => {
    if (billType) {
      axios.get(`${API_BASE}Invoices/Load_Vendor_Select?_VendorType=${billType}`)
        .then(res => setVendors(res.data)).catch(console.error);
    }
    loadInwardBills();
  }, [billType]);

  useEffect(() => {
    if (billType && billType !== "Select Type") {
      fetchActualAmount(billType).then(setActualAmount);
    } else {
      setActualAmount(null);
    }
  }, [billType]);

  const loadInwardBills = () => {
    if (billType) {
      axios.get(`${API_BASE}Invoices/Load_InWardBills?BillType=${billType}`)
        .then(res => setInwardBills(res.data || [])).catch(console.error);
    } else {
      Promise.all([
        axios.get(`${API_BASE}Invoices/Load_InWardBills?BillType=Stationery`),
        axios.get(`${API_BASE}Invoices/Load_InWardBills?BillType=Transport`)
      ]).then(([res1, res2]) => {
        const combined = [...(res1.data || []), ...(res2.data || [])];
        combined.sort((a: any, b: any) => {
          const numA = parseInt(a[3]) || 0;
          const numB = parseInt(b[3]) || 0;
          return numB - numA;
        });
        setInwardBills(combined);
      }).catch(console.error);
    }
  };

  const handleSave = () => {
    const formattedInvoiceDate = /^\d{4}-\d{2}-\d{2}$/.test(String(invoiceDate || "").trim())
      ? String(invoiceDate).trim().split("-").reverse().join("-")
      : String(invoiceDate || "");

    const payload = {
      _BillType: String(billType || ""),
      _InWardRefNo: String(inwardRefNo || ""),
      _InvoiceNo: String(invoiceNo || ""),
      _InvoiceDt: formattedInvoiceDate,
      _Vendor: String(vendor || ""),
      _Description: String(description || ""),
      _CGST: String(cgst ?? 0),
      _SGST: String(sgst ?? 0),
      _IGST: String(igst ?? 0),
      _VendorForClient: String(client || ""),
      _Amount: String(amount ?? 0),
      _TotalAmount: String((amount || 0) + (cgst || 0) + (sgst || 0) + (igst || 0)),
      _CID: String(cid || ""),
      _BillStatus: String(billStatus || "TO BE SUBMIT"),
      _Ident: String(ident || "0")
    };
    axios.post(`${API_BASE}Invoices/Save_InWardBill`, payload)
      .then(() => {
        showToast("Saved successfully!", "success");
        clearForm();
        loadInwardBills();
      })
      .catch(err => {
        console.error(err);
        const respData = err?.response?.data;
        const detail =
          respData?.errors
            ? JSON.stringify(respData.errors)
            : respData?.title ||
            respData?.message ||
            (typeof respData === "string" ? respData : respData ? JSON.stringify(respData) : "") ||
            err?.message ||
            "";
        showToast(detail ? `Failed to save inward bill: ${detail}` : "Failed to save inward bill.", "error");
      });
  };

  const clearForm = () => {
    setBillType("");
    setInvoiceNo("");
    setInvoiceDate("");
    setVendor("");
    setClient("");
    setDescription("");
    setAmount(0);
    setCgst(0);
    setSgst(0);
    setIgst(0);
    setCid("");
    setIdent("");
    setBillStatus("");
    setInwardRefNo("");
    setActualAmount(null);
  };

  const totalVal = amount + cgst + sgst + igst;

  return (
    <div className="inv-inw-entry-wrap inv-inw-entry-only">
      {/* Row 1: Bill Type, Invoice No, Invoice Date, Vendor, For Client */}
      <div className="inv-inw-row1">
        <div className={`inv-inw-field ${billType ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Bill Type*</label>
          <select className="inv-inw-control" value={billType} onChange={e => setBillType(e.target.value)}>
            <option value="">Bill Type*</option>
            {billTypes.map((b, i) => <option key={i} value={b}>{b}</option>)}
          </select>
          {billType && actualAmount !== null && (
            <div className="inv-actual-amount-text">
              Balance Due: ₹ {actualAmount.balance.toLocaleString('en-IN')}
            </div>
          )}
        </div>

        <div className={`inv-inw-field ${invoiceNo ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Invoice No*</label>
          <input
            type="text"
            placeholder="Invoice No*"
            className="inv-inw-control"
            value={invoiceNo}
            onChange={e => setInvoiceNo(e.target.value)}
          />
        </div>

        <div className={`inv-inw-field ${invoiceDate ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Invoice Date*</label>
          <input
            type={invoiceDate ? "date" : "text"}
            placeholder="Invoice Date*"
            onFocus={e => (e.currentTarget.type = "date")}
            onBlur={e => { if (!e.currentTarget.value) e.currentTarget.type = "text"; }}
            className="inv-inw-control"
            value={invoiceDate}
            onChange={e => setInvoiceDate(e.target.value)}
          />
          <div className="inv-inw-date-hint">MM/DD/YYYY</div>
        </div>

        <div className={`inv-inw-field ${vendor ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Vendor*</label>
          <select className="inv-inw-control" value={vendor} onChange={e => setVendor(e.target.value)}>
            <option value="">Vendor*</option>
            {vendors.map((v, i) => <option key={i} value={v[0]}>{v[0]}</option>)}
          </select>
        </div>

        <div className={`inv-inw-field ${client ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">For Client*</label>
          <select className="inv-inw-control" value={client} onChange={e => setClient(e.target.value)}>
            <option value="">For Client*</option>
            {clients.map((c, i) => <option key={i} value={c[0]}>{c[0]}</option>)}
          </select>
        </div>
      </div>

      {/* Row 2: Description, Amount, CGST, SGST, IGST, Total */}
      <div className="inv-inw-row2">
        <div className={`inv-inw-field ${description ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Description*</label>
          <input
            type="text"
            placeholder="Description*"
            className="inv-inw-control"
            value={description}
            onChange={e => setDescription(e.target.value)}
          />
        </div>

        <div className={`inv-inw-field ${amount ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Amount*</label>
          <input
            type="number"
            placeholder="Amount*"
            className="inv-inw-control"
            value={amount || ""}
            onChange={e => setAmount(Number(e.target.value))}
          />
        </div>

        <div className={`inv-inw-field ${cgst ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">CGST*</label>
          <input
            type="number"
            placeholder="CGST*"
            className="inv-inw-control"
            value={cgst || ""}
            onChange={e => setCgst(Number(e.target.value))}
          />
        </div>

        <div className={`inv-inw-field ${sgst ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">SGST*</label>
          <input
            type="number"
            placeholder="SGST*"
            className="inv-inw-control"
            value={sgst || ""}
            onChange={e => setSgst(Number(e.target.value))}
          />
        </div>

        <div className={`inv-inw-field ${igst ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">IGST*</label>
          <input
            type="number"
            placeholder="IGST*"
            className="inv-inw-control"
            value={igst || ""}
            onChange={e => setIgst(Number(e.target.value))}
          />
        </div>

        <div className={`inv-inw-field ${totalVal ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Total*</label>
          <input
            type="number"
            placeholder="Total*"
            className="inv-inw-control inv-inw-total-readonly"
            readOnly
            value={totalVal || ""}
          />
        </div>
      </div>

      {/* Centered Save / Cancel Buttons */}
      <div className="inv-inw-actions">
        <button type="button" className="inv-inw-btn inv-inw-btn-save" onClick={handleSave}>
          <IonIcon icon={downloadOutline} />
          <span>{inwardRefNo || (ident && ident !== "0") ? "Update" : "Save"}</span>
        </button>
        <button type="button" className="inv-inw-btn inv-inw-btn-cancel" onClick={clearForm}>
          <IonIcon icon={closeOutline} />
          <span>Cancel</span>
        </button>
      </div>

      {/* Inward Bills Table */}
      <div className="inv-inw-table-wrap inv-scrollable">
        <table className="inv-inw-table">
          <thead>
            <tr>
              <th>InWardRefNo</th>
              <th>InvoiceNo</th>
              <th>Invoice Dt</th>
              <th>Vendor</th>
              <th>Description</th>
              <th>Total Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {inwardBills.map((b, i) => (
              <tr key={i} onClick={() => handleRowClick(b)} className="clickable-row" title="Click to auto-fill form">
                <td className="inv-inw-ref-red">{b[2]}</td>
                <td className="inv-inw-ref-red">{b[3]}</td>
                <td>{b[4] || ""}</td>
                <td>{b[5]}</td>
                <td>{b[6]}</td>
                <td>{b[12]}</td>
                <td>{b[17] || "N/A"}</td>
              </tr>
            ))}
            {inwardBills.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", color: "#94a3b8", padding: "28px" }}>
                  No inward bills found
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const InwardPayment = () => {
  const [billType, setBillType] = useState("");
  const [paymentDate, setPaymentDate] = useState("");
  const [vendor, setVendor] = useState("");
  const [amount, setAmount] = useState<number>(0);
  const [description, setDescription] = useState("");
  const [id, setId] = useState<number>(0);
  const [actualAmount, setActualAmount] = useState<BillTypeSummary | null>(null);

  const [vendors, setVendors] = useState<any[]>([]);
  const [outstandings, setOutstandings] = useState<any[]>([]);

  const billTypes = ["Service", "Stationery", "Transport", "Miscellaneous"];

  useEffect(() => {
    if (billType) {
      axios.get(`${API_BASE}Invoices/Load_Vendor_Select?_VendorType=${billType}`)
        .then(res => setVendors(res.data)).catch(console.error);
    }
  }, [billType]);

  const handleRowClick = (o: any[]) => {
    setBillType(o[1] || "");
    setVendor(o[8] || "");
    setAmount(Number(o[3]) || 0);
    setDescription(o[9] || "");
    setId(Number(o[0]) || 0);
    setPaymentDate(formatDateForInput(o[4]));
  };

  const handleSave = () => {
    const formattedPayDate = /^\d{4}-\d{2}-\d{2}$/.test(String(paymentDate || "").trim())
      ? String(paymentDate).trim().split("-").reverse().join("-")
      : String(paymentDate || "");

    const payload = {
      _ID: String(id || 0),
      _PayAmount: String(amount ?? 0),
      _PayDt: formattedPayDate,
      _EMPCode: String(getUser()?.empCode || ""),
      _Vendor: String(vendor || ""),
      _BillType: String(billType || ""),
      _Description: String(description || "")
    };
    axios.post(`${API_BASE}Invoices/Save_InWard_Payment`, payload)
      .then(() => {
        showToast("Payment Saved!", "success");
        clearForm();
        loadOutstandings();
      })
      .catch(err => {
        console.error(err);
        const respData = err?.response?.data;
        const detail =
          respData?.errors
            ? JSON.stringify(respData.errors)
            : respData?.title ||
            respData?.message ||
            (typeof respData === "string" ? respData : respData ? JSON.stringify(respData) : "") ||
            err?.message ||
            "";
        showToast(detail ? `Failed to save payment: ${detail}` : "Failed to save payment.", "error");
      });
  };

  useEffect(() => {
    if (billType && billType !== "Select Type") {
      fetchActualAmount(billType).then(setActualAmount);
    } else {
      setActualAmount(null);
    }
  }, [billType]);

  const loadOutstandings = () => {
    if (billType) {
      axios.get(`${API_BASE}Invoices/Load_OutStandings?BillType=${billType}&Vendor=${vendor}`)
        .then(res => setOutstandings(res.data || [])).catch(console.error);
    } else {
      Promise.all(
        billTypes.map(bt =>
          axios.get(`${API_BASE}Invoices/Load_OutStandings?BillType=${bt}&Vendor=${vendor || ""}`)
        )
      ).then(responses => {
        const combined = responses.flatMap(r => r.data || []);
        combined.sort((a: any, b: any) => {
          const idA = parseInt(a[0]) || 0;
          const idB = parseInt(b[0]) || 0;
          return idB - idA;
        });
        setOutstandings(combined);
      }).catch(console.error);
    }
  };

  useEffect(() => {
    loadOutstandings();
  }, [vendor, billType]);

  const clearForm = () => {
    setBillType("");
    setPaymentDate("");
    setVendor("");
    setAmount(0);
    setDescription("");
    setId(0);
    setActualAmount(null);
  };

  return (
    <div className="inv-inw-entry-wrap">
      {/* Form Row: Bill Type, Payment Date, Vendor, Amount, Description */}
      <div className="inv-inw-pay-row">
        <div className={`inv-inw-field ${billType ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Bill Type*</label>
          <select className="inv-inw-control" value={billType} onChange={e => setBillType(e.target.value)}>
            <option value="">Bill Type*</option>
            {billTypes.map((b, i) => <option key={i} value={b}>{b}</option>)}
          </select>
          {billType && actualAmount !== null && (
            <div className="inv-actual-amount-text">
              Balance Due: ₹ {actualAmount.balance.toLocaleString('en-IN')}
            </div>
          )}
        </div>

        <div className={`inv-inw-field ${paymentDate ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Payment Date*</label>
          <input
            type={paymentDate ? "date" : "text"}
            placeholder="Payment Date*"
            onFocus={e => (e.currentTarget.type = "date")}
            onBlur={e => { if (!e.currentTarget.value) e.currentTarget.type = "text"; }}
            className="inv-inw-control"
            value={paymentDate}
            onChange={e => setPaymentDate(e.target.value)}
          />
          <div className="inv-inw-date-hint">MM/DD/YYYY</div>
        </div>

        <div className={`inv-inw-field ${vendor ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Vendor*</label>
          <select className="inv-inw-control" value={vendor} onChange={e => setVendor(e.target.value)}>
            <option value="">Vendor*</option>
            {vendors.map((v, i) => <option key={i} value={v[0]}>{v[0]}</option>)}
          </select>
        </div>

        <div className={`inv-inw-field ${amount ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Amount*</label>
          <input
            type="number"
            placeholder="Amount*"
            className="inv-inw-control"
            value={amount || ""}
            onChange={e => setAmount(Number(e.target.value))}
          />
        </div>

        <div className={`inv-inw-field ${description ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Description*</label>
          <input
            type="text"
            placeholder="Description*"
            className="inv-inw-control"
            value={description}
            onChange={e => setDescription(e.target.value)}
          />
        </div>
      </div>

      {/* Centered Save / Cancel Buttons */}
      <div className="inv-inw-actions">
        <button type="button" className="inv-inw-btn inv-inw-btn-save" onClick={handleSave}>
          <IonIcon icon={downloadOutline} />
          <span>{id > 0 ? "Update" : "Save"}</span>
        </button>
        <button type="button" className="inv-inw-btn inv-inw-btn-cancel" onClick={clearForm}>
          <IonIcon icon={closeOutline} />
          <span>Cancel</span>
        </button>
      </div>

      {/* Outstandings Table */}
      <div className="inv-inw-table-wrap inv-scrollable">
        <table className="inv-inw-table">
          <thead>
            <tr>
              <th>Bill Type</th>
              <th>Prev Amount</th>
              <th>Amount</th>
              <th>PaidDt</th>
              <th>Due Amt</th>
              <th>Vendor</th>
              <th>Descriptions</th>
            </tr>
          </thead>
          <tbody>
            {outstandings.map((o, i) => (
              <tr key={i} onClick={() => handleRowClick(o)} className="clickable-row" title="Click to pay this bill">
                <td className="inv-inw-ref-red">{o[1]}</td>
                <td>{o[2]}</td>
                <td>{o[3]}</td>
                <td>{o[4] || ""}</td>
                <td>{o[5]}</td>
                <td>{o[8]}</td>
                <td>{o[9]}</td>
              </tr>
            ))}
            {outstandings.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", color: "#94a3b8", padding: "28px" }}>
                  No outstanding records found
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ==========================================
// OUTWARD TAB
// ==========================================
const OutwardTab = () => {
  const [subTab, setSubTab] = useState("entry");

  return (
    <div className="inv-inw-shell">
      <div className="inv-flat-subtabs">
        <button
          type="button"
          className={`inv-flat-subtab ${subTab === "entry" ? "active" : ""}`}
          onClick={() => setSubTab("entry")}
        >
          Outward Entry
        </button>
        <button
          type="button"
          className={`inv-flat-subtab ${subTab === "abstract" ? "active" : ""}`}
          onClick={() => setSubTab("abstract")}
        >
          Outward Abstract
        </button>
      </div>

      <div className="inv-inw-body">
        {subTab === "entry" && <OutwardEntry />}
        {subTab === "abstract" && <OutwardAbstract />}
      </div>
    </div>
  );
};

const createEmptyOutwardRow = () => ({
  sno: "",
  description: "",
  isSideHeading: false,
  isSubBill: false,
  noS: "",
  perCand: "",
  amount: ""
});

const createInitialOutwardRows = (count = 16) =>
  Array.from({ length: count }, () => createEmptyOutwardRow());

const WORK_HISTORY_KEY = "inv_out_work_history";
const REF_HISTORY_KEY = "inv_out_ref_history";

const readOutwardHistory = (key: string): string[] => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string" && v.trim() !== "") : [];
  } catch {
    return [];
  }
};

const pushOutwardHistory = (key: string, value: string): string[] => {
  const trimmed = String(value || "").trim();
  const existing = readOutwardHistory(key);
  if (!trimmed) return existing;
  const next = [trimmed, ...existing.filter((item) => item !== trimmed)].slice(0, 100);
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
};

const OutwardEntry = () => {
  const [client, setClient] = useState("");
  const [finYr, setFinYr] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [invoiceType, setInvoiceType] = useState("");
  const [invoiceWork, setInvoiceWork] = useState("");
  const [refNo, setRefNo] = useState("");
  const [toAddress, setToAddress] = useState("");

  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [cgstP, setCgstP] = useState<number>(0);
  const [cgstAmount, setCgstAmount] = useState<number>(0);
  const [sgstP, setSgstP] = useState<number>(0);
  const [sgstAmount, setSgstAmount] = useState<number>(0);
  const [grandTotal, setGrandTotal] = useState<number>(0);

  const [items, setItems] = useState<any[]>(() => createInitialOutwardRows(16));

  const [clients, setClients] = useState<any[]>([]);
  const [finYrs, setFinYrs] = useState<any[]>([]);
  const [invoiceData, setInvoiceData] = useState<any[]>([]);

  const [showPopup, setShowPopup] = useState(false);
  const [selectedInvoiceNo, setSelectedInvoiceNo] = useState("");
  const [selectedRowData, setSelectedRowData] = useState<any>(null);
  const [workHistory, setWorkHistory] = useState<string[]>(() => readOutwardHistory(WORK_HISTORY_KEY));
  const [refHistory, setRefHistory] = useState<string[]>(() => readOutwardHistory(REF_HISTORY_KEY));

  const workOptions = Array.from(
    new Set([
      ...invoiceData.map((r: any) => String(r?.[3] || "").trim()).filter(Boolean),
      ...workHistory
    ])
  );
  const refOptions = Array.from(
    new Set([
      ...invoiceData
        .map((r: any) => String(r?.[4] || r?.[5] || "").trim())
        .filter((v: string) => v && v !== "true" && v !== "false"),
      ...refHistory
    ])
  );

  const invoiceTypes = ["PER CANDIDATE", "PER ENTRY", "SOFTWARE", "STATIONARY", "TRANSPORT"];

  useEffect(() => {
    axios.get(`${API_BASE}Invoices/Load_FinYr`).then(res => {
      if (res.data) setFinYrs(res.data.map((item: any) => item[0] || item));
    }).catch(console.error);

    axios.get(`${API_BASE}Invoices/Load_Invoice_Client`).then(res => setClients(res.data)).catch(console.error);
  }, []);

  useEffect(() => {
    if (finYr) {
      axios.get(`${API_BASE}Invoices/Load_InvoiceNumber?FinYr=${finYr}`)
        .then(res => {
          if (res.data && res.data.length > 0) setInvoiceNo(res.data[0][0] || res.data[0]);
        })
        .catch(console.error);
    }
  }, [finYr]);

  useEffect(() => {
    if (finYr && client && invoiceType) {
      axios.get(`${API_BASE}Invoices/Load_InvoiceData?FinYr=${finYr}&invoiceType=${invoiceType}&client=${client}`)
        .then(res => setInvoiceData(res.data || [])).catch(err => {
          console.error(err);
          setInvoiceData([]);
        });
    } else {
      setInvoiceData([]);
    }
  }, [finYr, client, invoiceType]);

  useEffect(() => {
    const total = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    setTotalAmount(roundCurrency(total));
  }, [items]);

  useEffect(() => {
    const cgstVal = (totalAmount * (Number(cgstP) || 0)) / 100;
    setCgstAmount(roundCurrency(cgstVal));
  }, [totalAmount, cgstP]);

  useEffect(() => {
    const sgstVal = (totalAmount * (Number(sgstP) || 0)) / 100;
    setSgstAmount(roundCurrency(sgstVal));
  }, [totalAmount, sgstP]);

  useEffect(() => {
    setGrandTotal(roundCurrency(totalAmount + cgstAmount + sgstAmount));
  }, [totalAmount, cgstAmount, sgstAmount]);

  const handleClientChange = (selected: string) => {
    setClient(selected);
    if (selected) {
      axios.get(`${API_BASE}Invoices/Load_Client_Address?ClientID=${selected}`)
        .then(res => {
          if (res.data && res.data.length > 0) {
            setToAddress(res.data[0][0] || "");
          }
        })
        .catch(console.error);
    } else {
      setToAddress("");
    }
  };

  const handleRowClick = (id: any) => {
    setSelectedInvoiceNo(id[0] || "");
    setSelectedRowData(id);
    setShowPopup(true);
  };

  const loadSelectedInvoice = (asNewInvoice: boolean) => {
    setShowPopup(false);
    if (!selectedInvoiceNo || !selectedRowData) return;

    const rowInvoiceNo = selectedRowData[0] || selectedInvoiceNo;
    const rowInvoiceDate = selectedRowData[1] || "";
    const rowClient = selectedRowData[2] || client;
    const rowWorkType = selectedRowData[3] || invoiceWork;

    if (asNewInvoice) {
      setInvoiceDate("");
      if (finYr) {
        axios.get(`${API_BASE}Invoices/Load_InvoiceNumber?FinYr=${finYr}`)
          .then(res => {
            if (res.data && res.data.length > 0) setInvoiceNo(res.data[0][0] || res.data[0]);
          })
          .catch(console.error);
      }
    }

    axios.get(`${API_BASE}Invoices/Load_OldInvoiceData?ViewType=EDIT&invoiceType=${invoiceType}&client=${rowClient}&workType=${encodeURIComponent(rowWorkType)}&FinYr=${finYr}&invoiceNO=${rowInvoiceNo}`)
      .then(res => {
        if (res.data && res.data.length > 0) {
          const firstRow = res.data[0];

          if (!asNewInvoice) {
            setInvoiceNo(rowInvoiceNo);
            if (firstRow[18]) {
              setInvoiceDate(formatDateForInput(firstRow[18]));
            } else if (firstRow[25]) {
              setInvoiceDate(formatDateForInput(firstRow[25]));
            } else if (rowInvoiceDate) {
              setInvoiceDate(formatDateForInput(rowInvoiceDate));
            }
          }

          const loadedWork = firstRow[4] || rowWorkType || "";
          setInvoiceWork(loadedWork);
          if (loadedWork) setWorkHistory(pushOutwardHistory(WORK_HISTORY_KEY, loadedWork));

          const loadedRef =
            firstRow[24] ||
            (firstRow[23] && firstRow[23] !== "true" && firstRow[23] !== "false" ? firstRow[23] : "");
          if (loadedRef) {
            setRefNo(loadedRef);
            setRefHistory(pushOutwardHistory(REF_HISTORY_KEY, loadedRef));
          }

          if (firstRow[21]) {
            setToAddress(firstRow[21]);
          } else if (firstRow[19]) {
            setToAddress(firstRow[19]);
          }

          if (firstRow[12] !== undefined && firstRow[12] !== null) setTotalAmount(roundCurrency(Number(firstRow[12]) || 0));
          if (firstRow[13] !== undefined && firstRow[13] !== null) setCgstP(Number(firstRow[13]) || 0);
          if (firstRow[14] !== undefined && firstRow[14] !== null) setCgstAmount(roundCurrency(Number(firstRow[14]) || 0));
          if (firstRow[15] !== undefined && firstRow[15] !== null) setSgstP(Number(firstRow[15]) || 0);
          if (firstRow[16] !== undefined && firstRow[16] !== null) setSgstAmount(roundCurrency(Number(firstRow[16]) || 0));
          if (firstRow[17] !== undefined && firstRow[17] !== null) setGrandTotal(roundCurrency(Number(firstRow[17]) || 0));

          const validRows = dedupeInvoiceRows(res.data);
          const rowsToMap = validRows.length > 0 ? validRows : res.data.slice(0, 1);
          const loadedItems = rowsToMap.map((row: any) => ({
            sno: row[6] || "",
            description: row[7] || "",
            isSideHeading: row[8] === "SH" || row[8] === "true" || row[8] === "1" || row[8] === true || row[8] === 1,
            isSubBill: row[8] === "SB" || row[8] === "sub" || row[8] === "SUB",
            noS: row[9] || "",
            perCand: row[10] || "",
            amount: row[11] || ""
          }));
          const paddedItems = [...loadedItems];
          while (paddedItems.length < 16) {
            paddedItems.push(createEmptyOutwardRow());
          }
          setItems(paddedItems);
        }
      })
      .catch(console.error);
  };

  const handleLoadInvoiceDetails = () => loadSelectedInvoice(false);

  const handleGenerateNewInvoice = () => loadSelectedInvoice(true);

  const handleItemChange = (index: number, field: string, value: any) => {
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: value };

    if (field === "noS" || field === "perCand") {
      const nosVal = Number(field === "noS" ? value : updated[index].noS) || 0;
      const rateVal = Number(field === "perCand" ? value : updated[index].perCand) || 0;
      if (nosVal || rateVal) {
        updated[index].amount = roundCurrency(nosVal * rateVal);
      }
    }
    setItems(updated);
  };

  const addRow = () => {
    setItems([...items, { sno: "", description: "", isSideHeading: false, isSubBill: false, noS: "", perCand: "", amount: "" }]);
  };

  const removeRow = (index: number) => {
    const updated = items.filter((_, idx) => idx !== index);
    setItems(updated.length > 0 ? updated : [{ sno: "", description: "", isSideHeading: false, isSubBill: false, noS: "", perCand: "", amount: "" }]);
  };

  const moveRowUp = (index: number) => {
    if (index === 0) return;
    const updated = [...items];
    const temp = updated[index];
    updated[index] = updated[index - 1];
    updated[index - 1] = temp;
    setItems(updated);
  };

  const moveRowDown = (index: number) => {
    if (index === items.length - 1) return;
    const updated = [...items];
    const temp = updated[index];
    updated[index] = updated[index + 1];
    updated[index + 1] = temp;
    setItems(updated);
  };

  const handleSave = async () => {
    if (!client || !finYr || !invoiceNo || !invoiceType) {
      showToast("Please fill in all required fields marked with *", "warning");
      return;
    }

    const filledRows = items.filter(
      it => it.sno || it.description || it.noS || it.perCand || it.amount
    );
    const rowsToSave = filledRows.length > 0 ? filledRows : [items[0]];

    const formattedInvoiceDate = /^\d{4}-\d{2}-\d{2}$/.test(String(invoiceDate || "").trim())
      ? String(invoiceDate).trim().split("-").reverse().join("-")
      : String(invoiceDate || "");

    try {
      for (let idx = 0; idx < rowsToSave.length; idx++) {
        const item = rowsToSave[idx];
        const payload = {
          _InvoiceType: String(invoiceType || ""),
          _InvoiceNo: String(invoiceNo || ""),
          _Client: String(client || ""),
          _WorkType: String(invoiceWork || ""),
          _InvoiceDt: formattedInvoiceDate,
          _Sno: String(item.sno || ""),
          _Description: String(item.description || ""),
          _IsSideHeading: item.isSideHeading ? "1" : "0",
          _No_S: String(item.noS || "0"),
          _PerCandidatein_RS: String(item.perCand || "0"),
          _Amount: String(item.amount || "0"),
          _TotalAmount: String(totalAmount ?? 0),
          _CGST_P: String(cgstP ?? 0),
          _CGST_Amount: String(cgstAmount ?? 0),
          _SGST_P: String(sgstP ?? 0),
          _SGST_Amount: String(sgstAmount ?? 0),
          _GrandTotal: String(grandTotal ?? 0),
          _UserId: String(getUser()?.userId || ""),
          _ToAddres: String(toAddress || ""),
          _SavingMode: idx === 0 ? "SAVE" : "DETAIL",
          _Ident: "0",
          _FinYear: String(finYr || ""),
          _RefNo: String(refNo || ""),
          _SupInwardBills: ""
        };
        await axios.post(`${API_BASE}Invoices/Save_InvoiceData`, payload);
      }

      if (invoiceWork) setWorkHistory(pushOutwardHistory(WORK_HISTORY_KEY, invoiceWork));
      if (refNo) setRefHistory(pushOutwardHistory(REF_HISTORY_KEY, refNo));
      showToast("Invoice saved successfully!", "success");
      if (finYr && client && invoiceType) {
        axios.get(`${API_BASE}Invoices/Load_InvoiceData?FinYr=${finYr}&invoiceType=${invoiceType}&client=${client}`)
          .then(res => setInvoiceData(res.data)).catch(console.error);
      }
    } catch (err: any) {
      console.error(err);
      const respData = err?.response?.data;
      const detail =
        respData?.errors
          ? JSON.stringify(respData.errors)
          : respData?.title ||
          respData?.message ||
          (typeof respData === "string" ? respData : respData ? JSON.stringify(respData) : "") ||
          err?.message ||
          "";
      showToast(detail ? `Failed to save invoice: ${detail}` : "Failed to save invoice.", "error");
    }
  };

  const handleInvoiceTypeChange = (nextType: string) => {
    setInvoiceType(nextType);
    setInvoiceWork("");
    setRefNo("");
    setInvoiceDate("");
    setTotalAmount(0);
    setCgstP(0);
    setCgstAmount(0);
    setSgstP(0);
    setSgstAmount(0);
    setGrandTotal(0);
    setItems(createInitialOutwardRows(16));
    if (finYr) {
      axios.get(`${API_BASE}Invoices/Load_InvoiceNumber?FinYr=${finYr}`)
        .then(res => {
          if (res.data && res.data.length > 0) setInvoiceNo(res.data[0][0] || res.data[0]);
        })
        .catch(console.error);
    }
  };

  const clearForm = () => {
    setClient("");
    setInvoiceNo("");
    setInvoiceDate("");
    setInvoiceType("");
    setInvoiceWork("");
    setRefNo("");
    setToAddress("");
    setTotalAmount(0);
    setCgstP(0);
    setCgstAmount(0);
    setSgstP(0);
    setSgstAmount(0);
    setGrandTotal(0);
    setItems(createInitialOutwardRows(16));
  };

  const handleDownloadInvoice = (row: any) => {
    const invNo = row[0] || "";
    const invDt = row[1] || "";
    const rowClient = row[2] || client;
    const rowWorkType = row[3] || "";

    axios.get(`${API_BASE}Invoices/Load_OldInvoiceData?ViewType=EDIT&invoiceType=${invoiceType}&client=${rowClient}&workType=${encodeURIComponent(rowWorkType)}&FinYr=${finYr}&invoiceNO=${invNo}`)
      .then(res => {
        generateInvoicePDF(invNo, finYr, rowClient, rowWorkType, invoiceType, res.data || [], invDt);
      })
      .catch(err => {
        console.error("Failed to generate invoice PDF", err);
        showToast("Failed to generate invoice PDF.", "error");
      });
  };

  return (
    <div className="inv-out-entry-wrap">
      {/* Top Form Area */}
      <div className="inv-out-top-grid">
        {/* Left: Client & To, Address */}
        <div className="inv-out-left-pane">
          <div className={`inv-inw-field ${client ? "has-val" : ""}`}>
            <label className="inv-inw-floating-label">Client*</label>
            <select className="inv-inw-control" value={client} onChange={e => handleClientChange(e.target.value)}>
              <option value="">Client*</option>
              {clients.map((c, i) => <option key={i} value={c[0]}>{c[0]}</option>)}
            </select>
          </div>
          <div className={`inv-inw-field ${toAddress ? "has-val" : ""}`} style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            <label className="inv-inw-floating-label">To,</label>
            <textarea
              className="inv-out-textarea"
              placeholder="To,"
              value={toAddress}
              onChange={e => setToAddress(e.target.value)}
            />
          </div>
        </div>

        {/* Right: 3 Rows */}
        <div className="inv-out-right-pane">
          <div className="inv-out-row1">
            <div className={`inv-inw-field ${finYr ? "has-val" : ""}`}>
              <label className="inv-inw-floating-label">Financial Year*</label>
              <select className="inv-inw-control" value={finYr} onChange={e => setFinYr(e.target.value)}>
                <option value="">Financial Year*</option>
                {finYrs.map((y, i) => <option key={i} value={y}>{y}</option>)}
              </select>
            </div>
            <div className={`inv-inw-field ${invoiceNo ? "has-val" : ""}`}>
              <label className="inv-inw-floating-label">Invoice No*</label>
              <input
                type="text"
                placeholder="Invoice No*"
                className="inv-inw-control"
                value={invoiceNo}
                onChange={e => setInvoiceNo(e.target.value)}
              />
            </div>
            <div className={`inv-inw-field ${invoiceDate ? "has-val" : ""}`}>
              <label className="inv-inw-floating-label">Invoice Date*</label>
              <input
                type={invoiceDate ? "date" : "text"}
                placeholder="Invoice Date*"
                onFocus={e => (e.currentTarget.type = "date")}
                onBlur={e => { if (!e.currentTarget.value) e.currentTarget.type = "text"; }}
                className="inv-inw-control"
                value={invoiceDate}
                onChange={e => setInvoiceDate(e.target.value)}
              />
              <div className="inv-inw-date-hint">MM/DD/YYYY</div>
            </div>
            <div className={`inv-inw-field ${invoiceType ? "has-val" : ""}`}>
              <label className="inv-inw-floating-label">Invoice Type*</label>
              <select className="inv-inw-control" value={invoiceType} onChange={e => handleInvoiceTypeChange(e.target.value)}>
                <option value="">Invoice Type*</option>
                {invoiceTypes.map((t, i) => <option key={i} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          <div className="inv-out-row2">
            <div className={`inv-inw-field ${invoiceWork ? "has-val" : ""}`}>
              <label className="inv-inw-floating-label">Invoice Work*</label>
              <input
                type="text"
                name="invoiceWork"
                list="invoiceWorkList"
                autoComplete="on"
                placeholder="Invoice Work*"
                className="inv-inw-control"
                value={invoiceWork}
                onChange={e => setInvoiceWork(e.target.value)}
              />
              <datalist id="invoiceWorkList">
                {workOptions.map((w, idx) => (
                  <option key={idx} value={w} />
                ))}
              </datalist>
            </div>
            <button type="button" className="inv-inw-btn inv-inw-btn-save inv-out-side-btn" onClick={handleSave}>
              <IonIcon icon={downloadOutline} />
              <span>Save</span>
            </button>
          </div>

          <div className="inv-out-row3">
            <div className={`inv-inw-field ${refNo ? "has-val" : ""}`}>
              <label className="inv-inw-floating-label">Reference No.*</label>
              <input
                type="text"
                name="refNo"
                list="refNoList"
                autoComplete="on"
                placeholder="Reference No.*"
                className="inv-inw-control"
                value={refNo}
                onChange={e => setRefNo(e.target.value)}
              />
              <datalist id="refNoList">
                {refOptions.map((r, idx) => (
                  <option key={idx} value={r} />
                ))}
              </datalist>
            </div>
            <button type="button" className="inv-inw-btn inv-inw-btn-cancel inv-out-side-btn" onClick={clearForm}>
              <IonIcon icon={closeOutline} />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      </div>

      {/* Existing Invoices History Table */}
      <div className="inv-out-history-wrap inv-scrollable">
        <table className="inv-out-history-table">
          <thead>
            <tr>
              <th>Invoice No.</th>
              <th>Invoice Dt</th>
              <th>Client</th>
              <th>WorkType</th>
              <th style={{ width: "44px" }}></th>
            </tr>
          </thead>
          <tbody>
            {invoiceData.map((id, i) => (
              <tr key={i} onClick={() => handleRowClick(id)} className="clickable-row">
                <td className="inv-inw-ref-red">{id[0]}</td>
                <td>{id[1] ? String(id[1]).split('T')[0] : ""}</td>
                <td>{id[2]}</td>
                <td>{id[3]}</td>
                <td style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="inv-action-download-btn"
                    title={`Download Invoice ${id[0]}`}
                    onClick={() => handleDownloadInvoice(id)}
                  >
                    <IonIcon icon={downloadOutline} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Bottom Blue-Grey Panel: Summary Boxes + 16 Line Item Rows */}
      <div className="inv-out-bottom-panel">
        <div className="inv-out-summary-row">
          <div className="inv-out-stat-field">
            <label className="inv-out-stat-label">Total Amount*</label>
            <div className="inv-out-stat-box inv-out-stat-readonly" style={{ color: "#15803d" }}>
              {totalAmount}
            </div>
          </div>
          <div className="inv-out-stat-field">
            <label className="inv-out-stat-label">CGST(%)*</label>
            <input
              type="number"
              className="inv-out-stat-box inv-out-stat-input"
              value={cgstP}
              onChange={e => setCgstP(Number(e.target.value))}
            />
          </div>
          <div className="inv-out-stat-field">
            <label className="inv-out-stat-label">CGST*</label>
            <div className="inv-out-stat-box inv-out-stat-readonly" style={{ color: "#0000ff" }}>
              {cgstAmount}
            </div>
          </div>
          <div className="inv-out-stat-field">
            <label className="inv-out-stat-label">SGST(%)*</label>
            <input
              type="number"
              className="inv-out-stat-box inv-out-stat-input"
              value={sgstP}
              onChange={e => setSgstP(Number(e.target.value))}
            />
          </div>
          <div className="inv-out-stat-field">
            <label className="inv-out-stat-label">SGST*</label>
            <div className="inv-out-stat-box inv-out-stat-readonly" style={{ color: "#0000ff" }}>
              {sgstAmount}
            </div>
          </div>
          <div className="inv-out-stat-field">
            <label className="inv-out-stat-label">Grand Total*</label>
            <div className="inv-out-stat-box inv-out-stat-readonly" style={{ color: "#dc2626", fontWeight: 700 }}>
              {grandTotal}
            </div>
          </div>
        </div>

        {/* 16 Fixed Line Item Boxes */}
        <div className="inv-out-items-wrap">
          {(() => {
            const isDirectAmountType = invoiceType === "SOFTWARE" || invoiceType === "TRANSPORT";
            return (
              <table className="inv-out-items-table">
                <thead>
                  <tr>
                    <th style={{ width: "62px" }}>S.NO</th>
                    <th>DESCRIPTION OF THE WORK</th>
                    <th style={{ width: "48px" }}>SHSB</th>
                    {!isDirectAmountType && <th style={{ width: "86px" }}>NO'S</th>}
                    {!isDirectAmountType && <th style={{ width: "90px" }}>PER CAND.</th>}
                    <th style={{ width: isDirectAmountType ? "125px" : "105px" }}>AMOUNT</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={index}>
                      <td>
                        <div className="inv-out-sno-cell">
                          <input
                            type="text"
                            className="inv-out-sno-input"
                            value={item.sno}
                            onChange={e => handleItemChange(index, "sno", e.target.value)}
                          />
                          <div className="inv-out-sno-arrows">
                            <span onClick={() => moveRowUp(index)} title="Move Up">▲</span>
                            <span onClick={() => moveRowDown(index)} title="Move Down">▼</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <input
                          type="text"
                          className="inv-out-cell-input"
                          value={item.description}
                          onChange={e => handleItemChange(index, "description", e.target.value)}
                        />
                      </td>
                      <td>
                        <div className="inv-out-shsb-cell">
                          <input
                            type="checkbox"
                            title="Side Heading"
                            checked={item.isSideHeading}
                            onChange={e => handleItemChange(index, "isSideHeading", e.target.checked)}
                          />
                          <input
                            type="checkbox"
                            title="Sub Bill"
                            checked={item.isSubBill}
                            onChange={e => handleItemChange(index, "isSubBill", e.target.checked)}
                          />
                        </div>
                      </td>
                      {!isDirectAmountType && (
                        <td>
                          <input
                            type="number"
                            className="inv-out-cell-input"
                            style={{ textAlign: "center" }}
                            value={item.noS}
                            onChange={e => handleItemChange(index, "noS", e.target.value)}
                          />
                        </td>
                      )}
                      {!isDirectAmountType && (
                        <td>
                          <input
                            type="number"
                            className="inv-out-cell-input"
                            style={{ textAlign: "center" }}
                            value={item.perCand}
                            onChange={e => handleItemChange(index, "perCand", e.target.value)}
                          />
                        </td>
                      )}
                      <td>
                        <input
                          type="number"
                          className={isDirectAmountType ? "inv-out-cell-input" : "inv-out-cell-readonly"}
                          style={isDirectAmountType ? { textAlign: "right", fontWeight: 700, color: "#7c3aed" } : undefined}
                          readOnly={!isDirectAmountType}
                          value={item.amount}
                          onChange={isDirectAmountType ? (e => handleItemChange(index, "amount", e.target.value)) : undefined}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          })()}
        </div>
      </div>

      {/* Modal Popup */}
      {showPopup && (
        <div className="inv-modal-overlay">
          <div className="inv-modal-card">
            <h3 className="inv-modal-title">Selected Invoice</h3>
            <div className="inv-modal-inv-badge">{selectedInvoiceNo}</div>
            <p style={{ fontSize: "13.5px", color: "#64748b", margin: "0 0 16px 0" }}>
              Choose an action for the selected invoice reference.
            </p>
            <div className="inv-modal-actions">
              <button type="button" className="inv-btn inv-btn-primary" onClick={handleLoadInvoiceDetails}>
                <IonIcon icon={createOutline} />
                <span>LOAD INVOICE DETAILS</span>
              </button>
              <button type="button" className="inv-btn inv-btn-outline" onClick={handleGenerateNewInvoice}>
                <IonIcon icon={addOutline} />
                <span>GENERATE NEW INVOICE</span>
              </button>
              <button type="button" className="inv-btn inv-btn-danger-outline" style={{ marginTop: "4px" }} onClick={() => setShowPopup(false)}>
                <span>Dismiss</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const OutwardAbstract = () => {
  const [client, setClient] = useState("");
  const [finYr, setFinYr] = useState("");
  const [abstractNo, setAbstractNo] = useState("");
  const [abstractDate, setAbstractDate] = useState("");
  const [subject, setSubject] = useState("");
  const [refNo, setRefNo] = useState("");
  const [toAddress, setToAddress] = useState("");
  const [selectedInvoices, setSelectedInvoices] = useState<any[]>([]);
  const [savingMode, setSavingMode] = useState<"New" | "Old">("New");

  const [clients, setClients] = useState<any[]>([]);
  const [finYrs, setFinYrs] = useState<any[]>([]);
  const [unlinkedInvoices, setUnlinkedInvoices] = useState<any[]>([]);
  const [abstractData, setAbstractData] = useState<any[]>([]);

  useEffect(() => {
    axios.get(`${API_BASE}Invoices/Load_FinYr`).then(res => {
      if (res.data) setFinYrs(res.data.map((item: any) => item[0] || item));
    }).catch(console.error);
    axios.get(`${API_BASE}Invoices/Load_Invoice_Client`).then(res => setClients(res.data)).catch(console.error);
  }, []);

  useEffect(() => {
    if (finYr) {
      axios.get(`${API_BASE}Invoices/Load_AbstractNo?FinYr=${finYr}`)
        .then(res => {
          if (res.data && res.data.length > 0) setAbstractNo(res.data[0][0] || res.data[0]);
        }).catch(console.error);
    }
  }, [finYr]);

  useEffect(() => {
    if (client) {
      axios.get(`${API_BASE}Invoices/Load_Client_Address?ClientID=${client}`)
        .then(res => {
          if (res.data && res.data.length > 0) {
            setToAddress(res.data[0][0] || "");
          } else {
            setToAddress("");
          }
        })
        .catch(err => {
          console.error(err);
          setToAddress("");
        });
    } else {
      setToAddress("");
    }
  }, [client]);

  useEffect(() => {
    setSelectedInvoices([]);
  }, [client, finYr]);

  useEffect(() => {
    if (client && finYr) {
      axios.get(`${API_BASE}Invoices/Load_Invoice_Not_Linked_to_Abstract?Client=${client}&FinYr=${finYr}`)
        .then(res => {
          const mapped = (res.data || []).map((row: any) => [
            "0",
            row[0] || "",
            row[2] || "",
            row[3] || 0
          ]);
          setUnlinkedInvoices(mapped);
        }).catch(err => {
          console.error(err);
          setUnlinkedInvoices([]);
        });

      axios.get(`${API_BASE}Invoices/Load_Invoice_AbstractData?Client=${client}&FinYr=${finYr}`)
        .then(res => setAbstractData(res.data || [])).catch(err => {
          console.error(err);
          setAbstractData([]);
        });
    } else {
      setUnlinkedInvoices([]);
      setAbstractData([]);
    }
  }, [client, finYr]);

  const toggleInvoiceSelection = (invoice: any) => {
    const invoiceNo = invoice[2];
    setSelectedInvoices(prev => {
      const exists = prev.some(item => item[2] === invoiceNo);
      if (exists) {
        return prev.filter(item => item[2] !== invoiceNo);
      } else {
        return [...prev, invoice];
      }
    });
  };

  const handleSave = () => {
    if (!client || !finYr || !abstractNo || !abstractDate) {
      showToast("Please fill in all required fields marked with *", "warning");
      return;
    }

    if (selectedInvoices.length === 0) {
      showToast("Please select at least one invoice to link to the abstract", "warning");
      return;
    }

    const promises = selectedInvoices.map((inv) => {
      const payload = {
        _AbstractSno: String(abstractNo || ""),
        _FinYear: String(finYr || ""),
        _PANNO: "",
        _AbstractDt: String(abstractDate || ""),
        _Client: String(client || ""),
        _ToAddres: String(toAddress || ""),
        _Subject: String(subject || ""),
        _REF: String(refNo || ""),
        _InvoiceDt: String(inv[1] || ""),
        _InvoiceNo: String(inv[2] || ""),
        _GrandTotal: String(inv[3] ?? "0"),
        _UserId: String(getUser()?.userId || ""),
        _SavingMode: savingMode,
        _FinYr: String(finYr || ""),
        _AbstractNo: String(abstractNo || ""),
        _RefNo: String(refNo || ""),
        _TotalAmount: String(inv[3] ?? "0"),
        _Ident: String(inv[0] ?? "0")
      };
      return axios.post(`${API_BASE}Invoices/Save_AbstarctData`, payload);
    });

    Promise.all(promises)
      .then(() => {
        showToast("Abstract saved successfully!", "success");
        clearForm();
        if (client && finYr) {
          axios.get(`${API_BASE}Invoices/Load_Invoice_AbstractData?Client=${client}&FinYr=${finYr}`)
            .then(res => setAbstractData(res.data)).catch(console.error);
        }
      })
      .catch(err => {
        console.error(err);
        const respData = err?.response?.data;
        const detail =
          respData?.errors
            ? JSON.stringify(respData.errors)
            : respData?.title ||
            respData?.message ||
            (typeof respData === "string" ? respData : respData ? JSON.stringify(respData) : "") ||
            err?.message ||
            "";
        showToast(detail ? `Failed to save abstract data: ${detail}` : "Failed to save abstract data.", "error");
      });
  };

  const handleEditClick = (ab: any[]) => {
    const sno = ab[0];
    const clientName = ab[2];
    const yr = ab[3];

    axios.get(`${API_BASE}Invoices/edit_invoice_abstract?Sno=${sno}&Client=${clientName}&Finyr=${yr}`)
      .then(res => {
        if (res.data && res.data.length > 0) {
          const firstRow = res.data[0];

          setClient(firstRow[5] || clientName);
          setFinYr(firstRow[2] || yr);
          setAbstractNo(firstRow[1] || sno);
          if (firstRow[4]) {
            setAbstractDate(firstRow[4].split('T')[0]);
          } else {
            setAbstractDate("");
          }
          setToAddress(firstRow[7] || "");
          setSubject(firstRow[8] || "");
          setRefNo(firstRow[9] || "");
          setSavingMode("Old");

          const linkedInvoices = res.data.map((row: any) => {
            return [
              row[0],
              row[10] || "",
              row[11] || "",
              row[12] || 0
            ];
          });

          setSelectedInvoices(linkedInvoices);

          axios.get(`${API_BASE}Invoices/Load_Invoice_Not_Linked_to_Abstract?Client=${clientName}&FinYr=${yr}`)
            .then(resUnlinked => {
              const unlinkedList = (resUnlinked.data || []).map((row: any) => [
                "0",
                row[0] || "",
                row[2] || "",
                row[3] || 0
              ]);
              const combined = [...linkedInvoices];
              unlinkedList.forEach((ul: any) => {
                if (!combined.some(c => c[2] === ul[2])) {
                  combined.push(ul);
                }
              });
              setUnlinkedInvoices(combined);
            })
            .catch(console.error);
        }
      })
      .catch(console.error);
  };

  const handlePrintAbstract = (ab: any[]) => {
    const sno = ab[0];
    const clientName = ab[2];
    const yr = ab[3];

    axios.get(`${API_BASE}Invoices/edit_invoice_abstract?Sno=${sno}&Client=${clientName}&Finyr=${yr}`)
      .then(res => {
        generateAbstractPDF(sno, clientName, yr, res.data || []);
      })
      .catch(err => {
        console.error("Failed to print abstract", err);
        showToast("Failed to load abstract details for printing.", "error");
      });
  };

  const handleDeleteClick = (ab: any[]) => {
    const sno = ab[0];
    const clientName = ab[2];
    const yr = ab[3];

    if (window.confirm("Are you sure you want to delete this abstract?")) {
      axios.post(`${API_BASE}Invoices/Delete_AbstarctData`, {
        _Client: clientName,
        _FinYr: yr,
        _AbstractNo: sno
      })
        .then(() => {
          showToast("Deleted successfully!", "success");
          axios.get(`${API_BASE}Invoices/Load_Invoice_AbstractData?Client=${clientName}&FinYr=${yr}`)
            .then(res => setAbstractData(res.data)).catch(console.error);
        })
        .catch(err => {
          console.error(err);
          showToast("Failed to delete abstract.", "error");
        });
    }
  };

  const clearForm = () => {
    setClient("");
    setFinYr("");
    setAbstractNo("");
    setAbstractDate("");
    setSubject("");
    setRefNo("");
    setToAddress("");
    setSelectedInvoices([]);
    setUnlinkedInvoices([]);
    setSavingMode("New");
  };

  return (
    <div className="inv-abs-wrap">
      {/* Top 3-Column Grid */}
      <div className="inv-abs-top-grid">
        {/* Left: Client & To, */}
        <div className="inv-abs-col-left">
          <div className={`inv-inw-field ${client ? "has-val" : ""}`}>
            <label className="inv-inw-floating-label">Client*</label>
            <select className="inv-inw-control" value={client} onChange={e => setClient(e.target.value)}>
              <option value="">Client*</option>
              {clients.map((c, i) => <option key={i} value={c[0]}>{c[0]}</option>)}
            </select>
          </div>
          <div className={`inv-inw-field ${toAddress ? "has-val" : ""}`} style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            <label className="inv-inw-floating-label">To,</label>
            <textarea
              className="inv-out-textarea"
              placeholder="To,"
              value={toAddress}
              onChange={e => setToAddress(e.target.value)}
            />
          </div>
        </div>

        {/* Middle: Financial Year, Abstract No, Abstract Date */}
        <div className="inv-abs-col-mid">
          <div className={`inv-inw-field ${finYr ? "has-val" : ""}`}>
            <label className="inv-inw-floating-label">Financial Year</label>
            <select className="inv-inw-control" value={finYr} onChange={e => setFinYr(e.target.value)}>
              <option value="">Financial Year</option>
              {finYrs.map((y, i) => <option key={i} value={y}>{y}</option>)}
            </select>
          </div>

          <div className={`inv-inw-field ${abstractNo ? "has-val" : ""}`}>
            <label className="inv-inw-floating-label">Abstract No*</label>
            <input
              type="text"
              placeholder="Abstract No*"
              className="inv-inw-control"
              value={abstractNo}
              readOnly
            />
          </div>

          <div className={`inv-inw-field ${abstractDate ? "has-val" : ""}`}>
            <label className="inv-inw-floating-label">Abstract Date*</label>
            <div className="inv-abs-date-wrap">
              <input
                type={abstractDate ? "date" : "text"}
                placeholder="Abstract Date*"
                onFocus={e => (e.currentTarget.type = "date")}
                onBlur={e => { if (!e.currentTarget.value) e.currentTarget.type = "text"; }}
                className="inv-abs-date-input"
                value={abstractDate}
                onChange={e => setAbstractDate(e.target.value)}
              />
              {abstractDate && (
                <button
                  type="button"
                  className="inv-trk-date-clear"
                  title="Clear Date"
                  onClick={() => setAbstractDate("")}
                >
                  <IonIcon icon={closeOutline} />
                </button>
              )}
            </div>
            <div className="inv-inw-date-hint">MM/DD/YYYY</div>
          </div>
        </div>

        {/* Right: Unlinked / Linked Invoices Table */}
        <div className="inv-abs-invoices-wrap inv-scrollable">
          <table className="inv-abs-invoices-table">
            <thead>
              <tr>
                <th style={{ width: "54px", textAlign: "center" }}>Select</th>
                <th>Invoice Dt</th>
                <th>Invoice No</th>
                <th>GrandTotal</th>
              </tr>
            </thead>
            <tbody>
              {unlinkedInvoices.map((ui, i) => (
                <tr key={i}>
                  <td style={{ textAlign: "center" }}>
                    <input
                      type="checkbox"
                      style={{ width: "15px", height: "15px", cursor: "pointer" }}
                      checked={selectedInvoices.some(item => item[2] === ui[2])}
                      onChange={() => toggleInvoiceSelection(ui)}
                    />
                  </td>
                  <td>{ui[1]}</td>
                  <td className="inv-inw-ref-red">{ui[2]}</td>
                  <td>{ui[3]}</td>
                </tr>
              ))}
              {unlinkedInvoices.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ textAlign: "center", color: "#94a3b8", padding: "18px" }}>
                    No unlinked invoices found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Subject & Reference No */}
      <div className="inv-abs-mid-fields">
        <div className={`inv-inw-field ${subject ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Subject</label>
          <textarea
            className="inv-abs-subject"
            placeholder="Subject"
            value={subject}
            onChange={e => setSubject(e.target.value)}
          />
        </div>
        <div className={`inv-inw-field ${refNo ? "has-val" : ""}`}>
          <label className="inv-inw-floating-label">Reference No</label>
          <input
            type="text"
            className="inv-inw-control"
            placeholder="Reference No"
            value={refNo}
            onChange={e => setRefNo(e.target.value)}
          />
        </div>
      </div>

      {/* Centered Save / Clear Buttons */}
      <div className="inv-inw-actions" style={{ marginBottom: "10px" }}>
        <button type="button" className="inv-inw-btn inv-inw-btn-save" onClick={handleSave}>
          <IonIcon icon={downloadOutline} />
          <span>Save</span>
        </button>
        <button type="button" className="inv-inw-btn inv-inw-btn-cancel" onClick={clearForm}>
          <IonIcon icon={closeOutline} />
          <span>Clear</span>
        </button>
      </div>

      {/* Bottom Abstract Registry Table */}
      <div className="inv-abs-registry-wrap inv-scrollable">
        <table className="inv-abs-registry-table">
          <thead>
            <tr>
              <th style={{ width: "90px" }}>Sno</th>
              <th style={{ width: "130px" }}>AbstractDt</th>
              <th>Client</th>
              <th style={{ width: "110px" }}>Finyr</th>
              <th style={{ width: "130px" }}>TotalAmount</th>
              <th style={{ width: "70px", textAlign: "center" }}>Print</th>
              <th style={{ width: "60px", textAlign: "center" }}>Edit</th>
              <th style={{ width: "65px", textAlign: "center" }}>Delete</th>
            </tr>
          </thead>
          <tbody>
            {abstractData.map((ab, i) => (
              <tr key={i}>
                <td>{ab[0]}</td>
                <td>{ab[1] ? ab[1].split('T')[0] : ""}</td>
                <td>{ab[2]}</td>
                <td>{ab[3]}</td>
                <td>{ab[4]}</td>
                <td style={{ textAlign: "center" }}>
                  <button
                    type="button"
                    className="inv-abs-print-btn"
                    title="Print / Download Abstract"
                    onClick={() => handlePrintAbstract(ab)}
                  >
                    <IonIcon icon={downloadOutline} />
                  </button>
                </td>
                <td style={{ textAlign: "center" }}>
                  <button
                    type="button"
                    className="inv-action-icon-btn"
                    title="Edit Abstract"
                    onClick={() => handleEditClick(ab)}
                  >
                    <IonIcon icon={pencilSharp} style={{ color: "#000000", fontSize: "18px" }} />
                  </button>
                </td>
                <td style={{ textAlign: "center" }}>
                  <button
                    type="button"
                    className="inv-action-icon-btn"
                    title="Delete Abstract"
                    onClick={() => handleDeleteClick(ab)}
                  >
                    <IonIcon icon={trashOutline} style={{ color: "#ef4444", fontSize: "19px" }} />
                  </button>
                </td>
              </tr>
            ))}
            {abstractData.length === 0 && (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", color: "#94a3b8", padding: "24px" }}>
                  No abstract records found
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default Invoices;
