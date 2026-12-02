import { jsx, jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, Check, Download, Globe, Loader2, Save, Settings, Landmark, Trash2, Upload, Wallet, MessageSquare } from "lucide-react";
import { Button } from "./Button";
import { createBackup, createCountry, createPaymentAccount, deleteBackup, deleteCountry, deletePaymentAccount, downloadBackup, getBackups, getBranches, getCountries, getPaymentAccounts, restoreBackup, updateBranchCountries } from "../authApi";
import { getStoredBranchCountries } from "../utils/branchCountries";
import { TableSkeletonRows } from "./LoadingPlaceholder";
import { dt, DataTablePagination } from "./DataTable";
import { useClientPagination } from "../hooks/usePagination";

function formatBackupWhen(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatElapsed(startedAt, now) {
  const started = new Date(startedAt).getTime();
  if (!Number.isFinite(started)) return "";
  const seconds = Math.max(0, Math.floor((now - started) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m elapsed`;
  if (minutes > 0) return `${minutes}m ${String(secs).padStart(2, "0")}s elapsed`;
  return `${secs}s elapsed`;
}

function estimateEtaSeconds(job, now) {
  if (job?.etaSeconds != null && Number.isFinite(Number(job.etaSeconds))) return Number(job.etaSeconds);
  const percent = Number(job?.percent) || 0;
  if (percent < 1 || !job?.startedAt) return null;
  const elapsedSec = Math.max(1, (now - new Date(job.startedAt).getTime()) / 1000);
  return Math.max(1, Math.round((elapsedSec * (100 - percent)) / percent));
}

function formatEta(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value < 0) return "Estimating time remaining…";
  if (value < 10) return "Less than 10 seconds remaining";
  if (value < 60) return `About ${Math.round(value)} seconds remaining`;
  const minutes = Math.round(value / 60);
  if (minutes < 60) return minutes === 1 ? "About 1 minute remaining" : `About ${minutes} minutes remaining`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!rest) return hours === 1 ? "About 1 hour remaining" : `About ${hours} hours remaining`;
  return `About ${hours} hr ${rest} min remaining`;
}

const RESTORE_STEP_ORDER = ["upload", "check", "extract", "validate", "write"];
const RESTORE_STEP_LABELS = {
  upload: "Upload backup",
  check: "Check the archive",
  extract: "Read JSON files",
  validate: "Check JSON files",
  write: "Replace JSON files"
};

function emptyRestoreProgress(totalBytes) {
  return {
    uploadPercent: 0,
    uploadLoaded: 0,
    uploadTotal: totalBytes || 0,
    activeStep: "upload",
    failedStep: "",
    done: false,
    current: 0,
    total: 0,
    file: ""
  };
}

function applyRestoreProgress(prev, event) {
  const base = prev || emptyRestoreProgress();
  if (event.phase === "upload" || event.step === "upload") {
    if (base.activeStep && base.activeStep !== "upload") return base;
    return {
      ...base,
      activeStep: "upload",
      failedStep: "",
      done: false,
      uploadPercent: Number(event.percent) || 0,
      uploadLoaded: Number(event.loaded) || 0,
      uploadTotal: Number(event.total) || base.uploadTotal || 0,
      file: ""
    };
  }
  if (event.step === "error" || event.ok === false) {
    return {
      ...base,
      failedStep: event.failedStep || base.activeStep || "check",
      done: false,
      file: event.file || base.file
    };
  }
  if (event.step === "done" && event.ok) {
    const count = Number(event.count) || base.total || 0;
    return {
      ...base,
      activeStep: "done",
      failedStep: "",
      done: true,
      uploadPercent: 100,
      current: count,
      total: count,
      file: ""
    };
  }
  return {
    ...base,
    activeStep: event.step || base.activeStep,
    failedStep: "",
    done: false,
    uploadPercent: 100,
    current: Number.isFinite(Number(event.current)) ? Number(event.current) : base.current,
    total: Number(event.total) > 0 ? Number(event.total) : base.total,
    file: event.file || ""
  };
}

function restoreStepStatus(progress, id) {
  if (!progress) return "pending";
  if (progress.failedStep === id) return "error";
  if (progress.done) return "done";
  const activeIndex = RESTORE_STEP_ORDER.indexOf(progress.activeStep);
  const index = RESTORE_STEP_ORDER.indexOf(id);
  if (index < activeIndex) return "done";
  if (index === activeIndex) return "active";
  return "pending";
}

function restoreBarPercent(progress) {
  if (!progress || progress.failedStep) return null;
  if (progress.done) return 100;
  if (progress.activeStep === "upload") return Math.max(0, Math.min(100, Number(progress.uploadPercent) || 0));
  if ((progress.activeStep === "validate" || progress.activeStep === "write") && progress.total > 0) {
    return Math.max(0, Math.min(100, Math.round((progress.current / progress.total) * 100)));
  }
  return null;
}

function restoreProgressDetail(progress) {
  if (!progress || progress.failedStep) return "";
  if (progress.done) return "Restore finished";
  if (progress.activeStep === "upload") {
    return `Uploading ${formatBackupSize(progress.uploadLoaded)} of ${formatBackupSize(progress.uploadTotal)} · ${progress.uploadPercent || 0}%`;
  }
  if (progress.activeStep === "check") return "Checking the zip archive";
  if (progress.activeStep === "extract") {
    if (progress.file) return `Reading ${progress.file}${progress.current ? ` · ${progress.current} so far` : ""}`;
    return "Reading JSON files from the backup";
  }
  const verb = progress.activeStep === "write" ? "Replacing" : "Checking";
  if (progress.activeStep === "validate" || progress.activeStep === "write") {
    const ratio = progress.total ? `${progress.current} of ${progress.total}` : "";
    return [progress.file ? `${verb} ${progress.file}` : `${verb} JSON files`, ratio].filter(Boolean).join(" · ");
  }
  return "";
}

function formatBackupSize(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const AdminSettings = ({ meetingSettings, onSaveMeetingSettings, systemData, onSaveSystemData, paymentAccounts = [], onPaymentAccountsChange }) => {
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const defaultDaySchedules = {
    0: { isOpen: true, startHour: 8, endHour: 17 },
    1: { isOpen: true, startHour: 8, endHour: 17 },
    2: { isOpen: true, startHour: 8, endHour: 17 },
    3: { isOpen: true, startHour: 8, endHour: 17 },
    4: { isOpen: true, startHour: 8, endHour: 17 },
    5: { isOpen: true, startHour: 8, endHour: 17 },
    6: { isOpen: true, startHour: 8, endHour: 17 }
  };
  const [meetingForm, setMeetingForm] = useState({
    meetingDurationMinutes: 30,
    daySchedules: defaultDaySchedules
  });
  const [meetingError, setMeetingError] = useState("");
  const [meetingSuccess, setMeetingSuccess] = useState("");
  const [isSavingMeetingSettings, setIsSavingMeetingSettings] = useState(false);
  const [countries, setCountries] = useState([]);
  const [countriesReady, setCountriesReady] = useState(false);
  const [branches, setBranches] = useState([]);
  const [branchesReady, setBranchesReady] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [branchCountrySelection, setBranchCountrySelection] = useState([]);
  const [newGlobalCountryName, setNewGlobalCountryName] = useState("");
  const [countryError, setCountryError] = useState("");
  const [countrySuccess, setCountrySuccess] = useState("");
  const [globalCountryError, setGlobalCountryError] = useState("");
  const [globalCountrySuccess, setGlobalCountrySuccess] = useState("");
  const [isSavingCountry, setIsSavingCountry] = useState(false);
  const [isSavingBranchCountrySelection, setIsSavingBranchCountrySelection] = useState(false);
  const [removingCountryName, setRemovingCountryName] = useState("");
  const [localPaymentAccounts, setLocalPaymentAccounts] = useState(paymentAccounts);
  const [paymentAccountsReady, setPaymentAccountsReady] = useState(false);
  const [paymentAccountError, setPaymentAccountError] = useState("");
  const [paymentAccountSuccess, setPaymentAccountSuccess] = useState("");
  const [isSavingPaymentAccount, setIsSavingPaymentAccount] = useState(false);
  const [removingPaymentAccountId, setRemovingPaymentAccountId] = useState("");
  const [newPaymentAccount, setNewPaymentAccount] = useState({
    label: "",
    bankName: "",
    accountName: "",
    accountNumber: "",
    branch: "",
    currency: "LKR",
    notes: ""
  });
  const [financeForm, setFinanceForm] = useState({ counselorCanAcceptPayments: false, adminChatEnabled: false, branchCountriesEnabled: false, branchWhatsappEnabled: false, branchWhatsappSharedEnabled: false, goldLoansAcceptable: true });
  const [financeError, setFinanceError] = useState("");
  const [financeSuccess, setFinanceSuccess] = useState("");
  const [isSavingFinanceSettings, setIsSavingFinanceSettings] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatSuccess, setChatSuccess] = useState("");
  const [isSavingChatSettings, setIsSavingChatSettings] = useState(false);
  const [branchCountriesError, setBranchCountriesError] = useState("");
  const [branchCountriesSuccess, setBranchCountriesSuccess] = useState("");
  const [isSavingBranchCountriesSettings, setIsSavingBranchCountriesSettings] = useState(false);
  const [backups, setBackups] = useState([]);
  const [backupJob, setBackupJob] = useState(null);
  const [backupsReady, setBackupsReady] = useState(false);
  const [backupError, setBackupError] = useState("");
  const [backupSuccess, setBackupSuccess] = useState("");
  const [downloadingBackupName, setDownloadingBackupName] = useState("");
  const [deletingBackupName, setDeletingBackupName] = useState("");
  const [restoreFile, setRestoreFile] = useState(null);
  const [restoreError, setRestoreError] = useState("");
  const [restoreSuccess, setRestoreSuccess] = useState("");
  const [restoreProgress, setRestoreProgress] = useState(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const restoreInputRef = useRef(null);
  const backupRunning = backupJob?.status === "preparing" || backupJob?.status === "running";
  const [backupClock, setBackupClock] = useState(() => Date.now());

  const loadBranches = async () => {
    try {
      const result = await getBranches();
      if (!result.ok) {
        setCountryError(result.error || "Failed to load branches.");
        return;
      }
      const list = Array.isArray(result.data) ? result.data : [];
      setBranches(list);
      setSelectedBranchId((prev) => {
        if (prev && list.some((branch) => branch.id === prev)) return prev;
        return list[0]?.id || "";
      });
    } finally {
      setBranchesReady(true);
    }
  };

  const loadCountries = async () => {
    try {
      const result = await getCountries();
      if (!result.ok) {
        setCountryError(result.error || "Failed to load countries.");
        return;
      }
      setCountries(result.data);
      setCountryError("");
    } finally {
      setCountriesReady(true);
    }
  };

  const loadPaymentAccounts = async () => {
    try {
      const result = await getPaymentAccounts();
      if (!result.ok) {
        setPaymentAccountError(result.error || "Failed to load payment accounts.");
        return;
      }
      setLocalPaymentAccounts(result.data);
      onPaymentAccountsChange?.(result.data);
      setPaymentAccountError("");
    } finally {
      setPaymentAccountsReady(true);
    }
  };

  const loadBackups = async () => {
    try {
      const result = await getBackups();
      if (!result.ok) {
        setBackupError(result.error || "Failed to load backups.");
        return;
      }
      setBackups(result.data);
      setBackupJob(result.job || null);
      if (result.job?.status === "failed" && result.job.error) {
        setBackupError(result.job.error);
      }
    } finally {
      setBackupsReady(true);
    }
  };

  useEffect(() => {
    loadCountries();
    loadBranches();
    loadPaymentAccounts();
    loadBackups();
  }, []);

  useEffect(() => {
    if (!backupRunning) return undefined;
    const timer = window.setInterval(() => {
      setBackupClock(Date.now());
      loadBackups();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [backupRunning]);

  useEffect(() => {
    if (Array.isArray(paymentAccounts) && paymentAccounts.length > 0) {
      setLocalPaymentAccounts(paymentAccounts);
    }
  }, [paymentAccounts]);

  useEffect(() => {
    if (!systemData) return;
    setFinanceForm({
      counselorCanAcceptPayments: systemData.counselorCanAcceptPayments === true,
      adminChatEnabled: systemData.adminChatEnabled === true,
      branchCountriesEnabled: systemData.branchCountriesEnabled === true,
      branchWhatsappEnabled: systemData.branchWhatsappEnabled === true,
      branchWhatsappSharedEnabled: systemData.branchWhatsappEnabled === true && systemData.branchWhatsappSharedEnabled === true,
      goldLoansAcceptable: systemData.goldLoansAcceptable !== false
    });
  }, [systemData]);

  useEffect(() => {
    if (!meetingSettings) return;
    const nextSchedules = {};
    for (let day = 0; day <= 6; day++) {
      const row = meetingSettings.daySchedules?.[day] || defaultDaySchedules[day];
      nextSchedules[day] = {
        isOpen: row.isOpen !== false,
        startHour: Number(row.startHour) || 8,
        endHour: Number(row.endHour) || 17
      };
    }
    setMeetingForm({
      meetingDurationMinutes: Number(meetingSettings.meetingDurationMinutes) || 30,
      daySchedules: nextSchedules
    });
  }, [meetingSettings]);

  useEffect(() => {
    if (!selectedBranchId) {
      setBranchCountrySelection([]);
      return;
    }
    const branch = branches.find((item) => item.id === selectedBranchId);
    setBranchCountrySelection(branch ? getStoredBranchCountries(branch) : []);
  }, [selectedBranchId, branches]);

  const toggleBranchCountry = (countryName) => {
    const key = String(countryName || "").trim().toLowerCase();
    if (!key) return;
    setBranchCountrySelection((prev) => {
      if (prev.some((c) => c.toLowerCase() === key)) {
        return prev.filter((c) => c.toLowerCase() !== key);
      }
      const canonical = countries.find((c) => c.toLowerCase() === key) || countryName;
      return [...prev, canonical].sort((a, b) => a.localeCompare(b));
    });
  };

  const isBranchCountrySelected = (countryName) =>
    branchCountrySelection.some((c) => c.toLowerCase() === String(countryName || "").trim().toLowerCase());

  const dayScheduleRows = useMemo(
    () => dayNames.map((dayName, dayIdx) => ({ dayName, dayIdx })),
    [dayNames]
  );
  const {
    pageItems: paginatedDayRows,
    page: dayPage,
    setPage: setDayPage,
    pageSize: dayPageSize,
    setPageSize: setDayPageSize,
    totalRows: dayTotalRows,
  } = useClientPagination(dayScheduleRows, "schedule");
  const {
    pageItems: paginatedCountries,
    page: countryPage,
    setPage: setCountryPage,
    pageSize: countryPageSize,
    setPageSize: setCountryPageSize,
    totalRows: countryTotalRows,
  } = useClientPagination(countries, countries.length);
  const {
    pageItems: paginatedPaymentAccounts,
    page: paymentPage,
    setPage: setPaymentPage,
    pageSize: paymentPageSize,
    setPageSize: setPaymentPageSize,
    totalRows: paymentTotalRows,
  } = useClientPagination(localPaymentAccounts, localPaymentAccounts.length);
  const {
    pageItems: paginatedBackups,
    page: backupPage,
    setPage: setBackupPage,
    pageSize: backupPageSize,
    setPageSize: setBackupPageSize,
    totalRows: backupTotalRows,
  } = useClientPagination(backups, backups.map((backup) => backup.name).join("|"));

  return /* @__PURE__ */ jsxs("div", { className: "space-y-6", children: [
    /* @__PURE__ */ jsxs("div", { children: [
      /* @__PURE__ */ jsx("h2", { className: "text-xl font-bold text-slate-900 tracking-tight", children: "Settings" }),
      /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-500 mt-0.5", children: "Manage global platform configuration for booking behavior." })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl shadow-sm p-5 space-y-4", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsx(Settings, { size: 18, className: "text-slate-600" }),
        /* @__PURE__ */ jsx("h3", { className: "text-base font-semibold text-slate-900", children: "Calendar & Appointments" })
      ] }),
      /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Defines available meeting slots for all counselors and students." }),
      meetingError ? /* @__PURE__ */ jsx("div", { className: "text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2", children: meetingError }) : null,
      meetingSuccess ? /* @__PURE__ */ jsx("div", { className: "text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2", children: meetingSuccess }) : null,
      /* @__PURE__ */ jsx("div", { className: "space-y-1.5 max-w-xs", children: /* @__PURE__ */ jsxs("div", { className: "space-y-1.5", children: [
        /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold uppercase tracking-wide text-slate-700", children: "Duration" }),
        /* @__PURE__ */ jsxs("select", { className: "w-full px-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-md", value: meetingForm.meetingDurationMinutes, onChange: (e) => setMeetingForm((prev) => ({ ...prev, meetingDurationMinutes: parseInt(e.target.value, 10) })), children: [
          /* @__PURE__ */ jsx("option", { value: 30, children: "30 minutes" })
        ] })
      ] }) }),
      /* @__PURE__ */ jsxs("div", { className: dt.embedded, children: [
      /* @__PURE__ */ jsxs("table", { className: dt.table, children: [
        /* @__PURE__ */ jsx("thead", { className: dt.head, children: /* @__PURE__ */ jsxs("tr", { children: [
          /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "Day" }),
          /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "Open" }),
          /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "Start" }),
          /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "End" }),
          /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "Status" })
        ] }) }),
        /* @__PURE__ */ jsx("tbody", { className: dt.body, children: paginatedDayRows.map(({ dayName, dayIdx }) => {
          const day = meetingForm.daySchedules[dayIdx] || defaultDaySchedules[dayIdx];
          return /* @__PURE__ */ jsxs("tr", { className: "bg-white", children: [
            /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5 text-slate-700 font-medium", children: dayName }),
            /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5", children: /* @__PURE__ */ jsx("input", { type: "checkbox", checked: day.isOpen !== false, onChange: (e) => setMeetingForm((prev) => ({
              ...prev,
              daySchedules: {
                ...prev.daySchedules,
                [dayIdx]: {
                  ...prev.daySchedules[dayIdx],
                  isOpen: e.target.checked
                }
              }
            })) }) }),
            /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5", children: /* @__PURE__ */ jsx("input", { type: "time", step: 1800, disabled: day.isOpen === false, className: "w-full min-w-[110px] px-2 py-1.5 text-sm bg-white border border-gray-200 rounded-md disabled:opacity-60", value: `${String(day.startHour).padStart(2, "0")}:00`, onChange: (e) => {
              const [h] = e.target.value.split(":");
              setMeetingForm((prev) => ({
                ...prev,
                daySchedules: {
                  ...prev.daySchedules,
                  [dayIdx]: {
                    ...prev.daySchedules[dayIdx],
                    startHour: Number(h)
                  }
                }
              }));
            } }) }),
            /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5", children: /* @__PURE__ */ jsx("input", { type: "time", step: 1800, disabled: day.isOpen === false, className: "w-full min-w-[110px] px-2 py-1.5 text-sm bg-white border border-gray-200 rounded-md disabled:opacity-60", value: `${String(day.endHour).padStart(2, "0")}:00`, onChange: (e) => {
              const [h] = e.target.value.split(":");
              setMeetingForm((prev) => ({
                ...prev,
                daySchedules: {
                  ...prev.daySchedules,
                  [dayIdx]: {
                    ...prev.daySchedules[dayIdx],
                    endHour: Number(h)
                  }
                }
              }));
            } }) }),
            /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5 text-xs", children: /* @__PURE__ */ jsx("span", { className: day.isOpen === false ? "text-rose-600" : "text-emerald-600", children: day.isOpen === false ? "Closed" : "Open" }) })
          ] }, dayName);
        }) })
      ] }),
      /* @__PURE__ */ jsx(DataTablePagination, {
        page: dayPage,
        pageSize: dayPageSize,
        totalRows: dayTotalRows,
        onPageChange: setDayPage,
        onPageSizeChange: setDayPageSize,
        rowLabel: "days",
        className: "border-t-0 bg-white",
      })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "text-[11px] text-slate-500", children: "Configure open/close windows per day. Calendar slots are generated from this schedule." }),
      /* @__PURE__ */ jsx("div", { className: "flex justify-end", children: /* @__PURE__ */ jsxs(Button, { type: "button", isLoading: isSavingMeetingSettings, onClick: async () => {
        setMeetingError("");
        setMeetingSuccess("");
        if (meetingForm.meetingDurationMinutes !== 30) {
          setMeetingError("Meeting duration must stay at 30 minutes.");
          return;
        }
        for (let day = 0; day <= 6; day++) {
          const schedule = meetingForm.daySchedules[day];
          if (!schedule) {
            setMeetingError("Please configure all 7 days.");
            return;
          }
          if (schedule.isOpen !== false && schedule.endHour <= schedule.startHour) {
            setMeetingError(`${dayNames[day]}: end time must be after start time.`);
            return;
          }
        }
        setIsSavingMeetingSettings(true);
        const result = await onSaveMeetingSettings?.({
          meetingDurationMinutes: 30,
          daySchedules: meetingForm.daySchedules
        });
        setIsSavingMeetingSettings(false);
        if (!result?.ok) {
          setMeetingError(result?.error || "Failed to save meeting settings.");
          return;
        }
        setMeetingSuccess("Meeting settings saved.");
      }, children: [
        /* @__PURE__ */ jsx(Save, { size: 14, className: "mr-1.5" }),
        "Save Settings"
      ] }) })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl shadow-sm p-5 space-y-4", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsx(Wallet, { size: 18, className: "text-slate-600" }),
        /* @__PURE__ */ jsx("h3", { className: "text-base font-semibold text-slate-900", children: "Finance permissions" })
      ] }),
      /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Control whether counselors can approve or reject student payment evidence on invoices." }),
      financeError ? /* @__PURE__ */ jsx("div", { className: "text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2 w-full", children: financeError }) : null,
      financeSuccess ? /* @__PURE__ */ jsx("div", { className: "text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2 w-full", children: financeSuccess }) : null,
      /* @__PURE__ */ jsx("div", { className: "w-full rounded-lg border border-gray-200 bg-slate-50/60 p-4", children: /* @__PURE__ */ jsxs("label", { className: "flex items-start gap-3 w-full cursor-pointer", children: [
        /* @__PURE__ */ jsx("input", {
          type: "checkbox",
          className: "mt-1 shrink-0",
          checked: financeForm.counselorCanAcceptPayments,
          onChange: (e) => setFinanceForm((prev) => ({ ...prev, counselorCanAcceptPayments: e.target.checked }))
        }),
        /* @__PURE__ */ jsxs("span", { className: "text-sm text-slate-700 flex-1", children: [
          /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-900 block", children: "Allow counselors to accept payments" }),
          "When enabled, counselors (including visa officers) can approve or reject invoice payment evidence. Admin, Manager, and Accountant always retain this permission. All users can upload payment evidence on a student's Payments tab whenever an invoice still has a balance."
        ] })
      ] }) }),
      /* @__PURE__ */ jsx("div", { className: "w-full rounded-lg border border-gray-200 bg-slate-50/60 p-4", children: /* @__PURE__ */ jsxs("label", { className: "flex items-start gap-3 w-full cursor-pointer", children: [
        /* @__PURE__ */ jsx("input", {
          type: "checkbox",
          className: "mt-1 shrink-0",
          checked: financeForm.goldLoansAcceptable,
          onChange: (e) => setFinanceForm((prev) => ({ ...prev, goldLoansAcceptable: e.target.checked }))
        }),
        /* @__PURE__ */ jsxs("span", { className: "text-sm text-slate-700 flex-1", children: [
          /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-900 block", children: "Accept gold loans for show money" }),
          "When enabled, counselors see gold loans as an acceptable funding source on the Show Money calculator (if disbursed into a savings account). When disabled, gold loans are flagged as not accepted."
        ] })
      ] }) }),
      /* @__PURE__ */ jsx("div", { className: "flex justify-end w-full", children: /* @__PURE__ */ jsxs(Button, {
        type: "button",
        isLoading: isSavingFinanceSettings,
        onClick: async () => {
          setFinanceError("");
          setFinanceSuccess("");
          setIsSavingFinanceSettings(true);
          const result = await onSaveSystemData?.({
            counselorCanAcceptPayments: financeForm.counselorCanAcceptPayments,
            goldLoansAcceptable: financeForm.goldLoansAcceptable
          });
          setIsSavingFinanceSettings(false);
          if (!result?.ok) {
            setFinanceError(result?.error || "Failed to save finance settings.");
            return;
          }
          setFinanceSuccess("Finance permissions saved.");
        },
        children: [
          /* @__PURE__ */ jsx(Save, { size: 14, className: "mr-1.5" }),
          "Save finance settings"
        ]
      }) })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl shadow-sm p-5 space-y-4", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsx(MessageSquare, { size: 18, className: "text-slate-600" }),
        /* @__PURE__ */ jsx("h3", { className: "text-base font-semibold text-slate-900", children: "Admin messaging" })
      ] }),
      /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Allow Admin, Manager, and Team Lead accounts to send WhatsApp messages to students from Omni-Channel and connect a dedicated WhatsApp number under Integrations." }),
      chatError ? /* @__PURE__ */ jsx("div", { className: "text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2 w-full", children: chatError }) : null,
      chatSuccess ? /* @__PURE__ */ jsx("div", { className: "text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2 w-full", children: chatSuccess }) : null,
      /* @__PURE__ */ jsx("div", { className: "w-full rounded-lg border border-gray-200 bg-slate-50/60 p-4", children: /* @__PURE__ */ jsxs("label", { className: "flex items-start gap-3 w-full cursor-pointer", children: [
        /* @__PURE__ */ jsx("input", {
          type: "checkbox",
          className: "mt-1 shrink-0",
          checked: financeForm.adminChatEnabled,
          onChange: (e) => setFinanceForm((prev) => ({ ...prev, adminChatEnabled: e.target.checked }))
        }),
        /* @__PURE__ */ jsxs("span", { className: "text-sm text-slate-700 flex-1", children: [
          /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-900 block", children: "Enable staff chat & WhatsApp" }),
          "When enabled, Admin, Manager, and Team Lead can reply in Omni-Channel (not read-only), the Integrations page appears in their sidebar, and outbound messages use each user's own WhatsApp connection. Student threads stay in one conversation view alongside counselor messages."
        ] })
      ] }) }),
      /* @__PURE__ */ jsx("div", { className: "w-full rounded-lg border border-gray-200 bg-slate-50/60 p-4", children: /* @__PURE__ */ jsxs("label", { className: "flex items-start gap-3 w-full cursor-pointer", children: [
        /* @__PURE__ */ jsx("input", {
          type: "checkbox",
          className: "mt-1 shrink-0",
          checked: financeForm.branchWhatsappEnabled,
          onChange: (e) => setFinanceForm((prev) => ({
            ...prev,
            branchWhatsappEnabled: e.target.checked,
            branchWhatsappSharedEnabled: e.target.checked ? prev.branchWhatsappSharedEnabled : false
          }))
        }),
        /* @__PURE__ */ jsxs("span", { className: "text-sm text-slate-700 flex-1", children: [
          /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-900 block", children: "Use one WhatsApp account per branch" }),
          "When enabled, each branch Manager and Team Lead can connect their own WhatsApp under Integrations. When assigning a student, staff choose which branch WhatsApp account messages that student. Counselors see the branch account status in the navbar but cannot connect WhatsApp. When disabled, each user connects their own WhatsApp as today."
        ] })
      ] }) }),
      /* @__PURE__ */ jsx("div", { className: `w-full rounded-lg border border-gray-200 p-4 ${financeForm.branchWhatsappEnabled ? "bg-slate-50/60" : "bg-slate-50/40 opacity-60"}`, children: /* @__PURE__ */ jsxs("label", { className: `flex items-start gap-3 w-full ${financeForm.branchWhatsappEnabled ? "cursor-pointer" : "cursor-not-allowed"}`, children: [
        /* @__PURE__ */ jsx("input", {
          type: "checkbox",
          className: "mt-1 shrink-0",
          checked: financeForm.branchWhatsappEnabled && financeForm.branchWhatsappSharedEnabled,
          disabled: !financeForm.branchWhatsappEnabled,
          onChange: (e) => setFinanceForm((prev) => ({ ...prev, branchWhatsappSharedEnabled: e.target.checked }))
        }),
        /* @__PURE__ */ jsxs("span", { className: "text-sm text-slate-700 flex-1", children: [
          /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-900 block", children: "Use a single WhatsApp account for the whole branch" }),
          "Requires \"Use one WhatsApp account per branch\". When enabled, all Managers and Team Leads in a branch share one WhatsApp connection — they see the same QR code and linked account. Student messages are sent only from that student's branch WhatsApp, not from another team's number."
        ] })
      ] }) }),
      /* @__PURE__ */ jsx("div", { className: "flex justify-end w-full", children: /* @__PURE__ */ jsxs(Button, {
        type: "button",
        isLoading: isSavingChatSettings,
        onClick: async () => {
          setChatError("");
          setChatSuccess("");
          setIsSavingChatSettings(true);
          const result = await onSaveSystemData?.({
            adminChatEnabled: financeForm.adminChatEnabled,
            branchWhatsappEnabled: financeForm.branchWhatsappEnabled,
            branchWhatsappSharedEnabled: financeForm.branchWhatsappEnabled && financeForm.branchWhatsappSharedEnabled
          });
          setIsSavingChatSettings(false);
          if (!result?.ok) {
            setChatError(result?.error || "Failed to save messaging settings.");
            return;
          }
          setChatSuccess("Admin messaging settings saved.");
        },
        children: [
          /* @__PURE__ */ jsx(Save, { size: 14, className: "mr-1.5" }),
          "Save messaging settings"
        ]
      }) })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl shadow-sm p-5 space-y-4", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsx(Globe, { size: 18, className: "text-slate-600" }),
        /* @__PURE__ */ jsx("h3", { className: "text-base font-semibold text-slate-900", children: "Destination countries by branch" })
      ] }),
      /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Configure destination countries separately for each branch. When branch limiting is enabled, students and inquiry forms show the list for their selected office. When disabled, everyone sees the global default list." }),
      branchCountriesError ? /* @__PURE__ */ jsx("div", { className: "text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2", children: branchCountriesError }) : null,
      branchCountriesSuccess ? /* @__PURE__ */ jsx("div", { className: "text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2", children: branchCountriesSuccess }) : null,
      /* @__PURE__ */ jsx("div", { className: "w-full rounded-lg border border-gray-200 bg-slate-50/60 p-4", children: /* @__PURE__ */ jsxs("label", { className: "flex items-start gap-3 w-full cursor-pointer", children: [
        /* @__PURE__ */ jsx("input", {
          type: "checkbox",
          className: "mt-1 shrink-0",
          checked: financeForm.branchCountriesEnabled,
          onChange: (e) => setFinanceForm((prev) => ({ ...prev, branchCountriesEnabled: e.target.checked }))
        }),
        /* @__PURE__ */ jsxs("span", { className: "text-sm text-slate-700 flex-1", children: [
          /* @__PURE__ */ jsx("span", { className: "font-medium text-slate-900 block", children: "Limit countries by branch" }),
          "When enabled, each branch can offer its own destination countries. When disabled, all branches and forms use the global default list only."
        ] })
      ] }) }),
      /* @__PURE__ */ jsx("div", { className: "flex justify-end w-full", children: /* @__PURE__ */ jsxs(Button, {
        type: "button",
        isLoading: isSavingBranchCountriesSettings,
        onClick: async () => {
          setBranchCountriesError("");
          setBranchCountriesSuccess("");
          setIsSavingBranchCountriesSettings(true);
          const result = await onSaveSystemData?.({
            branchCountriesEnabled: financeForm.branchCountriesEnabled
          });
          setIsSavingBranchCountriesSettings(false);
          if (!result?.ok) {
            setBranchCountriesError(result?.error || "Failed to save branch country settings.");
            return;
          }
          setBranchCountriesSuccess("Branch country limiting settings saved.");
        },
        children: [
          /* @__PURE__ */ jsx(Save, { size: 14, className: "mr-1.5" }),
          "Save branch limiting"
        ]
      }) }),
      financeForm.branchCountriesEnabled && countryError ? /* @__PURE__ */ jsx("div", { className: "text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2", children: countryError }) : null,
      financeForm.branchCountriesEnabled && countrySuccess ? /* @__PURE__ */ jsx("div", { className: "text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2", children: countrySuccess }) : null,
      !financeForm.branchCountriesEnabled ? /* @__PURE__ */ jsx("div", { className: "text-xs text-slate-600 bg-slate-50 border border-gray-200 rounded-lg px-3 py-2 w-full", children: "Branch limiting is off. All forms use the global default countries section below." }) : !branchesReady ? /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-500", children: "Loading branches…" }) : branches.length === 0 ? /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-500", children: "No branches found. Add branches in Branch Analytics first." }) : /* @__PURE__ */ jsxs("div", { className: "space-y-4 w-full", children: [
        /* @__PURE__ */ jsxs("div", { className: "space-y-1.5", children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold uppercase tracking-wide text-slate-700", children: "Branch" }),
          /* @__PURE__ */ jsx("select", {
            className: "w-full px-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-md",
            value: selectedBranchId,
            onChange: (e) => setSelectedBranchId(e.target.value),
            children: branches.map((branch) => /* @__PURE__ */ jsx("option", { value: branch.id, children: branch.location || branch.id }, branch.id))
          })
        ] }),
        !countriesReady ? /* @__PURE__ */ jsx("p", { className: "text-sm text-slate-500", children: "Loading countries…" }) : countries.length === 0 ? /* @__PURE__ */ jsx("div", { className: "text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2", children: "Add countries in the Global default countries section below before assigning them to branches." }) : /* @__PURE__ */ jsxs("div", { className: "space-y-3", children: [
          /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Tick the destinations this branch offers. Only countries from the global list can be selected." }),
          /* @__PURE__ */ jsx("div", { className: "border border-gray-200 rounded-lg overflow-hidden max-h-72 overflow-y-auto p-2", children: /* @__PURE__ */ jsx("div", { className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2", children: countries.map((country) => /* @__PURE__ */ jsx("label", {
            className: "flex items-center gap-3 px-3 py-2.5 bg-slate-50/60 border border-gray-200 rounded-md hover:bg-slate-50 cursor-pointer",
            children: [
              /* @__PURE__ */ jsx("input", {
                type: "checkbox",
                className: "shrink-0",
                checked: isBranchCountrySelected(country),
                onChange: () => toggleBranchCountry(country)
              }),
              /* @__PURE__ */ jsx("span", { className: "text-sm text-slate-800 font-medium", children: country })
            ]
          }, country)) }) }),
          /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-3", children: [
            /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500", children: `${branchCountrySelection.length} of ${countries.length} countr${countries.length === 1 ? "y" : "ies"} selected.` }),
            /* @__PURE__ */ jsxs(Button, {
              type: "button",
              isLoading: isSavingBranchCountrySelection,
              onClick: async () => {
                setCountryError("");
                setCountrySuccess("");
                if (!selectedBranchId) {
                  setCountryError("Select a branch first.");
                  return;
                }
                setIsSavingBranchCountrySelection(true);
                const result = await updateBranchCountries(selectedBranchId, branchCountrySelection);
                setIsSavingBranchCountrySelection(false);
                if (!result.ok) {
                  setCountryError(result.error || "Failed to save branch countries.");
                  return;
                }
                setBranches((prev) => prev.map((branch) => branch.id === selectedBranchId ? { ...branch, countries: result.data.countries || [] } : branch));
                setCountrySuccess(`Countries saved for ${result.data.location || "branch"}.`);
              },
              children: [
                /* @__PURE__ */ jsx(Save, { size: 14, className: "mr-1.5" }),
                "Save countries"
              ]
            })
          ] })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl shadow-sm p-5 space-y-4", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsx(Globe, { size: 18, className: "text-slate-600" }),
        /* @__PURE__ */ jsx("h3", { className: "text-base font-semibold text-slate-900", children: "Global default countries" })
      ] }),
      /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Platform-wide destination list used when branch limiting is off, as a fallback when a branch has no custom list, and for Country Coordinator account setup." }),
      globalCountryError ? /* @__PURE__ */ jsx("div", { className: "text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2 max-w-xl", children: globalCountryError }) : null,
      globalCountrySuccess ? /* @__PURE__ */ jsx("div", { className: "text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2 max-w-xl", children: globalCountrySuccess }) : null,
      /* @__PURE__ */ jsxs("div", { className: "flex flex-col sm:flex-row gap-2 max-w-xl", children: [
        /* @__PURE__ */ jsx("input", {
          type: "text",
          className: "flex-1 px-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500",
          placeholder: "e.g. Ireland",
          value: newGlobalCountryName,
          onChange: (e) => setNewGlobalCountryName(e.target.value)
        }),
        /* @__PURE__ */ jsx(Button, {
          type: "button",
          isLoading: isSavingCountry,
          onClick: async () => {
            setGlobalCountryError("");
            setGlobalCountrySuccess("");
            const name = newGlobalCountryName.trim();
            if (!name) {
              setGlobalCountryError("Enter a country name.");
              return;
            }
            setIsSavingCountry(true);
            const result = await createCountry(name);
            setIsSavingCountry(false);
            if (!result.ok) {
              setGlobalCountryError(result.error || "Failed to add global country.");
              return;
            }
            setCountries(result.data);
            setNewGlobalCountryName("");
            setGlobalCountrySuccess("Global default country added.");
          },
          children: "Add country"
        })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: `${dt.embedded} max-w-xl`, children: [
      /* @__PURE__ */ jsxs("table", { className: dt.table, children: [
        /* @__PURE__ */ jsx("thead", { className: dt.head, children: /* @__PURE__ */ jsxs("tr", { children: [
          /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "Country" }),
          /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-right font-semibold", children: " " })
        ] }) }),
        /* @__PURE__ */ jsx("tbody", { className: dt.body, children: !countriesReady ? /* @__PURE__ */ jsx(TableSkeletonRows, { rows: 3, cols: 2, compact: true }) : countries.length === 0 ? /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", { colSpan: 2, className: dt.emptyRow, children: "No global countries loaded." }) }) : paginatedCountries.map((c) => /* @__PURE__ */ jsxs("tr", { className: dt.row, children: [
          /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5 text-slate-800 font-medium", children: c }),
          /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5 text-right", children: /* @__PURE__ */ jsx(Button, {
            type: "button",
            variant: "ghost",
            size: "sm",
            className: "text-rose-600 hover:text-rose-700 hover:bg-rose-50",
            isLoading: removingCountryName === `global:${c}`,
            onClick: async () => {
              setGlobalCountryError("");
              setGlobalCountrySuccess("");
              setRemovingCountryName(`global:${c}`);
              const result = await deleteCountry(c);
              setRemovingCountryName("");
              if (!result.ok) {
                setGlobalCountryError(result.error || "Failed to remove global country.");
                return;
              }
              setCountries(result.data);
              setGlobalCountrySuccess("Global default country removed.");
            },
            children: /* @__PURE__ */ jsx(Trash2, { size: 14 })
          }) })
        ] }, `global-${c}`)) })
      ] }),
      countriesReady && countries.length > 0 ? /* @__PURE__ */ jsx(DataTablePagination, {
        page: countryPage,
        pageSize: countryPageSize,
        totalRows: countryTotalRows,
        onPageChange: setCountryPage,
        onPageSizeChange: setCountryPageSize,
        rowLabel: "countries",
        className: "border-t-0 bg-white",
      }) : null
      ] }),
      /* @__PURE__ */ jsx("p", { className: "text-[11px] text-slate-500 max-w-xl", children: countriesReady ? `${countries.length} global countr${countries.length === 1 ? "y" : "ies"} in the list.` : "Loading countries…" })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl shadow-sm p-5 space-y-4", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
        /* @__PURE__ */ jsx(Landmark, { size: 18, className: "text-slate-600" }),
        /* @__PURE__ */ jsx("h3", { className: "text-base font-semibold text-slate-900", children: "Invoice payment accounts" })
      ] }),
      /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: "Bank details staff can attach when issuing invoices. Add multiple accounts (e.g. LKR, USD) and remove any that are no longer used." }),
      paymentAccountError ? /* @__PURE__ */ jsx("div", { className: "text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2", children: paymentAccountError }) : null,
      paymentAccountSuccess ? /* @__PURE__ */ jsx("div", { className: "text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2", children: paymentAccountSuccess }) : null,
      /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-1 md:grid-cols-2 gap-3 max-w-3xl", children: [
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold uppercase tracking-wide text-slate-700", children: "Label" }),
          /* @__PURE__ */ jsx("input", { type: "text", className: "mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-md", placeholder: "e.g. Main LKR account", value: newPaymentAccount.label, onChange: (e) => setNewPaymentAccount((p) => ({ ...p, label: e.target.value })) })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold uppercase tracking-wide text-slate-700", children: "Bank name" }),
          /* @__PURE__ */ jsx("input", { type: "text", className: "mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-md", value: newPaymentAccount.bankName, onChange: (e) => setNewPaymentAccount((p) => ({ ...p, bankName: e.target.value })) })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold uppercase tracking-wide text-slate-700", children: "Account name" }),
          /* @__PURE__ */ jsx("input", { type: "text", className: "mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-md", value: newPaymentAccount.accountName, onChange: (e) => setNewPaymentAccount((p) => ({ ...p, accountName: e.target.value })) })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold uppercase tracking-wide text-slate-700", children: "Account number" }),
          /* @__PURE__ */ jsx("input", { type: "text", className: "mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-md", value: newPaymentAccount.accountNumber, onChange: (e) => setNewPaymentAccount((p) => ({ ...p, accountNumber: e.target.value })) })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold uppercase tracking-wide text-slate-700", children: "Branch (optional)" }),
          /* @__PURE__ */ jsx("input", { type: "text", className: "mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-md", value: newPaymentAccount.branch, onChange: (e) => setNewPaymentAccount((p) => ({ ...p, branch: e.target.value })) })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold uppercase tracking-wide text-slate-700", children: "Currency" }),
          /* @__PURE__ */ jsxs("select", { className: "mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-md", value: newPaymentAccount.currency, onChange: (e) => setNewPaymentAccount((p) => ({ ...p, currency: e.target.value })), children: [
            /* @__PURE__ */ jsx("option", { value: "LKR", children: "LKR" }),
            /* @__PURE__ */ jsx("option", { value: "USD", children: "USD" }),
            /* @__PURE__ */ jsx("option", { value: "GBP", children: "GBP" }),
            /* @__PURE__ */ jsx("option", { value: "AUD", children: "AUD" }),
            /* @__PURE__ */ jsx("option", { value: "CAD", children: "CAD" })
          ] })
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "md:col-span-2", children: [
          /* @__PURE__ */ jsx("label", { className: "text-xs font-semibold uppercase tracking-wide text-slate-700", children: "Notes (optional)" }),
          /* @__PURE__ */ jsx("input", { type: "text", className: "mt-1 w-full px-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-md", placeholder: "SWIFT, reference text, etc.", value: newPaymentAccount.notes, onChange: (e) => setNewPaymentAccount((p) => ({ ...p, notes: e.target.value })) })
        ] })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "flex justify-end max-w-3xl", children: /* @__PURE__ */ jsx(Button, {
        type: "button",
        isLoading: isSavingPaymentAccount,
        onClick: async () => {
          setPaymentAccountError("");
          setPaymentAccountSuccess("");
          const label = newPaymentAccount.label.trim();
          const bankName = newPaymentAccount.bankName.trim();
          const accountName = newPaymentAccount.accountName.trim();
          const accountNumber = newPaymentAccount.accountNumber.trim();
          if (!label || !bankName || !accountName || !accountNumber) {
            setPaymentAccountError("Label, bank name, account name, and account number are required.");
            return;
          }
          setIsSavingPaymentAccount(true);
          const result = await createPaymentAccount({
            label,
            bankName,
            accountName,
            accountNumber,
            branch: newPaymentAccount.branch.trim(),
            currency: newPaymentAccount.currency,
            notes: newPaymentAccount.notes.trim()
          });
          setIsSavingPaymentAccount(false);
          if (!result.ok) {
            setPaymentAccountError(result.error || "Failed to add payment account.");
            return;
          }
          setLocalPaymentAccounts(result.data);
          onPaymentAccountsChange?.(result.data);
          setNewPaymentAccount({ label: "", bankName: "", accountName: "", accountNumber: "", branch: "", currency: "LKR", notes: "" });
          setPaymentAccountSuccess("Payment account added.");
        },
        children: "Add payment account"
      }) }),
      /* @__PURE__ */ jsxs("div", { className: `${dt.embedded} max-w-3xl`, children: [
      /* @__PURE__ */ jsxs("table", { className: dt.table, children: [
        /* @__PURE__ */ jsx("thead", { className: dt.head, children: /* @__PURE__ */ jsxs("tr", { children: [
          /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "Label" }),
          /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "Bank / Account" }),
          /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-right font-semibold", children: " " })
        ] }) }),
        /* @__PURE__ */ jsx("tbody", { className: dt.body, children: !paymentAccountsReady ? /* @__PURE__ */ jsx(TableSkeletonRows, { rows: 3, cols: 3, compact: true }) : localPaymentAccounts.length === 0 ? /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", { colSpan: 3, className: dt.emptyRow, children: "No payment accounts yet. Add one above for invoice creators to select." }) }) : paginatedPaymentAccounts.map((acct) => /* @__PURE__ */ jsxs("tr", { className: dt.row, children: [
          /* @__PURE__ */ jsxs("td", { className: "px-3 py-2.5 text-slate-800 font-medium", children: [
            acct.label,
            /* @__PURE__ */ jsxs("div", { className: "text-xs text-slate-500 font-normal", children: [acct.currency || "LKR"] })
          ] }),
          /* @__PURE__ */ jsxs("td", { className: "px-3 py-2.5 text-slate-600 text-xs", children: [
            acct.bankName,
            " · ",
            acct.accountName,
            /* @__PURE__ */ jsx("div", { className: "font-mono text-slate-800 mt-0.5", children: acct.accountNumber })
          ] }),
          /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5 text-right", children: /* @__PURE__ */ jsx(Button, {
            type: "button",
            variant: "ghost",
            size: "sm",
            className: "text-rose-600 hover:text-rose-700 hover:bg-rose-50",
            isLoading: removingPaymentAccountId === acct.id,
            onClick: async () => {
              setPaymentAccountError("");
              setPaymentAccountSuccess("");
              setRemovingPaymentAccountId(acct.id);
              const result = await deletePaymentAccount(acct.id);
              setRemovingPaymentAccountId("");
              if (!result.ok) {
                setPaymentAccountError(result.error || "Failed to remove account.");
                return;
              }
              setLocalPaymentAccounts(result.data);
              onPaymentAccountsChange?.(result.data);
              setPaymentAccountSuccess("Payment account removed.");
            },
            children: /* @__PURE__ */ jsx(Trash2, { size: 14 })
          }) })
        ] }, acct.id)) })
      ] }),
      paymentAccountsReady && localPaymentAccounts.length > 0 ? /* @__PURE__ */ jsx(DataTablePagination, {
        page: paymentPage,
        pageSize: paymentPageSize,
        totalRows: paymentTotalRows,
        onPageChange: setPaymentPage,
        onPageSizeChange: setPaymentPageSize,
        rowLabel: "accounts",
        className: "border-t-0 bg-white",
      }) : null
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl shadow-sm p-5 space-y-4", children: [
      /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between", children: [
        /* @__PURE__ */ jsxs("div", { className: "space-y-1", children: [
          /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ jsx(Archive, { size: 18, className: "text-slate-600" }),
            /* @__PURE__ */ jsx("h3", { className: "text-base font-semibold text-slate-900", children: "Backup" })
          ] }),
          /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500 max-w-2xl", children: "Create a zip of the server data folder, except WhatsApp connection files. Backups are saved on the server with the date and time, and can be downloaded or deleted." })
        ] }),
        /* @__PURE__ */ jsx(Button, {
          type: "button",
          isLoading: backupRunning,
          disabled: backupRunning,
          onClick: async () => {
            setBackupError("");
            setBackupSuccess("");
            const result = await createBackup();
            if (result.job) setBackupJob(result.job);
            if (!result.ok) {
              setBackupError(result.error || "Failed to start backup.");
            }
          },
          children: "Backup now"
        })
      ] }),
      backupError ? /* @__PURE__ */ jsx("div", { className: "text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2", children: backupError }) : null,
      backupSuccess ? /* @__PURE__ */ jsx("div", { className: "text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2", children: backupSuccess }) : null,
      backupRunning ? /* @__PURE__ */ jsxs("div", { className: "max-w-3xl space-y-2", children: [
        /* @__PURE__ */ jsx("div", { className: "h-2 overflow-hidden rounded-full bg-slate-100", children: /* @__PURE__ */ jsx("div", { className: `h-full bg-slate-900 transition-all duration-500 ${(backupJob?.percent || 0) > 0 ? "" : "w-1/3 animate-pulse"}`, style: (backupJob?.percent || 0) > 0 ? { width: `${Math.max(backupJob.percent, 2)}%` } : undefined }) }),
        /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-600", children: (() => {
          const elapsed = formatElapsed(backupJob?.startedAt, backupClock);
          const size = backupJob?.totalBytes ? formatBackupSize(backupJob.totalBytes) : "";
          const etaSeconds = estimateEtaSeconds(backupJob, backupClock);
          if (backupJob?.status === "preparing") return `Counting files…${elapsed ? ` · ${elapsed}` : ""}`;
          if (etaSeconds == null) return `Estimating time remaining…${elapsed ? ` · ${elapsed}` : ""}${size ? ` · ${size}` : ""}`;
          return `${formatEta(etaSeconds)} · ${backupJob?.percent || 0}%${elapsed ? ` · ${elapsed}` : ""}`;
        })() })
      ] }) : backupJob?.status === "failed" ? null : backupJob?.status === "completed" && backupJob.completedAt ? /* @__PURE__ */ jsx("p", { className: "text-xs text-emerald-700", children: `Completed ${formatBackupWhen(backupJob.completedAt)}` }) : backups[0]?.createdAt ? /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: `Completed ${formatBackupWhen(backups[0].createdAt)}` }) : null,
      /* @__PURE__ */ jsxs("div", { className: `${dt.embedded} max-w-3xl`, children: [
        /* @__PURE__ */ jsxs("table", { className: dt.table, children: [
          /* @__PURE__ */ jsx("thead", { className: dt.head, children: /* @__PURE__ */ jsxs("tr", { children: [
            /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "File" }),
            /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "Completed" }),
            /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-left font-semibold", children: "Size" }),
            /* @__PURE__ */ jsx("th", { className: "px-3 py-2.5 text-right font-semibold", children: " " })
          ] }) }),
          /* @__PURE__ */ jsx("tbody", { className: dt.body, children: !backupsReady ? /* @__PURE__ */ jsx(TableSkeletonRows, { rows: 3, cols: 4, compact: true }) : backups.length === 0 ? /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", { colSpan: 4, className: dt.emptyRow, children: "No backups yet. Use Backup now to create one." }) }) : paginatedBackups.map((backup) => /* @__PURE__ */ jsxs("tr", { className: dt.row, children: [
            /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5 text-slate-800 font-medium break-all", children: backup.name }),
            /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5 text-slate-600 whitespace-nowrap", children: formatBackupWhen(backup.createdAt) }),
            /* @__PURE__ */ jsx("td", { className: "px-3 py-2.5 text-slate-600 whitespace-nowrap", children: formatBackupSize(backup.sizeBytes) }),
            /* @__PURE__ */ jsxs("td", { className: "px-3 py-2.5 text-right whitespace-nowrap", children: [
              /* @__PURE__ */ jsx(Button, {
                type: "button",
                variant: "secondary",
                size: "sm",
                className: "mr-2",
                isLoading: downloadingBackupName === backup.name,
                onClick: async () => {
                  setBackupError("");
                  setBackupSuccess("");
                  setDownloadingBackupName(backup.name);
                  const result = await downloadBackup(backup.name, backup.sizeBytes);
                  setDownloadingBackupName("");
                  if (!result.ok) {
                    setBackupError(result.error || "Failed to download backup.");
                  }
                },
                children: /* @__PURE__ */ jsxs("span", { className: "inline-flex items-center gap-1.5", children: [
                  /* @__PURE__ */ jsx(Download, { size: 14 }),
                  "Download"
                ] })
              }),
              /* @__PURE__ */ jsx(Button, {
                type: "button",
                variant: "ghost",
                size: "sm",
                className: "text-rose-600 hover:text-rose-700 hover:bg-rose-50",
                isLoading: deletingBackupName === backup.name,
                onClick: async () => {
                  const when = formatBackupWhen(backup.createdAt);
                  const confirmed = window.confirm(`Delete backup ${backup.name}${when ? ` from ${when}` : ""}? This cannot be undone.`);
                  if (!confirmed) return;
                  setBackupError("");
                  setBackupSuccess("");
                  setDeletingBackupName(backup.name);
                  const result = await deleteBackup(backup.name);
                  setDeletingBackupName("");
                  if (!result.ok) {
                    setBackupError(result.error || "Failed to delete backup.");
                    return;
                  }
                  setBackups(result.data);
                  setBackupSuccess("Backup deleted.");
                },
                children: /* @__PURE__ */ jsxs("span", { className: "inline-flex items-center gap-1.5", children: [
                  /* @__PURE__ */ jsx(Trash2, { size: 14 }),
                  "Delete"
                ] })
              })
            ] })
          ] }, backup.name)) })
        ] }),
        backupsReady && backups.length > 0 ? /* @__PURE__ */ jsx(DataTablePagination, {
          page: backupPage,
          pageSize: backupPageSize,
          totalRows: backupTotalRows,
          onPageChange: setBackupPage,
          onPageSizeChange: setBackupPageSize,
          rowLabel: "backups",
          className: "border-t-0 bg-white",
        }) : null
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "bg-white border border-gray-200 rounded-xl shadow-sm p-5 space-y-4", children: [
      /* @__PURE__ */ jsxs("div", { className: "space-y-1", children: [
        /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ jsx(Upload, { size: 18, className: "text-slate-600" }),
          /* @__PURE__ */ jsx("h3", { className: "text-base font-semibold text-slate-900", children: "Restore" })
        ] }),
        /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500 max-w-2xl", children: "Upload a backup zip up to 64 GB, including backups larger than 6 GB. After you confirm, JSON files on the server are replaced with the JSON files from that zip. Other files, including WhatsApp connection files, are left unchanged." })
      ] }),
      restoreError ? /* @__PURE__ */ jsx("div", { className: "text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2", children: restoreError }) : null,
      restoreSuccess ? /* @__PURE__ */ jsx("div", { className: "text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2", children: restoreSuccess }) : null,
      /* @__PURE__ */ jsxs("div", { className: "flex flex-col gap-3 sm:flex-row sm:items-center max-w-3xl", children: [
        /* @__PURE__ */ jsx("input", {
          ref: restoreInputRef,
          type: "file",
          accept: ".zip,application/zip",
          disabled: isRestoring || backupRunning,
          className: "block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-800 hover:file:bg-slate-200",
          onChange: (event) => {
            setRestoreError("");
            setRestoreSuccess("");
            if (!isRestoring) setRestoreProgress(null);
            setRestoreFile(event.target.files?.[0] || null);
          }
        }),
        /* @__PURE__ */ jsx(Button, {
          type: "button",
          variant: "danger",
          isLoading: isRestoring,
          disabled: isRestoring || backupRunning || !restoreFile,
          onClick: async () => {
            const file = restoreFile;
            if (!file) {
              setRestoreError("Choose a backup zip file.");
              return;
            }
            if (!String(file.name || "").toLowerCase().endsWith(".zip")) {
              setRestoreError("Choose a .zip backup file.");
              return;
            }
            const confirmed = window.confirm(`Replace the current JSON data files with the JSON files from "${file.name}"?\n\nThis overwrites students, invoices, settings, and other JSON data on the server. Other files stay as they are. This cannot be undone.`);
            if (!confirmed) return;
            setRestoreError("");
            setRestoreSuccess("");
            setRestoreProgress(emptyRestoreProgress(file.size));
            setIsRestoring(true);
            const result = await restoreBackup(file, (event) => {
              setRestoreProgress((prev) => applyRestoreProgress(prev, event));
            });
            if (!result.ok) {
              setIsRestoring(false);
              setRestoreProgress((prev) => prev?.failedStep ? prev : { ...(prev || emptyRestoreProgress(file.size)), failedStep: prev?.activeStep || "upload" });
              setRestoreError(result.error || "Failed to restore backup.");
              return;
            }
            const count = result.count || 0;
            setRestoreSuccess(`Restored ${count} JSON file${count === 1 ? "" : "s"}. Reloading…`);
            window.setTimeout(() => window.location.reload(), 1400);
          },
          children: "Restore JSON files"
        })
      ] }),
      restoreFile ? /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-500", children: `${restoreFile.name} · ${formatBackupSize(restoreFile.size)}` }) : null,
      restoreProgress ? /* @__PURE__ */ jsxs("div", { className: "max-w-3xl space-y-3", children: [
        /* @__PURE__ */ jsx("div", { className: "h-2 overflow-hidden rounded-full bg-slate-100", children: /* @__PURE__ */ jsx("div", { className: `h-full transition-all duration-300 ${restoreProgress.failedStep ? "bg-rose-500" : restoreProgress.done ? "bg-emerald-600" : "bg-slate-900"} ${restoreBarPercent(restoreProgress) == null ? "w-1/3 animate-pulse" : ""}`, style: restoreBarPercent(restoreProgress) == null ? undefined : { width: `${restoreBarPercent(restoreProgress)}%` } }) }),
        restoreProgressDetail(restoreProgress) ? /* @__PURE__ */ jsx("p", { className: "text-xs text-slate-600", children: restoreProgressDetail(restoreProgress) }) : null,
        /* @__PURE__ */ jsx("ol", { className: "space-y-1.5", children: RESTORE_STEP_ORDER.map((id) => {
          const status = restoreStepStatus(restoreProgress, id);
          return /* @__PURE__ */ jsxs("li", { className: `flex items-center gap-2 text-xs ${status === "pending" ? "text-slate-400" : status === "error" ? "text-rose-700" : "text-slate-700"}`, children: [
            /* @__PURE__ */ jsx("span", { className: "flex h-4 w-4 shrink-0 items-center justify-center", children: status === "done" ? /* @__PURE__ */ jsx(Check, { size: 14, className: "text-emerald-600" }) : status === "active" ? /* @__PURE__ */ jsx(Loader2, { size: 14, className: "animate-spin text-slate-700" }) : status === "error" ? /* @__PURE__ */ jsx("span", { className: "h-2.5 w-2.5 rounded-full bg-rose-500" }) : /* @__PURE__ */ jsx("span", { className: "h-2.5 w-2.5 rounded-full border border-slate-300" }) }),
            /* @__PURE__ */ jsx("span", { className: status === "active" ? "font-medium text-slate-900" : "", children: RESTORE_STEP_LABELS[id] })
          ] }, id);
        }) })
      ] }) : null
    ] })
  ] });
};

export { AdminSettings };
