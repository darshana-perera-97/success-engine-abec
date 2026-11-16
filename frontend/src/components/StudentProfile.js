import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Button } from "./Button";
import {
  ArrowLeft,
  CheckCircle,
  FileText,
  Plane,
  ShieldAlert,
  ChevronRight,
  MapPin,
  Globe,
  DollarSign,
  Mail,
  Phone,
  Banknote,
  MessageSquare,
  PlusCircle,
  Clock,
  Calendar,
  Download,
  Archive,
  Eye,
  Pencil,
  Trash2,
  X,
  GraduationCap,
  Search,
  Loader2,
  Plus,
  KeyRound,
  Activity
} from "lucide-react";
import { DocumentManager } from "./DocumentManager";
import { TaskDocumentRequestsPanel } from "./TaskDocumentRequestsPanel";
import InquiryCaptureFlowModals, { InquirySlaBadge } from "./InquiryCaptureFlowModals";
import { BUDGET_CURRENCIES } from "./InquiryIntakeForm";
import { FinancialCalculator } from "./FinancialCalculator";
import { FinanceModule } from "./FinanceModule";
import { StudentApplications } from "./StudentApplications";
import { VisaPilot } from "./VisaPilot";

import { StudentProfileCounselorsRoster } from "./StudentProfileCounselorsRoster";
import { StudentSummaries } from "./StudentSummaries";
import { AIResumeBuilder } from "./AIResumeBuilder";
import {
  PIPELINE_STEPS,
  normalizePipelineStatus,
  getCurrentStageSlaDisplay,
  getEffectiveSlaViolationMissingItems,
  getOpenSlaViolationsForCurrentStage,
  hasOpenSlaViolationsForCurrentStage,
  reconcileStudentSlaViolationsWithDocuments,
  formatInquiryScheduledCallLabel,
  getInquiryScheduledCallAt,
  isInquiryCallOnHold,
  isInquiryScheduledCallDue
} from "../pipeline";
import {
  getNextPipelineStepLabel,
  getPipelineStagesForConfig,
  collectMissingDocTypesForStage,
  getCurrentStageCompletionSummary,
  getStudentPipelineStepIndex,
  isVisaPilotUnlockedForConfig,
  resolveStudentStageId,
  stageLabelsEquivalent,
} from "../docMappingConfig";
import { useCountryDocConfig } from "../hooks/useCountryDocConfig";
import { resolveCountryDocConfig } from "../countryDocConfigStore";
import { SLA_CLOCK_INTERVAL_MS } from "../runtimeConfig";
import { exportStudentDocumentsZip } from "../utils/exportStudentDocumentsZip";
import {
  applyVisaTickForVerifiedDocument,
  getEnrolledAdvanceBlockReasons
} from "../studentEnrolledGate.js";
import { getInvoicesByStudentId, getUniversityPrograms, getCountries, getBranches, createCountryChangeRequest, getCountryChangeRequests, createBranchChangeRequest, getBranchChangeRequests, createBranchWhatsappMessengerChangeRequest, getBranchWhatsappMessengerChangeRequests, createIntakeChangeRequest, getIntakeChangeRequests, createStudentDetailChangeRequest, getStudentDetailChangeRequests, createStudentRemovalRequest, getStudentRemovalRequests, createEnrollmentStatusChangeRequest, getEnrollmentStatusChangeRequests, createRegistrationDateChangeRequest, getRegistrationDateChangeRequests, sendStudentLoginDetails } from "../authApi";
import { enrollmentStatusBadgeClass, formatEnrollmentStatusLabel, normalizeEnrollmentStatus } from "../utils/enrollmentStatus";
import { IntakeFields } from "./IntakeFields";
import { DatePicker } from "./DatePicker";
import { formatStudentIntake, intakeFieldsFromStudent, validateIntakeFields } from "../utils/intakeFields";
import { formatRegisteringDate, formatStudentRegisteringDate, normalizeRegisteringDate, studentRegisteringDateIso } from "../utils/registeringDate";
import { useIntakeOptionsForCountry } from "../hooks/useIntakeOptionsForCountry";
import { EditStudentDetailsRequestModal } from "./EditStudentDetailsRequestModal";
import { RemoveStudentRequestModal } from "./RemoveStudentRequestModal";
import { PrimaryWhatsappConnectPrompt } from "./PrimaryWhatsappConnectPrompt";
import { BranchWhatsappAccountSelect } from "./BranchWhatsappAccountSelect";
import {
  formatWhatsappContactCardTitle,
  loadAllBranchWhatsappAccountGroups,
  resolveStudentWhatsappContactAccount,
  getStudentPrimaryWhatsappSendReadiness,
  isStudentWhatsappNotConnectedDelivery,
} from "../utils/branchWhatsappAccounts";
import { buildCounselorTeamEntriesWithFallback, buildAddSecondaryCounselorPatch, buildCounselorTransferHistory, buildStudentCounselorRemovalPatch, wouldStudentHaveNoCounselorsAfterRemoval } from "../studentContactHelpers";
import {
  canActAsPrimaryCounselorPortalRole,
  isCounselorEquivalentAccountRole,
  isCounselorEquivalentPortalRole,
  isStudentContactStaffAccountRole,
  VISA_OFFICER_COUNSELOR_ROLE,
  VISA_OFFICER_ROLE,
} from "../roles";
import { filterTasksForCounselor } from "../counselorTaskScope";
function normalizeBranchValue(value) {
  return String(value || "").trim().toLowerCase();
}
function branchesMatch(a, b) {
  const x = normalizeBranchValue(a);
  const y = normalizeBranchValue(b);
  if (!x || !y) return false;
  if (x === y) return true;
  return x.includes(y) || y.includes(x);
}
function resolveProfileStudentKey(record) {
  if (!record || typeof record !== "object") return "";
  const raw = record.id ?? record.studentId;
  return String(raw ?? "").trim();
}
function resolveTaskStudentKey(task) {
  if (!task || typeof task !== "object") return "";
  const top = task.student_id ?? task.studentId;
  if (top != null && String(top).trim() !== "") return String(top).trim();
  const nested = task.student;
  if (nested && typeof nested === "object") {
    const n = nested.id ?? nested.studentId;
    if (n != null && String(n).trim() !== "") return String(n).trim();
  }
  return "";
}
function isCounselorRole(roleValue) {
  return isStudentContactStaffAccountRole(roleValue);
}
function isMeaningfulGpaDisplay(value) {
  const s = String(value ?? "").trim().toLowerCase();
  if (!s) return false;
  if (s === "—" || s === "-" || s === "n/a" || s === "na" || s === "none" || s === "tbd") return false;
  const n = Number.parseFloat(s.replace(",", "."));
  if (!Number.isNaN(n) && n === 0) return false;
  return true;
}
function isMeaningfulIeltsDisplay(value) {
  const s = String(value ?? "").trim().toLowerCase();
  if (!s) return false;
  if (s === "pending" || s === "—" || s === "-" || s === "n/a" || s === "na" || s === "none" || s === "tbd" || s === "to be confirmed") return false;
  return true;
}
function hasStudentAnnualBudget(student) {
  const raw = String(student?.budget || "").trim();
  if (!raw) return false;
  const n = Number(String(raw).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0;
}
function formatStudentAnnualBudget(student) {
  if (!hasStudentAnnualBudget(student)) return "Not set";
  const raw = String(student.budget || "").trim();
  const currency = String(student?.budgetCurrency || "LKR").trim().toUpperCase();
  const label = BUDGET_CURRENCIES.find((c) => c.value === currency)?.label || currency;
  const num = Number(String(raw).replace(/[^\d.]/g, ""));
  const formatted = num.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return `${formatted} ${label}`;
}
function formatExamResultsSubtitle(student) {
  const raw = student?.examResults;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const parts = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const name = String(r.examName ?? r.exam ?? r.name ?? "").trim();
    const result = String(r.result ?? r.score ?? "").trim();
    if (!name || !result) continue;
    const resLower = result.toLowerCase();
    if (resLower === "pending" || resLower === "tbd" || resLower === "n/a") continue;
    parts.push(`${name}: ${result}`);
  }
  return parts.length ? parts.join("\u2022") : null;
}
function buildLegacyMetricsSubtitleLine(student) {
  const country = String(student?.country || "").trim();
  const gpa = String(student?.gpa ?? "").trim();
  const ielts = String(student?.ielts ?? "").trim();
  const segments = [];
  if (country) segments.push(country);
  if (isMeaningfulGpaDisplay(gpa)) segments.push(`GPA: ${gpa}`);
  if (isMeaningfulIeltsDisplay(ielts)) segments.push(`IELTS: ${ielts}`);
  return segments.length ? segments.join("\u2022") : null;
}
function normalizePreferredCourses(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, idx) => {
    if (!item || typeof item !== "object") return null;
    const programId = String(item.programId || "").trim() || null;
    const university = String(item.university || "").trim();
    const programName = String(item.programName || item.courseName || item.name || "").trim();
    if (!university && !programName) return null;
    const entryId = String(item.entryId || item._id || `${programId || "course"}-${idx}-${programName}`).trim();
    return {
      entryId,
      programId,
      university,
      programName,
      country: String(item.country || "").trim() || null,
      intake: String(item.intake || "").trim() || null,
      isManual: item.isManual === true || !programId
    };
  }).filter(Boolean);
}
function courseSelectionKey(course) {
  return `${String(course?.programName || "").trim().toLowerCase()}::${String(course?.university || "").trim().toLowerCase()}`;
}
function formatCourseLabel(course) {
  const uni = String(course?.university || "").trim();
  const prog = String(course?.programName || "").trim();
  if (uni && prog && uni.toLowerCase() !== prog.toLowerCase()) return `${prog} — ${uni}`;
  return uni || prog || "Course";
}
function courseFromProgram(program) {
  if (!program || typeof program !== "object") return null;
  const programId = String(program.id || "").trim();
  const university = String(program.university || "").trim();
  const programName = String(program.programName || "").trim() || university;
  if (!programId || !university || !programName) return null;
  return {
    entryId: `pc-${programId}-${Date.now()}`,
    programId,
    university,
    programName,
    country: String(program.country || "").trim() || null,
    intake: String(program.intake || "").trim() || null,
    isManual: false
  };
}
function courseFromManualInput(programName, university) {
  const programNameTrimmed = String(programName || "").trim();
  const universityTrimmed = String(university || "").trim();
  if (!programNameTrimmed || !universityTrimmed) return null;
  return {
    entryId: `pc-manual-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    programId: null,
    university: universityTrimmed,
    programName: programNameTrimmed,
    country: null,
    intake: null,
    isManual: true
  };
}
const KeyDetails = ({
  student,
  preferredCourses = [],
  canEditContact = false,
  onEditContact,
  canRequestDetailChange = false,
  onRequestDetailChange,
  detailChangePending = false,
  canSetBudget = false,
  onSetBudget,
  canRequestBranchChange = false,
  onRequestBranchChange,
  branchChangePending = false,
  canRequestCountryChange = false,
  onRequestCountryChange,
  countryChangePending = false,
  canRequestEnrollmentStatusChange = false,
  onRequestEnrollmentStatusChange,
  enrollmentStatusChangePending = false,
  canRequestIntakeChange = false,
  onRequestIntakeChange,
  intakeChangePending = false,
  canRequestRegisteringDateChange = false,
  onRequestRegisteringDateChange,
  registeringDateChangePending = false,
  canManageCourses = false,
  onAddCourses,
  onRemoveCourse,
  showWhatsappContact = false,
  whatsappContactAccount = null,
  whatsappContactLoading = false,
  canRequestWhatsappContactChange = false,
  onRequestWhatsappContactChange,
  whatsappContactChangePending = false
}) => {
  const [editing, setEditing] = useState(false);
  const budgetUnset = !hasStudentAnnualBudget(student);
  const enrollmentStatus = normalizeEnrollmentStatus(student.enrollmentStatus);
  const canOpenContactEditor = (canEditContact && onEditContact) || (canRequestDetailChange && onRequestDetailChange);
  const showEditToggle = Boolean(
    (canSetBudget && onSetBudget) ||
    (canRequestEnrollmentStatusChange && onRequestEnrollmentStatusChange) ||
    (canRequestBranchChange && onRequestBranchChange) ||
    (canRequestCountryChange && onRequestCountryChange) ||
    (canRequestIntakeChange && onRequestIntakeChange) ||
    (canRequestRegisteringDateChange && onRequestRegisteringDateChange) ||
    canOpenContactEditor
  );
  const details = [
    {
      icon: Activity,
      label: "Status",
      value: formatEnrollmentStatusLabel(enrollmentStatus),
      isStatus: true,
      statusKey: enrollmentStatus
    },
    { icon: MapPin, label: "Branch", value: student.branch || "—", isBranch: true },
    {
      icon: Globe,
      label: "Country",
      value: student.country || "—",
      isCountry: true
    },
    {
      icon: Calendar,
      label: "Intake",
      value: formatStudentIntake(student),
      isIntake: true
    },
    {
      icon: Calendar,
      label: "Registering date",
      value: formatStudentRegisteringDate(student),
      isRegisteringDate: true
    },
    { icon: Mail, label: "Email", value: student.email || "—", isEmail: true },
    { icon: Phone, label: "Contact", value: student.phone || "—", isContact: true },
    {
      icon: Banknote,
      label: "Annual budget",
      value: formatStudentAnnualBudget(student),
      valueClass: budgetUnset ? "text-slate-500 italic" : "text-slate-800"
    }
  ];
  return /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl p-5 shadow-sm", children: [
    /* @__PURE__ */ jsxs("div", { className: "mb-4 flex items-center justify-between gap-2", children: [
      /* @__PURE__ */ jsx("h3", { className: "text-sm font-semibold text-slate-900", children: "Key Details" }),
      showEditToggle ? /* @__PURE__ */ jsx(Button, { type: "button", size: "sm", variant: "outline", className: "h-8 px-2.5 text-[11px] shrink-0", title: editing ? "Exit edit" : "Edit key details", "aria-pressed": editing, onClick: () => setEditing((current) => !current), children: editing ? "Exit edit" : "Edit" }) : null
    ] }),
    /* @__PURE__ */ jsx("div", { className: "space-y-4", children: details.map((item) => {
      const isAnnualBudget = item.label === "Annual budget";
      const isBranch = item.isBranch === true;
      const isCountry = item.isCountry === true;
      const isIntake = item.isIntake === true;
      const isRegisteringDate = item.isRegisteringDate === true;
      const isEmail = item.isEmail === true;
      const isContact = item.isContact === true;
      const isStatus = item.isStatus === true;
      return /* @__PURE__ */ jsxs("div", { className: "flex items-start gap-3", children: [
        /* @__PURE__ */ jsx(item.icon, { className: "text-slate-400 flex-shrink-0 mt-0.5", size: 16, strokeWidth: 1.5 }),
        /* @__PURE__ */ jsxs("div", { className: "min-w-0 flex-1", children: [
          /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: item.label }),
          isAnnualBudget ? /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-2 mt-0.5", children: [
            /* @__PURE__ */ jsx("p", { className: `text-sm font-medium min-w-0 ${item.valueClass || "text-slate-800"}`, children: item.value }),
            editing && canSetBudget && budgetUnset && onSetBudget && /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "h-7 px-2 text-[11px] ml-auto shrink-0", onClick: onSetBudget, children: [
              /* @__PURE__ */ jsx(Pencil, { size: 12, strokeWidth: 1.75, className: "mr-1" }),
              "Set Annual budget"
            ] })
          ] }) : isStatus ? /* @__PURE__ */ jsxs("div", { className: "mt-0.5", children: [
            /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-2", children: [
              /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2 min-w-0", children: [
                /* @__PURE__ */ jsx("span", { className: `inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${enrollmentStatusBadgeClass(item.statusKey)}`, children: item.value }),
                enrollmentStatusChangePending ? /* @__PURE__ */ jsx("span", { className: "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-amber-50 text-amber-800 border-amber-200", children: "Change pending" }) : null
              ] }),
              editing && canRequestEnrollmentStatusChange && onRequestEnrollmentStatusChange && !enrollmentStatusChangePending && /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "h-7 px-2 text-[11px] ml-auto shrink-0", onClick: () => onRequestEnrollmentStatusChange(), children: [
                /* @__PURE__ */ jsx(Pencil, { size: 12, strokeWidth: 1.75, className: "mr-1" }),
                "Change status"
              ] })
            ] }),
            student.enrollmentStatusReason ? /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500 mt-1 [overflow-wrap:anywhere]", children: student.enrollmentStatusReason }) : null
          ] }) : isBranch ? /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-2 mt-0.5", children: [
            /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2 min-w-0", children: [
              /* @__PURE__ */ jsx("p", { className: `text-sm font-medium ${item.valueClass || "text-slate-800"}`, children: item.value }),
              branchChangePending ? /* @__PURE__ */ jsx("span", { className: "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-amber-50 text-amber-800 border-amber-200", children: "Change pending" }) : null
            ] }),
            editing && canRequestBranchChange && onRequestBranchChange && !branchChangePending && /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "h-7 px-2 text-[11px] ml-auto shrink-0", onClick: onRequestBranchChange, children: [
              /* @__PURE__ */ jsx(Pencil, { size: 12, strokeWidth: 1.75, className: "mr-1" }),
              "Change branch"
            ] })
          ] }) : isCountry ? /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-2 mt-0.5", children: [
            /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2 min-w-0", children: [
              /* @__PURE__ */ jsx("p", { className: `text-sm font-medium ${item.valueClass || "text-slate-800"}`, children: item.value }),
              countryChangePending ? /* @__PURE__ */ jsx("span", { className: "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-amber-50 text-amber-800 border-amber-200", children: "Change pending" }) : null
            ] }),
            editing && canRequestCountryChange && onRequestCountryChange && !countryChangePending && /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "h-7 px-2 text-[11px] ml-auto shrink-0", onClick: onRequestCountryChange, children: [
              /* @__PURE__ */ jsx(Pencil, { size: 12, strokeWidth: 1.75, className: "mr-1" }),
              "Change country"
            ] })
          ] }) : isIntake ? /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-2 mt-0.5", children: [
            /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2 min-w-0", children: [
              /* @__PURE__ */ jsx("p", { className: `text-sm font-medium ${item.valueClass || "text-slate-800"}`, children: item.value }),
              intakeChangePending ? /* @__PURE__ */ jsx("span", { className: "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-amber-50 text-amber-800 border-amber-200", children: "Change pending" }) : null
            ] }),
            editing && canRequestIntakeChange && onRequestIntakeChange && !intakeChangePending && /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "h-7 px-2 text-[11px] ml-auto shrink-0", onClick: onRequestIntakeChange, children: [
              /* @__PURE__ */ jsx(Pencil, { size: 12, strokeWidth: 1.75, className: "mr-1" }),
              "Change intake"
            ] })
          ] }) : isRegisteringDate ? /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-2 mt-0.5", children: [
            /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2 min-w-0", children: [
              /* @__PURE__ */ jsx("p", { className: `text-sm font-medium ${item.valueClass || "text-slate-800"}`, children: item.value }),
              registeringDateChangePending ? /* @__PURE__ */ jsx("span", { className: "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-amber-50 text-amber-800 border-amber-200", children: "Change pending" }) : null
            ] }),
            editing && canRequestRegisteringDateChange && onRequestRegisteringDateChange && !registeringDateChangePending && /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "h-7 px-2 text-[11px] ml-auto shrink-0", onClick: onRequestRegisteringDateChange, children: [
              /* @__PURE__ */ jsx(Pencil, { size: 12, strokeWidth: 1.75, className: "mr-1" }),
              "Change date"
            ] })
          ] }) : isEmail || isContact ? /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-2 mt-0.5", children: [
            /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-2 min-w-0", children: [
              /* @__PURE__ */ jsx("p", { className: `text-sm font-medium min-w-0 [overflow-wrap:anywhere] ${item.valueClass || "text-slate-800"}`, children: item.value }),
              detailChangePending ? /* @__PURE__ */ jsx("span", { className: "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-amber-50 text-amber-800 border-amber-200", children: "Change pending" }) : null
            ] }),
            editing && canOpenContactEditor && !(detailChangePending && !(canEditContact && onEditContact)) && /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "h-7 px-2 text-[11px] ml-auto shrink-0", onClick: () => {
              if (canEditContact && onEditContact) onEditContact(isEmail ? "email" : "phone");
              else onRequestDetailChange();
            }, children: [
              /* @__PURE__ */ jsx(Pencil, { size: 12, strokeWidth: 1.75, className: "mr-1" }),
              isEmail ? "Change email" : "Change contact"
            ] })
          ] }) : /* @__PURE__ */ jsx("p", { className: `text-sm font-medium ${item.valueClass || "text-slate-800"}`, children: item.value })
        ] })
      ] }, item.label);
    }) }),
    showWhatsappContact ? /* @__PURE__ */ jsxs("div", { className: "pt-4 mt-1 border-t border-gray-100", children: [
      /* @__PURE__ */ jsxs("div", { className: "mb-2 flex items-center justify-between gap-2", children: [
        /* @__PURE__ */ jsx("p", { className: "text-xs font-semibold text-slate-700", children: whatsappContactAccount?.shared ? "Branch WhatsApp" : "Primary WhatsApp contact" }),
        whatsappContactChangePending ? /* @__PURE__ */ jsx("span", { className: "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-amber-50 text-amber-800 border-amber-200", children: "Change pending" }) : null
      ] }),
      whatsappContactLoading ? /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-500", children: [
        /* @__PURE__ */ jsx(Loader2, { size: 14, className: "animate-spin shrink-0" }),
        "Loading WhatsApp account…"
      ] }) : /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-emerald-100 bg-gradient-to-br from-emerald-50/80 to-white p-3 shadow-sm", children: [
        /* @__PURE__ */ jsxs("div", { className: "flex items-start gap-3", children: [
          /* @__PURE__ */ jsx("div", { className: "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700", children: /* @__PURE__ */ jsx(MessageSquare, { size: 15, strokeWidth: 1.75 }) }),
          /* @__PURE__ */ jsxs("div", { className: "min-w-0 flex-1", children: [
            /* @__PURE__ */ jsx("p", { className: "text-sm font-semibold text-slate-900 truncate", children: formatWhatsappContactCardTitle(whatsappContactAccount) }),
            whatsappContactAccount?.name && whatsappContactAccount.name !== "Branch WhatsApp" ? /* @__PURE__ */ jsxs("p", { className: "text-[11px] text-slate-600 mt-0.5 truncate", children: [
              "Staff: ",
              whatsappContactAccount.name
            ] }) : whatsappContactAccount?.name === "Branch WhatsApp" ? /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-600 mt-0.5 truncate", children: "Shared branch account" }) : null,
            whatsappContactAccount?.whatsappNumber ? /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500 mt-0.5 truncate", children: whatsappContactAccount.whatsappNumber }) : null,
            !whatsappContactAccount?.connected ? /* @__PURE__ */ jsx("p", { className: "text-[11px] text-amber-700 mt-1", children: "Account is not connected right now." }) : null
          ] })
        ] }),
        canRequestWhatsappContactChange && onRequestWhatsappContactChange && !whatsappContactChangePending ? /* @__PURE__ */ jsx("div", { className: "mt-3", children: /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "h-7 px-2 text-[11px] w-full", onClick: onRequestWhatsappContactChange, children: [
          /* @__PURE__ */ jsx(Pencil, { size: 12, strokeWidth: 1.75, className: "mr-1" }),
          "Change WhatsApp account"
        ] }) }) : null
      ] })
    ] }) : null,
    /* @__PURE__ */ jsxs("div", { className: "pt-4 mt-1 border-t border-gray-100", children: [
      /* @__PURE__ */ jsxs("div", { className: "mb-3 flex items-center justify-between gap-2", children: [
        /* @__PURE__ */ jsx("p", { className: "text-xs font-semibold text-slate-700", children: "Courses" }),
        canManageCourses && onAddCourses && /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "h-8 px-2.5 text-[11px] shrink-0", onClick: onAddCourses, children: [
          /* @__PURE__ */ jsx(Plus, { size: 13, strokeWidth: 1.75, className: "mr-1.5" }),
          "Add"
        ] })
      ] }),
      preferredCourses.length === 0 ? /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 italic", children: "No courses added yet." }) : /* @__PURE__ */ jsx("div", { className: "space-y-2", children: preferredCourses.map((course) => /* @__PURE__ */ jsxs("div", { className: "flex items-start gap-3 group", children: [
        /* @__PURE__ */ jsx(GraduationCap, { className: "text-slate-400 flex-shrink-0 mt-0.5", size: 16, strokeWidth: 1.5 }),
        /* @__PURE__ */ jsxs("div", { className: "min-w-0 flex-1", children: [
          /* @__PURE__ */ jsx("p", { className: "text-sm font-medium text-slate-800 [overflow-wrap:anywhere]", children: formatCourseLabel(course) }),
          (course.country || course.intake) && /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500 mt-0.5", children: [course.country, course.intake].filter(Boolean).join(" • ") })
        ] }),
        canManageCourses && onRemoveCourse && /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 opacity-0 group-hover:opacity-100 transition-opacity shrink-0", onClick: () => onRemoveCourse(course.entryId), title: "Remove course", children: /* @__PURE__ */ jsx(X, { size: 14 }) })
      ] }, course.entryId)) })
    ] })
  ] });
};
const StudentTasksPanel = ({
  student,
  tasks = [],
  userRole,
  highlightTaskId,
  onNavigateToTask,
  currentUser = null,
  counselorIdentitySet = null
}) => {
  const scrollRef = useRef(null);
  const [taskViewScope, setTaskViewScope] = useState("mine");
  const highlightKey = highlightTaskId != null ? String(highlightTaskId).trim() : "";
  const profileKey = resolveProfileStudentKey(student);
  const showTaskScopeToggle =
    canActAsPrimaryCounselorPortalRole(userRole) || userRole === "Country Coordinator";
  const studentTasksForStudent = useMemo(() => {
    return (tasks || []).filter((task) => {
      const tid = resolveTaskStudentKey(task);
      if (!profileKey || !tid || tid !== profileKey) return false;
      if (userRole === "Student" && task.isPrivate) return false;
      return true;
    });
  }, [tasks, profileKey, userRole]);
  const studentTasksRaw = useMemo(() => {
    if (showTaskScopeToggle && taskViewScope === "mine") {
      return filterTasksForCounselor(
        studentTasksForStudent,
        currentUser,
        [student],
        counselorIdentitySet
      );
    }
    return studentTasksForStudent;
  }, [
    studentTasksForStudent,
    showTaskScopeToggle,
    taskViewScope,
    currentUser,
    student,
    counselorIdentitySet
  ]);
  const studentTasks = [...studentTasksRaw].sort((a, b) => {
    if (!highlightKey) return 0;
    const aid = String(a.id ?? "");
    const bid = String(b.id ?? "");
    if (aid === highlightKey) return -1;
    if (bid === highlightKey) return 1;
    return 0;
  });
  useEffect(() => {
    if (!highlightKey || typeof document === "undefined") return;
    const root = scrollRef.current;
    if (!root) return;
    const node = root.querySelector(`[data-profile-task-id="${CSS.escape(highlightKey)}"]`);
    node?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [highlightKey, student.id, studentTasks.length]);
  const pendingCount = studentTasks.filter((task) => task.status !== "Completed").length;
  const statusBadgeClass = (status) => {
    switch (String(status || "").trim()) {
      case "Completed":
        return "bg-emerald-50 text-emerald-700 border border-emerald-100";
      case "In Progress":
        return "bg-blue-50 text-blue-700 border border-blue-100";
      case "In Review":
        return "bg-purple-50 text-purple-700 border border-purple-100";
      case "Overdue":
        return "bg-rose-50 text-rose-700 border border-rose-100";
      case "Pending":
        return "bg-amber-50 text-amber-700 border border-amber-100";
      default:
        return "bg-slate-100 text-slate-600 border border-slate-200";
    }
  };
  const emptyTasksMessage =
    studentTasks.length === 0 &&
    showTaskScopeToggle &&
    taskViewScope === "mine" &&
    studentTasksForStudent.length > 0
      ? "No tasks assigned to you for this student. Switch to All Tasks to see the full list."
      : "No tasks found for this student.";
  return /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl p-5 shadow-sm", children: [
    /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between mb-4 gap-2", children: [
      /* @__PURE__ */ jsx("h3", { className: "text-sm font-semibold text-slate-900", children: "Student Tasks" }),
      /* @__PURE__ */ jsxs("span", { className: "text-[10px] font-bold bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full uppercase tracking-wide shrink-0", children: [
        pendingCount,
        " Pending"
      ] })
    ] }),
    showTaskScopeToggle &&
      /* @__PURE__ */ jsx("div", {
        className: "flex flex-wrap bg-slate-100 p-1 rounded-lg gap-1 mb-3",
        role: "tablist",
        "aria-label": "Student task scope",
        children: [
          /* @__PURE__ */ jsx(
            "button",
            {
              type: "button",
              role: "tab",
              "aria-selected": taskViewScope === "all",
              onClick: () => setTaskViewScope("all"),
              className: `px-3 py-1 text-xs font-medium rounded-md transition-all ${taskViewScope === "all" ? "bg-white text-indigo-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`,
              children: "All Tasks"
            }
          ),
          /* @__PURE__ */ jsx(
            "button",
            {
              type: "button",
              role: "tab",
              "aria-selected": taskViewScope === "mine",
              onClick: () => setTaskViewScope("mine"),
              className: `px-3 py-1 text-xs font-medium rounded-md transition-all ${taskViewScope === "mine" ? "bg-white text-indigo-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`,
              children: "My Tasks"
            }
          )
        ]
      }),
    highlightKey && userRole !== "Student" && onNavigateToTask && /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-600 mb-2", children: "Focused task from your dashboard — you can also edit status in Task Manager." }),
    highlightKey && userRole !== "Student" && onNavigateToTask && /* @__PURE__ */ jsx("div", { className: "mb-3", children: /* @__PURE__ */ jsx(
      Button,
      {
        size: "sm",
        variant: "outline",
        className: "w-full text-xs",
        onClick: () => onNavigateToTask(highlightKey),
        children: "Open in Task Manager"
      }
    ) }),
    studentTasks.length === 0 ? /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 italic", children: emptyTasksMessage }) : /* @__PURE__ */ jsx("div", { ref: scrollRef, className: "space-y-2 max-h-52 overflow-y-auto pr-1", children: studentTasks.slice(0, 12).map((task) => {
      const isHi = highlightKey && String(task.id ?? "") === highlightKey;
      return /* @__PURE__ */ jsxs(
        "div",
        {
          "data-profile-task-id": String(task.id ?? ""),
          className: `p-2.5 rounded-lg border text-left transition-colors ${isHi ? "border-indigo-400 bg-indigo-50 ring-2 ring-indigo-200 shadow-sm" : "border-slate-100 bg-slate-50"}`,
          children: [
            /* @__PURE__ */ jsxs("div", { className: "flex items-start justify-between gap-2", children: [
              /* @__PURE__ */ jsx("p", { className: "text-xs font-semibold text-slate-800 min-w-0", children: task.task }),
              isHi && /* @__PURE__ */ jsx("span", { className: "text-[9px] font-bold uppercase tracking-wide text-indigo-700 bg-white/80 border border-indigo-200 px-1.5 py-0.5 rounded shrink-0", children: "Here" })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "mt-1 flex items-center justify-between text-[10px] text-slate-500", children: [
              /* @__PURE__ */ jsx("span", { className: `inline-flex items-center font-semibold px-1.5 py-0.5 rounded-full ${statusBadgeClass(task.status)}`, children: task.status }),
              /* @__PURE__ */ jsxs("span", { children: [
                "Due: ",
                task.dueDate || "N/A"
              ] })
            ] })
          ]
        },
        task.id
      );
    }) })
  ] });
};
const SpecializedNotes = ({ student, onUpdateStudent, currentUser, authenticatedUser, userRole }) => {
  const [draft, setDraft] = useState("");
  const [dialog, setDialog] = useState(null);
  const authorLabel = String(currentUser?.name || currentUser?.username || authenticatedUser?.username || authenticatedUser?.email || "Staff").trim() || "Staff";
  const notes = Array.isArray(student?.specializedNotes) ? student.specializedNotes : [];
  const persistNotes = (next) => {
    onUpdateStudent?.({ ...student, specializedNotes: next });
  };
  const handleAddNote = () => {
    const text = draft.trim();
    if (!text) return;
    const newNote = {
      id: `sn-${Date.now()}-${Math.floor(Math.random() * 1e4)}`,
      text,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      author: authorLabel,
      authorId: currentUser?.id ? String(currentUser.id) : ""
    };
    persistNotes([newNote, ...notes]);
    setDraft("");
  };
  const formatWhen = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
  };
  const preview = (text) => {
    const t = String(text || "").trim();
    if (t.length <= 90) return t;
    return `${t.slice(0, 87)}...`;
  };
  if (userRole === "Student") return null;
  return /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl p-5 shadow-sm", children: [
    /* @__PURE__ */ jsxs("h3", { className: "text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2", children: [
      /* @__PURE__ */ jsx(ShieldAlert, { size: 16, className: "text-indigo-600" }),
      " Specialized Notes"
    ] }),
    /* @__PURE__ */ jsx("p", { className: "text-[10px] text-slate-500 mb-3", children: "Stored only on this student record. Not shown in Student History." }),
    /* @__PURE__ */ jsxs("div", { className: "space-y-2 mb-4 max-h-52 overflow-y-auto pr-1", children: [
      notes.length === 0 && /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 italic", children: "No specialized notes yet." }),
      notes.map((n) => /* @__PURE__ */ jsxs("div", { className: "bg-slate-50 p-2.5 rounded-lg border border-slate-100 text-xs flex gap-2 items-start justify-between group", children: [
        /* @__PURE__ */ jsxs("div", { className: "min-w-0 flex-1", children: [
          /* @__PURE__ */ jsx("p", { className: "text-slate-700 line-clamp-2", children: preview(n.text) }),
          /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap gap-x-2 mt-1 text-[10px] text-slate-400", children: [
            /* @__PURE__ */ jsx("span", { children: n.author || authorLabel }),
            /* @__PURE__ */ jsx("span", { children: formatWhen(n.updatedAt || n.createdAt) })
          ] })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-0.5 flex-shrink-0", children: [
          /* @__PURE__ */ jsx(
            "button",
            {
              type: "button",
              title: "View",
              className: "p-1.5 rounded-md text-slate-500 hover:bg-white hover:text-indigo-600 border border-transparent hover:border-slate-200",
              onClick: () => setDialog({ kind: "view", note: n }),
              children: /* @__PURE__ */ jsx(Eye, { size: 14 })
            }
          ),
          /* @__PURE__ */ jsx(
            "button",
            {
              type: "button",
              title: "Edit",
              className: "p-1.5 rounded-md text-slate-500 hover:bg-white hover:text-indigo-600 border border-transparent hover:border-slate-200",
              onClick: () => setDialog({ kind: "edit", note: n, draft: n.text }),
              children: /* @__PURE__ */ jsx(Pencil, { size: 14 })
            }
          ),
          /* @__PURE__ */ jsx(
            "button",
            {
              type: "button",
              title: "Delete",
              className: "p-1.5 rounded-md text-slate-500 hover:bg-white hover:text-rose-600 border border-transparent hover:border-slate-200",
              onClick: () => setDialog({ kind: "delete", note: n }),
              children: /* @__PURE__ */ jsx(Trash2, { size: 14 })
            }
          )
        ] })
      ] }, n.id))
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "space-y-2", children: [
      /* @__PURE__ */ jsx("textarea", {
        className: "w-full text-xs border border-gray-200 rounded-lg px-3 py-2 min-h-[72px] focus:outline-none focus:border-indigo-500 resize-y",
        placeholder: "Add a specialized note...",
        value: draft,
        onChange: (e) => setDraft(e.target.value)
      }),
      /* @__PURE__ */ jsx(Button, { size: "sm", className: "w-full sm:w-auto", onClick: handleAddNote, disabled: !draft.trim(), children: "Save note" })
    ] }),
    dialog && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[140] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: () => setDialog(null), children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-lg w-full max-h-[85vh] overflow-hidden flex flex-col", onClick: (e) => e.stopPropagation(), children: [
      dialog.kind === "view" && /* @__PURE__ */ jsxs(React.Fragment, { children: [
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
          /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Specialized note" }),
          /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: () => setDialog(null), children: /* @__PURE__ */ jsx(X, { size: 18 }) })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "p-4 overflow-y-auto flex-1", children: [
          /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-800 whitespace-pre-wrap break-words", children: dialog.note.text }),
          /* @__PURE__ */ jsxs("div", { className: "mt-4 text-[11px] text-slate-500 space-y-1", children: [
            /* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-600", children: "Author: " }), dialog.note.author || "—"] }),
            /* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-600", children: "Created: " }), formatWhen(dialog.note.createdAt)] }),
            dialog.note.updatedAt && /* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-600", children: "Updated: " }), formatWhen(dialog.note.updatedAt)] })
          ] })
        ] }),
        /* @__PURE__ */ jsx("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end", children: /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: () => setDialog(null), children: "Close" }) })
      ] }),
      dialog.kind === "edit" && /* @__PURE__ */ jsxs(React.Fragment, { children: [
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
          /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Edit note" }),
          /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: () => setDialog(null), children: /* @__PURE__ */ jsx(X, { size: 18 }) })
        ] }),
        /* @__PURE__ */ jsx("div", { className: "p-4", children: /* @__PURE__ */ jsx("textarea", {
          className: "w-full text-sm border border-gray-200 rounded-lg px-3 py-2 min-h-[140px] focus:outline-none focus:border-indigo-500",
          value: dialog.draft,
          onChange: (e) => setDialog({ ...dialog, draft: e.target.value })
        }) }),
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
          /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: () => setDialog(null), children: "Cancel" }),
          /* @__PURE__ */ jsx(Button, {
            size: "sm",
            onClick: () => {
              const text = String(dialog.draft || "").trim();
              if (!text) return;
              const id = dialog.note.id;
              const next = notes.map((item) => item.id === id ? {
                ...item,
                text,
                updatedAt: (/* @__PURE__ */ new Date()).toISOString()
              } : item);
              persistNotes(next);
              setDialog(null);
            },
            disabled: !String(dialog.draft || "").trim(),
            children: "Save changes"
          })
        ] })
      ] }),
      dialog.kind === "delete" && /* @__PURE__ */ jsxs(React.Fragment, { children: [
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 bg-slate-50/80", children: [
          /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Delete note?" }),
          /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500 mt-1", children: "This cannot be undone." })
        ] }),
        /* @__PURE__ */ jsx("div", { className: "p-4 max-h-40 overflow-y-auto", children: /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-600 whitespace-pre-wrap break-words", children: preview(dialog.note.text) }) }),
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
          /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: () => setDialog(null), children: "Cancel" }),
          /* @__PURE__ */ jsx(Button, {
            size: "sm",
            className: "bg-rose-600 hover:bg-rose-700 border-none text-white",
            onClick: () => {
              persistNotes(notes.filter((item) => item.id !== dialog.note.id));
              setDialog(null);
            },
            children: "Delete"
          })
        ] })
      ] })
    ] }) })
  ] });
};
const MeetingNotes = ({ student, onUpdateStudent, currentUser, authenticatedUser, userRole }) => {
  const [addDraft, setAddDraft] = useState("");
  const [addMeetingDate, setAddMeetingDate] = useState("");
  const [dialog, setDialog] = useState(null);
  const authorLabel = String(currentUser?.name || currentUser?.username || authenticatedUser?.username || authenticatedUser?.email || "Staff").trim() || "Staff";
  const notes = Array.isArray(student?.meetingNotes) ? student.meetingNotes : [];
  const persistNotes = (next) => {
    onUpdateStudent?.({ ...student, meetingNotes: next });
  };
  const handleAddNote = () => {
    const text = addDraft.trim();
    if (!text) return;
    const newNote = {
      id: `mn-${Date.now()}-${Math.floor(Math.random() * 1e4)}`,
      text,
      meetingDate: String(addMeetingDate || "").trim() || "",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      author: authorLabel,
      authorId: currentUser?.id ? String(currentUser.id) : ""
    };
    persistNotes([newNote, ...notes]);
    setAddDraft("");
    setAddMeetingDate("");
    setDialog(null);
  };
  const formatWhen = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
  };
  const preview = (text) => {
    const t = String(text || "").trim();
    if (t.length <= 90) return t;
    return `${t.slice(0, 87)}...`;
  };
  if (userRole === "Student") return null;
  return /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl p-5 shadow-sm", children: [
    /* @__PURE__ */ jsxs("h3", { className: "text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2", children: [
      /* @__PURE__ */ jsx(Calendar, { size: 16, className: "text-indigo-600" }),
      " Meeting Notes"
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "mb-3 flex flex-col items-start gap-2", children: [
      /* @__PURE__ */ jsx("p", { className: "text-[10px] text-slate-500", children: "Log sessions, calls, and follow-ups. Stored on this student record." }),
      /* @__PURE__ */ jsx(Button, { size: "sm", className: "h-7 px-2.5 text-[11px] font-semibold", onClick: () => setDialog({ kind: "add" }), children: "Add meeting note" })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-1 gap-2 max-h-72 overflow-y-auto pr-1", children: [
      notes.length === 0 && /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 italic", children: "No meeting notes yet." }),
      notes.map((n) => /* @__PURE__ */ jsxs("button", { type: "button", className: "w-full text-left bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs transition hover:bg-white hover:border-slate-200", onClick: () => setDialog({ kind: "view", note: n }), children: [
        /* @__PURE__ */ jsxs("div", { className: "min-w-0", children: [
          n.meetingDate && /* @__PURE__ */ jsx("p", { className: "text-[10px] font-semibold text-indigo-600 mb-0.5", children: n.meetingDate }),
          /* @__PURE__ */ jsx("p", { className: "text-slate-700 line-clamp-3", children: preview(n.text) }),
          /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap gap-x-2 mt-1 text-[10px] text-slate-400", children: [
            /* @__PURE__ */ jsx("span", { children: n.author || authorLabel }),
            /* @__PURE__ */ jsx("span", { children: formatWhen(n.updatedAt || n.createdAt) })
          ] })
        ] })
      ] }, n.id))
    ] }),
    dialog && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[140] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: () => setDialog(null), children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-lg w-full max-h-[85vh] overflow-hidden flex flex-col", onClick: (e) => e.stopPropagation(), children: [
      dialog.kind === "add" && /* @__PURE__ */ jsxs(React.Fragment, { children: [
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
          /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Add meeting note" }),
          /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: () => setDialog(null), children: /* @__PURE__ */ jsx(X, { size: 18 }) })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3", children: [
          /* @__PURE__ */ jsxs("label", { className: "block", children: [
            /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Meeting date (optional)" }),
            /* @__PURE__ */ jsx("input", {
              type: "date",
              className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500",
              value: addMeetingDate,
              onChange: (e) => setAddMeetingDate(e.target.value)
            })
          ] }),
          /* @__PURE__ */ jsx("textarea", {
            className: "w-full text-sm border border-gray-200 rounded-lg px-3 py-2 min-h-[140px] focus:outline-none focus:border-indigo-500",
            placeholder: "Add meeting notes in bullets or paragraphs...",
            value: addDraft,
            onChange: (e) => setAddDraft(e.target.value)
          })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
          /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: () => setDialog(null), children: "Cancel" }),
          /* @__PURE__ */ jsx(Button, { size: "sm", onClick: handleAddNote, disabled: !String(addDraft || "").trim(), children: "Save note" })
        ] })
      ] }),
      dialog.kind === "view" && /* @__PURE__ */ jsxs(React.Fragment, { children: [
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
          /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Meeting note" }),
          /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: () => setDialog(null), children: /* @__PURE__ */ jsx(X, { size: 18 }) })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "p-4 overflow-y-auto flex-1", children: [
          dialog.note.meetingDate && /* @__PURE__ */ jsxs("p", { className: "text-xs font-semibold text-indigo-600 mb-2", children: ["Date: ", dialog.note.meetingDate] }),
          /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-800 whitespace-pre-wrap break-words", children: dialog.note.text }),
          /* @__PURE__ */ jsxs("div", { className: "mt-4 text-[11px] text-slate-500 space-y-1", children: [
            /* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-600", children: "Author: " }), dialog.note.author || "—"] }),
            /* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-600", children: "Created: " }), formatWhen(dialog.note.createdAt)] }),
            dialog.note.updatedAt && /* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-600", children: "Updated: " }), formatWhen(dialog.note.updatedAt)] })
          ] })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
          /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: () => setDialog(null), children: "Close" })
        ] })
      ] }),
      dialog.kind === "edit" && /* @__PURE__ */ jsxs(React.Fragment, { children: [
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
          /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Edit meeting note" }),
          /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: () => setDialog(null), children: /* @__PURE__ */ jsx(X, { size: 18 }) })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3", children: [
          /* @__PURE__ */ jsxs("label", { className: "block", children: [
            /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Meeting date" }),
            /* @__PURE__ */ jsx("input", {
              type: "date",
              className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500",
              value: dialog.meetingDate || "",
              onChange: (e) => setDialog({ ...dialog, meetingDate: e.target.value })
            })
          ] }),
          /* @__PURE__ */ jsx("textarea", {
            className: "w-full text-sm border border-gray-200 rounded-lg px-3 py-2 min-h-[140px] focus:outline-none focus:border-indigo-500",
            value: dialog.draft,
            onChange: (e) => setDialog({ ...dialog, draft: e.target.value })
          })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
          /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: () => setDialog(null), children: "Cancel" }),
          /* @__PURE__ */ jsx(Button, {
            size: "sm",
            onClick: () => {
              const text = String(dialog.draft || "").trim();
              if (!text) return;
              const id = dialog.note.id;
              const next = notes.map((item) => item.id === id ? {
                ...item,
                text,
                meetingDate: String(dialog.meetingDate || "").trim(),
                updatedAt: (/* @__PURE__ */ new Date()).toISOString()
              } : item);
              persistNotes(next);
              setDialog(null);
            },
            disabled: !String(dialog.draft || "").trim(),
            children: "Save changes"
          })
        ] })
      ] }),
      dialog.kind === "delete" && /* @__PURE__ */ jsxs(React.Fragment, { children: [
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 bg-slate-50/80", children: [
          /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Delete meeting note?" }),
          /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500 mt-1", children: "This cannot be undone." })
        ] }),
        /* @__PURE__ */ jsx("div", { className: "p-4 max-h-40 overflow-y-auto", children: /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-600 whitespace-pre-wrap break-words", children: preview(dialog.note.text) }) }),
        /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
          /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: () => setDialog(null), children: "Cancel" }),
          /* @__PURE__ */ jsx(Button, {
            size: "sm",
            className: "bg-rose-600 hover:bg-rose-700 border-none text-white",
            onClick: () => {
              persistNotes(notes.filter((item) => item.id !== dialog.note.id));
              setDialog(null);
            },
            children: "Delete"
          })
        ] })
      ] })
    ] }) })
  ] });
};
const ScheduledCallReasons = ({ student }) => {
  const entries = Array.isArray(student?.scheduledCallReasons) ? student.scheduledCallReasons : [];
  const [dialog, setDialog] = useState(null);
  const formatWhen = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
  };
  const preview = (text) => {
    const t = String(text || "").trim();
    if (!t) return "No reason provided";
    if (t.length <= 90) return t;
    return `${t.slice(0, 87)}...`;
  };
  return /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl p-5 shadow-sm", children: [
    /* @__PURE__ */ jsxs("h3", { className: "text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2", children: [
      /* @__PURE__ */ jsx(Phone, { size: 16, className: "text-indigo-600" }),
      " Scheduled Call Reasons"
    ] }),
    /* @__PURE__ */ jsx("p", { className: "text-[10px] text-slate-500 mb-3", children: "Reasons recorded when scheduling deferred inquiry calls. Also shown in Student History." }),
    /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-1 gap-2 max-h-72 overflow-y-auto pr-1", children: [
      entries.length === 0 && /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 italic", children: "No scheduled call reasons yet." }),
      entries.map((entry) => /* @__PURE__ */ jsxs("button", {
        type: "button",
        className: "w-full text-left bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs transition hover:bg-white hover:border-slate-200",
        onClick: () => setDialog({ entry }),
        children: [
          /* @__PURE__ */ jsxs("div", { className: "min-w-0", children: [
            entry.scheduledAt && /* @__PURE__ */ jsx("p", { className: "text-[10px] font-semibold text-indigo-600 mb-0.5", children: formatInquiryScheduledCallLabel(entry.scheduledAt) }),
            /* @__PURE__ */ jsx("p", { className: "text-slate-700 line-clamp-3", children: preview(entry.reason) }),
            /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap gap-x-2 mt-1 text-[10px] text-slate-400", children: [
              /* @__PURE__ */ jsx("span", { children: entry.author || "Staff" }),
              /* @__PURE__ */ jsx("span", { children: formatWhen(entry.createdAt) })
            ] })
          ] })
        ]
      }, entry.id))
    ] }),
    dialog && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[140] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: () => setDialog(null), children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-lg w-full max-h-[85vh] overflow-hidden flex flex-col", onClick: (e) => e.stopPropagation(), children: [
      /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
        /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Scheduled call reason" }),
        /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: () => setDialog(null), children: /* @__PURE__ */ jsx(X, { size: 18 }) })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "p-4 overflow-y-auto flex-1", children: [
        dialog.entry.scheduledAt && /* @__PURE__ */ jsxs("p", { className: "text-xs font-semibold text-indigo-600 mb-2", children: ["Call scheduled: ", formatInquiryScheduledCallLabel(dialog.entry.scheduledAt)] }),
        /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-800 whitespace-pre-wrap break-words", children: String(dialog.entry.reason || "").trim() || "No reason provided." }),
        /* @__PURE__ */ jsxs("div", { className: "mt-4 text-[11px] text-slate-500 space-y-1", children: [
          /* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-600", children: "Author: " }), dialog.entry.author || "—"] }),
          /* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("span", { className: "font-semibold text-slate-600", children: "Recorded: " }), formatWhen(dialog.entry.createdAt)] })
        ] })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
        /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: () => setDialog(null), children: "Close" })
      ] })
    ] }) })
  ] });
};
const StudentHistory = ({ activities, student, assignedCounselorName = "" }) => {
  const genericLabels = new Set([
    "Counselor",
    VISA_OFFICER_ROLE,
    VISA_OFFICER_COUNSELOR_ROLE,
    "Country Coordinator",
    "Manager",
    "Team Lead",
    "Admin",
    "Student",
    "System",
  ]);
  const studentActivities = activities.filter((a) => {
    if (String(a.action || "") === "added specialized note") return false;
    return a.studentId === student.id || a.studentName === student.name || a.target.includes(student.name) || a.user === student.name || student.documents?.some((d) => a.target.includes(d.name)) || a.target.includes(student.id);
  });
  return /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden", children: [
    /* @__PURE__ */ jsxs("div", { className: "p-4 border-b border-gray-100 flex justify-between items-center bg-slate-50/50", children: [
      /* @__PURE__ */ jsxs("h3", { className: "text-sm font-bold text-slate-900 flex items-center gap-2", children: [
        /* @__PURE__ */ jsx(Clock, { size: 16, className: "text-indigo-600" }),
        "Student History"
      ] }),
      /* @__PURE__ */ jsxs("span", { className: "bg-indigo-100 text-indigo-700 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wide flex items-center gap-1", children: [
        studentActivities.length,
        " Events"
      ] })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "divide-y divide-gray-50 max-h-80 overflow-y-auto", children: studentActivities.length > 0 ? studentActivities.map((activity) => /* @__PURE__ */ jsx("div", { className: "p-4 hover:bg-slate-50 transition-colors group", children: /* @__PURE__ */ jsxs("div", { className: "flex items-start gap-3", children: [
      /* @__PURE__ */ jsx("div", { className: "mt-0.5 w-5 h-5 rounded-full border-2 border-indigo-200 flex items-center justify-center bg-indigo-50", children: /* @__PURE__ */ jsx("div", { className: "w-2.5 h-2.5 rounded-full bg-indigo-400" }) }),
      /* @__PURE__ */ jsxs("div", { className: "flex-1 min-w-0", children: [
        /* @__PURE__ */ jsxs("div", { className: "flex justify-between items-start", children: [
          /* @__PURE__ */ jsx("p", { className: "text-sm font-medium text-slate-700 truncate capitalize", children: activity.action === "rejected document" ? "Remove doc" : activity.action === "verified document" ? "Verify doc" : activity.action === "removed rejected document" ? "Delete rejected doc" : activity.action === "removed approved document" ? "Delete approved doc" : activity.action === "added specialized note" ? "Notes" : activity.action === "scheduled inquiry call" ? "Scheduled call" : activity.action }),
          /* @__PURE__ */ jsx("span", { className: "text-[10px] text-slate-400 whitespace-nowrap ml-2", children: activity.timestamp })
        ] }),
        /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500 mt-1 truncate", children: activity.target }),
        /* @__PURE__ */ jsxs("p", { className: "text-[10px] text-slate-400 mt-1 font-medium", children: [
          "By ",
          !genericLabels.has(String(activity.actorName || "").trim()) ? activity.actorName || activity.user : assignedCounselorName || activity.actorName || activity.user,
          " (",
          activity.role,
          ")"
        ] }),
        /* @__PURE__ */ jsxs("p", { className: "text-[10px] text-slate-500 mt-1", children: [
          "Counselor: ",
          activity.counselorName && !genericLabels.has(String(activity.counselorName || "").trim()) ? activity.counselorName : assignedCounselorName || (isCounselorEquivalentPortalRole(activity.role) ? activity.actorName || activity.user || "N/A" : "N/A"),
          " | Student: ",
          activity.studentName || student.name
        ] })
      ] })
    ] }) }, activity.id)) : /* @__PURE__ */ jsxs("div", { className: "p-8 text-center", children: [
      /* @__PURE__ */ jsx("div", { className: "w-12 h-12 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-3", children: /* @__PURE__ */ jsx(Clock, { size: 20, className: "text-slate-300" }) }),
      /* @__PURE__ */ jsx("p", { className: "text-sm font-medium text-slate-600", children: "No history yet" }),
      /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-400 mt-1", children: "Events will appear here" })
    ] }) })
  ] });
};
const StudentProfile = ({
  student,
  onBack,
  onNavigate,
  onOpenStudentChat,
  userRole = "Admin",
  onUpdateStudent,
  onAddActivity,
  onOpenCreateTaskModal,
  tasks = [],
  onAddTasks,
  onUpdateTasks,
  activities = [],
  paymentAccounts = [],
  counselorCanAcceptPayments = false,
  goldLoansAcceptable = true,
  onUpdateInvoice,
  onMergeInvoice,
  onCreateInvoice,
  onUploadStudentDocument,
  onUploadStudentProfileOtherDocument,
  onUploadStudentUniversityOfferLetters,
  onUploadStudentCv,
  employees = [],
  currentUser = null,
  authenticatedUser = null,
  onNotify,
  onSendStaffMessage,
  highlightTaskId = null,
  onNavigateToTask,
  allStudents = [],
  onDismissAssignmentAlert,
  onStudentMovedToRequests,
  onSelectStudent,
  onCompleteStudentIntakeTask,
  counselorIdentitySet = null,
  branchWhatsappEnabled = false,
  branchWhatsappSharedEnabled = false,
  adminChatEnabled = false
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [localStudent, setLocalStudent] = useState(student);
  const [activeTab, setActiveTab] = useState("pipeline");
  const [advanceDialog, setAdvanceDialog] = useState({
    open: false,
    counselorMode: "current",
    counselorId: "",
    taskActions: {}
  });
  const [contactDialog, setContactDialog] = useState({
    open: false,
    email: "",
    phone: ""
  });
  const [budgetDialog, setBudgetDialog] = useState({
    open: false,
    budget: "",
    budgetCurrency: "LKR"
  });
  const [countryDialog, setCountryDialog] = useState({
    open: false,
    country: "",
    reason: "",
    saving: false,
    error: ""
  });
  const [countryOptions, setCountryOptions] = useState([]);
  const [countryChangePending, setCountryChangePending] = useState(false);
  const [enrollmentStatusDialog, setEnrollmentStatusDialog] = useState({
    open: false,
    requestedStatus: "",
    reason: "",
    saving: false,
    error: ""
  });
  const [enrollmentStatusChangePending, setEnrollmentStatusChangePending] = useState(false);
  const [branchDialog, setBranchDialog] = useState({
    open: false,
    branch: "",
    reason: "",
    saving: false,
    error: ""
  });
  const [branchOptions, setBranchOptions] = useState([]);
  const [branchChangePending, setBranchChangePending] = useState(false);
  const [whatsappContactAccount, setWhatsappContactAccount] = useState(null);
  const [whatsappContactLoading, setWhatsappContactLoading] = useState(false);
  const [whatsappContactChangePending, setWhatsappContactChangePending] = useState(false);
  const [whatsappContactDialog, setWhatsappContactDialog] = useState({
    open: false,
    messengerUserId: "",
    reason: "",
    saving: false,
    error: ""
  });
  const [primaryWhatsappConnectPrompt, setPrimaryWhatsappConnectPrompt] = useState({
    open: false,
    reason: "",
    account: null,
  });
  const primaryWhatsappPromptStudentIdRef = useRef("");
  const [intakeDialog, setIntakeDialog] = useState({
    open: false,
    intakeMonth: "",
    intakeYear: "",
    reason: "",
    saving: false,
    error: ""
  });
  const [intakeChangePending, setIntakeChangePending] = useState(false);
  const [registeringDateDialog, setRegisteringDateDialog] = useState({
    open: false,
    date: "",
    reason: "",
    saving: false,
    error: ""
  });
  const [registeringDateChangePending, setRegisteringDateChangePending] = useState(false);
  const [detailChangeDialog, setDetailChangeDialog] = useState({
    open: false,
    saving: false,
    error: ""
  });
  const [detailChangePending, setDetailChangePending] = useState(false);
  const [removalDialog, setRemovalDialog] = useState({
    open: false,
    stage: 1,
    reason: "",
    saving: false,
    error: ""
  });
  const [removalPending, setRemovalPending] = useState(false);
  const [coursesDialog, setCoursesDialog] = useState({
    open: false,
    search: "",
    selected: [],
    programs: [],
    loading: false,
    error: "",
    manualProgramName: "",
    manualUniversity: "",
    manualError: ""
  });
  const [slaResolveBusy, setSlaResolveBusy] = useState(false);
  const [sendingLoginDetails, setSendingLoginDetails] = useState(false);
  const [removingCounselorId, setRemovingCounselorId] = useState("");
  const [addingSecondaryCounselorId, setAddingSecondaryCounselorId] = useState("");
  useEffect(() => {
    setLocalStudent((prev) => {
      if (!student) return student;
      if (String(prev?.id || "") !== String(student?.id || "")) return student;
      const prevAt = new Date(prev?.updatedAt || prev?.stageEnteredAt || 0).getTime();
      const nextAt = new Date(student?.updatedAt || student?.stageEnteredAt || 0).getTime();
      if (!Number.isNaN(nextAt) && (Number.isNaN(prevAt) || nextAt >= prevAt)) return student;
      if (String(prev?.status || "") !== String(student?.status || "")) return student;
      return prev;
    });
  }, [student]);
  const advanceDialogStudentKeyRef = useRef("");
  useEffect(() => {
    const key = resolveProfileStudentKey(student);
    const prev = advanceDialogStudentKeyRef.current;
    advanceDialogStudentKeyRef.current = key;
    if (prev && key && prev !== key) {
      setAdvanceDialog({ open: false, counselorMode: "current", counselorId: "", taskActions: {} });
    }
  }, [student]);
  const [stageSlaClock, setStageSlaClock] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setStageSlaClock((n) => n + 1), SLA_CLOCK_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, []);
  const stageSlaDisplay = useMemo(
    () => getCurrentStageSlaDisplay(localStudent, { now: Date.now(), resolveCountryConfig: resolveCountryDocConfig }),
    [localStudent, stageSlaClock]
  );
  const stageSlaToneClass =
    stageSlaDisplay?.visualTone === "red"
      ? "bg-red-50 text-red-800 border-red-200"
      : stageSlaDisplay?.visualTone === "orange"
        ? "bg-orange-50 text-orange-900 border-orange-200"
        : "bg-green-50 text-green-800 border-green-200";
  const [inquiryTarget, setInquiryTarget] = useState(null);
  const [exportingDocuments, setExportingDocuments] = useState(false);
  const exportingDocumentsRef = useRef(false);
  const inquiryNowMs = useMemo(() => Date.now(), [stageSlaClock]);
  useEffect(() => {
    setInquiryTarget(null);
  }, [String(student?.id ?? "")]);
  const profileMetricsRow = useMemo(() => {
    const country = String(localStudent.country || "").trim();
    const examLine = formatExamResultsSubtitle(localStudent);
    if (examLine) {
      const text = country ? `${country}\u2022${examLine}` : examLine;
      return /* @__PURE__ */ jsx("span", {
        className: "text-sm font-medium text-slate-600 tabular-nums [overflow-wrap:anywhere]",
        children: text
      });
    }
    const legacyLine = buildLegacyMetricsSubtitleLine(localStudent);
    if (!legacyLine) return null;
    return /* @__PURE__ */ jsx("span", {
      className: "text-sm font-medium text-slate-600 tabular-nums [overflow-wrap:anywhere]",
      children: legacyLine
    });
  }, [localStudent]);
  const { config: countryDocConfig } = useCountryDocConfig(localStudent?.country);
  const handleExportDocuments = useCallback(async () => {
    if (exportingDocumentsRef.current) return;
    exportingDocumentsRef.current = true;
    setExportingDocuments(true);
    try {
      const result = await exportStudentDocumentsZip(localStudent, countryDocConfig);
      if (!result.ok) {
        onNotify?.("Export failed", result.error || "Could not export documents.", "error");
        return;
      }
      const skipped = result.skippedCount ? ` (${result.skippedCount} skipped)` : "";
      const docPart =
        result.exportedCount > 0
          ? `${result.exportedCount} document${result.exportedCount === 1 ? "" : "s"}`
          : "no documents";
      const tone = result.partial ? "warning" : "success";
      const partialNote = result.warning ? ` ${result.warning}` : "";
      onNotify?.(
        result.partial ? "Export partial" : "Export ready",
        `Downloaded zip with ${docPart} (pipeline & visa folders by stage/group, plus profile other, offer letters, and CV when present), student-data.csv, and student-data.json${skipped}.${partialNote}`,
        tone
      );
    } catch {
      onNotify?.("Export failed", "Something went wrong while building the zip file.", "error");
    } finally {
      exportingDocumentsRef.current = false;
      setExportingDocuments(false);
    }
  }, [countryDocConfig, localStudent, onNotify]);
  const effectiveStatus = normalizePipelineStatus(localStudent.status);
  const countryStages = useMemo(
    () => getPipelineStagesForConfig(countryDocConfig),
    [countryDocConfig]
  );
  const pipelineSteps = useMemo(
    () => countryStages.map((s) => s.label),
    [countryStages]
  );
  const currentStageOpenSlaViolations = useMemo(
    () => getOpenSlaViolationsForCurrentStage(localStudent),
    [localStudent]
  );
  const visaPilotUnlocked = isVisaPilotUnlockedForConfig(localStudent.status, countryDocConfig);
  useEffect(() => {
    if (!visaPilotUnlocked && activeTab === "visa-pilot") {
      setActiveTab("pipeline");
    }
  }, [visaPilotUnlocked, activeTab]);
  const [openInvoiceCreatePending, setOpenInvoiceCreatePending] = useState(false);
  useEffect(() => {
    setOpenInvoiceCreatePending(false);
    const raw = String(searchParams.get("tab") || "").trim().toLowerCase();
    const allowed = new Set(["pipeline", "resume", "show-money", "ledger", "applications"]);
    if (raw === "visa-pilot" && visaPilotUnlocked) {
      setActiveTab("visa-pilot");
      return;
    }
    if (allowed.has(raw)) {
      setActiveTab(raw);
      return;
    }
    setActiveTab(visaPilotUnlocked ? "visa-pilot" : "pipeline");
  }, [student?.id]);
  useEffect(() => {
    const raw = String(searchParams.get("tab") || "").trim().toLowerCase();
    const allowed = new Set(["pipeline", "resume", "show-money", "ledger", "applications"]);
    if (raw === "visa-pilot" && visaPilotUnlocked) {
      setActiveTab("visa-pilot");
      return;
    }
    if (allowed.has(raw)) {
      setActiveTab(raw);
      return;
    }
    if (raw === "visa-pilot" && !visaPilotUnlocked) {
      setActiveTab("pipeline");
    }
  }, [searchParams, visaPilotUnlocked]);
  const handleProfileTabChange = useCallback((tabName) => {
    setActiveTab(tabName);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("tab", tabName);
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  const handleOpenCreateInvoiceConsumed = useCallback(() => {
    setOpenInvoiceCreatePending(false);
  }, []);
  useEffect(() => {
    if (searchParams.get("createInvoice") !== "1") return;
    setOpenInvoiceCreatePending(true);
    setActiveTab("ledger");
    const next = new URLSearchParams(searchParams);
    next.delete("createInvoice");
    next.set("tab", "ledger");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  const [studentInvoices, setStudentInvoices] = useState([]);
  const loadStudentInvoices = useCallback(async () => {
    const sid = String(localStudent?.id || "").trim();
    if (!sid) { setStudentInvoices([]); return; }
    const result = await getInvoicesByStudentId(sid);
    if (result.ok) setStudentInvoices(result.data);
  }, [localStudent?.id]);
  useEffect(() => { loadStudentInvoices(); }, [loadStudentInvoices]);

  const currentStepIndex = useMemo(() => {
    const idx = getStudentPipelineStepIndex(localStudent.status, countryStages);
    return idx >= 0 ? idx : 0;
  }, [localStudent.status, countryStages]);
  const currentStageLabel = useMemo(() => {
    const fromPipeline = pipelineSteps[currentStepIndex];
    if (fromPipeline) return fromPipeline;
    const status = String(localStudent.status || effectiveStatus || "").trim();
    return status || "—";
  }, [pipelineSteps, currentStepIndex, localStudent.status, effectiveStatus]);
  const currentStageCompletion = useMemo(() => {
    return getCurrentStageCompletionSummary(localStudent, tasks, countryDocConfig);
  }, [localStudent, tasks, countryDocConfig]);
  const nextStep = useMemo(
    () => getNextPipelineStepLabel(localStudent.status, countryDocConfig),
    [localStudent.status, countryDocConfig]
  );
  const enrolledAdvanceBlockReasons = useMemo(
    () => (nextStep === "Enrolled" ? getEnrolledAdvanceBlockReasons(localStudent, studentInvoices, countryDocConfig) : []),
    [nextStep, localStudent, studentInvoices, countryDocConfig]
  );
  const missingRequiredDocsBeforeAdvance = useMemo(
    () => collectMissingDocTypesForStage(localStudent, localStudent.status, countryDocConfig),
    [localStudent, countryDocConfig]
  );
  const pipelineGridSmClass =
    pipelineSteps.length <= 4
      ? "sm:grid-cols-4"
      : pipelineSteps.length <= 5
        ? "sm:grid-cols-5"
        : pipelineSteps.length <= 6
          ? "sm:grid-cols-6"
          : "sm:grid-cols-7";
  const profileStudentKey = useMemo(() => resolveProfileStudentKey(localStudent), [localStudent]);
  const remainingStudentTasks = useMemo(() => {
    if (!profileStudentKey) return [];
    return tasks.filter((task) => {
      const sid = resolveTaskStudentKey(task);
      return Boolean(sid) && sid === profileStudentKey && task.status !== "Completed";
    });
  }, [tasks, profileStudentKey]);
  const actingCounselorId = String(currentUser?.id || authenticatedUser?.id || localStudent.counselor || "").trim();
  const currentCounselorId = String(localStudent.counselor || "").trim() || actingCounselorId;
  const availableBranchCounselors = employees.filter((employee) => {
    return isCounselorRole(employee?.role || employee?.position);
  });
  const reassignableBranchCounselors = availableBranchCounselors.filter(
    (employee) => String(employee?.id || "").trim() !== String(currentCounselorId || "").trim()
  );
  const secondaryCounselorOptions = useMemo(
    () => reassignableBranchCounselors.map((employee) => ({
      id: String(employee.id || "").trim(),
      name: employee.name || employee.username || employee.email || employee.id,
      username: employee.username,
      email: employee.email
    })).filter((entry) => entry.id),
    [reassignableBranchCounselors]
  );
  const assignedCounselorName = (() => {
    const match = employees.find((employee) => employee.id === localStudent.counselor);
    return match?.name || match?.username || localStudent.counselorName || "";
  })();
  const slaNoticeCounselorTeam = useMemo(
    () => buildCounselorTeamEntriesWithFallback(localStudent, employees),
    [localStudent, employees]
  );
  const canEscalateSlaNotice = userRole === "Admin" || userRole === "Manager";
  const handleSlaResolveNow = async () => {
    if (!canEscalateSlaNotice || slaResolveBusy) return;
    if (!onAddTasks) {
      onNotify?.("Unavailable", "Task creation is not available.", "error");
      return;
    }
    const studentDocs = localStudent.documents || [];
    const hasOpenSlaGaps = getOpenSlaViolationsForCurrentStage(localStudent).length > 0;
    if (!hasOpenSlaGaps) {
      onNotify?.("Nothing to resolve", "This SLA notice is already cleared.", "info");
      return;
    }
    const teamIds = slaNoticeCounselorTeam.map((c) => String(c.id || "").trim()).filter((id) => id && id.toLowerCase() !== "unassigned");
    const branchIds = availableBranchCounselors.map((e) => String(e.id || "").trim()).filter(Boolean);
    const targetIds = Array.from(new Set(teamIds.length > 0 ? teamIds : branchIds));
    if (targetIds.length === 0) {
      onNotify?.(
        "No counselors",
        "Assign a counselor on this record or add roster staff for this branch before escalating.",
        "warning"
      );
      return;
    }
    const pk = resolveProfileStudentKey(localStudent);
    const missingLabels = [];
    const seenMiss = /* @__PURE__ */ new Set();
    for (const v of getOpenSlaViolationsForCurrentStage(localStudent)) {
      for (const it of getEffectiveSlaViolationMissingItems(v, studentDocs)) {
        const k = String(it || "").trim();
        if (!k) continue;
        const low = k.toLowerCase();
        if (seenMiss.has(low)) continue;
        seenMiss.add(low);
        missingLabels.push(k);
      }
    }
    const missShort =
      missingLabels.length > 0
        ? `${missingLabels.slice(0, 6).join(", ")}${missingLabels.length > 6 ? "…" : ""}`
        : "mandatory requirements";
    const TASK_PREFIX = "SLA notice (management)";
    const pendingManagementSlaTask = (counselorId) =>
      (tasks || []).some((t) => {
        if (String(t.status || "") === "Completed") return false;
        if (resolveTaskStudentKey(t) !== pk) return false;
        const title = String(t.task || "");
        if (!title.startsWith(TASK_PREFIX)) return false;
        const to = Array.isArray(t.assigned_to) ? t.assigned_to : [];
        return to.some((a) => String(a || "").trim() === counselorId);
      });
    const toCreate = targetIds.filter((id) => !pendingManagementSlaTask(id));
    if (toCreate.length === 0) {
      onNotify?.(
        "Already escalated",
        "Each targeted counselor already has an open management SLA task for this student.",
        "info"
      );
      return;
    }
    setSlaResolveBusy(true);
    try {
      const due = /* @__PURE__ */ new Date();
      due.setDate(due.getDate() + 1);
      const dueDate = due.toISOString().split("T")[0];
      const now = Date.now();
      const actorLabel = String(currentUser?.name || authenticatedUser?.username || userRole || "Staff").trim() || userRole;
      const newTasks = toCreate.map((counselorId, idx) => ({
        id: `T-SLA-${localStudent.id}-${counselorId}-${now}-${idx}`,
        task: `${TASK_PREFIX}: ${missShort} — ${localStudent.name}`.slice(0, 500),
        assigned_to: [counselorId],
        student_id: localStudent.id,
        priority: "High",
        status: "Pending",
        dueDate,
        tier: "Global",
        phase: 1,
        isBlocking: true,
        isPrivate: true
      }));
      const addRes = await onAddTasks(newTasks);
      let messagesOk = 0;
      let messagesFail = 0;
      if (addRes?.ok && typeof onSendStaffMessage === "function") {
        const msgBody = `${actorLabel} (${userRole}) escalated an SLA requirement notice for ${localStudent.name} (${localStudent.id}). Gaps: ${missShort}. A HIGH priority task was added to your list — please complete missing items in the pipeline / documents.`;
        for (const counselorId of toCreate) {
          const msgRes = await onSendStaffMessage(msgBody, counselorId);
          if (msgRes?.ok) messagesOk += 1;
          else messagesFail += 1;
        }
      }
      if (addRes?.ok) {
        onAddActivity?.({
          user: userRole,
          role: userRole,
          action: "escalated SLA requirement notice",
          target: `${localStudent.name}: ${toCreate.length} counselor task(s); ${messagesOk} portal message(s)`,
          type: "task",
          studentName: localStudent.name,
          studentId: localStudent.id
        });
        if (typeof onSendStaffMessage === "function") {
          if (messagesFail === 0) {
            onNotify?.(
              "Escalation sent",
              `Created ${toCreate.length} high priority task(s) and notified counselors in Messages.`,
              "success"
            );
          } else {
            onNotify?.(
              "Partially sent",
              `Created ${toCreate.length} task(s). ${messagesOk} counselor message(s) sent; ${messagesFail} failed.`,
              messagesOk > 0 ? "warning" : "error"
            );
          }
        } else {
          onNotify?.("Tasks created", `Created ${toCreate.length} high priority counselor task(s).`, "success");
        }
      } else {
        onNotify?.("Escalation issue", addRes?.error || "Some tasks could not be saved.", "error");
      }
    } finally {
      setSlaResolveBusy(false);
    }
  };
  const canManagerEditContact = userRole === "Manager" || userRole === "Admin";
  const canSetAnnualBudget = ["Admin", "Manager"].includes(userRole) || isCounselorEquivalentPortalRole(userRole);
  const canRequestCountryChange = userRole !== "Student" && userRole !== "Accountant";
  const canRequestEnrollmentStatusChange = Boolean(userRole);
  const canRequestBranchChange = userRole !== "Student" && userRole !== "Accountant";
  const canRequestWhatsappContactChange =
    branchWhatsappEnabled === true &&
    branchWhatsappSharedEnabled !== true &&
    userRole !== "Student" &&
    userRole !== "Accountant";
  const canRequestIntakeChange = userRole !== "Student" && userRole !== "Accountant";
  const canRequestRegisteringDateChange = userRole !== "Student" && userRole !== "Accountant";
  const canRequestStudentDetailChange = userRole !== "Student" && userRole !== "Accountant";
  const profileIntakeOptions = useIntakeOptionsForCountry(localStudent?.country);
  const canRequestStudentRemoval = userRole !== "Student" && userRole !== "Accountant";
  const canSendLoginDetails = userRole !== "Student" && userRole !== "Accountant";
  const canManagePreferredCourses = userRole !== "Student" && userRole !== "Accountant";
  const preferredCourses = useMemo(
    () => normalizePreferredCourses(localStudent?.preferredCourses),
    [localStudent?.preferredCourses]
  );
  const showCounselorsRosterSection =
    ["Admin", "Manager", "Team Lead", "Country Coordinator"].includes(userRole) ||
    isCounselorEquivalentPortalRole(userRole);
  const canManageStudentCounselors = userRole === "Admin" || userRole === "Manager" || userRole === "Team Lead" || userRole === "Country Coordinator";
  const handleUpdateStudentLocal = (updated) => {
    if (updated.country !== localStudent.country) {
      const archivedVisa = {
        country: localStudent.country,
        milestones: localStudent.visa || {},
        archivedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      updated.visaHistory = [...localStudent.visaHistory || [], archivedVisa];
      updated.visa = {};
      onAddActivity?.({
        user: userRole,
        role: userRole,
        action: "reconfigured Visa Pilot",
        target: `Destination changed from ${localStudent.country} to ${updated.country}. Old progress archived.`,
        type: "system",
        studentName: localStudent.name,
        studentId: localStudent.id
      });
    }
    const slaNext = reconcileStudentSlaViolationsWithDocuments(updated);
    const next = slaNext !== void 0 ? { ...updated, slaViolations: slaNext } : updated;
    setLocalStudent(next);
    return onUpdateStudent?.(next);
  };
  const handleResumeSaveCV = (cvData, mergeBase) => {
    handleUpdateStudentLocal({
      ...(mergeBase || localStudent),
      generatedCV: cvData
    });
    onNotify?.("Resume saved", `${localStudent.name}'s AI resume was saved.`, "success");
  };
  const handleProfileUploadCv = async (payload) => {
    if (!onUploadStudentCv) {
      return { ok: false, error: "Student CV upload is not available." };
    }
    const result = await onUploadStudentCv(payload);
    if (result?.ok && result.data) {
      handleUpdateStudentLocal(result.data);
    }
    return result;
  };
  const handleAdvancePipeline = () => {
    if (!nextStep) return;
    const defaultTaskActions = remainingStudentTasks.reduce((acc, task) => {
      acc[task.id] = "assign-me";
      return acc;
    }, {});
    setAdvanceDialog({
      open: true,
      counselorMode: "current",
      counselorId: localStudent.counselor || "",
      taskActions: defaultTaskActions
    });
  };
  const openContactDialog = (field) => {
    if (!canManagerEditContact) return;
    const focus = field === "email" || field === "phone" ? field : "both";
    setContactDialog({
      open: true,
      focus,
      email: String(localStudent.email || ""),
      phone: String(localStudent.phone || "")
    });
  };
  const closeContactDialog = () => {
    setContactDialog((prev) => ({ ...prev, open: false }));
  };
  const openBudgetDialog = () => {
    if (!canSetAnnualBudget || hasStudentAnnualBudget(localStudent)) return;
    setBudgetDialog({
      open: true,
      budget: "",
      budgetCurrency: String(localStudent.budgetCurrency || "LKR").trim().toUpperCase() || "LKR"
    });
  };
  const closeBudgetDialog = () => {
    setBudgetDialog((prev) => ({ ...prev, open: false }));
  };
  const refreshCountryChangePending = useCallback(async () => {
    const studentId = String(localStudent?.id || "").trim();
    if (!studentId) {
      setCountryChangePending(false);
      return;
    }
    const result = await getCountryChangeRequests({ studentId, pendingOnly: true });
    setCountryChangePending(result.ok && Array.isArray(result.data) && result.data.length > 0);
  }, [localStudent?.id]);
  const refreshBranchChangePending = useCallback(async () => {
    const studentId = String(localStudent?.id || "").trim();
    if (!studentId) {
      setBranchChangePending(false);
      return;
    }
    const result = await getBranchChangeRequests({ studentId, pendingOnly: true });
    setBranchChangePending(result.ok && Array.isArray(result.data) && result.data.length > 0);
  }, [localStudent?.id]);
  const refreshWhatsappContactChangePending = useCallback(async () => {
    const studentId = String(localStudent?.id || "").trim();
    if (!studentId || !branchWhatsappEnabled) {
      setWhatsappContactChangePending(false);
      return;
    }
    const result = await getBranchWhatsappMessengerChangeRequests({ studentId, pendingOnly: true });
    setWhatsappContactChangePending(result.ok && Array.isArray(result.data) && result.data.length > 0);
  }, [branchWhatsappEnabled, localStudent?.id]);
  const localStudentRef = useRef(localStudent);
  localStudentRef.current = localStudent;
  const refreshWhatsappContactAccount = useCallback(async () => {
    if (!branchWhatsappEnabled) {
      setWhatsappContactAccount(null);
      setWhatsappContactLoading(false);
      return;
    }
    const branchLabel = String(localStudentRef.current?.branch || "").trim();
    if (!branchLabel) {
      setWhatsappContactAccount(null);
      setWhatsappContactLoading(false);
      return;
    }
    setWhatsappContactLoading(true);
    const account = await resolveStudentWhatsappContactAccount(localStudentRef.current, "", {
      sharedAccount: branchWhatsappSharedEnabled === true,
    });
    setWhatsappContactAccount(account);
    setWhatsappContactLoading(false);
  }, [
    branchWhatsappEnabled,
    branchWhatsappSharedEnabled,
    localStudent?.branch,
    localStudent?.id,
    localStudent?.branchWhatsappMessengerUserId,
  ]);
  const refreshDetailChangePending = useCallback(async () => {
    const studentId = String(localStudent?.id || "").trim();
    if (!studentId) {
      setDetailChangePending(false);
      return;
    }
    const result = await getStudentDetailChangeRequests({ studentId, pendingOnly: true });
    setDetailChangePending(result.ok && Array.isArray(result.data) && result.data.length > 0);
  }, [localStudent?.id]);
  const refreshRemovalPending = useCallback(async () => {
    const studentId = String(localStudent?.id || "").trim();
    if (!studentId) {
      setRemovalPending(false);
      return;
    }
    const result = await getStudentRemovalRequests({ studentId, pendingOnly: true });
    setRemovalPending(result.ok && Array.isArray(result.data) && result.data.length > 0);
  }, [localStudent?.id]);
  const refreshEnrollmentStatusChangePending = useCallback(async () => {
    const studentId = String(localStudent?.id || "").trim();
    if (!studentId) {
      setEnrollmentStatusChangePending(false);
      return;
    }
    const result = await getEnrollmentStatusChangeRequests({ studentId, pendingOnly: true });
    setEnrollmentStatusChangePending(result.ok && Array.isArray(result.data) && result.data.length > 0);
  }, [localStudent?.id]);
  const refreshIntakeChangePending = useCallback(async () => {
    const studentId = String(localStudent?.id || "").trim();
    if (!studentId) {
      setIntakeChangePending(false);
      return;
    }
    const result = await getIntakeChangeRequests({ studentId, pendingOnly: true });
    setIntakeChangePending(result.ok && Array.isArray(result.data) && result.data.length > 0);
  }, [localStudent?.id]);
  const refreshRegisteringDateChangePending = useCallback(async () => {
    const studentId = String(localStudent?.id || "").trim();
    if (!studentId) {
      setRegisteringDateChangePending(false);
      return;
    }
    const result = await getRegistrationDateChangeRequests({ studentId, pendingOnly: true });
    setRegisteringDateChangePending(result.ok && Array.isArray(result.data) && result.data.length > 0);
  }, [localStudent?.id]);
  useEffect(() => {
    refreshCountryChangePending();
    refreshBranchChangePending();
    refreshWhatsappContactChangePending();
    refreshIntakeChangePending();
    refreshRegisteringDateChangePending();
    refreshDetailChangePending();
    refreshRemovalPending();
    refreshEnrollmentStatusChangePending();
  }, [refreshCountryChangePending, refreshBranchChangePending, refreshWhatsappContactChangePending, refreshIntakeChangePending, refreshRegisteringDateChangePending, refreshDetailChangePending, refreshRemovalPending, refreshEnrollmentStatusChangePending]);
  useEffect(() => {
    refreshWhatsappContactAccount();
  }, [refreshWhatsappContactAccount]);
  useEffect(() => {
    primaryWhatsappPromptStudentIdRef.current = "";
    setPrimaryWhatsappConnectPrompt({ open: false, reason: "", account: null });
  }, [localStudent?.id, localStudent?.branchWhatsappMessengerUserId]);
  useEffect(() => {
    if (!branchWhatsappEnabled || userRole === "Student") return;
    if (whatsappContactLoading) return;
    const studentId = String(localStudent?.id || "").trim();
    if (!studentId) return;
    if (primaryWhatsappPromptStudentIdRef.current === studentId) return;
    let cancelled = false;
    (async () => {
      const readiness = await getStudentPrimaryWhatsappSendReadiness(localStudent, {
        sharedAccount: branchWhatsappSharedEnabled === true,
      });
      if (cancelled || readiness.ready) return;
      primaryWhatsappPromptStudentIdRef.current = studentId;
      setPrimaryWhatsappConnectPrompt({
        open: true,
        reason: readiness.reason || "",
        account: readiness.account,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [
    branchWhatsappEnabled,
    branchWhatsappSharedEnabled,
    userRole,
    localStudent,
    whatsappContactLoading,
    whatsappContactAccount?.connected,
    whatsappContactAccount?.userId,
  ]);
  const openCountryDialog = async () => {
    if (!canRequestCountryChange || countryChangePending) return;
    const branch = String(localStudent.branch || currentUser?.branch || "").trim();
    const countriesRes = await getCountries(branch || undefined);
    const options = countriesRes.ok && Array.isArray(countriesRes.data) ? countriesRes.data : [];
    const currentCountry = String(localStudent.country || "").trim().toLowerCase();
    const filtered = options.filter((c) => String(c || "").trim().toLowerCase() !== currentCountry);
    setCountryOptions(filtered);
    setCountryDialog({
      open: true,
      country: filtered[0] || "",
      reason: "",
      saving: false,
      error: ""
    });
  };
  const closeCountryDialog = () => {
    setCountryDialog((prev) => ({ ...prev, open: false, saving: false, error: "" }));
  };
  const handleSubmitCountryChange = async () => {
    if (!canRequestCountryChange || countryChangePending) return;
    const requestedCountry = String(countryDialog.country || "").trim();
    const reason = String(countryDialog.reason || "").trim();
    const requesterId = String(currentUser?.id || authenticatedUser?.id || "").trim();
    const requesterName = String(
      currentUser?.username || currentUser?.name || authenticatedUser?.username || authenticatedUser?.name || userRole
    ).trim();
    if (!requestedCountry) {
      setCountryDialog((prev) => ({ ...prev, error: "Select a country." }));
      return;
    }
    if (!reason) {
      setCountryDialog((prev) => ({ ...prev, error: "Enter a reason for this change." }));
      return;
    }
    if (!requesterId) {
      setCountryDialog((prev) => ({ ...prev, error: "Could not identify your account." }));
      return;
    }
    setCountryDialog((prev) => ({ ...prev, saving: true, error: "" }));
    const result = await createCountryChangeRequest({
      studentId: localStudent.id,
      studentName: localStudent.name,
      requestedCountry,
      reason,
      requestedByUserId: requesterId,
      requestedByName: requesterName,
      requestedByRole: userRole
    });
    if (!result.ok) {
      setCountryDialog((prev) => ({ ...prev, saving: false, error: result.error || "Failed to submit request." }));
      return;
    }
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "requested country change",
      target: `${localStudent.name} (${localStudent.country || "—"} → ${requestedCountry})`,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    onNotify?.(
      "Request submitted",
      `Country change to ${requestedCountry} is pending approval.`,
      "success"
    );
    setCountryChangePending(true);
    closeCountryDialog();
  };
  const openEnrollmentStatusDialog = () => {
    if (!canRequestEnrollmentStatusChange || enrollmentStatusChangePending) return;
    setEnrollmentStatusDialog({
      open: true,
      requestedStatus: "",
      reason: "",
      saving: false,
      error: ""
    });
  };
  const closeEnrollmentStatusDialog = () => {
    setEnrollmentStatusDialog((prev) => ({ ...prev, open: false, saving: false, error: "" }));
  };
  const handleSubmitEnrollmentStatusChange = async () => {
    if (!canRequestEnrollmentStatusChange || enrollmentStatusChangePending) return;
    const requestedStatus = normalizeEnrollmentStatus(enrollmentStatusDialog.requestedStatus, "");
    const reason = String(enrollmentStatusDialog.reason || "").trim();
    const requesterId = String(currentUser?.id || authenticatedUser?.id || "").trim();
    const requesterName = String(
      currentUser?.username || currentUser?.name || authenticatedUser?.username || authenticatedUser?.name || userRole
    ).trim();
    if (requestedStatus !== "active" && requestedStatus !== "dropped") {
      setEnrollmentStatusDialog((prev) => ({ ...prev, error: "Choose Active or Dropped." }));
      return;
    }
    if (!reason) {
      setEnrollmentStatusDialog((prev) => ({ ...prev, error: "Enter a reason for this change." }));
      return;
    }
    if (!requesterId) {
      setEnrollmentStatusDialog((prev) => ({ ...prev, error: "Could not identify your account." }));
      return;
    }
    setEnrollmentStatusDialog((prev) => ({ ...prev, saving: true, error: "" }));
    const result = await createEnrollmentStatusChangeRequest({
      studentId: localStudent.id,
      studentName: localStudent.name,
      requestedStatus,
      reason,
      requestedByUserId: requesterId,
      requestedByName: requesterName,
      requestedByRole: userRole
    });
    if (!result.ok) {
      setEnrollmentStatusDialog((prev) => ({ ...prev, saving: false, error: result.error || "Failed to submit request." }));
      return;
    }
    const requestedLabel = formatEnrollmentStatusLabel(requestedStatus);
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "requested status change",
      target: `${localStudent.name} (${formatEnrollmentStatusLabel(localStudent.enrollmentStatus)} → ${requestedLabel})`,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    onNotify?.(
      "Request submitted",
      `Status change to ${requestedLabel} is pending admin approval.`,
      "success"
    );
    setEnrollmentStatusChangePending(true);
    closeEnrollmentStatusDialog();
  };
  const openBranchDialog = async () => {
    if (!canRequestBranchChange || branchChangePending) return;
    const branchesRes = await getBranches();
    const options = branchesRes.ok && Array.isArray(branchesRes.data)
      ? Array.from(new Set(branchesRes.data.map((b) => String(b?.location || "").trim()).filter(Boolean)))
      : [];
    const currentBranch = String(localStudent.branch || "").trim().toLowerCase();
    const filtered = options.filter((b) => String(b || "").trim().toLowerCase() !== currentBranch);
    setBranchOptions(filtered);
    setBranchDialog({
      open: true,
      branch: filtered[0] || "",
      reason: "",
      saving: false,
      error: ""
    });
  };
  const closeBranchDialog = () => {
    setBranchDialog((prev) => ({ ...prev, open: false, saving: false, error: "" }));
  };
  const handleSubmitBranchChange = async () => {
    if (!canRequestBranchChange || branchChangePending) return;
    const requestedBranch = String(branchDialog.branch || "").trim();
    const reason = String(branchDialog.reason || "").trim();
    const requesterId = String(currentUser?.id || authenticatedUser?.id || "").trim();
    const requesterName = String(
      currentUser?.username || currentUser?.name || authenticatedUser?.username || authenticatedUser?.name || userRole
    ).trim();
    if (!requestedBranch) {
      setBranchDialog((prev) => ({ ...prev, error: "Select a branch." }));
      return;
    }
    if (!reason) {
      setBranchDialog((prev) => ({ ...prev, error: "Enter a reason for this change." }));
      return;
    }
    if (!requesterId) {
      setBranchDialog((prev) => ({ ...prev, error: "Could not identify your account." }));
      return;
    }
    setBranchDialog((prev) => ({ ...prev, saving: true, error: "" }));
    const result = await createBranchChangeRequest({
      studentId: localStudent.id,
      studentName: localStudent.name,
      requestedBranch,
      reason,
      requestedByUserId: requesterId,
      requestedByName: requesterName,
      requestedByRole: userRole
    });
    if (!result.ok) {
      setBranchDialog((prev) => ({ ...prev, saving: false, error: result.error || "Failed to submit request." }));
      return;
    }
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "requested branch change",
      target: `${localStudent.name} (${localStudent.branch || "—"} → ${requestedBranch})`,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    onNotify?.(
      "Request submitted",
      `Branch change to ${requestedBranch} is pending approval.`,
      "success"
    );
    setBranchChangePending(true);
    closeBranchDialog();
  };
  const openWhatsappContactDialog = async () => {
    if (!canRequestWhatsappContactChange || whatsappContactChangePending) return;
    const groups = await loadAllBranchWhatsappAccountGroups();
    const currentId = String(localStudent.branchWhatsappMessengerUserId || whatsappContactAccount?.userId || "").trim();
    const allConnected = groups.flatMap((g) => (g.accounts || []).filter((row) => row.connected));
    const alternatives = allConnected.filter((row) => {
      const userId = String(row?.userId || "").trim();
      return userId && userId !== currentId;
    });
    if (!alternatives.length) {
      onNotify?.(
        "No alternative accounts",
        "There are no other connected WhatsApp accounts available across any branch.",
        "warning"
      );
      return;
    }
    const branchLabel = String(localStudent.branch || "").trim();
    const branchMatch = alternatives.find((row) => {
      const group = groups.find((g) => (g.accounts || []).includes(row));
      return group && group.branch.toLowerCase() === branchLabel.toLowerCase();
    });
    setWhatsappContactDialog({
      open: true,
      messengerUserId: String((branchMatch || alternatives[0])?.userId || "").trim(),
      reason: "",
      saving: false,
      error: ""
    });
  };
  const closeWhatsappContactDialog = () => {
    setWhatsappContactDialog((prev) => ({ ...prev, open: false, saving: false, error: "" }));
  };
  const handleSubmitWhatsappContactChange = async () => {
    if (!canRequestWhatsappContactChange || whatsappContactChangePending) return;
    const requestedMessengerUserId = String(whatsappContactDialog.messengerUserId || "").trim();
    const reason = String(whatsappContactDialog.reason || "").trim();
    const requesterId = String(currentUser?.id || authenticatedUser?.id || "").trim();
    const requesterName = String(
      currentUser?.username || currentUser?.name || authenticatedUser?.username || authenticatedUser?.name || userRole
    ).trim();
    if (!requestedMessengerUserId) {
      setWhatsappContactDialog((prev) => ({ ...prev, error: "Select a WhatsApp account." }));
      return;
    }
    if (!reason) {
      setWhatsappContactDialog((prev) => ({ ...prev, error: "Enter a reason for this change." }));
      return;
    }
    if (!requesterId) {
      setWhatsappContactDialog((prev) => ({ ...prev, error: "Could not identify your account." }));
      return;
    }
    setWhatsappContactDialog((prev) => ({ ...prev, saving: true, error: "" }));
    const result = await createBranchWhatsappMessengerChangeRequest({
      studentId: localStudent.id,
      studentName: localStudent.name,
      requestedMessengerUserId,
      reason,
      requestedByUserId: requesterId,
      requestedByName: requesterName,
      requestedByRole: userRole
    });
    if (!result.ok) {
      setWhatsappContactDialog((prev) => ({ ...prev, saving: false, error: result.error || "Failed to submit request." }));
      return;
    }
    const currentLabel = formatWhatsappContactCardTitle(whatsappContactAccount);
    const requestedLabel =
      result.data?.requestedWhatsappName ||
      result.data?.requestedMessengerName ||
      requestedMessengerUserId;
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "requested WhatsApp contact change",
      target: `${localStudent.name} (${currentLabel} → ${requestedLabel})`,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    onNotify?.(
      "Request submitted",
      "WhatsApp contact change is pending approval.",
      "success"
    );
    setWhatsappContactChangePending(true);
    closeWhatsappContactDialog();
  };
  const openIntakeDialog = () => {
    if (!canRequestIntakeChange || intakeChangePending) return;
    const currentIntake = intakeFieldsFromStudent(localStudent);
    setIntakeDialog({
      open: true,
      intakeMonth: currentIntake.intakeMonth,
      intakeYear: currentIntake.intakeYear,
      reason: "",
      saving: false,
      error: ""
    });
  };
  const closeIntakeDialog = () => {
    setIntakeDialog((prev) => ({ ...prev, open: false, saving: false, error: "" }));
  };
  const handleSubmitIntakeChange = async () => {
    if (!canRequestIntakeChange || intakeChangePending) return;
    const reason = String(intakeDialog.reason || "").trim();
    const requesterId = String(currentUser?.id || authenticatedUser?.id || "").trim();
    const requesterName = String(
      currentUser?.username || currentUser?.name || authenticatedUser?.username || authenticatedUser?.name || userRole
    ).trim();
    const intakeValidation = validateIntakeFields(intakeDialog.intakeMonth, intakeDialog.intakeYear, { required: true });
    if (!intakeValidation.ok) {
      setIntakeDialog((prev) => ({ ...prev, error: intakeValidation.error }));
      return;
    }
    if (!reason) {
      setIntakeDialog((prev) => ({ ...prev, error: "Enter a reason for this change." }));
      return;
    }
    if (!requesterId) {
      setIntakeDialog((prev) => ({ ...prev, error: "Could not identify your account." }));
      return;
    }
    setIntakeDialog((prev) => ({ ...prev, saving: true, error: "" }));
    const result = await createIntakeChangeRequest({
      studentId: localStudent.id,
      studentName: localStudent.name,
      requestedIntakeMonth: intakeValidation.intakeMonth,
      requestedIntakeYear: intakeValidation.intakeYear,
      reason,
      requestedByUserId: requesterId,
      requestedByName: requesterName,
      requestedByRole: userRole
    });
    if (!result.ok) {
      setIntakeDialog((prev) => ({ ...prev, saving: false, error: result.error || "Failed to submit request." }));
      return;
    }
    const requestedLabel = `${intakeValidation.intakeMonth} ${intakeValidation.intakeYear}`;
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "requested intake change",
      target: `${localStudent.name} (${formatStudentIntake(localStudent)} → ${requestedLabel})`,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    onNotify?.(
      "Request submitted",
      `Intake change to ${requestedLabel} is pending approval.`,
      "success"
    );
    setIntakeChangePending(true);
    closeIntakeDialog();
  };
  const openRegisteringDateDialog = () => {
    if (!canRequestRegisteringDateChange || registeringDateChangePending) return;
    setRegisteringDateDialog({
      open: true,
      date: studentRegisteringDateIso(localStudent),
      reason: "",
      saving: false,
      error: ""
    });
  };
  const closeRegisteringDateDialog = () => {
    setRegisteringDateDialog((prev) => ({ ...prev, open: false, saving: false, error: "" }));
  };
  const handleSubmitRegisteringDateChange = async () => {
    if (!canRequestRegisteringDateChange || registeringDateChangePending) return;
    const reason = String(registeringDateDialog.reason || "").trim();
    const requestedDate = normalizeRegisteringDate(registeringDateDialog.date);
    const requesterId = String(currentUser?.id || authenticatedUser?.id || "").trim();
    const requesterName = String(
      currentUser?.username || currentUser?.name || authenticatedUser?.username || authenticatedUser?.name || userRole
    ).trim();
    if (!requestedDate) {
      setRegisteringDateDialog((prev) => ({ ...prev, error: "Choose a valid registering date." }));
      return;
    }
    if (requestedDate === studentRegisteringDateIso(localStudent)) {
      setRegisteringDateDialog((prev) => ({ ...prev, error: "Choose a different registering date." }));
      return;
    }
    if (!reason) {
      setRegisteringDateDialog((prev) => ({ ...prev, error: "Enter a reason for this change." }));
      return;
    }
    if (!requesterId) {
      setRegisteringDateDialog((prev) => ({ ...prev, error: "Could not identify your account." }));
      return;
    }
    setRegisteringDateDialog((prev) => ({ ...prev, saving: true, error: "" }));
    const result = await createRegistrationDateChangeRequest({
      studentId: localStudent.id,
      studentName: localStudent.name,
      requestedDate,
      reason,
      requestedByUserId: requesterId,
      requestedByName: requesterName,
      requestedByRole: userRole
    });
    if (!result.ok) {
      setRegisteringDateDialog((prev) => ({ ...prev, saving: false, error: result.error || "Failed to submit request." }));
      return;
    }
    const requestedLabel = formatRegisteringDate(requestedDate);
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "requested registering date change",
      target: `${localStudent.name} (${formatStudentRegisteringDate(localStudent)} → ${requestedLabel})`,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    onNotify?.(
      "Request submitted",
      `Registering date change to ${requestedLabel} is pending approval.`,
      "success"
    );
    setRegisteringDateChangePending(true);
    closeRegisteringDateDialog();
  };
  const openDetailChangeDialog = () => {
    if (!canRequestStudentDetailChange || detailChangePending) return;
    setDetailChangeDialog({ open: true, saving: false, error: "" });
  };
  const closeDetailChangeDialog = () => {
    setDetailChangeDialog((prev) => ({ ...prev, open: false, saving: false, error: "" }));
  };
  const handleSubmitDetailChange = async (payload) => {
    if (!canRequestStudentDetailChange || detailChangePending) return;
    const requesterId = String(currentUser?.id || authenticatedUser?.id || "").trim();
    const requesterName = String(
      currentUser?.username || currentUser?.name || authenticatedUser?.username || authenticatedUser?.name || userRole
    ).trim();
    if (!requesterId) {
      setDetailChangeDialog((prev) => ({ ...prev, error: "Could not identify your account." }));
      return;
    }
    setDetailChangeDialog((prev) => ({ ...prev, saving: true, error: "" }));
    const result = await createStudentDetailChangeRequest({
      studentId: localStudent.id,
      studentName: localStudent.name,
      ...payload,
      requestedByUserId: requesterId,
      requestedByName: requesterName,
      requestedByRole: userRole
    });
    if (!result.ok) {
      setDetailChangeDialog((prev) => ({ ...prev, saving: false, error: result.error || "Failed to submit request." }));
      return;
    }
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "requested student detail change",
      target: localStudent.name,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    onNotify?.(
      "Request submitted",
      "Student detail changes are pending approval.",
      "success"
    );
    setDetailChangePending(true);
    closeDetailChangeDialog();
  };
  const openRemovalDialog = () => {
    if (!canRequestStudentRemoval || removalPending) return;
    setRemovalDialog({
      open: true,
      stage: 1,
      reason: "",
      saving: false,
      error: ""
    });
  };
  const closeRemovalDialog = () => {
    setRemovalDialog({
      open: false,
      stage: 1,
      reason: "",
      saving: false,
      error: ""
    });
  };
  const handleSendLoginDetails = async () => {
    if (!canSendLoginDetails || sendingLoginDetails || !localStudent?.id) return;
    setSendingLoginDetails(true);
    try {
      const result = await sendStudentLoginDetails(localStudent.id, { actorRole: userRole });
      if (!result.ok) {
        onNotify?.("Send failed", result.error || "Could not send login details.", "error");
        return;
      }
      const delivery = result.delivery || result.data?.delivery || {};
      const email = delivery.email || {};
      const whatsapp = delivery.whatsapp || {};
      const emailSent = email.status === "sent";
      const whatsappSent = whatsapp.status === "sent";
      const whatsappDisconnected = isStudentWhatsappNotConnectedDelivery(whatsapp);
      const formatChannelLine = (label, channel) => {
        if (channel.status === "sent") return `${label}: sent`;
        const reason = String(channel.reason || "").trim();
        if (channel.status === "skipped") {
          return reason ? `${label}: skipped — ${reason}` : `${label}: skipped`;
        }
        return reason ? `${label}: failed — ${reason}` : `${label}: failed`;
      };
      const detailLines = [
        formatChannelLine("Email", email),
        ...(whatsappDisconnected ? [] : [formatChannelLine("WhatsApp", whatsapp)]),
      ];
      if (emailSent && whatsappSent) {
        onNotify?.(
          "Login details sent",
          "Portal login URL, email, and password were sent to the student via email and WhatsApp.",
          "success"
        );
        onAddActivity?.({
          user: userRole,
          role: userRole,
          action: "sent portal login details",
          target: localStudent.name,
          type: "system",
          studentName: localStudent.name,
          studentId: localStudent.id
        });
      } else if (emailSent || whatsappSent) {
        onNotify?.("Login details partially sent", detailLines.join("\n"), "warning");
        onAddActivity?.({
          user: userRole,
          role: userRole,
          action: "sent portal login details",
          target: localStudent.name,
          type: "system",
          studentName: localStudent.name,
          studentId: localStudent.id
        });
      } else {
        onNotify?.("Login details not sent", detailLines.join("\n"), "error");
      }
    } finally {
      setSendingLoginDetails(false);
    }
  };
  const handleSubmitRemovalRequest = async () => {
    if (!canRequestStudentRemoval || removalPending) return;
    const reason = String(removalDialog.reason || "").trim();
    const requesterId = String(currentUser?.id || authenticatedUser?.id || "").trim();
    const requesterName = String(
      currentUser?.username || currentUser?.name || authenticatedUser?.username || authenticatedUser?.name || userRole
    ).trim();
    if (!reason) {
      setRemovalDialog((prev) => ({ ...prev, error: "Enter a reason for removal." }));
      return;
    }
    if (!requesterId) {
      setRemovalDialog((prev) => ({ ...prev, error: "Could not identify your account." }));
      return;
    }
    setRemovalDialog((prev) => ({ ...prev, saving: true, error: "" }));

    try {
      const exportResult = await exportStudentDocumentsZip(localStudent, countryDocConfig);
      if (!exportResult.ok) {
        onNotify?.("Export failed", exportResult.error || "Could not export documents before removal request.", "warning");
      } else {
        const skipped = exportResult.skippedCount ? ` (${exportResult.skippedCount} skipped)` : "";
        onNotify?.(
          exportResult.partial ? "Export partial" : "Export ready",
          `Downloaded student files before submitting removal request${skipped}.`,
          exportResult.partial ? "warning" : "success"
        );
      }
    } catch {
      onNotify?.("Export failed", "Could not export documents before removal request.", "warning");
    }

    const result = await createStudentRemovalRequest({
      studentId: localStudent.id,
      studentName: localStudent.name,
      reason,
      requestedByUserId: requesterId,
      requestedByName: requesterName,
      requestedByRole: userRole
    });
    if (!result.ok) {
      setRemovalDialog((prev) => ({ ...prev, saving: false, error: result.error || "Failed to submit removal request." }));
      return;
    }
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "requested student removal",
      target: localStudent.name,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    onNotify?.(
      "Removal requested",
      "Student removal is pending approval from Admin, Manager, or Team Lead.",
      "success"
    );
    setRemovalPending(true);
    closeRemovalDialog();
  };
  const handleSaveAnnualBudget = () => {
    if (!canSetAnnualBudget || hasStudentAnnualBudget(localStudent)) return;
    const nextBudget = String(budgetDialog.budget || "").trim();
    const nextCurrency = String(budgetDialog.budgetCurrency || "LKR").trim().toUpperCase() || "LKR";
    const amount = Number(nextBudget.replace(/[^\d.]/g, ""));
    if (!nextBudget || !Number.isFinite(amount) || amount <= 0) return;
    const updated = {
      ...localStudent,
      budget: nextBudget,
      budgetCurrency: nextCurrency
    };
    handleUpdateStudentLocal(updated);
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "set annual budget",
      target: `${localStudent.name} (${formatStudentAnnualBudget(updated)})`,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    closeBudgetDialog();
  };
  const handleSaveContactDetails = () => {
    if (!canManagerEditContact) return;
    const focus = contactDialog.focus === "email" || contactDialog.focus === "phone" ? contactDialog.focus : "both";
    const nextEmail = String(contactDialog.email || "").trim();
    const nextPhone = String(contactDialog.phone || "").trim();
    const prevEmail = String(localStudent.email || "").trim();
    const prevPhone = String(localStudent.phone || "").trim();
    if ((focus === "both" || focus === "email") && !nextEmail) return;
    if ((focus === "both" || focus === "phone") && !nextPhone) return;
    if (nextEmail === prevEmail && nextPhone === prevPhone) {
      closeContactDialog();
      return;
    }
    const updated = {
      ...localStudent,
      email: nextEmail,
      phone: nextPhone
    };
    handleUpdateStudentLocal(updated);
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "updated contact details",
      target: `${localStudent.name} (${nextEmail}, ${nextPhone})`,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    closeContactDialog();
  };
  const openCoursesDialog = async () => {
    if (!canManagePreferredCourses) return;
    setCoursesDialog({
      open: true,
      search: "",
      selected: [],
      programs: [],
      loading: true,
      error: "",
      manualProgramName: "",
      manualUniversity: "",
      manualError: ""
    });
    const result = await getUniversityPrograms();
    if (!result.ok) {
      setCoursesDialog((prev) => ({
        ...prev,
        loading: false,
        error: result.error || "Failed to load courses."
      }));
      return;
    }
    setCoursesDialog((prev) => ({
      ...prev,
      loading: false,
      programs: result.data || [],
      error: ""
    }));
  };
  const closeCoursesDialog = () => {
    setCoursesDialog((prev) => ({ ...prev, open: false }));
  };
  const existingProgramIds = useMemo(() => {
    const ids = new Set();
    for (const course of preferredCourses) {
      const pid = String(course.programId || "").trim();
      if (pid) ids.add(pid);
    }
    return ids;
  }, [preferredCourses]);
  const existingCourseKeys = useMemo(() => {
    const keys = new Set();
    for (const course of preferredCourses) {
      const key = courseSelectionKey(course);
      if (key !== "::") keys.add(key);
    }
    for (const course of coursesDialog.selected || []) {
      const key = courseSelectionKey(course);
      if (key !== "::") keys.add(key);
    }
    return keys;
  }, [preferredCourses, coursesDialog.selected]);
  const filteredCoursePrograms = useMemo(() => {
    const q = String(coursesDialog.search || "").trim().toLowerCase();
    const studentCountry = String(localStudent.country || "").trim().toLowerCase();
    return (coursesDialog.programs || []).filter((program) => {
      const programId = String(program.id || "").trim();
      if (programId && existingProgramIds.has(programId)) return false;
      if (!q) return true;
      const haystack = [
        program.university,
        program.programName,
        program.country,
        program.intake
      ].map((v) => String(v || "").toLowerCase()).join(" ");
      return haystack.includes(q);
    }).sort((a, b) => {
      const aCountry = String(a.country || "").trim().toLowerCase();
      const bCountry = String(b.country || "").trim().toLowerCase();
      if (studentCountry) {
        if (aCountry === studentCountry && bCountry !== studentCountry) return -1;
        if (bCountry === studentCountry && aCountry !== studentCountry) return 1;
      }
      return String(a.programName || a.university || "").localeCompare(String(b.programName || b.university || ""));
    });
  }, [coursesDialog.programs, coursesDialog.search, coursesDialog.selected, existingProgramIds, localStudent.country]);
  const addManualCourseToSelection = () => {
    const nextCourse = courseFromManualInput(coursesDialog.manualProgramName, coursesDialog.manualUniversity);
    if (!nextCourse) {
      setCoursesDialog((prev) => ({
        ...prev,
        manualError: "Programme and University are required."
      }));
      return;
    }
    const key = courseSelectionKey(nextCourse);
    if (existingCourseKeys.has(key)) {
      setCoursesDialog((prev) => ({
        ...prev,
        manualError: "This programme and university combination is already added."
      }));
      return;
    }
    setCoursesDialog((prev) => ({
      ...prev,
      selected: [...(prev.selected || []), nextCourse],
      manualProgramName: "",
      manualUniversity: "",
      manualError: ""
    }));
  };
  const toggleCourseSelection = (program) => {
    const nextCourse = courseFromProgram(program);
    if (!nextCourse) return;
    setCoursesDialog((prev) => {
      const programId = String(program.id || "").trim();
      const alreadySelected = (prev.selected || []).some((c) => String(c.programId || "").trim() === programId);
      if (alreadySelected) {
        return {
          ...prev,
          selected: (prev.selected || []).filter((c) => String(c.programId || "").trim() !== programId)
        };
      }
      return {
        ...prev,
        selected: [...(prev.selected || []), nextCourse]
      };
    });
  };
  const handleSavePreferredCourses = () => {
    if (!canManagePreferredCourses) return;
    const toAdd = (coursesDialog.selected || []).filter(Boolean);
    if (toAdd.length === 0) return;
    const merged = [...preferredCourses, ...toAdd];
    const updated = {
      ...localStudent,
      preferredCourses: merged
    };
    handleUpdateStudentLocal(updated);
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: "added preferred courses",
      target: `${localStudent.name} (${toAdd.map((c) => formatCourseLabel(c)).join("; ")})`,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    closeCoursesDialog();
    onNotify?.("Courses saved", `Added ${toAdd.length} course${toAdd.length === 1 ? "" : "s"} to Key Details.`, "success");
  };
  const handleRemovePreferredCourse = (entryId) => {
    if (!canManagePreferredCourses) return;
    const targetId = String(entryId || "").trim();
    if (!targetId) return;
    const removed = preferredCourses.find((c) => c.entryId === targetId);
    const nextCourses = preferredCourses.filter((c) => c.entryId !== targetId);
    const updated = {
      ...localStudent,
      preferredCourses: nextCourses
    };
    handleUpdateStudentLocal(updated);
    if (removed) {
      onAddActivity?.({
        user: userRole,
        role: userRole,
        action: "removed preferred course",
        target: `${localStudent.name} (${formatCourseLabel(removed)})`,
        type: "system",
        studentName: localStudent.name,
        studentId: localStudent.id
      });
    }
  };
  const handleRemoveCounselorFromStudent = async (counselorEntry) => {
    if (!canManageStudentCounselors) return;
    const counselorId = String(counselorEntry?.id || "").trim();
    const counselorName = String(counselorEntry?.name || "").trim() || "Counselor";
    if (!counselorId) return;
    if (wouldStudentHaveNoCounselorsAfterRemoval(localStudent, counselorId)) {
      onNotify?.(
        "Cannot remove counselor",
        "Each student must keep at least one counselor. Assign another counselor before removing the last one.",
        "error"
      );
      return;
    }
    const patch = buildStudentCounselorRemovalPatch(localStudent, counselorId, employees);
    if (!patch) return;
    const confirmed = window.confirm(`Remove ${counselorName} from ${localStudent.name || "this student"}?`);
    if (!confirmed) return;
    setRemovingCounselorId(counselorId);
    try {
      const updated = { ...localStudent, ...patch };
      const result = await handleUpdateStudentLocal(updated);
      if (result?.ok === false) {
        onNotify?.("Remove failed", result.error || "Could not remove counselor.", "error");
        return;
      }
      onAddActivity?.({
        user: userRole,
        role: userRole,
        action: "removed counselor",
        target: `${counselorName} (${localStudent.name})`,
        type: "system",
        studentName: localStudent.name,
        studentId: localStudent.id
      });
      onNotify?.("Counselor removed", `${counselorName} was removed from this student.`, "success");
    } finally {
      setRemovingCounselorId("");
    }
  };
  const handleAddSecondaryCounselorFromStudent = async (counselorId) => {
    if (!canManageStudentCounselors) return;
    const nextId = String(counselorId || "").trim();
    if (!nextId) return;
    const patch = buildAddSecondaryCounselorPatch(localStudent, nextId);
    if (!patch) {
      onNotify?.("Already linked", "That counselor is already linked on this student.", "warning");
      return;
    }
    const counselor = employees.find((employee) => String(employee.id || "").trim() === nextId);
    const counselorName = counselor?.name || counselor?.username || counselor?.email || "Counselor";
    setAddingSecondaryCounselorId(nextId);
    try {
      const updated = { ...localStudent, ...patch };
      const result = await handleUpdateStudentLocal(updated);
      if (result?.ok === false) {
        onNotify?.("Add failed", result.error || "Could not add secondary counselor.", "error");
        return;
      }
      onAddActivity?.({
        user: userRole,
        role: userRole,
        action: "added secondary counselor",
        target: `${counselorName} (${localStudent.name})`,
        type: "system",
        studentName: localStudent.name,
        studentId: localStudent.id
      });
      onNotify?.("Secondary counselor added", `${counselorName} was linked as a secondary counselor.`, "success");
    } finally {
      setAddingSecondaryCounselorId("");
    }
  };
  const handleConfirmAdvancePipeline = async () => {
    if (nextStep) {
      if (nextStep === "Enrolled") {
        const blockReasons = getEnrolledAdvanceBlockReasons(localStudent, studentInvoices, countryDocConfig);
        if (blockReasons.length > 0) {
          onNotify?.("Cannot move to Enrolled", blockReasons.join("\n\n"), "error");
          return;
        }
      }
      const allMissingItems = collectMissingDocTypesForStage(
        localStudent,
        localStudent.status,
        countryDocConfig
      );
      const selectedCounselor = availableBranchCounselors.find((employee) => employee.id === advanceDialog.counselorId);
      const shouldAssignAnother = advanceDialog.counselorMode === "another" && advanceDialog.counselorId;
      const nextCounselorId = shouldAssignAnother ? String(advanceDialog.counselorId || "").trim() : "";
      const prevCounselorId =
        String(localStudent.counselor || "").trim() || String(actingCounselorId || "").trim();
      const isAssignedCounselorId = (id) => {
        const normalized = String(id || "").trim().toLowerCase();
        return normalized && normalized !== "unassigned" && normalized !== "none" && normalized !== "null";
      };
      const retainingCounselorId =
        shouldAssignAnother && isAssignedCounselorId(prevCounselorId)
          ? prevCounselorId
          : currentCounselorId;
      const stripNextCounselor = (assignees) => {
        const list = Array.isArray(assignees) ? assignees : [];
        if (!nextCounselorId) return list;
        return list.filter((id) => String(id || "").trim() !== nextCounselorId);
      };
      const buildDueDate = (daysFromNow = 3) => {
        const due = new Date();
        due.setDate(due.getDate() + daysFromNow);
        return due.toISOString().split("T")[0];
      };
      if (allMissingItems.length > 0) {
        onAddActivity?.({
          user: userRole,
          role: userRole,
          action: "advanced stage with missing required documents",
          target: `${allMissingItems.slice(0, 6).join(", ")} (${localStudent.name})`,
          type: "system",
          studentName: localStudent.name,
          studentId: localStudent.id
        });
      }
      const taskUpdates = remainingStudentTasks.map((task) => {
        const actionType = shouldAssignAnother
          ? "assign-me"
          : advanceDialog.taskActions?.[task.id] || "assign-me";
        if (actionType === "student-task") {
          const recipients = stripNextCounselor([localStudent.id, retainingCounselorId].filter(Boolean));
          return {
            ...task,
            assigned_to: Array.from(new Set(recipients)),
            isPrivate: false
          };
        }
        const retainedAssignees = retainingCounselorId
          ? [retainingCounselorId]
          : stripNextCounselor(task.assigned_to || []);
        return {
          ...task,
          assigned_to: Array.from(new Set(retainedAssignees.filter(Boolean))),
          isPrivate: true
        };
      });
      const updated = {
        ...localStudent,
        status: nextStep,
        counselor: shouldAssignAnother ? advanceDialog.counselorId : localStudent.counselor,
        counselorName: shouldAssignAnother ? selectedCounselor?.name || selectedCounselor?.username || localStudent.counselorName : localStudent.counselorName
      };
      if (shouldAssignAnother && nextCounselorId) {
        updated.counselorHistory = buildCounselorTransferHistory(localStudent, nextCounselorId, prevCounselorId);
        for (const extraId of [actingCounselorId, retainingCounselorId]) {
          const extraPatch = buildAddSecondaryCounselorPatch(
            { ...updated, counselor: nextCounselorId },
            extraId
          );
          if (extraPatch?.counselorHistory) {
            updated.counselorHistory = extraPatch.counselorHistory;
          }
        }
      }
      const saveResult = await handleUpdateStudentLocal(updated);
      if (saveResult?.ok === false) {
        onNotify?.("Stage update failed", saveResult.error || "Could not save student changes.", "error");
        return;
      }
      onAddActivity?.({
        user: userRole,
        role: userRole,
        action: "moved pipeline to",
        target: `${nextStep} (${localStudent.name})`,
        type: "approval",
        studentName: localStudent.name,
        studentId: localStudent.id
      });
      if (taskUpdates.length > 0) {
        onUpdateTasks?.(taskUpdates);
      }
      if (nextStep === "Interview training") {
        const interviewTask = {
          id: `T-INT-${localStudent.id}-${Date.now()}`,
          task: "Create Interview for student",
          assigned_to: [shouldAssignAnother ? advanceDialog.counselorId : currentCounselorId].filter(Boolean),
          student_id: localStudent.id,
          priority: "High",
          status: "Pending",
          dueDate: buildDueDate(2),
          tier: "Global",
          phase: 1,
          isBlocking: false,
          isPrivate: true
        };
        onAddTasks?.([interviewTask]);
        onAddActivity?.({
          user: userRole,
          role: userRole,
          action: "created interview setup task",
          target: `${localStudent.name} (Interview training)`,
          type: "task",
          studentName: localStudent.name,
          studentId: localStudent.id
        });
      }
      if (shouldAssignAnother && selectedCounselor) {
        onAddActivity?.({
          user: userRole,
          role: userRole,
          action: "reassigned counselor",
          target: `${selectedCounselor?.name || selectedCounselor?.username || "Counselor"} (${localStudent.name})`,
          type: "system",
          studentName: localStudent.name,
          studentId: localStudent.id
        });
      }
      if (taskUpdates.length > 0) {
        onAddActivity?.({
          user: userRole,
          role: userRole,
          action: "updated remaining task ownership",
          target: `${taskUpdates.length} task(s) for ${localStudent.name}`,
          type: "task",
          studentName: localStudent.name,
          studentId: localStudent.id
        });
      }
      setAdvanceDialog((prev) => ({ ...prev, open: false }));
    }
  };
  const PriorityBadge = ({ priority }) => {
    if (!priority) return null;
    const styles = {
      High: "bg-rose-100 text-rose-700",
      Medium: "bg-amber-100 text-amber-700",
      Low: "bg-slate-100 text-slate-700"
    };
    return /* @__PURE__ */ jsxs("span", { className: `px-2 py-1 text-xs font-bold rounded ${styles[priority]}`, children: [
      priority.toUpperCase(),
      " PRIORITY"
    ] });
  };
  const handlePipelineDocumentUpdate = async (doc) => {
    const updatedDocs =
      localStudent.documents?.map((d) => (String(d.id) === String(doc.id) ? doc : d)) || [];
    const slaNext = reconcileStudentSlaViolationsWithDocuments({ ...localStudent, documents: updatedDocs });
    let updatedStudent =
      slaNext !== void 0 ? { ...localStudent, documents: updatedDocs, slaViolations: slaNext } : { ...localStudent, documents: updatedDocs };
    updatedStudent = applyVisaTickForVerifiedDocument(updatedStudent, doc);
    setLocalStudent(updatedStudent);
    const persistResult = await onUpdateStudent?.(updatedStudent);
    if (persistResult && persistResult.ok === false) {
      return persistResult;
    }
    if (doc.status === "Rejected") {
      onAddActivity?.({
        user: userRole,
        role: userRole,
        action: "rejected document",
        target: `${doc.name} (Reason: ${doc.rejectionReason})`,
        type: "system",
        studentName: localStudent.name,
        studentId: localStudent.id
      });
    } else if (doc.status === "Verified") {
      onAddActivity?.({
        user: userRole,
        role: userRole,
        action: "verified document",
        target: `${doc.name}`,
        type: "approval",
        studentName: localStudent.name,
        studentId: localStudent.id
      });
    }
    return persistResult;
  };
  const handleDeleteStudentDocument = async (doc) => {
    if (userRole === "Student") {
      return { ok: false, error: "Students cannot remove documents." };
    }
    const previousDocs = localStudent.documents || [];
    const updatedDocs = previousDocs.filter((d) => String(d.id) !== String(doc.id));
    const slaNext = reconcileStudentSlaViolationsWithDocuments({ ...localStudent, documents: updatedDocs });
    const updatedStudent =
      slaNext !== void 0 ? { ...localStudent, documents: updatedDocs, slaViolations: slaNext } : { ...localStudent, documents: updatedDocs };
    setLocalStudent(updatedStudent);
    const persistResult = await onUpdateStudent?.(updatedStudent);
    if (persistResult && persistResult.ok === false) {
      setLocalStudent({ ...localStudent, documents: previousDocs });
      return persistResult;
    }
    onAddActivity?.({
      user: userRole,
      role: userRole,
      action: doc.status === "Verified" ? "removed approved document" : "removed rejected document",
      target: doc.name,
      type: "system",
      studentName: localStudent.name,
      studentId: localStudent.id
    });
    return persistResult;
  };
  const renderContent = () => {
    switch (activeTab) {
      case "pipeline":
        return /* @__PURE__ */ jsxs(Fragment, { children: [
          /* @__PURE__ */ jsx(TaskDocumentRequestsPanel, {
            student: localStudent,
            tasks,
            userRole,
            onUploadDocument: async (payload) => {
              const result = await onUploadStudentDocument?.(payload);
              if (result?.ok && result.data) {
                setLocalStudent(result.data);
              }
              return result;
            },
            onUpdateDocument: handlePipelineDocumentUpdate,
            onUpdateTasks
          }),
          /* @__PURE__ */ jsx(DocumentManager, { student: localStudent, userRole, countryDocConfig, onUpdateDocument: handlePipelineDocumentUpdate, onDeleteDocument: handleDeleteStudentDocument, tasks, onUpdateTasks, onUploadDocument: onUploadStudentDocument, onUploadProfileOtherDocument: onUploadStudentProfileOtherDocument, onUploadUniversityOfferLetters: onUploadStudentUniversityOfferLetters })
        ] });
      case "show-money":
        return /* @__PURE__ */ jsx(FinancialCalculator, { student: localStudent, onUpdateStudent: handleUpdateStudentLocal, goldLoansAcceptable });
      case "visa-pilot":
        return /* @__PURE__ */ jsxs(Fragment, { children: [
          /* @__PURE__ */ jsx(VisaPilot, { student: localStudent, userRole, countryDocConfig, onUpdateStudent: handleUpdateStudentLocal, onUploadDocument: onUploadStudentDocument, onUpdateDocument: handlePipelineDocumentUpdate, onDeleteDocument: handleDeleteStudentDocument }),
          /* @__PURE__ */ jsx(DocumentManager, { student: localStudent, userRole, countryDocConfig, onUpdateDocument: handlePipelineDocumentUpdate, onDeleteDocument: handleDeleteStudentDocument, tasks, onUpdateTasks, onUploadDocument: onUploadStudentDocument, onUploadProfileOtherDocument: onUploadStudentProfileOtherDocument, onUploadUniversityOfferLetters: onUploadStudentUniversityOfferLetters, showPipelineChecklist: false, showUniversityOfferLettersBlock: false, showProfileOtherDocuments: true })
        ] });
      case "ledger":
        return /* @__PURE__ */ jsx(FinanceModule, {
          student: localStudent,
          paymentAccounts,
          counselorCanAcceptPayments,
          userRole,
          currentUser,
          authenticatedUser,
          onUpdateInvoice,
          onMergeInvoice,
          onCreateInvoice,
          onNotify,
          openCreateInvoice: openInvoiceCreatePending,
          onOpenCreateInvoiceConsumed: handleOpenCreateInvoiceConsumed
        });
      case "applications":
        return /* @__PURE__ */ jsx(StudentApplications, {
          student: localStudent,
          userRole,
          onUpdateStudent: handleUpdateStudentLocal
        });
      case "resume":
        return /* @__PURE__ */ jsx("div", { className: "rounded-xl border border-slate-100 bg-slate-50/50 -mx-1 px-1 py-3 sm:mx-0 sm:px-0", children: /* @__PURE__ */ jsx(AIResumeBuilder, {
          embedMode: true,
          onSaveCV: handleResumeSaveCV,
          currentStudent: localStudent,
          onUploadStudentCv: onUploadStudentCv ? handleProfileUploadCv : void 0,
          onUploadStudentDocument
        }) });
      default:
        return null;
    }
  };
  return /* @__PURE__ */ jsxs(
    motion.div,
    {
      initial: { opacity: 0, x: 20 },
      animate: { opacity: 1, x: 0 },
      transition: { duration: 0.3 },
      className: "h-full flex flex-col min-w-0 overflow-x-hidden p-6 bg-slate-50/50 font-sans",
      children: [
        /* @__PURE__ */ jsxs("div", { className: "flex flex-col md:flex-row md:items-center justify-between mb-4 flex-shrink-0 gap-4", children: [
          /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3", children: [
            /* @__PURE__ */ jsx("button", { onClick: onBack, className: "p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-500 flex-shrink-0", children: /* @__PURE__ */ jsx(ArrowLeft, { size: 20 }) }),
            /* @__PURE__ */ jsxs("div", { className: "min-w-0", children: [
              /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3 flex-wrap", children: [
                /* @__PURE__ */ jsx("h1", { className: "text-xl md:text-2xl font-bold text-slate-800 tracking-tight truncate", children: localStudent.name }),
                /* @__PURE__ */ jsx("span", { className: "text-sm font-mono text-slate-400 pt-1 hidden sm:inline", children: localStudent.id }),
                /* @__PURE__ */ jsx(PriorityBadge, { priority: localStudent.priority }),
                stageSlaDisplay && /* @__PURE__ */ jsxs(
                  "span",
                  {
                    className: `inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold rounded border ${stageSlaToneClass}`,
                    title: `Workflow stage session — ${stageSlaDisplay.stage} (target ${stageSlaDisplay.slaLabel} from stage entry). ${stageSlaDisplay.text}`,
                    children: [
                      /* @__PURE__ */ jsx(Clock, { size: 12, strokeWidth: 2, className: "flex-shrink-0 opacity-90" }),
                      stageSlaDisplay.text
                    ]
                  }
                )
              ] }),
              profileMetricsRow
                ? /* @__PURE__ */ jsx("div", { className: "mt-1 text-slate-500", children: profileMetricsRow })
                : null
            ] })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-2 self-end md:self-auto items-end", children: [
            /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 flex-wrap justify-end", children: [
              canRequestStudentDetailChange && /* @__PURE__ */ jsxs(Button, {
                variant: "outline",
                onClick: openDetailChangeDialog,
                size: "sm",
                disabled: detailChangePending,
                title: detailChangePending ? "A student detail change is pending approval" : "Request changes to name, contact details, or education level",
                children: [
                  /* @__PURE__ */ jsx(Pencil, { size: 16, strokeWidth: 1.5, className: "mr-2" }),
                  detailChangePending ? " Edit pending" : " Edit details"
                ]
              }),
              /* @__PURE__ */ jsxs(Button, {
                variant: "outline",
                onClick: handleExportDocuments,
                size: "sm",
                disabled: exportingDocuments,
                title: "Download all student files (pipeline & visa docs by stage/group, profile other, offer letters, CV) plus CSV and JSON",
                children: [
                  /* @__PURE__ */ jsx(Archive, { size: 16, strokeWidth: 1.5, className: "mr-2" }),
                  exportingDocuments ? " Exporting…" : " Export"
                ]
              }),
              canSendLoginDetails && /* @__PURE__ */ jsxs(Button, {
                variant: "outline",
                onClick: handleSendLoginDetails,
                size: "sm",
                disabled: sendingLoginDetails,
                title: "Send portal login URL, email, and current password via email and WhatsApp",
                children: [
                  /* @__PURE__ */ jsx(KeyRound, { size: 16, strokeWidth: 1.5, className: "mr-2" }),
                  sendingLoginDetails ? " Sending…" : " Send Login Details"
                ]
              })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 flex-wrap justify-end", children: [
              canRequestStudentRemoval && /* @__PURE__ */ jsxs(Button, {
                variant: "outline",
                onClick: openRemovalDialog,
                size: "sm",
                disabled: removalPending || removalDialog.saving,
                className: "text-rose-700 border-rose-200 hover:bg-rose-50",
                title: removalPending ? "A student removal request is pending approval" : "Request removal of this student (exports files and sends for approval)",
                children: [
                  /* @__PURE__ */ jsx(Trash2, { size: 16, strokeWidth: 1.5, className: "mr-2" }),
                  removalPending ? " Remove pending" : " Remove"
                ]
              }),
              /* @__PURE__ */ jsxs(Button, { variant: "outline", onClick: () => {
                if (typeof onOpenStudentChat === "function") {
                  onOpenStudentChat(localStudent.id);
                  return;
                }
                onNavigate("messages", {
                  chatPeerId: localStudent.id,
                  counselorId: localStudent.counselor
                });
              }, size: "sm", children: [
                /* @__PURE__ */ jsx(MessageSquare, { size: 16, strokeWidth: 1.5, className: "mr-2" }),
                " Message"
              ] }),
              /* @__PURE__ */ jsxs(Button, { onClick: () => onOpenCreateTaskModal(localStudent), size: "sm", children: [
                /* @__PURE__ */ jsx(PlusCircle, { size: 16, strokeWidth: 1.5, className: "mr-2" }),
                " Task"
              ] })
            ] })
          ] })
        ] }),
        effectiveStatus === "Inquiry" && showCounselorsRosterSection && (() => {
          const scheduledCallAt = getInquiryScheduledCallAt(localStudent);
          const inquiryOnHold = isInquiryCallOnHold(localStudent, inquiryNowMs);
          const scheduledCallDue = isInquiryScheduledCallDue(localStudent, inquiryNowMs);
          if (inquiryOnHold) {
            return /* @__PURE__ */ jsxs("div", { className: "mb-4 p-3 bg-sky-50 border border-sky-100 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-sm", children: [
              /* @__PURE__ */ jsxs("div", { className: "flex items-start gap-3 min-w-0", children: [
                /* @__PURE__ */ jsx("div", { className: "w-2 h-2 rounded-full bg-sky-400 shrink-0 mt-1.5" }),
                /* @__PURE__ */ jsxs("div", { className: "min-w-0", children: [
                  /* @__PURE__ */ jsxs("p", { className: "text-sm font-medium text-sky-900", children: [
                    localStudent.name || "Student",
                    " — inquiry call scheduled"
                  ] }),
                  /* @__PURE__ */ jsx("p", { className: "text-xs text-sky-700 mt-0.5", children: scheduledCallAt ? `Call scheduled for ${formatInquiryScheduledCallLabel(scheduledCallAt)}. Inquiry is on hold until then.` : "Inquiry call is scheduled. Inquiry is on hold until the call time." })
                ] })
              ] }),
              /* @__PURE__ */ jsx(Button, {
                size: "sm",
                variant: "ghost",
                className: "shrink-0 self-start sm:self-auto",
                onClick: () =>
                  setInquiryTarget({
                    student: localStudent,
                    assignmentAlert: null,
                    _key: `profile-inquiry-${Date.now()}`
                  }),
                children: "Start Inquiry"
              })
            ] });
          }
          const subtitle = scheduledCallDue
            ? `Scheduled inquiry call is due${scheduledCallAt ? ` (${formatInquiryScheduledCallLabel(scheduledCallAt)})` : ""}.`
            : "Initiate first counselor meeting and capture inquiry details.";
          return /* @__PURE__ */ jsxs("div", { className: "mb-4 p-3 bg-amber-50 border border-amber-100 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-sm", children: [
            /* @__PURE__ */ jsxs("div", { className: "flex items-start gap-3 min-w-0", children: [
              /* @__PURE__ */ jsx("div", { className: "w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0 mt-1.5" }),
              /* @__PURE__ */ jsxs("div", { className: "min-w-0", children: [
                /* @__PURE__ */ jsxs("p", { className: "text-sm font-medium text-amber-900", children: [
                  localStudent.name || "Student",
                  " is in Inquiry stage"
                ] }),
                /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5", children: [
                  /* @__PURE__ */ jsx("p", { className: "text-xs text-amber-700", children: subtitle }),
                  !scheduledCallDue && (localStudent.stageEnteredAt || localStudent.createdAt) && /* @__PURE__ */ jsxs("span", { className: "text-[11px] text-amber-800", children: [
                    "Inquiry SLA ",
                    /* @__PURE__ */ jsx(InquirySlaBadge, {
                      startedAt: localStudent.stageEnteredAt || localStudent.createdAt,
                      scheduledCallAt,
                      nowMs: inquiryNowMs
                    })
                  ] })
                ] })
              ] })
            ] }),
            /* @__PURE__ */ jsx(Button, {
              size: "sm",
              variant: "ghost",
              className: "shrink-0 self-start sm:self-auto",
              onClick: () =>
                setInquiryTarget({
                  student: localStudent,
                  assignmentAlert: null,
                  _key: `profile-inquiry-${Date.now()}`
                }),
              children: "Start Inquiry"
            })
          ] });
        })(),
        hasOpenSlaViolationsForCurrentStage(localStudent) && /* @__PURE__ */ jsxs("div", { className: "mb-6 bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-4 shadow-sm animate-pulse", children: [
          /* @__PURE__ */ jsx("div", { className: "bg-rose-100 p-2 rounded-xl text-rose-600", children: /* @__PURE__ */ jsx(ShieldAlert, { size: 24 }) }),
          /* @__PURE__ */ jsxs("div", { className: "flex-1", children: [
            /* @__PURE__ */ jsx("h4", { className: "text-sm font-bold text-rose-900", children: "SLA Requirement Notice" }),
            /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-700 mt-1", children: slaNoticeCounselorTeam.length === 0 ? `Mandatory ${effectiveStatus} requirements are incomplete on this record. SLA impact applies once counselors are assigned.` : slaNoticeCounselorTeam.length > 1 ? `Mandatory ${effectiveStatus} requirements are incomplete. This can impact each related counselor's SLA score until resolved.` : `Mandatory ${effectiveStatus} requirements are incomplete. This will impact the counselor's SLA score until resolved.` }),
            slaNoticeCounselorTeam.length > 0 ? /* @__PURE__ */ jsxs("div", { className: "mt-2", children: [
              /* @__PURE__ */ jsx("p", { className: "text-[10px] font-bold uppercase tracking-wide text-rose-800/90", children: "Related counselors" }),
              /* @__PURE__ */ jsx("div", { className: "mt-1.5 flex flex-wrap gap-1.5", children: slaNoticeCounselorTeam.map((c) => /* @__PURE__ */ jsxs("span", { className: "inline-flex max-w-full items-center gap-1 rounded-lg border border-rose-100 bg-white/70 px-2 py-1 text-[11px] text-rose-900 shadow-sm", children: [
                /* @__PURE__ */ jsx("span", { className: "font-semibold truncate", children: c.name }),
                c.badgeLabel ? /* @__PURE__ */ jsx("span", { className: "shrink-0 text-[10px] font-medium text-rose-600", children: [
                  "(",
                  c.badgeLabel,
                  ")"
                ] }) : null
              ] }, c.id)) })
            ] }) : /* @__PURE__ */ jsx("p", { className: "mt-2 text-[11px] text-rose-600/90 italic", children: "No counselors linked on this record yet." }),
            /* @__PURE__ */ jsx("div", { className: "mt-3 flex flex-wrap gap-2", children: (() => {
              const seen = new Map();
              const studentDocs = localStudent.documents || [];
              for (const v of currentStageOpenSlaViolations) {
                const items = getEffectiveSlaViolationMissingItems(v, studentDocs);
                if (items.length === 0) continue;
                const key = `${v.stage || ""}::${[...items].map((s) => String(s).trim().toLowerCase()).sort().join("|")}`;
                const existing = seen.get(key);
                if (existing) {
                  existing.count += 1;
                  continue;
                }
                seen.set(key, { key, id: v.id || key, stage: v.stage, missingItems: items, count: 1 });
              }
              return [...seen.values()].map((v) => /* @__PURE__ */ jsxs("div", { className: "bg-white/60 border border-rose-100 px-2 py-1 rounded-lg text-[10px] font-bold text-rose-800 inline-flex items-center gap-1", children: [
                /* @__PURE__ */ jsxs("span", { children: [
                  v.stage,
                  ": Missing ",
                  v.missingItems.join(", ")
                ] }),
                v.count > 1 && /* @__PURE__ */ jsxs("span", { className: "ml-1 px-1 rounded bg-rose-100 text-rose-700 text-[9px]", children: ["x", v.count] })
              ] }, v.id));
            })() })
          ] }),
          canEscalateSlaNotice && /* @__PURE__ */ jsx(Button, {
            size: "sm",
            variant: "outline",
            className: "border-rose-200 text-rose-700 hover:bg-rose-100 shrink-0 self-start sm:self-center",
            disabled: slaResolveBusy,
            onClick: handleSlaResolveNow,
            children: slaResolveBusy ? "Sending…" : "Resolve Now"
          })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "mb-8 flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-6 bg-white border border-gray-200 rounded-2xl shadow-sm p-4 sm:p-5", children: [
          /* @__PURE__ */ jsxs("div", { className: "flex-1 min-w-0", children: [
            /* @__PURE__ */ jsxs("p", { className: "text-xs sm:text-sm font-bold uppercase tracking-wide text-slate-600 flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0", children: [
              /* @__PURE__ */ jsx("span", { children: "Staging Progress" }),
              /* @__PURE__ */ jsx("span", { className: "text-slate-400 font-normal", children: "|" }),
              /* @__PURE__ */ jsxs("span", { className: "text-indigo-700", children: [
                currentStepIndex + 1,
                " / ",
                pipelineSteps.length,
                " Steps"
              ] }),
              /* @__PURE__ */ jsx("span", { className: "text-slate-400 font-normal", children: "|" }),
              /* @__PURE__ */ jsx("span", { className: "text-nexgenai-navy normal-case", children: currentStageLabel }),
              currentStageCompletion ? /* @__PURE__ */ jsxs(Fragment, { children: [
                /* @__PURE__ */ jsx("span", { className: "text-slate-400 font-normal", children: "|" }),
                /* @__PURE__ */ jsxs("span", {
                  className: `normal-case tabular-nums ${currentStageCompletion.percent === 100 ? "text-emerald-600" : "text-amber-700"}`,
                  title: `${currentStageCompletion.completed} of ${currentStageCompletion.total} items complete`,
                  children: [
                    currentStageCompletion.percent,
                    "%"
                  ]
                })
              ] }) : null
            ] }),
            /* @__PURE__ */ jsx("nav", { className: `mt-3 sm:mt-4 grid grid-cols-3 ${pipelineGridSmClass} gap-1.5 sm:gap-2 min-w-0`, "aria-label": "Pipeline stages", children: pipelineSteps.map((step, idx) => {
              const isCompleted = idx < currentStepIndex;
              const isCurrent =
                idx === currentStepIndex ||
                stageLabelsEquivalent(step, localStudent.status) ||
                stageLabelsEquivalent(step, effectiveStatus);
              return /* @__PURE__ */ jsxs("div", { title: step, className: `flex items-center justify-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold leading-tight transition-all min-w-0 ${isCurrent ? "bg-nexgenai-navy text-white shadow-sm ring-1 ring-indigo-200" : isCompleted ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-slate-50 text-slate-400 border border-slate-100/80"}`, children: [
                isCompleted ? /* @__PURE__ */ jsx(CheckCircle, { size: 11, className: "text-emerald-500 shrink-0" }) : /* @__PURE__ */ jsx("span", { className: `w-3.5 h-3.5 rounded-full flex shrink-0 items-center justify-center text-[8px] font-bold ${isCurrent ? "bg-white text-nexgenai-navy" : "bg-slate-200 text-slate-500"}`, children: idx + 1 }),
                /* @__PURE__ */ jsx("span", { className: "truncate", children: step })
              ] }, step);
            }) })
          ] }),
          nextStep && userRole !== "Student" ? /* @__PURE__ */ jsxs("div", { className: "shrink-0 space-y-2", children: [
            /* @__PURE__ */ jsx("p", { className: "text-[10px] font-bold text-slate-400 uppercase tracking-tight", children: "Next Action Required" }),
            /* @__PURE__ */ jsxs(
              Button,
              {
                className: "w-full lg:w-auto lg:min-w-[11rem] bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white shadow-lg shadow-indigo-100 border-none h-11 px-6 rounded-xl font-bold text-sm group",
                onClick: handleAdvancePipeline,
                children: [
                  "Next Stage",
                  /* @__PURE__ */ jsx(ChevronRight, { size: 18, className: "ml-1 group-hover:translate-x-1 transition-transform" })
                ]
              }
            )
          ] }) : null
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "flex-1 grid grid-cols-12 gap-6 min-h-0 min-w-0", children: [
          /* @__PURE__ */ jsxs("div", { className: "col-span-12 lg:col-span-8 flex flex-col min-w-0", children: [
            /* @__PURE__ */ jsx("div", { className: "border-b border-gray-200 bg-white/50 rounded-t-xl overflow-hidden", children: /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap", children: [
              /* @__PURE__ */ jsx(TabButton, { icon: FileText, label: "Pipeline", activeTab, tabName: "pipeline", onClick: handleProfileTabChange }),
              /* @__PURE__ */ jsx(TabButton, { icon: FileText, label: "Resume", activeTab, tabName: "resume", onClick: handleProfileTabChange }),
              /* @__PURE__ */ jsx(TabButton, { icon: DollarSign, label: "Show Money", activeTab, tabName: "show-money", onClick: handleProfileTabChange }),
              visaPilotUnlocked && /* @__PURE__ */ jsx(TabButton, { icon: Plane, label: "Visa", activeTab, tabName: "visa-pilot", onClick: handleProfileTabChange }),
              /* @__PURE__ */ jsx(TabButton, { icon: Banknote, label: "Payments", activeTab, tabName: "ledger", onClick: handleProfileTabChange }),
              /* @__PURE__ */ jsx(TabButton, { icon: GraduationCap, label: "Applications", activeTab, tabName: "applications", onClick: handleProfileTabChange })
            ] }) }),
            /* @__PURE__ */ jsx("div", { className: "p-6 bg-white border-l border-r border-b border-gray-200 rounded-b-xl flex-1 min-w-0 overflow-y-auto overflow-x-hidden", children: renderContent() })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "col-span-12 lg:col-span-4 space-y-6", children: [

            /* @__PURE__ */ jsx(StudentTasksPanel, {
              student: localStudent,
              tasks,
              userRole,
              highlightTaskId,
              onNavigateToTask,
              currentUser,
              counselorIdentitySet
            }),
            /* @__PURE__ */ jsx(KeyDetails, { student: localStudent, preferredCourses, canEditContact: canManagerEditContact, onEditContact: openContactDialog, canRequestDetailChange: canRequestStudentDetailChange, onRequestDetailChange: openDetailChangeDialog, detailChangePending, canSetBudget: canSetAnnualBudget, onSetBudget: openBudgetDialog, canRequestBranchChange, onRequestBranchChange: openBranchDialog, branchChangePending, canRequestCountryChange, onRequestCountryChange: openCountryDialog, countryChangePending, canRequestEnrollmentStatusChange, onRequestEnrollmentStatusChange: openEnrollmentStatusDialog, enrollmentStatusChangePending, canRequestIntakeChange, onRequestIntakeChange: openIntakeDialog, intakeChangePending, canRequestRegisteringDateChange, onRequestRegisteringDateChange: openRegisteringDateDialog, registeringDateChangePending, canManageCourses: canManagePreferredCourses, onAddCourses: openCoursesDialog, onRemoveCourse: handleRemovePreferredCourse, showWhatsappContact: branchWhatsappEnabled === true, whatsappContactAccount, whatsappContactLoading, canRequestWhatsappContactChange, onRequestWhatsappContactChange: openWhatsappContactDialog, whatsappContactChangePending }),
            /* @__PURE__ */ jsx(SpecializedNotes, { student: localStudent, onUpdateStudent: handleUpdateStudentLocal, currentUser, authenticatedUser, userRole }),
            /* @__PURE__ */ jsx(StudentSummaries, { student: localStudent, onUpdateStudent: handleUpdateStudentLocal, currentUser, authenticatedUser, userRole }),
            showCounselorsRosterSection && /* @__PURE__ */ jsx(StudentProfileCounselorsRoster, {
              student: localStudent,
              employees,
              canRemoveCounselor: canManageStudentCounselors,
              onRemoveCounselor: handleRemoveCounselorFromStudent,
              removingCounselorId,
              canAddSecondaryCounselor: canManageStudentCounselors,
              secondaryCounselorOptions,
              onAddSecondaryCounselor: handleAddSecondaryCounselorFromStudent,
              addingSecondaryCounselorId
            }),
            /* @__PURE__ */ jsx(StudentHistory, { activities, student: localStudent, assignedCounselorName }),
            /* @__PURE__ */ jsx(MeetingNotes, { student: localStudent, onUpdateStudent: handleUpdateStudentLocal, currentUser, authenticatedUser, userRole }),
            /* @__PURE__ */ jsx(ScheduledCallReasons, { student: localStudent })
          ] })
        ] }),
        contactDialog.open && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: closeContactDialog, children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-md w-full overflow-hidden", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
            /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: contactDialog.focus === "email" ? "Edit email" : contactDialog.focus === "phone" ? "Edit contact number" : "Edit contact details" }),
            /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: closeContactDialog, children: /* @__PURE__ */ jsx(X, { size: 18 }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3", children: [
            contactDialog.focus !== "phone" ? /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Email" }),
              /* @__PURE__ */ jsx("input", { type: "email", value: contactDialog.email, onChange: (e) => setContactDialog((prev) => ({ ...prev, email: e.target.value })), className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500", placeholder: "student@email.com" })
            ] }) : null,
            contactDialog.focus !== "email" ? /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Contact number" }),
              /* @__PURE__ */ jsx("input", { type: "text", value: contactDialog.phone, onChange: (e) => setContactDialog((prev) => ({ ...prev, phone: e.target.value })), className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500", placeholder: "+8801XXXXXXXXX" })
            ] }) : null
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
            /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: closeContactDialog, children: "Cancel" }),
            /* @__PURE__ */ jsx(Button, { size: "sm", onClick: handleSaveContactDetails, disabled: (contactDialog.focus !== "phone" && !String(contactDialog.email || "").trim()) || (contactDialog.focus !== "email" && !String(contactDialog.phone || "").trim()), children: "Save changes" })
          ] })
        ] }) }),
        coursesDialog.open && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: closeCoursesDialog, children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-lg w-full max-h-[85vh] overflow-hidden flex flex-col", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80 shrink-0", children: [
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Add courses" }),
              /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500 mt-0.5", children: "Pick from the knowledge base or enter programme details manually." })
            ] }),
            /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: closeCoursesDialog, children: /* @__PURE__ */ jsx(X, { size: 18 }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3 overflow-y-auto flex-1 min-h-0", children: [
            /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-3", children: [
              /* @__PURE__ */ jsx("p", { className: "text-[11px] font-semibold text-slate-700", children: "Enter manually" }),
              /* @__PURE__ */ jsxs("label", { className: "block", children: [
                /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Programme" }),
                /* @__PURE__ */ jsx("input", { type: "text", value: coursesDialog.manualProgramName, onChange: (e) => setCoursesDialog((prev) => ({ ...prev, manualProgramName: e.target.value, manualError: "" })), className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 bg-white", placeholder: "e.g. MSc Computer Science" })
              ] }),
              /* @__PURE__ */ jsxs("label", { className: "block", children: [
                /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "University" }),
                /* @__PURE__ */ jsx("input", { type: "text", value: coursesDialog.manualUniversity, onChange: (e) => setCoursesDialog((prev) => ({ ...prev, manualUniversity: e.target.value, manualError: "" })), className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 bg-white", placeholder: "e.g. University of Toronto", onKeyDown: (e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addManualCourseToSelection();
                  }
                } })
              ] }),
              coursesDialog.manualError && /* @__PURE__ */ jsx("p", { className: "text-[11px] text-rose-600", children: coursesDialog.manualError }),
              /* @__PURE__ */ jsxs(Button, { size: "sm", variant: "outline", className: "w-full", onClick: addManualCourseToSelection, disabled: !String(coursesDialog.manualProgramName || "").trim() || !String(coursesDialog.manualUniversity || "").trim(), children: [
                /* @__PURE__ */ jsx(Plus, { size: 14, className: "mr-1.5" }),
                "Add to list"
              ] })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3", children: [
              /* @__PURE__ */ jsx("div", { className: "h-px flex-1 bg-gray-200" }),
              /* @__PURE__ */ jsx("span", { className: "text-[10px] font-semibold uppercase tracking-wide text-slate-400", children: "Or browse knowledge base" }),
              /* @__PURE__ */ jsx("div", { className: "h-px flex-1 bg-gray-200" })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "relative", children: [
              /* @__PURE__ */ jsx(Search, { size: 16, className: "absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" }),
              /* @__PURE__ */ jsx("input", { type: "search", value: coursesDialog.search, onChange: (e) => setCoursesDialog((prev) => ({ ...prev, search: e.target.value })), className: "w-full text-sm border border-gray-200 rounded-lg pl-9 pr-3 py-2 focus:outline-none focus:border-indigo-500", placeholder: "Search university or program…" })
            ] }),
            (coursesDialog.selected || []).length > 0 && /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-indigo-100 bg-indigo-50/60 p-3", children: [
              /* @__PURE__ */ jsxs("p", { className: "text-[11px] font-semibold text-indigo-800 mb-2", children: [
                "Selected (",
                coursesDialog.selected.length,
                ")"
              ] }),
              /* @__PURE__ */ jsx("div", { className: "flex flex-wrap gap-1.5", children: coursesDialog.selected.map((course) => /* @__PURE__ */ jsxs("button", { type: "button", onClick: () => setCoursesDialog((prev) => ({
                ...prev,
                selected: (prev.selected || []).filter((c) => c.entryId !== course.entryId)
              })), className: "inline-flex items-center gap-1 max-w-full rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] text-indigo-900 hover:bg-indigo-100/70", children: [
                /* @__PURE__ */ jsx("span", { className: "truncate", children: formatCourseLabel(course) }),
                /* @__PURE__ */ jsx(X, { size: 12, className: "shrink-0" })
              ] }, course.entryId)) })
            ] }),
            coursesDialog.loading ? /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-center gap-2 py-10 text-sm text-slate-500", children: [
              /* @__PURE__ */ jsx(Loader2, { size: 18, className: "animate-spin" }),
              "Loading courses…"
            ] }) : coursesDialog.error ? /* @__PURE__ */ jsx("p", { className: "text-sm text-rose-600 py-6 text-center", children: coursesDialog.error }) : filteredCoursePrograms.length === 0 ? /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-500 italic py-6 text-center", children: coursesDialog.search ? "No matching courses found." : "All available courses are already on this student." }) : /* @__PURE__ */ jsx("div", { className: "space-y-2 max-h-64 overflow-y-auto pr-1", children: filteredCoursePrograms.map((program) => {
              const programId = String(program.id || "").trim();
              const isSelected = (coursesDialog.selected || []).some((c) => String(c.programId || "").trim() === programId);
              return /* @__PURE__ */ jsxs("button", { type: "button", onClick: () => toggleCourseSelection(program), className: `w-full text-left rounded-lg border px-3 py-2.5 transition-colors ${isSelected ? "border-indigo-400 bg-indigo-50 ring-1 ring-indigo-200" : "border-slate-200 bg-slate-50 hover:border-indigo-200 hover:bg-white"}`, children: [
                /* @__PURE__ */ jsx("p", { className: "text-sm font-medium text-slate-800 [overflow-wrap:anywhere]", children: program.programName || program.university }),
                program.programName ? /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-600 mt-0.5 [overflow-wrap:anywhere]", children: program.university }) : null,
                /* @__PURE__ */ jsxs("p", { className: "text-[11px] text-slate-500 mt-1", children: [
                  [program.country, program.intake].filter(Boolean).join(" • "),
                  program.tuition ? ` • ${Number(program.tuition).toLocaleString()} ${String(program.currency || "").trim()}` : ""
                ] })
              ] }, program.id);
            }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2 shrink-0", children: [
            /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: closeCoursesDialog, children: "Cancel" }),
            /* @__PURE__ */ jsx(Button, { size: "sm", onClick: handleSavePreferredCourses, disabled: !(coursesDialog.selected || []).length, children: (coursesDialog.selected || []).length > 1 ? `Add ${coursesDialog.selected.length} courses` : "Add course" })
          ] })
        ] }) }),
        budgetDialog.open && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: closeBudgetDialog, children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-md w-full overflow-hidden", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
            /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Set annual budget" }),
            /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: closeBudgetDialog, children: /* @__PURE__ */ jsx(X, { size: 18 }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3", children: [
            /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "This student has no annual budget on file. Enter their estimated annual study budget to continue." }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Annual budget" }),
              /* @__PURE__ */ jsxs("div", { className: "mt-1 flex gap-2", children: [
                /* @__PURE__ */ jsx("input", { type: "number", min: "0", step: "any", value: budgetDialog.budget, onChange: (e) => setBudgetDialog((prev) => ({ ...prev, budget: e.target.value })), className: "min-w-0 flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500", placeholder: "e.g. 25000" }),
                /* @__PURE__ */ jsx("select", { value: budgetDialog.budgetCurrency, onChange: (e) => setBudgetDialog((prev) => ({ ...prev, budgetCurrency: e.target.value })), className: "w-28 shrink-0 text-sm border border-gray-200 rounded-lg px-2 py-2 focus:outline-none focus:border-indigo-500 bg-white", "aria-label": "Currency", children: BUDGET_CURRENCIES.map((c) => /* @__PURE__ */ jsx("option", { value: c.value, children: c.label }, c.value)) })
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
            /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: closeBudgetDialog, children: "Cancel" }),
            /* @__PURE__ */ jsx(Button, { size: "sm", onClick: handleSaveAnnualBudget, disabled: !String(budgetDialog.budget || "").trim() || !(Number(String(budgetDialog.budget || "").replace(/[^\d.]/g, "")) > 0), children: "Save budget" })
          ] })
        ] }) }),
        branchDialog.open && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: closeBranchDialog, children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-md w-full overflow-hidden", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
            /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Request branch change" }),
            /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: closeBranchDialog, children: /* @__PURE__ */ jsx(X, { size: 18 }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3", children: [
            /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500", children: [
              "Current branch: ",
              /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-800", children: localStudent.branch || "—" })
            ] }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "New branch" }),
              /* @__PURE__ */ jsxs("select", { value: branchDialog.branch, onChange: (e) => setBranchDialog((prev) => ({ ...prev, branch: e.target.value, error: "" })), className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 bg-white", disabled: branchOptions.length === 0, children: [
                branchOptions.length === 0 ? /* @__PURE__ */ jsx("option", { value: "", children: "No branches configured" }) : null,
                branchOptions.map((branch) => /* @__PURE__ */ jsx("option", { value: branch, children: branch }, branch))
              ] })
            ] }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Reason for change" }),
              /* @__PURE__ */ jsx("textarea", { value: branchDialog.reason, onChange: (e) => setBranchDialog((prev) => ({ ...prev, reason: e.target.value, error: "" })), rows: 3, className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 resize-y", placeholder: "Explain why this student's branch should change…" })
            ] }),
            branchDialog.error ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600", children: branchDialog.error }) : null,
            /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500", children: "This will be sent for approval. The branch updates after a Manager, Team Lead, or Admin approves the request." })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
            /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: closeBranchDialog, disabled: branchDialog.saving, children: "Cancel" }),
            /* @__PURE__ */ jsx(Button, { size: "sm", onClick: handleSubmitBranchChange, disabled: branchDialog.saving || !String(branchDialog.branch || "").trim() || !String(branchDialog.reason || "").trim(), children: branchDialog.saving ? "Submitting…" : "Submit request" })
          ] })
        ] }) }),
        /* @__PURE__ */ jsx(PrimaryWhatsappConnectPrompt, {
          open: primaryWhatsappConnectPrompt.open,
          onClose: () => setPrimaryWhatsappConnectPrompt((prev) => ({ ...prev, open: false })),
          studentName: localStudent?.name || "",
          account: primaryWhatsappConnectPrompt.account || whatsappContactAccount,
          reason: primaryWhatsappConnectPrompt.reason,
          currentRole: userRole,
          currentUserId: currentUser?.id || authenticatedUser?.id,
          adminChatEnabled,
          branchWhatsappEnabled,
          branchWhatsappSharedEnabled,
          onOpenIntegrations: typeof onNavigate === "function" ? () => onNavigate("integration") : undefined,
          onOpenStudentProfile:
            canRequestWhatsappContactChange && !whatsappContactChangePending
              ? () => openWhatsappContactDialog()
              : undefined,
        }),
        whatsappContactDialog.open && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: closeWhatsappContactDialog, children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-md w-full overflow-hidden", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
            /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Request WhatsApp contact change" }),
            /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: closeWhatsappContactDialog, children: /* @__PURE__ */ jsx(X, { size: 18 }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3", children: [
            /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500", children: [
              "Current account: ",
              /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-800", children: formatWhatsappContactCardTitle(whatsappContactAccount) })
            ] }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "New WhatsApp account" }),
              /* @__PURE__ */ jsx(BranchWhatsappAccountSelect, {
                branchLabel: localStudent.branch,
                value: whatsappContactDialog.messengerUserId,
                onChange: (value) => setWhatsappContactDialog((prev) => ({ ...prev, messengerUserId: value, error: "" })),
                disabled: whatsappContactDialog.saving,
                required: true,
                allowAnyAccount: true
              })
            ] }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Reason for change" }),
              /* @__PURE__ */ jsx("textarea", { value: whatsappContactDialog.reason, onChange: (e) => setWhatsappContactDialog((prev) => ({ ...prev, reason: e.target.value, error: "" })), rows: 3, className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 resize-y", placeholder: "Explain why this student's WhatsApp contact account should change…" })
            ] }),
            whatsappContactDialog.error ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600", children: whatsappContactDialog.error }) : null,
            /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500", children: "This will be sent for approval. The WhatsApp contact updates after a Manager, Team Lead, or Admin approves the request." })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
            /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: closeWhatsappContactDialog, disabled: whatsappContactDialog.saving, children: "Cancel" }),
            /* @__PURE__ */ jsx(Button, { size: "sm", onClick: handleSubmitWhatsappContactChange, disabled: whatsappContactDialog.saving || !String(whatsappContactDialog.messengerUserId || "").trim() || !String(whatsappContactDialog.reason || "").trim(), children: whatsappContactDialog.saving ? "Submitting…" : "Submit request" })
          ] })
        ] }) }),
        enrollmentStatusDialog.open && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: closeEnrollmentStatusDialog, children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-md w-full overflow-hidden", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
            /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Request status change" }),
            /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: closeEnrollmentStatusDialog, children: /* @__PURE__ */ jsx(X, { size: 18 }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3", children: [
            /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500", children: [
              "Current status: ",
              /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-800", children: formatEnrollmentStatusLabel(localStudent.enrollmentStatus) })
            ] }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "New status" }),
              /* @__PURE__ */ jsxs("select", { value: enrollmentStatusDialog.requestedStatus, onChange: (e) => setEnrollmentStatusDialog((prev) => ({ ...prev, requestedStatus: e.target.value, error: "" })), className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 bg-white", children: [
                /* @__PURE__ */ jsx("option", { value: "", children: "Select status…" }),
                normalizeEnrollmentStatus(localStudent.enrollmentStatus) !== "active" ? /* @__PURE__ */ jsx("option", { value: "active", children: "Active" }) : null,
                normalizeEnrollmentStatus(localStudent.enrollmentStatus) !== "dropped" ? /* @__PURE__ */ jsx("option", { value: "dropped", children: "Dropped" }) : null
              ] })
            ] }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Reason for change" }),
              /* @__PURE__ */ jsx("textarea", { value: enrollmentStatusDialog.reason, onChange: (e) => setEnrollmentStatusDialog((prev) => ({ ...prev, reason: e.target.value, error: "" })), rows: 3, className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 resize-y", placeholder: "Explain why this student's status should change…" })
            ] }),
            enrollmentStatusDialog.error ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600", children: enrollmentStatusDialog.error }) : null,
            /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500", children: "This will be sent for approval. The status updates after an Admin approves the request." })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
            /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: closeEnrollmentStatusDialog, disabled: enrollmentStatusDialog.saving, children: "Cancel" }),
            /* @__PURE__ */ jsx(Button, { size: "sm", onClick: handleSubmitEnrollmentStatusChange, disabled: enrollmentStatusDialog.saving || !String(enrollmentStatusDialog.requestedStatus || "").trim() || !String(enrollmentStatusDialog.reason || "").trim(), children: enrollmentStatusDialog.saving ? "Submitting…" : "Submit request" })
          ] })
        ] }) }),
        countryDialog.open && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: closeCountryDialog, children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-md w-full overflow-hidden", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
            /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Request country change" }),
            /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: closeCountryDialog, children: /* @__PURE__ */ jsx(X, { size: 18 }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3", children: [
            /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500", children: [
              "Current country: ",
              /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-800", children: localStudent.country || "—" })
            ] }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "New country" }),
              /* @__PURE__ */ jsxs("select", { value: countryDialog.country, onChange: (e) => setCountryDialog((prev) => ({ ...prev, country: e.target.value, error: "" })), className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 bg-white", disabled: countryOptions.length === 0, children: [
                countryOptions.length === 0 ? /* @__PURE__ */ jsx("option", { value: "", children: "No countries configured" }) : null,
                countryOptions.map((country) => /* @__PURE__ */ jsx("option", { value: country, children: country }, country))
              ] })
            ] }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Reason for change" }),
              /* @__PURE__ */ jsx("textarea", { value: countryDialog.reason, onChange: (e) => setCountryDialog((prev) => ({ ...prev, reason: e.target.value, error: "" })), rows: 3, className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 resize-y", placeholder: "Explain why this student's destination country should change…" })
            ] }),
            countryDialog.error ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600", children: countryDialog.error }) : null,
            /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500", children: "This will be sent for approval. The country updates after a Manager, Team Lead, or Admin approves the request, and the student status becomes Diverted." })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
            /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: closeCountryDialog, disabled: countryDialog.saving, children: "Cancel" }),
            /* @__PURE__ */ jsx(Button, { size: "sm", onClick: handleSubmitCountryChange, disabled: countryDialog.saving || !String(countryDialog.country || "").trim() || !String(countryDialog.reason || "").trim(), children: countryDialog.saving ? "Submitting…" : "Submit request" })
          ] })
        ] }) }),
        intakeDialog.open && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: closeIntakeDialog, children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-md w-full overflow-hidden", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
            /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Request intake change" }),
            /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: closeIntakeDialog, children: /* @__PURE__ */ jsx(X, { size: 18 }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3", children: [
            /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500", children: [
              "Current intake: ",
              /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-800", children: formatStudentIntake(localStudent) })
            ] }),
            /* @__PURE__ */ jsx(IntakeFields, {
              intakeMonth: intakeDialog.intakeMonth,
              intakeYear: intakeDialog.intakeYear,
              onIntakeMonthChange: (value) => setIntakeDialog((prev) => ({ ...prev, intakeMonth: value, error: "" })),
              onIntakeYearChange: (value) => setIntakeDialog((prev) => ({ ...prev, intakeYear: value, error: "" })),
              required: true,
              fieldClassName: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 bg-white",
              monthOptions: profileIntakeOptions.months,
              yearOptions: profileIntakeOptions.years
            }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Reason for change" }),
              /* @__PURE__ */ jsx("textarea", { value: intakeDialog.reason, onChange: (e) => setIntakeDialog((prev) => ({ ...prev, reason: e.target.value, error: "" })), rows: 3, className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 resize-y", placeholder: "Explain why this student's intake should change…" })
            ] }),
            intakeDialog.error ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600", children: intakeDialog.error }) : null,
            /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500", children: "This will be sent for approval. The intake updates after a Manager, Team Lead, or Admin approves the request." })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
            /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: closeIntakeDialog, disabled: intakeDialog.saving, children: "Cancel" }),
            /* @__PURE__ */ jsx(Button, { size: "sm", onClick: handleSubmitIntakeChange, disabled: intakeDialog.saving || !String(intakeDialog.reason || "").trim(), children: intakeDialog.saving ? "Submitting…" : "Submit request" })
          ] })
        ] }) }),
        registeringDateDialog.open && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm", onClick: closeRegisteringDateDialog, children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-xl border border-gray-200 shadow-2xl max-w-md w-full overflow-hidden", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-slate-50/80", children: [
            /* @__PURE__ */ jsx("h4", { className: "text-sm font-semibold text-slate-900", children: "Request registering date change" }),
            /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: closeRegisteringDateDialog, children: /* @__PURE__ */ jsx(X, { size: 18 }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "p-4 space-y-3", children: [
            /* @__PURE__ */ jsxs("p", { className: "text-xs text-slate-500", children: [
              "Current registering date: ",
              /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-800", children: formatStudentRegisteringDate(localStudent) })
            ] }),
            /* @__PURE__ */ jsx(DatePicker, {
              label: "New registering date",
              value: registeringDateDialog.date,
              onChange: (value) => setRegisteringDateDialog((prev) => ({ ...prev, date: value, error: "" })),
              required: true
            }),
            /* @__PURE__ */ jsxs("label", { className: "block", children: [
              /* @__PURE__ */ jsx("span", { className: "text-xs font-semibold text-slate-700", children: "Reason for change" }),
              /* @__PURE__ */ jsx("textarea", { value: registeringDateDialog.reason, onChange: (e) => setRegisteringDateDialog((prev) => ({ ...prev, reason: e.target.value, error: "" })), rows: 3, className: "mt-1 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 resize-y", placeholder: "Explain why this student's registering date should change…" })
            ] }),
            registeringDateDialog.error ? /* @__PURE__ */ jsx("p", { className: "text-xs text-rose-600", children: registeringDateDialog.error }) : null,
            /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500", children: "This will be sent for approval. The registering date updates after a Manager, Team Lead, or Admin approves the request." })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "px-4 py-3 border-t border-gray-100 flex justify-end gap-2", children: [
            /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onClick: closeRegisteringDateDialog, disabled: registeringDateDialog.saving, children: "Cancel" }),
            /* @__PURE__ */ jsx(Button, { size: "sm", onClick: handleSubmitRegisteringDateChange, disabled: registeringDateDialog.saving || !String(registeringDateDialog.reason || "").trim(), children: registeringDateDialog.saving ? "Submitting…" : "Submit request" })
          ] })
        ] }) }),
        /* @__PURE__ */ jsx(EditStudentDetailsRequestModal, {
          student: localStudent,
          open: detailChangeDialog.open,
          onClose: closeDetailChangeDialog,
          onSubmit: handleSubmitDetailChange,
          saving: detailChangeDialog.saving,
          error: detailChangeDialog.error
        }),
        /* @__PURE__ */ jsx(RemoveStudentRequestModal, {
          student: localStudent,
          open: removalDialog.open,
          stage: removalDialog.stage,
          reason: removalDialog.reason,
          saving: removalDialog.saving,
          error: removalDialog.error,
          onClose: closeRemovalDialog,
          onContinue: () => setRemovalDialog((prev) => ({ ...prev, stage: 2, error: "" })),
          onBack: () => setRemovalDialog((prev) => ({ ...prev, stage: 1, error: "" })),
          onReasonChange: (value) => setRemovalDialog((prev) => ({ ...prev, reason: value, error: "" })),
          onSubmit: handleSubmitRemovalRequest
        }),
        advanceDialog.open && /* @__PURE__ */ jsx("div", { className: "fixed inset-0 z-[160] overflow-y-auto overscroll-contain flex items-start justify-center py-8 px-4 bg-slate-900/50 backdrop-blur-sm", onClick: () => setAdvanceDialog((prev) => ({ ...prev, open: false })), children: /* @__PURE__ */ jsxs("div", { className: "bg-white rounded-2xl border border-gray-200 shadow-2xl max-w-xl w-full max-h-[90vh] overflow-hidden flex flex-col my-auto", onClick: (e) => e.stopPropagation(), children: [
          /* @__PURE__ */ jsxs("div", { className: "px-5 py-4 border-b border-gray-100 bg-slate-50/80 flex items-center justify-between shrink-0", children: [
            /* @__PURE__ */ jsx("h3", { className: "text-sm font-bold text-slate-900", children: "Move to next stage" }),
            /* @__PURE__ */ jsx("button", { type: "button", className: "p-1 rounded-md text-slate-500 hover:bg-slate-100", onClick: () => setAdvanceDialog((prev) => ({ ...prev, open: false })), children: /* @__PURE__ */ jsx(X, { size: 18 }) })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "p-5 space-y-4 overflow-y-auto flex-1 min-h-0", children: [
            /* @__PURE__ */ jsxs("div", { className: "bg-indigo-50 border border-indigo-100 rounded-lg p-3 text-xs text-indigo-800", children: [
              /* @__PURE__ */ jsxs("p", { className: "font-semibold", children: ["Upcoming stage: ", nextStep || "N/A"] }),
              /* @__PURE__ */ jsx("p", { className: "mt-1", children: "Remaining open tasks stay with the current counselor. Choose a new primary counselor for upcoming stages if needed." })
            ] }),
            nextStep === "Enrolled" && enrolledAdvanceBlockReasons.length > 0 && /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 space-y-2", children: [
              /* @__PURE__ */ jsx("p", { className: "font-bold", children: "Enrolled is blocked until:" }),
              /* @__PURE__ */ jsx("ul", { className: "list-disc pl-4 space-y-1", children: enrolledAdvanceBlockReasons.map((r, i) => /* @__PURE__ */ jsx("li", { className: "whitespace-pre-wrap", children: r }, i)) }),
              /* @__PURE__ */ jsx("p", { className: "text-[11px] text-rose-800", children: "Upload every required pipeline document, tick every required item on the Visa tab, and pay every invoice (Paid status)." })
            ] }),
            missingRequiredDocsBeforeAdvance.length > 0 && /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 space-y-2", children: [
              /* @__PURE__ */ jsx("p", { className: "font-bold", children: "Required documents are still pending (you can still continue):" }),
              /* @__PURE__ */ jsx("ul", { className: "list-disc pl-4 space-y-1", children: missingRequiredDocsBeforeAdvance.slice(0, 12).map((docType) => /* @__PURE__ */ jsx("li", { className: "whitespace-pre-wrap", children: docType }, docType)) }),
              missingRequiredDocsBeforeAdvance.length > 12 && /* @__PURE__ */ jsx("p", { className: "text-[11px] text-rose-800", children: `+${missingRequiredDocsBeforeAdvance.length - 12} more required document(s)` })
            ] }),
            /* @__PURE__ */ jsxs("div", { children: [
              /* @__PURE__ */ jsx("p", { className: "text-xs font-semibold text-slate-700 mb-2", children: "Remaining tasks" }),
              advanceDialog.counselorMode === "another" && remainingStudentTasks.length > 0 && /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500 mb-2", children: "Open tasks stay with the current counselor. They keep student access as a secondary counselor after handoff." }),
              remainingStudentTasks.length > 0 ? /* @__PURE__ */ jsx("div", { className: "max-h-56 overflow-y-auto space-y-2 pr-1", children: remainingStudentTasks.map((task) => /* @__PURE__ */ jsxs("div", { className: "rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs space-y-2", children: [
                /* @__PURE__ */ jsx("p", { className: "font-medium text-slate-800", children: task.task }),
                /* @__PURE__ */ jsxs("p", { className: "text-[11px] text-slate-500 mt-1", children: ["Status: ", task.status, task.dueDate ? ` | Due: ${task.dueDate}` : ""] }),
                advanceDialog.counselorMode !== "another" && /* @__PURE__ */ jsxs("div", { className: "space-y-1", children: [
                  /* @__PURE__ */ jsx("label", { className: "text-[11px] font-semibold text-slate-700", children: "Action for this task" }),
                  /* @__PURE__ */ jsx("select", { value: advanceDialog.taskActions?.[task.id] || "assign-me", onChange: (e) => setAdvanceDialog((prev) => ({
                    ...prev,
                    taskActions: {
                      ...prev.taskActions,
                      [task.id]: e.target.value
                    }
                  })), className: "w-full text-xs border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 bg-white", children: [
                    /* @__PURE__ */ jsx("option", { value: "assign-me", children: "Keep with current counselor" }),
                    /* @__PURE__ */ jsx("option", { value: "student-task", children: "Share with student (student + current counselor)" })
                  ] })
                ] })
              ] }, task.id)) }) : /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "No pending tasks for this student." })
            ] }),
            /* @__PURE__ */ jsxs("div", { className: "space-y-2", children: [
              /* @__PURE__ */ jsx("p", { className: "text-xs font-semibold text-slate-700", children: "Who will conduct the student in remaining stages?" }),
              /* @__PURE__ */ jsxs("label", { className: "flex items-center gap-2 text-xs text-slate-700", children: [
                /* @__PURE__ */ jsx("input", { type: "radio", name: "counselor-mode", checked: advanceDialog.counselorMode === "current", onChange: () => setAdvanceDialog((prev) => ({ ...prev, counselorMode: "current", counselorId: "" })) }),
                "Current counselor will continue"
              ] }),
              /* @__PURE__ */ jsxs("label", { className: "flex items-center gap-2 text-xs text-slate-700", children: [
                /* @__PURE__ */ jsx("input", { type: "radio", name: "counselor-mode", checked: advanceDialog.counselorMode === "another", onChange: () => setAdvanceDialog((prev) => ({ ...prev, counselorMode: "another", counselorId: "" })) }),
                "Assign another counselor"
              ] }),
              advanceDialog.counselorMode === "another" && /* @__PURE__ */ jsx("select", { value: advanceDialog.counselorId, onChange: (e) => setAdvanceDialog((prev) => ({ ...prev, counselorId: e.target.value })), className: "mt-1 w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500 bg-white", children: [
                /* @__PURE__ */ jsx("option", { value: "", children: "Select counselor" }),
                ...reassignableBranchCounselors.map((employee) => /* @__PURE__ */ jsx("option", { value: employee.id, children: employee.name || employee.username || employee.email || employee.id }, employee.id))
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "px-5 py-4 border-t border-gray-100 flex justify-end gap-2 bg-white shrink-0", children: [
            /* @__PURE__ */ jsx(Button, { variant: "outline", onClick: () => setAdvanceDialog((prev) => ({ ...prev, open: false })), children: "Cancel" }),
            /* @__PURE__ */ jsx(Button, { onClick: handleConfirmAdvancePipeline, disabled: advanceDialog.counselorMode === "another" && !advanceDialog.counselorId || nextStep === "Enrolled" && enrolledAdvanceBlockReasons.length > 0, children: "Confirm & Continue" })
          ] })
        ] }) }),
        /* @__PURE__ */ jsx(InquiryCaptureFlowModals, {
          target: inquiryTarget,
          onClear: () => setInquiryTarget(null),
          currentUser,
          allStudents,
          onUpdateStudent: handleUpdateStudentLocal,
          onDismissAssignmentAlert,
          onStudentMovedToRequests,
          onSelectStudent,
          onCompleteStudentIntakeTask,
          onAddActivity,
          userRole
        })
      ]
    }
  );
};
const TabButton = ({ icon: Icon, label, activeTab, tabName, onClick }) => /* @__PURE__ */ jsxs(
  "button",
  {
    onClick: () => onClick(tabName),
    className: `flex-1 sm:flex-none min-w-0 py-3 px-3 sm:px-4 text-xs font-semibold flex items-center justify-center gap-2 border-b-2 transition-all outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-nexgenai-navy ${activeTab === tabName ? "border-indigo-600 text-indigo-600 bg-white" : "border-transparent text-slate-500 hover:bg-slate-50"}`,
    children: [
      /* @__PURE__ */ jsx(Icon, { size: 16, strokeWidth: 1.5 }),
      label
    ]
  }
);
export {
  StudentProfile
};
