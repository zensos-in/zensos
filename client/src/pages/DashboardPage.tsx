import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import axios from "axios";
import { QRCodeCanvas } from "qrcode.react";
import { api } from "../api/client";
import { AppIcon } from "../components/ui/AppIcon";
import { AddressFields } from "../components/forms/AddressFields";
import { OrderAddressCards } from "../components/orders/OrderAddressCards";
import { getOrderShippingSummary } from "../utils/orderAddresses";
import { openOrderPrintDocument } from "../utils/orderPrintDocument";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { SubscriptionExpiredModal } from "../components/SubscriptionExpiredModal";
import { SubscriptionReminderBanner } from "../components/SubscriptionReminderBanner";
import { DashboardSubscriptionWidget } from "../components/DashboardSubscriptionWidget";
import { ComplimentaryOfferWidget } from "../components/dashboard/ComplimentaryOfferWidget";
import { PricingDrawer } from "../components/PricingDrawer";
import { ShippingTab } from "../components/ShippingTab";
import { TrustBadgesTab } from "../components/TrustBadgesTab";
import { ShipmentTrackingModal } from "../components/ShipmentTrackingModal";
import { BUSINESS_CATEGORY_OPTIONS } from "../constants/businessCategories";
import { DEFAULT_POLICY_CONTENT } from "../constants/policyDefaults";
import {
  formatAddress,
  formatPhone,
  parseAddress,
  parsePhone,
  type AddressParts,
  type PhoneParts,
} from "../utils/contactFields";
import type { Order, OrderStatus, Product, Seller, SocialLink, Banner, PaymentMode, CouponCode } from "../types";
import { compressImage } from "../utils/imageCompressor";
import { uploadToR2 } from "../utils/r2Uploader";
import {
  getProductCategories,
  joinCategoryTags,
  productMatchesCategory,
} from "../utils/productCategories";

type Tab = "dashboard" | "store" | "trustBadges" | "products" | "inventory" | "orders" | "shipping" | "reports" | "earnings" | "profile" | "policies";
const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

function normalizePan(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
}

function isMaskedPanValue(value: string) {
  return String(value).includes("*");
}

type ProductFormVariant = {
  label: string;   // value / size  e.g. "500"
  uom: string;     // unit of measure e.g. "g", "ml", "Pack"
  amount: string;  // selling price
  mrp: string;
  stock: string;   // stock quantity
  isActive: boolean;
};

type ProductForm = {
  title: string; description: string; price: string; mrp: string; packSize: string; uom: string;
  imageUrls: string[]; imageDeleteUrls: string[]; notes: string; categories: string[]; categoryInput: string;
  variants: ProductFormVariant[]; isRecommended: boolean;
  trackInventory: boolean; stock: string;
};
const PRODUCT_TITLE_MAX_LENGTH = 60;
const emptyProductForm: ProductForm = {
  title: "", description: "", price: "", mrp: "", packSize: "", uom: "",
  imageUrls: [""], imageDeleteUrls: [""], notes: "", categories: [], categoryInput: "", variants: [], isRecommended: false,
  trackInventory: false, stock: "",
};

const statusClasses: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-700 border-amber-200",
  paid: "bg-sky-100 text-sky-700 border-sky-200",
  delivered: "bg-emerald-100 text-emerald-700 border-emerald-200",
  cancelled: "bg-rose-100 text-rose-700 border-rose-200",
};
const STATUS_DOT: Record<OrderStatus, string> = {
  pending: "bg-amber-400",
  paid: "bg-sky-500",
  delivered: "bg-emerald-500",
  cancelled: "bg-rose-500",
};
const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Pending",
  paid: "Paid",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
const ORDER_STATUSES: OrderStatus[] = ["pending", "paid", "delivered", "cancelled"];

const SOCIAL_PLATFORMS = ["Instagram", "Facebook", "Twitter/X", "YouTube", "LinkedIn", "Website", "Google Location", "Other"];

function getPlanLimits(planType?: string): { maxProducts: number; maxBanners: number; maxVariants: number } {
  switch (planType) {
    case "BUSINESS":
      return { maxProducts: 30, maxBanners: 5, maxVariants: 10 };
    case "GROWTH":
      return { maxProducts: 20, maxBanners: 3, maxVariants: 8 };
    case "STARTER":
    case "TRIAL":
    default:
      return { maxProducts: 10, maxBanners: 2, maxVariants: 5 };
  }
}

function reorderItems<T>(items: T[], fromIndex: number, toIndex: number) {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return items;
  }

  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

