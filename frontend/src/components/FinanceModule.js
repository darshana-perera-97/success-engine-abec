import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DollarSign, CheckCircle, Clock, FileText, Pencil, Plus, Upload, X, MessageCircle, Link2, Trash2 } from "lucide-react";
import { Button } from "./Button";
import { dt, DataTablePagination } from "./DataTable";
import { useClientPagination } from "../hooks/usePagination";
import { formatLKR, formatRawLKR } from "../utils";
import {
  canDeleteUnpaidInvoicePortalRole,
  canRequestInvoiceAmountChangePortalRole,
  canReviewInvoicePaymentPortalRole,
  canUploadInvoicePaymentEvidencePortalRole,
  isCounselorEquivalentAccountRole,
} from "../roles";
import { useExchangeRates } from "../useExchangeRates";
import { getPaymentAccounts, uploadInvoicePaymentProof, getInvoicesByStudentId, resendInvoiceWhatsapp, getRefundRequests, createRefundRequest, getInvoiceAmountChangeRequests, createInvoiceAmountChangeRequest, deleteUnpaidInvoice } from "../authApi";
import { RefundRequestModal } from "./RefundRequestModal";
import { InvoiceAmountChangeRequestModal } from "./InvoiceAmountChangeRequestModal";
import { getLocalDateIso } from "./DatePicker";
import { requestStatusBadgeClass, requestStatusLabel } from "../utils/studentDetailChangeRequests";
import { toAbsoluteAssetUrl } from "../apiConfig";
import { COMPANY_NAME } from "../companyConfig";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "../uploadLimits";
import { shouldNotifyStudentWhatsappDelivery } from "../utils/branchWhatsappAccounts";
import {
  invoiceInvoicedAmount,
  invoiceApprovedPaid,
  invoiceBalanceDue,
  isInvoiceFullyPaid,
  isInvoiceDeleted,
  isUnpaidInvoiceDeletable,
  evidenceDisplayAmount,
  evidencePaymentKind,
  evidencePaymentKindLabel,
  evidencePaymentKindClass,
  isFullPaymentReceiptAmount
} from "../invoicePaymentHelpers";
const PAYMENT_NOT_REFUNDABLE_NOTICE = "Payment is not refundable.";
const escapeInvoiceSvgText = (value) => String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const generateInvoiceImageDataUrl = async ({ invoice, student, paymentAccount }) => {
  try {
    const amount = `${invoice.currency} ${Number(invoice.amount || 0).toLocaleString()}`;
    const studentName = escapeInvoiceSvgText(student?.name || "Student");
    const description = escapeInvoiceSvgText(invoice.description || "");
    const dueDate = escapeInvoiceSvgText(invoice.dueDate || "-");
    const issuedDate = escapeInvoiceSvgText(invoice.issueDate || "-");
    const invoiceId = escapeInvoiceSvgText(invoice.id || "");
    const payLines = paymentAccount
      ? [
          escapeInvoiceSvgText(paymentAccount.bankName || ""),
          escapeInvoiceSvgText(`${paymentAccount.accountName || ""} · ${paymentAccount.accountNumber || ""}`)
        ].filter(Boolean)
      : [];
    const svgHeight = (payLines.length ? 760 : 680) + 36;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${svgHeight}" viewBox="0 0 1200 ${svgHeight}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#eef2ff" />
          <stop offset="100%" stop-color="#f8fafc" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="1200" height="${svgHeight}" fill="url(#bg)" />
      <rect x="40" y="40" width="1120" height="${svgHeight - 80}" rx="24" fill="#ffffff" stroke="#e2e8f0" />
      <text x="88" y="190" font-family="Arial, sans-serif" font-size="34" font-weight="700" fill="#1e293b">${escapeInvoiceSvgText(`${COMPANY_NAME} Invoice`)}</text>
      <text x="88" y="238" font-family="Arial, sans-serif" font-size="19" fill="#475569">Invoice ID: ${invoiceId}</text>
      <text x="88" y="290" font-family="Arial, sans-serif" font-size="17" fill="#64748b">Student</text>
      <text x="88" y="328" font-family="Arial, sans-serif" font-size="24" font-weight="600" fill="#0f172a">${studentName}</text>
      <text x="88" y="390" font-family="Arial, sans-serif" font-size="17" fill="#64748b">Description</text>
      <text x="88" y="428" font-family="Arial, sans-serif" font-size="22" fill="#0f172a">${description}</text>
      <text x="88" y="490" font-family="Arial, sans-serif" font-size="17" fill="#64748b">Issue Date</text>
      <text x="88" y="528" font-family="Arial, sans-serif" font-size="22" fill="#0f172a">${issuedDate}</text>
      <text x="88" y="570" font-family="Arial, sans-serif" font-size="17" fill="#64748b">Due Date</text>
      <text x="88" y="608" font-family="Arial, sans-serif" font-size="22" fill="#0f172a">${dueDate}</text>
      <rect x="760" y="240" width="340" height="220" rx="20" fill="#eef2ff" stroke="#c7d2fe" />
      <text x="790" y="310" font-family="Arial, sans-serif" font-size="17" fill="#4338ca">Total Amount</text>
      <text x="790" y="380" font-family="Arial, sans-serif" font-size="36" font-weight="700" fill="#312e81">${escapeInvoiceSvgText(amount)}</text>
      ${payLines.length ? `<text x="88" y="650" font-family="Arial, sans-serif" font-size="16" fill="#64748b">Pay to</text>
      <text x="88" y="688" font-family="Arial, sans-serif" font-size="19" fill="#0f172a">${payLines[0] || ""}</text>
      <text x="88" y="724" font-family="Arial, sans-serif" font-size="17" fill="#334155">${payLines[1] || ""}</text>` : ""}
      <text x="88" y="${svgHeight - 96}" font-family="Arial, sans-serif" font-size="14" font-weight="400" fill="#b8c0cc">${escapeInvoiceSvgText(PAYMENT_NOT_REFUNDABLE_NOTICE)}</text>
      <text x="760" y="${svgHeight - 60}" font-family="Arial, sans-serif" font-size="16" fill="#64748b">Generated by ${escapeInvoiceSvgText(COMPANY_NAME)}</text>
    </svg>`;
    const encodedSvg = btoa(unescape(encodeURIComponent(svg)));
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("invoice_image_render_failed"));
      img.src = `data:image/svg+xml;base64,${encodedSvg}`;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = svgHeight;
    const context = canvas.getContext("2d");
    if (!context) return "";
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const logo = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = "/assets/company-full-logo.png";
    });
    if (logo) {
      const logoMaxWidth = 360;
      const logoHeight = 66;
      context.drawImage(logo, 88, 72, logoMaxWidth, logoHeight);
    }
    return canvas.toDataURL("image/png");
  } catch {
    return "";
  }
};
const INVOICE_ATTACHMENT_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
]);

function invoiceProofUrl(inv) {
  const raw = String(inv?.paymentProofUrl || "").trim();
  return raw ? toAbsoluteAssetUrl(raw) || raw : "";
}

function evidenceProofUrl(evidence) {
  const raw = String(evidence?.url || "").trim();
  return raw ? toAbsoluteAssetUrl(raw) || raw : "";
}

function hasRejectedPaymentEvidence(inv) {
  return Boolean(String(inv?.paymentRejectionReason || "").trim());
}

function allocatePaymentAcrossInvoices(invoices, totalAmount) {
  const sorted = [...invoices].sort((a, b) => {
    const dateA = new Date(a?.issueDate || a?.dueDate || 0).getTime();
    const dateB = new Date(b?.issueDate || b?.dueDate || 0).getTime();
    if (dateA !== dateB) return dateA - dateB;
    return String(a?.id || "").localeCompare(String(b?.id || ""));
  });
  let remaining = totalAmount;
  const allocations = [];
  for (const inv of sorted) {
    if (remaining <= 0.009) break;
    const due = invoiceBalanceDue(inv);
    const alloc = Math.min(remaining, due);
    if (alloc > 0.009) {
      allocations.push({ invoice: inv, amount: alloc });
      remaining -= alloc;
    }
  }
  return { allocations, unallocated: remaining };
}

function collectInvoiceEvidenceItems(inv) {
  const items = [];
  const history = Array.isArray(inv?.paymentProofHistory) ? inv.paymentProofHistory : [];
  for (const entry of history) {
    const url = String(entry?.url || "").trim();
    const claimed = Number(entry?.claimedAmount);
    const approved = Number(entry?.approvedAmount);
    const hasAmount = (Number.isFinite(claimed) && claimed > 0) || (Number.isFinite(approved) && approved > 0);
    const isRefund = String(entry?.outcome || "").trim() === "refund";
    if (!url && !hasAmount && !isRefund) continue;
    items.push({
      url,
      name: String(entry?.name || "Payment evidence").trim(),
      uploadedAt: String(entry?.uploadedAt || "").trim(),
      outcome: String(entry?.outcome || (entry?.rejectionReason ? "rejected" : "superseded")).trim(),
      rejectionReason: String(entry?.rejectionReason || "").trim(),
      claimedAmount: entry?.claimedAmount,
      approvedAmount: entry?.approvedAmount,
      balanceDueAtUpload: entry?.balanceDueAtUpload,
      paidBeforeUpload: entry?.paidBeforeUpload,
      isCurrent: false
    });
  }
  const currentUrl = String(inv?.paymentProofUrl || "").trim();
  const status = String(inv?.status || "").trim();
  if (currentUrl) {
    let outcome = "pending";
    if (status === "Paid" && isInvoiceFullyPaid(inv)) outcome = "approved";
    else if (status === "Verifying") outcome = "pending";
    else if (hasRejectedPaymentEvidence(inv)) outcome = "rejected";
    items.push({
      url: currentUrl,
      name: String(inv?.paymentProofName || "Payment evidence").trim(),
      uploadedAt: String(inv?.paymentProofUploadedAt || inv?.updatedAt || inv?.issueDate || "").trim(),
      outcome,
      rejectionReason: String(inv?.paymentRejectionReason || "").trim(),
      claimedAmount: inv?.paymentProofClaimedAmount,
      balanceDueAtUpload: inv?.paymentProofBalanceDue,
      paidBeforeUpload: inv?.paymentProofPaidBefore,
      isCurrent: true
    });
  } else if (status === "Verifying") {
    const claimed = Number(inv?.paymentProofClaimedAmount);
    if (Number.isFinite(claimed) && claimed > 0) {
      items.push({
        url: "",
        name: String(inv?.paymentMethod || "").trim() === "Cash" ? "Cash payment" : "Payment evidence",
        uploadedAt: String(inv?.paymentProofUploadedAt || inv?.updatedAt || inv?.issueDate || "").trim(),
        outcome: "pending",
        rejectionReason: String(inv?.paymentRejectionReason || "").trim(),
        claimedAmount: inv?.paymentProofClaimedAmount,
        balanceDueAtUpload: inv?.paymentProofBalanceDue,
        paidBeforeUpload: inv?.paymentProofPaidBefore,
        isCurrent: true
      });
    }
  }
  return items;
}

function buildPaymentTableRows(invoices) {
  const rows = [];
  for (const inv of invoices) {
    const evidences = collectInvoiceEvidenceItems(inv);
    if (evidences.length === 0 && invoiceApprovedPaid(inv) > 0) {
      evidences.push({
        url: String(inv?.paymentProofUrl || "").trim(),
        name: String(inv?.paymentProofName || "Payment").trim(),
        uploadedAt: String(inv?.paidAmountRecordedAt || inv?.updatedAt || inv?.issueDate || "").trim(),
        outcome: "approved",
        rejectionReason: "",
        approvedAmount: invoiceApprovedPaid(inv),
        claimedAmount: inv?.paymentProofClaimedAmount,
        isCurrent: false
      });
    }
    evidences.forEach((evidence, idx) => {
      const outcome = String(evidence?.outcome || "").trim();
      if (outcome === "superseded") return;
      if (outcome !== "approved" && outcome !== "pending" && outcome !== "rejected" && outcome !== "refund") return;
      rows.push({
        invoice: inv,
        evidence,
        rowKey: `inv-${inv.id}-ev-${idx}-${evidence.uploadedAt || idx}`
      });
    });
  }
  return rows;
}

function isImageProof(url, name) {
  const hint = `${String(name || "")} ${String(url || "")}`.toLowerCase();
  if (hint.includes("data:image/")) return true;
  return /\.(png|jpe?g|gif|webp|bmp)$/i.test(hint.split("?")[0]);
}

function isPdfProof(url, name) {
  const hint = `${String(name || "")} ${String(url || "")}`.toLowerCase();
  return hint.includes("application/pdf") || /\.pdf$/i.test(hint.split("?")[0]);
}

function invoiceLedgerAmount(inv) {
  return invoiceInvoicedAmount(inv);
}

function invoiceAllowsAmountChange(inv) {
  if (!inv || inv.isWaveOff) return false;
  if (isInvoiceDeleted(inv)) return false;
  const status = String(inv?.status || "").trim();
  if (status === "Wave-off Pending" || status === "Waived" || status === "Wave-off Rejected") return false;
  if (status === "Verifying") return false;
  return true;
}

function formatPaymentTableDate(inv, evidence) {
  const raw = String(
    evidence?.uploadedAt ||
    inv?.paidAmountRecordedAt ||
    inv?.updatedAt ||
    inv?.issueDate ||
    ""
  ).trim();
  if (!raw) return "—";
  const datePart = raw.includes("T") ? raw.split("T")[0] : raw.slice(0, 10);
  return datePart || "—";
}

function getPaymentApprovalLabel(inv, evidence) {
  if (evidence) return getEvidenceApprovalLabel(evidence, inv);
  const status = String(inv?.status || "").trim();
  if (status === "Paid") return "Approved";
  if (status === "Partially Paid") return "Partially paid";
  if (status === "Verifying") return "Not approved";
  return "Pending";
}

function getEvidenceApprovalLabel(evidence, inv) {
  if (!evidence) return getPaymentApprovalLabel(inv);
  const outcome = String(evidence.outcome || "").trim();
  if (outcome === "refund") return "Refunded";
  if (outcome === "approved") return "Approved";
  if (outcome === "rejected") return "Rejected";
  if (outcome === "pending" || String(inv?.status || "").trim() === "Verifying") return "Not approved";
  return "Pending";
}

function getPaymentApprovalClass(label) {
  if (label === "Approved") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (label === "Refunded") return "bg-rose-50 text-rose-700 border-rose-200";
  if (label === "Partially paid") return "bg-violet-50 text-violet-700 border-violet-200";
  if (label === "Rejected") return "bg-rose-50 text-rose-700 border-rose-200";
  if (label === "Not approved") return "bg-blue-50 text-blue-700 border-blue-200";
  return "bg-amber-50 text-amber-700 border-amber-200";
}

const LEDGER_TABLE_COLUMNS = [
  { key: "invoice", label: "Invoice", className: "min-w-[180px]" },
  { key: "status", label: "Status", className: "min-w-[110px]" },
  { key: "balance", label: "Balance", className: "min-w-[100px] text-right" }
];

const PAYMENTS_TABLE_COLUMNS = [
  { key: "date", label: "Date", className: "min-w-[100px] whitespace-nowrap" },
  { key: "status", label: "Status", className: "min-w-[110px]" },
  { key: "amount", label: "Amount", className: "min-w-[100px] text-right tabular-nums" }
];

const CLICKABLE_ROW_CLASS = dt.rowInteractive;

function sortInvoicesForLedger(invoices) {
  return [...(invoices || [])].sort((a, b) => {
    const dateA = new Date(a?.issueDate || a?.dueDate || 0).getTime();
    const dateB = new Date(b?.issueDate || b?.dueDate || 0).getTime();
    if (dateA !== dateB) return dateA - dateB;
    return String(a?.id || "").localeCompare(String(b?.id || ""));
  });
}

function paymentMethodLabel(evidence, inv) {
  const evidenceName = String(evidence?.name || "").trim();
  if (evidenceName === "Cash payment") return "Cash";
  const method = String(inv?.paymentMethod || "").trim();
  if (method) return method;
  return evidenceProofUrl(evidence) ? "Bank transfer" : "—";
}

const FinanceModule = ({
  student,
  userRole,
  paymentAccounts = [],
  onCreateInvoice,
  onUpdateInvoice,
  onMergeInvoice,
  onNotify,
  openCreateInvoice,
  onOpenCreateInvoiceConsumed,
  counselorCanAcceptPayments = false,
  currentUser = null,
  authenticatedUser = null,
}) => {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newAmount, setNewAmount] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCurrency, setNewCurrency] = useState("LKR");
  const [newDueDate, setNewDueDate] = useState("");
  const [newIssueDate, setNewIssueDate] = useState(() => getLocalDateIso());
  const [newAttachmentLink, setNewAttachmentLink] = useState("");
  const [newAttachmentFile, setNewAttachmentFile] = useState(null);
  const [newPaymentAccountId, setNewPaymentAccountId] = useState("");
  const [newIsWaveOff, setNewIsWaveOff] = useState(false);
  const [newWaveOffReason, setNewWaveOffReason] = useState("");
  const [resolvedPaymentAccounts, setResolvedPaymentAccounts] = useState(
    Array.isArray(paymentAccounts) ? paymentAccounts : []
  );
  const [createError, setCreateError] = useState("");
  const [isCreatingInvoice, setIsCreatingInvoice] = useState(false);
  const { rates: exchangeRates, updatedAt: rateUpdatedAt, live: ratesLive } = useExchangeRates();

  const [studentInvoices, setStudentInvoices] = useState([]);
  const [invoicesLoading, setInvoicesLoading] = useState(true);
  const [refundRows, setRefundRows] = useState([]);
  const [refundsLoading, setRefundsLoading] = useState(true);
  const [refundDialog, setRefundDialog] = useState({
    open: false,
    amount: "",
    currency: "LKR",
    invoiceId: "",
    reason: "",
    saving: false,
    error: "",
  });
  const [amountChangeRows, setAmountChangeRows] = useState([]);
  const [amountChangeDialog, setAmountChangeDialog] = useState({
    open: false,
    invoice: null,
    amount: "",
    reason: "",
    saving: false,
    error: "",
  });

  const loadStudentInvoices = useCallback(async () => {
    const sid = String(student?.id || "").trim();
    if (!sid) { setStudentInvoices([]); setInvoicesLoading(false); return; }
    setInvoicesLoading(true);
    const result = await getInvoicesByStudentId(sid);
    if (result.ok) setStudentInvoices(result.data);
    setInvoicesLoading(false);
  }, [student?.id]);

  useEffect(() => { loadStudentInvoices(); }, [loadStudentInvoices]);

  const loadRefundRows = useCallback(async () => {
    const sid = String(student?.id || "").trim();
    if (!sid) {
      setRefundRows([]);
      setRefundsLoading(false);
      return;
    }
    setRefundsLoading(true);
    const result = await getRefundRequests({ studentId: sid });
    if (result.ok) setRefundRows(result.data);
    setRefundsLoading(false);
  }, [student?.id]);

  useEffect(() => { loadRefundRows(); }, [loadRefundRows]);

  const loadAmountChangeRows = useCallback(async () => {
    const sid = String(student?.id || "").trim();
    if (!sid) {
      setAmountChangeRows([]);
      return;
    }
    const result = await getInvoiceAmountChangeRequests({ studentId: sid, pendingOnly: true });
    if (result.ok) setAmountChangeRows(result.data);
  }, [student?.id]);

  useEffect(() => { loadAmountChangeRows(); }, [loadAmountChangeRows]);

  const paidInvoicesForRefund = studentInvoices.filter((inv) => invoiceApprovedPaid(inv) > 0.009);
  const pendingAmountChangeInvoiceIds = new Set(
    (amountChangeRows || [])
      .filter((row) => String(row.status || "").trim().toLowerCase() === "pending")
      .map((row) => String(row.invoiceId || "").trim())
      .filter(Boolean)
  );

  const handleSubmitRefundRequest = async () => {
    const requesterId = String(currentUser?.id || authenticatedUser?.id || "").trim();
    const requesterName = String(
      currentUser?.username || currentUser?.name || authenticatedUser?.username || authenticatedUser?.name || userRole
    ).trim();
    const amount = Number(refundDialog.amount);
    if (!requesterId) {
      setRefundDialog((prev) => ({ ...prev, error: "Your user id is required to submit a request." }));
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setRefundDialog((prev) => ({ ...prev, error: "Enter a valid refund amount." }));
      return;
    }
    if (!String(refundDialog.reason || "").trim()) {
      setRefundDialog((prev) => ({ ...prev, error: "Reason is required." }));
      return;
    }
    setRefundDialog((prev) => ({ ...prev, saving: true, error: "" }));
    const result = await createRefundRequest({
      studentId: student.id,
      studentName: student.name,
      amount,
      currency: refundDialog.currency,
      invoiceId: refundDialog.invoiceId,
      reason: String(refundDialog.reason || "").trim(),
      requestedByUserId: requesterId,
      requestedByName: requesterName,
      requestedByRole: userRole,
    });
    if (!result.ok) {
      setRefundDialog((prev) => ({ ...prev, saving: false, error: result.error || "Failed to submit refund request." }));
      return;
    }
    setRefundDialog({ open: false, amount: "", currency: "LKR", invoiceId: "", reason: "", saving: false, error: "" });
    onNotify?.(
      "Refund request submitted",
      "Your refund request was sent for manager approval. Track it under My Requests.",
      "info"
    );
    loadRefundRows();
  };

  const handleSubmitInvoiceAmountChange = async () => {
    const requesterId = String(currentUser?.id || authenticatedUser?.id || "").trim();
    const requesterName = String(
      currentUser?.username || currentUser?.name || authenticatedUser?.username || authenticatedUser?.name || userRole
    ).trim();
    const invoice = amountChangeDialog.invoice;
    const amount = Number(amountChangeDialog.amount);
    if (!requesterId) {
      setAmountChangeDialog((prev) => ({ ...prev, error: "Your user id is required to submit a request." }));
      return;
    }
    if (!invoice?.id) {
      setAmountChangeDialog((prev) => ({ ...prev, error: "Select an invoice to update." }));
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setAmountChangeDialog((prev) => ({ ...prev, error: "Enter a valid invoice amount." }));
      return;
    }
    if (!String(amountChangeDialog.reason || "").trim()) {
      setAmountChangeDialog((prev) => ({ ...prev, error: "Reason is required." }));
      return;
    }
    setAmountChangeDialog((prev) => ({ ...prev, saving: true, error: "" }));
    const result = await createInvoiceAmountChangeRequest({
      invoiceId: invoice.id,
      studentId: student.id,
      studentName: student.name,
      requestedAmount: amount,
      reason: String(amountChangeDialog.reason || "").trim(),
      requestedByUserId: requesterId,
      requestedByName: requesterName,
      requestedByRole: userRole,
    });
    if (!result.ok) {
      setAmountChangeDialog((prev) => ({ ...prev, saving: false, error: result.error || "Failed to submit amount change request." }));
      return;
    }
    setAmountChangeDialog({ open: false, invoice: null, amount: "", reason: "", saving: false, error: "" });
    setIsDetailsModalOpen(false);
    onNotify?.(
      "Amount change submitted",
      "Your invoice amount change was sent for admin approval. Track it under My Requests and Team Requests.",
      "info"
    );
    loadAmountChangeRows();
  };

  useEffect(() => {
    setResolvedPaymentAccounts(Array.isArray(paymentAccounts) ? paymentAccounts : []);
  }, [paymentAccounts]);

  const refreshPaymentAccounts = useCallback(() => {
    return getPaymentAccounts().then((result) => {
      if (result.ok && Array.isArray(result.data)) {
        setResolvedPaymentAccounts(result.data);
      }
      return result;
    });
  }, []);

  const paymentAccountsLoadedForOpenRef = useRef(false);

  useEffect(() => {
    if (!isCreateOpen) {
      paymentAccountsLoadedForOpenRef.current = false;
      return;
    }
    if (paymentAccountsLoadedForOpenRef.current) return;
    paymentAccountsLoadedForOpenRef.current = true;
    refreshPaymentAccounts();
  }, [isCreateOpen, refreshPaymentAccounts]);

  const closeCreateModal = useCallback(() => {
    setIsCreateOpen(false);
    onOpenCreateInvoiceConsumed?.();
  }, [onOpenCreateInvoiceConsumed]);
  const activeInvoicesForTotals = studentInvoices.filter((inv) => !isInvoiceDeleted(inv));
  const totalInvoiced = activeInvoicesForTotals.reduce(
    (acc, inv) => acc + invoiceLedgerAmount(inv) * (exchangeRates[inv.currency] || 1),
    0
  );
  const totalPaid = activeInvoicesForTotals.reduce(
    (acc, inv) => acc + invoiceApprovedPaid(inv) * (exchangeRates[inv.currency] || 1),
    0
  );
  const totalPending = activeInvoicesForTotals.reduce(
    (acc, inv) => acc + invoiceBalanceDue(inv) * (exchangeRates[inv.currency] || 1),
    0
  );
  const resetCreateForm = () => {
    setNewAmount("");
    setNewDesc("");
    setNewDueDate("");
    setNewIssueDate(getLocalDateIso());
    setNewAttachmentLink("");
    setNewAttachmentFile(null);
    setNewPaymentAccountId("");
    setNewIsWaveOff(false);
    setNewWaveOffReason("");
    setCreateError("");
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!onCreateInvoice) return;
    setCreateError("");
    if (newIsWaveOff) {
      const reasonTrimmed = String(newWaveOffReason || "").trim();
      if (!reasonTrimmed) {
        setCreateError("Wave-off reason is required.");
        return;
      }
    } else if (!newAmount || Number(newAmount) <= 0) {
      setCreateError("Enter a valid invoice amount.");
      return;
    }
    const linkTrimmed = String(newAttachmentLink || "").trim();
    if (linkTrimmed && !/^https?:\/\//i.test(linkTrimmed)) {
      setCreateError("Reference link must start with http:// or https://");
      return;
    }
    if (newAttachmentFile) {
      if (newAttachmentFile.type && !INVOICE_ATTACHMENT_TYPES.has(newAttachmentFile.type)) {
        setCreateError("Unsupported attachment. Use PDF, JPG, PNG, DOC, or DOCX.");
        return;
      }
      if (newAttachmentFile.size > MAX_UPLOAD_BYTES) {
        setCreateError(`Attachment must be under ${MAX_UPLOAD_LABEL}.`);
        return;
      }
    }
    const effectiveDate = String(newIssueDate || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
      setCreateError("Select a valid effective date.");
      return;
    }
    setIsCreatingInvoice(true);
    setIsCreateOpen(false);
    onNotify?.(
      newIsWaveOff ? "Wave-off request submitted" : "Generating invoice",
      newIsWaveOff
        ? "Your wave-off request was submitted for manager approval."
        : "Creating the invoice and sending it to the student via WhatsApp when possible.",
      "info",
      student?.id ? { studentId: student.id, view: "finance" } : null,
      7e3
    );
    const newInv = {
      id: `INV-${Date.now()}`,
      studentId: student.id,
      amount: newIsWaveOff ? 0 : parseFloat(newAmount),
      currency: newCurrency,
      description: newDesc,
      issueDate: effectiveDate,
      dueDate: newIsWaveOff ? effectiveDate : newDueDate,
      status: newIsWaveOff ? "Wave-off Pending" : "Pending",
      isWaveOff: newIsWaveOff || undefined,
      waveOffReason: newIsWaveOff ? String(newWaveOffReason || "").trim() : undefined,
    };
    const selectedAccount = newIsWaveOff ? null : resolvedPaymentAccounts.find((a) => String(a.id) === String(newPaymentAccountId));
    let invoiceAttachmentDataUrl;
    if (newAttachmentFile) {
      invoiceAttachmentDataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("read_error"));
        reader.readAsDataURL(newAttachmentFile);
      }).catch(() => "");
      if (!invoiceAttachmentDataUrl) {
        setCreateError("Unable to read attachment file.");
        setIsCreatingInvoice(false);
        setIsCreateOpen(true);
        return;
      }
    }
    const invoiceImageDataUrl = newIsWaveOff
      ? ""
      : await generateInvoiceImageDataUrl({ invoice: newInv, student, paymentAccount: selectedAccount });
    const result = await onCreateInvoice({
      ...newInv,
      attachmentLink: linkTrimmed || void 0,
      paymentAccountId: newIsWaveOff ? void 0 : newPaymentAccountId || void 0,
      invoiceAttachmentDataUrl: invoiceAttachmentDataUrl || void 0,
      invoiceAttachmentName: newAttachmentFile?.name,
      receiptImageDataUrl: invoiceImageDataUrl || void 0,
      receiptImageName: `${newInv.id}.png`
    });
    setIsCreatingInvoice(false);
    if (!result?.ok) {
      setCreateError(result?.error || "Failed to create invoice.");
      setIsCreateOpen(true);
      return;
    }
    resetCreateForm();
    if (newIsWaveOff) {
      onNotify?.(
        "Wave-off request submitted",
        `Wave-off request ${result?.data?.id || newInv.id} is pending manager approval.`,
        "success",
        student?.id ? { studentId: student.id, view: "finance" } : null,
        7e3
      );
    } else {
      onNotify?.(
        "Invoice generated",
        `Invoice ${result?.data?.id || newInv.id} is ready.`,
        "success",
        student?.id ? { studentId: student.id, view: "finance" } : null,
        7e3
      );
      showInvoiceCreationWhatsappResult(result?.data);
    }
    loadStudentInvoices();
  };
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState([]);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [detailsInvoice, setDetailsInvoice] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState("card");
  const [paymentProofFile, setPaymentProofFile] = useState(null);
  const [paymentClaimedAmount, setPaymentClaimedAmount] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [rejectModal, setRejectModal] = useState({ open: false, invoice: null, reason: "", error: "" });
  const [evidenceModal, setEvidenceModal] = useState({ open: false, invoice: null, evidence: null, paidAmount: "", error: "", saving: false });
  const [isRejecting, setIsRejecting] = useState(false);
  const [resendingInvoiceId, setResendingInvoiceId] = useState("");
  const [deletingInvoiceId, setDeletingInvoiceId] = useState("");
  const [whatsappNotification, setWhatsappNotification] = useState({ show: false, message: "" });
  const showWhatsappNotification = (message) => {
    setWhatsappNotification({ show: true, message });
    setTimeout(() => setWhatsappNotification({ show: false, message: "" }), 4e3);
  };
  const showInvoiceWhatsappResult = (result, decisionLabel) => {
    const ws = result?.invoiceWhatsappNotification?.whatsapp;
    if (ws?.status === "sent") {
      showWhatsappNotification(
        `Invoice payment evidence was ${decisionLabel}. WhatsApp sent to the student from the counselor's linked account.`
      );
    } else if (ws?.status === "failed" || ws?.status === "skipped") {
      const detail = ws?.reason ? ` ${ws.reason}` : "";
      showWhatsappNotification(
        `Invoice payment evidence was ${decisionLabel}. WhatsApp was not sent.${detail}`
      );
    }
  };
  const showInvoiceCreationWhatsappResult = (invoice) => {
    const ws = invoice?.whatsappDelivery;
    if (!ws) return;
    const invoiceId = String(invoice?.id || "").trim() || "invoice";
    const detail = ws?.reason ? ` ${ws.reason}` : "";
    if (ws.status === "sent") {
      onNotify?.(
        "WhatsApp sent",
        `Invoice ${invoiceId} was sent to the student via WhatsApp.`,
        "success",
        student?.id ? { studentId: student.id, view: "finance" } : null,
        7e3
      );
    } else if (ws.status === "failed" || ws.status === "skipped") {
      onNotify?.(
        "WhatsApp not sent",
        `Invoice ${invoiceId} was created but WhatsApp delivery did not complete.${detail}`,
        "warning",
        student?.id ? { studentId: student.id, view: "finance" } : null,
        9e3
      );
    }
  };
  const renderInvoiceWhatsappStatus = (inv) => {
    const ws = inv?.whatsappDelivery;
    if (!ws || !isStaff) return null;
    const status = String(ws.status || "").trim().toLowerCase();
    const label =
      status === "sent"
        ? "Sent via WhatsApp"
        : status === "failed"
          ? "WhatsApp failed"
          : status === "skipped"
            ? "WhatsApp skipped"
            : "WhatsApp pending";
    const badgeClass =
      status === "sent"
        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
        : status === "failed"
          ? "bg-rose-50 text-rose-700 border-rose-200"
          : "bg-amber-50 text-amber-700 border-amber-200";
    return /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [
        /* @__PURE__ */ jsx(MessageCircle, { size: 14, className: "text-slate-500" }),
        /* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-700", children: "WhatsApp delivery" }),
        /* @__PURE__ */ jsx("span", { className: `inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${badgeClass}`, children: label })
      ] }),
      ws.reason ? /* @__PURE__ */ jsx("p", { className: "text-slate-600", children: ws.reason }) : null,
      ws.sentAt ? /* @__PURE__ */ jsxs("p", { className: "text-slate-500", children: ["Last attempt: ", String(ws.sentAt).replace("T", " ").slice(0, 19)] }) : null
    ] });
  };
  const handlePayClick = (invoice) => {
    setSelectedInvoiceIds([String(invoice.id)]);
    setIsPaymentModalOpen(true);
    setPaymentMethod(canUploadEvidence ? "upload" : "card");
    setPaymentProofFile(null);
    setPaymentClaimedAmount("");
    setPaymentError("");
  };
  const handleOpenDetails = (invoice) => {
    setDetailsInvoice(invoice);
    setIsDetailsModalOpen(true);
  };
  const handlePaymentSubmit = async () => {
    if (!onUpdateInvoice) return;
    const selectedInvoices = studentInvoices.filter((inv) => selectedInvoiceIds.includes(String(inv.id)));
    if (selectedInvoices.length === 0) {
      setPaymentError(isStudentView ? "Select at least one invoice for this receipt." : "Select at least one invoice for this evidence.");
      return;
    }
    const selectedCurrency = String(selectedInvoices[0]?.currency || "LKR").trim();
    if (selectedInvoices.some((inv) => String(inv?.currency || "LKR").trim() !== selectedCurrency)) {
      setPaymentError("Selected invoices must use the same currency.");
      return;
    }
    setPaymentError("");
    setIsSubmittingPayment(true);
    if (canUploadEvidence && paymentMethod === "card") {
      setPaymentError("Choose Bank Transfer or Cash and upload proof for verification.");
      setIsSubmittingPayment(false);
      return;
    }
    if (paymentMethod === "card") {
      if (selectedInvoices.length !== 1) {
        setPaymentError("Card payment can only be applied to one invoice at a time.");
        setIsSubmittingPayment(false);
        return;
      }
      const selectedInvoice = selectedInvoices[0];
      const result = await onUpdateInvoice({
        ...selectedInvoice,
        status: "Paid",
        paymentMethod: "Credit Card",
        generatedReceiptUrl: `REC-${selectedInvoice.id}.pdf`
      });
      if (!result?.ok) {
        setPaymentError(result?.error || "Failed to complete payment.");
        setIsSubmittingPayment(false);
        return;
      }
    } else {
      const selectedTotalBalance = selectedInvoices.reduce((sum, inv) => sum + invoiceBalanceDue(inv), 0);
      const claimedParsed = parseFloat(String(paymentClaimedAmount || "").trim());
      const isCashPayment = paymentMethod === "cash";
      if (!Number.isFinite(claimedParsed) || claimedParsed <= 0) {
        setPaymentError(isCashPayment ? "Enter the cash amount paid." : "Enter the amount shown on this receipt.");
        setIsSubmittingPayment(false);
        return;
      }
      if (claimedParsed > selectedTotalBalance + 0.009) {
        setPaymentError(`Amount cannot exceed the outstanding balance (${selectedTotalBalance.toLocaleString()}).`);
        setIsSubmittingPayment(false);
        return;
      }
      if (!isCashPayment && !paymentProofFile) {
        setPaymentError("Please upload payment proof.");
        setIsSubmittingPayment(false);
        return;
      }
      let dataUrl = "";
      let proofFileName = "";
      if (paymentProofFile) {
        const proofAllowedTypes = new Set([
          "application/pdf",
          "image/png",
          "image/jpeg",
          "image/jpg",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ]);
        if (paymentProofFile.type && !proofAllowedTypes.has(paymentProofFile.type)) {
          setPaymentError("Unsupported format. Use PDF, JPG, PNG, DOC, or DOCX.");
          setIsSubmittingPayment(false);
          return;
        }
        if (paymentProofFile.size > MAX_UPLOAD_BYTES) {
          setPaymentError(`Proof file must be under ${MAX_UPLOAD_LABEL}.`);
          setIsSubmittingPayment(false);
          return;
        }
        dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("read_error"));
          reader.readAsDataURL(paymentProofFile);
        }).catch(() => "");
        if (!dataUrl) {
          setPaymentError("Unable to read payment proof file.");
          setIsSubmittingPayment(false);
          return;
        }
        proofFileName = paymentProofFile.name;
      }
      const { allocations } = allocatePaymentAcrossInvoices(selectedInvoices, claimedParsed);
      if (allocations.length === 0) {
        setPaymentError("No balance available on the selected invoices.");
        setIsSubmittingPayment(false);
        return;
      }
      const paymentMethodLabel = isCashPayment ? "Cash" : "Bank Transfer";
      for (const { invoice, amount } of allocations) {
        const uploadResult = await uploadInvoicePaymentProof(
          invoice.id,
          dataUrl || null,
          proofFileName,
          {
            claimedAmount: amount,
            paymentMethod: paymentMethodLabel
          }
        );
        if (!uploadResult.ok) {
          setPaymentError(uploadResult.error || `Failed to submit payment for invoice ${invoice.id}.`);
          setIsSubmittingPayment(false);
          return;
        }
        const updateResult = await onUpdateInvoice(uploadResult.data);
        if (!updateResult?.ok) {
          setPaymentError(updateResult?.error || `Payment submitted for ${invoice.id} but status update failed.`);
          setIsSubmittingPayment(false);
          return;
        }
      }
      const paymentLabel = isCashPayment && !paymentProofFile ? "Cash payment" : "payment evidence";
      const invoiceLabel = allocations.length === 1
        ? `invoice ${allocations[0].invoice.id}`
        : `${allocations.length} invoices (${allocations.map(({ invoice }) => invoice.id).join(", ")})`;
      onNotify?.(
        isCashPayment && !paymentProofFile ? "Cash payment submitted" : "Evidence uploaded",
        `${isFullPaymentReceiptAmount(claimedParsed, selectedTotalBalance) ? "Full" : "Partial"} ${paymentLabel} (${selectedCurrency} ${claimedParsed.toLocaleString()}) for ${invoiceLabel} was submitted for review.`,
        "success"
      );
    }
    setIsSubmittingPayment(false);
    setIsPaymentModalOpen(false);
    setSelectedInvoiceIds([]);
    setPaymentProofFile(null);
    setPaymentClaimedAmount("");
    loadStudentInvoices();
  };
  const handleApprove = async (invoice, paidAmount) => {
    if (!onUpdateInvoice) return { ok: false, error: "Unable to update invoice." };
    const parsed = typeof paidAmount === "number" ? paidAmount : parseFloat(String(paidAmount || "").trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { ok: false, error: "Enter a valid amount greater than zero before approving." };
    }
    const balanceDue = invoiceBalanceDue(invoice);
    if (parsed > balanceDue + 0.009) {
      return {
        ok: false,
        error: `Receipt amount cannot exceed the outstanding balance (${balanceDue.toLocaleString()}).`,
      };
    }
    const result = await onUpdateInvoice({
      ...invoice,
      status: "Paid",
      paidAmount: parsed,
      generatedReceiptUrl: `REC-${invoice.id}.pdf`
    });
    if (result?.ok) {
      const approvedStatus = String(result?.data?.status || "").trim();
      onNotify?.(
        approvedStatus === "Partially Paid" ? "Partial payment approved" : "Payment approved",
        approvedStatus === "Partially Paid"
          ? `Partial payment for invoice ${invoice.id} was approved. You can upload evidence for the remaining balance.`
          : `Invoice ${invoice.id} payment evidence was approved.`,
        "success"
      );
      showInvoiceWhatsappResult(result, "approved");
      loadStudentInvoices();
    }
    return result;
  };
  const handleReject = async () => {
    const invoice = rejectModal.invoice;
    if (!onUpdateInvoice || !invoice) return;
    const reason = String(rejectModal.reason || "").trim();
    if (!reason) {
      setRejectModal((prev) => ({ ...prev, error: "Please enter a rejection reason." }));
      return;
    }
    setIsRejecting(true);
    const result = await onUpdateInvoice({
      ...invoice,
      status: "Pending",
      paymentRejectionReason: reason
    });
    setIsRejecting(false);
    if (!result?.ok) {
      setRejectModal((prev) => ({ ...prev, error: result?.error || "Failed to reject payment evidence." }));
      return;
    }
    onNotify?.(
      "Payment evidence rejected",
      `Invoice ${invoice.id} payment evidence was rejected.`,
      "info"
    );
    showInvoiceWhatsappResult(result, "rejected");
    setRejectModal({ open: false, invoice: null, reason: "", error: "" });
    setIsDetailsModalOpen(false);
    loadStudentInvoices();
  };
  const handleResendInvoiceWhatsapp = async (invoice) => {
    if (!invoice?.id || !isStaff) {
      onNotify?.(
        "WhatsApp resend unavailable",
        "This action is only available to staff users.",
        "warning"
      );
      return;
    }
    setResendingInvoiceId(String(invoice.id));
    const result = await resendInvoiceWhatsapp(invoice.id, { actorRole: userRole });
    setResendingInvoiceId("");
    if (!result?.ok) {
      onNotify?.("WhatsApp resend failed", result?.error || "Could not resend invoice via WhatsApp.", "error");
      return;
    }
    const ws = result?.whatsappDelivery;
    const detail = ws?.reason ? ` ${ws.reason}` : "";
    if (ws?.status === "sent") {
      onNotify?.("WhatsApp sent", `Invoice ${invoice.id} was resent to student via WhatsApp.`, "success");
    } else if (shouldNotifyStudentWhatsappDelivery(ws)) {
      onNotify?.("WhatsApp not sent", `Invoice ${invoice.id} resend did not complete.${detail}`, "warning");
    }
    loadStudentInvoices();
  };
  const getStatusColor = (status) => {
    switch (status) {
      case "Paid":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "Waived":
        return "bg-teal-50 text-teal-700 border-teal-200";
      case "Pending":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "Wave-off Pending":
        return "bg-orange-50 text-orange-700 border-orange-200";
      case "Wave-off Rejected":
        return "bg-rose-50 text-rose-700 border-rose-200";
      case "Verifying":
        return "bg-blue-50 text-blue-700 border-blue-200";
      case "Overdue":
        return "bg-rose-50 text-rose-700 border-rose-200";
      case "Partially Paid":
        return "bg-violet-50 text-violet-700 border-violet-200";
      case "Deleted":
        return "bg-slate-100 text-slate-500 border-slate-300";
      default:
        return "bg-slate-50 text-slate-700 border-slate-200";
    }
  };
  const roleNorm = String(userRole || "").trim().toLowerCase();
  const isCounselorStaff = isCounselorEquivalentAccountRole(userRole);
  const isStaff =
    ["admin", "manager", "team lead", "country coordinator", "accountant"].includes(roleNorm) || isCounselorStaff;
  const canDeleteUnpaid = canDeleteUnpaidInvoicePortalRole(userRole);
  const openCreateInvoiceHandledRef = useRef(false);
  useEffect(() => {
    if (!openCreateInvoice || !isStaff) {
      openCreateInvoiceHandledRef.current = false;
      return;
    }
    if (openCreateInvoiceHandledRef.current) return;
    openCreateInvoiceHandledRef.current = true;
    setIsCreateOpen(true);
    onOpenCreateInvoiceConsumed?.();
  }, [openCreateInvoice, isStaff, onOpenCreateInvoiceConsumed]);
  const canAcceptPayment = canReviewInvoicePaymentPortalRole(userRole, counselorCanAcceptPayments);
  const canUploadEvidence = canUploadInvoicePaymentEvidencePortalRole(userRole);
  const isStudentView = roleNorm === "student";
  const canRequestAmountChange = canRequestInvoiceAmountChangePortalRole(userRole);
  const invoiceHasDeliveryDetails = (inv) => Boolean(
    inv?.paymentAccount || inv?.attachmentLink || inv?.attachmentFileUrl || inv?.generatedReceiptUrl
  );
  const hasRejectedPaymentEvidenceOnInvoice = hasRejectedPaymentEvidence;
  const ledgerInvoices = sortInvoicesForLedger(studentInvoices);
  const paymentRows = buildPaymentTableRows(studentInvoices).sort((a, b) => {
    const dateA = new Date(a.evidence?.uploadedAt || 0).getTime();
    const dateB = new Date(b.evidence?.uploadedAt || 0).getTime();
    return dateB - dateA;
  });
  const pendingPaymentCount = paymentRows.filter((row) => {
    const inv = row.invoice;
    const evidence = row.evidence;
    return evidence.isCurrent && String(inv?.status || "").trim() === "Verifying";
  }).length;
  const {
    pageItems: paginatedLedgerInvoices,
    page: ledgerPage,
    setPage: setLedgerPage,
    pageSize: ledgerPageSize,
    setPageSize: setLedgerPageSize,
    totalRows: ledgerTotalRows,
  } = useClientPagination(ledgerInvoices, ledgerInvoices.length);
  const {
    pageItems: paginatedPaymentRows,
    page: paymentPage,
    setPage: setPaymentPage,
    pageSize: paymentPageSize,
    setPageSize: setPaymentPageSize,
    totalRows: paymentTotalRows,
  } = useClientPagination(paymentRows, paymentRows.length);
  const {
    pageItems: paginatedRefundRows,
    page: refundPage,
    setPage: setRefundPage,
    pageSize: refundPageSize,
    setPageSize: setRefundPageSize,
    totalRows: refundTotalRows,
  } = useClientPagination(refundRows, refundRows.length);
  const openEvidenceModal = (inv, evidence = null) => {
    const claimed = evidence?.claimedAmount ?? inv?.paymentProofClaimedAmount;
    const approved = evidence?.approvedAmount;
    const parsedClaimed = Number(claimed);
    const parsedApproved = Number(approved);
    let defaultAmount = "";
    if (Number.isFinite(parsedApproved) && parsedApproved > 0) {
      defaultAmount = String(parsedApproved);
    } else if (Number.isFinite(parsedClaimed) && parsedClaimed > 0) {
      defaultAmount = String(parsedClaimed);
    }
    setEvidenceModal({
      open: true,
      invoice: inv,
      evidence,
      paidAmount: defaultAmount,
      error: "",
      saving: false
    });
  };
  const closeEvidenceModal = () => setEvidenceModal({ open: false, invoice: null, evidence: null, paidAmount: "", error: "", saving: false });
  const canUploadForInvoice = (inv) => {
    if (!canUploadEvidence) return false;
    if (isInvoiceDeleted(inv)) return false;
    if (inv?.isWaveOff) return false;
    const status = String(inv?.status || "").trim();
    if (status === "Wave-off Pending" || status === "Waived" || status === "Wave-off Rejected") return false;
    if (isInvoiceFullyPaid(inv)) return false;
    return invoiceBalanceDue(inv) > 0.009;
  };
  const handleDeleteUnpaidInvoice = async (invoice) => {
    if (!invoice?.id || !canDeleteUnpaid || !isUnpaidInvoiceDeletable(invoice)) return;
    const invoiceId = String(invoice.id).trim();
    const confirmed = window.confirm(
      `Delete unpaid invoice ${invoiceId}? It will remain visible as Deleted for counselors and all users.`
    );
    if (!confirmed) return;
    setDeletingInvoiceId(invoiceId);
    const actorName = String(
      currentUser?.name || currentUser?.username || authenticatedUser?.username || authenticatedUser?.email || userRole || "Staff"
    ).trim();
    const result = await deleteUnpaidInvoice(invoiceId, {
      actorRole: userRole,
      actorId: String(currentUser?.id || authenticatedUser?.id || "").trim(),
      actorName,
    });
    setDeletingInvoiceId("");
    if (!result?.ok) {
      onNotify?.("Delete failed", result?.error || "Could not delete invoice.", "error");
      return;
    }
    const deleted = result.data;
    setStudentInvoices((prev) => prev.map((inv) => (String(inv.id) === String(deleted.id) ? deleted : inv)));
    onMergeInvoice?.(deleted);
    setDetailsInvoice(deleted);
    onNotify?.(
      "Invoice deleted",
      `Invoice ${deleted.id} was deleted and remains visible as Deleted.`,
      "success"
    );
  };
  const uploadableInvoices = studentInvoices.filter((inv) => canUploadForInvoice(inv));
  const selectedPaymentInvoices = uploadableInvoices.filter((inv) => selectedInvoiceIds.includes(String(inv.id)));
  const selectedPaymentCurrency = String(selectedPaymentInvoices[0]?.currency || "LKR").trim();
  const selectedPaymentTotalBalance = selectedPaymentInvoices.reduce((sum, inv) => sum + invoiceBalanceDue(inv), 0);
  const paymentAllocationPreview = selectedPaymentInvoices.length > 1 && Number.isFinite(parseFloat(String(paymentClaimedAmount || "").trim()))
    ? allocatePaymentAcrossInvoices(selectedPaymentInvoices, parseFloat(String(paymentClaimedAmount || "").trim()))
    : null;
  const togglePaymentInvoiceSelection = (invoiceId) => {
    const id = String(invoiceId);
    setSelectedInvoiceIds((prev) => {
      if (prev.includes(id)) {
        return prev.length === 1 ? prev : prev.filter((entry) => entry !== id);
      }
      return [...prev, id];
    });
    setPaymentProofFile(null);
    setPaymentClaimedAmount("");
    setPaymentError("");
  };
  const handleOpenAddEvidence = () => {
    if (uploadableInvoices.length === 0) {
      onNotify?.(
        "Cannot upload yet",
        "No invoices have an outstanding balance. Fully paid and wave-off invoices cannot take new evidence.",
        "info"
      );
      return;
    }
    handlePayClick(uploadableInvoices[0]);
  };
  const renderInvoiceDeliveryPanel = (inv) => {
    if (!inv || !invoiceHasDeliveryDetails(inv)) return null;
    return /* @__PURE__ */ jsxs("div", { className: "rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 space-y-3 text-sm", children: [
      /* @__PURE__ */ jsx("p", { className: "font-semibold text-indigo-900", children: isStudentView ? "How to pay this invoice" : "Invoice delivery details" }),
      inv.paymentAccount ? /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-white/80 bg-white/90 p-3 text-xs space-y-1", children: [
        /* @__PURE__ */ jsx("p", { className: "font-semibold text-slate-800", children: "Bank account" }),
        /* @__PURE__ */ jsxs("p", { children: [inv.paymentAccount.label, " · ", inv.paymentAccount.bankName] }),
        /* @__PURE__ */ jsxs("p", { className: "font-mono text-slate-900", children: [inv.paymentAccount.accountName, " — ", inv.paymentAccount.accountNumber] }),
        inv.paymentAccount.branch ? /* @__PURE__ */ jsxs("p", { children: ["Branch: ", inv.paymentAccount.branch] }) : null,
        inv.paymentAccount.currency ? /* @__PURE__ */ jsxs("p", { children: ["Currency: ", inv.paymentAccount.currency] }) : null,
        inv.paymentAccount.notes ? /* @__PURE__ */ jsxs("p", { className: "text-slate-600", children: [inv.paymentAccount.notes] }) : null
      ] }) : null,
      inv.attachmentLink ? /* @__PURE__ */ jsxs("p", { children: [
        /* @__PURE__ */ jsx("span", { className: "text-slate-600", children: "Reference link: " }),
        /* @__PURE__ */ jsx("a", { href: inv.attachmentLink, target: "_blank", rel: "noopener noreferrer", className: "text-indigo-700 font-semibold hover:underline break-all", children: inv.attachmentLink })
      ] }) : null,
      inv.attachmentFileUrl ? /* @__PURE__ */ jsxs("p", { children: [
        /* @__PURE__ */ jsx("span", { className: "text-slate-600", children: "Document: " }),
        /* @__PURE__ */ jsx("a", { href: inv.attachmentFileUrl, target: "_blank", rel: "noopener noreferrer", className: "text-indigo-700 font-semibold hover:underline", children: inv.attachmentFileName || "Download attachment" })
      ] }) : null,
      inv.generatedReceiptUrl ? /* @__PURE__ */ jsxs("p", { children: [
        /* @__PURE__ */ jsx("span", { className: "text-slate-600", children: "Invoice image: " }),
        /* @__PURE__ */ jsx("a", { href: inv.generatedReceiptUrl, target: "_blank", rel: "noopener noreferrer", className: "text-indigo-700 font-semibold hover:underline", children: "View invoice" })
      ] }) : null
    ] });
  };
  return /* @__PURE__ */ jsxs("div", { className: "space-y-6", children: [
    /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-1 md:grid-cols-3 gap-4", children: [
      /* @__PURE__ */ jsxs("div", { className: "bg-white p-5 rounded-xl border border-gray-200 shadow-sm", children: [
        /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3 mb-2", children: [
          /* @__PURE__ */ jsx("div", { className: "p-2 bg-indigo-50 text-indigo-600 rounded-lg", children: /* @__PURE__ */ jsx(FileText, { size: 20 }) }),
          /* @__PURE__ */ jsx("span", { className: "text-xs font-bold text-slate-400 uppercase", children: "Total Invoiced" })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("div", { className: "text-2xl font-bold text-slate-900", children: formatRawLKR(totalInvoiced) }),
          /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500 mt-1", children: [
            studentInvoices.length,
            " invoice",
            studentInvoices.length === 1 ? "" : "s"
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "bg-white p-5 rounded-xl border border-gray-200 shadow-sm", children: [
        /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3 mb-2", children: [
          /* @__PURE__ */ jsx("div", { className: "p-2 bg-emerald-50 text-emerald-600 rounded-lg", children: /* @__PURE__ */ jsx(CheckCircle, { size: 20 }) }),
          /* @__PURE__ */ jsx("span", { className: "text-xs font-bold text-slate-400 uppercase", children: "Total Paid" })
        ] }),
        /* @__PURE__ */ jsx("div", { className: "text-2xl font-bold text-slate-900", children: formatRawLKR(totalPaid) })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "bg-white p-5 rounded-xl border border-gray-200 shadow-sm", children: [
        /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3 mb-2", children: [
          /* @__PURE__ */ jsx("div", { className: "p-2 bg-amber-50 text-amber-600 rounded-lg", children: /* @__PURE__ */ jsx(Clock, { size: 20 }) }),
          /* @__PURE__ */ jsx("span", { className: "text-xs font-bold text-slate-400 uppercase", children: "Outstanding" })
        ] }),
        /* @__PURE__ */ jsx("div", { className: "text-2xl font-bold text-amber-600", children: formatRawLKR(totalPending) })
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "flex justify-between items-center", children: [
      /* @__PURE__ */ jsxs("div", { className: "space-y-1", children: [
        /* @__PURE__ */ jsxs("h3", { className: "font-bold text-slate-900 flex items-center gap-2", children: [
          /* @__PURE__ */ jsx(DollarSign, { size: 18, className: "text-slate-500" }),
          "Ledger & Payments"
        ] }),
        /* @__PURE__ */ jsxs("p", { className: "text-[10px] text-slate-400 flex items-center gap-1", children: [
          /* @__PURE__ */ jsx(Clock, { size: 10 }),
          " Rates updated: ",
          rateUpdatedAt,
          ratesLive ? "" : " (fallback)"
        ] }),
        /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400", children: PAYMENT_NOT_REFUNDABLE_NOTICE })
      ] }),
      isStaff && /* @__PURE__ */ jsxs(Button, { size: "sm", onClick: () => setIsCreateOpen(true), children: [
        /* @__PURE__ */ jsx(Plus, { size: 16, className: "mr-2" }),
        " Create Invoice"
      ] })
    ] }),
    isCreateOpen && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-50 overflow-y-auto overscroll-contain flex items-start justify-center py-8 px-4 bg-slate-900/60 backdrop-blur-sm", children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-100 shadow-2xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto my-auto", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex justify-between items-center mb-6", children: [
        /* @__PURE__ */ jsx("h3", { className: "font-bold text-lg text-slate-900", children: "New Invoice Details" }),
        /* @__PURE__ */ jsxs("button", { onClick: closeCreateModal, className: "text-slate-400 hover:text-slate-600", children: [
          /* @__PURE__ */ jsx("span", { className: "sr-only", children: "Close" }),
          /* @__PURE__ */ jsx("svg", { className: "w-5 h-5", fill: "none", stroke: "currentColor", viewBox: "0 0 24 24", children: /* @__PURE__ */ jsx("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: "2", d: "M6 18L18 6M6 6l12 12" }) })
        ] })
      ] }),
      /* @__PURE__ */ jsxs("form", { onSubmit: handleCreateSubmit, className: "grid grid-cols-1 md:grid-cols-2 gap-4", children: [
        createError ? /* @__PURE__ */ jsx("div", { className: "md:col-span-2 text-xs text-rose-600", children: createError }) : null,
        /* @__PURE__ */ jsxs("div", { className: "md:col-span-2", children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold text-slate-500 uppercase block mb-1", children: "Description" }),
          /* @__PURE__ */ jsx(
            "input",
            {
              required: true,
              type: "text",
              className: "w-full px-3 py-2 text-sm bg-white border border-gray-200 rounded-md outline-none focus:border-indigo-500",
              placeholder: "e.g. Visa Fee",
              value: newDesc,
              onChange: (e) => setNewDesc(e.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "md:col-span-2", children: [
          /* @__PURE__ */ jsxs("label", { className: "inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer", children: [
            /* @__PURE__ */ jsx("input", {
              type: "checkbox",
              className: "rounded border-gray-300 text-indigo-600 focus:ring-indigo-500",
              checked: newIsWaveOff,
              onChange: (e) => {
                const checked = e.target.checked;
                setNewIsWaveOff(checked);
                if (checked) {
                  setNewAmount("");
                  setNewPaymentAccountId("");
                  setNewDueDate("");
                } else {
                  setNewWaveOffReason("");
                }
              }
            }),
            /* @__PURE__ */ jsx("span", { className: "font-medium", children: "Wave-off invoice" }),
            /* @__PURE__ */ jsx("span", { className: "text-xs text-slate-500", children: "(requires manager approval)" })
          ] })
        ] }),
        newIsWaveOff ? /* @__PURE__ */ jsxs("div", { className: "md:col-span-2", children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold text-slate-500 uppercase block mb-1", children: "Wave-off reason" }),
          /* @__PURE__ */ jsx("textarea", {
            required: true,
            rows: 3,
            className: "w-full px-3 py-2 text-sm bg-white border border-gray-200 rounded-md outline-none focus:border-indigo-500 resize-y min-h-[80px]",
            placeholder: "Explain why this invoice should be waived…",
            value: newWaveOffReason,
            onChange: (e) => setNewWaveOffReason(e.target.value)
          })
        ] }) : null,
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold text-slate-500 uppercase block mb-1", children: "Amount" }),
          /* @__PURE__ */ jsx(
            "input",
            {
              required: !newIsWaveOff,
              disabled: newIsWaveOff,
              type: "number",
              className: "w-full px-3 py-2 text-sm bg-white border border-gray-200 rounded-md outline-none focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-400",
              placeholder: newIsWaveOff ? "Not required for wave-off" : "0.00",
              value: newAmount,
              onChange: (e) => setNewAmount(e.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold text-slate-500 uppercase block mb-1", children: "Currency" }),
          /* @__PURE__ */ jsxs(
            "select",
            {
              disabled: newIsWaveOff,
              className: "w-full px-3 py-2 text-sm bg-white border border-gray-200 rounded-md outline-none focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-400",
              value: newCurrency,
              onChange: (e) => setNewCurrency(e.target.value),
              children: [
                /* @__PURE__ */ jsx("option", { children: "LKR" }),
                /* @__PURE__ */ jsx("option", { children: "USD" }),
                /* @__PURE__ */ jsx("option", { children: "GBP" }),
                /* @__PURE__ */ jsx("option", { children: "CAD" }),
                /* @__PURE__ */ jsx("option", { children: "AUD" })
              ]
            }
          )
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold text-slate-500 uppercase block mb-1", children: "Effective Date" }),
          /* @__PURE__ */ jsx(
            "input",
            {
              required: true,
              type: "date",
              className: "w-full px-3 py-2 text-sm bg-white border border-gray-200 rounded-md outline-none focus:border-indigo-500",
              value: newIssueDate,
              onChange: (e) => setNewIssueDate(e.target.value)
            }
          ),
          /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500 mt-1.5", children: "Past dates are allowed. This is the invoice issue date." })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold text-slate-500 uppercase block mb-1", children: "Due Date" }),
          /* @__PURE__ */ jsx(
            "input",
            {
              required: !newIsWaveOff,
              disabled: newIsWaveOff,
              type: "date",
              className: "w-full px-3 py-2 text-sm bg-white border border-gray-200 rounded-md outline-none focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-400",
              value: newDueDate,
              onChange: (e) => setNewDueDate(e.target.value)
            }
          ),
          !newIsWaveOff ? /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500 mt-1.5", children: "Past dates are allowed." }) : null
        ] }),
        !newIsWaveOff ? /* @__PURE__ */ jsxs("div", { className: "md:col-span-2", children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold text-slate-500 uppercase block mb-1", children: "Payment account" }),
          /* @__PURE__ */ jsxs("select", {
            className: "w-full px-3 py-2 text-sm bg-white border border-gray-200 rounded-md outline-none focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-500",
            value: newPaymentAccountId,
            onChange: (e) => setNewPaymentAccountId(e.target.value),
            disabled: resolvedPaymentAccounts.length === 0,
            children: [
              /* @__PURE__ */ jsx("option", { value: "", children: resolvedPaymentAccounts.length === 0 ? "No accounts configured yet" : "None (no bank details on invoice)" }),
              resolvedPaymentAccounts.map((acct) => /* @__PURE__ */ jsxs("option", { value: acct.id, children: [
                acct.label,
                " — ",
                acct.bankName,
                " (",
                acct.currency || "LKR",
                ")"
              ] }, acct.id))
            ]
          }),
          resolvedPaymentAccounts.length === 0 ? /* @__PURE__ */ jsx("p", { className: "text-[11px] text-amber-700 mt-1.5", children: "Add bank accounts under Admin → Settings → Invoice payment accounts, then refresh this page." }) : null
        ] }) : null,
        /* @__PURE__ */ jsxs("div", { className: "md:col-span-2", children: [
          /* @__PURE__ */ jsxs("label", { className: "text-xs font-semibold text-slate-500 uppercase block mb-1 flex items-center gap-1", children: [
            /* @__PURE__ */ jsx(Link2, { size: 12 }),
            " Reference link (optional)"
          ] }),
          /* @__PURE__ */ jsx("input", {
            type: "url",
            className: "w-full px-3 py-2 text-sm bg-white border border-gray-200 rounded-md outline-none focus:border-indigo-500",
            placeholder: "https://…",
            value: newAttachmentLink,
            onChange: (e) => setNewAttachmentLink(e.target.value)
          })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "md:col-span-2", children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold text-slate-500 uppercase block mb-1", children: "Attachment for student (optional)" }),
          /* @__PURE__ */ jsxs("label", { className: "border-2 border-dashed border-gray-200 rounded-xl p-4 text-center hover:bg-slate-50 cursor-pointer transition-colors block", children: [
            /* @__PURE__ */ jsx("input", { type: "file", accept: ".jpg,.jpeg,.png,.pdf,.doc,.docx", className: "hidden", onChange: (event) => setNewAttachmentFile(event.target.files?.[0] || null) }),
            /* @__PURE__ */ jsx(Upload, { className: "mx-auto text-slate-400 mb-2", size: 22 }),
            /* @__PURE__ */ jsx("p", { className: "text-sm font-medium text-slate-600", children: newAttachmentFile ? newAttachmentFile.name : "Upload image, PDF, or document" }),
            /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 mt-1", children: `Sent with the invoice via WhatsApp when possible (max ${MAX_UPLOAD_LABEL})` })
          ] })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "md:col-span-2 flex gap-3 pt-2", children: [
          /* @__PURE__ */ jsx(Button, { type: "button", variant: "ghost", className: "flex-1", onClick: () => {
            closeCreateModal();
            resetCreateForm();
          }, children: "Cancel" }),
          /* @__PURE__ */ jsx(Button, { type: "submit", className: "flex-1", isLoading: isCreatingInvoice, children: newIsWaveOff ? "Submit for Approval" : "Issue Invoice" })
        ] })
      ] })
    ] }) }),
    /* @__PURE__ */ jsxs("div", { className: "space-y-2", children: [
      /* @__PURE__ */ jsx("h4", { className: "font-bold text-slate-800 text-sm", children: "Ledger" }),
      /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "All invoices for this student, oldest first. Click a row to view full details." })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: dt.card, children: [
      /* @__PURE__ */ jsx("div", { className: "px-4 py-3 border-b border-slate-100 bg-slate-50/80", children: /* @__PURE__ */ jsxs("p", { className: "text-xs font-semibold text-slate-600", children: [
        ledgerInvoices.length,
        " invoice",
        ledgerInvoices.length === 1 ? "" : "s",
        " · Totals shown in LKR using current exchange rates"
      ] }) }),
      /* @__PURE__ */ jsx("div", { className: dt.scroll, children: /* @__PURE__ */ jsxs("table", { className: dt.table, children: [
        /* @__PURE__ */ jsx("thead", { className: dt.head, children: /* @__PURE__ */ jsx("tr", { children: LEDGER_TABLE_COLUMNS.map((col) => /* @__PURE__ */ jsx("th", { scope: "col", className: `whitespace-nowrap ${dt.th} ${col.className || ""}`, children: col.label }, col.key)) }) }),
        /* @__PURE__ */ jsxs("tbody", { className: dt.body, children: [
          invoicesLoading ? /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", { colSpan: LEDGER_TABLE_COLUMNS.length, className: "text-center py-8 text-slate-400", children: "Loading…" }) }) : ledgerInvoices.length === 0 ? /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", { colSpan: LEDGER_TABLE_COLUMNS.length, className: "text-center py-8 text-slate-400", children: "No invoices found." }) }) : paginatedLedgerInvoices.map((inv) => {
            const balanceDue = invoiceBalanceDue(inv);
            const invoiceStatus = String(inv?.status || "—").trim() || "—";
            return /* @__PURE__ */ jsxs("tr", {
              className: `${CLICKABLE_ROW_CLASS}${invoiceStatus === "Deleted" ? " opacity-70" : ""}`,
              onClick: () => handleOpenDetails(inv),
              onKeyDown: (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  handleOpenDetails(inv);
                }
              },
              tabIndex: 0,
              role: "button",
              children: [
              /* @__PURE__ */ jsxs("td", { className: "px-4 py-3 font-medium text-slate-800", children: [
                /* @__PURE__ */ jsx("div", { className: `truncate max-w-[240px]${invoiceStatus === "Deleted" ? " line-through text-slate-500" : ""}`, children: inv.description || "Invoice" }),
                /* @__PURE__ */ jsx("div", { className: "font-mono text-[11px] text-slate-400 mt-0.5", children: inv.id })
              ] }),
              /* @__PURE__ */ jsx("td", { className: "px-4 py-3", children: /* @__PURE__ */ jsx("span", { className: `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap ${getStatusColor(invoiceStatus)}`, children: invoiceStatus }) }),
              /* @__PURE__ */ jsx("td", { className: "px-4 py-3 font-mono text-slate-900 tabular-nums text-right", children: invoiceStatus === "Deleted" ? /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-500", children: "Deleted" }) : isInvoiceFullyPaid(inv) ? /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-emerald-600", children: "Settled" }) : inv.isWaveOff && invoiceStatus === "Waived" ? /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-teal-700", children: "Waived" }) : /* @__PURE__ */ jsxs("span", { className: "font-semibold text-amber-700", children: [
                inv.currency,
                " ",
                balanceDue.toLocaleString()
              ] }) })
            ] }, inv.id);
          }),
          !invoicesLoading && ledgerInvoices.length > 0 ? /* @__PURE__ */ jsx("tr", { className: "bg-slate-50/90 border-t border-slate-200 text-xs text-slate-600", children: /* @__PURE__ */ jsxs("td", { className: "px-4 py-3 text-right", colSpan: LEDGER_TABLE_COLUMNS.length, children: [
            "Totals (LKR): Invoiced ",
            formatRawLKR(totalInvoiced),
            " · Paid ",
            formatRawLKR(totalPaid),
            " · Outstanding ",
            /* @__PURE__ */ jsx("span", { className: "font-semibold text-amber-700", children: formatRawLKR(totalPending) })
          ] }) }) : null
        ] })
      ] }) }),
      /* @__PURE__ */ jsx(DataTablePagination, {
        page: ledgerPage,
        pageSize: ledgerPageSize,
        totalRows: ledgerTotalRows,
        onPageChange: setLedgerPage,
        onPageSizeChange: setLedgerPageSize,
        rowLabel: "invoices",
        loading: invoicesLoading,
      })
    ] }),
    pendingPaymentCount > 0 && canAcceptPayment ? /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900", children: [
      /* @__PURE__ */ jsx("span", { className: "font-semibold", children: pendingPaymentCount }),
      " payment",
      pendingPaymentCount === 1 ? "" : "s",
      " awaiting review — click the highlighted row to review."
    ] }) : null,
    /* @__PURE__ */ jsxs("div", { className: "space-y-2 pt-2", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-start justify-between gap-3", children: [
        /* @__PURE__ */ jsxs("div", { className: "space-y-1", children: [
          /* @__PURE__ */ jsx("h4", { className: "font-bold text-slate-800 text-sm", children: "Payments" }),
          /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: isStudentView ? "One row per receipt. Click a row to view details, or add a new receipt at any time while a balance remains." : "One row per payment slip. Click a row to view evidence, approve, or reject. Add evidence at any time while a balance remains." })
        ] }),
        canUploadEvidence ? /* @__PURE__ */ jsxs(Button, { size: "sm", onClick: handleOpenAddEvidence, children: [
          /* @__PURE__ */ jsx(Plus, { size: 16, className: "mr-1.5" }),
          isStudentView ? "Add receipt" : "Add evidence"
        ] }) : null
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: dt.card, children: [
      /* @__PURE__ */ jsx("div", { className: "px-4 py-3 border-b border-slate-100 bg-slate-50/80", children: /* @__PURE__ */ jsxs("p", { className: "text-xs font-semibold text-slate-600", children: [
        paymentRows.length,
        " payment",
        paymentRows.length === 1 ? "" : "s",
        pendingPaymentCount > 0 ? ` · ${pendingPaymentCount} awaiting review` : ""
      ] }) }),
      /* @__PURE__ */ jsx("div", { className: dt.scroll, children: /* @__PURE__ */ jsxs("table", { className: dt.table, children: [
        /* @__PURE__ */ jsx("thead", { className: dt.head, children: /* @__PURE__ */ jsx("tr", { children: PAYMENTS_TABLE_COLUMNS.map((col) => /* @__PURE__ */ jsx("th", { scope: "col", className: `${dt.th} ${col.className || ""}`, children: col.label }, col.key)) }) }),
        /* @__PURE__ */ jsx("tbody", { className: dt.body, children: invoicesLoading ? /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", { colSpan: PAYMENTS_TABLE_COLUMNS.length, className: "text-center py-8 text-slate-400", children: "Loading…" }) }) : paymentRows.length === 0 ? /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", { colSpan: PAYMENTS_TABLE_COLUMNS.length, className: "text-center py-10", children: /* @__PURE__ */ jsxs("div", { className: "space-y-3", children: [
          /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-500", children: isStudentView ? "No payment receipts yet." : "No payment evidence yet." }),
          canUploadEvidence ? /* @__PURE__ */ jsxs(Button, { size: "sm", onClick: handleOpenAddEvidence, children: [
            /* @__PURE__ */ jsx(Upload, { size: 16, className: "mr-1.5" }),
            isStudentView ? "Add receipt" : "Add evidence"
          ] }) : null
        ] }) }) }) : paginatedPaymentRows.map((row) => {
          const inv = row.invoice;
          const evidence = row.evidence;
          const approvalLabel = getEvidenceApprovalLabel(evidence, inv);
          const approvalClass = getPaymentApprovalClass(approvalLabel);
          const rowAmount = evidenceDisplayAmount(evidence, inv);
          const isRefundRow = String(evidence?.outcome || "").trim() === "refund";
          const isPendingPayment = evidence.isCurrent && String(inv?.status || "").trim() === "Verifying";
          return /* @__PURE__ */ jsxs("tr", {
            className: `${CLICKABLE_ROW_CLASS} ${isPendingPayment ? "bg-blue-50/50" : ""} ${isRefundRow ? "bg-rose-50/40" : ""}`,
            onClick: () => !isRefundRow && openEvidenceModal(inv, evidence),
            onKeyDown: (event) => {
              if (isRefundRow) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openEvidenceModal(inv, evidence);
              }
            },
            tabIndex: isRefundRow ? -1 : 0,
            role: isRefundRow ? undefined : "button",
            children: [
            /* @__PURE__ */ jsx("td", { className: "px-4 py-3 whitespace-nowrap text-slate-800", children: formatPaymentTableDate(inv, evidence) }),
            /* @__PURE__ */ jsx("td", { className: "px-4 py-3", children: /* @__PURE__ */ jsx("span", { className: `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap ${approvalClass}`, children: approvalLabel }) }),
            /* @__PURE__ */ jsx("td", { className: `px-4 py-3 font-mono font-semibold tabular-nums text-right ${isRefundRow ? "text-rose-700" : "text-slate-900"}`, children: /* @__PURE__ */ jsxs("span", { children: [
              isRefundRow ? "−" : "",
              inv.currency,
              " ",
              rowAmount.toLocaleString()
            ] }) })
          ] }, row.rowKey);
        }) })
      ] }) }),
      /* @__PURE__ */ jsx(DataTablePagination, {
        page: paymentPage,
        pageSize: paymentPageSize,
        totalRows: paymentTotalRows,
        onPageChange: setPaymentPage,
        onPageSizeChange: setPaymentPageSize,
        rowLabel: "payments",
        loading: invoicesLoading,
      })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "space-y-2 pt-4", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-start justify-between gap-3", children: [
        /* @__PURE__ */ jsxs("div", { className: "space-y-1", children: [
          /* @__PURE__ */ jsx("h4", { className: "font-bold text-slate-800 text-sm", children: "Refunds" }),
          /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: isStaff ? "Request a refund with a reason. Approved refunds are processed by the accountant and reflected in the ledger." : "Refund requests submitted for this student." })
        ] }),
        isStaff ? /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "border-rose-200 text-rose-700 hover:bg-rose-50", onClick: () => setRefundDialog({ open: true, amount: "", currency: "LKR", invoiceId: "", reason: "", saving: false, error: "" }), children: [
          /* @__PURE__ */ jsx(Plus, { size: 16, className: "mr-1.5" }),
          "Request refund"
        ] }) : null
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: dt.card, children: [
      /* @__PURE__ */ jsx("div", { className: "px-4 py-3 border-b border-slate-100 bg-slate-50/80", children: /* @__PURE__ */ jsxs("p", { className: "text-xs font-semibold text-slate-600", children: [
        refundRows.length,
        " refund request",
        refundRows.length === 1 ? "" : "s"
      ] }) }),
      /* @__PURE__ */ jsx("div", { className: dt.scroll, children: /* @__PURE__ */ jsxs("table", { className: dt.table, children: [
        /* @__PURE__ */ jsx("thead", { className: dt.head, children: /* @__PURE__ */ jsxs("tr", { children: [
          /* @__PURE__ */ jsx("th", { scope: "col", className: dt.th, children: "Submitted" }),
          /* @__PURE__ */ jsx("th", { scope: "col", className: dt.th, children: "Amount" }),
          /* @__PURE__ */ jsx("th", { scope: "col", className: dt.th, children: "Status" }),
          /* @__PURE__ */ jsx("th", { scope: "col", className: `${dt.th} text-right`, children: "Reason" })
        ] }) }),
        /* @__PURE__ */ jsx("tbody", { className: dt.body, children: refundsLoading ? /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", { colSpan: 4, className: "text-center py-8 text-slate-400", children: "Loading…" }) }) : refundRows.length === 0 ? /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", { colSpan: 4, className: "text-center py-8 text-slate-400", children: "No refund requests yet." }) }) : paginatedRefundRows.map((row) => /* @__PURE__ */ jsxs("tr", { className: "hover:bg-slate-50/80", children: [
          /* @__PURE__ */ jsx("td", { className: "px-4 py-3 whitespace-nowrap text-slate-600 text-sm", children: String(row.requestedAt || "").slice(0, 10) || "—" }),
          /* @__PURE__ */ jsx("td", { className: "px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums", children: /* @__PURE__ */ jsxs("span", { children: [row.currency || "LKR", " ", Number(row.amount || 0).toLocaleString()] }) }),
          /* @__PURE__ */ jsx("td", { className: "px-4 py-3", children: /* @__PURE__ */ jsx("span", { className: `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap ${requestStatusBadgeClass(row.status)}`, children: requestStatusLabel(row.status) }) }),
          /* @__PURE__ */ jsx("td", { className: "px-4 py-3 text-right text-sm text-slate-600 max-w-[240px] truncate", title: row.reason || "", children: row.reason || "—" })
        ] }, row.id)) })
      ] }) }),
      /* @__PURE__ */ jsx(DataTablePagination, {
        page: refundPage,
        pageSize: refundPageSize,
        totalRows: refundTotalRows,
        onPageChange: setRefundPage,
        onPageSizeChange: setRefundPageSize,
        rowLabel: "refunds",
        loading: refundsLoading,
      })
    ] }),
    isDetailsModalOpen && detailsInvoice && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-50 overflow-y-auto overscroll-contain flex items-start justify-center py-8 px-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in", children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-100 shadow-2xl p-6 w-full max-w-lg scale-100 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto my-auto", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex justify-between items-center mb-4", children: [
        /* @__PURE__ */ jsx("h3", { className: "font-bold text-lg text-slate-900", children: "Invoice Details" }),
        /* @__PURE__ */ jsxs("button", { onClick: () => setIsDetailsModalOpen(false), className: "text-slate-400 hover:text-slate-600", children: [
          /* @__PURE__ */ jsx("span", { className: "sr-only", children: "Close" }),
          /* @__PURE__ */ jsx("svg", { className: "w-5 h-5", fill: "none", stroke: "currentColor", viewBox: "0 0 24 24", children: /* @__PURE__ */ jsx("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: "2", d: "M6 18L18 6M6 6l12 12" }) })
        ] })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "space-y-3 text-sm", children: [
        renderInvoiceDeliveryPanel(detailsInvoice),
        renderInvoiceWhatsappStatus(detailsInvoice),
        /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [
          /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Status:" }),
          /* @__PURE__ */ jsx("span", { className: `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${getStatusColor(String(detailsInvoice.status || "—").trim())}`, children: detailsInvoice.status || "—" })
        ] }),
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Invoice ID: " }),
          /* @__PURE__ */ jsx("span", { className: "font-mono text-slate-800", children: detailsInvoice.id })
        ] }),
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Description: " }),
          /* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-800", children: detailsInvoice.description })
        ] }),
        !isStudentView && detailsInvoice.createdByName ? /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Created by: " }),
          /* @__PURE__ */ jsx("span", { className: "text-slate-800", children: detailsInvoice.createdByName })
        ] }) : null,
        isInvoiceDeleted(detailsInvoice) ? /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1", children: [
          /* @__PURE__ */ jsx("p", { className: "text-xs font-semibold uppercase text-slate-600", children: "Deleted" }),
          /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-800", children: detailsInvoice.deletedByName
            ? `Deleted by ${detailsInvoice.deletedByName}${detailsInvoice.deletedByRole ? ` (${detailsInvoice.deletedByRole})` : ""}`
            : "This unpaid invoice was deleted." }),
          detailsInvoice.deletedAt ? /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500", children: [
            "Deleted on ",
            String(detailsInvoice.deletedAt).includes("T")
              ? String(detailsInvoice.deletedAt).split("T")[0]
              : String(detailsInvoice.deletedAt).slice(0, 10)
          ] }) : null
        ] }) : null,
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Invoiced: " }),
          /* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-800", children: detailsInvoice.isWaveOff ? "Wave-off (no charge)" : /* @__PURE__ */ jsxs(Fragment, { children: [
            detailsInvoice.currency,
            " ",
            invoiceLedgerAmount(detailsInvoice).toLocaleString(),
            detailsInvoice.currency !== "LKR" ? ` (≈ ${formatLKR(invoiceLedgerAmount(detailsInvoice), detailsInvoice.currency, exchangeRates)})` : ""
          ] }) })
        ] }),
        canRequestAmountChange && pendingAmountChangeInvoiceIds.has(String(detailsInvoice.id || "").trim()) ? /* @__PURE__ */ jsx("p", { className: "text-xs font-medium text-amber-700", children: "An amount change is pending admin approval in Team Requests." }) : null,
        detailsInvoice.isWaveOff && detailsInvoice.waveOffReason ? /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-orange-100 bg-orange-50/60 p-3", children: [
          /* @__PURE__ */ jsx("p", { className: "text-xs font-semibold uppercase text-orange-800 mb-1", children: "Wave-off reason" }),
          /* @__PURE__ */ jsx("p", { className: "text-sm text-orange-900 whitespace-pre-wrap", children: detailsInvoice.waveOffReason })
        ] }) : null,
        detailsInvoice.waveOffReviewNote ? /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-slate-200 bg-slate-50 p-3", children: [
          /* @__PURE__ */ jsx("p", { className: "text-xs font-semibold uppercase text-slate-600 mb-1", children: "Review note" }),
          /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-800 whitespace-pre-wrap", children: detailsInvoice.waveOffReviewNote })
        ] }) : null,
        invoiceApprovedPaid(detailsInvoice) > 0 ? /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Paid so far: " }),
          /* @__PURE__ */ jsxs("span", { className: "font-semibold text-emerald-700", children: [
            detailsInvoice.currency,
            " ",
            invoiceApprovedPaid(detailsInvoice).toLocaleString()
          ] })
        ] }) : null,
        !isInvoiceFullyPaid(detailsInvoice) ? /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Balance due: " }),
          /* @__PURE__ */ jsxs("span", { className: "font-semibold text-amber-700", children: [
            detailsInvoice.currency,
            " ",
            invoiceBalanceDue(detailsInvoice).toLocaleString()
          ] })
        ] }) : null,
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Issue date: " }),
          /* @__PURE__ */ jsx("span", { className: "text-slate-800", children: detailsInvoice.issueDate || "—" })
        ] }),
        /* @__PURE__ */ jsxs("p", { children: [
          /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Due date: " }),
          /* @__PURE__ */ jsx("span", { className: "text-slate-800", children: detailsInvoice.dueDate || "—" })
        ] }),
        /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 pt-1", children: PAYMENT_NOT_REFUNDABLE_NOTICE })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "flex gap-3 mt-6 flex-wrap", children: [
        canRequestAmountChange && invoiceAllowsAmountChange(detailsInvoice) && !pendingAmountChangeInvoiceIds.has(String(detailsInvoice.id || "").trim()) ? /* @__PURE__ */ jsxs(
          Button,
          {
            variant: "outline",
            className: "flex-1 min-w-[140px]",
            onClick: () => setAmountChangeDialog({
              open: true,
              invoice: detailsInvoice,
              amount: String(invoiceLedgerAmount(detailsInvoice) || ""),
              reason: "",
              saving: false,
              error: "",
            }),
            children: [
              /* @__PURE__ */ jsx(Pencil, { size: 14, className: "mr-1.5" }),
              "Edit amount"
            ]
          }
        ) : null,
        isStaff && !isInvoiceDeleted(detailsInvoice) ? /* @__PURE__ */ jsx(
          Button,
          {
            variant: "outline",
            className: "flex-1 min-w-[140px]",
            onClick: () => handleResendInvoiceWhatsapp(detailsInvoice),
            disabled: resendingInvoiceId === String(detailsInvoice.id),
            children: resendingInvoiceId === String(detailsInvoice.id) ? "Sending…" : "Resend WhatsApp"
          }
        ) : null,
        canDeleteUnpaid && isUnpaidInvoiceDeletable(detailsInvoice) ? /* @__PURE__ */ jsxs(
          Button,
          {
            variant: "outline",
            className: "flex-1 min-w-[140px] border-rose-200 text-rose-700 hover:bg-rose-50",
            onClick: () => handleDeleteUnpaidInvoice(detailsInvoice),
            disabled: deletingInvoiceId === String(detailsInvoice.id),
            children: [
              /* @__PURE__ */ jsx(Trash2, { size: 14, className: "mr-1.5" }),
              deletingInvoiceId === String(detailsInvoice.id) ? "Deleting…" : "Delete invoice"
            ]
          }
        ) : null,
        /* @__PURE__ */ jsx(Button, { variant: "ghost", className: "flex-1", onClick: () => setIsDetailsModalOpen(false), children: "Close" })
      ] })
    ] }) }),
    isPaymentModalOpen && selectedInvoiceIds.length > 0 && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-50 overflow-y-auto overscroll-contain flex items-start justify-center py-8 px-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in", children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-100 shadow-2xl p-6 w-full max-w-lg scale-100 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto my-auto", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex justify-between items-center mb-6", children: [
        /* @__PURE__ */ jsx("h3", { className: "font-bold text-lg text-slate-900", children: canUploadEvidence ? isStudentView ? "Upload receipt" : "Upload payment evidence" : "Process Payment" }),
        /* @__PURE__ */ jsxs("button", { onClick: () => {
          setIsPaymentModalOpen(false);
          setSelectedInvoiceIds([]);
        }, className: "text-slate-400 hover:text-slate-600", children: [
          /* @__PURE__ */ jsx("span", { className: "sr-only", children: "Close" }),
          /* @__PURE__ */ jsx("svg", { className: "w-5 h-5", fill: "none", stroke: "currentColor", viewBox: "0 0 24 24", children: /* @__PURE__ */ jsx("path", { strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: "2", d: "M6 18L18 6M6 6l12 12" }) })
        ] })
      ] }),
      canUploadEvidence && uploadableInvoices.length > 0 ? /* @__PURE__ */ jsxs("div", { className: "mb-6 space-y-2", children: [
        /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold text-slate-500 uppercase block", children: isStudentView ? "Apply receipt to invoice(s)" : "Apply evidence to invoice(s)" }),
        /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500", children: isStudentView ? "Select one or more open invoices. One receipt can cover multiple invoices — the amount is applied oldest first." : "Select one or more open invoices. One slip can cover multiple invoices — the amount is applied oldest first." }),
        /* @__PURE__ */ jsx("div", { className: "max-h-52 overflow-y-auto space-y-2 rounded-xl border border-gray-200 p-3 bg-slate-50/50", children: [...uploadableInvoices].sort((a, b) => {
          const dateA = new Date(a?.issueDate || a?.dueDate || 0).getTime();
          const dateB = new Date(b?.issueDate || b?.dueDate || 0).getTime();
          if (dateA !== dateB) return dateA - dateB;
          return String(a?.id || "").localeCompare(String(b?.id || ""));
        }).map((inv) => {
          const checked = selectedInvoiceIds.includes(String(inv.id));
          const balanceDue = invoiceBalanceDue(inv);
          const rejected = hasRejectedPaymentEvidenceOnInvoice(inv);
          const verifying = String(inv?.status || "").trim() === "Verifying";
          return /* @__PURE__ */ jsxs("label", { className: `flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${checked ? "border-indigo-300 bg-indigo-50/80" : "border-transparent bg-white hover:border-slate-200"}`, children: [
            /* @__PURE__ */ jsx("input", { type: "checkbox", className: "mt-1 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500", checked, onChange: () => togglePaymentInvoiceSelection(inv.id) }),
            /* @__PURE__ */ jsxs("div", { className: "min-w-0 flex-1", children: [
              /* @__PURE__ */ jsxs("p", { className: "text-sm font-medium text-slate-900 truncate", children: [
                inv.description || "Invoice",
                " · ",
                /* @__PURE__ */ jsx("span", { className: "font-mono text-slate-600", children: inv.id })
              ] }),
              /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500 mt-0.5", children: [
                "Balance ",
                inv.currency || "LKR",
                " ",
                balanceDue.toLocaleString(),
                inv.issueDate ? ` · Issued ${inv.issueDate}` : ""
              ] }),
              rejected ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600 mt-1", children: "Previous receipt rejected — re-upload needed" }) : verifying ? /* @__PURE__ */ jsx("p", { className: "text-xs text-amber-700 mt-1", children: "Pending review — new upload replaces the current slip" }) : null
            ] })
          ] }, inv.id);
        }) }),
        selectedPaymentInvoices.length > 1 ? /* @__PURE__ */ jsxs("p", { className: "text-xs font-medium text-slate-700", children: [
          "Combined balance: ",
          selectedPaymentCurrency,
          " ",
          selectedPaymentTotalBalance.toLocaleString()
        ] }) : null
      ] }) : null,
      canUploadEvidence && selectedPaymentInvoices.some((inv) => hasRejectedPaymentEvidenceOnInvoice(inv)) ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600 mb-6", children: "Previous receipt was rejected — upload a corrected slip" }) : null,
      !canUploadEvidence && selectedPaymentInvoices[0] && /* @__PURE__ */ jsxs("div", { className: "mb-6 bg-slate-50 p-4 rounded-lg border border-slate-100", children: [
        /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500 uppercase font-bold mb-1", children: "Amount to be paid" }),
        /* @__PURE__ */ jsxs("p", { className: "text-2xl font-bold text-amber-700", children: [
          selectedPaymentInvoices[0].currency,
          " ",
          invoiceBalanceDue(selectedPaymentInvoices[0]).toLocaleString()
        ] }),
        /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-600 mt-1", children: [
          "Invoiced ",
          selectedPaymentInvoices[0].currency,
          " ",
          invoiceInvoicedAmount(selectedPaymentInvoices[0]).toLocaleString(),
          " · Paid ",
          selectedPaymentInvoices[0].currency,
          " ",
          invoiceApprovedPaid(selectedPaymentInvoices[0]).toLocaleString()
        ] }),
        selectedPaymentInvoices[0].currency !== "LKR" && /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-400 mt-1", children: [
          "\u2248 ",
          formatLKR(invoiceBalanceDue(selectedPaymentInvoices[0]), selectedPaymentInvoices[0].currency, exchangeRates)
        ] }),
        /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-600 mt-2", children: selectedPaymentInvoices[0].description }),
        /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 mt-3", children: PAYMENT_NOT_REFUNDABLE_NOTICE })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "space-y-4 mb-6", children: [
        !canUploadEvidence && /* @__PURE__ */ jsxs("label", { className: `flex items-center p-4 border rounded-xl cursor-pointer transition-all ${paymentMethod === "card" ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500" : "border-gray-200 hover:border-gray-300"}`, children: [
          /* @__PURE__ */ jsx("input", { type: "radio", name: "payment", className: "sr-only", checked: paymentMethod === "card", onChange: () => setPaymentMethod("card") }),
          /* @__PURE__ */ jsx("div", { className: `w-5 h-5 rounded-full border mr-3 flex items-center justify-center ${paymentMethod === "card" ? "border-indigo-600" : "border-gray-300"}`, children: paymentMethod === "card" && /* @__PURE__ */ jsx("div", { className: "w-2.5 h-2.5 bg-indigo-600 rounded-full" }) }),
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsx("p", { className: "font-semibold text-slate-900", children: "Pay by Card" }),
            /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Secure checkout via Stripe" })
          ] })
        ] }),
        /* @__PURE__ */ jsxs("label", { className: `flex items-center p-4 border rounded-xl cursor-pointer transition-all ${paymentMethod === "upload" ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500" : "border-gray-200 hover:border-gray-300"}`, children: [
          /* @__PURE__ */ jsx("input", { type: "radio", name: "payment", className: "sr-only", checked: paymentMethod === "upload", onChange: () => setPaymentMethod("upload") }),
          /* @__PURE__ */ jsx("div", { className: `w-5 h-5 rounded-full border mr-3 flex items-center justify-center ${paymentMethod === "upload" ? "border-indigo-600" : "border-gray-300"}`, children: paymentMethod === "upload" && /* @__PURE__ */ jsx("div", { className: "w-2.5 h-2.5 bg-indigo-600 rounded-full" }) }),
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsx("p", { className: "font-semibold text-slate-900", children: "Bank Transfer" }),
            /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Upload bank slip or transfer receipt" })
          ] })
        ] }),
        canUploadEvidence && !isStudentView && /* @__PURE__ */ jsxs("label", { className: `flex items-center p-4 border rounded-xl cursor-pointer transition-all ${paymentMethod === "cash" ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500" : "border-gray-200 hover:border-gray-300"}`, children: [
          /* @__PURE__ */ jsx("input", { type: "radio", name: "payment", className: "sr-only", checked: paymentMethod === "cash", onChange: () => setPaymentMethod("cash") }),
          /* @__PURE__ */ jsx("div", { className: `w-5 h-5 rounded-full border mr-3 flex items-center justify-center ${paymentMethod === "cash" ? "border-indigo-600" : "border-gray-300"}`, children: paymentMethod === "cash" && /* @__PURE__ */ jsx("div", { className: "w-2.5 h-2.5 bg-indigo-600 rounded-full" }) }),
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsx("p", { className: "font-semibold text-slate-900", children: "Cash" }),
            /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Record cash payment — receipt upload is optional" })
          ] })
        ] })
      ] }),
      paymentMethod !== "card" && /* @__PURE__ */ jsxs("div", { className: "mb-6 space-y-4", children: [
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold text-slate-500 uppercase block mb-1", children: "Amount on this receipt" }),
          /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3", children: [
            /* @__PURE__ */ jsx("span", { className: "text-sm font-medium text-slate-600 shrink-0", children: selectedPaymentCurrency || "LKR" }),
            /* @__PURE__ */ jsx("input", {
              type: "number",
              min: "0",
              step: "0.01",
              className: "flex-1 px-3 py-2 text-sm bg-white border border-gray-200 rounded-md outline-none focus:border-indigo-500",
              placeholder: "0.00",
              value: paymentClaimedAmount,
              onChange: (event) => setPaymentClaimedAmount(event.target.value)
            })
          ] }),
          /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500 mt-1", children: selectedPaymentInvoices.length > 1 ? `Enter the total on this slip (max ${selectedPaymentTotalBalance.toLocaleString()}). Applied to oldest invoice first.` : paymentMethod === "cash" ? "Enter the cash amount paid. You can upload additional receipts until the invoice is fully paid." : "Enter the exact amount on this slip. You can upload additional receipts until the invoice is fully paid." }),
          paymentAllocationPreview?.allocations?.length > 1 ? /* @__PURE__ */ jsxs("div", { className: "mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5", children: [
            /* @__PURE__ */ jsx("p", { className: "text-[11px] font-semibold text-slate-600 uppercase", children: "Allocation preview" }),
            paymentAllocationPreview.allocations.map(({ invoice, amount }) => /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-600", children: [
              /* @__PURE__ */ jsx("span", { className: "font-mono text-slate-800", children: invoice.id }),
              ": ",
              selectedPaymentCurrency,
              " ",
              amount.toLocaleString()
            ] }, invoice.id))
          ] }) : null
        ] }),
        /* @__PURE__ */ jsxs("label", { className: "border-2 border-dashed border-gray-200 rounded-xl p-6 text-center hover:bg-slate-50 cursor-pointer transition-colors block", children: [
          /* @__PURE__ */ jsx("input", { type: "file", accept: ".jpg,.jpeg,.png,.pdf,.doc,.docx", className: "hidden", onChange: (event) => setPaymentProofFile(event.target.files?.[0] || null) }),
          /* @__PURE__ */ jsx(Upload, { className: "mx-auto text-slate-400 mb-2", size: 24 }),
          /* @__PURE__ */ jsx("p", { className: "text-sm font-medium text-slate-600", children: paymentProofFile ? paymentProofFile.name : paymentMethod === "cash" ? "Click to upload cash payment proof (optional)" : "Click to upload receipt" }),
          /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 mt-1", children: paymentMethod === "cash" ? `Optional — PDF, JPG, PNG, DOC, or DOCX (max ${MAX_UPLOAD_LABEL})` : `PDF, JPG, PNG, DOC, or DOCX (max ${MAX_UPLOAD_LABEL})` })
        ] })
      ] }),
      paymentError ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600 mb-4", children: paymentError }) : null,
      /* @__PURE__ */ jsxs("div", { className: "flex gap-3", children: [
        /* @__PURE__ */ jsx(Button, { variant: "ghost", className: "flex-1", onClick: () => {
          setIsPaymentModalOpen(false);
          setSelectedInvoiceIds([]);
        }, children: "Cancel" }),
        /* @__PURE__ */ jsx(Button, { className: "flex-1 bg-indigo-600 hover:bg-indigo-700 text-white", onClick: handlePaymentSubmit, isLoading: isSubmittingPayment, children: paymentMethod === "card" ? "Pay Now" : paymentMethod === "cash" ? "Submit Cash Payment" : "Submit Receipt" })
      ] })
    ] }) }),
    rejectModal.open && rejectModal.invoice && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[60] overflow-y-auto overscroll-contain flex items-start justify-center py-8 px-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in", children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-100 shadow-2xl p-6 w-full max-w-md scale-100 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto my-auto", children: [
      /* @__PURE__ */ jsx("h3", { className: "font-bold text-lg text-slate-900 mb-2", children: "Reject payment evidence" }),
      /* @__PURE__ */ jsxs("p", { className: "text-sm text-slate-600 mb-4", children: [
        "Invoice ",
        rejectModal.invoice.id,
        " — provide a reason for the student."
      ] }),
      /* @__PURE__ */ jsx("textarea", { className: "w-full min-h-[100px] border border-gray-200 rounded-lg p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500", placeholder: "Rejection reason...", value: rejectModal.reason, onChange: (event) => setRejectModal((prev) => ({ ...prev, reason: event.target.value, error: "" })) }),
      rejectModal.error ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600 mt-2", children: rejectModal.error }) : null,
      /* @__PURE__ */ jsxs("div", { className: "flex gap-3 mt-6", children: [
        /* @__PURE__ */ jsx(Button, { variant: "ghost", className: "flex-1", onClick: () => setRejectModal({ open: false, invoice: null, reason: "", error: "" }), children: "Cancel" }),
        /* @__PURE__ */ jsx(Button, { className: "flex-1 bg-rose-600 hover:bg-rose-700 text-white", onClick: handleReject, isLoading: isRejecting, children: "Reject Evidence" })
      ] })
    ] }) }),
    evidenceModal.open && evidenceModal.invoice && (() => {
      const modalInv = evidenceModal.invoice;
      const modalEvidence = evidenceModal.evidence;
      const modalProofUrl = modalEvidence ? evidenceProofUrl(modalEvidence) : invoiceProofUrl(modalInv);
      const modalProofName = modalEvidence?.name || modalInv.paymentProofName || "Payment evidence";
      const modalStatus = String(modalInv.status || "").trim();
      const isApproved = modalEvidence
        ? String(modalEvidence.outcome || "").trim() === "approved"
        : modalStatus === "Paid";
      const modalRowAmount = modalEvidence ? evidenceDisplayAmount(modalEvidence, modalInv) : invoiceApprovedPaid(modalInv);
      const studentClaimed = Number(modalEvidence?.claimedAmount ?? modalInv?.paymentProofClaimedAmount);
      const canEnterPaidAmount = canAcceptPayment && modalStatus === "Verifying" && (!modalEvidence || modalEvidence.isCurrent);
      const showModalReupload = modalEvidence?.isCurrent && canUploadForInvoice(modalInv);
      const modalRejectionNote = String(modalEvidence?.rejectionReason || (modalEvidence?.isCurrent ? modalInv.paymentRejectionReason : "") || "").trim();
      const modalApprovalLabel = modalEvidence ? getEvidenceApprovalLabel(modalEvidence, modalInv) : getPaymentApprovalLabel(modalInv);
      const modalApprovalClass = getPaymentApprovalClass(modalApprovalLabel);
      const modalPaymentKind = modalEvidence ? evidencePaymentKind(modalEvidence, modalInv) : "";
      const modalPaymentKindLabel = evidencePaymentKindLabel(modalPaymentKind);
      const modalPaymentKindClass = evidencePaymentKindClass(modalPaymentKind);
      const modalMethodLabel = modalEvidence ? paymentMethodLabel(modalEvidence, modalInv) : paymentMethodLabel(null, modalInv);
      return /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[60] overflow-y-auto overscroll-contain flex items-start justify-center py-8 px-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in", children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-100 shadow-2xl p-6 w-full max-w-2xl scale-100 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto my-auto", children: [
        /* @__PURE__ */ jsxs("div", { className: "flex justify-between items-start gap-4 mb-4", children: [
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsx("h3", { className: "font-bold text-lg text-slate-900", children: canEnterPaidAmount ? "Approve payment" : "Payment details" }),
            /* @__PURE__ */ jsxs("p", { className: "text-sm text-slate-500 mt-1", children: [
              modalInv.description,
              " · ",
              modalInv.id
            ] })
          ] }),
          /* @__PURE__ */ jsx("button", { onClick: closeEvidenceModal, className: "text-slate-400 hover:text-slate-600", children: /* @__PURE__ */ jsx(X, { size: 20 }) })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-sm space-y-2 mb-4", children: [
          /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [
            /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Status:" }),
            /* @__PURE__ */ jsx("span", { className: `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${modalApprovalClass}`, children: modalApprovalLabel })
          ] }),
          /* @__PURE__ */ jsxs("p", { children: [
            /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Date: " }),
            /* @__PURE__ */ jsx("span", { className: "text-slate-800", children: formatPaymentTableDate(modalInv, modalEvidence) })
          ] }),
          modalMethodLabel !== "—" ? /* @__PURE__ */ jsxs("p", { children: [
            /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Method: " }),
            /* @__PURE__ */ jsx("span", { className: "text-slate-800", children: modalMethodLabel })
          ] }) : null,
          modalPaymentKindLabel ? /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [
            /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Type:" }),
            /* @__PURE__ */ jsx("span", { className: `inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${modalPaymentKindClass}`, children: modalPaymentKindLabel })
          ] }) : null,
          modalProofName ? /* @__PURE__ */ jsxs("p", { children: [
            /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "File: " }),
            /* @__PURE__ */ jsx("span", { className: "text-slate-800 break-all", children: modalProofName })
          ] }) : null,
          /* @__PURE__ */ jsxs("p", { children: [
            /* @__PURE__ */ jsx("span", { className: "text-slate-500", children: "Amount: " }),
            /* @__PURE__ */ jsxs("span", { className: "font-semibold text-slate-900 font-mono", children: [
              modalInv.currency || "LKR",
              " ",
              modalRowAmount.toLocaleString()
            ] })
          ] })
        ] }),
        modalProofUrl ? isImageProof(modalProofUrl, modalProofName) ? /* @__PURE__ */ jsx("img", { src: modalProofUrl, alt: modalProofName, className: "max-w-full max-h-[min(50vh,420px)] mx-auto rounded-lg border border-slate-200 object-contain" }) : isPdfProof(modalProofUrl, modalProofName) ? /* @__PURE__ */ jsx("iframe", { title: modalProofName, src: modalProofUrl, className: "w-full h-[min(50vh,420px)] rounded-lg border border-slate-200 bg-slate-50" }) : /* @__PURE__ */ jsxs("div", { className: "text-center py-10 space-y-4", children: [
          /* @__PURE__ */ jsx(FileText, { size: 40, className: "mx-auto text-slate-400" }),
          /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-600", children: modalProofName }),
          /* @__PURE__ */ jsx("a", { href: modalProofUrl, target: "_blank", rel: "noopener noreferrer", className: "inline-flex text-sm font-semibold text-indigo-600 hover:underline", children: "Open file in new tab" })
        ] }) : /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-500 py-8 text-center", children: "No payment evidence file on this invoice." }),
        /* @__PURE__ */ jsxs("div", { className: "mt-6 pt-6 border-t border-slate-100 space-y-4", children: [
          Number.isFinite(studentClaimed) && studentClaimed > 0 ? /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-600", children: [
            "Student declared on receipt: ",
            /* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-800", children: `${modalInv.currency || "LKR"} ${studentClaimed.toLocaleString()}` })
          ] }) : null,
          /* @__PURE__ */ jsx("p", { className: "text-sm font-semibold text-slate-900", children: isApproved ? "Amount approved" : "Amount to approve" }),
          isApproved ? /* @__PURE__ */ jsxs("p", { className: "text-sm font-mono font-semibold text-slate-800", children: [
            modalInv.currency || "LKR",
            " ",
            modalRowAmount.toLocaleString()
          ] }) : canEnterPaidAmount ? /* @__PURE__ */ jsxs(Fragment, { children: [
            /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Enter or adjust the amount received on this receipt. Approving updates paid and remaining balance on the invoice." }),
            /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3", children: [
              /* @__PURE__ */ jsx("span", { className: "text-sm font-medium text-slate-600 shrink-0", children: modalInv.currency || "LKR" }),
              /* @__PURE__ */ jsx("input", {
                type: "number",
                min: "0",
                step: "0.01",
                disabled: evidenceModal.saving,
                className: "flex-1 px-3 py-2 text-sm bg-white border border-gray-200 rounded-md outline-none focus:border-indigo-500 disabled:bg-slate-50",
                placeholder: "0.00",
                value: evidenceModal.paidAmount,
                onChange: (event) => setEvidenceModal((prev) => ({ ...prev, paidAmount: event.target.value, error: "" }))
              })
            ] })
          ] }) : /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Amount will be recorded when payment evidence is approved." }),
          evidenceModal.error ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600", children: evidenceModal.error }) : null,
          modalRejectionNote ? /* @__PURE__ */ jsxs("p", { className: "text-xs text-rose-600", children: [
            "Feedback: ",
            modalRejectionNote
          ] }) : null
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "flex gap-3 mt-6 flex-wrap", children: [
          modalProofUrl ? /* @__PURE__ */ jsx("a", { href: modalProofUrl, target: "_blank", rel: "noopener noreferrer", className: "flex-1 min-w-[140px]", children: /* @__PURE__ */ jsx(Button, { variant: "outline", className: "w-full", children: "Open in new tab" }) }) : null,
          showModalReupload ? /* @__PURE__ */ jsx(Button, { className: "flex-1 min-w-[140px] bg-indigo-600 hover:bg-indigo-700 text-white", onClick: () => {
            closeEvidenceModal();
            handlePayClick(modalInv);
          }, children: hasRejectedPaymentEvidenceOnInvoice(modalInv)
            ? isStudentView ? "Re-upload receipt" : "Re-upload evidence"
            : isStudentView ? "Add receipt" : "Add evidence" }) : null,
          canEnterPaidAmount ? /* @__PURE__ */ jsxs(Fragment, { children: [
            /* @__PURE__ */ jsx(Button, { className: "flex-1 min-w-[120px]", isLoading: evidenceModal.saving, onClick: async () => {
              setEvidenceModal((prev) => ({ ...prev, saving: true, error: "" }));
              const result = await handleApprove(modalInv, evidenceModal.paidAmount);
              if (!result?.ok) {
                setEvidenceModal((prev) => ({ ...prev, saving: false, error: result?.error || "Failed to approve payment." }));
                return;
              }
              closeEvidenceModal();
            }, children: "Approve" }),
            /* @__PURE__ */ jsx(Button, { variant: "outline", className: "flex-1 min-w-[120px] border-rose-200 text-rose-700 hover:bg-rose-50", disabled: evidenceModal.saving, onClick: () => {
              closeEvidenceModal();
              setRejectModal({ open: true, invoice: modalInv, reason: "", error: "" });
            }, children: "Reject" })
          ] }) : null,
          /* @__PURE__ */ jsx(Button, { variant: "ghost", className: "flex-1 min-w-[100px]", onClick: closeEvidenceModal, children: "Close" })
        ] })
      ] }) });
    })(),
    whatsappNotification.show && /* @__PURE__ */ jsx("div", { className: "fixed bottom-6 right-6 z-50 animate-in slide-in-from-bottom-5 fade-in duration-300", children: /* @__PURE__ */ jsxs("div", { className: "bg-white border border-emerald-100 shadow-xl rounded-lg p-4 flex items-start gap-3 max-w-sm", children: [
      /* @__PURE__ */ jsx("div", { className: "p-2 bg-emerald-50 rounded-full text-emerald-600", children: /* @__PURE__ */ jsx(MessageCircle, { size: 18 }) }),
      /* @__PURE__ */ jsxs("div", { className: "flex-1", children: [
        /* @__PURE__ */ jsx("p", { className: "text-sm font-bold text-slate-900", children: "WhatsApp Sent" }),
        /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-600 mt-1 leading-relaxed", children: whatsappNotification.message })
      ] }),
      /* @__PURE__ */ jsx("button", { onClick: () => setWhatsappNotification({ show: false, message: "" }), className: "text-slate-400 hover:text-slate-600", children: /* @__PURE__ */ jsx(X, { size: 16 }) })
    ] }) }),
    /* @__PURE__ */ jsx(RefundRequestModal, {
      student,
      open: refundDialog.open,
      amount: refundDialog.amount,
      currency: refundDialog.currency,
      invoiceId: refundDialog.invoiceId,
      reason: refundDialog.reason,
      saving: refundDialog.saving,
      error: refundDialog.error,
      paidInvoices: paidInvoicesForRefund,
      onClose: () => setRefundDialog({ open: false, amount: "", currency: "LKR", invoiceId: "", reason: "", saving: false, error: "" }),
      onAmountChange: (value) => setRefundDialog((prev) => ({ ...prev, amount: value, error: "" })),
      onCurrencyChange: (value) => setRefundDialog((prev) => ({ ...prev, currency: value, error: "" })),
      onInvoiceIdChange: (value) => setRefundDialog((prev) => ({ ...prev, invoiceId: value, error: "" })),
      onReasonChange: (value) => setRefundDialog((prev) => ({ ...prev, reason: value, error: "" })),
      onSubmit: handleSubmitRefundRequest
    }),
    /* @__PURE__ */ jsx(InvoiceAmountChangeRequestModal, {
      student,
      invoice: amountChangeDialog.invoice,
      open: amountChangeDialog.open,
      amount: amountChangeDialog.amount,
      reason: amountChangeDialog.reason,
      saving: amountChangeDialog.saving,
      error: amountChangeDialog.error,
      onClose: () => setAmountChangeDialog({ open: false, invoice: null, amount: "", reason: "", saving: false, error: "" }),
      onAmountChange: (value) => setAmountChangeDialog((prev) => ({ ...prev, amount: value, error: "" })),
      onReasonChange: (value) => setAmountChangeDialog((prev) => ({ ...prev, reason: value, error: "" })),
      onSubmit: handleSubmitInvoiceAmountChange
    })
  ] });
};
export {
  FinanceModule
};
