import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import axios from "axios";
import { api } from "../api/client";
import { AppIcon } from "../components/ui/AppIcon";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { InputField } from "../components/ui/FormField";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import type { Seller, LinkedAccountOnboardingStatus } from "../types";

type ApprovalStatus = "pending" | "approved" | "rejected" | "suspended";
type ApprovalStatusFilter = "all" | ApprovalStatus;
type SortBy = "latest" | "oldest" | "business" | "expiring_soon";
type AdminTab = "sellers" | "subscriptions" | "offers" | "revenue" | "leads";

type RegistrationLead = { _id: string; email: string; phone: string; createdAt: string };
type BookedAppointment = {
  _id: string;
  name: string;
  email: string;
  phone: string;
  preferredDate?: string;
  preferredTime?: string;
  status?: string;
  notes?: string;
  createdAt: string;
};

type PlanFilter = "all" | "TRIAL" | "STARTER" | "GROWTH" | "BUSINESS" | "NONE";
type SubscriptionStatusFilter = "all" | "ACTIVE" | "EXPIRED" | "PENDING" | "NONE";
type AddonFilter = "all" | "active" | "inactive";

const ADMIN_TOKEN_KEY = "zensos_admin_token";

function statusBadge(status: ApprovalStatus) {
  if (status === "approved") return "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
  if (status === "rejected") return "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
  if (status === "suspended") return "bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700";
  return "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
}

function planBadgeClass(plan?: string) {
  const p = (plan || "").toUpperCase();
  if (p === "BUSINESS") return "bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800";
  if (p === "GROWTH") return "bg-teal-100 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800";
  if (p === "STARTER") return "bg-sky-100 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800";
  if (p === "TRIAL") return "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
  return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700";
}

function subscriptionStatusBadgeClass(status?: string) {
  const s = (status || "").toUpperCase();
  if (s === "ACTIVE") return "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
  if (s === "EXPIRED" || s === "CANCELLED") return "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
  if (s === "PENDING" || s === "PAYMENT_PENDING") return "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
  return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700";
}

function addonStatusBadgeClass(status?: string) {
  const s = (status || "").toUpperCase();
  if (s === "ACTIVE") return "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
  if (s === "PAYMENT_PENDING") return "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
  if (s === "EXPIRED" || s === "CANCELLED") return "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
  return "bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700";
}

function offerStatusBadgeClass(status?: string) {
  const s = status || "pending_assets";
  if (s === "completed") return "bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-700";
  if (s === "ad_running") return "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700";
  if (s === "reels_published") return "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700";
  if (s === "in_production") return "bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-700";
  if (s === "assets_submitted") return "bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-700";
  return "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700";
}

function offerStatusLabel(status?: string) {
  const s = status || "pending_assets";
  if (s === "completed") return "Completed";
  if (s === "ad_running") return "Meta Ad Running";
  if (s === "reels_published") return "Reels Published";
  if (s === "in_production") return "In Production";
  if (s === "assets_submitted") return "Assets Submitted";
  return "Pending Assets";
}

function getSellerSubscriptionMeta(seller: Seller) {
  const now = new Date();
  const plan = (seller.currentPlan || "NONE").toUpperCase();
  const rawStatus = (seller.subscriptionStatus || "NONE").toUpperCase();

  // Expiry date resolution
  let endDate: Date | null = null;
  if (seller.subscriptionEndDate) {
    endDate = new Date(seller.subscriptionEndDate);
  } else if (seller.trialEndDate) {
    endDate = new Date(seller.trialEndDate);
  }

  let remainingDays: number | null = null;
  let isExpired = false;
  let isExpiringSoon = false;
  let progressPercent = 0;

  if (endDate && !isNaN(endDate.getTime())) {
    const diffTime = endDate.getTime() - now.getTime();
    remainingDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    isExpired = remainingDays <= 0;
    isExpiringSoon = remainingDays > 0 && remainingDays <= 5;
    const totalDays = plan === "TRIAL" ? 15 : 30;
    progressPercent = Math.min(100, Math.max(0, 100 - (Math.max(0, remainingDays) / totalDays) * 100));
  }

  // Effective status calculation
  let effectiveStatus = rawStatus;
  if (rawStatus === "NONE" && plan === "TRIAL") {
    effectiveStatus = isExpired ? "EXPIRED" : "ACTIVE";
  } else if (isExpired && rawStatus === "ACTIVE") {
    effectiveStatus = "EXPIRED";
  }

  // Addon info
  const addonStatus = (seller.deliveryAddonStatus || "NOT_ACTIVE").toUpperCase();
  let addonEndDate: Date | null = null;
  let addonRemainingDays: number | null = null;
  let isAddonExpired = false;
  let isAddonActive = addonStatus === "ACTIVE";

  if (seller.deliveryAddonExpiresAt) {
    addonEndDate = new Date(seller.deliveryAddonExpiresAt);
    if (!isNaN(addonEndDate.getTime())) {
      const addonDiff = addonEndDate.getTime() - now.getTime();
      addonRemainingDays = Math.ceil(addonDiff / (1000 * 60 * 60 * 24));
      isAddonExpired = addonRemainingDays <= 0;
      if (isAddonExpired && addonStatus === "ACTIVE") {
        isAddonActive = false;
      }
    }
  }

  return {
    plan,
    status: effectiveStatus,
    endDate,
    remainingDays,
    isExpired,
    isExpiringSoon,
    progressPercent,
    addonStatus,
    addonEndDate,
    addonRemainingDays,
    isAddonActive,
    isAddonExpired,
    pickupLocation: seller.shiprocketPickupLocation || "",
    courierPreference: seller.courierPreference || "BEST_AVAILABLE",
  };
}

function displayValue(value?: string | null) {
  const trimmed = String(value || "").trim();
  return trimmed || "Not added";
}

function formatPaymentMode(mode?: Seller["paymentMode"]) {
  if (mode === "cod_only") return "COD only";
  if (mode === "both") return "Prepaid + COD";
  if (mode === "prepaid_only") return "Prepaid only";
  return "";
}

function formatDeliveryMode(mode?: Seller["deliveryMode"]) {
  if (mode === "flat_rate") return "Flat delivery charge";
  if (mode === "always_free") return "Always free delivery";
  return "";
}

function formatLinkedAccountStatus(status?: LinkedAccountOnboardingStatus) {
  if (!status) return "Not started";
  return status.replace(/_/g, " ");
}

function linkedAccountStatusBadge(status?: LinkedAccountOnboardingStatus) {
  if (status === "payout_enabled") return "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
  if (status === "linked_account_failed" || status === "kyc_incomplete") return "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
  if (status === "linked_account_pending" || status === "linked_account_created" || status === "pending_approval") return "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
  return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
}

function DetailCell({ label, value }: { label: string; value?: string | null }) {
  const text = displayValue(value);
  const isMissing = text === "Not added";
  return (
    <div className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900/50">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p
        className={`mt-1 break-words text-sm font-semibold ${
          isMissing ? "text-slate-400 dark:text-slate-500" : "text-slate-800 dark:text-slate-100"
        }`}
      >
        {text}
      </p>
    </div>
  );
}

function SectionCard({
  title,
  eyebrow,
  icon,
  children,
  className = "",
}: {
  title: string;
  eyebrow?: string;
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <article
      className={`rounded-2xl border border-white/70 bg-white/90 p-4 shadow-card sm:rounded-3xl sm:p-5 dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900 ${className}`}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          {eyebrow ? (
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-600 dark:text-teal-300">
              {eyebrow}
            </p>
          ) : null}
          <h4 className="font-heading text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 mt-0.5">
            {icon}
            {title}
          </h4>
        </div>
      </div>
      {children}
    </article>
  );
}

function kycStatusBadgeClass(kyc?: Seller["kycStatus"]) {
  if (kyc === "verified") return "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
  if (kyc === "rejected") return "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
  return "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
}

function ReviewStatusPill({
  label,
  value,
  badgeClass,
  compact = false,
}: {
  label: string;
  value: string;
  badgeClass: string;
  compact?: boolean;
}) {
  return (
    <div
      className={`shrink-0 rounded-xl border border-slate-200/80 bg-white/90 dark:border-slate-700 dark:bg-slate-900/60 ${
        compact ? "min-w-[132px] snap-start px-2.5 py-2" : "min-w-0 flex-1 px-3 py-2"
      }`}
    >
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
      <p
        className={`mt-1 inline-flex max-w-full rounded-full border px-2 py-0.5 font-semibold capitalize ${badgeClass} ${
          compact ? "text-[10px]" : "truncate text-xs"
        }`}
      >
        {value}
      </p>
    </div>
  );
}

type SellerActionKey = "kyc-verify" | "kyc-reject" | "approve" | "reject" | "pending" | "retry-linked" | "send-email";