// ─── Reusable image upload field ─────────────────────────────────────────────
function ImageUploadField({
  value,
  onChange,
  onDeleteUrl,
  folder = "uploads",
  isPrivate = false,
  placeholder = "https://...",
}: {
  value: string;
  onChange: (url: string) => void;
  onDeleteUrl?: (deleteUrl: string) => void;
  folder?: string;
  isPrivate?: boolean;
  placeholder?: string;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError("");
    try {
      const compressedFile = await compressImage(file, 0.75, 1200, 1200, false);
      const isPrivateDoc = isPrivate || folder === "kyc";
      const { url, key } = await uploadToR2({
        file: compressedFile,
        folder,
        isPrivate: isPrivateDoc,
      });
      onChange(url);
      if (onDeleteUrl) {
        onDeleteUrl(key);
      }
    } catch (err: any) {
      console.error(err);
      setUploadError(err?.message || "Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="flex-1 min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
          placeholder={placeholder}
          value={value}
          onChange={e => onChange(e.target.value)}
        />
        <label
          className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 text-orange-700 px-4 py-2.5 text-sm font-semibold shadow-sm transition hover:bg-orange-100 dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400 dark:hover:bg-orange-950/60 ${uploading ? "pointer-events-none opacity-50" : ""}`}
        >
          <AppIcon name={uploading ? "pending" : "upload"} className="text-[20px]" />
          {uploading ? "Uploading..." : "Upload"}
          <input ref={fileRef} type="file" accept="image/*,.pdf" className="hidden" onChange={handleFile} />
        </label>
      </div>
      {uploadError && <p className="text-xs text-rose-600">{uploadError}</p>}
    </div>
  );
}

function SecureImagePreview({
  url,
  alt,
  className
}: {
  url: string;
  alt: string;
  className?: string;
}) {
  const trimmed = String(url || "").trim();
  const [viewUrl, setViewUrl] = useState("");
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
    api.get<{ viewUrl: string }>(`/upload/kyc-view-url?key=${encodeURIComponent(trimmed)}`)
      .then((res) => {
        if (res.data?.viewUrl) {
          setViewUrl(res.data.viewUrl);
        }
      })
      .catch((err) => console.error("Failed to load secure preview:", err))
      .finally(() => setLoading(false));
  }, [trimmed]);

  if (!trimmed) return null;

  if (loading) {
    return (
      <div className="flex h-28 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-100/60 text-xs text-slate-400">
        Loading...
      </div>
    );
  }

  if (!viewUrl) return null;

  return (
    <a href={viewUrl} target="_blank" rel="noreferrer">
      <img src={viewUrl} alt={alt} className={className} />
    </a>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function timeAgo(date: Date | null): string {
  if (!date) return "";
  const secs = Math.floor((Date.now() - date.getTime()) / 1000);
  if (secs < 5) return "just now";
  if (secs < 60) return `${secs}s ago`;
  return `${Math.floor(secs / 60)}m ago`;
}

function getVariantPriceKey(label: string, option: string) {
  return `${label}::${option}`;
}

function normalizeImageUrl(url: string) {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (/^(?:https?:|\/\/|data:|blob:|\/)/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function expandImageSource(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(expandImageSource);
  }

  const raw = String(value || "").trim();
  if (!raw) return [];

  if (raw.startsWith("[")) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.flatMap(expandImageSource);
      }
    } catch (_error) {
      // Fall through to string parsing below.
    }
  }

  if (raw.includes("\n")) {
    return raw.split(/\r?\n/).flatMap(expandImageSource);
  }

  if ((raw.match(/https?:\/\//gi) || []).length > 1) {
    return raw.split(/,(?=https?:\/\/)/i).flatMap(expandImageSource);
  }

  return [raw];
}

function getProductImages(product: Product): string[] {
  const list = Array.isArray(product.imageUrls) ? product.imageUrls : expandImageSource(product.imageUrls);
  const cleaned = list.flatMap(expandImageSource).map(normalizeImageUrl).filter(Boolean);
  if (cleaned.length > 0) return cleaned;
  const fallback = expandImageSource(product.imageUrl || "").map(normalizeImageUrl).filter(Boolean);
  return fallback;
}

function getOrderItems(order: Order) {
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items;
  }

  return order.product
    ? [{
      product: order.product,
      productTitle: order.product.title,
      productCategory: order.product.category,
      productImageUrl: order.product.imageUrl,
      variantId: "",
      variantTitle: "",
      selectedVariants: order.selectedVariants || {},
      unitPrice: order.quantity > 0 ? order.amount / order.quantity : order.amount,
      quantity: order.quantity,
      lineTotal: order.amount,
    }]
    : [];
}

function getOrderItemSummary(order: Order) {
  return getOrderItems(order)
    .map((item) => {
      const variantValues = Object.values(item.selectedVariants || {}).filter(Boolean);
      return `${item.productTitle}${variantValues.length ? ` (${variantValues.join("/")})` : ""} x${item.quantity}`;
    })
    .join(", ");
}

function getOrderPrimaryCategory(order: Order) {
  return getOrderItems(order)[0]?.productCategory || order.product?.category || "";
}

function getOrderCityPincode(order: Order): string {
  const address = getOrderShippingSummary(order) || "";
  const parsed = parseAddress(address);
  return [parsed.city, parsed.pincode].filter(Boolean).join(", ");
}

function getOrderProductNames(order: Order): string {
  const items = getOrderItems(order);
  if (items.length === 0) return "—";
  return items.map((item) => item.productTitle).filter(Boolean).join(", ");
}

// ─── DashboardPage ────────────────────────────────────────────────────────────
export function DashboardPage() {
  const { seller, logout, updateProfile, refreshProfile } = useAuth();
  const { t } = useI18n();
  const { showError, showSuccess } = useToast();

  const planLimits = useMemo(() => getPlanLimits(seller?.currentPlan), [seller?.currentPlan]);
  const { maxProducts, maxBanners, maxVariants } = planLimits;
  const isBusinessPlan = (seller?.currentPlan || "").toUpperCase() === "BUSINESS";

  const [tab, setTab] = useState<Tab>("dashboard");
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pricingOpen, setPricingOpen] = useState(false);
  const [shippingOrderId, setShippingOrderId] = useState<string | null>(null);
  const isShippingEnabled = Boolean(seller?.shiprocketPickupLocation || seller?.deliveryAddonStatus === "ACTIVE");

  // ── Product form + edit mode
  const [productForm, setProductForm] = useState<ProductForm>(emptyProductForm);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isSubmittingProduct, setIsSubmittingProduct] = useState(false);

  // ── Profile form
  const [profileName, setProfileName] = useState(seller?.businessName || "");
  const [profileEmail, setProfileEmail] = useState(seller?.businessEmail || "");
  const [profileUpi, setProfileUpi] = useState(seller?.upiId || "");
  const [profileAddress, setProfileAddress] = useState<AddressParts>(parseAddress(seller?.businessAddress || ""));
  const [profileGST, setProfileGST] = useState(seller?.businessGST || "");
  const [profilePAN, setProfilePAN] = useState(seller?.pan || "");
  const [profilePANHolderName, setProfilePANHolderName] = useState(seller?.panHolderName || "");
  const [profilePANDocumentUrl, setProfilePANDocumentUrl] = useState(seller?.panDocumentUrl || "");
  const [profilePANDocumentDeleteUrl, setProfilePANDocumentDeleteUrl] = useState(seller?.panDocumentDeleteUrl || "");
  const normalizeBusinessTypeOption = (value?: string) =>
    value === "company" ? "private_limited" : value || "individual";
  const [profileBusinessType, setProfileBusinessType] = useState(
    normalizeBusinessTypeOption(seller?.businessType)
  );
  const [profileLogo, setProfileLogo] = useState(seller?.businessLogo || "");
  const [profileLogoDeleteUrl, setProfileLogoDeleteUrl] = useState(seller?.businessLogoDeleteUrl || "");
  const [profileFavicon, setProfileFavicon] = useState(seller?.favicon || "");
  const [profileFaviconDeleteUrl, setProfileFaviconDeleteUrl] = useState(seller?.faviconDeleteUrl || "");
  const [profileCategory, setProfileCategory] = useState(seller?.businessCategory || "");
  const [profileBankAccountName, setProfileBankAccountName] = useState(seller?.bankAccountName || "");
  const [profileBankName, setProfileBankName] = useState(seller?.bankName || "");
  const [profileBankAccountNumber, setProfileBankAccountNumber] = useState(seller?.bankAccountNumber || "");
  const [profileBankIfsc, setProfileBankIfsc] = useState(seller?.bankIfsc || "");
  const [profileIdProof, setProfileIdProof] = useState(seller?.idProofUrl || "");
  const [profileIdProofDeleteUrl, setProfileIdProofDeleteUrl] = useState(seller?.idProofDeleteUrl || "");
  const [profileAddressProof, setProfileAddressProof] = useState(seller?.addressProofUrl || "");
  const [profileAddressProofDeleteUrl, setProfileAddressProofDeleteUrl] = useState(seller?.addressProofDeleteUrl || "");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [privacyPolicy, setPrivacyPolicy] = useState<string>(DEFAULT_POLICY_CONTENT.privacyPolicy);
  const [returnRefundPolicy, setReturnRefundPolicy] = useState<string>(DEFAULT_POLICY_CONTENT.returnRefundPolicy);
  const [termsAndConditions, setTermsAndConditions] = useState<string>(DEFAULT_POLICY_CONTENT.termsAndConditions);
  const [isSavingPolicies, setIsSavingPolicies] = useState(false);

  // ── Delete confirmation states
  const [showDeleteProfileConfirm, setShowDeleteProfileConfirm] = useState(false);
  const [showDeleteStoreConfirm, setShowDeleteStoreConfirm] = useState(false);
  const [showDeleteProductConfirm, setShowDeleteProductConfirm] = useState(false);
  const [isDeletingProfile, setIsDeletingProfile] = useState(false);
  const [isDeletingStore, setIsDeletingStore] = useState(false);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);
  const [isSendingDeleteStoreOtp, setIsSendingDeleteStoreOtp] = useState(false);
  const [deleteStoreOtp, setDeleteStoreOtp] = useState("");
  const [deleteStoreOtpSentTo, setDeleteStoreOtpSentTo] = useState("");
  const [isSendingDeleteProfileOtp, setIsSendingDeleteProfileOtp] = useState(false);
  const [deleteProfileOtp, setDeleteProfileOtp] = useState("");
  const [deleteProfileOtpSentTo, setDeleteProfileOtpSentTo] = useState("");
  const [isSendingDeleteProductOtp, setIsSendingDeleteProductOtp] = useState(false);
  const [deleteProductOtp, setDeleteProductOtp] = useState("");
  const [deleteProductOtpSentTo, setDeleteProductOtpSentTo] = useState("");
  const [productPendingDelete, setProductPendingDelete] = useState<Product | null>(null);

  // ── Store options
  const [storeLogo, setStoreLogo] = useState(seller?.businessLogo || "");
  const [storeLogoDeleteUrl, setStoreLogoDeleteUrl] = useState(seller?.businessLogoDeleteUrl || "");
  const [storeFavicon, setStoreFavicon] = useState(seller?.favicon || "");
  const [storeFaviconDeleteUrl, setStoreFaviconDeleteUrl] = useState(seller?.faviconDeleteUrl || "");
  const [newBannerDeleteUrl, setNewBannerDeleteUrl] = useState("");
  const [storeWhatsapp, setStoreWhatsapp] = useState<PhoneParts>(parsePhone(seller?.whatsappNumber || ""));
  const [storeCall, setStoreCall] = useState<PhoneParts>(parsePhone(seller?.callNumber || ""));
  const [storeDeliveryMode, setStoreDeliveryMode] = useState<"always_free" | "flat_rate">(seller?.deliveryMode || "always_free");
  const [storeDeliveryCharge, setStoreDeliveryCharge] = useState<string>(String(seller?.defaultDeliveryCharge ?? 0));
  const [storeFreeDeliveryThreshold, setStoreFreeDeliveryThreshold] = useState<string>(String(seller?.freeDeliveryThreshold ?? 0));
  const [storePaymentMode, setStorePaymentMode] = useState<PaymentMode>(seller?.paymentMode || "prepaid_only");
  const [banners, setBanners] = useState<Banner[]>(seller?.banners || []);
  const [newBannerUrl, setNewBannerUrl] = useState("");
  const [newBannerTitle, setNewBannerTitle] = useState("");
  const [draggedBannerIndex, setDraggedBannerIndex] = useState<number | null>(null);
  const [dragOverBannerIndex, setDragOverBannerIndex] = useState<number | null>(null);
  const [socialLinks, setSocialLinks] = useState<SocialLink[]>(seller?.socialLinks || []);
  const [newSocialPlatform, setNewSocialPlatform] = useState("Instagram");
  const [newSocialTitle, setNewSocialTitle] = useState("");
  const [newSocialUrl, setNewSocialUrl] = useState("");
  const [isSavingStore, setIsSavingStore] = useState(false);
  const [isPublishingStore, setIsPublishingStore] = useState(false);
  const [instagramReels, setInstagramReels] = useState<string[]>(seller?.instagramReels || []);
  const [newReelUrl, setNewReelUrl] = useState("");
  const [draggedReelIndex, setDraggedReelIndex] = useState<number | null>(null);
  const [dragOverReelIndex, setDragOverReelIndex] = useState<number | null>(null);
  const [couponCodes, setCouponCodes] = useState<CouponCode[]>(seller?.couponCodes || []);
  const [newCouponCode, setNewCouponCode] = useState("");
  const [newCouponDiscount, setNewCouponDiscount] = useState<number>(10);

  // ── Categories
  const [categories, setCategories] = useState<string[]>(seller?.categories || []);

  // ── Reports
  type ReportPreset = "7d" | "15d" | "1m" | "this_month" | "last_month" | "90d" | "1y" | "max" | "custom";
  type ReportDuration = { preset: ReportPreset; startDate?: string; endDate?: string };
  const [reportDuration, setReportDuration] = useState<ReportDuration>({ preset: "1m" });
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [report, setReport] = useState<{
    totalOrders: number; totalRevenue: number;
    topProducts: { title: string; unitsSold: number; revenue: number }[];
  } | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  // ── Real-time order refresh
  const ordersIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const dashboardDataRequestRef = useRef<Promise<void> | null>(null);
  const [ordersLastUpdated, setOrdersLastUpdated] = useState<Date | null>(null);
  const [, forceTickUpdate] = useState(0);

  // ── Order search / filter / modal
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatus | "">("");
  const [orderCategoryFilter, setOrderCategoryFilter] = useState("");
  const [showOrderFilter, setShowOrderFilter] = useState(false);
  const [viewingOrder, setViewingOrder] = useState<Order | null>(null);
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);

  const [copyFeedback, setCopyFeedback] = useState("");
  const storeQrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // ── Inventory tab state
  const [inventorySearch, setInventorySearch] = useState("");
  const [inventoryFilter, setInventoryFilter] = useState<"all" | "in_stock" | "low_stock" | "out_of_stock">("all");
  const [inventoryCategory, setInventoryCategory] = useState("");
  const [inventoryStockDrafts, setInventoryStockDrafts] = useState<Record<string, number>>({});
  const [inventoryUpdatingKey, setInventoryUpdatingKey] = useState<string | null>(null);

  async function handleQuickStockUpdate(
    productId: string,
    variantId: string | undefined,
    rowKey: string,
    newStock: number,
    isOutOfStock?: boolean
  ) {
    setInventoryUpdatingKey(rowKey);
    try {
      const stockVal = Math.max(0, newStock);
      const res = await api.patch<{ product: Product }>(`/products/${productId}/stock`, {
        variantId,
        stock: stockVal,
        isOutOfStock: isOutOfStock !== undefined ? isOutOfStock : stockVal <= 0,
      });

      if (res.data?.product) {
        setProducts((prev) =>
          prev.map((p) => (p._id === productId ? res.data.product : p))
        );
      }
      setSuccess("Stock updated successfully.");
    } catch {
      setError("Unable to update stock quantity.");
    } finally {
      setInventoryUpdatingKey(null);
    }
  }

  // Sync seller into local form state without clobbering unsaved edits on background refreshes
  const lastSyncedSellerRef = useRef<Seller | null>(null);
  useEffect(() => {
    if (!seller) {
      lastSyncedSellerRef.current = null;
      return;
    }

    const prev = lastSyncedSellerRef.current;
    const isNewSeller = !prev || prev._id !== seller._id;
    const changed = <K extends keyof Seller>(key: K) => isNewSeller || prev[key] !== seller[key];
    const jsonChanged = <K extends keyof Seller>(key: K) =>
      isNewSeller || JSON.stringify(prev[key] ?? null) !== JSON.stringify(seller[key] ?? null);

    if (changed("businessName")) setProfileName(seller.businessName || "");
    if (changed("businessEmail")) setProfileEmail(seller.businessEmail || "");
    if (changed("upiId")) setProfileUpi(seller.upiId || "");
    if (changed("businessAddress")) setProfileAddress(parseAddress(seller.businessAddress || ""));
    if (changed("businessGST")) setProfileGST(seller.businessGST || "");
    if (changed("pan")) setProfilePAN(seller.pan || "");
    if (changed("panHolderName")) setProfilePANHolderName(seller.panHolderName || "");
    if (changed("panDocumentUrl")) setProfilePANDocumentUrl(seller.panDocumentUrl || "");
    if (changed("panDocumentDeleteUrl")) setProfilePANDocumentDeleteUrl(seller.panDocumentDeleteUrl || "");
    if (changed("businessType")) {
      setProfileBusinessType(normalizeBusinessTypeOption(seller.businessType));
    }
    if (changed("businessLogo")) {
      setProfileLogo(seller.businessLogo || "");
      setStoreLogo(seller.businessLogo || "");
    }
    if (changed("businessLogoDeleteUrl")) {
      setProfileLogoDeleteUrl(seller.businessLogoDeleteUrl || "");
      setStoreLogoDeleteUrl(seller.businessLogoDeleteUrl || "");
    }
    if (changed("favicon")) {
      setProfileFavicon(seller.favicon || "");
      setStoreFavicon(seller.favicon || "");
    }
    if (changed("faviconDeleteUrl")) {
      setProfileFaviconDeleteUrl(seller.faviconDeleteUrl || "");
      setStoreFaviconDeleteUrl(seller.faviconDeleteUrl || "");
    }
    if (changed("businessCategory")) setProfileCategory(seller.businessCategory || "");
    if (changed("bankAccountName")) setProfileBankAccountName(seller.bankAccountName || "");
    if (changed("bankName")) setProfileBankName(seller.bankName || "");
    if (changed("bankAccountNumber")) setProfileBankAccountNumber(seller.bankAccountNumber || "");
    if (changed("bankIfsc")) setProfileBankIfsc(seller.bankIfsc || "");
    if (changed("idProofUrl")) setProfileIdProof(seller.idProofUrl || "");
    if (changed("idProofDeleteUrl")) setProfileIdProofDeleteUrl(seller.idProofDeleteUrl || "");
    if (changed("addressProofUrl")) setProfileAddressProof(seller.addressProofUrl || "");
    if (changed("addressProofDeleteUrl")) setProfileAddressProofDeleteUrl(seller.addressProofDeleteUrl || "");
    if (changed("whatsappNumber")) setStoreWhatsapp(parsePhone(seller.whatsappNumber || ""));
    if (changed("callNumber")) setStoreCall(parsePhone(seller.callNumber || ""));
    if (changed("deliveryMode")) setStoreDeliveryMode(seller.deliveryMode || "always_free");
    if (changed("defaultDeliveryCharge")) setStoreDeliveryCharge(String(seller.defaultDeliveryCharge ?? 0));
    if (changed("freeDeliveryThreshold")) setStoreFreeDeliveryThreshold(String(seller.freeDeliveryThreshold ?? 0));
    if (changed("paymentMode")) setStorePaymentMode(seller.paymentMode || "prepaid_only");
    if (jsonChanged("banners")) {
      setBanners(seller.banners || []);
      setDraggedBannerIndex(null);
      setDragOverBannerIndex(null);
    }
    if (jsonChanged("socialLinks")) setSocialLinks(seller.socialLinks || []);
    if (jsonChanged("categories")) setCategories(seller.categories || []);
    if (changed("privacyPolicy")) setPrivacyPolicy(seller.privacyPolicy || DEFAULT_POLICY_CONTENT.privacyPolicy);
    if (changed("returnRefundPolicy")) setReturnRefundPolicy(seller.returnRefundPolicy || DEFAULT_POLICY_CONTENT.returnRefundPolicy);
    if (changed("termsAndConditions")) setTermsAndConditions(seller.termsAndConditions || DEFAULT_POLICY_CONTENT.termsAndConditions);
    if (jsonChanged("instagramReels")) {
      setInstagramReels(seller.instagramReels || []);
      setDraggedReelIndex(null);
      setDragOverReelIndex(null);
    }
    if (jsonChanged("couponCodes")) setCouponCodes(seller.couponCodes || []);

    lastSyncedSellerRef.current = seller;
  }, [seller]);

  function loadData() {
    // A tab change, manual refresh, or Strict Mode can call this together.
    // Reuse the active request so each endpoint is requested only once.
    if (dashboardDataRequestRef.current) return dashboardDataRequestRef.current;

    const request = (async () => {
      setLoading(true); setError("");
      try {
        const [pr, or] = await Promise.all([
          api.get<{ products: Product[] }>("/products/my"),
          api.get<{ orders: Order[] }>("/orders/my"),
        ]);
        setProducts(pr.data.products);
        setOrders(or.data.orders);
        setOrdersLastUpdated(new Date());
      } catch { setError("Could not load dashboard data."); }
      finally { setLoading(false); }
    })();

    dashboardDataRequestRef.current = request;
    void request.finally(() => {
      if (dashboardDataRequestRef.current === request) {
        dashboardDataRequestRef.current = null;
      }
    });
    return request;
  }

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (error) showError(error);
  }, [error, showError]);

  useEffect(() => {
    if (success) showSuccess(success);
  }, [showSuccess, success]);

  // ── Auto-refresh orders every 30s when on orders tab
  useEffect(() => {
    if (tab === "orders") {
      // Refresh once immediately when switching to tab
      void loadData();
      ordersIntervalRef.current = setInterval(() => void loadData(), 30_000);
      // Tick for "X ago" label every 5s
      const tickInterval = setInterval(() => forceTickUpdate(n => n + 1), 5_000);
      return () => {
        clearInterval(ordersIntervalRef.current!);
        clearInterval(tickInterval);
        ordersIntervalRef.current = null;
      };
    }
    // Clear interval when leaving orders tab
    if (ordersIntervalRef.current) {
      clearInterval(ordersIntervalRef.current);
      ordersIntervalRef.current = null;
    }
  }, [tab]);

  function getReportParams(duration: ReportDuration): Record<string, string> {
    const now = new Date();
    switch (duration.preset) {
      case "7d": return { days: "7" };
      case "15d": return { days: "15" };
      case "1m": return { days: "30" };
      case "90d": return { days: "90" };
      case "1y": return { days: "365" };
      case "max": return { all: "true" };
      case "this_month": {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        return {
          startDate: start.toISOString().slice(0, 10),
          endDate: end.toISOString().slice(0, 10),
        };
      }
      case "last_month": {
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const end = new Date(now.getFullYear(), now.getMonth(), 0);
        return {
          startDate: start.toISOString().slice(0, 10),
          endDate: end.toISOString().slice(0, 10),
        };
      }
      case "custom":
        return duration.startDate && duration.endDate
          ? { startDate: duration.startDate, endDate: duration.endDate }
          : { days: "30" };
      default: return { days: "30" };
    }
  }

  function getReportLabel(duration: ReportDuration): string {
    const now = new Date();
    switch (duration.preset) {
      case "7d": return "Last 7 days";
      case "15d": return "Last 15 days";
      case "1m": return "Last 30 days";
      case "90d": return "Last 90 days";
      case "1y": return "Last 1 year";
      case "max": return "All time";
      case "this_month":
        return "This month (" + now.toLocaleString("en-IN", { month: "long" }) + ")";
      case "last_month": {
        const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        return "Last month (" + last.toLocaleString("en-IN", { month: "long" }) + ")";
      }
      case "custom":
        return duration.startDate && duration.endDate
          ? duration.startDate + " → " + duration.endDate
          : "Custom range";
      default: return "Last 30 days";
    }
  }

  async function loadReport() {
    setLoadingReport(true);
    try {
      const params = getReportParams(reportDuration);
      const query = new URLSearchParams(params).toString();
      const r = await api.get<{
        totalOrders: number; totalRevenue: number;
        topProducts: { title: string; unitsSold: number; revenue: number }[];
      }>(`/orders/my/report?${query}`);
      setReport(r.data);
    } catch { setError("Could not load report."); }
    finally { setLoadingReport(false); }
  }

  useEffect(() => { if (tab === "reports") void loadReport(); }, [tab, reportDuration]);

  const stats = useMemo(() => {
    const now = Date.now();
    const d7 = new Date(now - 7 * 86400000);
    const d30 = new Date(now - 30 * 86400000);
    const recent7 = orders.filter(o => new Date(o.createdAt) >= d7 && o.paymentStatus !== "cancelled");
    const recent30 = orders.filter(o => new Date(o.createdAt) >= d30 && o.paymentStatus !== "cancelled");
    return {
      totalProducts: products.length,
      activeProducts: products.filter(p => p.isActive).length,
      inactiveProducts: products.filter(p => !p.isActive).length,
      totalOrders: orders.length,
      pending: orders.filter(o => o.paymentStatus === "pending").length,
      delivered: orders.filter(o => o.paymentStatus === "delivered").length,
      value7d: recent7.reduce((s, o) => s + o.amount + (o.deliveryCharge || 0), 0),
      value30d: recent30.reduce((s, o) => s + o.amount + (o.deliveryCharge || 0), 0),
    };
  }, [orders, products]);
  const unreadOrderCount = useMemo(
    () => orders.filter(order => !order.isViewed).length,
    [orders]
  );

  const storeUrl = useMemo(() => {
    if (!seller?.slug) return "";
    return `${window.location.origin}/store/${seller.slug}`;
  }, [seller?.slug]);

  const profileCategoryOptions = useMemo(() => {
    const trimmedCategory = profileCategory.trim();
    if (!trimmedCategory || BUSINESS_CATEGORY_OPTIONS.includes(trimmedCategory as typeof BUSINESS_CATEGORY_OPTIONS[number])) {
      return BUSINESS_CATEGORY_OPTIONS;
    }
    return [trimmedCategory, ...BUSINESS_CATEGORY_OPTIONS];
  }, [profileCategory]);

  async function shareStoreLink() {
    if (!storeUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: seller?.businessName || "Store",
          text: `Check out ${seller?.businessName || "this store"}`,
          url: storeUrl,
        });
        return;
      } catch {
        // Fallback to copy link.
      }
    }
    await navigator.clipboard.writeText(storeUrl);
    setCopyFeedback("Store link copied!");
    window.setTimeout(() => setCopyFeedback(""), 2000);
  }

  function downloadStoreQrCode() {
    const canvas = storeQrCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${seller?.slug || "store"}-qr.png`;
    link.click();
  }

  const isStoreApproved =
    Boolean(seller?.storePublished) || seller?.approvalStatus === "approved";
  const isPublishPending =
    !isStoreApproved && seller?.approvalStatus === "pending";
  const isPublishRejected =
    !isStoreApproved && seller?.approvalStatus === "rejected";
  const isStoreDraft =
    !seller || (!isStoreApproved && seller.approvalStatus === "draft");

  useEffect(() => {
    if (!isPublishPending) return;

    const publishStatusPoller = window.setInterval(() => {
      void refreshProfile();
    }, 15000);

    return () => window.clearInterval(publishStatusPoller);
  }, [isPublishPending, refreshProfile]);

  function getApiErrorMessage(error: unknown, fallback: string) {
    if (axios.isAxiosError(error)) {
      const message = String(error.response?.data?.message || "").trim();
      const missingFields = Array.isArray(error.response?.data?.missingFields)
        ? error.response?.data?.missingFields
        : [];
      if (message && missingFields.length > 0) {
        return `${message} Missing: ${missingFields.join(", ")}.`;
      }
      if (message) return message;
    }
    return fallback;
  }

  async function handlePublishStore() {
    setIsPublishingStore(true); setError(""); setSuccess("");
    try {
      await api.post("/store/publish");
      await refreshProfile();
      setSuccess("Store sent to admin for approval.");
    } catch (error) {
      setError(getApiErrorMessage(error, "Could not send store for approval."));
    }
    finally { setIsPublishingStore(false); }
  }

  function getApprovalBadgeClasses() {
    if (seller?.approvalStatus === "approved") return "border-emerald-200 bg-emerald-50 text-emerald-700";
    if (seller?.approvalStatus === "rejected") return "border-rose-200 bg-rose-50 text-rose-700";
    if (seller?.approvalStatus === "pending") return "border-amber-200 bg-amber-50 text-amber-700";
    return "border-slate-200 bg-slate-50 text-slate-700";
  }

  function getApprovalLabel() {
    if (seller?.approvalStatus === "approved") return "\u2713 Approved";
    if (seller?.approvalStatus === "rejected") return "\u2715 Rejected";
    if (seller?.approvalStatus === "pending") return "\u23f3 Pending Approval";
    return "Draft";
  }

  const savedProfilePan = seller?.pan ?? "";
  const normalizedProfilePAN = normalizePan(profilePAN);
  const profilePANUnchangedOnFile =
    Boolean(savedProfilePan) &&
    (profilePAN === savedProfilePan ||
      (isMaskedPanValue(profilePAN) && isMaskedPanValue(savedProfilePan)));
  const profilePANError =
    profilePAN.trim().length === 0
      ? "PAN number is required."
      : profilePANUnchangedOnFile || PAN_PATTERN.test(normalizedProfilePAN)
        ? ""
        : "Enter PAN in ABCDE1234F format.";
  const profilePANHolderNameError =
    profilePANHolderName.trim().length === 0 ? "PAN holder legal name is required." : "";
  const isProfileFormValid =
    !profilePANError && !profilePANHolderNameError && profileEmail.trim() && isValidEmail(profileEmail);

  // ── Profile save
  async function handleProfileSave(e: FormEvent) {
    e.preventDefault(); setError(""); setSuccess("");
    if (!profileEmail.trim()) {
      setError("Business email is required.");
      return;
    }
    if (!isValidEmail(profileEmail)) {
      setError("Enter a valid business email address.");
      return;
    }
    if (profilePANError || profilePANHolderNameError) {
      setError(profilePANError || profilePANHolderNameError);
      return;
    }
    setIsSavingProfile(true);
    try {
      await updateProfile({
        businessName: profileName.trim(),
        businessEmail: profileEmail.trim(),
        upiId: profileUpi.trim(),
        bankAccountName: profileBankAccountName.trim(),
        bankName: profileBankName.trim(),
        bankAccountNumber: profileBankAccountNumber.trim(),
        bankIfsc: profileBankIfsc.trim().toUpperCase(),
        businessAddress: formatAddress(profileAddress),
        businessAddressParts: profileAddress,
        businessGST: profileGST.trim(),
        pan: profilePANUnchangedOnFile || isMaskedPanValue(profilePAN)
          ? (savedProfilePan || profilePAN)
          : normalizedProfilePAN,
        panHolderName: profilePANHolderName.trim(),
        panDocumentUrl: profilePANDocumentUrl.trim(),
        panDocumentDeleteUrl: profilePANDocumentDeleteUrl.trim(),
        businessType: profileBusinessType,
        businessLogo: profileLogo.trim(),
        businessLogoDeleteUrl: profileLogoDeleteUrl.trim(),
        favicon: profileFavicon.trim(),
        faviconDeleteUrl: profileFaviconDeleteUrl.trim(),
        businessCategory: profileCategory.trim(),
        idProofUrl: profileIdProof.trim(),
        idProofDeleteUrl: profileIdProofDeleteUrl.trim(),
        addressProofUrl: profileAddressProof.trim(),
        addressProofDeleteUrl: profileAddressProofDeleteUrl.trim(),
      });
      setSuccess("Profile saved.");
    } catch (error) { setError(getApiErrorMessage(error, "Could not save profile.")); }
    finally { setIsSavingProfile(false); }
  }

  // ── Store options save
  async function handleStoreSave() {
    setIsSavingStore(true); setError(""); setSuccess("");
    try {
      await api.put("/store/options", {
        businessLogo: storeLogo.trim(),
        businessLogoDeleteUrl: storeLogoDeleteUrl.trim(),
        favicon: storeFavicon.trim(),
        faviconDeleteUrl: storeFaviconDeleteUrl.trim(),
        whatsappNumber: formatPhone(storeWhatsapp),
        callNumber: formatPhone(storeCall),
        banners, socialLinks, categories,
        instagramReels: isBusinessPlan ? instagramReels.map(r => r.trim()).filter(Boolean) : undefined,
        couponCodes: isBusinessPlan ? couponCodes : undefined,
        deliveryMode: storeDeliveryMode,
        defaultDeliveryCharge: Math.max(0, Number(storeDeliveryCharge) || 0),
        freeDeliveryThreshold: Math.max(0, Number(storeFreeDeliveryThreshold) || 0),
        paymentMode: storePaymentMode,
      });
      await refreshProfile();
      setSuccess("Store options saved.");
    } catch { setError("Could not save store options."); }
    finally { setIsSavingStore(false); }
  }

  function moveBanner(fromIndex: number, toIndex: number) {
    setBanners(prev => reorderItems(prev, fromIndex, toIndex));
  }

  function handleBannerDragStart(index: number) {
    setDraggedBannerIndex(index);
    setDragOverBannerIndex(index);
  }

  function handleBannerDragOver(e: DragEvent<HTMLDivElement>, index: number) {
    e.preventDefault();
    if (dragOverBannerIndex !== index) {
      setDragOverBannerIndex(index);
    }
  }

  function handleBannerDrop(index: number) {
    if (draggedBannerIndex === null) return;
    moveBanner(draggedBannerIndex, index);
    setDraggedBannerIndex(null);
    setDragOverBannerIndex(null);
  }

  function resetBannerDragState() {
    setDraggedBannerIndex(null);
    setDragOverBannerIndex(null);
  }

  function moveReel(fromIndex: number, toIndex: number) {
    setInstagramReels(prev => reorderItems(prev, fromIndex, toIndex));
  }

  function handleReelDragStart(index: number) {
    setDraggedReelIndex(index);
    setDragOverReelIndex(index);
  }

  function handleReelDragOver(e: DragEvent<HTMLDivElement>, index: number) {
    e.preventDefault();
    if (dragOverReelIndex !== index) {
      setDragOverReelIndex(index);
    }
  }

  function handleReelDrop(index: number) {
    if (draggedReelIndex === null) return;
    moveReel(draggedReelIndex, index);
    setDraggedReelIndex(null);
    setDragOverReelIndex(null);
  }

  function resetReelDragState() {
    setDraggedReelIndex(null);
    setDragOverReelIndex(null);
  }



  async function handlePoliciesSave(e: FormEvent) {
    e.preventDefault();
    setIsSavingPolicies(true); setError(""); setSuccess("");
    try {
      await updateProfile({
        privacyPolicy: privacyPolicy.trim(),
        returnRefundPolicy: returnRefundPolicy.trim(),
        termsAndConditions: termsAndConditions.trim(),
      });
      setSuccess("Policies saved.");
    } catch {
      setError("Could not save policies.");
    } finally {
      setIsSavingPolicies(false);
    }
  }

  // ── Delete profile
  function showDeleteProfileModal() {
    setDeleteProfileOtp("");
    setDeleteProfileOtpSentTo("");
    setError("");
    setSuccess("");
    setShowDeleteProfileConfirm(true);
  }

  async function requestDeleteProfileOtp() {
    setIsSendingDeleteProfileOtp(true); setError(""); setSuccess("");
    try {
      const response = await api.post<{ message: string; email: string }>("/auth/request-delete-otp");
      setDeleteProfileOtpSentTo(response.data.email);
      setSuccess(response.data.message);
    } catch (error) {
      setError(getApiErrorMessage(error, "Could not send deletion OTP."));
    } finally {
      setIsSendingDeleteProfileOtp(false);
    }
  }

  async function confirmDeleteProfile() {
    if (deleteProfileOtp.trim().length !== 6) {
      setError("Enter the 6-digit OTP sent to your email.");
      return;
    }

    setIsDeletingProfile(true); setError(""); setSuccess("");
    try {
      await api.post("/auth/delete-account", { otp: deleteProfileOtp.trim() });
      setSuccess("Profile deleted successfully.");
      window.setTimeout(() => {
        logout();
      }, 1000);
    } catch (error) {
      setError(getApiErrorMessage(error, "Could not delete profile."));
    } finally {
      setIsDeletingProfile(false);
    }
  }

  // ── Delete store
  function showDeleteStoreModal() {
    setDeleteStoreOtp("");
    setDeleteStoreOtpSentTo("");
    setError("");
    setSuccess("");
    setShowDeleteStoreConfirm(true);
  }

  async function requestDeleteStoreOtp() {
    setIsSendingDeleteStoreOtp(true); setError(""); setSuccess("");
    try {
      const response = await api.post<{ message: string; email: string }>("/store/request-delete-otp");
      setDeleteStoreOtpSentTo(response.data.email);
      setSuccess(response.data.message);
    } catch (error) {
      setError(getApiErrorMessage(error, "Could not send store deletion OTP."));
    } finally {
      setIsSendingDeleteStoreOtp(false);
    }
  }

  async function confirmDeleteStore() {
    if (deleteStoreOtp.trim().length !== 6) {
      setError("Enter the 6-digit OTP sent to your email.");
      return;
    }
    setIsDeletingStore(true); setError(""); setSuccess("");
    try {
      await api.post("/store/confirm-delete", { otp: deleteStoreOtp.trim() });
      await refreshProfile();
      await loadData();
      setSuccess("Store deleted successfully. You can set up again.");
      setShowDeleteStoreConfirm(false);
      setDeleteStoreOtp("");
      setDeleteStoreOtpSentTo("");
    } catch (error) {
      setError(getApiErrorMessage(error, "Could not delete store."));
    } finally {
      setIsDeletingStore(false);
    }
  }

  // ── Product catalog search + filter state
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogCategory, setCatalogCategory] = useState("");
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);

  // ── Product catalog pagination state
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogLimit, setCatalogLimit] = useState(5);

  useEffect(() => {
    setCatalogPage(1);
  }, [catalogSearch, catalogCategory]);

  // ── Category autocomplete state
  const [categorySuggestions, setCategorySuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editingCategoryValue, setEditingCategoryValue] = useState("");
  const [categoryPendingDelete, setCategoryPendingDelete] = useState<string | null>(null);

  function startEditSellerCategory(category: string) {
    setEditingCategory(category);
    setEditingCategoryValue(category);
    setCategoryPendingDelete(null);
    setShowSuggestions(true);
  }

  function cancelEditSellerCategory() {
    setEditingCategory(null);
    setEditingCategoryValue("");
  }

  function startDeleteSellerCategory(category: string) {
    setCategoryPendingDelete(category);
    setEditingCategory(null);
    setEditingCategoryValue("");
    setShowSuggestions(true);
  }

  function cancelDeleteSellerCategory() {
    setCategoryPendingDelete(null);
  }

  async function saveSellerCategory(originalCategory: string) {
    const nextCategory = editingCategoryValue.trim();
    if (!nextCategory) {
      showError("Category name is required.");
      return;
    }

    if (nextCategory === originalCategory) {
      cancelEditSellerCategory();
      return;
    }

    const renameCategory = (items: string[]) => (
      [...new Set(items.map((item) => (item === originalCategory ? nextCategory : item)).filter(Boolean))]
    );

    const previousCategories = categories;
    try {
      const updated = renameCategory(categories);
      setCategories(updated);
      setCategorySuggestions((prev) => renameCategory(prev));
      setProductForm((prev) => ({ ...prev, categories: renameCategory(prev.categories) }));
      setCatalogCategory((prev) => (prev === originalCategory ? nextCategory : prev));
      await api.patch("/store/categories/rename", { from: originalCategory, to: nextCategory });
      showSuccess(`Category "${originalCategory}" renamed to "${nextCategory}".`);
      cancelEditSellerCategory();
      await loadData();
    } catch {
      setCategories(previousCategories);
      showError(`Could not update category "${originalCategory}".`);
    }
  }

  async function deleteSellerCategory(category: string) {
    try {
      const updated = categories.filter((item) => item !== category);
      setCategories(updated);
      setCategorySuggestions((prev) => prev.filter((item) => item !== category));
      await api.put("/store/options", { categories: updated });
      showSuccess(`Category “${category}” removed.`);
      setCategoryPendingDelete(null);
    } catch (error) {
      showError(`Could not delete category “${category}”.`);
      // restore state on failure if needed
      setCategories((prev) => (prev.includes(category) ? prev : [...prev, category]));
      setCategorySuggestions((prev) => (prev.includes(category) ? prev : [category, ...prev]));
    }
  }

  // ── Product: start edit
  function handleStartEdit(prod: Product) {
    setEditingProduct(prod);
    const variantRows: ProductFormVariant[] = [];
    const grouped = new Set<string>();
    (prod.variants || []).forEach((variant) => {
      (variant.options || []).forEach((option) => {
        if (!option || grouped.has(option)) return;
        grouped.add(option);
        const key = getVariantPriceKey(variant.label, option);
        const fallbackKey = getVariantPriceKey("Variant", option);
        const matchedVariantItem = prod.variantItems?.find(
          (item) => item.variantId === `legacy:${key}` || item.variantId === `legacy:${fallbackKey}`,
        );
        const rawPrice =
          prod.variantPrices?.[key]
          ?? prod.variantPrices?.[fallbackKey]
          ?? matchedVariantItem?.price;
        const rawMrp =
          prod.variantMrps?.[key]
          ?? prod.variantMrps?.[fallbackKey]
          ?? matchedVariantItem?.mrp;
        // Try to parse "value uom" from option string e.g. "500g" or "500 g"
        const match = option.match(/^([\d.]+)\s*([a-zA-Z]*)$/);
        variantRows.push({
          label: match ? match[1] : option,
          uom: match ? match[2] : "",
          amount: rawPrice !== undefined && rawPrice !== null ? String(rawPrice) : "",
          mrp: rawMrp !== undefined && rawMrp !== null && Number(rawMrp) > 0 ? String(rawMrp) : "",
          stock: matchedVariantItem?.stock !== undefined && matchedVariantItem?.stock !== null ? String(matchedVariantItem.stock) : "",
          isActive: matchedVariantItem?.isActive ?? true,
        });
      });
    });
    setProductForm({
      title: String(prod.title || "").slice(0, PRODUCT_TITLE_MAX_LENGTH),
      description: prod.description || "",
      price: String(prod.price),
      mrp: String(prod.mrp || ""),
      packSize: prod.packSize || "",
      uom: prod.uom || "",
      imageUrls: getProductImages(prod).length > 0 ? getProductImages(prod) : [""],
      imageDeleteUrls: Array.isArray(prod.imageDeleteUrls) ? prod.imageDeleteUrls : [],
      notes: prod.notes || "",
      categories: getProductCategories(prod),
      categoryInput: "",
      variants: variantRows,
      isRecommended: prod.isRecommended === true,
      trackInventory: prod.trackInventory === true,
      stock: prod.stock !== undefined && prod.stock !== null ? String(prod.stock) : "",
    });
    // Scroll to form
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ── Product: cancel edit
  function handleCancelEdit() {
    setEditingProduct(null);
    setProductForm(emptyProductForm);
  }

  // ── Product: create or update
  async function handleSubmitProduct(e: FormEvent) {
    e.preventDefault(); setIsSubmittingProduct(true); setError(""); setSuccess("");
    try {
      // Check for incomplete variant rows — user filled pack size but forgot selling price
      const incompleteVariantRow = productForm.variants.find(
        v => v.label.trim() && !Number(v.amount)
      );
      if (incompleteVariantRow) {
        const label = incompleteVariantRow.label.trim() + (incompleteVariantRow.uom.trim() ? incompleteVariantRow.uom.trim() : "");
        setError(`Variant "${label}": please enter the Selling Price (₹).`);
        setIsSubmittingProduct(false);
        return;
      }

      // Build option string as "value uom" e.g. "500g" or just "500"
      const variantPayload = productForm.variants
        .filter(v => v.label.trim() && Number(v.amount) > 0)
        .map(v => ({
          label: "Variant",
          option: (v.label.trim() + (v.uom.trim() ? v.uom.trim() : "")),
          amount: Number(v.amount),
          mrp: Number(v.mrp) || 0,
          stock: v.stock !== "" ? Math.max(0, Number(v.stock)) : 0,
          isActive: v.isActive !== false,
        }));

      const hasVariants = variantPayload.length > 0;
      const baseSellingPrice = Number(productForm.price);
      const baseMrp = Number(productForm.mrp);
      const variantPrices = variantPayload.reduce<Record<string, number>>((acc, variant) => {
        acc[getVariantPriceKey(variant.label, variant.option)] = variant.amount;
        return acc;
      }, {});
      const variantMrps = variantPayload.reduce<Record<string, number>>((acc, variant) => {
        if (variant.mrp > 0) {
          acc[getVariantPriceKey(variant.label, variant.option)] = variant.mrp;
        }
        return acc;
      }, {});
      const variantItems = variantPayload.map((variant) => ({
        variantId: `legacy:${getVariantPriceKey(variant.label, variant.option)}`,
        title: variant.option,
        attributes: { [variant.label]: variant.option },
        price: variant.amount,
        mrp: variant.mrp,
        stock: variant.stock,
        isActive: variant.isActive,
      }));

      if (!hasVariants && (!Number.isFinite(baseSellingPrice) || baseSellingPrice <= 0)) {
        setError("Enter product selling price, or add variants with prices.");
        setIsSubmittingProduct(false);
        return;
      }

      if (Number.isFinite(baseMrp) && baseMrp > 0 && Number.isFinite(baseSellingPrice) && baseSellingPrice > 0 && baseSellingPrice >= baseMrp) {
        setError("Product selling price should be less than product MRP.");
        setIsSubmittingProduct(false);
        return;
      }

      const invalidVariantPricing = variantPayload.some(
        (variant) => variant.mrp > 0 && variant.amount > 0 && variant.amount >= variant.mrp,
      );
      if (invalidVariantPricing) {
        setError("Each variant selling price should be less than its variant MRP.");
        setIsSubmittingProduct(false);
        return;
      }
      const normalizedImages = productForm.imageUrls
        .map(normalizeImageUrl)
        .filter(Boolean);
      if (normalizedImages.length === 0) {
        setError("At least 1 product image is required.");
        setIsSubmittingProduct(false);
        return;
      }

      const selectedCategories = productForm.categories.map((c) => c.trim()).filter(Boolean);
      const newCategories = selectedCategories.filter((c) => !categories.includes(c));
      const catTrimmed = joinCategoryTags(selectedCategories);
      const normalizedTitle = productForm.title.trim().slice(0, PRODUCT_TITLE_MAX_LENGTH);
      if (!normalizedTitle) {
        setError("Product title is required.");
        setIsSubmittingProduct(false);
        return;
      }

      const payload = {
        title: normalizedTitle,
        description: productForm.description.trim(),
        packSize: productForm.packSize.trim(),
        uom: productForm.uom.trim(),
        price: Number.isFinite(baseSellingPrice) ? baseSellingPrice : 0,
        mrp: Number(productForm.mrp) || 0,
        imageUrl: normalizedImages[0],
        imageUrls: normalizedImages,
        // ImgBB delete URLs — stored so server can clean up on product/account deletion
        imageDeleteUrl: productForm.imageDeleteUrls[0] || "",
        imageDeleteUrls: productForm.imageDeleteUrls.filter(Boolean),
        notes: productForm.notes.trim(),
        category: catTrimmed,
        categories: selectedCategories,
        variants: hasVariants ? [{ label: "Variant", options: variantPayload.map(v => v.option) }] : [],
        variantItems,
        variantPrices,
        variantMrps,
        isRecommended: productForm.isRecommended,
        trackInventory: productForm.trackInventory,
        stock: productForm.stock !== "" ? Math.max(0, Number(productForm.stock)) : 0,
      };

      // 🔍 DEBUG — open browser console (F12) to see this
      console.log("[Product Save] payload:", {
        hasVariants,
        variantRows: productForm.variants,
        variantPayload,
        variantPrices,
        variantMrps,
        variantItemsCount: variantItems.length,
        variants: payload.variants,
      });

      if (editingProduct) {
        await api.put(`/products/${editingProduct._id}`, payload);
        setSuccess("Product updated.");
        setEditingProduct(null);
      } else {
        if (products.length >= maxProducts) {
          setError(`You can list up to ${maxProducts} products on your current plan. Delete a product or upgrade your plan to add more.`);
          setIsSubmittingProduct(false);
          return;
        }
        await api.post("/products", payload);
        setSuccess("Product added.");
      }

      if (newCategories.length) {
        const updated = [...categories, ...newCategories];
        setCategories(updated);
        await api.put("/store/options", {
          businessLogo: storeLogo.trim(), favicon: storeFavicon.trim(),
          whatsappNumber: formatPhone(storeWhatsapp), callNumber: formatPhone(storeCall),
          banners, socialLinks, categories: updated,
          deliveryMode: storeDeliveryMode,
          defaultDeliveryCharge: Math.max(0, Number(storeDeliveryCharge) || 0),
          freeDeliveryThreshold: Math.max(0, Number(storeFreeDeliveryThreshold) || 0),
          paymentMode: storePaymentMode,
        });
      }
      setProductForm(emptyProductForm);
      await loadData();
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { message?: string } } };
      const serverMessage = axiosErr?.response?.data?.message;
      setError(serverMessage || (editingProduct ? "Could not update product." : "Could not create product."));
    }
    finally { setIsSubmittingProduct(false); }
  }

  // ── Product toggle / delete
  async function handleToggleProduct(id: string) {
    try { await api.patch(`/products/${id}/toggle`, {}); await loadData(); }
    catch { setError("Could not toggle product."); }
  }
  function handleDeleteProduct(product: Product) {
    setProductPendingDelete(product);
    setDeleteProductOtp("");
    setDeleteProductOtpSentTo("");
    setError("");
    setSuccess("");
    setShowDeleteProductConfirm(true);
  }

  async function requestDeleteProductOtp() {
    if (!productPendingDelete) return;
    setIsSendingDeleteProductOtp(true); setError(""); setSuccess("");
    try {
      const response = await api.post<{ message: string; email: string }>(`/products/${productPendingDelete._id}/request-delete-otp`);
      setDeleteProductOtpSentTo(response.data.email);
      setSuccess(response.data.message);
    } catch (error) {
      setError(getApiErrorMessage(error, "Could not send product deletion OTP."));
    } finally {
      setIsSendingDeleteProductOtp(false);
    }
  }

  async function confirmDeleteProduct() {
    if (!productPendingDelete) return;
    if (deleteProductOtp.trim().length !== 6) {
      setError("Enter the 6-digit OTP sent to your email.");
      return;
    }
    setIsDeletingProduct(true); setError(""); setSuccess("");
    try {
      await api.post(`/products/${productPendingDelete._id}/confirm-delete`, {
        otp: deleteProductOtp.trim(),
      });
      await loadData();
      setSuccess("Product deleted.");
      setShowDeleteProductConfirm(false);
      setProductPendingDelete(null);
      setDeleteProductOtp("");
      setDeleteProductOtpSentTo("");
    } catch (error) {
      setError(getApiErrorMessage(error, "Could not delete product."));
    } finally {
      setIsDeletingProduct(false);
    }
  }

  // ── Order status
  async function handleOrderStatus(orderId: string, status: OrderStatus) {
    try { await api.patch(`/orders/${orderId}/status`, { status }); await loadData(); }
    catch { setError("Could not update status."); }
  }

  async function handleShipOrder(orderId: string) {
    setShippingOrderId(orderId);
    try {
      const res = await api.post(`/shipping/shipments/create/${orderId}`);
      if (showSuccess) showSuccess("Shipment created successfully!");
      await loadData();
      if (res.data?.shipment) {
        setViewingOrder((prev) => (prev?._id === orderId ? { ...prev, shipment: res.data.shipment } : prev));
      }
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.response?.data?.message || err?.message || "Could not create shipment.";
      if (showError) showError(msg);
      else setError(msg);
    } finally {
      setShippingOrderId(null);
    }
  }

  async function handleViewOrder(order: Order) {
    setViewingOrder({ ...order, isViewed: true });

    if (order.isViewed) return;

    setOrders(current =>
      current.map(item => item._id === order._id ? { ...item, isViewed: true } : item)
    );

    try {
      await api.patch(`/orders/${order._id}/viewed`);
    } catch {
      setOrders(current =>
        current.map(item => item._id === order._id ? { ...item, isViewed: false } : item)
      );
      setViewingOrder(current =>
        current?._id === order._id ? { ...current, isViewed: false } : current
      );
      setError("Could not mark order as read.");
    }
  }

  // ── CSV export
  async function handleExport() {
    try {
      const params = new URLSearchParams();
      if (tab === "reports" && reportDuration) {
        if (reportDuration.preset) {
          params.append("preset", reportDuration.preset);
        }
        if (reportDuration.startDate) {
          params.append("startDate", reportDuration.startDate);
        }
        if (reportDuration.endDate) {
          params.append("endDate", reportDuration.endDate);
        }
      }
      const queryString = params.toString();
      const exportUrl = queryString ? `/orders/my/export?${queryString}` : "/orders/my/export";

      const response = await api.get(exportUrl, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `orders-export-${new Date().toISOString().split("T")[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);
      window.URL.revokeObjectURL(url);
      setSuccess("Orders exported successfully.");
    } catch {
      setError("Could not export orders.");
    }
  }

  const hasInventoryProducts = products.some((p) => p.trackInventory === true);

  const tabs: { key: Tab; label: string; icon: Parameters<typeof AppIcon>[0]["name"] }[] = [
    { key: "dashboard", label: t("nav.dashboard", "Dashboard"), icon: "dashboard" },
    { key: "store", label: t("nav.store", "Store Options"), icon: "store" },
    { key: "trustBadges", label: t("nav.trustBadges", "Trust Badges"), icon: "badge" },
    { key: "products", label: t("nav.products", "Products"), icon: "products" },
    ...(hasInventoryProducts
      ? [{ key: "inventory" as Tab, label: "Inventory", icon: "inventory" as const }]
      : []),
    { key: "orders", label: t("nav.orders", "Orders"), icon: "orders" },
    { key: "shipping", label: t("nav.shipping", "Shipping"), icon: "shipping" },
    { key: "reports", label: t("nav.reports", "Reports"), icon: "reports" },
    { key: "earnings", label: t("nav.earnings", "Earnings"), icon: "earnings" },
    { key: "profile", label: t("nav.profile", "Profile"), icon: "profile" },
    { key: "policies", label: t("nav.policies", "Policies"), icon: "policies" },
  ];
  const reportAverageOrderValue = report && report.totalOrders > 0
    ? Math.round(report.totalRevenue / report.totalOrders)
    : 0;
  const reportTopProduct = report?.topProducts?.[0] || null;
  const reportTopProductRevenueShare = report && report.totalRevenue > 0 && reportTopProduct
    ? Math.min(100, Math.round((reportTopProduct.revenue / report.totalRevenue) * 100))
    : 0;
  const reportTotalUnits = report
    ? report.topProducts.reduce((sum, product) => sum + product.unitsSold, 0)
    : 0;
  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 px-3 py-5 pb-20 sm:px-4 sm:py-8 sm:pb-24">
      {/* Header */}
      <header className="flex flex-col gap-3 rounded-3xl border border-white/70 bg-gradient-to-br from-white via-orange-50/70 to-amber-50/60 p-4 shadow-card backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:p-6 dark:border-orange-900/40 dark:bg-gradient-to-br dark:from-slate-950/95 dark:via-slate-900/90 dark:to-slate-900/95">
        <div className="flex items-center gap-3">
          {seller?.businessLogo && (
            <img src={seller.businessLogo} alt="logo" className="h-10 w-10 rounded-xl object-contain border border-slate-200" />
          )}
          <div>

            <h1 className="font-heading text-xl font-bold text-slate-900 sm:text-2xl">{seller?.businessName || "ZENSOS"}</h1>
          </div>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {isStoreApproved ? (
            <a
              href={storeUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Open public store in new tab"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#ff751f] px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:bg-[#ff8c3a] sm:flex-none"
            >
              <AppIcon name="store" className="text-[18px]" /> Open Store
            </a>
          ) : (
            <button
              type="button"
              onClick={() => void handlePublishStore()}
              disabled={isPublishingStore || isPublishPending}
              aria-label="Publish store for approval"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#ff751f] px-4 py-2 text-sm font-semibold text-white shadow-md hover:bg-[#ff8c3a] disabled:bg-slate-300 transition sm:flex-none"
            >
              {isPublishingStore ? <><AppIcon name="pending" className="text-[18px]" /> Sending...</> : isPublishPending ? <><AppIcon name="pending" className="text-[18px]" /> Pending Approval</> : <><AppIcon name="share" className="text-[18px]" /> {isPublishRejected ? "Publish Store Again" : "Publish Store"}</>}
            </button>
          )}
          <button onClick={logout} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-slate-700 to-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:from-slate-600 hover:to-slate-800 dark:from-slate-800 dark:to-slate-950"><AppIcon name="logout" className="text-[18px]" />Logout</button>
        </div>
      </header>

      {/* Feedback banners */}
      {copyFeedback && <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-700">{copyFeedback}</p>}
      <SubscriptionReminderBanner onRenew={() => { setTab("dashboard"); setError(""); setSuccess(""); setPricingOpen(true); }} />
      <SubscriptionExpiredModal />
      <PricingDrawer open={pricingOpen} onClose={() => setPricingOpen(false)} />

      {/* Tab nav */}
      <nav className="flex flex-nowrap items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1.5 pr-1 snap-x scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map(t => (
          <button key={t.key} onClick={() => { setTab(t.key); setError(""); setSuccess(""); }}
            className={`inline-flex shrink-0 snap-start items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition sm:px-3 sm:text-xs xl:px-3.5 xl:text-[13px] ${tab === t.key ? "border border-orange-200 bg-orange-50 text-orange-700 shadow-sm dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400" : "border border-slate-200 bg-white/90 text-slate-600 hover:border-orange-200 hover:bg-orange-50/50 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400 dark:hover:border-orange-900/30 dark:hover:bg-orange-950/20"}`}>
            <AppIcon name={t.icon} className="text-[17px]" />
            {t.label}
            {t.key === "orders" && unreadOrderCount > 0 && (
              <span className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none shadow-sm ring-1 ${tab === t.key ? "!bg-white !text-zinc-950 ring-white/70 dark:!bg-white dark:!text-zinc-950" : "bg-zinc-700 text-white ring-black/5 dark:bg-white dark:text-zinc-950 dark:ring-white/20"}`}>
                {unreadOrderCount > 99 ? "99+" : unreadOrderCount}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* ═════════════════════════════════════ TAB: DASHBOARD ══ */}
      {tab === "dashboard" && (
        <div className="space-y-4">
          <DashboardSubscriptionWidget />
          <ComplimentaryOfferWidget
            complimentaryOfferActive={seller?.complimentaryOfferActive}
            initialDetails={seller?.complimentaryOfferDetails}
            onUpdated={() => {
              void refreshProfile();
            }}
          />
          
          {/* Row 1 — stat cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {[
              {
                label: "Total Products",
                note: "All listed items",
                value: stats.totalProducts,
                valueClass: "text-slate-900",
                icon: "products",
                iconWrapClass: "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
                cardClass: "from-white via-slate-50 to-slate-100/80",
              },
              {
                label: "Active Products",
                note: "Visible in store",
                value: stats.activeProducts,
                valueClass: "text-orange-600",
                icon: "active",
                iconWrapClass: "border-orange-200 bg-orange-50 text-orange-600 dark:border-orange-900/60 dark:bg-orange-950/50 dark:text-orange-300",
                cardClass: "from-white via-orange-50/80 to-amber-50/70",
              },
              {
                label: "Inactive Products",
                note: "Hidden from store",
                value: stats.inactiveProducts,
                valueClass: "text-rose-700",
                icon: "inactive",
                iconWrapClass: "border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-900/60 dark:bg-rose-950/45 dark:text-rose-300",
                cardClass: "from-white via-rose-50/75 to-orange-50/70",
              },
              {
                label: "Total Orders",
                note: "All customer orders",
                value: stats.totalOrders,
                valueClass: "text-slate-900",
                icon: "orders",
                iconWrapClass: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/45 dark:text-sky-300",
                cardClass: "from-white via-sky-50/75 to-cyan-50/70",
              },
              {
                label: "Pending",
                note: "Awaiting action",
                value: stats.pending,
                valueClass: "text-amber-700",
                icon: "pending",
                iconWrapClass: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/45 dark:text-amber-300",
                cardClass: "from-white via-amber-50/80 to-yellow-50/70",
              },
              {
                label: "Delivered",
                note: "Completed orders",
                value: stats.delivered,
                valueClass: "text-orange-600",
                icon: "check",
                iconWrapClass: "border-orange-200 bg-orange-50 text-orange-600 dark:border-orange-900/60 dark:bg-orange-950/45 dark:text-orange-300",
                cardClass: "from-white via-amber-50/75 to-orange-50/70",
              },
            ].map((s) => (
              <article
                key={s.label}
                className={`group rounded-[26px] border border-white/70 bg-gradient-to-br ${s.cardClass} p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-lg dark:border-teal-900/35 dark:from-slate-950 dark:via-slate-900 dark:to-slate-900`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase text-slate-500">
                      {s.label}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {s.note}
                    </p>
                  </div>
                  <span
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border shadow-sm ${s.iconWrapClass}`}
                  >
                    <AppIcon
                      name={s.icon as Parameters<typeof AppIcon>[0]["name"]}
                      className="text-[22px]"
                    />
                  </span>
                </div>
                <div className="mt-5 flex items-end justify-between gap-3">
                  <p className={`text-3xl font-bold tracking-tight ${s.valueClass}`}>{s.value}</p>
                </div>
              </article>
            ))}
          </div>

          {/* Row 2 — Revenue cards */}
          <div className="grid gap-3 sm:grid-cols-2">
            <article className="rounded-2xl border border-white/70 bg-gradient-to-br from-white to-orange-50/70 p-4 shadow-card dark:border-orange-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <p className="text-xs uppercase text-slate-500">Revenue — Last 7 Days</p>
              <p className="mt-1 text-3xl font-bold text-orange-600">₹{stats.value7d.toLocaleString("en-IN")}</p>
            </article>
            <article className="rounded-2xl border border-white/70 bg-gradient-to-br from-white to-amber-50/70 p-4 shadow-card dark:border-orange-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <p className="text-xs uppercase text-slate-500">Revenue — Last 30 Days</p>
              <p className="mt-1 text-3xl font-bold text-orange-600">₹{stats.value30d.toLocaleString("en-IN")}</p>
            </article>
          </div>

          {/* Row 3 — QR card */}
          {storeUrl && isStoreApproved && (
            <article className="rounded-2xl border border-white/70 bg-gradient-to-br from-white via-orange-50/60 to-amber-50/70 p-4 shadow-card dark:border-orange-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <div className="flex flex-col sm:flex-row items-center gap-5">
                {/* QR */}
                <div className="relative shrink-0">
                  {/* <button
                    type="button"
                    onClick={() => setShowStoreQrActions(v => !v)}
                    className="block rounded-xl border-2 border-slate-200 p-1 hover:border-teal-400 transition"
                    title="Click for share / download options"
                  > */}
                  <QRCodeCanvas
                    value={storeUrl}
                    size={100}
                    ref={storeQrCanvasRef}
                    includeMargin
                    bgColor="#ffffff"
                    fgColor="#0f172a"
                  />
                  {/* </button> */}
                  {/* {showStoreQrActions && (
                    <div className="absolute left-0 top-full z-20 mt-2 w-40 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                      <button type="button" onClick={() => void shareStoreLink()} className="w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50">📤 Share</button>
                      <button type="button" onClick={downloadStoreQrCode} className="mt-1 w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50">⬇ Download PNG</button>
                    </div>
                  )} */}
                </div>
                {/* Info */}
                <div className="flex-1 min-w-0 text-center sm:text-left">
                  <p className="text-xs font-semibold uppercase text-slate-500 mb-1">Your Store QR Code</p>
                  <a
                    href={storeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mb-3 block break-all text-sm font-semibold text-orange-600 hover:text-orange-500 hover:underline"
                  >
                    {storeUrl}
                  </a>
                  <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                    <button
                      type="button"
                      onClick={() => void shareStoreLink()}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#ff751f] px-4 py-2 text-sm font-semibold text-white hover:bg-[#ff8c3a] transition"
                    ><AppIcon name="share" className="text-[14px]" /> Share Store</button>
                    <button
                      type="button"
                      onClick={downloadStoreQrCode}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:from-sky-400 hover:to-cyan-500 transition"
                    ><AppIcon name="download" className="text-[14px]" /> Download QR</button>
                  </div>
                </div>
              </div>
            </article>
          )}
          {!isStoreApproved && (
            <article className="rounded-2xl border border-white/70 bg-white/90 p-4 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <p className="text-xs font-semibold uppercase text-slate-500">Store Publishing</p>
              <h3 className="mt-1 text-lg font-bold text-slate-900">
                {isStoreDraft ? "Publish your store when you're ready" : isPublishPending ? "Your store is waiting for admin approval" : "Your store needs approval before it can open"}
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                {isStoreDraft
                  ? "Save your details and products, then send the store to admin for review."
                  : isPublishPending
                    ? "You can keep using the dashboard while the approval request is under review."
                    : "Make any updates you want and publish the store again to request approval."}
              </p>
            </article>
          )}
        </div>
      )}

      {/* ══════════════════════════════════ TAB: STORE OPTIONS ══ */}
      {tab === "store" && (
        <div className="grid gap-6 min-w-0 lg:grid-cols-2">
          {/* LEFT CARD — Branding + Store Banners */}
          <article className="min-w-0 rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card space-y-4 dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
            {/* Card heading */}
            <h2 className="font-heading text-xl font-bold text-slate-900 dark:text-slate-100 mb-5">Branding & Store Banner</h2>

            {/* ── Sub-section 1: Branding ── */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-700/60 dark:bg-slate-800/40">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Branding</p>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Business Logo</span>
                <ImageUploadField value={storeLogo} onChange={setStoreLogo} onDeleteUrl={setStoreLogoDeleteUrl} folder="logos" placeholder="upload an image file or paste an URL" />
              </label>
              {storeLogo && <img src={normalizeImageUrl(storeLogo)} alt="logo preview" className="h-16 w-16 rounded-xl object-contain border border-slate-200 dark:border-slate-700" />}
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Favicon</span>
                <ImageUploadField value={storeFavicon} onChange={setStoreFavicon} onDeleteUrl={setStoreFaviconDeleteUrl} folder="favicons" placeholder="upload an image file or paste an URL" />
              </label>
            </div>

            {/* ── Sub-section 2: Store Banners ── */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-700/60 dark:bg-slate-800/40">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Store Banners</p>
                <span className={`rounded-full px-3 py-1 text-xs font-bold border ${banners.length >= maxBanners
                  ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400"
                  : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                  }`}>{banners.length}/{maxBanners}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Upload up to {maxBanners} banner images. Drag banners up or down to set the order they appear in your public store carousel.</p>
              <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 w-full">📐 Recommended Banner Size</p>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-400">
                  🖥️ Desktop — <span className="font-bold">1200 × 260 px</span>
                </span>

              </div>
              <div className="space-y-2">
                {banners.map((b, i) => (
                  <div
                    key={`${b.imageUrl}-${i}`}
                    draggable
                    onDragStart={() => handleBannerDragStart(i)}
                    onDragOver={e => handleBannerDragOver(e, i)}
                    onDrop={() => handleBannerDrop(i)}
                    onDragEnd={resetBannerDragState}
                    className={`flex flex-col gap-2 rounded-xl border p-2 transition ${dragOverBannerIndex === i
                      ? "border-orange-300 ring-2 ring-orange-100 bg-white dark:bg-slate-800 dark:ring-orange-900/40"
                      : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60"
                      } ${draggedBannerIndex === i ? "opacity-70" : ""}`}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="flex flex-col items-center gap-1 px-1 text-slate-400 dark:text-slate-500 shrink-0 cursor-grab active:cursor-grabbing">
                        <span className="text-sm leading-none">⋮⋮</span>
                      </div>
                      {b.imageUrl && <img src={normalizeImageUrl(b.imageUrl)} alt="" className="h-12 w-20 rounded-lg object-cover" />}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">{b.title || `Banner ${i + 1}`}</p>
                        <p className="text-xs text-slate-400 dark:text-slate-500 truncate">{b.imageUrl}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-[11px] font-bold text-orange-700 dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400">
                          Position {i + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => setBanners(prev => prev.filter((_, j) => j !== i))}
                          className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 transition dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/60"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {banners.length < maxBanners ? (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/60">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">Banner Image</span>
                    <ImageUploadField value={newBannerUrl} onChange={setNewBannerUrl} onDeleteUrl={setNewBannerDeleteUrl} folder="banners" placeholder="Banner Image URL" />
                  </label>
                  <input className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500" placeholder="Banner title (optional)" value={newBannerTitle} onChange={e => setNewBannerTitle(e.target.value)} />
                  <button
                    onClick={() => {
                      if (newBannerUrl.trim() && banners.length < maxBanners) {
                        setBanners(prev => [...prev, { imageUrl: newBannerUrl.trim(), title: newBannerTitle.trim(), deleteUrl: newBannerDeleteUrl.trim() }]);
                        setNewBannerUrl(""); setNewBannerTitle(""); setNewBannerDeleteUrl("");
                      }
                    }}
                    className="w-full rounded-lg bg-[#ff751f] px-3 py-2 text-sm font-semibold text-white hover:bg-[#ff8c3a] transition"
                  >+ Add Banner</button>
                </div>
              ) : (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 font-semibold text-center dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400">
                  🚫 Maximum {maxBanners} banners reached. Remove one or upgrade your plan to add more.
                </div>
              )}
            </div>

            {/* ── Sub-section 3: Instagram Reels (₹2499 Plan Only) ── */}
            {isBusinessPlan && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-700/60 dark:bg-slate-800/40">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base">📸</span>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Instagram Reels</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold border ${
                    instagramReels.length >= 5
                      ? "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900/50 dark:bg-purple-950/40 dark:text-purple-300"
                      : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                  }`}>
                    {instagramReels.length}/5
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add up to 5 Instagram Reel links. Drag reels up or down to set the order they appear on your public store page.
                </p>

                {/* List of added reels */}
                {instagramReels.length > 0 && (
                  <div className="space-y-2">
                    {instagramReels.map((reelUrl, i) => (
                      <div
                        key={`${reelUrl}-${i}`}
                        draggable
                        onDragStart={() => handleReelDragStart(i)}
                        onDragOver={e => handleReelDragOver(e, i)}
                        onDrop={() => handleReelDrop(i)}
                        onDragEnd={resetReelDragState}
                        className={`flex flex-col gap-2 rounded-xl border p-2 transition ${dragOverReelIndex === i
                          ? "border-purple-300 ring-2 ring-purple-100 bg-white dark:bg-slate-800 dark:ring-purple-900/40"
                          : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60"
                          } ${draggedReelIndex === i ? "opacity-70" : ""}`}
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <div className="flex flex-col items-center gap-1 px-1 text-slate-400 dark:text-slate-500 shrink-0 cursor-grab active:cursor-grabbing select-none" title="Drag to reorder">
                            <span className="text-sm leading-none">⋮⋮</span>
                          </div>
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-purple-500 via-pink-500 to-orange-400 text-white shadow-sm">
                            <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
                              <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                            </svg>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                              Reel {i + 1}
                            </p>
                            <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                              {reelUrl}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-1 text-[11px] font-bold text-purple-700 dark:border-purple-900/50 dark:bg-purple-950/40 dark:text-purple-300">
                              Position {i + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => setInstagramReels(prev => prev.filter((_, j) => j !== i))}
                              className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 transition dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/60"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Input with + Add button (up to max 5) */}
                {instagramReels.length < 5 ? (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/60">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">Instagram Reel Link</span>
                      <input
                        type="url"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
                        placeholder="https://www.instagram.com/reel/..."
                        value={newReelUrl}
                        onChange={e => setNewReelUrl(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            if (newReelUrl.trim() && instagramReels.length < 5) {
                              setInstagramReels(prev => [...prev, newReelUrl.trim()]);
                              setNewReelUrl("");
                            }
                          }
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (newReelUrl.trim() && instagramReels.length < 5) {
                          setInstagramReels(prev => [...prev, newReelUrl.trim()]);
                          setNewReelUrl("");
                        }
                      }}
                      className="w-full rounded-lg bg-[#ff751f] px-3 py-2 text-sm font-semibold text-white hover:bg-[#ff8c3a] transition"
                    >
                      + Add Reel Link
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-sm text-purple-700 font-semibold text-center dark:border-purple-900/50 dark:bg-purple-950/40 dark:text-purple-300">
                    🚫 Maximum 5 Instagram reels reached. Remove one to add another.
                  </div>
                )}
              </div>
            )}

          </article>

          {/* RIGHT CARD — Delivery + Coupon Codes + Contact & Social Links */}
          <article className="min-w-0 rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card space-y-4 dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900 dark:text-slate-100">

            {/* ── Sub-section: Delivery ── */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-700/60 dark:bg-slate-800/40">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Delivery</p>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Delivery Option</span>
                <select
                  className="w-full rounded-xl border border-slate-200 px-3 pr-10 py-2.5 text-sm outline-none focus:border-slate-400 bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  value={storeDeliveryMode}
                  onChange={e => setStoreDeliveryMode(e.target.value as "always_free" | "flat_rate")}
                >
                  <option value="always_free">Free Delivery</option>
                  <option value="flat_rate">Flat Delivery Charge</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Payment Option</span>
                <select
                  className="w-full rounded-xl border border-slate-200 px-3 pr-10 py-2.5 text-sm outline-none focus:border-slate-400 bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  value={storePaymentMode}
                  onChange={e => setStorePaymentMode(e.target.value as PaymentMode)}
                >
                  <option value="prepaid_only">UPI / Prepaid</option>
                  <option value="cod_only">Cash on Delivery Only</option>
                  <option value="both">Allow Both Prepaid and Cash on Delivery</option>
                </select>
                <p className="text-xs text-slate-500 dark:text-slate-400">This controls what the customer can choose during checkout.</p>
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Fixed Delivery Charge (₹)</span>
                <input
                  type="number" min={0}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  placeholder="0"
                  value={storeDeliveryCharge}
                  readOnly={storeDeliveryMode === "always_free"}
                  onChange={e => {
                    const v = e.target.value;
                    if (v === "") { setStoreDeliveryCharge(""); return; }
                    setStoreDeliveryCharge(String(Math.max(0, Number(v) || 0)));
                  }}
                  disabled={storeDeliveryMode === "always_free"}
                />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {storeDeliveryMode === "always_free"
                    ? "Customers will always see free delivery."
                    : "This flat charge applies until the free-delivery threshold is reached."}
                </p>
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Free Delivery Above Billing Amount (₹)</span>
                <input
                  type="number" min={0}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  placeholder="500"
                  value={storeFreeDeliveryThreshold}
                  onChange={e => {
                    const v = e.target.value;
                    if (v === "") { setStoreFreeDeliveryThreshold(""); return; }
                    setStoreFreeDeliveryThreshold(String(Math.max(0, Number(v) || 0)));
                  }}
                  disabled={storeDeliveryMode === "always_free"}
                />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {storeDeliveryMode === "always_free"
                    ? "Customers receive free delivery when their order value reaches this amount"
                    : "If the customer billing amount reaches this value, delivery becomes free."}
                </p>
              </label>
            </div>

            {/* ── Sub-section: Discount Coupon Codes (₹2499 Business Plan Exclusive) ── */}
            {isBusinessPlan && (
              <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/60 via-orange-50/30 to-white p-4 space-y-3 dark:border-amber-900/40 dark:bg-gradient-to-br dark:from-amber-950/30 dark:via-slate-900/40 dark:to-slate-900/60">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base">🏷️</span>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Discount Coupon Codes</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold border ${
                    couponCodes.length >= 5
                      ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300"
                      : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                  }`}>
                    {couponCodes.length}/5
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Create up to 5 discount coupons for your store. Customers can apply these codes during checkout for instant overall bill discounts.
                </p>

                {/* List of existing coupons */}
                {couponCodes.length > 0 && (
                  <div className="space-y-2">
                    {couponCodes.map((coupon, i) => (
                      <div
                        key={`${coupon.code}-${i}`}
                        className="flex flex-col gap-2 rounded-xl border border-amber-200/80 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-800/60 sm:flex-row sm:items-center"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-amber-500 via-orange-500 to-rose-500 text-white shadow-sm font-black text-xs">
                          {coupon.discountPercentage}%
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-black tracking-wider text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded">
                              {coupon.code}
                            </span>
                            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                              coupon.active !== false
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                                : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border border-slate-200"
                            }`}>
                              {coupon.active !== false ? "Active" : "Paused"}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {coupon.discountPercentage}% flat discount on overall cart total
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setCouponCodes(prev =>
                                prev.map((c, idx) =>
                                  idx === i ? { ...c, active: c.active === false ? true : false } : c
                                )
                              );
                            }}
                            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {coupon.active !== false ? "Pause" : "Activate"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCouponCodes(prev => prev.filter((_, j) => j !== i))}
                            className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 transition dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/60"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Add coupon form */}
                {couponCodes.length < 5 ? (
                  <div className="space-y-3 rounded-xl border border-amber-200/80 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/60">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">Coupon Code</span>
                        <input
                          type="text"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono font-bold uppercase tracking-wider outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
                          placeholder="e.g. FESTIVE20"
                          value={newCouponCode}
                          onChange={e => setNewCouponCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">Discount Percentage (%)</span>
                        <input
                          type="number"
                          min="1"
                          max="100"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none transition focus:border-orange-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
                          placeholder="e.g. 20"
                          value={newCouponDiscount || ""}
                          onChange={e => {
                            const val = Number(e.target.value);
                            setNewCouponDiscount(Math.min(100, Math.max(1, val)));
                          }}
                        />
                      </label>
                    </div>

                    {/* Quick presets & generator buttons */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>⚡ Quick discount presets:</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[10, 15, 20, 25, 50].map(pct => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setNewCouponDiscount(pct)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                              newCouponDiscount === pct
                                ? "bg-amber-500 text-white shadow-sm"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600"
                            }`}
                          >
                            {pct}% OFF
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-700/60">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>✨ Quick Generate Code:</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(() => {
                          const base = (seller?.slug || seller?.businessName || "DEAL")
                            .replace(/[^a-zA-Z0-9]/g, "")
                            .toUpperCase()
                            .slice(0, 6) || "SAVE";
                          return [10, 20, 50].map(pct => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                setNewCouponCode(`${base}${pct}`);
                                setNewCouponDiscount(pct);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-xs font-bold text-amber-800 hover:bg-amber-100 transition dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-300"
                            >
                              <span>✨</span> {base}{pct} ({pct}%)
                            </button>
                          ));
                        })()}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!newCouponCode.trim() || !newCouponDiscount || couponCodes.length >= 5}
                      onClick={() => {
                        const cleanCode = newCouponCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
                        if (!cleanCode) return;
                        if (couponCodes.some(c => c.code === cleanCode)) {
                          setError(`Coupon code '${cleanCode}' already exists.`);
                          return;
                        }
                        const discount = Math.min(100, Math.max(1, Number(newCouponDiscount) || 10));
                        setCouponCodes(prev => [...prev, { code: cleanCode, discountPercentage: discount, active: true }]);
                        setNewCouponCode("");
                        setSuccess(`Coupon '${cleanCode}' added. Click 'Save Store Options' below to apply changes.`);
                      }}
                      className="w-full rounded-lg bg-gradient-to-r from-amber-500 via-orange-500 to-[#ff751f] px-3 py-2 text-sm font-bold text-white shadow-sm hover:brightness-105 transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      + Add Coupon Code
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 font-semibold text-center dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
                    🚫 Maximum 5 coupon codes reached. Remove or edit an existing one.
                  </div>
                )}
              </div>
            )}

            {/* ── Sub-section: Contact & Social Links ── */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-700/60 dark:bg-slate-800/40">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Contact & Social Links</p>
              {/* WhatsApp + Call — side by side grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* WhatsApp */}
                <div className="space-y-1">
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">WhatsApp Number</span>
                  <div className="flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:focus-within:border-slate-500">
                    <span className="shrink-0 border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-600 select-none dark:border-slate-700 dark:bg-slate-700/60 dark:text-slate-400">
                      {storeWhatsapp.countryCode || "+91"}
                    </span>
                    <input
                      className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm outline-none dark:text-slate-200 dark:placeholder-slate-500"
                      placeholder="9876543210"
                      value={storeWhatsapp.number}
                      onChange={e => setStoreWhatsapp((prev) => ({ ...prev, number: e.target.value.replace(/\D/g, "").slice(0, 15) }))}
                    />
                  </div>
                </div>
                {/* Call */}
                <div className="space-y-1">
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Call Number</span>
                  <div className="flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:focus-within:border-slate-500">
                    <span className="shrink-0 border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-600 select-none dark:border-slate-700 dark:bg-slate-700/60 dark:text-slate-400">
                      {storeCall.countryCode || "+91"}
                    </span>
                    <input
                      className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm outline-none dark:text-slate-200 dark:placeholder-slate-500"
                      placeholder="9876543210"
                      value={storeCall.number}
                      onChange={e => setStoreCall((prev) => ({ ...prev, number: e.target.value.replace(/\D/g, "").slice(0, 15) }))}
                    />
                  </div>
                </div>
              </div>
              {/* Social Links */}
              <div className="pt-1 space-y-2">
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide dark:text-slate-400">Social Links & Custom Buttons</p>
                {socialLinks.map((s, i) => (
                  <div key={i} className="relative flex flex-col gap-1 rounded-xl border border-slate-200 bg-white p-2 pr-10 text-sm sm:flex-row sm:items-center sm:gap-2 sm:pr-2 dark:border-slate-700 dark:bg-slate-800/60">
                    <span className="font-semibold text-slate-700 w-full sm:w-32 shrink-0 dark:text-slate-300">
                      {s.platform === "Other" && s.title ? `${s.title} (Button)` : s.platform}
                    </span>
                    <span className="flex-1 min-w-0 text-slate-500 truncate dark:text-slate-400">{s.url}</span>
                    <button
                      onClick={() => setSocialLinks(prev => prev.filter((_, j) => j !== i))}
                      className="absolute top-2 right-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition sm:relative sm:top-auto sm:right-auto dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/60"
                      title="Remove link"
                    >
                      <AppIcon name="close" className="text-[14px]" />
                    </button>
                  </div>
                ))}
                <div className="space-y-2">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <select
                      className="w-full rounded-lg border border-slate-200 px-2 pr-8 py-2 text-sm outline-none bg-white sm:w-44 shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      value={newSocialPlatform}
                      onChange={e => setNewSocialPlatform(e.target.value)}
                    >
                      {SOCIAL_PLATFORMS.map(p => <option key={p}>{p}</option>)}
                    </select>
                    <input
                      className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
                      placeholder="https://..."
                      value={newSocialUrl}
                      onChange={e => setNewSocialUrl(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const url = newSocialUrl.trim();
                        if (!url) {
                          showError("Please enter a valid link/URL.");
                          return;
                        }
                        if (newSocialPlatform === "Other") {
                          const title = newSocialTitle.trim();
                          if (!title) {
                            showError("Button/Link name is mandatory for the 'Other' option.");
                            return;
                          }
                          setSocialLinks(prev => [
                            ...prev,
                            { platform: newSocialPlatform, title, url },
                          ]);
                        } else {
                          setSocialLinks(prev => [
                            ...prev,
                            { platform: newSocialPlatform, title: "", url },
                          ]);
                        }
                        setNewSocialUrl("");
                        setNewSocialTitle("");
                      }}
                      className="rounded-lg bg-[#ff751f] px-4 py-2 text-sm font-semibold text-white hover:bg-[#ff8c3a] transition shrink-0"
                    >
                      Add
                    </button>
                  </div>
                  {newSocialPlatform === "Other" && (
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                        Button Name / Title <span className="text-rose-500 font-bold">*</span>
                      </label>
                      <input
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:placeholder-slate-500"
                        placeholder="Button Title (e.g. Book, Blog, Portfolio)"
                        value={newSocialTitle}
                        onChange={e => setNewSocialTitle(e.target.value)}
                        required
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </article>



          <div className="lg:col-span-2">
            <button onClick={handleStoreSave} disabled={isSavingStore}
              className="w-full rounded-2xl bg-[#ff751f] px-6 py-3 text-sm font-semibold text-white shadow-md hover:bg-[#ff8c3a] disabled:bg-slate-300 transition">
              {isSavingStore ? "Saving Store Options..." : "Save All Store Options"}
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════ TAB: TRUST BADGES ══ */}
      {tab === "trustBadges" && (
        <TrustBadgesTab
          initialBadges={seller?.trustBadges || []}
          onSaveSuccess={() => {
            void refreshProfile();
          }}
        />
      )}

      {/* ══════════════════════════════════════ TAB: PRODUCTS ══ */}
      {tab === "products" && (
        <div className="grid gap-6 xl:grid-cols-2 xl:items-stretch">
          {/* Add / Edit product form */}
          <article className="min-w-0 rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-xl font-bold text-slate-900">
                {editingProduct ? "✏️ Edit Product" : "Add New Product"}
              </h2>
              {editingProduct && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-semibold text-rose-700 shadow-sm transition hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/60"
                >
                  <AppIcon name="close" className="text-[22px]" /> Cancel
                </button>
              )}
            </div>

            {editingProduct && (
              <p className="mt-1 rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-700">
                Editing: <strong>{editingProduct.title}</strong>
              </p>
            )}
            {!editingProduct && (
              <p className="mt-1 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-700">
                {products.length}/{maxProducts} products listed
                {products.length >= maxProducts ? " — product limit reached." : ` — ${maxProducts - products.length} remaining.`}
              </p>
            )}
            <form className="mt-4 space-y-4" onSubmit={handleSubmitProduct}>

              {/* ── Section 1: Title + Category */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <label className="block space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-700">Product Title *</span>
                    <span className="text-xs text-slate-500">{productForm.title.length}/{PRODUCT_TITLE_MAX_LENGTH}</span>
                  </div>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
                    placeholder="Home-made Ragi Laddu"
                    value={productForm.title}
                    maxLength={PRODUCT_TITLE_MAX_LENGTH}
                    onChange={e => setProductForm(p => ({ ...p, title: e.target.value.slice(0, PRODUCT_TITLE_MAX_LENGTH) }))}
                    required
                  />
                  <p className="text-xs text-slate-500">Keep the title short so it fits nicely in the store card.</p>
                </label>
                <label className="relative block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Category</span>
                  <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      {productForm.categories.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setProductForm(p => ({ ...p, categories: p.categories.filter((item) => item !== tag) }))}
                          className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-100 transition"
                        >
                          <span className="max-w-[120px] truncate">{tag}</span>
                          <AppIcon name="close" className="text-[8px]" />
                        </button>
                      ))}
                      <input
                        className="min-w-[6rem] flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
                        placeholder="Type or select categories…"
                        value={productForm.categoryInput}
                        autoComplete="off"
                        onChange={e => {
                          const val = e.target.value;
                          setProductForm(p => ({ ...p, categoryInput: val }));
                          const q = val.trim().toLowerCase();
                          setCategorySuggestions(
                            q
                              ? categories.filter(c => c.toLowerCase().includes(q) && !productForm.categories.includes(c))
                              : categories.filter(c => !productForm.categories.includes(c))
                          );
                          setShowSuggestions(true);
                        }}
                        onFocus={() => {
                          const q = productForm.categoryInput.trim().toLowerCase();
                          setCategorySuggestions(
                            q
                              ? categories.filter(c => c.toLowerCase().includes(q) && !productForm.categories.includes(c))
                              : categories.filter(c => !productForm.categories.includes(c))
                          );
                          setShowSuggestions(true);
                        }}
                        onKeyDown={e => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const nextCategory = productForm.categoryInput.trim();
                            if (nextCategory) {
                              setProductForm(p => ({
                                ...p,
                                categories: p.categories.includes(nextCategory) ? p.categories : [...p.categories, nextCategory],
                                categoryInput: "",
                              }));
                              if (!categories.includes(nextCategory)) {
                                setCategories(prev => [...prev, nextCategory]);
                              }
                              setShowSuggestions(false);
                            }
                          }
                        }}
                        onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                      />
                    </div>
                  </div>
                  {(showSuggestions || editingCategory) && (categorySuggestions.length > 0 || (productForm.categoryInput.trim() && !categories.includes(productForm.categoryInput.trim()))) && (
                    <ul className="absolute left-0 right-0 z-30 mt-1 w-full max-w-full rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden">
                      {categorySuggestions.map(c => (
                        <li key={c} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm transition bg-white hover:bg-orange-50">
                          {categoryPendingDelete === c ? (
                            <>
                              <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                                <p className="break-words text-sm font-semibold leading-snug text-slate-800">Delete "{c}"?</p>
                              </div>
                              <button
                                type="button"
                                onMouseDown={async (event) => {
                                  event.stopPropagation();
                                  event.preventDefault();
                                  await deleteSellerCategory(c);
                                }}
                                className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                onMouseDown={(event) => {
                                  event.stopPropagation();
                                  event.preventDefault();
                                  cancelDeleteSellerCategory();
                                }}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                              >
                                No
                              </button>
                            </>
                          ) : editingCategory === c ? (
                            <>
                              <input
                                className="min-w-0 flex-1 rounded-lg border border-orange-200 bg-white px-2 py-1.5 text-sm text-slate-700 outline-none focus:border-orange-400"
                                value={editingCategoryValue}
                                autoFocus
                                onChange={(event) => setEditingCategoryValue(event.target.value)}
                                onKeyDown={async (event) => {
                                  if (event.key === "Enter") {
                                    event.preventDefault();
                                    await saveSellerCategory(c);
                                  }
                                  if (event.key === "Escape") {
                                    cancelEditSellerCategory();
                                  }
                                }}
                                onMouseDown={(event) => event.stopPropagation()}
                              />
                              <button
                                type="button"
                                onMouseDown={async (event) => {
                                  event.stopPropagation();
                                  event.preventDefault();
                                  await saveSellerCategory(c);
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-orange-200 bg-orange-50 text-orange-600 transition hover:bg-orange-100"
                                aria-label={`Save category ${c}`}
                              >
                                <AppIcon name="check" className="text-[14px]" />
                              </button>
                              <button
                                type="button"
                                onMouseDown={(event) => {
                                  event.stopPropagation();
                                  event.preventDefault();
                                  cancelEditSellerCategory();
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-500 transition hover:bg-slate-100"
                                aria-label={`Cancel editing category ${c}`}
                              >
                                <AppIcon name="close" className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onMouseDown={() => {
                                  setProductForm(p => ({
                                    ...p,
                                    categories: p.categories.includes(c) ? p.categories : [...p.categories, c],
                                    categoryInput: "",
                                  }));
                                  setShowSuggestions(false);
                                }}
                                className="text-left flex-1 text-slate-700 hover:text-orange-700"
                              >
                                {c}
                              </button>
                              <button
                                type="button"
                                onMouseDown={(event) => {
                                  event.stopPropagation();
                                  event.preventDefault();
                                  startEditSellerCategory(c);
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-sky-200 bg-sky-50 text-sky-600 transition hover:bg-sky-100 hover:text-sky-700"
                                aria-label={`Edit category ${c}`}
                              >
                                <AppIcon name="edit" className="text-[14px]" />
                              </button>
                              <button
                                type="button"
                                onMouseDown={async (event) => {
                                  event.stopPropagation();
                                  event.preventDefault();
                                  startDeleteSellerCategory(c);
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100 hover:text-rose-700"
                                aria-label={`Delete category ${c}`}
                              >
                                <AppIcon name="trash" className="text-[14px]" />
                              </button>
                            </>
                          )}
                        </li>
                      ))}
                      {productForm.categoryInput.trim() && !categories.includes(productForm.categoryInput.trim()) && (
                        <li
                          onMouseDown={() => {
                            const c = productForm.categoryInput.trim();
                            setProductForm(p => ({
                              ...p,
                              categories: p.categories.includes(c) ? p.categories : [...p.categories, c],
                              categoryInput: "",
                            }));
                            setCategories(prev => prev.includes(c) ? prev : [...prev, c]);
                            setShowSuggestions(false);
                          }}
                          className="cursor-pointer px-4 py-2 text-sm font-semibold text-orange-700 bg-orange-50 border-t border-slate-100 hover:bg-orange-100 transition"
                        >➕ Create "{productForm.categoryInput.trim()}"</li>
                      )}
                    </ul>
                  )}
                </label>
              </div>

              <label className="flex items-start gap-3 rounded-2xl border border-[#ffa366] bg-[#ffeedd]/10 p-4 transition hover:bg-[#ffeedd]/20 dark:border-[#ffa366]/50 dark:bg-[#ffa366]/5 dark:hover:bg-[#ffa366]/10">
                <input
                  type="checkbox"
                  checked={productForm.isRecommended}
                  onChange={e => setProductForm(p => ({ ...p, isRecommended: e.target.checked }))}
                  className="mt-1 h-4 w-4 rounded border-[#ffa366] accent-[#ffa366]"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">Highlight this product as Recommended?</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">Show this product as a recommended item at the top of your storefront.</span>
                </span>
              </label>

              {/* ── Section 2: Images + Description + Notes */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-sm font-semibold text-slate-700">Product Images *</span>
                    <button
                      type="button"
                      onClick={() => setProductForm(p => ({ ...p, imageUrls: [...p.imageUrls, ""] }))}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >+ Add image</button>
                  </div>
                  <div className="space-y-2">
                    {productForm.imageUrls.map((url, index) => (
                      <div key={index} className="rounded-xl border border-slate-200 bg-white p-2">
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <div className="flex-1">
                            <ImageUploadField
                              value={url}
                              folder="products"
                              onChange={(nextUrl) => setProductForm((p) => {
                                const next = [...p.imageUrls];
                                next[index] = nextUrl;
                                return { ...p, imageUrls: next };
                              })}
                              onDeleteUrl={(delUrl) => setProductForm((p) => {
                                const next = [...p.imageDeleteUrls];
                                next[index] = delUrl;
                                return { ...p, imageDeleteUrls: next };
                              })}
                              placeholder="Upload an image file or paste an image URL"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setProductForm((p) => ({
                              ...p,
                              imageUrls: p.imageUrls.length > 1 ? p.imageUrls.filter((_, i) => i !== index) : [""],
                              imageDeleteUrls: p.imageDeleteUrls.length > 1 ? p.imageDeleteUrls.filter((_, i) => i !== index) : [""],
                            }))}
                            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 shadow-sm transition hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/60 shrink-0"
                          >Remove</button>
                        </div>
                        {normalizeImageUrl(url) && (
                          <img src={normalizeImageUrl(url)} alt={`preview-${index + 1}`} className="mt-2 h-24 w-24 rounded-xl object-cover border border-slate-200" />
                        )}
                      </div>
                    ))}
                    <p className="text-xs text-slate-500">Add at least one image. First image is used as default thumbnail.</p>
                  </div>
                </div>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Description</span>
                  <textarea
                    className="min-h-20 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
                    placeholder="Describe the product, its features, ingredients, benefits, or what is included."
                    value={productForm.description}
                    onChange={e => setProductForm(p => ({ ...p, description: e.target.value }))}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Additional Info (Notes)</span>
                  <textarea
                    className="min-h-14 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
                    placeholder="Delivery details, storage instructions, pickup information, etc."
                    value={productForm.notes}
                    onChange={e => setProductForm(p => ({ ...p, notes: e.target.value }))}
                  />
                </label>
              </div>

              {/* ── Section 3: Selling Price + MRP */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Pack Size</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
                    placeholder="500"
                    value={productForm.packSize}
                    onChange={e => setProductForm(p => ({ ...p, packSize: e.target.value }))}
                  />
                  <p className="text-xs text-slate-500">Leave blank if you are using product variants below. </p>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Unit</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
                    placeholder="ml / g / pcs"
                    value={productForm.uom}
                    onChange={e => setProductForm(p => ({ ...p, uom: e.target.value }))}
                  />
                  <p className="text-xs text-slate-500">Displayed along with the pack size.</p>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Selling Price (₹)</span>
                  <input
                    type="number"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
                    placeholder="499"
                    value={productForm.price}
                    onChange={e => setProductForm(p => ({ ...p, price: e.target.value }))}
                  />
                  <p className="text-xs text-slate-500">Leave blank if you have added prices for product variants.</p>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">MRP (₹)</span>
                  <input
                    type="number"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
                    placeholder="599"
                    value={productForm.mrp}
                    onChange={e => setProductForm(p => ({ ...p, mrp: e.target.value }))}
                  />
                  <p className="text-xs text-slate-500">Must be higher than the selling price.</p>
                </label>
              </div>

              {/* ── Section: Inventory / Stock Tracking */}
              <div className="rounded-2xl border border-teal-200/80 bg-teal-50/50 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                      <AppIcon name="products" className="text-[18px] text-teal-600" />
                      Manage Stock / Inventory
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Optionally track stock per variant or product. Sold out items show as &ldquo;Out of Stock&rdquo; automatically.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProductForm(p => ({ ...p, trackInventory: !p.trackInventory }))}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      productForm.trackInventory ? 'bg-teal-600' : 'bg-slate-300'
                    }`}
                    role="switch"
                    aria-checked={productForm.trackInventory}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        productForm.trackInventory ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {productForm.trackInventory && productForm.variants.length === 0 && (
                  <div className="pt-1">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-slate-700">Available Stock (Units)</span>
                      <input
                        type="number"
                        min={0}
                        className="w-full rounded-xl border border-teal-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                        placeholder="e.g. 25"
                        value={productForm.stock}
                        onChange={e => setProductForm(p => ({ ...p, stock: e.target.value }))}
                      />
                      <p className="text-[11px] text-slate-500">When stock drops to 0, ordering is prevented and you receive an alert email.</p>
                    </label>
                  </div>
                )}
              </div>

              {/* ── Section 4: Variants */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div>
                  <p className="text-sm font-semibold text-slate-700">Product Variants &amp; Pricing</p>
                  <p className="text-xs text-slate-500 mt-0.5">Add different sizes or variations of this product along with their prices{productForm.trackInventory ? " and individual stock" : ""}.</p>
                </div>
                <div className="space-y-3">
                  {productForm.variants.map((v, i) => (
                    <div key={i} className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
                      <div className="space-y-2.5">
                        {/* Row 1: Pack size + Unit */}
                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block min-w-0 space-y-1">
                            <span className="text-xs font-semibold text-slate-500">Pack size</span>
                            <input
                              className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400"
                              placeholder="e.g. 500"
                              value={v.label}
                              onChange={e => setProductForm(p => { const vv = [...p.variants]; vv[i] = { ...vv[i], label: e.target.value }; return { ...p, variants: vv }; })}
                            />
                          </label>
                          <label className="block min-w-0 space-y-1">
                            <span className="text-xs font-semibold text-slate-500">Unit</span>
                            <input
                              className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400"
                              placeholder="g / ml"
                              value={v.uom}
                              onChange={e => setProductForm(p => { const vv = [...p.variants]; vv[i] = { ...vv[i], uom: e.target.value }; return { ...p, variants: vv }; })}
                            />
                          </label>
                        </div>
                        {/* Row 2: Selling Price + MRP + Stock */}
                        <div className={`grid ${productForm.trackInventory ? "grid-cols-3" : "grid-cols-2"} gap-2.5`}>
                          <label className="block min-w-0 space-y-1">
                            <span className="text-xs font-semibold text-slate-500">Selling (₹)</span>
                            <input
                              type="number"
                              min={0}
                              className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400"
                              placeholder="499"
                              value={v.amount}
                              onChange={e => setProductForm(p => { const vv = [...p.variants]; vv[i] = { ...vv[i], amount: e.target.value }; return { ...p, variants: vv }; })}
                            />
                          </label>
                          <label className="block min-w-0 space-y-1">
                            <span className="text-xs font-semibold text-slate-500">MRP (₹)</span>
                            <input
                              type="number"
                              min={0}
                              className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-slate-400"
                              placeholder="599"
                              value={v.mrp}
                              onChange={e => setProductForm(p => { const vv = [...p.variants]; vv[i] = { ...vv[i], mrp: e.target.value }; return { ...p, variants: vv }; })}
                            />
                          </label>
                          {productForm.trackInventory && (
                            <label className="block min-w-0 space-y-1">
                              <span className="text-xs font-semibold text-teal-700">Stock (Units)</span>
                              <input
                                type="number"
                                min={0}
                                className="w-full min-w-0 rounded-lg border border-teal-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500"
                                placeholder="10"
                                value={v.stock}
                                onChange={e => setProductForm(p => { const vv = [...p.variants]; vv[i] = { ...vv[i], stock: e.target.value }; return { ...p, variants: vv }; })}
                              />
                            </label>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setProductForm(p => {
                            const vv = [...p.variants];
                            vv[i] = { ...vv[i], isActive: !vv[i].isActive };
                            return { ...p, variants: vv };
                          })}
                          className={`inline-flex h-9 items-center justify-center rounded-lg border px-3 text-sm font-semibold transition ${v.isActive
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                        >
                          {v.isActive ? "Active" : "Inactive"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setProductForm(p => ({ ...p, variants: p.variants.filter((_, j) => j !== i) }))}
                          className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 text-sm font-semibold text-rose-700 hover:bg-rose-100 transition"
                          aria-label={`Remove variant ${i + 1}`}
                          title="Remove variant"
                        >
                          <AppIcon name="close" className="text-[14px]" />
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                  {productForm.variants.length < maxVariants ? (
                    <button
                      type="button"
                      onClick={() => setProductForm(p => ({ ...p, variants: [...p.variants, { label: "", uom: "", amount: "", mrp: "", stock: "", isActive: true }] }))}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 transition"
                    >+ Add Variant ({productForm.variants.length}/{maxVariants})</button>
                  ) : (
                    <p className="text-xs font-semibold text-amber-700 bg-amber-50 rounded-lg p-2 border border-amber-200">
                      ⚠️ Maximum {maxVariants} variants reached for your current plan.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap justify-between gap-2 pt-1">
                {editingProduct && (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 sm:w-auto"
                  >
                    <AppIcon name="close" className="text-[22px]" /> Cancel Edit
                  </button>
                )}
                <button type="submit" disabled={isSubmittingProduct || (!editingProduct && products.length >= maxProducts)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#ff751f] hover:bg-[#ff8c3a] px-6 py-3 text-sm font-semibold text-white shadow-md transition disabled:bg-slate-300 sm:flex-1">
                  {isSubmittingProduct
                    ? (editingProduct ? "Saving…" : "Saving...")
                    : editingProduct ? <><AppIcon name="edit" className="text-[22px]" />Update Product</> : <><AppIcon name="products" className="text-[22px]" />Add Product</>}
                </button>
              </div>
            </form>
          </article>

          {/* Product catalog */}
          <div className="xl:self-start min-w-0">
            <article className="min-w-0 flex flex-col rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              {/* Catalog header + search */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="font-heading text-xl font-bold text-slate-900">Product Catalog</h2>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-500">{products.length}</span>
              </div>
              {/* Search bar with filter icon */}
              <div className="relative">
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-orange-100 bg-orange-50/70 px-3 py-2 dark:border-slate-700 dark:bg-slate-900/75">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-orange-600 dark:text-orange-400">
                    <AppIcon name="search" className="text-[22px]" />
                  </span>
                  <input
                    className="flex-1 min-w-0 bg-transparent text-sm outline-none placeholder:text-slate-400"
                    placeholder="Search products…"
                    value={catalogSearch}
                    onChange={e => setCatalogSearch(e.target.value)}
                  />
                  {catalogCategory && (
                    <button
                      type="button"
                      onClick={() => { setCatalogCategory(""); setShowFilterDropdown(false); }}
                      className="flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-4 py-1.5 text-lg font-bold text-orange-700 hover:bg-orange-100 hover:scale-105 active:scale-95 transition dark:border-orange-850 dark:bg-orange-950/40 dark:text-orange-350 shadow-sm"
                    >
                      <span className="max-w-[180px] truncate">{catalogCategory}</span>
                      <AppIcon name="close" className="text-[15px]" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowFilterDropdown(v => !v)}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition shadow-sm ${catalogCategory || showFilterDropdown
                      ? "border-orange-350 bg-orange-100 text-orange-700 dark:border-orange-800 dark:bg-orange-900/60 dark:text-orange-300"
                      : "border-orange-100 bg-orange-50 text-orange-600 hover:bg-orange-100 dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400"
                      }`}
                    title="Filter by category"
                  >
                    <AppIcon name="filter" className="text-[18px]" />
                  </button>
                </div>
                {/* Filter dropdown */}
                {showFilterDropdown && categories.length > 0 && (
                  <div className="absolute right-0 z-30 mt-1 w-48 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden dark:border-orange-900/40 dark:bg-slate-950">
                    <p className="px-3 pt-2.5 pb-1 text-xs font-bold uppercase text-slate-400">Filter by Category</p>
                    <ul className="max-h-52 overflow-y-auto py-1">
                      {categories.map(c => (
                        <li key={c}>
                          <button
                            type="button"
                            onClick={() => { setCatalogCategory(prev => prev === c ? "" : c); setShowFilterDropdown(false); }}
                            className={`flex w-full items-center gap-2 px-3 py-2 text-sm transition ${catalogCategory === c
                              ? "bg-orange-50 font-semibold text-orange-800"
                              : "text-slate-700 hover:bg-slate-50"
                              }`}
                          >
                            <span className={`h-3.5 w-3.5 rounded-full border flex-shrink-0 ${catalogCategory === c ? "border-orange-500 bg-orange-500" : "border-slate-300"
                              }`} />
                            {c}
                          </button>
                        </li>
                      ))}
                    </ul>
                    {catalogCategory && (
                      <div className="border-t border-slate-100 px-2 py-1.5">
                        <button
                          type="button"
                          onClick={() => { setCatalogCategory(""); setShowFilterDropdown(false); }}
                          className="w-full rounded-lg px-2 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition"
                        >Clear filter</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {loading && <p className="mt-4 text-sm text-slate-500">Loading...</p>}
              {!loading && products.length === 0 && <p className="mt-4 text-sm text-slate-500">No products yet.</p>}
              
              {!loading && products.length > 0 && (() => {
                const filtered = products.filter(prod => {
                  const q = catalogSearch.trim().toLowerCase();
                  const categoryText = getProductCategories(prod).join(" ").toLowerCase();
                  const matchSearch = !q || prod.title.toLowerCase().includes(q) || categoryText.includes(q) || (prod.category || "").toLowerCase().includes(q);
                  const matchCat = productMatchesCategory(prod, catalogCategory);
                  return matchSearch && matchCat;
                });
                
                const total = filtered.length;
                const totalPages = Math.ceil(total / catalogLimit) || 1;
                
                // Ensure page is within range if list gets filtered down
                const currentPage = Math.max(1, Math.min(catalogPage, totalPages));
                if (currentPage !== catalogPage && totalPages > 0) {
                  setTimeout(() => setCatalogPage(currentPage), 0);
                }
                
                const startIdx = total === 0 ? 0 : (currentPage - 1) * catalogLimit + 1;
                const endIdx = Math.min(currentPage * catalogLimit, total);
                const paginated = filtered.slice((currentPage - 1) * catalogLimit, currentPage * catalogLimit);

                return (
                  <>
                    <div className="mt-3 max-h-[560px] overflow-y-auto space-y-3 pr-1.5">
                      {paginated.map((prod) => {
                        const productImages = getProductImages(prod);
                        const hasVariantOptions = Boolean(prod.variants && prod.variants.some((v) => v.options.length > 0));
                        const hasVariantList = hasVariantOptions || Boolean(prod.variantItems && prod.variantItems.length > 0);
                        const categories = getProductCategories(prod);

                        return (
                          <div
                            key={prod._id}
                            className={`rounded-2xl border p-3.5 sm:p-4 transition ${
                              prod.isActive
                                ? "border-slate-200 bg-slate-50/80 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900/70 dark:hover:border-slate-600"
                                : "border-slate-100 bg-slate-100/90 opacity-65 dark:border-slate-800 dark:bg-slate-950/70"
                            }`}
                          >
                            {/* Top Row: Thumbnail + Title/Meta + Price & Actions */}
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div className="flex items-start gap-3 flex-1 min-w-0">
                                {productImages.length > 0 ? (
                                  <div className="relative h-16 w-16 sm:h-[72px] sm:w-[72px] shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900">
                                    <img
                                      src={productImages[0]}
                                      alt={prod.title}
                                      className="h-full w-full object-cover"
                                    />
                                    {productImages.length > 1 && (
                                      <span className="absolute bottom-1 right-1 rounded-full bg-slate-900/80 px-1.5 py-0.5 text-[9px] font-bold leading-none text-white backdrop-blur-xs">
                                        {productImages.length} imgs
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <div className="flex h-16 w-16 sm:h-[72px] sm:w-[72px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                                    <AppIcon name="products" className="text-slate-400 text-2xl" />
                                  </div>
                                )}

                                <div className="flex-1 min-w-0">
                                  <p
                                    className="line-clamp-2 text-sm sm:text-[15px] font-semibold leading-snug text-slate-800 break-words dark:text-slate-100"
                                    title={prod.title}
                                  >
                                    {prod.title}
                                  </p>

                                  {/* Categories, Badges & Stock Status */}
                                  {(prod.isRecommended ||
                                    (prod.trackInventory && !hasVariantOptions) ||
                                    categories.length > 0) && (
                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                      {prod.isRecommended && (
                                        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold leading-tight text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-400">
                                          Recommended
                                        </span>
                                      )}
                                      {prod.trackInventory && !hasVariantOptions && (
                                        prod.isOutOfStock || (prod.stock !== undefined && prod.stock <= 0) ? (
                                          <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold leading-tight text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400">
                                            Out of Stock
                                          </span>
                                        ) : prod.stock !== undefined && prod.stock <= 3 ? (
                                          <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold leading-tight text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-400">
                                            Low Stock: {prod.stock}
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold leading-tight text-teal-700 dark:border-teal-900/50 dark:bg-teal-950/40 dark:text-teal-400">
                                            Stock: {prod.stock ?? 0}
                                          </span>
                                        )
                                      )}
                                      {categories.map((tag) => (
                                        <span
                                          key={`${prod._id}-${tag}`}
                                          className="inline-flex items-center rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold leading-tight text-orange-700 dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400"
                                        >
                                          {tag}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Right Side: Price + Actions */}
                              <div className="flex items-center justify-between gap-3 border-t border-slate-200/70 pt-2.5 sm:shrink-0 sm:justify-end sm:border-t-0 sm:pt-0 dark:border-slate-800">
                                <div className="flex flex-row items-baseline gap-1.5 sm:flex-col sm:items-end sm:gap-0 text-left sm:text-right min-w-[56px]">
                                  <span className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                    ₹{prod.price}
                                  </span>
                                  {prod.mrp > 0 && prod.mrp > prod.price && (
                                    <span className="text-xs text-slate-400 line-through whitespace-nowrap">
                                      ₹{prod.mrp}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    onClick={() => handleStartEdit(prod)}
                                    className="h-8 w-8 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 transition dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-400"
                                    title="Edit Product"
                                  >
                                    <AppIcon name="edit" className="text-[16px] sm:text-[18px]" />
                                  </button>

                                  <button
                                    onClick={() => handleToggleProduct(prod._id)}
                                    className={`h-8 w-8 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-xl border transition ${
                                      prod.isActive
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900/50"
                                        : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                                    }`}
                                    title={prod.isActive ? "Deactivate Product" : "Activate Product"}
                                  >
                                    <AppIcon name={prod.isActive ? "pause" : "play"} className="text-[16px] sm:text-[18px]" />
                                  </button>

                                  <button
                                    onClick={() => handleDeleteProduct(prod)}
                                    className="h-8 w-8 sm:h-9 sm:w-9 inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400"
                                    title="Delete Product"
                                  >
                                    <AppIcon name="trash" className="text-[16px] sm:text-[18px]" />
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* Bottom Row: Full-width Variant Pills */}
                            {hasVariantList && (
                              <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200/60 pt-2.5 dark:border-slate-800/80">
                                {hasVariantOptions ? (
                                  prod.variants.flatMap((variant) =>
                                    variant.options.map((option) => {
                                      const priceKey = getVariantPriceKey(variant.label, option);
                                      const fallbackItem = prod.variantItems?.find(
                                        (item) =>
                                          item.variantId === `legacy:${priceKey}` ||
                                          item.variantId === `legacy:${getVariantPriceKey("Variant", option)}` ||
                                          item.title === option ||
                                          item.attributes?.[variant.label] === option,
                                      );
                                      const variantPrice =
                                        prod.variantPrices?.[priceKey] ?? fallbackItem?.price;
                                      const variantMrp =
                                        prod.variantMrps?.[priceKey] ?? fallbackItem?.mrp;
                                      const isInactive = fallbackItem?.isActive === false;
                                      const isOut =
                                        !isInactive &&
                                        prod.trackInventory &&
                                        (fallbackItem?.isOutOfStock ||
                                          (fallbackItem?.stock !== undefined && fallbackItem.stock <= 0));
                                      const isLow =
                                        !isInactive &&
                                        prod.trackInventory &&
                                        fallbackItem?.stock !== undefined &&
                                        fallbackItem.stock > 0 &&
                                        fallbackItem.stock <= 3;

                                      return (
                                        <span
                                          key={`${variant.label}-${option}`}
                                          className={`inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl border px-2.5 py-1 text-xs leading-none transition ${
                                            isInactive
                                              ? "border-slate-200 bg-slate-100/90 text-slate-400 opacity-75 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-500"
                                              : isOut
                                                ? "border-rose-200 bg-rose-50 text-rose-700 font-medium dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-400"
                                                : isLow
                                                  ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-400"
                                                  : "border-slate-200 bg-white text-slate-700 shadow-2xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                          }`}
                                        >
                                          <span className={`whitespace-nowrap ${isInactive ? "line-through" : "font-semibold"}`}>
                                            {option}
                                          </span>
                                          {variantPrice !== undefined && variantPrice > 0 && (
                                            <>
                                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">•</span>
                                              <span className="whitespace-nowrap font-bold text-slate-900 dark:text-slate-100">
                                                ₹{variantPrice}
                                              </span>
                                              {variantMrp && variantMrp > variantPrice ? (
                                                <span className="whitespace-nowrap text-[11px] text-slate-400 line-through">
                                                  ₹{variantMrp}
                                                </span>
                                              ) : null}
                                            </>
                                          )}
                                          {isInactive ? (
                                            <span className="whitespace-nowrap inline-flex items-center rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                              Inactive
                                            </span>
                                          ) : (
                                            <span className="whitespace-nowrap inline-flex items-center rounded-full border border-emerald-200/80 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-400">
                                              Active
                                            </span>
                                          )}
                                          {!isInactive && prod.trackInventory && fallbackItem?.stock !== undefined && (
                                            <span className={`whitespace-nowrap text-[11px] ${isOut ? "text-rose-600 font-bold" : isLow ? "text-amber-700 font-semibold" : "text-teal-600"}`}>
                                              {isOut ? "• Out of Stock" : `• ${fallbackItem.stock} left`}
                                            </span>
                                          )}
                                        </span>
                                      );
                                    })
                                  )
                                ) : (
                                  prod.variantItems?.map((item, itemIdx) => {
                                    const isInactive = item.isActive === false;
                                    const isOut =
                                      !isInactive &&
                                      prod.trackInventory &&
                                      (item.isOutOfStock || (item.stock !== undefined && item.stock <= 0));
                                    const isLow =
                                      !isInactive &&
                                      prod.trackInventory &&
                                      item.stock !== undefined &&
                                      item.stock > 0 &&
                                      item.stock <= 3;

                                    return (
                                      <span
                                        key={item.variantId || itemIdx}
                                        className={`inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl border px-2.5 py-1 text-xs leading-none transition ${
                                          isInactive
                                            ? "border-slate-200 bg-slate-100/90 text-slate-400 opacity-75 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-500"
                                            : isOut
                                              ? "border-rose-200 bg-rose-50 text-rose-700 font-medium dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-400"
                                              : isLow
                                                ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-400"
                                                : "border-slate-200 bg-white text-slate-700 shadow-2xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                        }`}
                                      >
                                        <span className={`whitespace-nowrap ${isInactive ? "line-through" : "font-semibold"}`}>
                                          {item.title}
                                        </span>
                                        {item.price > 0 && (
                                          <>
                                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">•</span>
                                            <span className="whitespace-nowrap font-bold text-slate-900 dark:text-slate-100">
                                              ₹{item.price}
                                            </span>
                                            {item.mrp && item.mrp > item.price ? (
                                              <span className="whitespace-nowrap text-[11px] text-slate-400 line-through">
                                                ₹{item.mrp}
                                              </span>
                                            ) : null}
                                          </>
                                        )}
                                        {isInactive ? (
                                          <span className="whitespace-nowrap inline-flex items-center rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                            Inactive
                                          </span>
                                        ) : (
                                          <span className="whitespace-nowrap inline-flex items-center rounded-full border border-emerald-200/80 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-emerald-700 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-400">
                                            Active
                                          </span>
                                        )}
                                        {!isInactive && prod.trackInventory && item.stock !== undefined && (
                                          <span className={`whitespace-nowrap text-[11px] ${isOut ? "text-rose-600 font-bold" : isLow ? "text-amber-700 font-semibold" : "text-teal-600"}`}>
                                            {isOut ? "• Out of Stock" : `• ${item.stock} left`}
                                          </span>
                                        )}
                                      </span>
                                    );
                                  })
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {total === 0 && (
                        <p className="py-4 text-center text-sm text-slate-400">No products match your search / filter.</p>
                      )}
                    </div>

                    {/* Pagination Footer */}
                    {total > 0 && (
                      <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-sm text-slate-500">
                        {/* Left: Range Info */}
                        <div>
                          Showing <span className="font-semibold text-slate-800 dark:text-slate-200">{startIdx}</span> to{" "}
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{endIdx}</span> of{" "}
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{total}</span> products
                        </div>

                        {/* Middle: Items per page select dropdown */}
                        <div className="flex items-center gap-2">
                          <select
                            value={catalogLimit}
                            onChange={(e) => {
                              setCatalogLimit(Number(e.target.value));
                              setCatalogPage(1);
                            }}
                            className="min-w-[125px] rounded-xl border border-orange-100 bg-orange-50/50 pl-3 pr-9 py-1.5 text-xs font-semibold text-slate-700 outline-none hover:bg-orange-50 hover:border-orange-200 transition dark:border-slate-700 dark:bg-slate-900 dark:text-slate-350"
                          >
                            <option value={5}>5 per page</option>
                            <option value={10}>10 per page</option>
                            <option value={20}>20 per page</option>
                            <option value={50}>50 per page</option>
                          </select>
                        </div>

                        {/* Right: Page controls */}
                        <div className="flex items-center gap-1.5">
                          {/* Previous Button */}
                          <button
                            type="button"
                            disabled={currentPage === 1}
                            onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white transition dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
                          >
                            <AppIcon name="chevronLeft" className="text-[14px]" />
                          </button>

                          {/* Page buttons */}
                          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
                            if (p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1) {
                              return (
                                <button
                                  key={p}
                                  type="button"
                                  onClick={() => setCatalogPage(p)}
                                  className={`flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-bold transition ${
                                    p === currentPage
                                      ? "border-[#ff751f] bg-[#ff751f] text-white"
                                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
                                  }`}
                                >
                                  {p}
                                </button>
                              );
                            }
                            if (p === 2 || p === totalPages - 1) {
                              return (
                                <span key={p} className="px-1 text-slate-400">
                                  ...
                                </span>
                              );
                            }
                            return null;
                          })}

                          {/* Next Button */}
                          <button
                            type="button"
                            disabled={currentPage === totalPages}
                            onClick={() => setCatalogPage((p) => Math.min(totalPages, p + 1))}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white transition dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
                          >
                            <AppIcon name="chevronRight" className="text-[14px]" />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </article>

          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════ TAB: INVENTORY ══ */}
      {tab === "inventory" && (() => {
        // Collect all inventory rows
        const inventoryRows: {
          rowKey: string;
          productId: string;
          variantId?: string;
          title: string;
          variantTitle: string;
          category: string;
          imageUrl: string;
          price: number;
          mrp: number;
          stock: number;
          isOutOfStock: boolean;
          isActive: boolean;
        }[] = [];

        for (const prod of products) {
          if (!prod.trackInventory) continue;

          const hasVariantItems = Array.isArray(prod.variantItems) && prod.variantItems.length > 0;
          const hasLegacyVariants = Array.isArray(prod.variants) && prod.variants.some((v) => (v.options || []).length > 0);

          if (hasVariantItems) {
            for (const vItem of prod.variantItems || []) {
              const isOut = Boolean(vItem.isOutOfStock || (vItem.stock !== undefined && vItem.stock <= 0));
              inventoryRows.push({
                rowKey: `${prod._id}-${vItem.variantId || vItem.title}`,
                productId: prod._id,
                variantId: vItem.variantId || vItem.title,
                title: prod.title,
                variantTitle: vItem.title || "Variant",
                category: prod.category || (prod.categories && prod.categories[0]) || "General",
                imageUrl: getProductImages(prod)[0] || "",
                price: vItem.price || prod.price,
                mrp: vItem.mrp || prod.mrp,
                stock: vItem.stock ?? 0,
                isOutOfStock: isOut,
                isActive: vItem.isActive !== false && prod.isActive,
              });
            }
          } else if (hasLegacyVariants) {
            for (const variant of prod.variants || []) {
              for (const option of variant.options || []) {
                const priceKey = getVariantPriceKey(variant.label, option);
                const fallbackItem = prod.variantItems?.find(
                  (item) =>
                    item.variantId === `legacy:${priceKey}` ||
                    item.variantId === `legacy:${getVariantPriceKey("Variant", option)}` ||
                    item.title === option ||
                    item.attributes?.[variant.label] === option
                );
                const vPrice = prod.variantPrices?.[priceKey] ?? fallbackItem?.price ?? prod.price;
                const vMrp = prod.variantMrps?.[priceKey] ?? fallbackItem?.mrp ?? prod.mrp;
                const vStock = fallbackItem?.stock ?? 0;
                const isOut = Boolean(fallbackItem?.isOutOfStock || (fallbackItem?.stock !== undefined && fallbackItem.stock <= 0));

                inventoryRows.push({
                  rowKey: `${prod._id}-${priceKey}`,
                  productId: prod._id,
                  variantId: `legacy:${priceKey}`,
                  title: prod.title,
                  variantTitle: option,
                  category: prod.category || (prod.categories && prod.categories[0]) || "General",
                  imageUrl: getProductImages(prod)[0] || "",
                  price: vPrice,
                  mrp: vMrp,
                  stock: vStock,
                  isOutOfStock: isOut,
                  isActive: fallbackItem?.isActive !== false && prod.isActive,
                });
              }
            }
          } else {
            const isOut = Boolean(prod.isOutOfStock || (prod.stock !== undefined && prod.stock <= 0));
            inventoryRows.push({
              rowKey: prod._id,
              productId: prod._id,
              variantId: undefined,
              title: prod.title,
              variantTitle: "Standard Product",
              category: prod.category || (prod.categories && prod.categories[0]) || "General",
              imageUrl: getProductImages(prod)[0] || "",
              price: prod.price,
              mrp: prod.mrp,
              stock: prod.stock ?? 0,
              isOutOfStock: isOut,
              isActive: prod.isActive,
            });
          }
        }

        // Metrics
        const totalItems = inventoryRows.length;
        const inStockItems = inventoryRows.filter((i) => !i.isOutOfStock && i.stock > 3).length;
        const lowStockItems = inventoryRows.filter((i) => !i.isOutOfStock && i.stock > 0 && i.stock <= 3).length;
        const outOfStockItems = inventoryRows.filter((i) => i.isOutOfStock || i.stock <= 0).length;

        // Categories
        const categoriesList = Array.from(new Set(inventoryRows.map((i) => i.category).filter(Boolean)));

        // Filtering
        const filteredRows = inventoryRows.filter((row) => {
          const q = inventorySearch.trim().toLowerCase();
          const matchSearch =
            !q ||
            row.title.toLowerCase().includes(q) ||
            row.variantTitle.toLowerCase().includes(q) ||
            row.category.toLowerCase().includes(q);

          let matchStatus = true;
          if (inventoryFilter === "in_stock") matchStatus = !row.isOutOfStock && row.stock > 3;
          else if (inventoryFilter === "low_stock") matchStatus = !row.isOutOfStock && row.stock > 0 && row.stock <= 3;
          else if (inventoryFilter === "out_of_stock") matchStatus = row.isOutOfStock || row.stock <= 0;

          const matchCat = !inventoryCategory || row.category === inventoryCategory;

          return matchSearch && matchStatus && matchCat;
        });

        return (
          <div className="space-y-4">
            {/* Top Stat Metric Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div
                onClick={() => setInventoryFilter("all")}
                className={`cursor-pointer rounded-2xl border p-3.5 sm:p-4 transition ${
                  inventoryFilter === "all"
                    ? "border-orange-500 bg-orange-50/70 dark:border-orange-500/80 dark:bg-orange-950/30"
                    : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Tracked</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <AppIcon name="inventory" className="text-[14px]" />
                  </span>
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{totalItems}</p>
                <p className="mt-0.5 text-xs text-slate-400">Tracked SKU units</p>
              </div>

              <div
                onClick={() => setInventoryFilter("in_stock")}
                className={`cursor-pointer rounded-2xl border p-3.5 sm:p-4 transition ${
                  inventoryFilter === "in_stock"
                    ? "border-teal-500 bg-teal-50/70 dark:border-teal-500/80 dark:bg-teal-950/30"
                    : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">In Stock</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-400">
                    <AppIcon name="check" className="text-[14px]" />
                  </span>
                </div>
                <p className="mt-2 text-2xl font-bold text-teal-700 dark:text-teal-400">{inStockItems}</p>
                <p className="mt-0.5 text-xs text-teal-600/70 dark:text-teal-400/70">Adequate inventory</p>
              </div>

              <div
                onClick={() => setInventoryFilter("low_stock")}
                className={`cursor-pointer rounded-2xl border p-3.5 sm:p-4 transition ${
                  inventoryFilter === "low_stock"
                    ? "border-amber-500 bg-amber-50/70 dark:border-amber-500/80 dark:bg-amber-950/30"
                    : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">Low Stock</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400">
                    ⚠️
                  </span>
                </div>
                <p className="mt-2 text-2xl font-bold text-amber-700 dark:text-amber-400">{lowStockItems}</p>
                <p className="mt-0.5 text-xs text-amber-600/70 dark:text-amber-400/70">{"\u2264"} 3 units remaining</p>
              </div>

              <div
                onClick={() => setInventoryFilter("out_of_stock")}
                className={`cursor-pointer rounded-2xl border p-3.5 sm:p-4 transition ${
                  inventoryFilter === "out_of_stock"
                    ? "border-rose-500 bg-rose-50/70 dark:border-rose-500/80 dark:bg-rose-950/30"
                    : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">Out of Stock</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400">
                    ✕
                  </span>
                </div>
                <p className="mt-2 text-2xl font-bold text-rose-700 dark:text-rose-400">{outOfStockItems}</p>
                <p className="mt-0.5 text-xs text-rose-600/70 dark:text-rose-400/70">Needs replenishment</p>
              </div>
            </div>

            {/* Inventory Management Card */}
            <article className="rounded-3xl border border-white/70 bg-white/90 p-4 shadow-card sm:p-6 dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              {/* Header & Controls */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h2 className="font-heading text-lg font-bold text-slate-900 sm:text-xl dark:text-white">Inventory & Stock</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Manage real-time product stock quantities and availability.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadData()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    <AppIcon name="refresh" className="text-[14px]" /> Refresh
                  </button>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                {/* Search */}
                <div className="flex flex-1 max-w-md items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 transition focus-within:border-orange-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-100/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus-within:ring-orange-950/40">
                  <AppIcon name="search" className="text-slate-400 shrink-0 text-[15px]" />
                  <input
                    type="text"
                    value={inventorySearch}
                    onChange={(e) => setInventorySearch(e.target.value)}
                    placeholder="Search product, variant, category..."
                    className="w-full bg-transparent text-xs font-medium text-slate-800 placeholder-slate-400 outline-none dark:text-slate-100"
                  />
                  {inventorySearch && (
                    <button
                      type="button"
                      onClick={() => setInventorySearch("")}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
                    >
                      <AppIcon name="close" className="text-[12px]" />
                    </button>
                  )}
                </div>

                {/* Category Dropdown */}
                {categoriesList.length > 0 && (
                  <select
                    value={inventoryCategory}
                    onChange={(e) => setInventoryCategory(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none hover:border-slate-300 transition dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    <option value="">All Categories</option>
                    {categoriesList.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Table Container */}
              <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Product / Item</th>
                      <th className="px-4 py-3">Price</th>
                      <th className="px-4 py-3">Current Stock</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Quick Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 bg-white dark:bg-slate-950/60">
                    {filteredRows.length > 0 ? (
                      filteredRows.map((row) => {
                        const isUpdating = inventoryUpdatingKey === row.rowKey;
                        const currentDraft = inventoryStockDrafts[row.rowKey] ?? row.stock;
                        const isOut = row.isOutOfStock || row.stock <= 0;
                        const isLow = !isOut && row.stock > 0 && row.stock <= 3;

                        return (
                          <tr
                            key={row.rowKey}
                            className="transition hover:bg-slate-50/80 dark:hover:bg-slate-900/40"
                          >
                            {/* Product & Variant */}
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-3">
                                {row.imageUrl ? (
                                  <img
                                    src={row.imageUrl}
                                    alt={row.title}
                                    className="h-10 w-10 rounded-xl object-cover border border-slate-200 shrink-0 dark:border-slate-700"
                                  />
                                ) : (
                                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-400 shrink-0 dark:bg-slate-800">
                                    <AppIcon name="products" className="text-lg" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-xs sm:max-w-md">
                                    {row.title}
                                  </p>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                    {row.variantTitle !== "Standard Product" && (
                                      <span className="inline-block rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-bold text-orange-700 border border-orange-200/60 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-900/40">
                                        {row.variantTitle}
                                      </span>
                                    )}
                                    <span className="inline-block rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-850 dark:text-slate-400">
                                      {row.category}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Price */}
                            <td className="px-4 py-3.5 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                              <span>₹{row.price}</span>
                              {row.mrp > row.price && (
                                <span className="ml-1 text-[11px] text-slate-400 line-through">
                                  ₹{row.mrp}
                                </span>
                              )}
                            </td>

                            {/* Stock Quantity Stepper + Update Button */}
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <div className="flex items-center gap-2.5">
                                <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50/80 p-0.5 shadow-2xs dark:border-slate-700 dark:bg-slate-900">
                                  <button
                                    type="button"
                                    disabled={isUpdating || currentDraft <= 0}
                                    onClick={() => {
                                      const next = Math.max(0, currentDraft - 1);
                                      setInventoryStockDrafts((p) => ({ ...p, [row.rowKey]: next }));
                                    }}
                                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-white font-bold text-slate-600 shadow-2xs hover:bg-slate-100 hover:text-slate-900 active:scale-95 disabled:opacity-30 transition dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min={0}
                                    value={currentDraft}
                                    onChange={(e) => {
                                      const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                                      setInventoryStockDrafts((p) => ({ ...p, [row.rowKey]: val }));
                                    }}
                                    className="h-7 w-12 bg-transparent text-center font-bold text-slate-900 text-xs outline-none [-moz-appearance:_textfield] [&::-webkit-inner-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:m-0 [&::-webkit-outer-spin-button]:appearance-none dark:text-white"
                                  />
                                  <button
                                    type="button"
                                    disabled={isUpdating}
                                    onClick={() => {
                                      const next = currentDraft + 1;
                                      setInventoryStockDrafts((p) => ({ ...p, [row.rowKey]: next }));
                                    }}
                                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-white font-bold text-slate-600 shadow-2xs hover:bg-slate-100 hover:text-slate-900 active:scale-95 disabled:opacity-30 transition dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                                  >
                                    +
                                  </button>
                                </div>

                                {/* Update Button */}
                                <button
                                  type="button"
                                  disabled={isUpdating}
                                  onClick={() => {
                                    void handleQuickStockUpdate(row.productId, row.variantId, row.rowKey, currentDraft);
                                  }}
                                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold shadow-xs transition-all duration-150 active:scale-95 ${
                                    currentDraft !== row.stock
                                      ? "bg-gradient-to-r from-[#ff751f] to-amber-500 text-white shadow-orange-500/25 hover:from-[#ff8c3a] hover:to-amber-600 ring-2 ring-orange-300/60"
                                      : "border border-slate-200 bg-slate-900 text-white hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
                                  }`}
                                  title="Save updated stock quantity"
                                >
                                  {isUpdating ? (
                                    <>
                                      <AppIcon name="pending" className="text-[13px] animate-spin" />
                                      Updating...
                                    </>
                                  ) : currentDraft !== row.stock ? (
                                    <>
                                      <AppIcon name="check" className="text-[13px]" />
                                      Save Stock
                                    </>
                                  ) : (
                                    <>
                                      <AppIcon name="save" className="text-[13px]" />
                                      Update
                                    </>
                                  )}
                                </button>
                              </div>
                            </td>

                            {/* Status Badge */}
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              {isOut ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                                  Out of Stock
                                </span>
                              ) : isLow ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                  Low Stock ({row.stock})
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-700 dark:border-teal-900/40 dark:bg-teal-950/30 dark:text-teal-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-teal-500" />
                                  In Stock ({row.stock})
                                </span>
                              )}
                            </td>

                            {/* Quick Action Toggle */}
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={isUpdating}
                                onClick={() => {
                                  if (isOut) {
                                    // Mark in stock with default 10
                                    const next = row.stock > 0 ? row.stock : 10;
                                    setInventoryStockDrafts((p) => ({ ...p, [row.rowKey]: next }));
                                    void handleQuickStockUpdate(row.productId, row.variantId, row.rowKey, next, false);
                                  } else {
                                    // Mark out of stock
                                    setInventoryStockDrafts((p) => ({ ...p, [row.rowKey]: 0 }));
                                    void handleQuickStockUpdate(row.productId, row.variantId, row.rowKey, 0, true);
                                  }
                                }}
                                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                                  isOut
                                    ? "border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100 dark:border-teal-900/40 dark:bg-teal-950/30 dark:text-teal-400"
                                    : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-400"
                                }`}
                              >
                                {isOut ? "Set In Stock" : "Set Out of Stock"}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          {totalItems === 0
                            ? "No products with inventory tracking enabled yet."
                            : "No inventory items match your search or filter."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          </div>
        );
      })()}

      {/* ═══════════════════════════════════════ TAB: ORDERS ══ */}
      {showDeleteProductConfirm && productPendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm dark:bg-black/60">
          <div className="relative w-full max-w-md rounded-[28px] border border-white/70 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="p-6">
              <div className="mb-4 flex items-center gap-3">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-sm">
                  <AppIcon name="trash" className="text-[14px]" />
                </span>
                <div>
                  <p className="text-xs font-semibold uppercase text-rose-500">Protected delete</p>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">Delete product with OTP</h2>
                </div>
              </div>

              <div className="mb-5 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                <p className="text-xs font-semibold uppercase text-slate-500">Product</p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{productPendingDelete.title}</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">This removal is permanent and cannot be undone.</p>
              </div>

              <div className="mb-5 rounded-2xl border border-rose-100 bg-rose-50/80 p-4 dark:border-rose-900/40 dark:bg-rose-950/20">
                <p className="text-xs font-semibold uppercase text-rose-500">Step 1</p>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                  Send a one-time password to <span className="font-semibold">{deleteProductOtpSentTo || seller?.businessEmail || "your saved business email"}</span>.
                </p>
              </div>

              {deleteProductOtpSentTo ? (
                <div className="mb-5 rounded-2xl border border-sky-100 bg-sky-50/80 p-4 dark:border-sky-900/40 dark:bg-sky-950/20">
                  <p className="text-xs font-semibold uppercase text-sky-600">Step 2</p>
                  <label className="mt-2 block space-y-2">
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Enter the 6-digit OTP</span>
                    <input
                      className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-xl font-bold tracking-[0.3em] text-slate-900 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      placeholder="------"
                      maxLength={6}
                      value={deleteProductOtp}
                      onChange={(e) => setDeleteProductOtp(e.target.value.replace(/\D/g, ""))}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={requestDeleteProductOtp}
                    disabled={isSendingDeleteProductOtp || isDeletingProduct}
                    className="mt-3 text-xs font-semibold text-sky-700 underline underline-offset-4 disabled:opacity-60 dark:text-sky-300"
                  >
                    {isSendingDeleteProductOtp ? "Sending..." : "Resend OTP"}
                  </button>
                </div>
              ) : null}

              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setShowDeleteProductConfirm(false);
                    setProductPendingDelete(null);
                    setDeleteProductOtp("");
                    setDeleteProductOtpSentTo("");
                  }}
                  disabled={isDeletingProduct || isSendingDeleteProductOtp}
                  className="flex-1 rounded-xl px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                {deleteProductOtpSentTo ? (
                  <button
                    onClick={confirmDeleteProduct}
                    disabled={isDeletingProduct || deleteProductOtp.trim().length !== 6}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-4 py-3 text-sm font-semibold text-white transition hover:from-rose-500 hover:to-red-500 disabled:opacity-50"
                  >
                    {isDeletingProduct ? (
                      <>
                        <AppIcon name="pending" className="text-[16px] animate-spin" />
                        Verifying...
                      </>
                    ) : (
                      "Verify OTP & Delete"
                    )}
                  </button>
                ) : (
                  <button
                    onClick={requestDeleteProductOtp}
                    disabled={isSendingDeleteProductOtp}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#ff751f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#ff8c3a] disabled:opacity-50"
                  >
                    {isSendingDeleteProductOtp ? (
                      <>
                        <AppIcon name="pending" className="text-[11px]" />
                        Sending...
                      </>
                    ) : (
                      "Send OTP"
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "orders" && (
        <article className="rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-xl font-bold text-slate-900 dark:text-white">Orders</h2>
              {unreadOrderCount > 0 && (
                <span className="rounded-full bg-zinc-700 px-2.5 py-1 text-xs font-bold text-white shadow-sm ring-1 ring-black/5 dark:bg-white dark:text-zinc-950 dark:ring-white/20">
                  {unreadOrderCount} unread
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {ordersLastUpdated && (
                <span className="flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
                  <span className="h-2 w-2 rounded-full bg-orange-500 animate-pulse" />
                  Live · {timeAgo(ordersLastUpdated)}
                </span>
              )}
              <button onClick={() => void loadData()} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition">↻ Refresh</button>
            </div>
          </div>

          {/* Search + filter bar */}
          <div className="relative mt-4">
            <div className="flex items-center gap-2 rounded-xl border border-orange-100 bg-orange-50/70 px-3 py-2 dark:border-slate-700 dark:bg-slate-900/75">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center text-orange-500 dark:text-orange-400">
                <AppIcon name="search" className="text-[22px]" />
              </span>
              <input className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400" placeholder="Search by customer, product or category…" value={orderSearch} onChange={e => setOrderSearch(e.target.value)} />
              {(orderStatusFilter || orderCategoryFilter) && (
                <button type="button" onClick={() => { setOrderStatusFilter(""); setOrderCategoryFilter(""); }}
                  className="flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-4 py-1.5 text-lg font-bold text-orange-700 hover:bg-orange-100 hover:scale-105 active:scale-95 transition dark:border-orange-800 dark:bg-orange-950 dark:text-orange-300 shadow-sm"
                >
                  <span className="max-w-[180px] truncate">
                    {[orderStatusFilter && STATUS_LABEL[orderStatusFilter as OrderStatus], orderCategoryFilter].filter(Boolean).join(" • ")}
                  </span>
                  <AppIcon name="close" className="text-[15px]" />
                </button>
              )}
              <button type="button" onClick={() => setShowOrderFilter(v => !v)}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition shadow-sm ${(orderStatusFilter || orderCategoryFilter) || showOrderFilter
                  ? "border-orange-300 bg-orange-100 text-orange-700 dark:border-orange-800 dark:bg-orange-900/60 dark:text-orange-300"
                  : "border-orange-100 bg-orange-50 text-orange-500 hover:bg-orange-100 dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400"
                  }`}
              >
                <AppIcon name="filter" className="text-[18px]" />
              </button>
            </div>
            {showOrderFilter && (
              <div className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden dark:border-teal-900/40 dark:bg-slate-950">
                <p className="px-3 pt-2.5 pb-1 text-xs font-bold uppercase tracking-wider text-slate-400">Status</p>
                <ul className="py-1 border-b border-slate-100">
                  {ORDER_STATUSES.map(s => (
                    <li key={s}><button type="button" onClick={() => { setOrderStatusFilter(prev => prev === s ? "" : s); setShowOrderFilter(false); }}
                      className={`flex w-full items-center gap-2 px-3 py-2 text-sm transition ${orderStatusFilter === s ? "bg-orange-50 font-semibold text-orange-800" : "text-slate-700 hover:bg-slate-50"}`}>
                      <span className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT[s]}`} />{STATUS_LABEL[s]}
                    </button></li>
                  ))}
                </ul>
                {categories.length > 0 && (
                  <><p className="px-3 pt-2.5 pb-1 text-xs font-bold uppercase tracking-wider text-slate-400">Category</p>
                    <ul className="py-1 max-h-40 overflow-y-auto">
                      {categories.map(c => (
                        <li key={c}><button type="button" onClick={() => { setOrderCategoryFilter(prev => prev === c ? "" : c); setShowOrderFilter(false); }}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-sm transition ${orderCategoryFilter === c ? "bg-orange-50 font-semibold text-orange-800" : "text-slate-700 hover:bg-slate-50"}`}>
                          <span className={`h-3 w-3 rounded-full border flex-shrink-0 ${orderCategoryFilter === c ? "border-orange-500 bg-orange-500" : "border-slate-300"}`} />{c}
                        </button></li>
                      ))}
                    </ul></>
                )}
                {(orderStatusFilter || orderCategoryFilter) && (
                  <div className="border-t border-slate-100 px-2 py-1.5">
                    <button type="button" onClick={() => { setOrderStatusFilter(""); setOrderCategoryFilter(""); setShowOrderFilter(false); }}
                      className="w-full rounded-lg px-2 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition">Clear filters</button>
                  </div>
                )}
              </div>
            )}
          </div>

          {loading && <p className="mt-4 text-sm text-slate-500">Loading...</p>}
          {!loading && orders.length === 0 && <p className="mt-4 text-sm text-slate-500">No orders yet.</p>}

          {orders.length > 0 && (() => {
            const filtered = orders.filter(o => {
              const q = orderSearch.trim().toLowerCase();
              const itemSummary = getOrderItemSummary(o).toLowerCase();
              const primaryCategory = getOrderPrimaryCategory(o).toLowerCase();
              const matchQ = !q || o.customerName.toLowerCase().includes(q) || o.customerPhone.includes(q) || itemSummary.includes(q) || primaryCategory.includes(q);
              const matchS = !orderStatusFilter || o.paymentStatus === orderStatusFilter;
              const matchC = !orderCategoryFilter || getOrderPrimaryCategory(o) === orderCategoryFilter;
              return matchQ && matchS && matchC;
            });
            return (
              <>
                {/* Mobile cards */}
                <div className="mt-4 space-y-3 md:hidden">
                  {filtered.map(order => {
                    const isUnread = !order.isViewed;
                    return (
                      <article key={order._id} className={`rounded-2xl border p-3 transition ${isUnread ? "border-zinc-400 bg-zinc-200 shadow-md dark:border-zinc-600 dark:bg-zinc-800" : "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/70"}`}>
                        {/* Order No + Status */}
                        <div className="flex items-center justify-between gap-2">
                          <p className={`text-xs font-mono ${isUnread ? "text-zinc-950 dark:text-white" : "text-slate-500 dark:text-slate-400"}`}>#{order.customOrderId || order._id.slice(-8).toUpperCase()}</p>
                          <span className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClasses[order.paymentStatus]}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[order.paymentStatus]}`} />{STATUS_LABEL[order.paymentStatus]}
                          </span>
                        </div>
                        {/* Customer Name */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <p className={`font-semibold ${isUnread ? "text-zinc-950 dark:text-white" : "text-slate-800 dark:text-slate-100"}`}>{order.customerName}</p>
                          {isUnread && <span className="rounded-full bg-zinc-700 px-2 py-0.5 text-[10px] font-bold uppercase text-white dark:bg-zinc-300 dark:text-zinc-950">Unread</span>}
                        </div>
                        {/* Contact — Phone, City, Pincode */}
                        <p className={`mt-0.5 text-xs ${isUnread ? "text-zinc-700 dark:text-zinc-300" : "text-slate-500 dark:text-slate-400"}`}>{[order.customerPhone, getOrderCityPincode(order)].filter(Boolean).join(" · ") || "—"}</p>
                        {/* Product */}
                        <p className={`mt-2 text-sm ${isUnread ? "text-zinc-800 dark:text-zinc-100" : "text-slate-700 dark:text-slate-200"}`}>{getOrderProductNames(order)}</p>
                        {/* Order Value */}
                        <p className={`mt-1 text-sm font-semibold ${isUnread ? "text-zinc-950 dark:text-white" : "text-slate-900 dark:text-slate-100"}`}>Order Value: ₹{order.amount + (order.deliveryCharge || 0)}</p>
                        {/* Auto Shipping Badge if enabled */}
                        {order.shipment && (
                          <div className="mt-2 flex items-center justify-between rounded-xl bg-orange-50/70 border border-orange-200/80 px-2.5 py-1.5 dark:bg-orange-950/30 dark:border-orange-900/50">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs">🚚</span>
                              <span className="text-xs font-semibold text-orange-800 dark:text-orange-300 truncate">
                                {order.shipment.statusLabel || order.shipment.status} {order.shipment.courierName ? `· ${order.shipment.courierName}` : ""}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setTrackingOrderId(order._id)}
                              className="ml-2 shrink-0 text-[11px] font-bold text-orange-600 hover:text-orange-700 underline dark:text-orange-400"
                            >
                              Track
                            </button>
                          </div>
                        )}
                        {/* Actions */}
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button onClick={() => void handleViewOrder(order)} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-orange-400 bg-orange-50/70 px-3 py-1.5 text-xs font-semibold text-orange-600 hover:bg-orange-100/60 transition dark:border-orange-850 dark:bg-orange-950/40 dark:text-orange-300 dark:hover:bg-orange-950/50"><AppIcon name="visibility" className="text-[14px]" /> View Order</button>
                          {isShippingEnabled && !order.shipment && (
                            <button
                              type="button"
                              onClick={() => void handleShipOrder(order._id)}
                              disabled={shippingOrderId === order._id}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-blue-500 bg-blue-50/80 px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-100 transition dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-300 disabled:opacity-50"
                            >
                              🚚 {shippingOrderId === order._id ? "Shipping..." : "Ship Order"}
                            </button>
                          )}
                          <select className="flex-1 rounded-lg border border-slate-200 bg-white px-2 pr-10 py-1.5 text-xs outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200" value={order.paymentStatus} onChange={e => handleOrderStatus(order._id, e.target.value as OrderStatus)}>
                            {ORDER_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                          </select>
                        </div>
                      </article>
                    );
                  })}
                </div>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block mt-4 -mx-5">
                  <table className="w-full min-w-full border-collapse text-left text-sm">
                    <thead><tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="pb-2 pr-4 pl-5">Order No</th>
                      <th className="pb-2 pr-4">Customer Name</th>
                      <th className="pb-2 pr-4">Contact</th>
                      <th className="pb-2 pr-4">Product</th>
                      <th className="pb-2 pr-4">Order Value</th>
                      <th className="pb-2 pr-4">Order Status</th>
                      {isShippingEnabled && <th className="pb-2 pr-4">Shipment</th>}
                      <th className="pb-2 pr-4">Update</th>
                      <th className="pb-2 pr-5 text-right">View</th>
                    </tr></thead>
                    <tbody>
                      {filtered.map(order => {
                        const isUnread = !order.isViewed;
                        return (
                          <tr key={order._id} className={`border-b transition ${isUnread ? "border-zinc-300 bg-zinc-200 hover:bg-zinc-300 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700 [&_td]:text-zinc-800 dark:[&_td]:text-zinc-200 [&_td_p]:text-zinc-900 dark:[&_td_p]:text-zinc-100" : "border-slate-100 hover:bg-slate-50/60 dark:border-slate-800 dark:hover:bg-slate-800/50"}`}>
                            {/* Order No */}
                            <td className="py-3 pr-4 pl-5">
                              <p className={`text-xs font-mono font-bold ${isUnread ? "text-zinc-950 dark:text-white" : "text-slate-700 dark:text-slate-300"}`}>#{order.customOrderId || order._id.slice(-8).toUpperCase()}</p>
                              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                                {new Date(order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}{" · "}{new Date(order.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                              </p>
                            </td>
                            {/* Customer Name */}
                            <td className="py-3 pr-4">
                              <div className="flex items-center gap-2">
                                <p className={`font-semibold whitespace-nowrap ${isUnread ? "text-zinc-950 dark:text-white" : "text-slate-800 dark:text-slate-100"}`}>{order.customerName}</p>
                                {isUnread && <span className="rounded-full bg-zinc-700 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white dark:bg-zinc-300 dark:text-zinc-950">New</span>}
                              </div>
                            </td>
                            {/* Contact — Phone, City, Pincode */}
                            <td className="py-3 pr-4">
                              <p className={`text-xs ${isUnread ? "text-zinc-700 dark:text-zinc-300" : "text-slate-600 dark:text-slate-400"}`}>{order.customerPhone}</p>
                              {getOrderCityPincode(order) && <p className={`text-[11px] ${isUnread ? "text-zinc-600 dark:text-zinc-400" : "text-slate-400 dark:text-slate-500"}`}>{getOrderCityPincode(order)}</p>}
                            </td>
                            {/* Product — comma-separated names */}
                            <td className="py-3 pr-4">
                              <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2 max-w-[180px]">{getOrderProductNames(order)}</p>
                            </td>
                            {/* Order Value */}
                            <td className="py-3 pr-4 whitespace-nowrap">
                              <p className="font-bold text-slate-900 dark:text-slate-100 text-sm">₹{order.amount + (order.deliveryCharge || 0)}</p>
                              <p className="text-[10px] text-slate-400 uppercase font-medium">{order.paymentMethod || "Prepaid"}</p>
                            </td>
                            {/* Order Status */}
                            <td className="py-3 pr-4 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusClasses[order.paymentStatus]}`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[order.paymentStatus]}`} />
                                {STATUS_LABEL[order.paymentStatus]}
                              </span>
                            </td>
                            {/* Shipment Column (Only if shipping is enabled) */}
                            {isShippingEnabled && (
                              <td className="py-3 pr-4 whitespace-nowrap">
                                {order.shipment ? (
                                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200/80 bg-orange-50/80 px-2 py-1 dark:border-orange-900/50 dark:bg-orange-950/30">
                                    <span className="text-xs">🚚</span>
                                    <span className="text-[11px] font-semibold text-orange-800 dark:text-orange-300">
                                      {order.shipment.statusLabel || order.shipment.status}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setTrackingOrderId(order._id)}
                                      className="ml-1 text-[11px] font-bold text-orange-600 hover:text-orange-700 underline dark:text-orange-400"
                                    >
                                      Track
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleShipOrder(order._id)}
                                    disabled={shippingOrderId === order._id}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-blue-500 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100 transition dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-300 disabled:opacity-50 whitespace-nowrap shadow-sm"
                                  >
                                    🚚 {shippingOrderId === order._id ? "Shipping..." : "Ship Order"}
                                  </button>
                                )}
                              </td>
                            )}
                            {/* Update */}
                            <td className="py-3 pr-4">
                              <select className="rounded-lg border border-slate-200 bg-white px-2 pr-8 py-1 text-xs outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shadow-sm" value={order.paymentStatus} onChange={e => handleOrderStatus(order._id, e.target.value as OrderStatus)}>
                                {ORDER_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                              </select>
                            </td>
                            {/* View Order */}
                            <td className="py-3 pr-5 text-right">
                              <button onClick={() => void handleViewOrder(order)} className="inline-flex items-center gap-1.5 rounded-full border border-orange-400 bg-orange-50/70 px-3.5 py-1 text-xs font-semibold text-orange-600 hover:bg-orange-100/60 transition dark:border-orange-850 dark:bg-orange-950/40 dark:text-orange-300 dark:hover:bg-orange-950/50 whitespace-nowrap shadow-sm"><AppIcon name="visibility" className="text-[14px]" /> View Order</button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {filtered.length === 0 && <p className="py-6 text-center text-sm text-slate-400">No orders match your search / filter.</p>}
                </div>
              </>
            );
          })()}
        </article>
      )}

      {/* ── Order detail modal ── */}
      {viewingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setViewingOrder(null)}>
          <div className="relative flex max-h-[90vh] flex-col w-full max-w-lg rounded-3xl border border-white/70 bg-white shadow-2xl overflow-hidden dark:border-teal-900/40 dark:bg-gradient-to-b dark:from-slate-950 dark:to-slate-900" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-6 py-4 dark:border-teal-900/30">
              <div>
                <h3 className="font-heading text-lg font-bold text-slate-900">Order Details</h3>
                <p className="text-xs text-slate-400">#{viewingOrder._id.slice(-8).toUpperCase()}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClasses[viewingOrder.paymentStatus]}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[viewingOrder.paymentStatus]}`} />{STATUS_LABEL[viewingOrder.paymentStatus]}
                </span>
                <button onClick={() => setViewingOrder(null)} className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white transition hover:from-rose-400 hover:to-red-500 shadow-sm">
                  <AppIcon name="close" className="text-[18px]" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 sm:px-6">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/80">
                  <p className="text-xs font-bold uppercase text-slate-400 mb-1">Customer</p>
                  <p className="font-semibold text-slate-800">{viewingOrder.customerName}</p>
                  <p className="text-sm text-slate-600">{viewingOrder.customerPhone}</p>
                  {viewingOrder.customerEmail && <p className="break-all text-sm text-slate-600">{viewingOrder.customerEmail}</p>}
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/80">
                  <p className="text-xs font-bold uppercase text-slate-400 mb-1">Order Date</p>
                  <p className="text-sm text-slate-700">{new Date(viewingOrder.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
                  <p className="text-xs text-slate-400">{new Date(viewingOrder.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</p>
                </div>
              </div>
              <OrderAddressCards order={viewingOrder} />
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/80">
                <p className="text-xs font-bold uppercase text-slate-400 mb-1">Product</p>
                <div className="space-y-2">
                  {getOrderItems(viewingOrder).map((item, index) => (
                    <div key={`${item.productTitle}-${item.variantId}-${index}`}>
                      <p className="font-semibold text-slate-800">{item.productTitle}</p>
                      {item.productCategory && <span className="inline-block mt-1 rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-700">{item.productCategory}</span>}
                      <p className="mt-1 text-xs text-slate-500">{item.variantTitle || Object.values(item.selectedVariants || {}).join(", ") || "Default"} · Qty {item.quantity} · ₹{item.lineTotal}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                {[
                  { l: "Quantity", v: viewingOrder.quantity },
                  { l: "Items Subtotal", v: `₹${viewingOrder.amount + (viewingOrder.discountAmount || 0)}` },
                  ...(viewingOrder.couponCode ? [{ l: `Coupon Discount (${viewingOrder.couponCode}${viewingOrder.discountPercentage ? ` · ${viewingOrder.discountPercentage}% OFF` : ""})`, v: `-₹${viewingOrder.discountAmount || 0}` }] : []),
                  { l: "Delivery Charge", v: `₹${viewingOrder.deliveryCharge || 0}` },
                ].map(r => (
                  <div key={r.l} className="flex justify-between px-4 py-2.5 border-b border-slate-100">
                    <span className="text-sm text-slate-600">{r.l}</span><span className="text-sm font-semibold text-slate-800">{r.v}</span>
                  </div>
                ))}
                <div className="flex justify-between px-4 py-2.5 bg-slate-50">
                  <span className="text-sm font-bold text-slate-700">Grand Total</span>
                  <span className="text-sm font-bold text-orange-600">₹{viewingOrder.amount + (viewingOrder.deliveryCharge || 0)}</span>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-1">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/80">
                  <p className="text-xs font-bold uppercase text-slate-400 mb-1">Payment Method</p>
                  <p className="text-sm font-semibold text-slate-700 capitalize">{viewingOrder.paymentMethod || "—"}</p>
                </div>
              </div>
              {viewingOrder.shipment && (
                <div className="rounded-xl bg-orange-50/70 border border-orange-200/80 p-3.5 dark:bg-orange-950/30 dark:border-orange-900/50">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm">🚚</span>
                      <p className="text-xs font-bold uppercase tracking-wider text-orange-800 dark:text-orange-300">
                        Shipping (Shiprocket)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTrackingOrderId(viewingOrder._id)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:text-orange-700 underline dark:text-orange-400"
                    >
                      <AppIcon name="visibility" className="text-[14px]" /> Track Live
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500">Status:</span>{" "}
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{viewingOrder.shipment.statusLabel || viewingOrder.shipment.status}</span>
                    </div>
                    {viewingOrder.shipment.courierName && (
                      <div>
                        <span className="text-slate-500">Courier:</span>{" "}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{viewingOrder.shipment.courierName}</span>
                      </div>
                    )}
                    {viewingOrder.shipment.awbCode && (
                      <div className="col-span-2">
                        <span className="text-slate-500">AWB Code:</span>{" "}
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{viewingOrder.shipment.awbCode}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
              {viewingOrder.paymentScreenshotUrl && (
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/80">
                  <p className="text-xs font-bold uppercase text-slate-400 mb-1">Payment Proof</p>
                  <a href={viewingOrder.paymentScreenshotUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-orange-600 underline">View Screenshot</a>
                </div>
              )}
              {viewingOrder.note && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                  <p className="text-xs font-bold uppercase text-amber-600 mb-1">Customer Note</p>
                  <p className="text-sm text-amber-800">{viewingOrder.note}</p>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 dark:border-teal-900/30 sm:flex-row sm:px-6">
              <select className="flex-1 rounded-xl border border-slate-200 bg-white px-3 pr-10 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                value={viewingOrder.paymentStatus}
                onChange={e => { handleOrderStatus(viewingOrder._id, e.target.value as OrderStatus); setViewingOrder(o => o ? { ...o, paymentStatus: e.target.value as OrderStatus } : o); }}>
                {ORDER_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
              {isShippingEnabled && !viewingOrder.shipment && (
                <button
                  type="button"
                  onClick={() => void handleShipOrder(viewingOrder._id)}
                  disabled={shippingOrderId === viewingOrder._id}
                  className="w-full rounded-xl border border-blue-500 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-100 transition dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-300 disabled:opacity-50 sm:w-auto sm:whitespace-nowrap"
                >
                  🚚 {shippingOrderId === viewingOrder._id ? "Shipping..." : "Ship via Shiprocket"}
                </button>
              )}
              <button
                onClick={() => {
                  openOrderPrintDocument(viewingOrder, seller, {
                    status: STATUS_LABEL,
                  });
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 sm:w-auto sm:whitespace-nowrap"
              ><AppIcon name="orders" className="text-[18px]" /> Print / PDF</button>
            </div>
          </div>
        </div>
      )}


      {/* Shipping / Delivery Partner */}
      {tab === "shipping" && (
        <ShippingTab
          orders={orders}
          onOrderStatusChange={handleOrderStatus}
          onRefreshOrders={loadData}
          onViewOrder={handleViewOrder}
        />
      )}

      {/* Reports */}
      {tab === "reports" && (
        <div className="space-y-5 mb-16">
          <section className="rounded-[30px] border border-white/70 bg-gradient-to-br from-white via-orange-50/70 to-sky-50/80 p-5 shadow-card dark:border-orange-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:via-slate-900 dark:to-slate-900">
            <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase text-orange-500">Analytics overview</p>
                <h2 className="mt-2 font-heading text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Sales performance at a glance</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">Track order volume, revenue quality, and top-selling products in the same visual language as the rest of your dashboard.</p>
              </div>
              <div className="flex flex-col gap-3">
                {/* Duration preset pills */}
                <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/80 bg-white/85 p-1.5 shadow-sm dark:border-slate-800 dark:bg-slate-950/80">
                  {([
                    { preset: "7d" as const, label: "7 Days" },
                    { preset: "15d" as const, label: "15 Days" },
                    { preset: "1m" as const, label: "1 Month" },
                    { preset: "this_month" as const, label: "This Month" },
                    { preset: "last_month" as const, label: "Last Month" },
                    { preset: "90d" as const, label: "90 Days" },
                    { preset: "1y" as const, label: "1 Year" },
                    { preset: "max" as const, label: "Maximum" },
                    { preset: "custom" as const, label: "Custom" },
                  ]).map(({ preset, label }) => (
                    <button
                      key={preset}
                      onClick={() => {
                        if (preset === "custom") {
                          setShowCustomPicker(true);
                        } else {
                          setShowCustomPicker(false);
                          setReportDuration({ preset });
                        }
                      }}
                      className={
                        reportDuration.preset === preset
                          ? "rounded-xl border border-orange-500 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-600 shadow-sm dark:border-orange-800/80 dark:bg-orange-950/30 dark:text-orange-300"
                          : "rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Custom date range picker */}
                {showCustomPicker && (
                  <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-orange-200 bg-orange-50/70 px-4 py-3 dark:border-orange-900/50 dark:bg-orange-950/20">
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-semibold uppercase text-slate-500">From</label>
                      <input
                        type="date"
                        value={customStart}
                        max={customEnd || undefined}
                        onChange={(e) => setCustomStart(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-orange-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-semibold uppercase text-slate-500">To</label>
                      <input
                        type="date"
                        value={customEnd}
                        min={customStart || undefined}
                        onChange={(e) => setCustomEnd(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-orange-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <button
                      disabled={!customStart || !customEnd}
                      onClick={() => {
                        setReportDuration({ preset: "custom", startDate: customStart, endDate: customEnd });
                        setShowCustomPicker(false);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-orange-700 dark:hover:bg-orange-600"
                    >
                      Apply
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3">
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    {getReportLabel(reportDuration)}
                  </span>
                  <button onClick={handleExport} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white">
                    <AppIcon name="download" className="text-[18px]" /> Export Report
                  </button>
                </div>
              </div>
            </div>
          </section>

          {loadingReport ? (
            <div className="rounded-[28px] border border-white/70 bg-white/90 p-10 text-center shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ff751f] text-white shadow-sm">
                <AppIcon name="pending" className="text-[24px]" />
              </div>
              <p className="mt-4 text-sm font-semibold text-slate-700 dark:text-slate-200">Preparing your report...</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Pulling orders, revenue, and product performance for the selected window.</p>
            </div>
          ) : report ? (
            <>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <article className="rounded-[26px] border border-white/70 bg-gradient-to-br from-white via-slate-50 to-slate-100/80 p-5 shadow-card dark:border-teal-900/35 dark:from-slate-950 dark:via-slate-900 dark:to-slate-900">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase text-slate-500">Total Orders</p>
                      <p className="mt-1 text-xs text-slate-500">Confirmed non-cancelled orders</p>
                    </div>
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"><AppIcon name="orders" className="text-[26px]" /></span>
                  </div>
                  <p className="mt-6 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">{report.totalOrders}</p>
                  <p className="mt-2 text-xs text-slate-500">{getReportLabel(reportDuration)}</p>
                </article>
                <article className="rounded-[26px] border border-white/70 bg-gradient-to-br from-white via-orange-50/80 to-amber-50/70 p-5 shadow-card dark:border-orange-900/35 dark:from-slate-950 dark:via-slate-900 dark:to-slate-900">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase text-slate-500">Total Revenue</p>
                      <p className="mt-1 text-xs text-slate-500">Value captured in period</p>
                    </div>
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-200 bg-orange-50 text-orange-700 shadow-sm dark:border-orange-900/60 dark:bg-orange-950/50 dark:text-orange-300"><AppIcon name="reports" className="text-[26px]" /></span>
                  </div>
                  <p className="mt-6 text-3xl font-bold tracking-tight text-orange-600 dark:text-orange-400">₹{report.totalRevenue.toLocaleString("en-IN")}</p>
                  <p className="mt-2 text-xs text-slate-500">Revenue for the active range</p>
                </article>
                <article className="rounded-[26px] border border-white/70 bg-gradient-to-br from-white via-sky-50/75 to-cyan-50/70 p-5 shadow-card dark:border-teal-900/35 dark:from-slate-950 dark:via-slate-900 dark:to-slate-900">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase text-slate-500">Avg. Order Value</p>
                      <p className="mt-1 text-xs text-slate-500">Revenue per completed order</p>
                    </div>
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-200 bg-sky-50 text-sky-700 shadow-sm dark:border-sky-900/60 dark:bg-sky-950/45 dark:text-sky-300"><AppIcon name="dashboard" className="text-[26px]" /></span>
                  </div>
                  <p className="mt-6 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">₹{reportAverageOrderValue.toLocaleString("en-IN")}</p>
                  <p className="mt-2 text-xs text-slate-500">{"Based on " + (report.totalOrders || 0) + " orders"}</p>
                </article>
                <article className="rounded-[26px] border border-white/70 bg-gradient-to-br from-white via-amber-50/80 to-orange-50/70 p-5 shadow-card dark:border-teal-900/35 dark:from-slate-950 dark:via-slate-900 dark:to-slate-900">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase text-slate-500">Units Sold</p>
                      <p className="mt-1 text-xs text-slate-500">Total product quantities moved</p>
                    </div>
                    <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700 shadow-sm dark:border-amber-900/60 dark:bg-amber-950/45 dark:text-amber-300"><AppIcon name="products" className="text-[26px]" /></span>
                  </div>
                  <p className="mt-6 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">{reportTotalUnits}</p>
                  <p className="mt-2 text-xs text-slate-500">{"From " + report.topProducts.length + " selling product" + (report.topProducts.length === 1 ? "" : "s")}</p>
                </article>
              </div>

              <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
                <article className="rounded-[28px] border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase text-slate-500">Top products</p>
                      <h3 className="mt-1 font-heading text-xl font-bold text-slate-900 dark:text-white">Best-selling catalogue items</h3>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">See which products are driving the strongest revenue in this selected period.</p>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-right dark:border-slate-800 dark:bg-slate-900/70">
                      <p className="text-[11px] font-semibold uppercase text-slate-500">Top performer</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{reportTopProduct?.title || "No sales yet"}</p>
                      <p className="mt-1 text-xs text-slate-500">{reportTopProduct ? "₹" + reportTopProduct.revenue.toLocaleString("en-IN") + " revenue" : "No revenue in this window"}</p>
                    </div>
                  </div>

                  {report.topProducts.length === 0 ? (
                    <div className="mt-5 rounded-3xl border border-dashed border-slate-200 bg-slate-50/80 p-8 text-center dark:border-slate-800 dark:bg-slate-900/60">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950"><AppIcon name="reports" className="text-[24px]" /></div>
                      <p className="mt-4 text-sm font-semibold text-slate-700 dark:text-slate-200">No sales data for this period</p>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Once orders come in, your top products and performance mix will appear here.</p>
                    </div>
                  ) : (
                    <div className="mt-5 space-y-3">
                      {report.topProducts.map((product, index) => {
                        const leaderRevenue = report.topProducts[0]?.revenue || 1;
                        const revenueWidth = Math.max(10, Math.min(100, (product.revenue / leaderRevenue) * 100));
                        const rankClass = index === 0 ? "bg-gradient-to-br from-orange-500 to-orange-600 text-white" : index === 1 ? "bg-gradient-to-br from-orange-400 to-amber-500 text-white" : "bg-gradient-to-br from-amber-400 to-orange-400 text-white";
                        return (
                          <div key={product.title + "-" + index} className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 transition hover:border-orange-200 hover:bg-white dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-orange-800">
                            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-3">
                                  <span className={"inline-flex h-10 w-10 items-center justify-center rounded-2xl text-sm font-bold shadow-sm " + rankClass}>#{index + 1}</span>
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{product.title}</p>
                                    <p className="text-xs text-slate-500">{product.unitsSold} unit{product.unitsSold === 1 ? "" : "s"} sold</p>
                                  </div>
                                </div>
                                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                  <div className="h-full rounded-full bg-[#ff751f]" style={{ width: String(revenueWidth) + "%" }} />
                                </div>
                              </div>
                              <div className="grid shrink-0 grid-cols-2 gap-3 lg:w-[230px]">
                                <div className="rounded-2xl border border-white/80 bg-white px-3 py-2 text-center shadow-sm dark:border-slate-800 dark:bg-slate-950/70">
                                  <p className="text-[11px] font-semibold uppercase text-slate-500">Revenue</p>
                                  <p className="mt-1 text-sm font-bold text-orange-600 dark:text-orange-400">₹{product.revenue.toLocaleString("en-IN")}</p>
                                </div>
                                <div className="rounded-2xl border border-white/80 bg-white px-3 py-2 text-center shadow-sm dark:border-slate-800 dark:bg-slate-950/70">
                                  <p className="text-[11px] font-semibold uppercase text-slate-500">Share</p>
                                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{report.totalRevenue > 0 ? Math.round((product.revenue / report.totalRevenue) * 100) : 0}%</p>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>

                <div className="space-y-4">
                  <article className="rounded-[28px] border border-white/70 bg-gradient-to-br from-slate-900 via-slate-900 to-orange-950 p-5 text-white shadow-card dark:border-orange-900/35">
                    <p className="text-xs font-semibold uppercase text-orange-400">Performance snapshot</p>
                    <h3 className="mt-2 font-heading text-xl font-bold">Revenue concentration</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-300">{reportTopProduct ? reportTopProduct.title + " contributes " + reportTopProductRevenueShare + "% of your total revenue in this range." : "Your next order will start shaping this report."}</p>
                    <div className="mt-5 rounded-3xl border border-white/10 p-4" style={{ backgroundColor: "rgba(255,255,255,0.06)" }}>
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                          <p className="text-[11px] font-semibold uppercase" style={{ color: "#94a3b8" }}>Lead product revenue</p>
                          <p className="mt-1 text-3xl font-bold text-white">{reportTopProduct ? "₹" + reportTopProduct.revenue.toLocaleString("en-IN") : "₹0"}</p>
                        </div>
                        <span className="self-start sm:self-auto rounded-full border border-orange-400/40 px-3 py-1 text-xs font-semibold" style={{ backgroundColor: "rgba(251,146,60,0.15)", color: "#fed7aa" }}>{getReportLabel(reportDuration)}</span>
                      </div>
                      <div className="mt-4 h-2 overflow-hidden rounded-full" style={{ backgroundColor: "rgba(255,255,255,0.1)" }}>
                        <div className="h-full rounded-full bg-[#ff751f]" style={{ width: String(Math.max(8, reportTopProductRevenueShare)) + "%" }} />
                      </div>
                    </div>
                  </article>

                  <article className="rounded-[28px] border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
                    <p className="text-xs font-semibold uppercase text-slate-500">Report summary</p>
                    <div className="mt-4 space-y-3">
                      {[
                        { label: "Active period", value: getReportLabel(reportDuration) },
                        { label: "Products generating sales", value: String(report.topProducts.length) },
                        { label: "Total units sold", value: String(reportTotalUnits) },
                        { label: "Average revenue per order", value: "₹" + reportAverageOrderValue.toLocaleString("en-IN") },
                      ].map((item) => (
                        <div key={item.label} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/70">
                          <span className="text-sm text-slate-500 dark:text-slate-400">{item.label}</span>
                          <span className="text-sm font-semibold text-slate-900 dark:text-white">{item.value}</span>
                        </div>
                      ))}
                    </div>
                  </article>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-[28px] border border-white/70 bg-white/90 p-10 text-center shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Report data is not available yet.</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Try refreshing after some orders are placed.</p>
            </div>
          )}
        </div>
      )}
      {tab === "earnings" && (
        <div className="space-y-5">
          {/* Razorpay Login Banner */}
          <div className="flex flex-col items-center gap-4 rounded-3xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 px-6 py-6 shadow-card dark:border-blue-900/40 dark:from-blue-950/40 dark:to-indigo-950/30 sm:flex-row sm:items-start">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-600 shadow-md">
              <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <div className="flex-1 text-center sm:text-left">
              <p className="text-sm font-semibold text-blue-900 dark:text-blue-100">
                Dear Seller, you can track your payments, settlements, payment gateway and handling charges directly on Razorpay.
              </p>
              <p className="mt-1 text-xs text-blue-700 dark:text-blue-300">
                Please login with your registered phone number or email ID.
              </p>
            </div>
            <a
              href="https://dashboard.razorpay.com/signin"
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-2 rounded-2xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-md transition-all hover:bg-blue-700 hover:shadow-lg active:scale-95"
            >
              <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" xmlns="http://www.w3.org/2000/svg">
                <path d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              Login to Razorpay
            </a>
          </div>
        </div>
      )}
      {tab === "profile" && (
        <div className="mx-auto max-w-3xl space-y-5">
          {/* Account banner */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/70 bg-white/90 px-5 py-3 shadow-card">
            <div className="flex-1 min-w-0">
              <p className="text-xs text-slate-400 uppercase">Store URL</p>
              <a
                href={storeUrl}
                target="_blank"
                rel="noreferrer"
                className="block truncate text-sm font-semibold text-orange-600 hover:text-orange-500 hover:underline"
                title={storeUrl}
              >
                {storeUrl}
              </a>
            </div>
            <span className="text-xs text-slate-500">Slug: <span className="font-semibold text-slate-700">{seller?.slug}</span></span>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getApprovalBadgeClasses()}`}>
              {getApprovalLabel()}
            </span>
          </div>

          {seller?.trial && seller.trial.status !== "legacy" && (
            <div className={`flex items-start gap-3 rounded-2xl border px-5 py-4 shadow-card ${
              seller.trial.status === "expired"
                ? "border-rose-200 bg-rose-50 dark:border-rose-800/50 dark:bg-rose-950/40"
                : seller.trial.status === "active"
                ? "border-orange-200 bg-orange-50 dark:border-orange-800/50 dark:bg-orange-950/40"
                : "border-sky-200 bg-sky-50 dark:border-sky-800/50 dark:bg-sky-950/40"
            }`}>
              <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-white text-sm font-bold ${
                seller.trial.status === "expired"
                  ? "bg-rose-500"
                  : seller.trial.status === "active"
                  ? "bg-orange-500"
                  : "bg-sky-500"
              }`}>
                {seller.trial.status === "expired" ? "✕" : seller.trial.status === "active" ? "✓" : "ℹ"}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className={`text-sm font-bold ${
                    seller.trial.status === "expired"
                      ? "text-rose-800 dark:text-rose-300"
                      : seller.trial.status === "active"
                      ? "text-orange-800 dark:text-orange-300"
                      : "text-sky-800 dark:text-sky-300"
                  }`}>
                    {seller.trial.status === "expired"
                      ? "Free Trial Ended"
                      : seller.trial.status === "active"
                      ? "Free Trial"
                      : "15-Day Free Trial"}
                  </p>
                  {seller.trial.status === "active" && (
                    <span className="rounded-full bg-orange-600 text-white px-2 py-0.5 text-[10px] font-bold">
                      {seller.trial.remainingDays} {seller.trial.remainingDays === 1 ? "day" : "days"} left
                    </span>
                  )}
                </div>
                <p className={`mt-0.5 text-xs ${
                  seller.trial.status === "expired"
                    ? "text-rose-700 dark:text-rose-400"
                    : seller.trial.status === "active"
                    ? "text-orange-700 dark:text-orange-400"
                    : "text-sky-700 dark:text-sky-400"
                }`}>
                  {seller.trial.status === "expired"
                    ? "Your 15-day free trial has ended. Choose a plan to reactivate your store."
                    : seller.trial.status === "active"
                    ? "Your free trial is currently active."
                    : "Your free trial starts when you publish your store."}
                </p>
                <button
                  type="button"
                  onClick={() => setPricingOpen(true)}
                  className={`mt-2 text-xs font-bold underline focus:outline-none block ${
                    seller.trial.status === "expired"
                      ? "text-rose-800 hover:text-rose-600 dark:text-rose-300 dark:hover:text-rose-200"
                      : seller.trial.status === "active"
                      ? "text-orange-800 hover:text-orange-600 dark:text-orange-300 dark:hover:text-orange-200"
                      : "text-sky-800 hover:text-sky-600 dark:text-sky-300 dark:hover:text-sky-200"
                  }`}
                >
                  See Plans
                </button>
              </div>
            </div>
          )}

          {seller?.razorpayOnboardingError ? (
            <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 dark:border-rose-800/50 dark:bg-rose-950/40">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white text-sm">!</span>
              <div>
                <p className="text-sm font-bold text-rose-800 dark:text-rose-300">Razorpay onboarding needs attention</p>
                <p className="mt-0.5 text-xs text-rose-700 dark:text-rose-400">{seller.razorpayOnboardingError}</p>
              </div>
            </div>
          ) : null}

          {/* ── Razorpay Payout Account Status Banner ── */}
          {(() => {
            const rzpStatus = seller?.razorpayAccountStatus;
            if (seller?.kycStatus !== "verified" || seller?.panVerificationStatus !== "verified") {
              return (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 dark:border-amber-800/50 dark:bg-amber-950/40">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-white text-sm">!</span>
                  <div>
                    <p className="text-sm font-bold text-amber-800 dark:text-amber-300">Payouts Blocked Until PAN KYC Is Verified</p>
                    <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                      Add a valid PAN, PAN holder legal name, bank details, and KYC proofs. Admin approval and Razorpay linked account activation require verified PAN KYC before direct settlements can be sent.
                    </p>
                  </div>
                </div>
              );
            }
            if (rzpStatus === "active") {
              return (
                <div className="flex items-start gap-3 rounded-2xl border border-orange-200 bg-orange-50 px-5 py-4 dark:border-orange-800/50 dark:bg-orange-950/40">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#ff751f] text-white text-sm">✓</span>
                  <div>
                    <p className="text-sm font-bold text-orange-800 dark:text-orange-300">Payout Account Active</p>
                    <p className="mt-0.5 text-xs text-orange-700 dark:text-orange-400">
                      Your Razorpay linked account is verified and active. When a customer pays, your full order amount is transferred directly to your linked account.
                    </p>
                  </div>
                </div>
              );
            }
            if (rzpStatus === "pending") {
              return (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 dark:border-amber-800/50 dark:bg-amber-950/40">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-white text-sm">⏳</span>
                  <div>
                    <p className="text-sm font-bold text-amber-800 dark:text-amber-300">Payout Account — Pending Activation</p>
                    <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                      Your linked account has been created and is pending Razorpay's KYC review. This usually takes 1–3 business days. Settlements begin once activation completes.
                    </p>
                  </div>
                </div>
              );
            }
            if (rzpStatus === "suspended") {
              return (
                <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 dark:border-rose-800/50 dark:bg-rose-950/40">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white text-sm">✕</span>
                  <div>
                    <p className="text-sm font-bold text-rose-800 dark:text-rose-300">Payout Account Suspended</p>
                    <p className="mt-0.5 text-xs text-rose-700 dark:text-rose-400">
                      Your Razorpay linked account has been suspended. Contact the platform admin to resolve this issue.
                    </p>
                  </div>
                </div>
              );
            }
            // uncreated — show what's needed
            return (
              <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-4 dark:border-sky-800/50 dark:bg-sky-950/40">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-white text-sm">ℹ</span>
                <div>
                  <p className="text-sm font-bold text-sky-800 dark:text-sky-300">Payout Account Not Yet Set Up</p>
                  <p className="mt-0.5 text-xs text-sky-700 dark:text-sky-400">
                    To receive automatic payouts, fill in your <strong>Bank Account details</strong> and <strong>Business Type</strong> below, then save your profile. The platform admin will create your Razorpay linked account upon approving your store.
                  </p>
                </div>
              </div>
            );
          })()}

          <article className="rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-orange-200 bg-orange-50 text-orange-600 shadow-sm dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400">
                  <AppIcon name="profile" className="text-[26px]" />
                </span>
                <div>
                  <p className="text-xs font-semibold uppercase text-orange-600">Registered details</p>
                  <h3 className="font-heading text-lg font-bold text-slate-900 dark:text-white">Seller profile</h3>
                </div>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600">
                {seller?.createdAt ? new Date(seller.createdAt).toLocaleDateString() : "New seller"}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { label: "Business name", value: seller?.businessName },
                { label: "Category", value: seller?.businessCategory },
                { label: "Business email", value: seller?.businessEmail },
                { label: "Registered phone", value: seller?.phone },
                { label: "GST number", value: seller?.businessGST },
                { label: "PAN", value: seller?.pan },
                { label: "PAN holder", value: seller?.panHolderName },
                { label: "PAN verification", value: seller?.panVerificationStatus },
                { label: "KYC status", value: seller?.kycStatus },
                { label: "Payout status", value: seller?.payoutStatus },
                { label: "Route onboarding", value: seller?.linkedAccountOnboardingStatus?.replace(/_/g, " ") },
                { label: "Linked account", value: seller?.razorpayAccountId ? `${seller.razorpayAccountStatus || "pending"}` : "Not created" },
                { label: "Business address", value: seller?.businessAddress },
                { label: "UPI ID", value: seller?.upiId },
                { label: "Account holder", value: seller?.bankAccountName },
                { label: "Bank name", value: seller?.bankName },
                { label: "Account number", value: seller?.bankAccountNumber },
                { label: "IFSC code", value: seller?.bankIfsc },
                { label: "WhatsApp", value: seller?.whatsappNumber },
                { label: "Call number", value: seller?.callNumber },
                { label: "ID proof", value: seller?.idProofUrl ? "Uploaded" : "" },
                { label: "Address proof", value: seller?.addressProofUrl ? "Uploaded" : "" },
                { label: "PAN document", value: seller?.panDocumentUrl ? "Uploaded" : "" },
              ].map(({ label, value }) => (
                <div key={label} className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900/50">
                  <p className="text-[11px] font-semibold uppercase text-slate-400">{label}</p>
                  <p className="mt-1 break-words text-sm font-semibold text-slate-800 dark:text-slate-100">{value || "Not added"}</p>
                </div>
              ))}
            </div>
          </article>

          <form onSubmit={handleProfileSave} noValidate className="space-y-5">
            {/* Business Identity */}
            <article className="rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <h3 className="font-heading text-lg font-bold text-slate-900 mb-4 flex items-center gap-2.5 dark:text-white">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-orange-200 bg-orange-50 text-orange-600 shadow-sm dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400">
                  <AppIcon name="brand" className="text-[26px]" />
                </span>
                Business Identity
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-sm font-semibold text-slate-700">Business name *</span>
                  <input className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-50" value={profileName} onChange={e => setProfileName(e.target.value)} required />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Business category</span>
                  <select className="w-full rounded-xl border border-slate-200 px-3 pr-10 py-2.5 text-sm outline-none focus:border-orange-400" value={profileCategory} onChange={e => setProfileCategory(e.target.value)}>
                    <option value="">— Select category —</option>
                    {profileCategoryOptions.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">GST number</span>
                  <input className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100" placeholder="22AAAAA0000A1Z5" value={profileGST} onChange={e => setProfileGST(e.target.value)} />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">PAN details</span>
                  <input
                    className={`w-full rounded-xl border px-3 py-2.5 text-sm uppercase outline-none focus:ring-2 dark:bg-slate-900 dark:text-slate-100 ${profilePAN && profilePANError ? "border-rose-300 focus:border-rose-400 focus:ring-rose-50 dark:border-rose-700" : "border-slate-200 focus:border-orange-400 focus:ring-orange-50 dark:border-slate-700"}`}
                    placeholder="ABCDE1234F"
                    maxLength={10}
                    value={profilePAN}
                    onChange={(e) => {
                      const next = e.target.value.toUpperCase();
                      setProfilePAN(next.includes("*") ? next.replace(/[^A-Z0-9*]/g, "").slice(0, 10) : normalizePan(next));
                    }}
                    required={!profilePANUnchangedOnFile}
                  />
                  {profilePANError ? (
                    <span className="text-xs text-rose-600">{profilePANError}</span>
                  ) : profilePANUnchangedOnFile ? (
                    <span className="text-xs text-slate-400">PAN is saved on file. Enter a new full PAN only if you need to change it.</span>
                  ) : (
                    <span className="text-xs text-slate-400">Mandatory for Razorpay linked account creation and settlements.</span>
                  )}
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">PAN holder legal name *</span>
                  <input className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100" placeholder="Name exactly as on PAN" value={profilePANHolderName} onChange={e => setProfilePANHolderName(e.target.value)} required />
                  {profilePANHolderNameError ? <span className="text-xs text-rose-600">{profilePANHolderNameError}</span> : null}
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Business type</span>
                  <select className="w-full rounded-xl border border-slate-200 px-3 pr-10 py-2.5 text-sm outline-none focus:border-orange-400 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100" value={profileBusinessType} onChange={e => setProfileBusinessType(e.target.value)}>
                    <option value="individual">Individual</option>
                    <option value="proprietorship">Proprietorship</option>
                    <option value="partnership">Partnership</option>
                    <option value="private_limited">Private Limited Company</option>
                    <option value="public_limited">Public Limited Company</option>
                    <option value="llp">Limited Liability Partnership (LLP)</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Business email</span>
                  <input type="email" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100" placeholder="shop@example.com" value={profileEmail} onChange={e => setProfileEmail(e.target.value)} />
                </label>
              </div>
            </article>

            {/* Bank & Payments */}
            <article className="rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <h3 className="font-heading text-lg font-bold text-slate-900 mb-4 flex items-center gap-2.5 dark:text-white">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-orange-200 bg-orange-50 text-orange-600 shadow-sm dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400">
                  <AppIcon name="rupee" className="text-[26px]" />
                </span>
                Bank & Payments
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">UPI ID</span>
                  <input className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400" placeholder="yourname@upi" value={profileUpi} onChange={e => setProfileUpi(e.target.value)} />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Account holder name</span>
                  <input className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400" placeholder="Name as per bank account" value={profileBankAccountName} onChange={e => setProfileBankAccountName(e.target.value)} />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Bank name</span>
                  <input className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400" placeholder="HDFC Bank" value={profileBankName} onChange={e => setProfileBankName(e.target.value)} />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Account number</span>
                  <input className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400" placeholder="123456789012" value={profileBankAccountNumber} onChange={e => setProfileBankAccountNumber(e.target.value.replace(/\D/g, ""))} />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">IFSC code</span>
                  <input className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm uppercase outline-none focus:border-orange-400" placeholder="HDFC0001234" value={profileBankIfsc} onChange={e => setProfileBankIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11))} />
                </label>
              </div>
            </article>

            {/* Contact Details */}
            <article className="rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <h3 className="font-heading text-lg font-bold text-slate-900 mb-4 flex items-center gap-2.5 dark:text-white">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-orange-200 bg-orange-50 text-orange-600 shadow-sm dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400">
                  <AppIcon name="phone" className="text-[26px]" />
                </span>
                Contact Details
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Registered phone</span>
                  <input className="w-full rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-sm text-slate-400 outline-none cursor-not-allowed" value={seller?.phone || ""} readOnly />
                  <span className="text-xs text-slate-400">Cannot be changed</span>
                </label>
                <div className="space-y-1">
                  <span className="text-sm font-semibold text-slate-700">WhatsApp number</span>
                  <div className="flex gap-2">
                    <input className="w-20 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400" value={storeWhatsapp.countryCode} readOnly disabled placeholder="+91" />
                    <input className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400" placeholder="9876543210" value={storeWhatsapp.number} onChange={e => setStoreWhatsapp(p => ({ ...p, number: e.target.value.replace(/\D/g, "").slice(0, 15) }))} />
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Call number</span>
                  <div className="flex gap-2">
                    <input className="w-20 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400" value={storeCall.countryCode} readOnly disabled placeholder="+91" />
                    <input className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400" placeholder="9876543210" value={storeCall.number} onChange={e => setStoreCall(p => ({ ...p, number: e.target.value.replace(/\D/g, "").slice(0, 15) }))} />
                  </div>
                </div>
              </div>
            </article>

            {/* Business Address */}
            <article className="rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <h3 className="font-heading text-lg font-bold text-slate-900 mb-4 flex items-center gap-2.5 dark:text-white">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-orange-200 bg-orange-50 text-orange-600 shadow-sm dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400">
                  <AppIcon name="location" className="text-[26px]" />
                </span>
                Business Address
              </h3>
              <AddressFields
                value={profileAddress}
                onChange={setProfileAddress}
                inputClassName="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-400"
                gridClassName="grid gap-3 sm:grid-cols-2"
              />
            </article>

            {/* KYC Documents */}
            <article className="rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
              <h3 className="font-heading text-lg font-bold text-slate-900 mb-4 flex items-center gap-2.5 dark:text-white">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-orange-200 bg-orange-50 text-orange-600 shadow-sm dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400">
                  <AppIcon name="kyc" className="text-[26px]" />
                </span>
                KYC Documents
              </h3>
              <p className="text-xs text-slate-500 mb-4">Upload clear images of your documents. Required for admin verification and store approval.</p>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-slate-700">PAN Document <span className="text-rose-500">*</span></p>
                  <p className="text-xs text-slate-400">Upload when requested for PAN review</p>
                  <SecureImagePreview url={profilePANDocumentUrl} alt="PAN Document" className="h-28 w-full rounded-xl object-cover border border-slate-200 hover:opacity-90 transition" />
                  <ImageUploadField value={profilePANDocumentUrl} onChange={setProfilePANDocumentUrl} onDeleteUrl={setProfilePANDocumentDeleteUrl} folder="kyc" isPrivate />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-slate-700">ID Proof <span className="text-rose-500">*</span></p>
                  <p className="text-xs text-slate-400">Aadhaar, PAN, Passport, Voter ID, Driving Licence</p>
                  <SecureImagePreview url={profileIdProof} alt="ID Proof" className="h-28 w-full rounded-xl object-cover border border-slate-200 hover:opacity-90 transition" />
                  <ImageUploadField value={profileIdProof} onChange={setProfileIdProof} onDeleteUrl={setProfileIdProofDeleteUrl} folder="kyc" isPrivate />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-slate-700">Address Proof <span className="text-rose-500">*</span></p>
                  <p className="text-xs text-slate-400">Utility bill, Bank statement, Rental agreement (not older than 3 months)</p>
                  <SecureImagePreview url={profileAddressProof} alt="Address Proof" className="h-28 w-full rounded-xl object-cover border border-slate-200 hover:opacity-90 transition" />
                  <ImageUploadField value={profileAddressProof} onChange={setProfileAddressProof} onDeleteUrl={setProfileAddressProofDeleteUrl} folder="kyc" isPrivate />
                </div>
              </div>
            </article>

            {!isProfileFormValid && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-800/50 dark:bg-rose-950/30 dark:text-rose-300">
                Complete required fields before saving profile:{" "}
                {profilePANError ||
                  profilePANHolderNameError ||
                  (!profileEmail.trim()
                    ? "Business email is required."
                    : "Enter a valid business email address.")}
              </p>
            )}
            <button type="submit" disabled={isSavingProfile || !isProfileFormValid}
              className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#ff751f] px-4 py-3 text-base font-semibold text-white transition hover:bg-[#ff8c3a] disabled:bg-slate-300 shadow-sm">
              {isSavingProfile ? (
                <>
                  <AppIcon name="pending" className="text-[22px] animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <AppIcon name="save" className="text-[22px]" />
                  Save Profile
                </>
              )}
            </button>
          </form>

          <article className="mt-8 rounded-3xl border border-white/70 bg-white/90 p-6 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
            <div className="mb-5 flex items-start gap-3">
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 text-white shadow-sm">
                <AppIcon name="pending" className="text-[26px]" />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase text-amber-600">Account protection</p>
                <h3 className="font-heading text-lg font-bold text-slate-900 dark:text-white">Sensitive account actions</h3>

              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50 to-white p-4 dark:border-amber-900/30 dark:from-amber-950/20 dark:to-slate-900">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Reset store data</p>
                <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
                  Clears products and storefront settings, but keeps your seller account so you can set it up again.
                </p>
                <button
                  type="button"
                  onClick={showDeleteStoreModal}
                  className="mt-4 group flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-3 text-sm font-semibold text-amber-700 transition hover:bg-amber-50 hover:border-amber-400 dark:border-amber-700/60 dark:bg-slate-900/60 dark:text-amber-300 dark:hover:bg-amber-950/30"
                >
                  <AppIcon name="trash" className="text-[20px]" />
                  Delete Store & Products
                </button>
              </div>

              <div className="rounded-2xl border border-rose-100 bg-gradient-to-br from-rose-50 to-white p-4 dark:border-rose-900/30 dark:from-rose-950/20 dark:to-slate-900">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Delete entire account</p>
                <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
                  Permanently removes your profile, products, and order history after email OTP verification.
                </p>
                <button
                  type="button"
                  onClick={showDeleteProfileModal}
                  className="mt-4 group flex w-full items-center justify-center gap-2 rounded-xl border border-rose-300 bg-white px-4 py-3 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 hover:border-rose-400 dark:border-rose-700/60 dark:bg-slate-900/60 dark:text-rose-300 dark:hover:bg-rose-950/30"
                >
                  <AppIcon name="trash" className="text-[20px]" />
                  Delete Profile
                </button>
              </div>
            </div>


          </article>

          {/* Delete Store Confirmation Modal */}
          {showDeleteStoreConfirm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm dark:bg-black/60">
              <div className="relative w-full max-w-md rounded-[28px] border border-white/70 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
                <div className="p-6">
                  <div className="mb-4 flex items-center gap-3">
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm">
                      <AppIcon name="trash" className="text-[22px]" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase text-amber-500">Protected delete</p>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">Delete store with OTP</h2>
                    </div>
                  </div>

                  <p className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">This will:</p>
                  <ul className="mb-5 space-y-2 text-sm text-slate-600 dark:text-slate-400">
                    <li className="flex items-start gap-2">
                      <span className="mt-0.5 text-amber-600">•</span>
                      <span>Delete all {products.length} product(s) from your store</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-0.5 text-amber-600">•</span>
                      <span>Reset all store customizations and settings</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-0.5 text-amber-600">•</span>
                      <span>Allow you to start setting up again from scratch</span>
                    </li>
                  </ul>

                  <div className="mb-5 rounded-2xl border border-amber-100 bg-amber-50/80 p-4 dark:border-amber-900/40 dark:bg-amber-950/20">
                    <p className="text-xs font-semibold uppercase text-amber-500">Step 1</p>
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                      Send a one-time password to <span className="font-semibold">{deleteStoreOtpSentTo || seller?.businessEmail || 'your saved business email'}</span>.
                    </p>
                  </div>

                  {deleteStoreOtpSentTo ? (
                    <div className="mb-5 rounded-2xl border border-sky-100 bg-sky-50/80 p-4 dark:border-sky-900/40 dark:bg-sky-950/20">
                      <p className="text-xs font-semibold uppercase text-sky-600">Step 2</p>
                      <label className="mt-2 block space-y-2">
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Enter the 6-digit OTP</span>
                        <input
                          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-xl font-bold tracking-[0.3em] text-slate-900 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          placeholder="------"
                          maxLength={6}
                          value={deleteStoreOtp}
                          onChange={(e) => setDeleteStoreOtp(e.target.value.replace(/\D/g, ''))}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={requestDeleteStoreOtp}
                        disabled={isSendingDeleteStoreOtp || isDeletingStore}
                        className="mt-3 text-xs font-semibold text-sky-700 underline underline-offset-4 disabled:opacity-60 dark:text-sky-300"
                      >
                        {isSendingDeleteStoreOtp ? 'Sending...' : 'Resend OTP'}
                      </button>
                    </div>
                  ) : null}

                  <div className="flex gap-3">
                    <button
                      onClick={() => {
                        setShowDeleteStoreConfirm(false);
                        setDeleteStoreOtp('');
                        setDeleteStoreOtpSentTo('');
                      }}
                      disabled={isDeletingStore || isSendingDeleteStoreOtp}
                      className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    {deleteStoreOtpSentTo ? (
                      <button
                        onClick={confirmDeleteStore}
                        disabled={isDeletingStore || deleteStoreOtp.trim().length !== 6}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#ff751f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#ff8c3a] disabled:opacity-50"
                      >
                        {isDeletingStore ? (
                          <>
                            <AppIcon name="pending" className="text-[16px] animate-spin" />
                            Verifying...
                          </>
                        ) : (
                          'Verify OTP & Delete'
                        )}
                      </button>
                    ) : (
                      <button
                        onClick={requestDeleteStoreOtp}
                        disabled={isSendingDeleteStoreOtp}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#ff751f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#ff8c3a] disabled:opacity-50"
                      >
                        {isSendingDeleteStoreOtp ? (
                          <>
                            <AppIcon name="pending" className="text-[16px] animate-spin" />
                            Sending...
                          </>
                        ) : (
                          'Send OTP'
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Delete Profile Confirmation Modal */}
          {showDeleteProfileConfirm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm dark:bg-black/60">
              <div className="relative w-full max-w-md rounded-[28px] border border-white/70 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
                <div className="p-6">
                  <div className="mb-4 flex items-center gap-3">
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-sm">
                      <AppIcon name="trash" className="text-[22px]" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold uppercase text-rose-500">Protected delete</p>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">Delete profile with OTP</h2>
                    </div>
                  </div>

                  <p className="mb-2 text-sm font-medium text-slate-600 dark:text-slate-300">This will permanently:</p>
                  <ul className="mb-5 space-y-2 text-sm text-slate-600 dark:text-slate-400">
                    <li className="flex items-start gap-2">
                      <span className="mt-0.5 text-rose-600">•</span>
                      <span>Delete your account and all profile information</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-0.5 text-rose-600">•</span>
                      <span>Remove all {products.length} product(s)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-0.5 text-rose-600">•</span>
                      <span>Delete all {orders.length} order record(s)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="mt-0.5 text-rose-600">•</span>
                      <span>Log you out immediately</span>
                    </li>
                  </ul>

                  <div className="mb-5 rounded-2xl border border-rose-100 bg-rose-50/80 p-4 dark:border-rose-900/40 dark:bg-rose-950/20">
                    <p className="text-xs font-semibold uppercase text-rose-500">Step 1</p>
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                      Send a one-time password to <span className="font-semibold">{deleteProfileOtpSentTo || seller?.businessEmail || 'your saved business email'}</span>.
                    </p>
                  </div>

                  {deleteProfileOtpSentTo ? (
                    <div className="mb-5 rounded-2xl border border-sky-100 bg-sky-50/80 p-4 dark:border-sky-900/40 dark:bg-sky-950/20">
                      <p className="text-xs font-semibold uppercase text-sky-600">Step 2</p>
                      <label className="mt-2 block space-y-2">
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Enter the 6-digit OTP</span>
                        <input
                          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-xl font-bold tracking-[0.3em] text-slate-900 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          placeholder="------"
                          maxLength={6}
                          value={deleteProfileOtp}
                          onChange={(e) => setDeleteProfileOtp(e.target.value.replace(/\D/g, ''))}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={requestDeleteProfileOtp}
                        disabled={isSendingDeleteProfileOtp || isDeletingProfile}
                        className="mt-3 text-xs font-semibold text-sky-700 underline underline-offset-4 disabled:opacity-60 dark:text-sky-300"
                      >
                        {isSendingDeleteProfileOtp ? 'Sending...' : 'Resend OTP'}
                      </button>
                    </div>
                  ) : null}

                  <div className="flex gap-3">
                    <button
                      onClick={() => {
                        setShowDeleteProfileConfirm(false);
                        setDeleteProfileOtp('');
                        setDeleteProfileOtpSentTo('');
                      }}
                      disabled={isDeletingProfile || isSendingDeleteProfileOtp}
                      className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    {deleteProfileOtpSentTo ? (
                      <button
                        onClick={confirmDeleteProfile}
                        disabled={isDeletingProfile || deleteProfileOtp.trim().length !== 6}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-rose-600 to-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:from-rose-500 hover:to-red-500 disabled:opacity-50"
                      >
                        {isDeletingProfile ? (
                          <>
                            <AppIcon name="pending" className="text-[16px] animate-spin" />
                            Verifying...
                          </>
                        ) : (
                          'Verify OTP & Delete'
                        )}
                      </button>
                    ) : (
                      <button
                        onClick={requestDeleteProfileOtp}
                        disabled={isSendingDeleteProfileOtp}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#ff751f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#ff8c3a] disabled:opacity-50"
                      >
                        {isSendingDeleteProfileOtp ? (
                          <>
                            <AppIcon name="pending" className="text-[16px] animate-spin" />
                            Sending...
                          </>
                        ) : (
                          'Send OTP'
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "policies" && (
        <article className="mx-auto max-w-4xl rounded-3xl border border-white/70 bg-white/90 p-5 shadow-card dark:border-teal-900/35 dark:bg-gradient-to-br dark:from-slate-950 dark:to-slate-900">
          <h2 className="font-heading text-xl font-bold text-slate-900">Store Policies</h2>
          <p className="mt-1 text-sm text-slate-500">
            These policy pages are shown to customers in your public store. You can keep the default text or customize it for your business.
          </p>
          <form className="mt-5 space-y-4" onSubmit={handlePoliciesSave}>
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Privacy Policy</span>
              <textarea
                className="min-h-40 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
                value={privacyPolicy}
                onChange={e => setPrivacyPolicy(e.target.value)}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Return & Refund Policy</span>
              <textarea
                className="min-h-40 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
                value={returnRefundPolicy}
                onChange={e => setReturnRefundPolicy(e.target.value)}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Terms & Conditions</span>
              <textarea
                className="min-h-40 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-slate-400"
                value={termsAndConditions}
                onChange={e => setTermsAndConditions(e.target.value)}
              />
            </label>
            <button
              type="submit"
              disabled={isSavingPolicies}
              className="w-full rounded-xl bg-[#ff751f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#ff8c3a] disabled:bg-slate-300"
            >
              {isSavingPolicies ? "Saving..." : "Save Policies"}
            </button>
          </form>
        </article>
      )}

      {trackingOrderId && (
        <ShipmentTrackingModal
          orderId={trackingOrderId}
          onClose={() => setTrackingOrderId(null)}
        />
      )}
    </main>
  );
}