function ReviewActionButton({
  label,
  description,
  icon,
  variant,
  onClick,
  disabled,
  loading,
  compact = false,
  className = "",
}: {
  label: string;
  description?: string;
  icon: ReactNode;
  variant: "success" | "danger" | "secondary";
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const tone =
    variant === "success"
      ? "border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200 dark:hover:bg-teal-950/70"
      : variant === "danger"
        ? "border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200 dark:hover:bg-rose-950/70"
        : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className={`flex w-full flex-col items-center justify-start text-center transition disabled:cursor-not-allowed disabled:opacity-50 ${tone} ${
        compact
          ? "gap-1.5 rounded-xl border px-2 py-2.5"
          : "gap-3 rounded-2xl border px-3.5 py-4"
      } ${className}`}
    >
      <span
        className={`flex shrink-0 items-center justify-center rounded-xl bg-white/80 shadow-sm dark:bg-slate-950/50 ${
          compact ? "h-8 w-8" : "h-9 w-9"
        }`}
      >
        {loading ? (
          <span className="inline-flex h-4 w-4 animate-spin text-current">
            <AppIcon name="refresh" className="text-[14px]" />
          </span>
        ) : (
          icon
        )}
      </span>
      <span className="min-w-0 w-full mt-1">
        <span className={`block font-bold leading-tight ${compact ? "text-[11px]" : "text-sm"}`}>{label}</span>
        {description ? (
          <span className={`mt-1 block font-medium opacity-80 leading-snug ${compact ? "text-[9px]" : "text-xs"}`}>
            {description}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function SellerReviewActions({
  seller,
  actionLoading,
  compact = false,
  onVerifyKyc,
  onRejectKyc,
  onApprove,
  onReject,
  onPending,
  onRetryLinkedAccount,
}: {
  seller: Seller;
  actionLoading: SellerActionKey | null;
  compact?: boolean;
  onVerifyKyc: () => void;
  onRejectKyc: () => void;
  onApprove: () => void;
  onReject: () => void;
  onPending: () => void;
  onRetryLinkedAccount: () => void;
}) {
  const approval = (seller.approvalStatus || "pending") as ApprovalStatus;
  const kyc = seller.kycStatus || "incomplete";
  const pan = seller.panVerificationStatus || "unsubmitted";
  const isKycVerified = kyc === "verified" && pan === "verified";
  const isKycRejected = kyc === "rejected" || pan === "rejected";
  const busy = (key: SellerActionKey) => actionLoading === key;
  const linkedAccountLabel = formatLinkedAccountStatus(seller.linkedAccountOnboardingStatus);

  const statusPills = (
    <>
      <ReviewStatusPill label="Approval" value={approval} badgeClass={statusBadge(approval)} compact={compact} />
      <ReviewStatusPill label="KYC" value={kyc} badgeClass={kycStatusBadgeClass(kyc)} compact={compact} />
      <ReviewStatusPill
        label="PAN"
        value={pan}
        badgeClass={kycStatusBadgeClass(pan === "verified" ? "verified" : pan === "rejected" ? "rejected" : "incomplete")}
        compact={compact}
      />
      <ReviewStatusPill
        label="Linked acct"
        value={linkedAccountLabel}
        badgeClass={linkedAccountStatusBadge(seller.linkedAccountOnboardingStatus)}
        compact={compact}
      />
    </>
  );

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {compact ? (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 snap-x snap-mandatory">{statusPills}</div>
      ) : (
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{statusPills}</div>
      )}

      <div className={`grid gap-3 ${compact ? "" : "gap-4 lg:grid-cols-2"}`}>
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-2.5 sm:p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
          <div className={`mb-2.5 gap-2 ${compact ? "space-y-2" : "mb-3 flex items-start justify-between"}`}>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 sm:text-xs">
                Step 1 · KYC review
              </p>
              {!compact ? (
                <p className="mt-0.5 text-xs text-amber-700/90 dark:text-amber-200/80">
                  Verify documents before approving the store.
                </p>
              ) : null}
            </div>
            <span
              className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${kycStatusBadgeClass(kyc)}`}
            >
              {isKycVerified ? "Done" : isKycRejected ? "Rejected" : "Pending"}
            </span>
          </div>
          <div className={`grid gap-2 ${compact ? "grid-cols-2" : "sm:grid-cols-2"}`}>
            <ReviewActionButton
              label="Verify KYC"
              description="Mark PAN and identity checks as verified"
              icon={<AppIcon name="check" className="text-[22px] text-teal-600" />}
              variant="success"
              onClick={onVerifyKyc}
              disabled={isKycVerified}
              loading={busy("kyc-verify")}
              compact={compact}
            />
            <ReviewActionButton
              label="Reject KYC"
              description="Send seller back to fix documents"
              icon={<AppIcon name="inactive" className="text-[22px] text-rose-600" />}
              variant="danger"
              onClick={onRejectKyc}
              disabled={isKycRejected}
              loading={busy("kyc-reject")}
              compact={compact}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-teal-200/80 bg-teal-50/40 p-2.5 sm:p-3 dark:border-teal-900/50 dark:bg-teal-950/20">
          <div className={`gap-2 ${compact ? "mb-2.5 space-y-2" : "mb-3 flex items-start justify-between"}`}>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300 sm:text-xs">
                Step 2 · Store decision
              </p>
              {!compact ? (
                <p className="mt-0.5 text-xs text-teal-700/90 dark:text-teal-200/80">
                  Approve to publish the seller store, or reject the application.
                </p>
              ) : null}
            </div>
            <span
              className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase capitalize ${statusBadge(approval)}`}
            >
              {approval}
            </span>
          </div>
          <div className="grid gap-2">
            <div className="grid grid-cols-3 gap-2">
              <ReviewActionButton
                label="Approve store"
                description="Allow seller to go live"
                icon={<AppIcon name="active" className="text-[22px] text-teal-600" />}
                variant="success"
                onClick={onApprove}
                disabled={approval === "approved"}
                loading={busy("approve")}
                compact={compact}
              />
              <ReviewActionButton
                label="Pending"
                description="Return to queue"
                icon={<AppIcon name="pending" className="text-[22px] text-slate-600" />}
                variant="secondary"
                onClick={onPending}
                disabled={approval === "pending"}
                loading={busy("pending")}
                compact={compact}
              />
              <ReviewActionButton
                label="Reject"
                description="Decline registration"
                icon={<AppIcon name="inactive" className="text-[22px] text-rose-600" />}
                variant="danger"
                onClick={onReject}
                disabled={approval === "rejected"}
                loading={busy("reject")}
                compact={compact}
              />
            </div>
          </div>
        </div>
      </div>

      {seller.approvalStatus === "approved" ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-3 dark:border-slate-700 dark:bg-slate-900/50">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 sm:text-xs">Razorpay setup</p>
          {!compact ? (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Retry linked account provisioning if Route onboarding failed.
            </p>
          ) : null}
          <div className={compact ? "mt-2" : "mt-3"}>
            <ReviewActionButton
              label={compact ? "Retry account" : "Retry linked account"}
              description="Re-trigger Razorpay Route onboarding"
              icon={<AppIcon name="refresh" className="text-[22px] text-slate-600" />}
              variant="secondary"
              onClick={onRetryLinkedAccount}
              loading={busy("retry-linked")}
              compact={compact}
              className={compact ? "" : "max-w-md"}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SellerReviewActionHandlers({
  seller,
  actionLoading,
  compact,
  confirmSellerAction,
  updateKycStatus,
  updateApproval,
  retryLinkedAccount,
}: {
  seller: Seller;
  actionLoading: SellerActionKey | null;
  compact?: boolean;
  confirmSellerAction: (message: string) => boolean;
  updateKycStatus: (
    sellerId: string,
    panVerificationStatus: Seller["panVerificationStatus"],
    kycStatus: Seller["kycStatus"],
    actionKey: SellerActionKey
  ) => Promise<void>;
  updateApproval: (sellerId: string, nextStatus: ApprovalStatus, actionKey: SellerActionKey) => Promise<void>;
  retryLinkedAccount: (sellerId: string) => Promise<void>;
}) {
  return (
    <SellerReviewActions
      seller={seller}
      actionLoading={actionLoading}
      compact={compact}
      onVerifyKyc={() => {
        if (!confirmSellerAction("Mark this seller's KYC and PAN as verified?")) return;
        void updateKycStatus(seller._id, "verified", "verified", "kyc-verify");
      }}
      onRejectKyc={() => {
        if (!confirmSellerAction("Reject this seller's KYC? They will need to resubmit documents.")) return;
        void updateKycStatus(seller._id, "rejected", "rejected", "kyc-reject");
      }}
      onApprove={() => {
        if (!confirmSellerAction("Approve this seller and allow their store to go live?")) return;
        void updateApproval(seller._id, "approved", "approve");
      }}
      onReject={() => {
        if (!confirmSellerAction("Reject this seller application?")) return;
        void updateApproval(seller._id, "rejected", "reject");
      }}
      onPending={() => {
        void updateApproval(seller._id, "pending", "pending");
      }}
      onRetryLinkedAccount={() => {
        void retryLinkedAccount(seller._id);
      }}
    />
  );
}

function DocumentPreview({
  label,
  hint,
  url,
  token,
}: {
  label: string;
  hint: string;
  url?: string;
  token?: string;
}) {
  const trimmed = String(url || "").trim();
  const [viewUrl, setViewUrl] = useState(trimmed);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!trimmed) {
      setViewUrl("");
      return;
    }
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      setViewUrl(trimmed);
      return;
    }
    setLoading(true);
    api.get<{ viewUrl: string }>(
      `/upload/kyc-view-url?key=${encodeURIComponent(trimmed)}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : undefined }
    )
      .then((res) => {
        if (res.data?.viewUrl) {
          setViewUrl(res.data.viewUrl);
        }
      })
      .catch((err) => console.error("Failed to load KYC document link:", err))
      .finally(() => setLoading(false));
  }, [trimmed, token]);

  return (
    <div className="space-y-2 rounded-2xl border border-slate-100 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/40">
      <div>
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{label}</p>
        <p className="text-xs text-slate-400">{hint}</p>
      </div>
      {loading ? (
        <div className="flex h-48 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-500">
          Loading secure preview...
        </div>
      ) : viewUrl ? (
        <a href={viewUrl} target="_blank" rel="noreferrer" className="block group">
          <img
            src={viewUrl}
            alt={label}
            className="h-48 w-full rounded-xl border border-slate-200 bg-slate-100 dark:bg-slate-900/60 object-contain transition group-hover:opacity-90 dark:border-slate-700"
          />
          <span className="mt-2 inline-flex text-xs font-semibold text-teal-700 dark:text-teal-300">
            Open document link ↗
          </span>
        </a>
      ) : (
        <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white text-sm font-semibold text-slate-400 dark:border-slate-700 dark:bg-slate-950">
          Not uploaded
        </div>
      )}
    </div>
  );
}

export function AdminPage() {
  const { t } = useI18n();
  const { showError, showSuccess } = useToast();
  const [token, setToken] = useState<string>(() => localStorage.getItem(ADMIN_TOKEN_KEY) || "");
  const [username, setUsername] = useState("zensos_admin");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<ApprovalStatusFilter>("all");
  const [adminTab, setAdminTab] = useState<AdminTab>("sellers");
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [allSellersForSubs, setAllSellersForSubs] = useState<Seller[]>([]);
  const [leads, setLeads] = useState<RegistrationLead[]>([]);
  const [leadPage, setLeadPage] = useState(1);
  const [leadsRefresh, setLeadsRefresh] = useState(0);
  const [leadTotal, setLeadTotal] = useState(0);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [appointments, setAppointments] = useState<BookedAppointment[]>([]);
  const [appointmentPage, setAppointmentPage] = useState(1);
  const [appointmentsRefresh, setAppointmentsRefresh] = useState(0);
  const [appointmentTotal, setAppointmentTotal] = useState(0);
  const [appointmentsLoading, setAppointmentsLoading] = useState(false);
  const [updatingAppointmentId, setUpdatingAppointmentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingAllSellers, setLoadingAllSellers] = useState(false);
  const [submittingLogin, setSubmittingLogin] = useState(false);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("latest");
  const [planFilter, setPlanFilter] = useState<PlanFilter>("all");
  const [subStatusFilter, setSubStatusFilter] = useState<SubscriptionStatusFilter>("all");
  const [addonFilter, setAddonFilter] = useState<AddonFilter>("all");
  const [selectedSeller, setSelectedSeller] = useState<Seller | null>(null);
  const [loadingSellerDetail, setLoadingSellerDetail] = useState(false);
  const [sellerActionLoading, setSellerActionLoading] = useState<SellerActionKey | null>(null);
  const [manualRzpAccountId, setManualRzpAccountId] = useState("");
  const [platformFinance, setPlatformFinance] = useState<any>(null);
  const [settlementLogs, setSettlementLogs] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [commissionInput, setCommissionInput] = useState("1");
  const [financeLoading, setFinanceLoading] = useState(false);
  const [financeActionLoading, setFinanceActionLoading] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [emailSendingId, setEmailSendingId] = useState<string | null>(null);
  const [partnerOffers, setPartnerOffers] = useState<Seller[]>([]);
  const [partnerOffersLoading, setPartnerOffersLoading] = useState(false);
  const [offerStatusFilter, setOfferStatusFilter] = useState<string>("all");
  const [selectedOfferSeller, setSelectedOfferSeller] = useState<Seller | null>(null);
  const [offerSaving, setOfferSaving] = useState(false);
  const [offerEditForm, setOfferEditForm] = useState({
    status: "pending_assets",
    reel1Url: "",
    reel2Url: "",
    metaAdCampaignId: "",
    metaAdSpend: 500,
    metaAdNotes: "",
    additionalNotes: "",
  });
  const modalScrollRef = useRef<HTMLDivElement>(null);

  // Reset modal scroll to top whenever a new seller is opened
  useEffect(() => {
    if (selectedSeller && modalScrollRef.current) {
      modalScrollRef.current.scrollTop = 0;
    }
  }, [selectedSeller?._id]);

  const authHeaders = useMemo(
    () => (token ? { Authorization: `Bearer ${token}` } : undefined),
    [token]
  );

  // Always fetch ALL sellers — filter client-side so stat cards always have accurate counts
  async function loadSellers() {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const response = await api.get<{ sellers: Seller[] }>("/admin/sellers", {
        params: { status: "all" },
        headers: authHeaders,
      });
      setSellers(response.data.sellers);
    } catch {
      setError("Unable to fetch sellers.");
    } finally {
      setLoading(false);
    }
  }

  async function loadAllSellersForSubscriptions() {
    if (!token) return;
    setLoadingAllSellers(true);
    try {
      const response = await api.get<{ sellers: Seller[] }>("/admin/sellers", {
        params: { status: "all" },
        headers: authHeaders,
      });
      setAllSellersForSubs(response.data.sellers);
    } catch {
      console.warn("Unable to fetch all sellers for subscriptions view.");
    } finally {
      setLoadingAllSellers(false);
    }
  }

  async function loadPartnerOffers() {
    if (!token) return;
    setPartnerOffersLoading(true);
    try {
      const response = await api.get<{ offers: Seller[]; total: number }>("/admin/complimentary-offers", {
        headers: authHeaders,
      });
      setPartnerOffers(response.data.offers || []);
    } catch {
      setError("Unable to fetch partner spotlight offers.");
    } finally {
      setPartnerOffersLoading(false);
    }
  }

  function openOfferEdit(seller: Seller) {
    setSelectedOfferSeller(seller);
    const d = seller.complimentaryOfferDetails || {};
    setOfferEditForm({
      status: d.status || "pending_assets",
      reel1Url: d.reel1Url || "",
      reel2Url: d.reel2Url || "",
      metaAdCampaignId: d.metaAdCampaignId || "",
      metaAdSpend: d.metaAdSpend || 500,
      metaAdNotes: d.metaAdNotes || "",
      additionalNotes: d.additionalNotes || "",
    });
  }

  async function handleSaveOfferDetails(e: FormEvent) {
    e.preventDefault();
    if (!selectedOfferSeller || !token) return;
    setOfferSaving(true);
    try {
      const response = await api.patch<{ message: string; seller: Seller }>(
        `/admin/complimentary-offers/${selectedOfferSeller._id}`,
        offerEditForm,
        { headers: authHeaders }
      );
      setSuccess("Partner Spotlight Offer fulfillment updated.");
      setPartnerOffers((prev) =>
        prev.map((s) => (s._id === selectedOfferSeller._id ? response.data.seller : s))
      );
      setSelectedOfferSeller(null);
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || "Unable to update offer details.");
      } else {
        setError("Unable to update offer details.");
      }
    } finally {
      setOfferSaving(false);
    }
  }

  useEffect(() => {
    void loadSellers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (token && adminTab === "subscriptions") {
      void loadAllSellersForSubscriptions();
    } else if (token && adminTab === "offers") {
      void loadPartnerOffers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, adminTab]);

  useEffect(() => {
    if (!token || adminTab !== "leads") return;
    let active = true;
    setLeadsLoading(true);
    setLeads([]);
    api.get<{ leads: RegistrationLead[]; total: number }>("/admin/registration-leads", {
      params: { page: leadPage }, headers: authHeaders,
    }).then((response) => {
      if (!active) return;
      setLeads(response.data.leads);
      setLeadTotal(response.data.total);
    }).catch(() => {
      if (active) setError("Unable to fetch registration leads.");
    }).finally(() => {
      if (active) setLeadsLoading(false);
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, adminTab, leadPage, leadsRefresh]);

  useEffect(() => {
    if (!token || adminTab !== "leads") return;
    let active = true;
    setAppointmentsLoading(true);
    setAppointments([]);
    api.get<{ appointments: BookedAppointment[]; total: number }>("/admin/appointments", {
      params: { page: appointmentPage }, headers: authHeaders,
    }).then((response) => {
      if (!active) return;
      setAppointments(response.data.appointments || []);
      setAppointmentTotal(response.data.total || 0);
    }).catch(() => {
      if (active) setError("Unable to fetch booked appointments.");
    }).finally(() => {
      if (active) setAppointmentsLoading(false);
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, adminTab, appointmentPage, appointmentsRefresh]);

  async function handleUpdateAppointmentStatus(id: string, newStatus: string) {
    if (!token) return;
    setUpdatingAppointmentId(id);
    try {
      const response = await api.patch<{ success: boolean; appointment: BookedAppointment }>(
        `/admin/appointments/${id}/status`,
        { status: newStatus },
        { headers: authHeaders }
      );
      setAppointments((prev) =>
        prev.map((app) => (app._id === id ? { ...app, status: response.data.appointment.status } : app))
      );
      setSuccess("Appointment status updated successfully.");
    } catch {
      setError("Failed to update appointment status.");
    } finally {
      setUpdatingAppointmentId(null);
    }
  }

  useEffect(() => {
    if (!token) return;
    void loadPlatformFinance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (selectedSeller) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [selectedSeller]);

  useEffect(() => {
    if (error) showError(error);
  }, [error, showError]);

  useEffect(() => {
    if (success) showSuccess(success);
  }, [showSuccess, success]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!username.trim()) {
      setError("Username is required.");
      return;
    }
    if (!password.trim()) {
      setError("Password is required.");
      return;
    }
    setSubmittingLogin(true);
    try {
      const response = await api.post<{ token: string }>("/admin/login", {
        username: username.trim(),
        password,
      });
      localStorage.setItem(ADMIN_TOKEN_KEY, response.data.token);
      setToken(response.data.token);
      setSuccess("Admin logged in.");
      setPassword("");
    } catch {
      setError("Invalid admin credentials.");
    } finally {
      setSubmittingLogin(false);
    }
  }

  function logout() {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    setToken("");
    setSellers([]);
    setLeads([]);
    setLeadPage(1);
    setLeadTotal(0);
    setSelectedSeller(null);
    setSuccess("");
  }

  async function loadPlatformFinance() {
    if (!token) return;
    setFinanceLoading(true);
    try {
      const [revenueRes, settlementsRes, auditRes] = await Promise.all([
        api.get("/admin/platform-revenue", { headers: authHeaders }),
        api.get("/admin/settlement-logs", { headers: authHeaders }),
        api.get("/admin/audit-logs", { headers: authHeaders }),
      ]);
      setPlatformFinance(revenueRes.data);
      setSettlementLogs(settlementsRes.data.settlements || []);
      setAuditLogs(auditRes.data.logs || []);
      setCommissionInput(String(revenueRes.data.currentCommissionPercentage ?? 1));
    } catch {
      setError("Unable to load platform revenue.");
    } finally {
      setFinanceLoading(false);
    }
  }

  async function updateCommission() {
    if (!token) return;
    setFinanceActionLoading("commission");
    try {
      const response = await api.patch(
        "/admin/platform-settings/commission",
        { commissionPercentage: Number(commissionInput) },
        { headers: authHeaders }
      );
      setSuccess(`Commission updated to ${response.data.commissionPercentage}%.`);
      await loadPlatformFinance();
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setError(error.response?.data?.message || "Unable to update commission.");
      } else {
        setError("Unable to update commission.");
      }
    } finally {
      setFinanceActionLoading("");
    }
  }

  async function retrySettlement(orderId: string) {
    if (!token) return;
    setFinanceActionLoading(orderId);
    try {
      await api.post(`/admin/settlements/${orderId}/retry`, {}, { headers: authHeaders });
      setSuccess("Settlement retry completed.");
      await loadPlatformFinance();
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setError(error.response?.data?.message || "Unable to retry settlement.");
      } else {
        setError("Unable to retry settlement.");
      }
    } finally {
      setFinanceActionLoading("");
    }
  }

  async function openSellerDetail(seller: Seller) {
    setSelectedSeller(seller);
    if (!token) return;

    setLoadingSellerDetail(true);
    try {
      const response = await api.get<{ seller: Seller }>(`/admin/sellers/${seller._id}`, {
        headers: authHeaders,
      });
      setSelectedSeller(response.data.seller);
    } catch {
      setError("Unable to load full seller details.");
    } finally {
      setLoadingSellerDetail(false);
    }
  }

  function closeSellerDetail() {
    setSelectedSeller(null);
    setLoadingSellerDetail(false);
    setSellerActionLoading(null);
  }

  async function retryLinkedAccount(sellerId: string) {
    if (!token) return;
    setError("");
    setSuccess("");
    setSellerActionLoading("retry-linked");
    try {
      const response = await api.post<{ seller: Seller; message: string }>(
        `/admin/sellers/${sellerId}/linked-account/retry`,
        {},
        { headers: authHeaders }
      );
      setSuccess(response.data.message || "Linked account provisioning retried.");
      await loadSellers();
      if (selectedSeller?._id === sellerId && response.data.seller) {
        setSelectedSeller(response.data.seller);
      }
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const message = error.response?.data?.message;
        const detail = error.response?.data?.detail;
        const missingFields = Array.isArray(error.response?.data?.missingFields)
          ? error.response?.data?.missingFields
          : [];
        const updatedSeller = error.response?.data?.seller as Seller | undefined;
        if (updatedSeller && selectedSeller?._id === sellerId) {
          setSelectedSeller(updatedSeller);
        }
        await loadSellers();
        setError(
          [message, detail, missingFields.length ? `Missing: ${missingFields.join(", ")}` : ""]
            .filter(Boolean)
            .join(" ")
        );
      } else {
        setError("Unable to retry Razorpay linked account provisioning.");
      }
    } finally {
      setSellerActionLoading(null);
    }
  }

  async function linkRazorpayAccount(sellerId: string, accountId: string) {
    if (!token || !accountId.trim()) return;
    setError("");
    setSuccess("");
    setSellerActionLoading("retry-linked");
    try {
      const response = await api.patch<{ seller: Seller; message: string }>(
        `/admin/sellers/${sellerId}/razorpay-account`,
        { razorpayAccountId: accountId.trim() },
        { headers: authHeaders }
      );
      setSuccess(response.data.message || "Razorpay account linked.");
      setManualRzpAccountId("");
      await loadSellers();
      if (selectedSeller?._id === sellerId && response.data.seller) {
        setSelectedSeller(response.data.seller);
      }
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setError(error.response?.data?.message || "Unable to link Razorpay account.");
      } else {
        setError("Unable to link Razorpay account.");
      }
    } finally {
      setSellerActionLoading(null);
    }
  }

  async function updateApproval(
    sellerId: string,
    nextStatus: ApprovalStatus,
    actionKey: SellerActionKey
  ) {
    if (!token) return;
    setError("");
    setSuccess("");
    setSellerActionLoading(actionKey);
    try {
      const response = await api.patch<{ seller: Seller }>(
        `/admin/sellers/${sellerId}/approval`,
        { status: nextStatus },
        { headers: authHeaders }
      );
      setSuccess(`Seller marked as ${nextStatus}.`);
      await loadSellers();
      if (selectedSeller?._id === sellerId && response.data.seller) {
        setSelectedSeller(response.data.seller);
      }
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const message = error.response?.data?.message;
        const detail = error.response?.data?.detail;
        const missingFields = Array.isArray(error.response?.data?.missingFields)
          ? error.response?.data?.missingFields
          : [];
        const updatedSeller = error.response?.data?.seller as Seller | undefined;
        if (updatedSeller && selectedSeller?._id === sellerId) {
          setSelectedSeller(updatedSeller);
        }
        await loadSellers();
        const combined = [
          message,
          detail,
          missingFields.length ? `Missing: ${missingFields.join(", ")}.` : "",
        ]
          .filter(Boolean)
          .join(" ");
        setError(combined || "Unable to update approval status.");
      } else {
        setError("Unable to update approval status.");
      }
    } finally {
      setSellerActionLoading(null);
    }
  }

  async function sendSubscriptionEmail(sellerId: string) {
    if (!token) return;
    setError("");
    setSuccess("");
    setEmailSendingId(sellerId);
    try {
      await api.post(
        `/admin/sellers/${sellerId}/send-subscription-email`,
        { frontendUrl: window.location.origin },
        { headers: authHeaders }
      );
      setSuccess("Subscription reminder email sent successfully.");
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setError(error.response?.data?.message || "Unable to send subscription email.");
      } else {
        setError("Unable to send subscription email.");
      }
    } finally {
      setEmailSendingId(null);
    }
  }

  async function updateKycStatus(
    sellerId: string,
    panVerificationStatus: Seller["panVerificationStatus"],
    kycStatus: Seller["kycStatus"],
    actionKey: SellerActionKey
  ) {
    if (!token) return;
    setError("");
    setSuccess("");
    setSellerActionLoading(actionKey);
    try {
      const response = await api.patch<{ seller: Seller }>(
        `/admin/sellers/${sellerId}/kyc`,
        { panVerificationStatus, kycStatus },
        { headers: authHeaders }
      );
      setSuccess("Seller KYC status updated.");
      await loadSellers();
      if (selectedSeller?._id === sellerId && response.data.seller) {
        setSelectedSeller(response.data.seller);
      }
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const message = error.response?.data?.message;
        const missingFields = Array.isArray(error.response?.data?.missingFields)
          ? error.response?.data?.missingFields
          : [];
        setError(missingFields.length ? `${message} Missing: ${missingFields.join(", ")}.` : message || "Unable to update KYC status.");
      } else {
        setError("Unable to update KYC status.");
      }
    } finally {
      setSellerActionLoading(null);
    }
  }

  function confirmSellerAction(message: string) {
    return window.confirm(message);
  }

  const filteredSellers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = sellers.filter((seller) => {
      // Filter by approval status dropdown
      if (status !== "all" && seller.approvalStatus !== status) return false;
      // Filter by search query
      if (q) {
        return (
          seller.businessName?.toLowerCase().includes(q) ||
          seller.phone?.toLowerCase().includes(q) ||
          seller.businessEmail?.toLowerCase().includes(q) ||
          seller.slug?.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...result].sort((a, b) => {
      if (sortBy === "business") {
        return (a.businessName || "").localeCompare(b.businessName || "");
      }
      const aTime = new Date(a.createdAt || 0).getTime();
      const bTime = new Date(b.createdAt || 0).getTime();
      return sortBy === "oldest" ? aTime - bTime : bTime - aTime;
    });
  }, [search, sellers, sortBy, status]);

  // Subscriptions & Add-ons list
  const subscriptionSellersSource = allSellersForSubs.length > 0 ? allSellersForSubs : sellers;

  const subscriptionMetrics = useMemo(() => {
    let activeSubs = 0;
    let activeTrials = 0;
    let activeAddons = 0;
    let expiringSoonCount = 0;

    subscriptionSellersSource.forEach((seller) => {
      const meta = getSellerSubscriptionMeta(seller);
      if (meta.status === "ACTIVE") activeSubs++;
      if (meta.plan === "TRIAL" && meta.status === "ACTIVE") activeTrials++;
      if (meta.isAddonActive) activeAddons++;
      if (meta.isExpiringSoon) expiringSoonCount++;
    });

    return {
      total: subscriptionSellersSource.length,
      activeSubs,
      activeTrials,
      activeAddons,
      expiringSoonCount,
    };
  }, [subscriptionSellersSource]);

  const filteredSubscriptionSellers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptionSellersSource
      .filter((seller) => {
        const meta = getSellerSubscriptionMeta(seller);

        // Search text
        if (q) {
          const matchSearch =
            seller.businessName?.toLowerCase().includes(q) ||
            seller.phone?.toLowerCase().includes(q) ||
            seller.businessEmail?.toLowerCase().includes(q) ||
            seller.slug?.toLowerCase().includes(q);
          if (!matchSearch) return false;
        }

        // Plan filter
        if (planFilter !== "all" && meta.plan !== planFilter) {
          return false;
        }

        // Subscription status filter
        if (subStatusFilter !== "all" && meta.status !== subStatusFilter) {
          return false;
        }

        // Addon filter
        if (addonFilter === "active" && !meta.isAddonActive) return false;
        if (addonFilter === "inactive" && meta.isAddonActive) return false;

        return true;
      })
      .sort((a, b) => {
        if (sortBy === "business") {
          return (a.businessName || "").localeCompare(b.businessName || "");
        }
        if (sortBy === "expiring_soon") {
          const metaA = getSellerSubscriptionMeta(a);
          const metaB = getSellerSubscriptionMeta(b);
          const timeA = metaA.endDate ? metaA.endDate.getTime() : Infinity;
          const timeB = metaB.endDate ? metaB.endDate.getTime() : Infinity;
          return timeA - timeB;
        }
        const aTime = new Date(a.createdAt || 0).getTime();
        const bTime = new Date(b.createdAt || 0).getTime();
        return sortBy === "oldest" ? aTime - bTime : bTime - aTime;
      });
  }, [subscriptionSellersSource, search, planFilter, subStatusFilter, addonFilter, sortBy]);

  function getAdminPreviewUrl(seller: Seller) {
    if (!seller.slug) return "";
    return `${window.location.origin}/store/${seller.slug}?preview=admin`;
  }

  if (!token) {
    const usernameError = username.trim().length === 0 ? "Username is required." : "";
    const passwordError = password.trim().length === 0 ? "Password is required." : "";
    const formValid = !usernameError && !passwordError;
    return (
      <main className="mx-auto grid min-h-screen w-full max-w-6xl items-center gap-6 px-3 py-8 sm:px-4 sm:py-10 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="hidden space-y-5 lg:block">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white/80 px-4 py-2 text-xs font-bold uppercase text-sky-700 shadow-sm dark:border-sky-900/40 dark:bg-slate-950/80 dark:text-sky-300">
            <AppIcon name="policies" className="text-[18px]" />
            Admin Console
          </div>
          <h1 className="font-heading text-4xl font-bold leading-tight text-slate-900 dark:text-slate-100">
            Review and approve seller onboarding with a cleaner operational workspace.
          </h1>
          <p className="max-w-xl text-base leading-7 text-slate-600 dark:text-slate-300">
            Sign in to manage pending sellers, inspect KYC details, monitor seller subscriptions, and publish approval decisions from one structured dashboard.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: "Seller reviews", value: "Fast", icon: "orders" },
              { label: "Subscriptions", value: "Realtime", icon: "earnings" },
              { label: "KYC access", value: "Ready", icon: "policies" },
            ].map((item) => (
              <div key={item.label} className="surface-card rounded-[24px] p-4">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950">
                  <AppIcon name={item.icon as Parameters<typeof AppIcon>[0]["name"]} className="text-[24px]" />
                </span>
                <p className="mt-4 text-sm font-semibold text-slate-900 dark:text-slate-100">{item.label}</p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{item.value}</p>
              </div>
            ))}
          </div>
        </section>
        <Card className="w-full space-y-5 p-6 sm:p-7">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-100 bg-teal-50 px-3 py-1 text-xs font-bold uppercase text-teal-700 dark:border-teal-900/40 dark:bg-teal-950/40 dark:text-teal-300">
              <AppIcon name="dashboard" className="text-[18px]" />
              Admin Access
            </div>
            <h1 className="font-heading text-3xl font-bold text-slate-900 dark:text-slate-100">Admin {t("auth.login", "Login")}</h1>
            <p className="text-sm leading-6 text-slate-500 dark:text-slate-300">Review seller requests, subscriptions, and platform settings.</p>
          </div>
          <form onSubmit={handleLogin} className="space-y-4">
            <InputField
              label="Username"
              value={username}
              onChange={e => setUsername(e.target.value)}
              autoComplete="username"
              error={username.length > 0 ? usernameError : ""}
              success={username.trim().length > 0 ? "" : ""}
              required
            />
            <InputField
              label="Password"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="current-password"
              error={password.length > 0 ? passwordError : ""}
              success={password.trim().length > 0 ? "" : ""}
              required
            />
            <Button type="submit" fullWidth loading={submittingLogin} disabled={!formValid}>
              {t("auth.login", "Login")}
            </Button>
          </form>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 px-3 py-5 sm:px-4 sm:py-8">
      <header className="surface-card-strong flex flex-col items-stretch justify-between gap-4 rounded-[28px] bg-gradient-to-r from-white via-slate-50 to-teal-50/50 p-5 dark:from-slate-950 dark:via-slate-900 dark:to-slate-900 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-100 bg-white/85 px-3 py-1 text-xs font-bold uppercase text-sky-700 dark:border-sky-900/40 dark:bg-slate-950/80 dark:text-sky-300">
            <AppIcon name="policies" className="text-[18px]" />
            {adminTab === "sellers"
              ? "Moderation Queue"
              : adminTab === "subscriptions"
              ? "Subscription Manager"
              : adminTab === "offers"
              ? "Partner Spotlight Offers"
              : adminTab === "leads"
              ? "Registration Leads"
              : "Revenue Console"}
          </div>
          <h1 className="mt-3 font-heading text-3xl font-bold text-slate-900 dark:text-slate-100">
            {adminTab === "sellers"
              ? t("admin.title", "Seller Approvals")
              : adminTab === "subscriptions"
              ? "Seller Subscriptions & Add-ons"
              : adminTab === "offers"
              ? "Partner Spotlight Offers (2 Reels + ₹500 Ads)"
              : adminTab === "leads"
              ? "Registration Leads"
              : "Platform Revenue"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-300">
            {adminTab === "sellers"
              ? "Search, review and approve seller onboarding requests quickly."
              : adminTab === "subscriptions"
              ? "Track active seller plans, expiration dates, remaining validities, and delivery partner add-ons."
              : adminTab === "offers"
              ? "Manage promotional complimentary offer fulfillment (Instagram Reels & ₹500 Meta Ads) for Growth/Business quarterly subscribers."
              : adminTab === "leads"
              ? "View contacts captured when a seller continues past the registration contact step."
              : "Manage commission, platform revenue, settlement retries, and audit logs."}
          </p>
        </div>
        <Button onClick={logout} variant="secondary" className="w-full sm:w-auto">
          <AppIcon name="logout" className="text-[18px]" />
          Logout
        </Button>
      </header>

      <div className="surface-card flex flex-col gap-2 rounded-2xl p-2 sm:flex-row">
        {[
          { key: "sellers", label: "Seller Approvals", icon: "orders" },
          { key: "subscriptions", label: "Subscriptions & Add-ons", icon: "earnings" },
          { key: "offers", label: "Partner Offers", icon: "sparkles" },
          { key: "leads", label: "Registration Leads", icon: "register" },
          { key: "revenue", label: "Platform Revenue", icon: "reports" },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              setAdminTab(item.key as AdminTab);
              setSearch("");
            }}
            className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
              adminTab === item.key
                ? "bg-slate-900 text-white shadow-sm dark:bg-slate-100 dark:text-slate-950"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <AppIcon name={item.icon as Parameters<typeof AppIcon>[0]["name"]} className="text-[18px]" />
            {item.label}
          </button>
        ))}
      </div>

      {/* ─── TAB: REGISTRATION LEADS & BOOKED APPOINTMENTS ─── */}
      {adminTab === "leads" && (
        <div className="space-y-6">
          {/* Registration Leads */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-lg font-bold text-slate-900 dark:text-slate-100">Registration Leads</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{leadTotal} captured contact{leadTotal === 1 ? "" : "s"}</p>
              </div>
              <Button variant="secondary" onClick={() => setLeadsRefresh((count) => count + 1)} disabled={leadsLoading}>
                <AppIcon name="refresh" className="text-[13px]" /> Refresh list
              </Button>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/80">
                  <tr><th className="px-4 py-3">Email</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">Captured</th></tr>
                </thead>
                <tbody>
                  {leadsLoading ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-500">Loading leads...</td></tr>
                  ) : leads.length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-500">No registration leads found.</td></tr>
                  ) : leads.map((lead) => (
                    <tr key={lead._id} className="border-t border-slate-200 dark:border-slate-700">
                      <td className="px-4 py-3 text-slate-900 dark:text-slate-100">{lead.email}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{lead.phone}</td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{new Date(lead.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-end gap-3 text-sm text-slate-600 dark:text-slate-300">
              <Button variant="secondary" disabled={leadsLoading || leadPage === 1} onClick={() => setLeadPage((page) => page - 1)}>Previous</Button>
              <span>Page {leadPage} of {Math.max(1, Math.ceil(leadTotal / 50))}</span>
              <Button variant="secondary" disabled={leadsLoading || leadPage * 50 >= leadTotal} onClick={() => setLeadPage((page) => page + 1)}>Next</Button>
            </div>
          </Card>

          {/* Booked Demos */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-xs font-bold uppercase text-orange-700 dark:border-orange-900/40 dark:bg-orange-950/40 dark:text-orange-300">
                  <span>📅</span> Demo Requests
                </div>
                <h2 className="mt-1 font-heading text-lg font-bold text-slate-900 dark:text-slate-100">Booked Demos</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{appointmentTotal} booked demo request{appointmentTotal === 1 ? "" : "s"} from landing page</p>
              </div>
              <Button variant="secondary" onClick={() => setAppointmentsRefresh((count) => count + 1)} disabled={appointmentsLoading}>
                <AppIcon name="refresh" className="text-[13px]" /> Refresh demos
              </Button>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="min-w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/80">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Preferred Demo Slot</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Requested On</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {appointmentsLoading ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">Loading booked demo requests...</td></tr>
                  ) : appointments.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No booked demo requests found.</td></tr>
                  ) : appointments.map((app) => (
                    <tr key={app._id} className="border-t border-slate-200 dark:border-slate-700 hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">{app.name}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        <a href={`tel:${app.phone}`} className="font-mono text-orange-600 hover:underline dark:text-orange-400">{app.phone}</a>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        <a href={`mailto:${app.email}`} className="text-sky-600 hover:underline dark:text-sky-400">{app.email}</a>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {app.preferredDate || app.preferredTime ? (
                          <div className="space-y-1">
                            {app.preferredDate && (
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                                <span>📅</span>
                                <span>{app.preferredDate}</span>
                              </div>
                            )}
                            {app.preferredTime && (
                              <span className="inline-block rounded-md bg-orange-100/90 px-2 py-0.5 text-[11px] font-bold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                                ⏰ {app.preferredTime}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">Flexible</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={app.status || "pending"}
                          disabled={updatingAppointmentId === app._id}
                          onChange={(e) => handleUpdateAppointmentStatus(app._id, e.target.value)}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold shadow-sm focus:outline-none ${
                            app.status === "completed"
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : app.status === "contacted"
                              ? "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                              : app.status === "cancelled"
                              ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                              : "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                          }`}
                        >
                          <option value="pending">Pending</option>
                          <option value="contacted">Contacted</option>
                          <option value="completed">Completed</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{new Date(app.createdAt).toLocaleString()}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <a
                            href={`https://wa.me/${app.phone.replace(/\D/g, "")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                            title="Chat on WhatsApp"
                          >
                            WhatsApp
                          </a>
                          <a
                            href={`tel:${app.phone}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            title="Call"
                          >
                            Call
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-end gap-3 text-sm text-slate-600 dark:text-slate-300">
              <Button variant="secondary" disabled={appointmentsLoading || appointmentPage === 1} onClick={() => setAppointmentPage((page) => page - 1)}>Previous</Button>
              <span>Page {appointmentPage} of {Math.max(1, Math.ceil(appointmentTotal / 50))}</span>
              <Button variant="secondary" disabled={appointmentsLoading || appointmentPage * 50 >= appointmentTotal} onClick={() => setAppointmentPage((page) => page + 1)}>Next</Button>
            </div>
          </Card>
        </div>
      )}

      {adminTab === "sellers" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Visible Sellers", value: filteredSellers.length, note: "Current filtered results", icon: "dashboard" },
              { label: "Pending", value: sellers.filter((s) => s.approvalStatus === "pending").length, note: "Awaiting review", icon: "pending" },
              { label: "Approved", value: sellers.filter((s) => s.approvalStatus === "approved").length, note: "Live seller accounts", icon: "active" },
              { label: "Rejected", value: sellers.filter((s) => s.approvalStatus === "rejected").length, note: "Needs follow-up", icon: "inactive" },
            ].map((item) => (
              <Card key={item.label} className="rounded-[26px] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">{item.label}</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.note}</p>
                  </div>
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    <AppIcon name={item.icon as Parameters<typeof AppIcon>[0]["name"]} className="text-[28px]" />
                  </span>
                </div>
                <p className="mt-5 text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">{item.value}</p>
              </Card>
            ))}
          </div>

          <Card className="space-y-3">
            <div className="grid gap-3 md:grid-cols-3">
              <InputField
                label="Search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Business name, phone, email, slug"
                hint="Filter sellers instantly"
              />
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Status</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ApprovalStatusFilter)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="suspended">Suspended</option>
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Sort by</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortBy)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="latest">Latest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="business">Business name A-Z</option>
                </select>
              </label>
            </div>
            <div className="flex flex-col gap-2 text-xs text-slate-500 dark:text-slate-300 sm:flex-row sm:items-center sm:justify-between">
              <span>Showing {filteredSellers.length} of {sellers.length} sellers</span>
              <Button variant="secondary" onClick={() => void loadSellers()} className="w-full sm:w-auto">
                <AppIcon name="refresh" className="text-[13px]" />
                Refresh list
              </Button>
            </div>
          </Card>

          {/* Desktop table */}
          <Card className="hidden p-0 md:block">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/80">
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="px-4 py-3">Business</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Registered</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    [...Array.from({ length: 5 })].map((_, i) => (
                      <tr key={i} className="border-t border-slate-200 dark:border-slate-700">
                        <td className="px-4 py-4" colSpan={5}>
                          <div className="h-3 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                        </td>
                      </tr>
                    ))
                  ) : filteredSellers.length === 0 ? (
                    <tr>
                      <td className="px-4 py-10 text-center text-sm text-slate-500" colSpan={5}>
                        No sellers found for this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredSellers.map((seller) => (
                      <tr key={seller._id} className="border-t border-slate-200 dark:border-slate-700 hover:bg-slate-50/50 dark:hover:bg-slate-900/40 transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{seller.businessName}</p>
                          {seller.businessAddress ? (
                            <p className="text-xs text-slate-500 dark:text-slate-300 line-clamp-1">{seller.businessAddress}</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-700 dark:text-slate-200">{seller.phone}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-300">{seller.businessEmail || "—"}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300 text-xs">
                          {new Date(seller.createdAt || "").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${statusBadge((seller.approvalStatus || "pending") as ApprovalStatus)}`}>
                            {seller.approvalStatus || "—"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => void openSellerDetail(seller)}>
                              View
                            </Button>
                            <Button variant="success" className="px-2.5 py-1 text-xs" onClick={() => void updateApproval(seller._id, "approved", "approve")}>
                              Approve
                            </Button>
                            <Button variant="danger" className="px-2.5 py-1 text-xs" onClick={() => void updateApproval(seller._id, "rejected", "reject")}>
                              Reject
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {loading ? (
              [...Array.from({ length: 4 })].map((_, i) => (
                <Card key={i}>
                  <div className="h-14 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                </Card>
              ))
            ) : filteredSellers.length === 0 ? (
              <Card><p className="text-sm text-slate-500">No sellers found for this filter.</p></Card>
            ) : (
              filteredSellers.map((seller) => (
                <Card key={seller._id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{seller.businessName}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-300">{seller.phone}</p>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${statusBadge((seller.approvalStatus || "pending") as ApprovalStatus)}`}>
                      {seller.approvalStatus || "—"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <Button variant="secondary" className="px-2.5 py-1 text-xs flex-1" onClick={() => void openSellerDetail(seller)}>View</Button>
                    <Button variant="success" className="px-2.5 py-1 text-xs flex-1" onClick={() => void updateApproval(seller._id, "approved", "approve")}>Approve</Button>
                    <Button variant="danger" className="px-2.5 py-1 text-xs flex-1" onClick={() => void updateApproval(seller._id, "rejected", "reject")}>Reject</Button>
                  </div>
                </Card>
              ))
            )}
          </div>
        </>
      ) : null}

      {/* ─── TAB 2: SUBSCRIPTIONS & ADD-ONS ─── */}
      {adminTab === "subscriptions" ? (
        <div className="space-y-4">
          {/* Summary Metric Cards */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: "Active Subscriptions",
                value: subscriptionMetrics.activeSubs,
                note: `${subscriptionMetrics.total} total registered sellers`,
                icon: "earnings",
              },
              {
                label: "Trial Accounts",
                value: subscriptionMetrics.activeTrials,
                note: "15-day free onboarding",
                icon: "dashboard",
              },
              {
                label: "Active Add-ons",
                value: subscriptionMetrics.activeAddons,
                note: "Delivery Partner (Shiprocket)",
                icon: "truck",
              },
              {
                label: "Expiring Soon",
                value: subscriptionMetrics.expiringSoonCount,
                note: "Within 5 days or expired",
                icon: "pending",
              },
            ].map((item) => (
              <Card key={item.label} className="rounded-[26px] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{item.label}</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.note}</p>
                  </div>
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    <AppIcon name={item.icon as Parameters<typeof AppIcon>[0]["name"]} className="text-[26px]" />
                  </span>
                </div>
                <p className="mt-5 text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">{item.value}</p>
              </Card>
            ))}
          </div>

          {/* Filters Bar */}
          <Card className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <InputField
                label="Search Sellers"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Business name, phone, email"
                hint="Live filter across all sellers"
              />
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Plan Tier</span>
                <select
                  value={planFilter}
                  onChange={(e) => setPlanFilter(e.target.value as PlanFilter)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Plans</option>
                  <option value="TRIAL">Trial</option>
                  <option value="STARTER">Starter</option>
                  <option value="GROWTH">Growth</option>
                  <option value="BUSINESS">Business</option>
                  <option value="NONE">None</option>
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Subscription Status</span>
                <select
                  value={subStatusFilter}
                  onChange={(e) => setSubStatusFilter(e.target.value as SubscriptionStatusFilter)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="EXPIRED">Expired</option>
                  <option value="PENDING">Pending</option>
                  <option value="NONE">None</option>
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Add-on Filter</span>
                <select
                  value={addonFilter}
                  onChange={(e) => setAddonFilter(e.target.value as AddonFilter)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Sellers</option>
                  <option value="active">Active Delivery Add-on</option>
                  <option value="inactive">No Active Add-on</option>
                </select>
              </label>
            </div>
            <div className="flex flex-col gap-2 text-xs text-slate-500 dark:text-slate-300 sm:flex-row sm:items-center sm:justify-between">
              <span>Showing {filteredSubscriptionSellers.length} of {subscriptionSellersSource.length} sellers</span>
              <Button variant="secondary" onClick={() => void loadAllSellersForSubscriptions()} loading={loadingAllSellers} className="w-full sm:w-auto">
                <AppIcon name="refresh" className="text-[13px]" />
                Refresh Subscriptions
              </Button>
            </div>
          </Card>

          {/* Desktop Subscriptions Table */}
          <Card className="hidden p-0 md:block">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/80">
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="px-4 py-3.5">Seller & Store</th>
                    <th className="px-4 py-3.5">Subscription Plan</th>
                    <th className="px-4 py-3.5">Plan Validity</th>
                    <th className="px-4 py-3.5">Add-on Features</th>
                    <th className="px-4 py-3.5">Add-on Validity</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loadingAllSellers ? (
                    [...Array.from({ length: 6 })].map((_, i) => (
                      <tr key={i}>
                        <td className="px-4 py-4" colSpan={6}>
                          <div className="h-3 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                        </td>
                      </tr>
                    ))
                  ) : filteredSubscriptionSellers.length === 0 ? (
                    <tr>
                      <td className="px-4 py-12 text-center text-sm text-slate-500" colSpan={6}>
                        No sellers match the selected subscription and add-on filters.
                      </td>
                    </tr>
                  ) : (
                    filteredSubscriptionSellers.map((seller) => {
                      const meta = getSellerSubscriptionMeta(seller);
                      return (
                        <tr key={seller._id} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/40 transition-colors">
                          {/* Business Info */}
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              {seller.businessLogo ? (
                                <img src={seller.businessLogo} alt="" className="h-8 w-8 rounded-lg object-contain border border-slate-200 dark:border-slate-700 bg-white" />
                              ) : (
                                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300 font-bold text-xs">
                                  {(seller.businessName || "S")[0].toUpperCase()}
                                </span>
                              )}
                              <div>
                                <p className="font-bold text-slate-900 dark:text-slate-100">{seller.businessName}</p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">{seller.phone} &middot; {seller.businessEmail || "No email"}</p>
                              </div>
                            </div>
                          </td>

                          {/* Subscription Plan & Status */}
                          <td className="px-4 py-3.5">
                            <div className="flex flex-col gap-1 items-start">
                              <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold capitalize ${planBadgeClass(meta.plan)}`}>
                                {meta.plan}
                              </span>
                              <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${subscriptionStatusBadgeClass(meta.status)}`}>
                                {meta.status}
                              </span>
                            </div>
                          </td>

                          {/* Plan Validity */}
                          <td className="px-4 py-3.5">
                            {meta.endDate ? (
                              <div className="space-y-1.5 min-w-[140px]">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                                    {meta.endDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                                  </span>
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                                    meta.isExpired
                                      ? "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                                      : meta.isExpiringSoon
                                      ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                                      : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                  }`}>
                                    {meta.isExpired ? "Expired" : `${meta.remainingDays}d left`}
                                  </span>
                                </div>
                                <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                                  <div
                                    className={`h-1.5 rounded-full transition-all duration-300 ${
                                      meta.progressPercent > 80 ? "bg-rose-500" : meta.progressPercent > 50 ? "bg-amber-500" : "bg-emerald-500"
                                    }`}
                                    style={{ width: `${meta.progressPercent}%` }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">Not activated</span>
                            )}
                          </td>

                          {/* Add-on Features */}
                          <td className="px-4 py-3.5">
                            {meta.addonStatus !== "NOT_ACTIVE" ? (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-800 dark:border-teal-900/50 dark:bg-teal-950/40 dark:text-teal-300">
                                    <AppIcon name="truck" className="text-[12px]" />
                                    Delivery Partner
                                  </span>
                                  <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase ${addonStatusBadgeClass(meta.addonStatus)}`}>
                                    {meta.addonStatus}
                                  </span>
                                </div>
                                {meta.pickupLocation ? (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                                    📍 {meta.pickupLocation}
                                  </p>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">None</span>
                            )}
                          </td>

                          {/* Add-on Validity */}
                          <td className="px-4 py-3.5">
                            {meta.addonEndDate ? (
                              <div>
                                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                  {meta.addonEndDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                                </p>
                                <p className={`text-[10px] font-medium mt-0.5 ${
                                  meta.isAddonExpired
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-emerald-600 dark:text-emerald-400"
                                }`}>
                                  {meta.isAddonExpired ? "Expired" : `${meta.addonRemainingDays} days remaining`}
                                </p>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>

                          {/* Quick Actions */}
                          <td className="px-4 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                variant="secondary"
                                className="px-2.5 py-1 text-xs"
                                onClick={() => void sendSubscriptionEmail(seller._id)}
                                disabled={emailSendingId === seller._id}
                              >
                                <AppIcon name="mail" className="text-[12px]" />
                                {emailSendingId === seller._id ? "Sending…" : "Reminder Email"}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Subscriptions Cards */}
          <div className="space-y-3 md:hidden">
            {loadingAllSellers ? (
              [...Array.from({ length: 4 })].map((_, i) => (
                <Card key={i}>
                  <div className="h-16 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
                </Card>
              ))
            ) : filteredSubscriptionSellers.length === 0 ? (
              <Card><p className="text-sm text-slate-500">No sellers match filters.</p></Card>
            ) : (
              filteredSubscriptionSellers.map((seller) => {
                const meta = getSellerSubscriptionMeta(seller);
                return (
                  <Card key={seller._id} className="space-y-3 rounded-2xl p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900 dark:text-slate-100">{seller.businessName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{seller.phone}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className={`rounded-full border px-2 py-0.5 text-xs font-bold capitalize ${planBadgeClass(meta.plan)}`}>
                          {meta.plan}
                        </span>
                        <span className={`rounded-full border px-1.5 py-0.2 text-[10px] font-semibold uppercase ${subscriptionStatusBadgeClass(meta.status)}`}>
                          {meta.status}
                        </span>
                      </div>
                    </div>

                    {/* Validity Info */}
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-900/60 text-xs space-y-1.5 border border-slate-100 dark:border-slate-800">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-500 font-medium">Plan Expiry</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                          {meta.endDate
                            ? meta.endDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
                            : "N/A"}
                        </span>
                      </div>
                      {meta.remainingDays !== null ? (
                        <div className="flex justify-between items-center text-[11px]">
                          <span className="text-slate-400">Remaining</span>
                          <span className={meta.isExpired ? "text-rose-600 font-bold" : "text-emerald-600 font-bold"}>
                            {meta.isExpired ? "Expired" : `${meta.remainingDays} days left`}
                          </span>
                        </div>
                      ) : null}
                      {meta.addonStatus !== "NOT_ACTIVE" ? (
                        <div className="pt-1.5 border-t border-slate-200/60 dark:border-slate-800 flex justify-between items-center text-[11px]">
                          <span className="text-teal-700 dark:text-teal-300 font-semibold">Delivery Partner Add-on</span>
                          <span className={`px-1.5 py-0.2 rounded font-bold uppercase text-[9px] ${addonStatusBadgeClass(meta.addonStatus)}`}>
                            {meta.addonStatus}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    {/* Actions */}
                    <div>
                      <Button
                        variant="secondary"
                        className="w-full px-2.5 py-1.5 text-xs"
                        onClick={() => void sendSubscriptionEmail(seller._id)}
                        disabled={emailSendingId === seller._id}
                      >
                        <AppIcon name="mail" className="text-[12px]" />
                        {emailSendingId === seller._id ? "Sending…" : "Send Subscription Reminder Email"}
                      </Button>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {/* ─── TAB: PARTNER SPOTLIGHT OFFERS ─── */}
      {adminTab === "offers" ? (
        <div className="space-y-4">
          {/* Summary Stat Cards */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: "Total Offer Claims",
                value: partnerOffers.length,
                note: "Eligible quarterly Growth/Business sellers",
                icon: "sparkles",
              },
              {
                label: "Awaiting Assets",
                value: partnerOffers.filter(
                  (s) => (s.complimentaryOfferDetails?.status || "pending_assets") === "pending_assets"
                ).length,
                note: "Sellers yet to submit photos & USPs",
                icon: "pending",
              },
              {
                label: "In Review / Production",
                value: partnerOffers.filter((s) =>
                  ["assets_submitted", "in_production"].includes(
                    s.complimentaryOfferDetails?.status || ""
                  )
                ).length,
                note: "Scripting & editing 2 Reels",
                icon: "orders",
              },
              {
                label: "Reels / Ads Live",
                value: partnerOffers.filter((s) =>
                  ["reels_published", "ad_running", "completed"].includes(
                    s.complimentaryOfferDetails?.status || ""
                  )
                ).length,
                note: "Published or campaign running",
                icon: "active",
              },
            ].map((item) => (
              <Card key={item.label} className="rounded-[26px] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      {item.label}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.note}</p>
                  </div>
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-200 bg-teal-50 text-teal-700 shadow-sm dark:border-teal-800 dark:bg-teal-950 dark:text-teal-200">
                    <AppIcon
                      name={item.icon as Parameters<typeof AppIcon>[0]["name"]}
                      className="text-[26px]"
                    />
                  </span>
                </div>
                <p className="mt-5 text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {item.value}
                </p>
              </Card>
            ))}
          </div>

          {/* Filter Bar */}
          <Card className="space-y-3">
            <div className="grid gap-3 md:grid-cols-3">
              <InputField
                label="Search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Business, handle, phone, email"
                hint="Filter partner offer claims"
              />
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Fulfillment Status
                </span>
                <select
                  value={offerStatusFilter}
                  onChange={(e) => setOfferStatusFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Fulfillment Stages</option>
                  <option value="pending_assets">Pending Assets</option>
                  <option value="assets_submitted">Assets Submitted</option>
                  <option value="in_production">In Production</option>
                  <option value="reels_published">Reels Published</option>
                  <option value="ad_running">Meta Ad Running</option>
                  <option value="completed">Completed</option>
                </select>
              </label>
              <div className="flex items-end">
                <Button
                  variant="secondary"
                  onClick={() => void loadPartnerOffers()}
                  loading={partnerOffersLoading}
                  className="w-full py-2.5"
                >
                  <AppIcon name="refresh" className="text-[13px]" />
                  Refresh Offer List
                </Button>
              </div>
            </div>
          </Card>

          {/* Table (Desktop) */}
          <Card className="hidden p-0 md:block">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/80">
                  <tr className="text-xs uppercase text-slate-500">
                    <th className="px-4 py-3">Business</th>
                    <th className="px-4 py-3">Plan / Cycle</th>
                    <th className="px-4 py-3">Brand Handle & Assets</th>
                    <th className="px-4 py-3">Fulfillment Status</th>
                    <th className="px-4 py-3">Reels & Ad Progress</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {partnerOffersLoading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Loading partner offers...
                      </td>
                    </tr>
                  ) : partnerOffers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No partner spotlight offers found.
                      </td>
                    </tr>
                  ) : (
                    partnerOffers
                      .filter((s) => {
                        const status = s.complimentaryOfferDetails?.status || "pending_assets";
                        if (offerStatusFilter !== "all" && status !== offerStatusFilter) return false;
                        if (search) {
                          const q = search.toLowerCase();
                          return (
                            s.businessName?.toLowerCase().includes(q) ||
                            s.slug?.toLowerCase().includes(q) ||
                            s.phone?.toLowerCase().includes(q) ||
                            s.complimentaryOfferDetails?.socialHandle?.toLowerCase().includes(q)
                          );
                        }
                        return true;
                      })
                      .map((seller) => {
                        const d = seller.complimentaryOfferDetails || {};
                        const status = d.status || "pending_assets";
                        return (
                          <tr
                            key={seller._id}
                            className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                          >
                            <td className="px-4 py-3.5">
                              <p className="font-bold text-slate-900 dark:text-slate-100">
                                {seller.businessName}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                /{seller.slug} · {seller.phone}
                              </p>
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-block rounded-full border px-2 py-0.5 text-xs font-bold capitalize ${planBadgeClass(
                                  seller.currentPlan
                                )}`}
                              >
                                {seller.currentPlan}
                              </span>
                              <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                                {seller.billingCycle || "QUARTERLY"}
                              </p>
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="font-semibold text-slate-800 dark:text-slate-200 text-xs">
                                {d.socialHandle || <span className="text-slate-400">No handle</span>}
                              </p>
                              <div className="mt-1 flex items-center gap-1">
                                {(d.productImages || []).slice(0, 3).map((img, idx) => (
                                  <img
                                    key={idx}
                                    src={img}
                                    alt="thumb"
                                    className="h-6 w-6 rounded object-cover border border-slate-200"
                                  />
                                ))}
                                {(d.productImages || []).length > 3 && (
                                  <span className="text-[10px] text-slate-400 font-bold">
                                    +{(d.productImages || []).length - 3}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${offerStatusBadgeClass(
                                  status
                                )}`}
                              >
                                {offerStatusLabel(status)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-xs">
                              {d.reel1Url || d.reel2Url ? (
                                <div className="space-y-0.5">
                                  {d.reel1Url && (
                                    <a
                                      href={d.reel1Url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="block font-semibold text-teal-600 hover:underline"
                                    >
                                      Reel #1 ↗
                                    </a>
                                  )}
                                  {d.reel2Url && (
                                    <a
                                      href={d.reel2Url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="block font-semibold text-teal-600 hover:underline"
                                    >
                                      Reel #2 ↗
                                    </a>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">Not published</span>
                              )}
                              {d.metaAdCampaignId && (
                                <p className="mt-1 text-[11px] text-slate-500">
                                  Ad: {d.metaAdCampaignId} (₹{d.metaAdSpend || 500})
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <Button
                                variant="secondary"
                                onClick={() => openOfferEdit(seller)}
                                className="font-semibold text-xs px-2.5 py-1"
                              >
                                <AppIcon name="edit" className="text-[12px]" />
                                Manage
                              </Button>
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {partnerOffers
              .filter((s) => {
                const status = s.complimentaryOfferDetails?.status || "pending_assets";
                if (offerStatusFilter !== "all" && status !== offerStatusFilter) return false;
                return true;
              })
              .map((seller) => {
                const d = seller.complimentaryOfferDetails || {};
                const status = d.status || "pending_assets";
                return (
                  <Card key={seller._id} className="space-y-3 rounded-2xl p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900 dark:text-slate-100">
                          {seller.businessName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {seller.phone} · {d.socialHandle || "No handle"}
                        </p>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs font-bold ${offerStatusBadgeClass(
                          status
                        )}`}
                      >
                        {offerStatusLabel(status)}
                      </span>
                    </div>

                    <Button
                      variant="secondary"
                      onClick={() => openOfferEdit(seller)}
                      className="w-full text-xs font-semibold px-2.5 py-1.5"
                    >
                      <AppIcon name="edit" className="text-[12px]" /> Manage Offer Fulfillment
                    </Button>
                  </Card>
                );
              })}
          </div>
        </div>
      ) : null}

      {/* Offer Fulfillment Management Modal */}
      {selectedOfferSeller && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div>
                <h3 className="font-heading text-lg font-bold text-slate-900 dark:text-slate-100">
                  Manage Offer: {selectedOfferSeller.businessName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Plan: {selectedOfferSeller.currentPlan} ({selectedOfferSeller.billingCycle || "QUARTERLY"}) · {selectedOfferSeller.phone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOfferSeller(null)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <AppIcon name="close" className="text-[18px]" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Submitted Assets Card */}
              <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-900/60 dark:bg-teal-950/20 space-y-2">
                <p className="font-bold uppercase tracking-wider text-teal-900 dark:text-teal-200">
                  Submitted Brand Assets
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <span className="font-semibold text-slate-600 dark:text-slate-400">Instagram Handle:</span>{" "}
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {selectedOfferSeller.complimentaryOfferDetails?.socialHandle || "Not provided"}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-600 dark:text-slate-400">Target Audience:</span>{" "}
                    <span className="text-slate-900 dark:text-slate-100">
                      {selectedOfferSeller.complimentaryOfferDetails?.targetAudience || "General"}
                    </span>
                  </div>
                </div>

                {selectedOfferSeller.complimentaryOfferDetails?.uspHighlights && (
                  <div>
                    <span className="font-semibold text-slate-600 dark:text-slate-400">USPs / Storyline:</span>
                    <p className="mt-0.5 rounded-lg bg-white p-2 text-slate-800 dark:bg-slate-900 dark:text-slate-200">
                      {selectedOfferSeller.complimentaryOfferDetails.uspHighlights}
                    </p>
                  </div>
                )}

                {selectedOfferSeller.complimentaryOfferDetails?.additionalNotes && (
                  <div>
                    <span className="font-semibold text-slate-600 dark:text-slate-400">Seller Notes:</span>
                    <p className="mt-0.5 rounded-lg bg-white p-2 text-slate-800 dark:bg-slate-900 dark:text-slate-200">
                      {selectedOfferSeller.complimentaryOfferDetails.additionalNotes}
                    </p>
                  </div>
                )}

                {/* Images */}
                <div className="pt-1">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Uploaded Photos:</span>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {(selectedOfferSeller.complimentaryOfferDetails?.productImages || []).length === 0 ? (
                      <span className="text-slate-400">No images submitted yet.</span>
                    ) : (
                      selectedOfferSeller.complimentaryOfferDetails?.productImages?.map((img, i) => (
                        <a
                          key={i}
                          href={img}
                          target="_blank"
                          rel="noreferrer"
                          className="group relative h-16 w-16 overflow-hidden rounded-xl border border-slate-200"
                        >
                          <img src={img} alt="asset" className="h-full w-full object-cover group-hover:scale-105 transition" />
                        </a>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Fulfillment Update Form */}
              <form onSubmit={handleSaveOfferDetails} id="offer-edit-form" className="space-y-3 pt-2">
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">
                    Fulfillment Status
                  </span>
                  <select
                    value={offerEditForm.status}
                    onChange={(e) => setOfferEditForm({ ...offerEditForm, status: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-teal-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="pending_assets">Awaiting Brand Assets</option>
                    <option value="assets_submitted">Assets Submitted · Under Review</option>
                    <option value="in_production">In Production · Scripting/Editing Reels</option>
                    <option value="reels_published">2 Reels Live on Instagram</option>
                    <option value="ad_running">₹500 Meta Ad Campaign Live</option>
                    <option value="completed">Offer Completed</option>
                  </select>
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <InputField
                    label="Reel #1 Instagram URL"
                    placeholder="https://www.instagram.com/reel/..."
                    value={offerEditForm.reel1Url}
                    onChange={(e) => setOfferEditForm({ ...offerEditForm, reel1Url: e.target.value })}
                  />
                  <InputField
                    label="Reel #2 Instagram URL"
                    placeholder="https://www.instagram.com/reel/..."
                    value={offerEditForm.reel2Url}
                    onChange={(e) => setOfferEditForm({ ...offerEditForm, reel2Url: e.target.value })}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <InputField
                    label="Meta Ad Campaign ID"
                    placeholder="e.g. act_123456789"
                    value={offerEditForm.metaAdCampaignId}
                    onChange={(e) => setOfferEditForm({ ...offerEditForm, metaAdCampaignId: e.target.value })}
                  />
                  <InputField
                    label="Meta Ad Spend (₹)"
                    type="number"
                    value={String(offerEditForm.metaAdSpend)}
                    onChange={(e) => setOfferEditForm({ ...offerEditForm, metaAdSpend: Number(e.target.value) || 500 })}
                  />
                </div>

                <InputField
                  label="Internal Notes / Ad Notes"
                  placeholder="Notes for marketing team..."
                  value={offerEditForm.metaAdNotes}
                  onChange={(e) => setOfferEditForm({ ...offerEditForm, metaAdNotes: e.target.value })}
                />
              </form>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
              <Button variant="secondary" onClick={() => setSelectedOfferSeller(null)} disabled={offerSaving}>
                Cancel
              </Button>
              <Button
                variant="primary"
                type="submit"
                form="offer-edit-form"
                loading={offerSaving}
                disabled={offerSaving}
              >
                <AppIcon name="check" className="text-[14px]" /> Save Changes
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 3: PLATFORM REVENUE ─── */}
      {adminTab === "revenue" ? (
        <Card className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Platform Revenue</p>
              <h2 className="mt-1 font-heading text-xl font-bold text-slate-900 dark:text-slate-100">Commission and settlement tracking</h2>
            </div>
            <Button variant="secondary" onClick={() => void loadPlatformFinance()} loading={financeLoading} className="w-full sm:w-auto">
              <AppIcon name="refresh" className="text-[13px]" />
              Refresh
            </Button>
          </div>

          <div className="grid gap-3 lg:grid-cols-[1fr_1.2fr]">
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Current commission percentage</span>
                <div className="flex gap-2">
                  <input
                    value={commissionInput}
                    onChange={(e) => setCommissionInput(e.target.value)}
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <Button onClick={() => void updateCommission()} loading={financeActionLoading === "commission"}>
                    Save
                  </Button>
                </div>
              </label>
              <p className="mt-4 text-3xl font-bold text-slate-900 dark:text-white">₹{Number(platformFinance?.totalPlatformRevenue || 0).toLocaleString("en-IN")}</p>
              <p className="mt-1 text-xs text-slate-500">Total platform revenue from stored commission ledgers</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {(platformFinance?.settlementTracking || []).slice(0, 6).map((row: any) => (
                <div key={row.status} className="rounded-2xl border border-slate-100 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/60">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{String(row.status || "unsettled").replace(/_/g, " ")}</p>
                  <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{row.count}</p>
                  <p className="mt-1 text-xs text-slate-500">Vendor ₹{Number(row.vendorAmount || 0).toLocaleString("en-IN")}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <div className="overflow-x-auto rounded-2xl border border-slate-100 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400 dark:bg-slate-900">
                  <tr>
                    <th className="px-3 py-2">Vendor</th>
                    <th className="px-3 py-2 text-right">Revenue</th>
                    <th className="px-3 py-2 text-right">Orders</th>
                  </tr>
                </thead>
                <tbody>
                  {(platformFinance?.revenueByVendor || []).slice(0, 8).map((row: any) => (
                    <tr key={row.sellerId} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-3 py-2 font-semibold text-slate-700 dark:text-slate-200">{row.businessName}</td>
                      <td className="px-3 py-2 text-right">₹{Number(row.revenue || 0).toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2 text-right">{row.orders}</td>
                    </tr>
                  ))}
                  {(platformFinance?.revenueByVendor || []).length === 0 ? (
                    <tr><td colSpan={3} className="px-3 py-8 text-center text-slate-500">No platform revenue yet.</td></tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-100 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400 dark:bg-slate-900">
                  <tr>
                    <th className="px-3 py-2">Order</th>
                    <th className="px-3 py-2">Vendor</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {settlementLogs.slice(0, 8).map((order: any) => (
                    <tr key={order._id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-3 py-2 font-mono text-slate-600">{String(order._id).slice(-8)}</td>
                      <td className="px-3 py-2">{order.seller?.businessName || "Unknown"}</td>
                      <td className="px-3 py-2 capitalize">{String(order.settlementStatus || order.transferStatus || "unsettled").replace(/_/g, " ")}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => void retrySettlement(order._id)}
                          disabled={order.settlementStatus === "processed" || financeActionLoading === order._id}
                          className="rounded-lg border border-slate-200 px-2 py-1 font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
                        >
                          Retry
                        </button>
                      </td>
                    </tr>
                  ))}
                  {settlementLogs.length === 0 ? (
                    <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-500">No settlements yet.</td></tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 p-3 dark:border-slate-800">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Recent audit logs</p>
            <div className="mt-2 grid gap-2 md:grid-cols-2">
              {auditLogs.slice(0, 4).map((log: any) => (
                <div key={log._id} className="rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-900">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">{String(log.action || "").replace(/_/g, " ")}</p>
                  <p className="mt-0.5 text-slate-500">{new Date(log.createdAt).toLocaleString("en-IN")}</p>
                </div>
              ))}
              {auditLogs.length === 0 ? <p className="text-sm text-slate-500">No audit logs yet.</p> : null}
            </div>
          </div>
        </Card>
      ) : null}

      {/* Seller detail modal */}
      {selectedSeller ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={closeSellerDetail}
        >
          <div
            className="flex max-h-[min(100dvh,940px)] w-full max-w-4xl flex-col overflow-hidden rounded-t-[24px] border border-slate-200/80 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.2)] sm:max-h-[94vh] sm:rounded-[28px] dark:border-slate-800 dark:bg-slate-950"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 border-b border-slate-200 bg-gradient-to-r from-white via-teal-50/60 to-sky-50/50 px-4 py-3 dark:border-slate-800 dark:from-slate-950 dark:via-slate-900 dark:to-slate-900 sm:px-6 sm:py-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {selectedSeller.businessLogo ? (
                    <img
                      src={selectedSeller.businessLogo}
                      alt=""
                      className="h-11 w-auto max-w-[44px] shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1 sm:h-14 sm:max-w-[56px] sm:rounded-2xl dark:border-slate-700"
                    />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-base font-bold text-teal-700 sm:h-14 sm:w-14 sm:rounded-2xl sm:text-lg dark:border-slate-700 dark:bg-slate-900">
                      {(selectedSeller.businessName || "?").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300 sm:text-xs">
                      Seller review
                    </p>
                    <h3 className="mt-0.5 font-heading text-lg font-bold leading-tight text-slate-900 dark:text-slate-100 sm:mt-1 sm:text-2xl">
                      {selectedSeller.businessName || "Unnamed business"}
                    </h3>
                    <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 sm:mt-2 sm:flex sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-1 sm:space-y-0 sm:text-xs">
                      <p className="truncate">
                        Slug:{" "}
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {selectedSeller.slug || "—"}
                        </span>
                      </p>
                      {selectedSeller.phone ? <p className="truncate">{selectedSeller.phone}</p> : null}
                      {selectedSeller.businessEmail ? (
                        <p className="truncate">{selectedSeller.businessEmail}</p>
                      ) : null}
                      {selectedSeller.createdAt ? (
                        <p>Joined {new Date(selectedSeller.createdAt).toLocaleDateString("en-IN")}</p>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
                  {selectedSeller.slug ? (
                    <a
                      href={getAdminPreviewUrl(selectedSeller)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs font-semibold text-teal-700 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300 sm:py-2"
                    >
                      <AppIcon name="website" className="text-[13px]" />
                      Preview
                    </a>
                  ) : null}
                  <Button
                    variant="secondary"
                    onClick={closeSellerDetail}
                    className={`px-3 py-2.5 text-xs sm:py-2 ${selectedSeller.slug ? "" : "col-span-2"}`}
                  >
                    <AppIcon name="close" className="text-[12px]" />
                    Close
                  </Button>
                </div>
              </div>
            </div>

            <div ref={modalScrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3 sm:space-y-4 sm:px-6 sm:py-5">
              {loadingSellerDetail ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                  Loading full seller profile…
                </div>
              ) : null}
              {/* Subscriptions & Add-ons Overview */}
              {(() => {
                const meta = getSellerSubscriptionMeta(selectedSeller);
                return (
                  <SectionCard
                    eyebrow="Plan & Features"
                    title="Subscription & Add-ons"
                    icon={
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-orange-600 text-sm dark:bg-orange-950/60">
                        ⚡
                      </span>
                    }
                  >
                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                          <p className="text-[11px] font-semibold uppercase text-slate-400">Current Plan</p>
                          <div className="mt-1 flex items-center gap-2">
                            <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold capitalize ${planBadgeClass(meta.plan)}`}>
                              {meta.plan}
                            </span>
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${subscriptionStatusBadgeClass(meta.status)}`}>
                              {meta.status}
                            </span>
                          </div>
                        </div>

                        <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                          <p className="text-[11px] font-semibold uppercase text-slate-400">Plan Expiration</p>
                          <p className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">
                            {meta.endDate
                              ? meta.endDate.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
                              : "Not active"}
                          </p>
                          {meta.remainingDays !== null ? (
                            <p className={`text-xs font-semibold mt-0.5 ${meta.isExpired ? "text-rose-600" : "text-emerald-600"}`}>
                              {meta.isExpired ? "Expired" : `${meta.remainingDays} days left`}
                            </p>
                          ) : null}
                        </div>

                        <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                          <p className="text-[11px] font-semibold uppercase text-slate-400">Delivery Add-on</p>
                          <div className="mt-1 flex items-center gap-2">
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${addonStatusBadgeClass(meta.addonStatus)}`}>
                              {meta.addonStatus}
                            </span>
                            {meta.isAddonActive && meta.addonRemainingDays !== null ? (
                              <span className="text-xs font-semibold text-emerald-600">
                                {meta.addonRemainingDays}d left
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {meta.pickupLocation || meta.courierPreference ? (
                        <div className="grid gap-3 sm:grid-cols-2 pt-1">
                          <DetailCell label="Shiprocket Pickup Location" value={meta.pickupLocation} />
                          <DetailCell label="Courier Preference" value={meta.courierPreference} />
                        </div>
                      ) : null}

                      <div className="flex justify-end pt-1">
                        <Button
                          variant="secondary"
                          onClick={() => void sendSubscriptionEmail(selectedSeller._id)}
                          disabled={emailSendingId === selectedSeller._id}
                          className="text-xs"
                        >
                          <AppIcon name="mail" className="text-[13px]" />
                          {emailSendingId === selectedSeller._id ? "Sending…" : "Send Subscription Reminder Email"}
                        </Button>
                      </div>
                    </div>
                  </SectionCard>
                );
              })()}

              <SectionCard
                eyebrow="Registered details"
                title="Business profile"
                icon={
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-teal-600 text-sm dark:bg-teal-950/60">
                    🏢
                  </span>
                }
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <DetailCell label="Business name" value={selectedSeller.businessName} />
                  <DetailCell label="Category" value={selectedSeller.businessCategory} />
                  <DetailCell label="Business email" value={selectedSeller.businessEmail} />
                  <DetailCell label="Registered phone" value={selectedSeller.phone} />
                  <DetailCell label="GST number" value={selectedSeller.businessGST} />
                  <DetailCell label="PAN" value={selectedSeller.pan} />
                  <DetailCell label="PAN holder" value={selectedSeller.panHolderName} />
                  <DetailCell label="PAN verification" value={selectedSeller.panVerificationStatus} />
                  <DetailCell label="KYC status" value={selectedSeller.kycStatus} />
                  <DetailCell label="Payout status" value={selectedSeller.payoutStatus} />
                  <DetailCell label="Business address" value={selectedSeller.businessAddress} />
                </div>
              </SectionCard>

              <SectionCard
                title="Bank & payments"
                icon={
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 text-sm dark:bg-emerald-950/50">
                    ₹
                  </span>
                }
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <DetailCell label="UPI ID" value={selectedSeller.upiId} />
                  <DetailCell label="Account holder" value={selectedSeller.bankAccountName} />
                  <DetailCell label="Bank name" value={selectedSeller.bankName} />
                  <DetailCell label="Account number" value={selectedSeller.bankAccountNumber} />
                  <DetailCell label="IFSC code" value={selectedSeller.bankIfsc} />
                </div>
              </SectionCard>

              <SectionCard
                title="Contact details"
                icon={
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-600 text-white">
                    <AppIcon name="phone" className="text-[10px]" />
                  </span>
                }
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <DetailCell label="WhatsApp" value={selectedSeller.whatsappNumber} />
                  <DetailCell label="Call number" value={selectedSeller.callNumber} />
                </div>
              </SectionCard>

              <SectionCard
                title="Store settings"
                icon={
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 text-sm dark:bg-indigo-950/50">
                    <AppIcon name="store" className="text-[12px]" />
                  </span>
                }
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <DetailCell label="Payment mode" value={formatPaymentMode(selectedSeller.paymentMode)} />
                  <DetailCell label="Delivery mode" value={formatDeliveryMode(selectedSeller.deliveryMode)} />
                  <DetailCell
                    label="Default delivery charge"
                    value={
                      selectedSeller.defaultDeliveryCharge != null
                        ? `₹${selectedSeller.defaultDeliveryCharge}`
                        : ""
                    }
                  />
                  <DetailCell
                    label="Free delivery above"
                    value={
                      selectedSeller.freeDeliveryThreshold != null
                        ? `₹${selectedSeller.freeDeliveryThreshold}`
                        : ""
                    }
                  />
                  <DetailCell
                    label="Store published"
                    value={selectedSeller.storePublished ? "Yes" : "No"}
                  />
                  <DetailCell
                    label="Approved by"
                    value={selectedSeller.approvedBy}
                  />
                </div>
              </SectionCard>

              <SectionCard
                title="Branding"
                icon={
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-violet-600 text-sm dark:bg-violet-950/50">
                    ✦
                  </span>
                }
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Business logo</p>
                    {selectedSeller.businessLogo ? (
                      <a href={selectedSeller.businessLogo} target="_blank" rel="noreferrer" className="block">
                        <img
                          src={selectedSeller.businessLogo}
                          alt="Business logo"
                          className="h-32 w-full rounded-xl border border-slate-200 bg-white object-contain dark:border-slate-700"
                        />
                      </a>
                    ) : (
                      <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">
                        Not uploaded
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Favicon</p>
                    {selectedSeller.favicon ? (
                      <a href={selectedSeller.favicon} target="_blank" rel="noreferrer" className="inline-block">
                        <img
                          src={selectedSeller.favicon}
                          alt="Favicon"
                          className="h-24 w-24 rounded-xl border border-slate-200 bg-white object-contain dark:border-slate-700"
                        />
                      </a>
                    ) : (
                      <div className="flex h-24 w-24 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">
                        Not uploaded
                      </div>
                    )}
                  </div>
                </div>
              </SectionCard>

              <SectionCard
                title="Razorpay linked account"
                eyebrow="Route onboarding"
                icon={
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-teal-600 text-sm dark:bg-teal-950/50">
                    ₹
                  </span>
                }
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${linkedAccountStatusBadge(selectedSeller.linkedAccountOnboardingStatus)}`}>
                      {formatLinkedAccountStatus(selectedSeller.linkedAccountOnboardingStatus)}
                    </span>
                    {selectedSeller.razorpayAccountStatus ? (
                      <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                        Account: {selectedSeller.razorpayAccountStatus}
                      </span>
                    ) : null}
                  </div>
                  {selectedSeller.razorpayAccountId ? (
                    <button
                      type="button"
                      disabled={sellerActionLoading === "retry-linked"}
                      onClick={() => void linkRazorpayAccount(selectedSeller._id, selectedSeller.razorpayAccountId || "")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <AppIcon name="refresh" className="text-[12px]" />
                      {sellerActionLoading === "retry-linked" ? "Syncing…" : "Sync from Razorpay"}
                    </button>
                  ) : null}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <DetailCell label="Linked account ID" value={selectedSeller.razorpayAccountId} />
                  <DetailCell label="Reference ID" value={selectedSeller.razorpayReferenceId} />
                  <DetailCell label="Stakeholder ID" value={selectedSeller.razorpayStakeholderId} />
                  <DetailCell label="Route product ID" value={selectedSeller.razorpayProductId} />
                  <DetailCell label="Payout status" value={selectedSeller.payoutStatus} />
                  <DetailCell
                    label="Linked account created"
                    value={
                      selectedSeller.razorpayLinkedAccountCreatedAt
                        ? new Date(selectedSeller.razorpayLinkedAccountCreatedAt).toLocaleString("en-IN")
                        : ""
                    }
                  />
                </div>
                {selectedSeller.razorpayOnboardingError ? (
                  <div className="mt-4 space-y-3">
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                      <p className="font-semibold">Last onboarding error</p>
                      <p className="mt-1">{selectedSeller.razorpayOnboardingError}</p>
                    </div>
                    {/* Manual link — shown when email-conflict blocks automatic provisioning */}
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 dark:border-amber-800 dark:bg-amber-950/30">
                      <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">Manual Razorpay account link</p>
                      <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                        If the error says <em>"email already exists"</em>, find the existing account ID in the{" "}
                        <a href="https://dashboard.razorpay.com/app/route/linked-accounts" target="_blank" rel="noreferrer" className="underline">Razorpay Route dashboard</a>{" "}
                        and paste it below.
                      </p>
                      <div className="mt-3 flex gap-2">
                        <input
                          id="manual-rzp-account-id"
                          type="text"
                          value={manualRzpAccountId}
                          onChange={(e) => setManualRzpAccountId(e.target.value)}
                          placeholder="acc_XXXXXXXXXXXXXXXXX"
                          className="flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:border-amber-500 focus:outline-none dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <button
                          id="btn-manual-link-rzp"
                          disabled={!manualRzpAccountId.trim() || sellerActionLoading === "retry-linked"}
                          onClick={() => linkRazorpayAccount(selectedSeller._id, manualRzpAccountId)}
                          className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-50 transition-colors"
                        >
                          {sellerActionLoading === "retry-linked" ? "Linking…" : "Link"}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </SectionCard>

              <SectionCard
                title="KYC documents"
                icon={
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600 text-sm dark:bg-amber-950/50">
                    🪪
                  </span>
                }
              >
                <p className="-mt-2 mb-4 text-xs text-slate-500">
                  Verify identity and address proofs before approving the store.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <DocumentPreview
                    label="PAN document"
                    hint="PAN card document when provided"
                    url={selectedSeller.panDocumentUrl}
                    token={token}
                  />
                  <DocumentPreview
                    label="ID proof"
                    hint="Aadhaar, PAN, Passport, Voter ID, Driving Licence"
                    url={selectedSeller.idProofUrl}
                    token={token}
                  />
                  <DocumentPreview
                    label="Address proof"
                    hint="Utility bill, bank statement, rental agreement"
                    url={selectedSeller.addressProofUrl}
                    token={token}
                  />
                </div>
              </SectionCard>

              <div className="grid gap-3 sm:grid-cols-2">
                <DetailCell
                  label="Publish requested"
                  value={
                    selectedSeller.publishRequestedAt
                      ? new Date(selectedSeller.publishRequestedAt).toLocaleString("en-IN")
                      : ""
                  }
                />
                <DetailCell
                  label="Approved at"
                  value={
                    selectedSeller.approvedAt
                      ? new Date(selectedSeller.approvedAt).toLocaleString("en-IN")
                      : ""
                  }
                />
              </div>

              {/* Mobile review actions — placed at bottom so Registered Details is first visible */}
              <div className="sm:hidden">
                <div className="my-3 border-t border-slate-200 dark:border-slate-800" />
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">Review actions</p>
                <SellerReviewActionHandlers
                  seller={selectedSeller}
                  actionLoading={sellerActionLoading}
                  compact
                  confirmSellerAction={confirmSellerAction}
                  updateKycStatus={updateKycStatus}
                  updateApproval={updateApproval}
                  retryLinkedAccount={retryLinkedAccount}
                />
              </div>
            </div>

            <div className="hidden shrink-0 border-t border-slate-200 bg-gradient-to-b from-slate-50 to-white px-6 py-4 dark:border-slate-800 dark:from-slate-900 dark:to-slate-950 sm:block max-h-[45vh] overflow-y-auto">
              <SellerReviewActionHandlers
                seller={selectedSeller}
                actionLoading={sellerActionLoading}
                confirmSellerAction={confirmSellerAction}
                updateKycStatus={updateKycStatus}
                updateApproval={updateApproval}
                retryLinkedAccount={retryLinkedAccount}
              />
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
